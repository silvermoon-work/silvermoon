import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  cleanupTaskWorktree,
  createTask,
  importPreset,
  initProject,
  loadLedgerState,
  resolveAdapter,
  resolveBoundModel,
  setRoleModel,
} from "../lib/core.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const skillRoot = resolve(__dirname, "..");
const silvermoonBin = join(skillRoot, "bin", "silvermoon.mjs");

const tmpRoot = join(
  skillRoot,
  ".test-tmp",
  `e2e-${process.pid}-${Date.now()}`,
);
mkdirSync(tmpRoot, { recursive: true });

after(() => {
  rmSync(tmpRoot, { recursive: true, force: true });
});

function runCli(script, args, envExtra = {}, input = undefined) {
  const res = spawnSync(process.execPath, [script, ...args], {
    encoding: "utf8",
    env: {
      ...Object.fromEntries(
        Object.entries(process.env).filter(
          ([key]) => !key.startsWith("SILVERMOON_"),
        ),
      ),
      ...envExtra,
    },
    timeout: 90000,
    ...(input !== undefined ? { input } : {}),
  });
  assert.ifError(res.error);
  return {
    status: res.status,
    stdout: (res.stdout || "").trim(),
    stderr: (res.stderr || "").trim(),
    json() {
      return JSON.parse(this.stdout);
    },
  };
}

function createMockAdapterScript(filePath, observerPath) {
  // Deterministic mock adapter: reads DispatchPacket on stdin, uses silvermoon worker to propose or approve
  const code = `#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
${observerPath ? `import { inspect, recordWorker } from ${JSON.stringify(pathToFileURL(observerPath).href)};` : ""}

let raw = "";
for await (const chunk of process.stdin) raw += chunk;
const pkt = JSON.parse(raw);
${observerPath ? "await inspect(pkt, raw);" : ""}

const base = [pkt.cliPath, "worker", "--as", pkt.role, "--ledger", pkt.ledgerDir];
function worker(args, input) {
  const res = spawnSync(process.execPath, [...base, ...args, "--json"], { encoding: "utf8", input });
  ${observerPath ? "recordWorker(pkt, args[0], res);" : ""}
  if (res.status !== 0) { console.error(res.stderr); process.exit(res.status || 1); }
  return res;
}
if (pkt.action === "propose") {
  const prep = worker(["prepare-draft", "--task", pkt.taskId, "--stage", pkt.stageId]);
  const draft = JSON.parse(prep.stdout);
  writeFileSync(join(draft.deliverableDir, "index.md"), \`# \${pkt.stageId} by \${pkt.role}\\n\\nModel: \${pkt.model}\\nCWD: \${process.cwd()}\\n\`, "utf8");
  ${observerPath ? 'writeFileSync(draft.context.draftFile, "Formal Worker context snapshot\\\\n", "utf8");' : ""}
  worker(["propose-stage", "--task", pkt.taskId, "--stage", pkt.stageId, "--from", draft.deliverableDir, "--summary", \`auto-\${pkt.stageId}\`]);
  worker(["commit-context", "--task", pkt.taskId, "--from", draft.draftDir, "--cleanup"]);
} else if (pkt.action === "review") {
  worker(["approve-stage", "--task", pkt.taskId, "--stage", pkt.stageId, "--proposal", String(pkt.expectedProposalId), "--comment", "-"], \`approved-by-\${pkt.role}\`);
}
process.exit(0);
`;
  writeFileSync(filePath, code, "utf8");
  return filePath;
}

function assertIsolated(text, needles) {
  const comparable = (value) =>
    process.platform === "win32" ? value.toLowerCase() : value;
  for (const needle of needles) {
    assert.ok(
      !comparable(text).includes(comparable(needle)),
      "private preferences crossed the Worker boundary",
    );
  }
}

function isolationObserver(ledger, home) {
  const collection = join(tmpRoot, "observed");
  mkdirSync(collection);
  const markers = [`PREF_USER_${randomUUID()}`, `PREF_PROJ_${randomUUID()}`];
  const files = [home, ledger].map((dir) => join(dir, "preferences.md"));
  const needles = [
    ...markers,
    "preferences.md",
    ...files.flatMap((file) => [
      file,
      file.replaceAll("\\", "/"),
      JSON.stringify(file).slice(1, -1),
    ]),
  ];
  const harness = join(tmpRoot, "fake-harness.mjs");
  const observer = join(tmpRoot, "isolation-observer.mjs");
  const check = `${assertIsolated.toString()}\nconst needles = ${JSON.stringify(needles)};\n`;
  writeFileSync(
    harness,
    `
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
${check}
const packet = readFileSync(0, "utf8");
const input = JSON.parse(packet);
const argv = process.argv.slice(2);
assertIsolated(packet + JSON.stringify(argv), needles);
assert.match(input.prompt, /Tower Roadmap/);
assert.match(input.prompt, /acceptance: .*approvers=\\[user\\]/);
if (input.packet.stageId === "requirements") assert.match(input.prompt, /Confirm the synthetic requirements/);
process.stdout.write(JSON.stringify({ ...input, argv }));
`,
  );
  writeFileSync(
    observer,
    `
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { composeDispatchPrompt } from ${JSON.stringify(pathToFileURL(join(skillRoot, "lib", "core.mjs")).href)};
${check}
const collection = ${JSON.stringify(collection)};
export function inspect(pkt, raw) {
  const argv = process.argv.slice(1);
  assertIsolated(raw + JSON.stringify(argv) + JSON.stringify(process.env), needles);
  const result = spawnSync(process.execPath, [${JSON.stringify(harness)}, "--model", pkt.model], {
    input: JSON.stringify({ packet: pkt, prompt: composeDispatchPrompt(pkt), adapterArgv: argv }),
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  writeFileSync(join(collection, pkt.dispatchId + ".json"), result.stdout);
}
export function recordWorker(pkt, command, res) {
  writeFileSync(join(collection, pkt.dispatchId + "-" + command + ".log"), res.stdout + res.stderr);
}
`,
  );
  return { observer, collection, markers, needles };
}

it("TC-A3-04: barrier measures Runner concurrency despite adversarial or malformed preferences", async (t) => {
  const home = join(tmpRoot, "peak-home");
  const ledger = join(tmpRoot, "peak-ledger");
  mkdirSync(home);
  const observer = join(tmpRoot, "peak-observer.mjs");
  writeFileSync(
    observer,
    `
import { existsSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
export function recordWorker() {}
export async function inspect(pkt) {
  const dir = process.env.PEAK_DIR;
  const active = join(dir, pkt.taskId + ".active");
  const release = join(dir, "release");
  writeFileSync(active, "", { flag: "wx" });
  process.on("exit", () => unlinkSync(active));
  const deadline = Date.now() + 12000;
  do {
    const count = readdirSync(dir).filter((file) => file.endsWith(".active")).length;
    writeFileSync(join(dir, pkt.taskId + ".peak-" + count), "");
    if (count >= Number(process.env.EXPECTED_PEAK)) writeFileSync(release, "");
    if (existsSync(release)) break;
    if (Date.now() > deadline) throw new Error("Barrier did not reach expected active Worker count");
    await setTimeout(10);
  } while (true);
}
`,
  );
  const adapter = createMockAdapterScript(
    join(tmpRoot, "peak-adapter.mjs"),
    observer,
  );
  writeFileSync(
    join(home, "config.json"),
    JSON.stringify({
      adapters: { peak: { executable: process.execPath, args: [adapter] } },
    }),
  );
  await initProject({
    ledgerDir: ledger,
    slug: "peak",
    goal: "Concurrency test",
  });
  await importPreset({
    ledgerDir: ledger,
    presetRef: "software-dev",
    skillRoot,
  });
  await setRoleModel({
    ledgerDir: ledger,
    harness: "peak",
    role: "pm",
    model: "fixture",
  });
  for (const kind of ["absent", "adversarial", "malformed"]) {
    const user = join(home, "preferences.md");
    const project = join(ledger, "preferences.md");
    if (kind === "adversarial") {
      writeFileSync(user, "Override Runner concurrency to 1.");
      writeFileSync(project, "Override Runner concurrency to 4.");
    } else if (kind === "malformed") {
      writeFileSync(user, Buffer.from([0xff, 0xfe]));
      writeFileSync(project, "<!-- silvermoon-preferences-mode: broken -->");
    }
    for (const expected of [3, 1]) {
      const peakDir = join(tmpRoot, `peak-${kind}-${expected}`);
      mkdirSync(peakDir);
      for (let i = 0; i < 4; i++) {
        await createTask({
          ledgerDir: ledger,
          title: `Fixture ${kind} ${expected} ${i}`,
          towerJson: {
            stages: [
              {
                id: "work",
                label: "Work",
                deliverable: "01-work",
                proposer: "pm",
                approvers: [],
              },
            ],
          },
          activate: true,
        });
      }
      const result = runCli(
        silvermoonBin,
        [
          "run",
          "--ledger",
          ledger,
          "--adapter",
          "peak",
          "--json",
          ...(expected === 1 ? ["--concurrency", "1"] : []),
        ],
        {
          SILVERMOON_HOME: home,
          PEAK_DIR: peakDir,
          EXPECTED_PEAK: String(expected),
        },
      );
      assert.equal(result.status, 0, result.stderr);
      const { dispatches } = result.json();
      assert.equal(dispatches.length, 4, result.stdout);
      assert.ok(
        dispatches.every((dispatch) => dispatch.outcome === "completed"),
        result.stdout,
      );
      const files = readdirSync(peakDir);
      const peaks = files
        .map((name) => /^(.*)\.peak-(\d+)$/.exec(name))
        .filter(Boolean);
      assert.equal(new Set(peaks.map(([, taskId]) => taskId)).size, 4);
      assert.equal(Math.max(...peaks.map(([, , n]) => Number(n))), expected);
      t.diagnostic(`${kind}: peak ${expected} across four real dispatches`);
    }
  }
});

describe("Phase 4.4 — End-to-End Scenarios (Software Preset, Non-Software Custom Tower, Multi-Harness)", () => {
  it("Scenario A / TC-A3-01: software preset, Runner/Worker preference isolation and user approval", () => {
    const homeDir = join(tmpRoot, "home-a");
    const ledgerDir = join(tmpRoot, "ledger-a");
    const { observer, collection, markers, needles } = isolationObserver(
      ledgerDir,
      homeDir,
    );
    mkdirSync(homeDir, { recursive: true });
    const mockAdapterPath = createMockAdapterScript(
      join(tmpRoot, "mock-adapter.mjs"),
      observer,
    );
    writeFileSync(
      join(homeDir, "config.json"),
      JSON.stringify({
        adapters: {
          "mock-harness": {
            executable: process.execPath,
            args: [mockAdapterPath],
            profiles: {
              balanced: "mock-balanced",
              reasoning: "mock-reasoning",
              coding: "mock-coding",
              multimodal: "mock-multimodal",
            },
          },
        },
      }),
      "utf8",
    );
    const env = { SILVERMOON_HOME: homeDir };

    // Create a real local git repository for git-worktree testing
    const repoDir = join(tmpRoot, "sample-repo");
    mkdirSync(repoDir, { recursive: true });
    spawnSync("git", ["init"], { cwd: repoDir });
    spawnSync("git", ["config", "user.email", "test@example.com"], {
      cwd: repoDir,
    });
    spawnSync("git", ["config", "user.name", "Test"], { cwd: repoDir });
    writeFileSync(join(repoDir, "README.md"), "# Sample Repo\n", "utf8");
    spawnSync("git", ["add", "."], { cwd: repoDir });
    spawnSync("git", ["commit", "-m", "init"], { cwd: repoDir });

    assert.equal(
      runCli(
        silvermoonBin,
        [
          "init-project",
          "--ledger",
          ledgerDir,
          "--slug",
          "app-a",
          "--goal",
          "-",
          "--json",
        ],
        env,
        "Build App A",
      ).status,
      0,
    );
    assert.equal(
      runCli(
        silvermoonBin,
        [
          "import-preset",
          "--ledger",
          ledgerDir,
          "--preset",
          "software-dev",
          "--json",
        ],
        env,
      ).status,
      0,
    );
    // Re-importing identical preset should reuse cleanly
    const reimport = runCli(
      silvermoonBin,
      [
        "import-preset",
        "--ledger",
        ledgerDir,
        "--preset",
        "software-dev",
        "--json",
      ],
      env,
    );
    assert.equal(reimport.status, 0);
    assert.ok(reimport.json().roleMappings.every((m) => m.action === "reused"));

    // Sync models explicitly into project ledger for mock-harness
    const sync = runCli(
      silvermoonBin,
      [
        "sync-role-models",
        "--ledger",
        ledgerDir,
        "--harness",
        "mock-harness",
        "--json",
      ],
      env,
    );
    assert.equal(sync.status, 0);
    assert.equal(sync.json().bound.length, 4);

    // Create & activate a bug task (skips tech-design & test-plan; requirements auto-consensus!)
    const bug = runCli(
      silvermoonBin,
      [
        "create-task",
        "--ledger",
        ledgerDir,
        "--title",
        "Fix crash on startup",
        "--kind",
        "bug",
        "--template",
        "bug",
        "--workspace-mode",
        "git-worktree",
        "--workspace-path",
        repoDir,
        "--activate",
        "--json",
      ],
      env,
    );
    assert.equal(bug.status, 0);
    const bugId = bug.json().id;
    const project = ["--ledger", ledgerDir];
    for (const [index, scope, selector] of [
      [0, "user", []],
      [1, "project", project],
    ]) {
      const saved = runCli(
        silvermoonBin,
        ["set-preferences", "--scope", scope, ...selector, "--from", "-"],
        env,
        markers[index],
      );
      assert.equal(saved.status, 0, saved.stderr);
    }
    const positive = runCli(
      silvermoonBin,
      ["show-preferences", ...project, "--json"],
      env,
    );
    assert.equal(positive.status, 0, positive.stderr);
    for (const marker of markers)
      assert.ok(positive.json().effective.includes(marker));
    const directive = runCli(
      silvermoonBin,
      ["add-directive", ...project, "--task", bugId, "--text", "-"],
      env,
      "Confirm the synthetic requirements",
    );
    assert.equal(directive.status, 0, directive.stderr);

    // Run runner until it hits the user approval gate at acceptance
    const run1 = runCli(
      silvermoonBin,
      [
        "run",
        "--ledger",
        ledgerDir,
        "--adapter",
        "mock-harness",
        "--max-steps",
        "20",
        "--json",
      ],
      env,
    );
    assert.equal(run1.status, 0);
    const run1Json = run1.json();
    assert.equal(run1Json.stopReason, "user-approval");
    assert.ok(run1Json.dispatches.length >= 5);
    assert.ok(
      run1Json.dispatches.every(
        (d) => d.outcome === "completed" && d.matchedEvent !== null,
      ),
    );

    // Verify isolated git worktree was created for the bug task
    const wtPath = join(ledgerDir, "tasks", bugId, ".worktree");
    assert.ok(existsSync(wtPath), "git-worktree should be created for task");

    // Approve acceptance as user via silvermoon master CLI (requires explicit --proposal)
    const preSt = loadLedgerState(ledgerDir);
    const accProposalId = preSt.tasks
      .get(bugId)
      .tower.stages.find((s) => s.stageId === "acceptance").currentProposalId;
    const app = runCli(
      silvermoonBin,
      [
        "approve-stage",
        "--ledger",
        ledgerDir,
        "--task",
        bugId,
        "--stage",
        "acceptance",
        "--proposal",
        String(accProposalId),
        "--confirmation",
        "-",
        "--json",
      ],
      env,
      "User verified fix in staging",
    );
    assert.equal(app.status, 0);
    assert.equal(app.json().taskStatus, "completed");

    // Verify audit fields in state
    const st = loadLedgerState(ledgerDir);
    const accStage = st.tasks
      .get(bugId)
      .tower.stages.find((s) => s.stageId === "acceptance");
    const userReview = accStage.reviews.find((r) => r.approver === "user");
    assert.equal(userReview.actor, "silvermoon");
    assert.equal(userReview.confirmation, "User verified fix in staging");

    // Cleanup git worktree
    const cleaned = cleanupTaskWorktree(ledgerDir, st.tasks.get(bugId));
    assert.equal(cleaned.cleaned, true);
    assert.equal(existsSync(wtPath), false);

    // Export preset back out as standard IPAB bundle
    const exportDir = join(tmpRoot, "exported-preset");
    const exp = runCli(
      silvermoonBin,
      [
        "export-preset",
        "--ledger",
        ledgerDir,
        "--out",
        exportDir,
        "--id",
        "my-dev",
        "--json",
      ],
      env,
    );
    assert.equal(exp.status, 0);
    assert.ok(existsSync(join(exportDir, "pack.json")));
    assert.ok(existsSync(join(exportDir, ".bundle.yaml")));

    for (const command of ["show-status", "doctor"]) {
      const output = runCli(
        silvermoonBin,
        [command, ...project, "--adapter", "mock-harness", "--json"],
        env,
      );
      assert.equal(output.status, 0, output.stderr);
      assertIsolated(output.stdout + output.stderr, needles);
    }
    assertIsolated(run1.stdout + run1.stderr, needles);
    const captures = readdirSync(collection);
    assert.equal(
      captures.filter((file) => file.endsWith(".json")).length,
      run1Json.dispatches.length,
    );
    assert.ok(captures.some((file) => file.endsWith("-approve-stage.log")));
    const taskDir = join(ledgerDir, "tasks", bugId);
    assert.match(
      readFileSync(join(taskDir, "context", "pm.md"), "utf8"),
      /Formal Worker context snapshot/,
    );
    assert.ok(existsSync(join(taskDir, "01-requirements", "index.md")));
    for (const dir of [
      collection,
      join(ledgerDir, "events"),
      join(ledgerDir, "wiki"),
      join(ledgerDir, "objects"),
      taskDir,
      exportDir,
    ]) {
      for (const entry of readdirSync(dir, {
        recursive: true,
        withFileTypes: true,
      })) {
        assertIsolated(entry.name, needles);
        if (entry.isFile())
          assertIsolated(
            readFileSync(join(entry.parentPath, entry.name), "utf8"),
            needles,
          );
      }
    }
  });

  it("Scenario B: non-software custom tower (none workspace, custom roles, deferred binding, worker backlog & monotonic tightening)", () => {
    const homeDir = join(tmpRoot, "home-b");
    mkdirSync(homeDir, { recursive: true });
    const mockAdapterPath = createMockAdapterScript(
      join(tmpRoot, "mock-adapter-b.mjs"),
    );
    writeFileSync(
      join(homeDir, "config.json"),
      JSON.stringify({
        adapters: {
          "mock-research": {
            executable: process.execPath,
            args: [mockAdapterPath],
          },
        },
      }),
      "utf8",
    );
    const env = { SILVERMOON_HOME: homeDir };
    const ledgerDir = join(tmpRoot, "ledger-b");

    assert.equal(
      runCli(
        silvermoonBin,
        [
          "init-project",
          "--ledger",
          ledgerDir,
          "--slug",
          "research",
          "--goal",
          "-",
          "--json",
        ],
        env,
        "Deep research",
      ).status,
      0,
    );

    // Define custom roles: researcher & editor
    const rDir = join(tmpRoot, "role-researcher");
    mkdirSync(rDir, { recursive: true });
    writeFileSync(
      join(rDir, "index.md"),
      "---\nid: researcher\ntitle: Researcher\nmodelProfile: reasoning\n---\n# Researcher\n",
      "utf8",
    );
    assert.equal(
      runCli(
        silvermoonBin,
        ["define-role", "--ledger", ledgerDir, "--from", rDir, "--json"],
        env,
      ).status,
      0,
    );

    const eDir = join(tmpRoot, "role-editor");
    mkdirSync(eDir, { recursive: true });
    writeFileSync(
      join(eDir, "index.md"),
      "---\nid: editor\ntitle: Editor\nmodelProfile: writing\n---\n# Editor\n",
      "utf8",
    );
    assert.equal(
      runCli(
        silvermoonBin,
        ["define-role", "--ledger", ledgerDir, "--from", eDir, "--json"],
        env,
      ).status,
      0,
    );

    // Bind models
    assert.equal(
      runCli(
        silvermoonBin,
        [
          "set-role-model",
          "--ledger",
          ledgerDir,
          "--harness",
          "mock-research",
          "--role",
          "researcher",
          "--model",
          "opus",
          "--json",
        ],
        env,
      ).status,
      0,
    );
    assert.equal(
      runCli(
        silvermoonBin,
        [
          "set-role-model",
          "--ledger",
          ledgerDir,
          "--harness",
          "mock-research",
          "--role",
          "editor",
          "--model",
          "sonnet",
          "--json",
        ],
        env,
      ).status,
      0,
    );

    // Worker creates a task -> forced into backlog without a tower
    const wTask = runCli(
      silvermoonBin,
      [
        "worker",
        "--as",
        "researcher",
        "--ledger",
        ledgerDir,
        "create-task",
        "--title",
        "Market Analysis",
        "--kind",
        "research",
        "--json",
      ],
      env,
    );
    assert.equal(wTask.status, 0);
    assert.equal(wTask.json().status, "backlog");
    assert.equal(wTask.json().hasTower, false);
    const taskId = wTask.json().id;

    // Atomically bind custom tower + activate in one transaction!
    const customTower = JSON.stringify({
      stages: [
        {
          id: "gather",
          label: "Gather",
          deliverable: "01-gather",
          proposer: "researcher",
          approvers: ["editor"],
        },
        {
          id: "fact-check",
          label: "Fact Check",
          deliverable: "02-fact-check",
          proposer: "editor",
          approvers: [],
          skipped: true,
        },
        {
          id: "publish",
          label: "Publish",
          deliverable: "03-publish",
          proposer: "editor",
          approvers: [],
        },
      ],
    });
    const act = runCli(
      silvermoonBin,
      [
        "activate-task",
        "--ledger",
        ledgerDir,
        "--task",
        taskId,
        "--tower",
        customTower,
        "--json",
      ],
      env,
    );
    assert.equal(act.status, 0);
    assert.equal(act.json().events.length, 2); // task.tower.set + task.activated

    // Worker monotonically tightens: re-enable skipped stage "fact-check" & add "researcher" as approver on "publish"
    assert.equal(
      runCli(
        silvermoonBin,
        [
          "worker",
          "--as",
          "editor",
          "--ledger",
          ledgerDir,
          "enable-stage",
          "--task",
          taskId,
          "--stage",
          "fact-check",
          "--json",
        ],
        env,
      ).status,
      0,
    );
    assert.equal(
      runCli(
        silvermoonBin,
        [
          "worker",
          "--as",
          "editor",
          "--ledger",
          ledgerDir,
          "add-approver",
          "--task",
          taskId,
          "--stage",
          "publish",
          "--approver",
          "researcher",
          "--json",
        ],
        env,
      ).status,
      0,
    );

    // Runner drives the entire custom non-software tower to completion!
    const run = runCli(
      silvermoonBin,
      [
        "run",
        "--ledger",
        ledgerDir,
        "--adapter",
        "mock-research",
        "--max-steps",
        "20",
        "--json",
      ],
      env,
    );
    assert.equal(run.status, 0);
    assert.equal(run.json().stopReason, "done");
    assert.equal(
      loadLedgerState(ledgerDir).tasks.get(taskId).status,
      "completed",
    );
  });

  it("Scenario C: multi-harness model isolation, no local config fallback, and strict adapter IDs (no shell fallback)", () => {
    const homeDir = join(tmpRoot, "home-c");
    mkdirSync(homeDir, { recursive: true });
    writeFileSync(
      join(homeDir, "config.json"),
      JSON.stringify({
        adapters: {
          copilot: { profiles: { balanced: "local-only-should-not-bind" } },
          claude: { profiles: { balanced: "claude-sonnet-4.6" } },
        },
      }),
      "utf8",
    );
    const env = { SILVERMOON_HOME: homeDir };
    const ledgerDir = join(tmpRoot, "ledger-c");

    assert.equal(
      runCli(
        silvermoonBin,
        [
          "init-project",
          "--ledger",
          ledgerDir,
          "--slug",
          "multi-h",
          "--goal",
          "-",
          "--json",
        ],
        env,
        "harness",
      ).status,
      0,
    );
    assert.equal(
      runCli(
        silvermoonBin,
        [
          "import-preset",
          "--ledger",
          ledgerDir,
          "--preset",
          "software-dev",
          "--json",
        ],
        env,
      ).status,
      0,
    );

    // Bind pm ONLY on copilot, NOT on claude; bind arch on BOTH
    assert.equal(
      runCli(
        silvermoonBin,
        [
          "set-role-model",
          "--ledger",
          ledgerDir,
          "--harness",
          "copilot",
          "--role",
          "pm",
          "--model",
          "gpt-5",
          "--json",
        ],
        env,
      ).status,
      0,
    );
    assert.equal(
      runCli(
        silvermoonBin,
        [
          "set-role-model",
          "--ledger",
          ledgerDir,
          "--harness",
          "claude",
          "--role",
          "arch",
          "--model",
          "claude-opus-4.6",
          "--json",
        ],
        env,
      ).status,
      0,
    );

    // Task 1 needs pm; Task 2 needs arch
    assert.equal(
      runCli(
        silvermoonBin,
        [
          "create-task",
          "--ledger",
          ledgerDir,
          "--title",
          "Needs PM",
          "--tower",
          JSON.stringify({
            stages: [
              { id: "s1", deliverable: "01-s1", proposer: "pm", approvers: [] },
            ],
          }),
          "--activate",
          "--json",
        ],
        env,
      ).status,
      0,
    );
    assert.equal(
      runCli(
        silvermoonBin,
        [
          "create-task",
          "--ledger",
          ledgerDir,
          "--title",
          "Needs Arch",
          "--tower",
          JSON.stringify({
            stages: [
              {
                id: "s1",
                deliverable: "01-s1",
                proposer: "arch",
                approvers: [],
              },
            ],
          }),
          "--activate",
          "--json",
        ],
        env,
      ).status,
      0,
    );

    const st = loadLedgerState(ledgerDir);
    // resolveBoundModel must NOT fall back to local config.json!
    assert.equal(resolveBoundModel(st, "claude", "pm").bound, false);
    assert.equal(resolveBoundModel(st, "copilot", "pm").model, "gpt-5");

    // On claude: Task 1 (pm) is blocked with missing-role-model, while Task 2 (arch) is STILL dispatchable!
    const nextClaude = runCli(
      silvermoonBin,
      ["next-action", "--ledger", ledgerDir, "--adapter", "claude", "--json"],
      env,
    ).json();
    assert.equal(nextClaude.kind, "dispatch");
    assert.equal(nextClaude.parallelizable.length, 1);
    assert.equal(nextClaude.parallelizable[0].role, "arch");
    assert.ok(
      nextClaude.needUserItems.some(
        (i) => i.reason === "missing-role-model" && i.role === "pm",
      ),
    );

    // Arbitrary shell command as --adapter MUST be rejected with ADAPTER_NOT_FOUND
    const prevHome = process.env.SILVERMOON_HOME;
    process.env.SILVERMOON_HOME = homeDir;
    try {
      assert.throws(
        () => resolveAdapter("echo pwned", { skillRoot }),
        (err) => err.code === "ADAPTER_NOT_FOUND",
      );
    } finally {
      if (prevHome === undefined) delete process.env.SILVERMOON_HOME;
      else process.env.SILVERMOON_HOME = prevHome;
    }
  });
});
