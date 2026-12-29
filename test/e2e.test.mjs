import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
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
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import {
  approveStage,
  composeDispatchPrompt,
  computeNextAction,
  configureTower,
  createTask,
  importPreset,
  initProject,
  loadLedgerState,
  normalizeTowerSpec,
  proposeStage,
  readEvents,
  rejectStage,
  resolveAdapter,
  resolveBoundModel,
  resolveObject,
  resolveStorage,
  setRoleModel,
  setStageApprovers,
  setTaskPriority,
  setTower,
  writeSnapshot,
} from "../lib/core.mjs";
import { cliEnv } from "./cli-env.mjs";
import { preferenceProbe } from "./helpers/preference-probe.mjs";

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
    env: cliEnv(envExtra),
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

function createMockAdapterScript(
  filePath,
  observerPath,
  { commitContext = true } = {},
) {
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
  const argv = [...base, ...args, "--json"];
  ${observerPath ? "recordWorker(pkt, args[0], argv);" : ""}
  const res = spawnSync(process.execPath, argv, { encoding: "utf8", input });
  ${observerPath ? "recordWorker(pkt, args[0], argv, res);" : ""}
  if (res.status !== 0) { console.error(res.stderr); process.exit(res.status || 1); }
  return res;
}
if (pkt.action === "propose") {
  const prep = worker(["prepare-draft", "--task", pkt.taskId, "--stage", pkt.stageId]);
  const draft = JSON.parse(prep.stdout);
  writeFileSync(join(draft.deliverableDir, "index.md"), \`# \${pkt.stageId} by \${pkt.role}\\n\\nModel: \${pkt.model}\\nCWD: \${process.cwd()}\\n\`, "utf8");
  ${observerPath ? 'writeFileSync(draft.context.draftFile, "Formal Worker context snapshot\\\\n", "utf8");' : ""}
  worker(["propose-stage", "--task", pkt.taskId, "--stage", pkt.stageId, "--from", draft.deliverableDir, "--summary", \`auto-\${pkt.stageId}\`]);
  ${commitContext ? 'worker(["commit-context", "--task", pkt.taskId, "--from", draft.draftDir, "--cleanup"]);' : ""}
} else if (pkt.action === "review") {
  worker(["approve-stage", "--task", pkt.taskId, "--stage", pkt.stageId, "--proposal", String(pkt.expectedProposalId), "--comment", "-"], \`approved-by-\${pkt.role}\`);
}
process.exit(0);
`;
  writeFileSync(filePath, code, "utf8");
  return filePath;
}

describe("Runner task priority", () => {
  const exec = promisify(execFile);
  const dispatchIds = (run) => run.dispatches.map(({ taskId }) => taskId);
  const stages = (approvers = []) => [
    { id: "work", deliverable: "work", proposer: "pm", approvers },
  ];

  async function setup(name, observation = {}) {
    const root = join(tmpRoot, name);
    const ledgerDir = join(root, "ledger");
    mkdirSync(root);
    const observer = join(root, "observer.mjs");
    writeFileSync(
      observer,
      `
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
const root = ${JSON.stringify(root)};
const { blocked = [], mustFollow = {} } = ${JSON.stringify(observation)};
const mark = (name) => join(root, name);
export async function inspect(pkt) {
  const key = \`\${pkt.taskId}-\${pkt.role}\`;
  const predecessor = mustFollow[key];
  if (predecessor && !existsSync(mark("exited-" + predecessor))) {
    throw new Error(\`Adapter \${key} started before \${predecessor} finished\`);
  }
  writeFileSync(mark("started-" + key), JSON.stringify({ taskId: pkt.taskId, dispatchId: pkt.dispatchId }));
  if (!blocked.includes(key)) return;
  const deadline = Date.now() + 20000;
  while (!existsSync(mark("release")) && Date.now() < deadline) await delay(25);
  if (!existsSync(mark("release"))) throw new Error("Adapter barrier timed out: " + key);
}
export function recordWorker(pkt, command, argv, res) {
  if (res?.status === 0 && ["commit-context", "approve-stage"].includes(command)) {
    writeFileSync(mark(\`exited-\${pkt.taskId}-\${pkt.role}\`), "");
  }
}
`,
    );
    const adapterName = "mock-priority";
    writeFileSync(
      join(root, "config.json"),
      JSON.stringify({
        adapters: {
          [adapterName]: {
            executable: process.execPath,
            args: [
              createMockAdapterScript(join(root, "adapter.mjs"), observer),
            ],
          },
        },
      }),
    );
    await initProject({ ledgerDir, slug: name, goal: "Runner priority" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
    for (const role of ["pm", "arch", "qa"])
      await setRoleModel({
        ledgerDir,
        harness: adapterName,
        role,
        model: "test",
      });
    const add = (priority, options) =>
      createTask({
        ledgerDir,
        title: "Runner task",
        priority,
        activate: true,
        towerJson: { stages: stages() },
        ...options,
      });
    const env = cliEnv({ SILVERMOON_HOME: root });
    const args = ["--ledger", ledgerDir, "--adapter", adapterName, "--json"];
    const run = async (
      concurrency,
      maxSteps,
      prefix = [silvermoonBin, "run"],
    ) => {
      const { stdout } = await exec(
        process.execPath,
        [
          ...prefix,
          ...args,
          "--concurrency",
          String(concurrency),
          "--max-steps",
          String(maxSteps),
        ],
        { env, timeout: 60_000, windowsHide: true },
      );
      const result = JSON.parse(stdout);
      assert.ok(
        result.dispatches.every(({ outcome }) => outcome === "completed"),
        stdout,
      );
      return result;
    };
    const started = () =>
      readdirSync(root)
        .filter((name) => name.startsWith("started-"))
        .sort();
    const atBarrier = async (expected, whileBlocked = () => {}) => {
      const running = run(expected.length, 10);
      let stopWaiting = false;
      const barrier = async () => {
        const deadline = Date.now() + 15_000;
        while (
          !expected.every((key) => existsSync(join(root, `started-${key}`)))
        ) {
          if (stopWaiting) return;
          assert.ok(
            Date.now() < deadline,
            `Barrier timeout; started: ${started()}`,
          );
          await delay(25);
        }
        if (stopWaiting) return;
        assert.deepEqual(
          started(),
          expected.map((key) => `started-${key}`).sort(),
        );
        await whileBlocked();
      };
      try {
        await Promise.race([
          barrier(),
          running.then(() => {
            throw new Error("Runner exited before release");
          }),
        ]);
      } finally {
        stopWaiting = true;
        writeFileSync(join(root, "release"), "");
        await Promise.allSettled([running]);
      }
      return running;
    };
    return {
      root,
      ledgerDir,
      add,
      run,
      started,
      atBarrier,
      change: (taskId, priority) =>
        setTaskPriority({ ledgerDir, taskId, priority }),
      plan: () =>
        computeNextAction(loadLedgerState(ledgerDir), {
          ledgerDir,
          skillRoot,
          adapter: adapterName,
          storage: resolveStorage({
            ledgerOption: ledgerDir,
            env,
          }),
        }),
    };
  }

  it("TP-C04a: actual single-slot priority and numeric-ID order, with a step limit", async () => {
    const f = await setup("priority-single", {
      mustFollow: { "2-pm": "3-pm", "10-pm": "2-pm", "1-pm": "10-pm" },
    });
    await f.add("normal");
    await f.add("high");
    await f.add("urgent");
    for (let i = 4; i < 10; i++) await f.add(undefined, { activate: false });
    assert.equal((await f.add("high")).id, "10");
    const first = await f.run(1, 2);
    assert.equal(first.stopReason, "max-steps");
    assert.deepEqual(dispatchIds(first), ["3", "2"]);
    assert.deepEqual(f.started(), ["started-2-pm", "started-3-pm"]);
    assert.deepEqual(dispatchIds(await f.run(1, 2)), ["10", "1"]);
  });

  it("TP-C04b: fills an independent slot while a higher-priority candidate shares the locked directory", async () => {
    const f = await setup("priority-workspace", {
      blocked: ["10-pm", "3-pm"],
      mustFollow: { "2-pm": "10-pm" },
    });
    const x = join(f.root, "x");
    const y = join(f.root, "y");
    mkdirSync(x);
    mkdirSync(y);
    const inDir = (path) => ({ workspace: { mode: "dir", path } });
    await f.add(undefined, { activate: false });
    await f.add("high", inDir(x));
    await f.add("normal", inDir(y));
    for (let i = 4; i < 10; i++) await f.add(undefined, { activate: false });
    assert.equal((await f.add("urgent", inDir(x))).id, "10");
    assert.deepEqual(dispatchIds(await f.atBarrier(["10-pm", "3-pm"])), [
      "10",
      "3",
      "2",
    ]);
  });

  it("TP-C04c: one lease for a task with multiple reviews, without a directory lock", async () => {
    const f = await setup("priority-single-lease", {
      blocked: ["1-qa", "2-pm"],
      mustFollow: { "1-arch": "1-qa" },
    });
    const a = await f.add("urgent", {
      towerJson: { stages: stages(["qa", "arch"]) },
    });
    await f.add("normal");
    for (let i = 3; i < 10; i++) await f.add(undefined, { activate: false });
    assert.equal((await f.add("normal")).id, "10");
    const fromDir = join(f.root, "proposal");
    mkdirSync(fromDir);
    writeFileSync(join(fromDir, "index.md"), "# Review me\n");
    await proposeStage({
      ledgerDir: f.ledgerDir,
      taskId: a.id,
      stageId: "work",
      role: "pm",
      fromDir,
    });
    const planned = (await f.plan()).parallelizable;
    assert.deepEqual(
      planned.map(({ taskId, role }) => [taskId, role]),
      [
        ["1", "qa"],
        ["1", "arch"],
        ["2", "pm"],
        ["10", "pm"],
      ],
    );
    assert.equal(planned[0].workspace.resourceLockKey ?? null, null);
    const result = await f.atBarrier(["1-qa", "2-pm"]);
    assert.deepEqual(
      result.dispatches.map(({ taskId, role }) => [taskId, role]),
      [
        ["1", "qa"],
        ["2", "pm"],
        ["1", "arch"],
        ["10", "pm"],
      ],
    );
  });

  it("TP-C05: dependency release restores high priority against a still-ready lower task", async () => {
    const f = await setup("priority-dependency");
    const prerequisite = await f.add("normal");
    const urgent = await f.add("urgent", { dependsOn: [prerequisite.id] });
    const low = await f.add("low", {
      towerJson: {
        stages: [
          ...stages(),
          { id: "next", deliverable: "next", proposer: "pm", approvers: [] },
        ],
      },
    });
    const planIds = async () =>
      (await f.plan()).parallelizable.map(({ taskId }) => taskId);
    assert.deepEqual(await planIds(), [prerequisite.id, low.id]);
    assert.deepEqual(dispatchIds(await f.run(2, 2)), [prerequisite.id, low.id]);
    assert.deepEqual(await planIds(), [urgent.id, low.id]);
    assert.deepEqual(dispatchIds(await f.run(1, 1)), [urgent.id]);
  });

  it("TP-C06: changes affect the next batch without invalidating an in-flight submission", async () => {
    const f = await setup("priority-nonpreempt", { blocked: ["1-pm"] });
    const inFlight = await f.add("low");
    const downgraded = await f.add("high", { dependsOn: [inFlight.id] });
    const upgraded = await f.add("low", { dependsOn: [inFlight.id] });
    const result = await f.atBarrier(["1-pm"], async () => {
      await f.change(inFlight.id, "normal");
      await f.change(upgraded.id, "urgent");
      await f.change(downgraded.id, "low");
      await f.add("urgent");
      assert.deepEqual(f.started(), ["started-1-pm"]);
    });
    assert.deepEqual(dispatchIds(result), ["1", "3", "4", "2"]);
  });

  it("TP-C07: an intervening priority event invalidates the planned batch before start", async () => {
    const f = await setup("priority-replan");
    await f.add("normal");
    await f.add("low");
    const initial = loadLedgerState(f.ledgerDir).latestSeq;
    const observations = join(f.root, "planned.json");
    const script = join(f.root, "run-with-hook.mjs");
    const runner = join(f.root, "bin", "runner.mjs");
    const coreUrl = pathToFileURL(join(skillRoot, "lib", "core.mjs")).href;
    mkdirSync(join(f.root, "bin"));
    mkdirSync(join(f.root, "lib"));
    // Preserve the internal hook and bundle Runner helpers as the CLI build does.
    await build({
      entryPoints: [join(skillRoot, "src", "cli", "runner.mjs")],
      outfile: runner,
      bundle: true,
      format: "esm",
      platform: "node",
      external: ["../lib/core.mjs"],
    });
    writeFileSync(
      join(f.root, "lib", "core.mjs"),
      `export * from ${JSON.stringify(coreUrl)};\n`,
    );
    writeFileSync(
      join(f.root, "bin", "silvermoon.mjs"),
      `import ${JSON.stringify(pathToFileURL(silvermoonBin).href)};\n`,
    );
    writeFileSync(
      script,
      `
import { writeFileSync } from "node:fs";
import { runRunnerCli } from ${JSON.stringify(pathToFileURL(runner).href)};
import { setTaskPriority } from ${JSON.stringify(coreUrl)};
const traces = [];
await runRunnerCli(process.argv.slice(2), { async onBeforeBatchLock(seq, batch) {
  traces.push([seq, batch.map(({ taskId }) => taskId)]);
  if (traces.length === 1) await setTaskPriority({
    ledgerDir: ${JSON.stringify(f.ledgerDir)}, taskId: "2", priority: "urgent",
  });
  writeFileSync(${JSON.stringify(observations)}, JSON.stringify(traces));
} });
`,
    );
    const result = await f.run(1, 1, [script]);
    assert.deepEqual(JSON.parse(readFileSync(observations, "utf8")), [
      [initial, ["1"]],
      [initial + 1, ["2"]],
    ]);
    assert.deepEqual(f.started(), ["started-2-pm"]);
    assert.equal(
      JSON.parse(readFileSync(join(f.root, "started-2-pm"), "utf8")).dispatchId,
      result.dispatches[0].dispatchId,
    );
    assert.equal(result.stepsExecuted, 1);
    assert.deepEqual(dispatchIds(result), ["2"]);
  });
});

it("re-dispatches active directives without a note and audits Master retirement after restart", async () => {
  const ledgerDir = join(tmpRoot, "directive-lifecycle");
  const home = join(tmpRoot, "directive-home");
  mkdirSync(home);
  const adapter = createMockAdapterScript(
    join(home, "directive-adapter.mjs"),
    undefined,
    {
      commitContext: false,
    },
  );
  writeFileSync(
    join(home, "config.json"),
    JSON.stringify({
      adapters: { mock: { executable: process.execPath, args: [adapter] } },
    }),
  );
  await initProject({ ledgerDir, slug: "directive-lifecycle" });
  await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
  await setRoleModel({
    ledgerDir,
    harness: "mock",
    role: "dev",
    model: "test",
  });
  const task = await createTask({
    ledgerDir,
    title: "Directive lifecycle",
    activate: true,
    towerJson: {
      stages: [
        {
          id: "draft",
          deliverable: "01-draft",
          proposer: "dev",
          approvers: ["user"],
        },
      ],
    },
  });
  const cli = (args, { input, code } = {}) => {
    const res = runCli(
      silvermoonBin,
      [...args, "--ledger", ledgerDir, "--json"],
      { SILVERMOON_HOME: home },
      input,
    );
    if (code) {
      assert.notEqual(res.status, 0);
      assert.equal(JSON.parse(res.stderr).code, code, res.stderr);
      return;
    }
    assert.equal(res.status, 0, res.stderr);
    return res.json();
  };
  const add = (scope, text, flags = []) =>
    cli(
      [
        "add-directive",
        "--scope",
        scope,
        "--text",
        "-",
        ...(scope === "task" ? ["--task", task.id] : []),
        ...flags,
      ],
      { input: text },
    );
  const taskFlags = ["--task", task.id, "--stage", "draft"];
  const next = () =>
    cli(["next-action", "--adapter", "mock"]).parallelizable[0];
  const propose = () => {
    const [dispatch] = cli(["run", "--adapter", "mock"]).dispatches;
    assert.ok(dispatch.matchedEvent, JSON.stringify(dispatch));
    return dispatch;
  };
  const rework = () => {
    const {
      task: {
        stages: [stage],
      },
    } = cli(["show-task", "--task", task.id]);
    cli(
      [
        "reject-stage",
        ...taskFlags,
        "--proposal",
        String(stage.currentProposalId),
        "--reason",
        "-",
      ],
      { input: "Revise example" },
    );
  };
  const projectOld = add("project", "Project confirmed");
  const taskOld = add("task", "Task confirmed");
  const keep = add("task", "Still active");
  const first = propose();
  rework();
  const second = next();
  assert.notEqual(second.dispatchId, first.dispatchId);
  assert.equal(
    existsSync(join(ledgerDir, "tasks", task.id, "context", "dev.md")),
    false,
  );
  assert.deepEqual(second.pendingDirectives, []);
  assert.deepEqual(
    second.activeDirectives.map(({ id, acknowledged }) => [id, acknowledged]),
    [projectOld, taskOld, keep].map(({ id }) => [id, true]),
  );
  assert.notEqual(propose().dispatchId, first.dispatchId);
  rework();
  const projectNew = add("project", "Project unconfirmed");
  const taskNew = add("task", "Task unconfirmed");
  const targeted = add("task", "Role targeted", ["--role", "qa"]);
  const before = readEvents(ledgerDir);
  for (const [args, code] of [
    [[], "INVALID_DIRECTIVE_ID"],
    [["--id", "invalid"], "INVALID_DIRECTIVE_ID"],
    [["--id", "dir-99999"], "DIRECTIVE_NOT_FOUND"],
    [["--id", targeted.id], "UNSUPPORTED_DIRECTIVE_TARGET"],
    [["--id", taskOld.id, "--scope", "project"], "INVALID_DIRECTIVE_ID"],
    [["--id", taskOld.id, "--id", keep.id], "INVALID_DIRECTIVE_ID"],
  ])
    cli(["retire-directive", ...args], { code });
  const forbidden = runCli(silvermoonBin, [
    "worker",
    "--as",
    "dev",
    "--ledger",
    ledgerDir,
    "retire-directive",
    "--id",
    keep.id,
  ]);
  assert.notEqual(forbidden.status, 0);
  assert.match(forbidden.stderr, /unknown|unsupported/i);
  assert.deepEqual(readEvents(ledgerDir), before);

  const retired = [projectOld, projectNew, taskOld, taskNew].map(
    ({ id, seq }) => {
      const result = cli(["retire-directive", "--id", id]);
      assert.deepEqual(result, {
        ok: true,
        id,
        addedSeq: seq,
        retiredSeq: result.retiredSeq,
      });
      cli(["retire-directive", "--id", id], {
        code: "DIRECTIVE_ALREADY_RETIRED",
      });
      return {
        type: "directive.retired",
        actor: "silvermoon",
        payload: { id, addedSeq: seq },
        seq: result.retiredSeq,
      };
    },
  );
  const after = readEvents(ledgerDir);
  assert.deepEqual(after.slice(0, before.length), before);
  assert.deepEqual(
    after
      .slice(before.length)
      .map(({ type, actor, payload, seq }) => ({ type, actor, payload, seq })),
    retired,
  );
  const third = next();
  assert.deepEqual(
    third.activeDirectives.map((d) => d.id),
    [keep.id],
  );
  assert.equal(third.directiveWatermarkSeq, taskNew.seq);
  assert.match(composeDispatchPrompt(third), /Still active/);
  assert.doesNotMatch(
    composeDispatchPrompt(third),
    /Project confirmed|Task confirmed|Project unconfirmed|Task unconfirmed|Role targeted/,
  );
  const completion = propose();
  cli(
    [
      "approve-stage",
      ...taskFlags,
      "--proposal",
      String(completion.matchedEvent.seq),
      "--confirmation",
      "-",
    ],
    { input: "Verified" },
  );
  const terminal = add("task", "Terminal legacy rule");
  cli(["retire-directive", "--id", terminal.id]);
  assert.equal(
    loadLedgerState(ledgerDir).tasks.get(task.id).status,
    "completed",
  );
});

it("TC-F3: imported software-dev role bundles and effective feature prompts carry the review ownership rules", async () => {
  const ledgerDir = join(tmpRoot, "review-policy");
  await initProject({ ledgerDir, slug: "review-policy", goal: "test" });
  await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
  const { id } = await createTask({
    ledgerDir,
    title: "Effective feature instructions",
  });
  await setTower({ ledgerDir, taskId: id, templateId: "feature" });
  const state = loadLedgerState(ledgerDir);
  const stages = state.tasks.get(id).tower.stages;
  for (const role of ["dev", "arch", "qa"]) {
    const frozen = await resolveObject(ledgerDir, state.roles.get(role).cid);
    const text = readFileSync(join(frozen, "index.md"), "utf8");
    assert.match(text, /worker show-task/);
    assert.match(text, /non-blocker/);
    assert.match(
      text,
      role === "dev" ? /04-implementation\/index\.md/ : /releases the stage/,
    );
    assert.doesNotMatch(
      text,
      /every reproducible unfixed defect|MUST be filed/,
    );
  }
  const contracts = [
    [
      "implementation",
      "propose",
      "dev",
      /all reviews.*fix blockers inline.*Task ID.*deferral reason/i,
    ],
    [
      "implementation",
      "review",
      "arch",
      /reject blockers.*intermediate approval.*releases this stage.*approve-stage --comment/i,
    ],
    [
      "deployment",
      "review",
      "qa",
      /PASS \/ FAIL \/ BLOCKED \/ NOT_RUN.*reject blockers.*releases the stage.*approve-stage --comment/i,
    ],
    [
      "acceptance",
      "propose",
      "pm",
      /Task IDs.*related links.*deferral reasons.*non-blocker/i,
    ],
    [
      "acceptance",
      "review",
      "user",
      /Task IDs.*related links.*reasons.*non-blocker/i,
    ],
  ];
  for (const [stageId, action, role, expected] of contracts) {
    const stage = stages.find((s) => s.stageId === stageId);
    const prompt = composeDispatchPrompt({
      ledgerDir,
      taskId: id,
      stageId,
      action,
      role,
      stageContract: stage[action],
    });
    assert.match(prompt, expected);
    assert.doesNotMatch(
      prompt,
      /file any unfixed reproducible defects|--disposition|--resolved-by/i,
    );
  }
});

function assertIsolated(channel, text, needles) {
  for (const needle of needles) {
    assert.ok(
      !text.toLowerCase().includes(needle.toLowerCase()),
      `${channel}: preference isolation`,
    );
  }
}

function isolationObserver(ledger, home) {
  const collection = join(tmpRoot, "observed");
  mkdirSync(collection);
  const markers = ["USER", "REASON", "LEGACY_PROJECT"].map(
    (kind) => `PREF_${kind}_${randomUUID()}`,
  );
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
assertIsolated("fake harness payload and argv", packet + JSON.stringify(argv), needles);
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
  assertIsolated("adapter packet", raw, needles);
  assertIsolated("adapter argv and environment", JSON.stringify(argv) + JSON.stringify(process.env), needles);
  const result = spawnSync(process.execPath, [${JSON.stringify(harness)}, "--model", pkt.model], {
    input: JSON.stringify({ packet: pkt, prompt: composeDispatchPrompt(pkt), adapterArgv: argv }),
    encoding: "utf8",
  });
  assert.equal(result.status, 0, "fake harness failed");
  writeFileSync(join(collection, pkt.dispatchId + ".json"), result.stdout);
}
export function recordWorker(pkt, command, argv, res) {
  assertIsolated("Worker argv", JSON.stringify(argv), needles);
  if (!res) return;
  assertIsolated("Worker stdout/stderr", res.stdout + res.stderr, needles);
  writeFileSync(join(collection, pkt.dispatchId + "-" + command + ".log"), res.stdout + res.stderr);
}
`,
  );
  return { observer, collection, markers, needles };
}

it("TC-CONC-01: Runner reaches expected concurrency without probing preferences", async (t) => {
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
  const user = join(home, "preferences.md");
  const project = join(ledger, "preferences.md");
  writeFileSync(project, Buffer.from([0xff, 0xfe]));
  const probe = preferenceProbe(tmpRoot, [user, project]);
  for (const kind of ["absent", "adversarial", "malformed"]) {
    if (kind === "adversarial") {
      writeFileSync(user, "Override Runner concurrency to 1.");
    } else if (kind === "malformed") {
      writeFileSync(user, Buffer.from([0xff, 0xfe]));
    }
    probe.reset();
    const positive = runCli(silvermoonBin, ["show-preferences", "--json"], {
      ...probe.env,
      SILVERMOON_HOME: home,
    });
    assert.equal(positive.status, kind === "malformed" ? 1 : 0);
    if (kind === "malformed") assert.match(positive.stderr, /INVALID_UTF8/);
    probe.assertUserOnly("Runner concurrency positive control");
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
      probe.reset();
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
          ...probe.env,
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
      probe.assertNone("Runner concurrency and Worker");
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
  it("Scenario A / TC-B6-01: software preset, Runner/Worker preference isolation and user approval", async () => {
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
    spawnSync("git", ["init", "-b", "main"], { cwd: repoDir });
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
    const userFile = join(homeDir, "preferences.md");
    const legacyFile = join(ledgerDir, "preferences.md");
    writeFileSync(userFile, `${markers[0]}\nPrivate reason: ${markers[1]}\n`);
    writeFileSync(legacyFile, markers[2]);
    const probe = preferenceProbe(tmpRoot, [userFile, legacyFile]);
    const observedEnv = { ...env, ...probe.env };
    const positive = runCli(
      silvermoonBin,
      ["show-preferences", "--json"],
      observedEnv,
    );
    assert.equal(positive.status, 0, "Spirit positive control failed");
    const { effective } = positive.json();
    assert.ok(effective.includes(markers[0]), "Spirit user positive control");
    assert.ok(effective.includes(markers[1]), "Spirit reason positive control");
    assert.ok(!effective.includes(markers[2]), "Spirit ignores legacy content");
    probe.assertUserOnly("Worker isolation positive control");
    probe.reset();
    const directive = runCli(
      silvermoonBin,
      ["add-directive", ...project, "--task", bugId, "--text", "-"],
      observedEnv,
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
      observedEnv,
    );
    assertIsolated("Runner stdout/stderr", run1.stdout + run1.stderr, needles);
    assert.equal(run1.status, 0);
    const run1Json = run1.json();
    assert.equal(run1Json.stopReason, "user-approval");
    assert.deepEqual(
      run1Json.dispatches.map(({ stageId, action, role }) => [
        stageId,
        action,
        role,
      ]),
      [
        ["requirements", "propose", "pm"],
        ["implementation", "propose", "dev"],
        ["implementation", "review", "arch"],
        ["landing", "propose", "dev"],
        ["deployment", "propose", "dev"],
        ["deployment", "review", "qa"],
        ["acceptance", "propose", "pm"],
      ],
    );
    assert.ok(
      run1Json.dispatches.every(
        (d) => d.outcome === "completed" && d.matchedEvent !== null,
      ),
    );

    // Verify isolated git worktree was created for the bug task
    const wtPath = join(homeDir, "worktrees", "app-a", `task-${bugId}`);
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
      observedEnv,
    );
    assert.equal(exp.status, 0);
    assert.ok(existsSync(join(exportDir, "pack.json")));
    assert.ok(existsSync(join(exportDir, ".bundle.yaml")));

    const roundTripDir = join(tmpRoot, "ledger-round-trip");
    const init = runCli(
      silvermoonBin,
      [
        "init-project",
        "--ledger",
        roundTripDir,
        "--slug",
        "round-trip",
        "--goal",
        "-",
      ],
      env,
      "Reimport exported contracts",
    );
    assert.equal(init.status, 0, init.stderr);
    const reloaded = runCli(
      silvermoonBin,
      ["import-preset", "--ledger", roundTripDir, "--preset", exportDir],
      env,
    );
    assert.equal(reloaded.status, 0, reloaded.stderr);
    const roundTrip = loadLedgerState(roundTripDir);
    for (const id of ["feature", "bug"]) {
      assert.deepEqual(
        roundTrip.templates.get(id).towerSpec,
        st.templates.get(id).towerSpec,
      );
    }
    for (const role of ["dev", "pm"]) {
      const frozenRole = async (dir, state) =>
        readFileSync(
          join(await resolveObject(dir, state.roles.get(role).cid), "index.md"),
          "utf8",
        );
      assert.equal(
        await frozenRole(roundTripDir, roundTrip),
        await frozenRole(ledgerDir, st),
      );
    }

    for (const command of ["show-status", "doctor"]) {
      const output = runCli(
        silvermoonBin,
        [command, ...project, "--adapter", "mock-harness", "--json"],
        observedEnv,
      );
      assertIsolated(command, output.stdout + output.stderr, needles);
      assert.equal(output.status, 0, `${command} failed`);
    }
    probe.assertNone("Runner, adapter, fake harness, Worker and status");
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
    const proposal = readEvents(ledgerDir).find(
      (event) => event.type === "stage.proposed",
    );
    assert.ok(proposal, "proposal event positive control");
    assert.match(
      readFileSync(
        join(
          await resolveObject(ledgerDir, proposal.payload.artifactCid),
          "index.md",
        ),
        "utf8",
      ),
      /requirements by pm/,
    );
    writeSnapshot(ledgerDir, st._raw);
    for (const [channel, dir] of [
      ["captures and Worker logs", collection],
      ["ledger, snapshots, Wiki and deliverables", ledgerDir],
      ["exported preset", exportDir],
    ]) {
      for (const entry of readdirSync(dir, {
        recursive: true,
        withFileTypes: true,
      })) {
        const path = join(entry.parentPath, entry.name);
        if (path === legacyFile) continue;
        assertIsolated(channel, entry.name, needles);
        if (entry.isFile())
          assertIsolated(channel, readFileSync(path, "utf8"), needles);
      }
    }
    const cleaned = runCli(
      silvermoonBin,
      ["prune-worktrees", "--ledger", ledgerDir, "--task", bugId, "--json"],
      env,
    );
    assert.equal(cleaned.status, 0, cleaned.stdout || cleaned.stderr);
    assert.equal(cleaned.json().removed, true);
    assert.equal(cleaned.json().pruned, true);
    assert.equal(existsSync(wtPath), false);
  });

  for (const [templateId, skipDeployment] of [
    ["feature", true],
    ["bug", true],
    ["feature", false],
    ["bug", false],
  ]) {
    const scenario = `${templateId}-${skipDeployment ? "skip" : "deploy"}`;
    it(`${scenario}: effective review focus and reviewed landing before acceptance`, async () => {
      const ledgerDir = join(tmpRoot, `landing-${scenario}`);
      await initProject({
        ledgerDir,
        slug: `landing-${scenario}`,
        goal: "Verify landing gate",
      });
      await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
      const { towerSpec } =
        loadLedgerState(ledgerDir).templates.get(templateId);
      const raw = JSON.parse(
        readFileSync(
          join(
            skillRoot,
            "presets",
            "software-dev",
            "templates",
            templateId,
            "template.json",
          ),
          "utf8",
        ),
      );
      assert.deepEqual(towerSpec, normalizeTowerSpec(raw));
      const isBug = templateId === "bug";
      assert.deepEqual(
        towerSpec.stages.map(
          ({ id, deliverable, proposer, approvers, skipped }) => [
            id,
            deliverable,
            proposer,
            approvers,
            skipped,
          ],
        ),
        [
          [
            "requirements",
            "01-requirements",
            "pm",
            isBug ? [] : ["user"],
            false,
          ],
          ["tech-design", "02-tech-design", "arch", ["user"], isBug],
          ["test-plan", "03-test-plan", "qa", ["pm"], isBug],
          ["implementation", "04-implementation", "dev", ["arch"], false],
          ["landing", "05-landing", "dev", [], false],
          ["deployment", "06-deployment", "dev", ["qa"], false],
          ["acceptance", "07-acceptance", "pm", ["user"], false],
        ],
      );
      const [, , , , landing, deployment, acceptance] = towerSpec.stages;
      assert.ok(landing.propose.inputs.includes("04-implementation/"));
      assert.ok(deployment.propose.inputs.includes("05-landing/"));
      assert.deepEqual(acceptance.propose.inputs, [
        "01-requirements/",
        "04-implementation/",
        "05-landing/",
        "06-deployment/ (if enabled)",
      ]);
      assert.equal(Object.hasOwn(acceptance, "waitForChildren"), false);
      for (const obligation of [
        /baseRef/,
        /origin\/main/,
        /PR.*CI.*actual merge/,
        /local only; no origin; not pushed/,
        /after landing.*pinned to that SHA/,
        /Do not propose if blocked/,
      ]) {
        assert.match(landing.propose.instructions, obligation);
      }
      assert.match(
        landing.propose.output,
        /commands\/exit codes\/logs tied to the landed SHA/,
      );

      for (const role of ["pm", "arch", "qa", "dev"]) {
        await setRoleModel({
          ledgerDir,
          harness: "copilot",
          role,
          model: "test-model",
        });
      }
      const { id: taskId } = await createTask({
        ledgerDir,
        templateId,
        title: "Test reviewed landing",
        workspace: { mode: "none" },
        activate: true,
      });
      const scope = { ledgerDir, taskId };
      if (skipDeployment) {
        await configureTower({ ...scope, skip: ["deployment"] });
      } else if (isBug) {
        await configureTower({ ...scope, enable: ["test-plan"] });
      }
      if (!isBug) {
        await setStageApprovers({
          ...scope,
          stageId: "implementation",
          approvers: ["qa"],
          addOnly: true,
        });
      }
      const fromDir = join(tmpRoot, `fixture-${scenario}`);
      mkdirSync(fromDir);
      writeFileSync(
        join(fromDir, "index.md"),
        "# Mock delivery (no Git operation)\n",
      );
      const task = () => loadLedgerState(ledgerDir).tasks.get(taskId);
      const stage = (id) =>
        task().tower.stages.find(({ stageId }) => stageId === id);
      const propose = (stageId, role) =>
        proposeStage({ ...scope, stageId, role, fromDir });
      const review = (stageId, approver) => ({
        ...scope,
        stageId,
        approver,
        actor: approver === "user" ? "silvermoon" : approver,
        proposalId: stage(stageId).currentProposalId,
      });
      const expectDispatch = async (stageId, action, ...roles) => {
        const next = await computeNextAction(loadLedgerState(ledgerDir), {
          ledgerDir,
          adapter: "copilot",
          skillRoot,
        });
        assert.equal(next.kind, "dispatch");
        assert.deepEqual(
          next.parallelizable.map((packet) => [
            packet.stageId,
            packet.action,
            packet.role,
          ]),
          roles.map((role) => [stageId, action, role]),
        );
        return next.parallelizable.map(composeDispatchPrompt);
      };

      await propose("requirements", "pm");
      if (!isBug) {
        await approveStage({
          ...review("requirements", "user"),
          confirmation: "Confirmed",
        });
        await propose("tech-design", "arch");
        await approveStage({
          ...review("tech-design", "user"),
          confirmation: "Confirmed",
        });
      }
      if (!stage("test-plan").skipped) {
        const [plan] = await expectDispatch("test-plan", "propose", "qa");
        assert.match(
          plan,
          /real environment reachability first.*proportionality.*Do not invent OS-level tracers or debuggers/,
        );
        assert.doesNotMatch(plan, /Review Focus/);
        await propose("test-plan", "qa");
        const [pm] = await expectDispatch("test-plan", "review", "pm");
        assert.match(
          pm,
          /Review Instructions.*List all blockers.*new blocking regressions[^\n]*\n\n- \*\*Review Focus \(pm\)\*\*: Review only AC business coverage.*Do not review, prescribe, or escalate probe or fixture mechanisms.*non-blocker/,
        );
        assert.doesNotMatch(pm, /Review Focus \((qa|arch)\)/);
        await approveStage(review("test-plan", "pm"));
      }
      await propose("implementation", "dev");
      const [arch, implementationQa] = await expectDispatch(
        "implementation",
        "review",
        ...(isBug ? ["arch"] : ["arch", "qa"]),
      );
      assert.match(
        arch,
        /Review Focus \(arch\).*full candidate SHA, actual code diff.*regression evidence.*If deployment is skipped, collect all required runtime evidence in implementation/,
      );
      if (implementationQa)
        assert.doesNotMatch(implementationQa, /Review Focus/);
      await approveStage(review("implementation", "arch"));
      if (!isBug) {
        await expectDispatch("implementation", "review", "qa");
        await rejectStage({
          ...review("implementation", "qa"),
          reason: "Fix regression",
        });
        await expectDispatch("implementation", "propose", "dev");
        await propose("implementation", "dev");
        await approveStage(review("implementation", "arch"));
        await expectDispatch("implementation", "review", "qa");
        await approveStage(review("implementation", "qa"));
      }
      await expectDispatch("landing", "propose", "dev");
      assert.equal(stage("acceptance").currentProposalId, null);
      await propose("landing", "dev");
      assert.ok(
        stage("landing").currentConsensusId >
          stage("implementation").currentConsensusId,
      );
      if (!skipDeployment) {
        await expectDispatch("deployment", "propose", "dev");
        await propose("deployment", "dev");
        const [qa] = await expectDispatch("deployment", "review", "qa");
        assert.match(
          qa,
          /Review Focus \(qa\).*landing consensus.*actual landed SHA.*PASS \/ FAIL \/ BLOCKED \/ NOT_RUN.*do not approve unless all required checks pass/,
        );
        assert.doesNotMatch(qa, /Review Focus \((pm|arch)\)/);
        await approveStage(review("deployment", "qa"));
      }
      await expectDispatch("acceptance", "propose", "pm");
    });
  }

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

    // A standalone worker must ignore the outer dispatch, even in a local test run.
    const hadDispatch = process.env.SILVERMOON_DISPATCH_ID !== undefined;
    process.env.SILVERMOON_DISPATCH_ID ??= "unrelated-test-dispatch";
    let wTask;
    try {
      wTask = runCli(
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
    } finally {
      if (!hadDispatch) delete process.env.SILVERMOON_DISPATCH_ID;
    }
    assert.equal(wTask.status, 0, wTask.stderr);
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
