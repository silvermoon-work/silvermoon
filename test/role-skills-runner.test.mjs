import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  renameSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, relative, resolve } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import {
  addDirective,
  composeDispatchPrompt,
  computeNextAction,
  createTask,
  defineRole,
  getObjectCacheRoot,
  getCurrentSegmentPath,
  initProject,
  loadLedgerState,
  measureStageConvergence,
  openRunnerSessions,
  parseSessionPolicy,
  readEvents,
  retryStage,
  resolveWorkspaceRuntime,
  resolveStorage,
  setRoleModel,
  stageBasis,
  transact,
} from "../src/core.mjs";
import { recordDispatchLaunch } from "../src/dispatch-comparisons.mjs";

const repo = resolve(import.meta.dirname, "..");
const bin = join(repo, "bin", "silvermoon.mjs");
const coreUrl = pathToFileURL(join(repo, "lib", "core.mjs")).href;
const win = process.platform === "win32";
const skill = (name) =>
  `---\nname: ${name}\ndescription: Check ${name}.\n---\nPRIVATE_BODY`;

function run(command, args, options = {}) {
  const res = spawnSync(command, args, {
    encoding: "utf8",
    timeout: 30000,
    ...options,
  });
  assert.ifError(res.error);
  return res;
}

function success(res) {
  assert.equal(res.status, 0, res.stderr || res.stdout);
  return res.stdout;
}

async function setup(
  t,
  {
    harness = "copilot",
    worktree = false,
    invalid = false,
    unique = false,
    stages = [
      { id: "work", proposer: "dev", approvers: [], deliverable: "01-work" },
    ],
  } = {},
) {
  const root = mkdtempSync(join(tmpdir(), "sm-skills-run-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const ledgerDir = join(root, "Ledger \u7a7a\u95f4");
  await initProject({ ledgerDir, slug: "skills-run", goal: "Test dispatch" });
  const source = join(root, "source");
  for (const [name, contents] of [
    ["one", skill("one")],
    ["two", skill("two")],
    ...(invalid ? [["bad", "PRIVATE_BAD_HEADER"]] : []),
  ]) {
    const dir = join(source, "skills", name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "SKILL.md"), contents);
  }
  writeFileSync(
    join(source, "index.md"),
    `---\nid: dev\n---\n# dev\n${unique ? root : ""}`,
  );
  const { cid } = await defineRole({ ledgerDir, fromDir: source });
  await setRoleModel({ ledgerDir, role: "dev", harness, model: "test-model" });
  if (stages.some(({ approvers }) => approvers.includes("qa"))) {
    const qa = join(root, "qa");
    mkdirSync(qa);
    writeFileSync(join(qa, "index.md"), "---\nid: qa\n---\n# qa\n");
    await defineRole({ ledgerDir, fromDir: qa });
    await setRoleModel({
      ledgerDir,
      role: "qa",
      harness,
      model: "test-model",
    });
  }
  let workspace;
  if (worktree) {
    const path = join(root, "worktree-source");
    mkdirSync(path);
    success(run("git", ["init", "-q"], { cwd: path }));
    writeFileSync(join(path, "tracked.txt"), "keep");
    success(run("git", ["add", "tracked.txt"], { cwd: path }));
    success(
      run(
        "git",
        [
          "-c",
          "user.name=Test",
          "-c",
          "user.email=test@example.com",
          "commit",
          "-qm",
          "Initial",
        ],
        { cwd: path },
      ),
    );
    workspace = { mode: "git-worktree", path };
  }
  const task = await createTask({
    ledgerDir,
    title: "Test Runner",
    towerJson: {
      stages,
    },
    workspace,
    activate: true,
  });
  return { root, ledgerDir, task, cid };
}

function makeShims(shims) {
  const names = ["copilot", "codex", "claude"];
  mkdirSync(shims);
  if (win) {
    // A native entrypoint observes the actual Windows argument boundaries.
    const source = join(shims, "Capture.cs");
    const exe = join(shims, "copilot.exe");
    writeFileSync(
      source,
      `
using System;
using System.IO;
using System.Text;
public class Capture {
  public static void Main(string[] args) {
    if (Array.IndexOf(args, "--help") >= 0) {
      Console.WriteLine(Environment.GetEnvironmentVariable("SM_HELP"));
      return;
    }
    Console.WriteLine(Convert.ToBase64String(Encoding.UTF8.GetBytes(Environment.CurrentDirectory)));
    using (var buffer = new MemoryStream()) {
      if (Array.IndexOf(args, "--no-ask-user") >= 0) Console.OpenStandardInput().CopyTo(buffer);
      Console.WriteLine(Convert.ToBase64String(buffer.ToArray()));
    }
    foreach (string arg in args) Console.WriteLine(Convert.ToBase64String(Encoding.UTF8.GetBytes(arg)));
  }
}`,
    );
    success(
      run(
        join(
          process.env.SystemRoot,
          "System32",
          "WindowsPowerShell",
          "v1.0",
          "powershell.exe",
        ),
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          "Add-Type -Path $env:SM_CAPTURE_SOURCE -OutputAssembly $env:SM_CAPTURE_EXE -OutputType ConsoleApplication -ErrorAction Stop",
        ],
        {
          env: {
            ...process.env,
            SM_CAPTURE_SOURCE: source,
            SM_CAPTURE_EXE: exe,
          },
        },
      ),
    );
    for (const name of names.slice(1))
      copyFileSync(exe, join(shims, `${name}.exe`));
    return (out) => {
      const [cwd, stdin, ...args] = out
        .replace(/\r?\n$/, "")
        .split(/\r?\n/)
        .map((value) => Buffer.from(value, "base64").toString("utf8"));
      return { cwd, stdin, args };
    };
  }
  const script = `#!/usr/bin/env node
import { readFileSync } from "node:fs";
const args = process.argv.slice(2);
if (args.includes("--help")) {
  console.log(process.env.SM_HELP ?? "");
  process.exit(0);
}
const stdin = args.includes("--no-ask-user") ? readFileSync(0, "utf8") : "";
console.log(JSON.stringify({ cwd: process.cwd(), stdin, args }));
`;
  for (const name of names)
    writeFileSync(join(shims, name), script, { mode: 0o755 });
  return JSON.parse;
}

function shimEnv(shims) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !/^(?:path|node_options)$/i.test(key),
    ),
  );
  return { ...env, PATH: [shims, dirname(process.execPath)].join(delimiter) };
}

function worktreeState(cwd) {
  return {
    paths: readdirSync(cwd, { recursive: true }).sort(),
    git: success(run("git", ["status", "--porcelain"], { cwd })),
  };
}

test("worktree reuse accepts equivalent repository root spellings but rejects subdirectories", async (t) => {
  const { root, ledgerDir, task } = await setup(t, { worktree: true });
  const storage = resolveStorage({
    homeDir: join(root, "home"),
    ledgerOption: ledgerDir,
  });
  const original = loadLedgerState(ledgerDir).tasks.get(task.id);
  const configured = original.workspace.path;
  const canonical = realpathSync.native(configured);
  const paths = [configured];
  if (relative(configured, canonical)) paths.push(canonical);
  else if (win) t.diagnostic("TEMP has no distinct 8.3 spelling");
  mkdirSync(join(configured, "subdirectory"));

  const ensure = (path) =>
    resolveWorkspaceRuntime(
      ledgerDir,
      { ...original, workspace: { ...original.workspace, path } },
      { ensure: true, storage },
    );
  const registrations = () =>
    success(
      run("git", ["worktree", "list", "--porcelain"], { cwd: canonical }),
    );
  const before = registrations();
  for (const path of paths) {
    await assert.rejects(async () => ensure(join(path, "subdirectory")), {
      code: "WORKSPACE_MISMATCH",
      message: /configured source is not the Git working tree root/,
    });
  }
  assert.equal(registrations(), before);
  const initial = await ensure(configured);
  const metaPath = join(ledgerDir, "tasks", task.id, ".worktree-meta.json");
  const metadata = readFileSync(metaPath, "utf8");
  const registered = registrations();
  for (const path of paths) assert.equal((await ensure(path)).cwd, initial.cwd);
  assert.equal(readFileSync(metaPath, "utf8"), metadata);
  assert.equal(registrations(), registered);

  if (paths.length > 1) {
    const legacy = JSON.parse(metadata);
    legacy.ledgerRealPath = realpathSync(ledgerDir);
    legacy.worktreeRealPath = realpathSync(initial.cwd);
    writeFileSync(metaPath, JSON.stringify(legacy));
    assert.equal((await ensure(canonical)).cwd, initial.cwd);
    assert.deepEqual(JSON.parse(readFileSync(metaPath, "utf8")), legacy);
  }
});

test("the three real adapters transport the same full prompt to isolated local harnesses", async (t) => {
  const { root, ledgerDir, task } = await setup(t, { worktree: true });
  const storage = resolveStorage({
    homeDir: join(root, "home"),
    ledgerOption: ledgerDir,
  });
  const state = loadLedgerState(ledgerDir);
  const next = await computeNextAction(state, {
    ledgerDir,
    storage,
    adapter: "copilot",
  });
  const [pkt] = next.parallelizable;
  pkt.workspace = await resolveWorkspaceRuntime(
    ledgerDir,
    state.tasks.get(task.id),
    {
      ensure: true,
      storage,
    },
  );
  assert.equal(pkt.workspace.mode, "git-worktree");
  const cwd = pkt.workspace.cwd;
  const before = worktreeState(cwd);
  const prompt = composeDispatchPrompt(pkt);
  const shims = join(root, "shims");
  const decode = makeShims(shims);
  const env = shimEnv(shims);
  for (const name of ["copilot", "codex", "claude"]) {
    for (const [help, enabled] of [
      ["", false],
      [
        "  --json-schema <file>  Supply a schema\n  --output-format <format>  [possible values: text, yaml]\nExamples:\n  harness --output-format json",
        false,
      ],
      [
        "  --output-format <format>  Output format: 'text' or 'stream-json'",
        false,
      ],
      [
        "  --json  Emit JSONL\n  --output-format <format>\n    Output format: 'text' or 'json' [possible values: text, json]",
        true,
      ],
    ]) {
      const structured = enabled
        ? name === "codex"
          ? ["--json"]
          : ["--output-format", "json"]
        : [];
      const result = run(
        process.execPath,
        [join(repo, "adapters", `${name}.mjs`)],
        {
          env: { ...env, SM_HELP: help },
          input: JSON.stringify(pkt),
        },
      );
      const captured = decode(success(result));
      assert.equal(
        relative(realpathSync.native(cwd), realpathSync.native(captured.cwd)),
        "",
      );
      if (name === "copilot") {
        assert.equal(captured.stdin, prompt);
        assert.deepEqual(captured.args, [
          "--allow-all-tools",
          "--allow-all-paths",
          "--no-ask-user",
          ...structured,
          "--model",
          pkt.model,
        ]);
      } else {
        assert.deepEqual(
          captured.args,
          name === "codex"
            ? ["exec", ...structured, "--model", pkt.model, prompt]
            : ["-p", prompt, ...structured, "--model", pkt.model],
        );
      }
    }
    for (const name of ["one", "two"]) {
      const path = join(
        getObjectCacheRoot(ledgerDir),
        pkt.roleCid,
        "skills",
        name,
        "SKILL.md",
      );
      assert.ok(prompt.includes(`\`${path}\``) && existsSync(path));
    }
  }
  assert.deepEqual(worktreeState(cwd), before);
});

test(
  "Windows batch shims receive multibyte prompts over stdin",
  { skip: !win },
  async (t) => {
    const { root, ledgerDir } = await setup(t);
    const {
      parallelizable: [pkt],
    } = await computeNextAction(loadLedgerState(ledgerDir), {
      ledgerDir,
      adapter: "copilot",
    });
    const shims = join(root, "batch");
    mkdirSync(shims);
    writeFileSync(
      join(shims, "capture.mjs"),
      `import { readFileSync } from "node:fs";
const args = process.argv.slice(2);
if (args.includes("--help")) console.log("  --json  Emit JSONL\\n  --output-format <format>  Output format: \\"text\\" (default), \\"json\\" (single result), or \\"stream-json\\"");
else console.log(JSON.stringify({ args, stdin: readFileSync(0, "utf8") }));`,
    );
    for (const [name, args] of [
      [
        "copilot",
        [
          "--allow-all-tools",
          "--allow-all-paths",
          "--no-ask-user",
          "--output-format",
          "json",
        ],
      ],
      ["codex", ["exec", "-", "--json"]],
      ["claude", ["-p", "--output-format", "json"]],
    ]) {
      writeFileSync(
        join(shims, `${name}.cmd`),
        '@echo off\r\nnode "%~dp0capture.mjs" %*\r\n',
      );
      const res = run(
        process.execPath,
        [join(repo, "adapters", `${name}.mjs`)],
        { env: shimEnv(shims), input: JSON.stringify(pkt) },
      );
      assert.deepEqual(JSON.parse(success(res)), {
        args: [...args, "--model", pkt.model],
        stdin: composeDispatchPrompt(pkt),
      });
      const invalid = run(
        process.execPath,
        [join(repo, "adapters", `${name}.mjs`)],
        {
          env: shimEnv(shims),
          input: JSON.stringify({ ...pkt, model: "unsafe&echo" }),
        },
      );
      assert.equal(invalid.status, 127);
      assert.match(invalid.stderr, /shell-safe model ID/);
    }
  },
);

function runnerEnv(root, script, sessionProtocol) {
  const home = join(root, "home");
  const adapter = join(root, "adapter.mjs");
  mkdirSync(home);
  writeFileSync(adapter, script);
  writeFileSync(
    join(home, "config.json"),
    JSON.stringify({
      adapters: {
        mock: {
          executable: process.execPath,
          args: [adapter],
          sessionProtocol,
        },
      },
    }),
  );
  return { ...process.env, SILVERMOON_HOME: home };
}

test("role sessions retain fixes and review findings across ordinary reopen and healthy stage transitions", async (t) => {
  const { root, ledgerDir, task } = await setup(t, {
    harness: "mock",
    stages: [
      {
        id: "work",
        proposer: "dev",
        approvers: ["qa"],
        deliverable: "01-work",
      },
      {
        id: "next",
        proposer: "dev",
        approvers: ["qa"],
        deliverable: "02-next",
      },
    ],
  });
  const captures = join(root, "observations.jsonl");
  const env = {
    ...runnerEnv(
      root,
      `
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import assert from "node:assert/strict";
import { composeDispatchPrompt } from ${JSON.stringify(coreUrl)};
const pkt = JSON.parse(readFileSync(0, "utf8"));
const { session, dispatchId, role, taskId, stageId } = pkt;
const prompt = composeDispatchPrompt(pkt);
const resume = session?.mode === "resume";
const emit = (fields) => writeFileSync(4, JSON.stringify({ v:1, dispatchId, ...fields })+"\\n");
appendFileSync(${JSON.stringify(captures)}, JSON.stringify({ dispatchId, role, stageId, mode:session?.mode, prompt })+"\\n");
const run = (command, args, input) => spawnSync(process.execPath, [
  pkt.cliPath,"worker","--as",role,"--ledger",pkt.ledgerDir,command,
  "--task",taskId,"--stage",stageId,...args,"--json"
], {encoding:"utf8", input});
const ok = (res) => {
  assert.equal(res.status,0,res.stderr || res.stdout);
  return JSON.parse(res.stdout);
};
assert.equal(process.env.SILVERMOON_DISPATCH_ID, dispatchId);
assert.equal(process.env.SILVERMOON_EXPECTED_PROPOSAL_ID, String(pkt.expectedProposalId));
const sessionId = session.sessionId ?? randomUUID();
const historyPath = join(${JSON.stringify(root)}, sessionId + ".json");
const history = resume ? JSON.parse(readFileSync(historyPath,"utf8")) : {role};
assert.equal(history.role, role);
emit({kind:"session", state:resume?"resumed":"created", sessionId});
emit({kind:"first-output"});
if (pkt.action === "review") {
  const text = readFileSync(join(pkt.currentDeliverablePath,"index.md"),"utf8");
  if (stageId === "next") {
    assert.deepEqual(history.findings, []);
    assert.match(text,/B1 fixed; B2 fixed/);
    ok(run("approve-stage",["--proposal",String(pkt.expectedProposalId)]));
  } else {
    const old = history.findings ?? ["B1", "B2"];
    if (history.proposal) {
      const stale = run("approve-stage",["--proposal",String(history.proposal)]);
      assert.notEqual(stale.status,0);
      assert.match(stale.stderr + stale.stdout,/STALE_DISPATCH|INVALID_PROPOSAL/);
    }
    const resolved = old.filter((id) => text.includes(id + " fixed"));
    const remaining = old.filter((id) => !resolved.includes(id) && id !== "R1");
    if (text.includes("R1 regression")) remaining.push("R1");
    const findings = "Verified fixes: " + resolved.join(", ") + "; open: " + remaining.join(", ");
    const args = ["--proposal",String(pkt.expectedProposalId)];
    if (remaining.length) ok(run("reject-stage",[...args,"--reason","-"],findings));
    else ok(run("approve-stage",[...args,"--comment","-"],findings));
    history.findings = remaining;
    history.proposal = pkt.expectedProposalId;
  }
} else {
  const { draftDir } = ok(run("prepare-draft",[]));
  const fixed = history.fixed ?? [];
  let suffix = "";
  if (stageId === "work" && resume) {
    if (!fixed.includes("B1")) {
      assert.match(prompt,/open: B1, B2/);
      fixed.push("B1");
    } else if (!fixed.includes("B2")) {
      assert.match(prompt,/open: B2/);
      fixed.push("B2");
      suffix = "; R1 regression";
    } else {
      assert.match(prompt,/open: R1/);
      fixed.push("R1");
    }
  }
  if (stageId === "next") {
    assert.deepEqual(fixed, ["B1","B2","R1"]);
    assert.equal(typeof pkt.expectedUpstreamConsensusId, "number");
  }
  history.fixed = fixed;
  const content = fixed.map((id) => id + " fixed").join("; ") + suffix || "Initial proposal";
  writeFileSync(join(draftDir,"deliverable","index.md"),content);
  const draftNote = join(draftDir,"context","draft.md");
  writeFileSync(draftNote,"Verified work: " + content);
  ok(run("propose-stage",["--from",join(draftDir,"deliverable"),"--summary",content]));
  ok(run("commit-context",["--from",draftDir,"--cleanup"]));
}
writeFileSync(historyPath, JSON.stringify(history));
console.log('SILVERMOON_USAGE {"usage":{"input_tokens":10,"output_tokens":0}}');
`,
      1,
    ),
    LOCALAPPDATA: join(root, "local"),
    XDG_STATE_HOME: join(root, "local"),
    IPAB_EVAL_RUN_ID: "session-regression",
  };
  const runner = (...extra) =>
    JSON.parse(
      success(
        run(
          process.execPath,
          [
            bin,
            "run",
            "--ledger",
            ledgerDir,
            "--adapter",
            "mock",
            "--max-rejections",
            "2",
            "--max-steps",
            "1",
            "--json",
            ...extra,
          ],
          { env },
        ),
      ),
    );
  const step = (...extra) => runner(...extra).dispatches[0];
  const eventFor = (row) =>
    readEvents(ledgerDir).find(({ seq }) => seq === row.matchedEvent.seq);
  const one = step();
  const reject = step();
  assert.equal(one.sessionResetReason, "no-local-session");
  assert.equal(reject.sessionResetReason, "no-local-session");
  assert.equal(
    eventFor(reject).payload.reason,
    "Verified fixes: ; open: B1, B2",
  );
  const partial = step();
  const partialReview = step();
  assert.equal(
    eventFor(partialReview).payload.reason,
    "Verified fixes: B1; open: B2",
  );
  assert.deepEqual(runner().dispatches, []);
  await retryStage({
    ledgerDir,
    taskId: task.id,
    stageId: "work",
    reason: "Finish B2 without losing B1.",
  });
  const repropose = step();
  const review = step();
  assert.equal(eventFor(review).payload.reason, "Verified fixes: B2; open: R1");
  await retryStage({
    ledgerDir,
    taskId: task.id,
    stageId: "work",
    reason: "Fix R1 without undoing B1 or B2.",
  });
  const resolveRegression = step();
  const approval = step();
  const nextProposal = step();
  for (const row of [
    partial,
    partialReview,
    repropose,
    review,
    resolveRegression,
    approval,
    nextProposal,
  ]) {
    assert.equal(row.outcome, "completed");
    assert.equal(row.sessionReused, true);
    assert.equal(row.sessionResetReason, null);
  }
  assert.match(
    eventFor(approval).payload.comment,
    /Verified fixes: R1; open: $/,
  );
  assert.doesNotMatch(
    JSON.stringify([one, reject, repropose, review, nextProposal]),
    /sessionId|copilotUsage/,
  );
  const observations = readFileSync(captures, "utf8")
    .trim()
    .split("\n")
    .map(JSON.parse);
  assert.deepEqual(
    observations.map(({ mode }) => mode),
    ["new", "new", ...Array(7).fill("resume")],
  );
  const [, , hotProposal, , reopenedProposal, hotReview] = observations;
  assert.match(
    hotProposal.prompt,
    /^These instructions and authorizations replace all prior/,
  );
  assert.match(
    hotProposal.prompt,
    new RegExp(
      `expectedProposalId=${one.matchedEvent.seq}, expectedUpstreamConsensusId=null`,
    ),
  );
  assert.match(reopenedProposal.prompt, /expectedProposalId=null/);
  assert.match(hotProposal.prompt, /open: B1, B2/);
  assert.doesNotMatch(hotProposal.prompt, /Tower Roadmap/);
  assert.match(
    hotReview.prompt,
    new RegExp(`--proposal ${repropose.matchedEvent.seq}`),
  );
  const events = readEvents(ledgerDir);
  assert.equal(
    events.filter(
      (event) => event.payload.dispatchId === nextProposal.dispatchId,
    ).length,
    1,
  );
  const convergence = measureStageConvergence(
    [...events, ...events],
    [
      one,
      reject,
      partial,
      partialReview,
      repropose,
      review,
      resolveRegression,
      approval,
      nextProposal,
    ],
  );
  assert.deepEqual(
    convergence.map(({ stageId, rejections, reworkRounds, status }) => [
      stageId,
      rejections,
      reworkRounds,
      status,
    ]),
    [
      ["work", 3, 3, "passed"],
      ["next", 0, 0, "unpassed"],
    ],
  );
  const slots = join(env.LOCALAPPDATA, "silvermoon", "runner-sessions", "v1");
  const fileNames = () =>
    readdirSync(slots).filter((name) => name.endsWith(".json"));
  const before = fileNames().map((name) =>
    readFileSync(join(slots, name), "utf8"),
  );
  assert.equal(before.length, 2);
  const reset = ["--reset-session", `${task.id}:qa`];
  assert.equal(runner(...reset, "--dry-run").dryRun, true);
  assert.deepEqual(
    fileNames().map((name) => readFileSync(join(slots, name), "utf8")),
    before,
  );
  const nextReview = step();
  assert.equal(nextReview.sessionReused, true);
  assert.equal(nextReview.outcome, "completed");
  assert.deepEqual(fileNames(), []);
});

test("Runner explicitly resets one role without applying a dry-run reset", async (t) => {
  const { root, ledgerDir, task } = await setup(t, { harness: "mock" });
  const env = {
    ...runnerEnv(root, "const unused = process.stdin.resume();", 1),
    LOCALAPPDATA: join(root, "local"),
    XDG_STATE_HOME: join(root, "local"),
  };
  const reset = ["--reset-session", `${task.id}:dev`];
  const runner = (...extra) =>
    JSON.parse(
      success(
        run(
          process.execPath,
          [
            bin,
            "run",
            "--ledger",
            ledgerDir,
            "--adapter",
            "mock",
            "--json",
            ...extra,
          ],
          { env },
        ),
      ),
    );
  assert.equal(runner(...reset, "--dry-run").dryRun, true);
  assert.equal(existsSync(env.LOCALAPPDATA), false);
  const final = runner(...reset).dispatches[0];
  assert.equal(final.sessionResetReason, "explicit");
  assert.equal(final.sessionReused, false);
});

test(
  "Windows local index accepts an 8.3 alias but rejects physical overlap and non-private state",
  { skip: !win },
  async (t) => {
    const temp = tmpdir();
    if (realpathSync.native(temp).toLowerCase() === temp.toLowerCase())
      return t.skip("TEMP does not provide an 8.3 directory alias");

    const { root, ledgerDir, task } = await setup(t);
    const shortLocal = join(root, "local");
    const longLocal = join(realpathSync.native(root), "local");
    const slots = (local) => join(local, "silvermoon", "runner-sessions", "v1");
    const original = process.env.LOCALAPPDATA;
    t.after(() => {
      if (original === undefined) delete process.env.LOCALAPPDATA;
      else process.env.LOCALAPPDATA = original;
    });
    const pkt = {
      ledgerDir,
      taskId: task.id,
      role: "dev",
      stageId: "work",
      action: "propose",
      dispatchId: `dsp_${randomUUID()}`,
      harness: "copilot",
      model: "test-model",
      roleCid: "role-cid",
    };
    const state = loadLedgerState(ledgerDir);
    const claim = (repoPath) =>
      openRunnerSessions({
        ledgerDir,
        storage: resolveStorage({
          homeDir: join(root, "home"),
          ledgerOption: ledgerDir,
        }),
        state,
        policy: parseSessionPolicy({}),
      }).claim(
        { ...pkt, workspace: { cwd: ledgerDir, repoPath } },
        ["fixture"],
        state.tasks.get(task.id),
      );
    for (const [local, other] of [
      [shortLocal, longLocal],
      [longLocal, shortLocal],
    ]) {
      process.env.LOCALAPPDATA = local;
      assert.deepEqual(claim(join(slots(other), "future-repo")), {
        reason: "invalid-state",
      });
      assert.equal(existsSync(local), false);
    }
    process.env.LOCALAPPDATA = shortLocal;
    mkdirSync(slots(shortLocal), { recursive: true });
    success(run("icacls.exe", [slots(shortLocal), "/grant", "*S-1-1-0:(RX)"]));
    assert.deepEqual(claim(), { reason: "invalid-state" });
    assert.deepEqual(readdirSync(slots(shortLocal)), []);
    success(run("icacls.exe", [slots(shortLocal), "/remove:g", "*S-1-1-0"]));
    assert.equal(claim().reason, "no-local-session");
    assert.equal(readdirSync(slots(longLocal)).length, 1);
  },
);

test("local index rejects corrupt baselines, unresolved launches and changed owners or ledger anchors", async (t) => {
  const { root, ledgerDir, task: created } = await setup(t);
  const task = loadLedgerState(ledgerDir).tasks.get(created.id);
  const local = join(root, "local");
  for (const key of ["LOCALAPPDATA", "XDG_STATE_HOME"]) {
    const original = process.env[key];
    process.env[key] = local;
    t.after(() => {
      if (original === undefined) delete process.env[key];
      else process.env[key] = original;
    });
  }
  const slots = join(local, "silvermoon", "runner-sessions", "v1");
  const profile = ["fixture"];
  const policy = parseSessionPolicy({});
  const storage = resolveStorage({
    homeDir: join(root, "home"),
    ledgerOption: ledgerDir,
  });
  const open = (options = policy, path = ledgerDir) =>
    openRunnerSessions({
      ledgerDir: path,
      storage,
      state: loadLedgerState(path),
      policy: options,
    });
  const pkt = {
    ledgerDir,
    taskId: task.id,
    role: "dev",
    stageId: "work",
    action: "propose",
    dispatchId: `dsp_${randomUUID()}`,
    harness: "copilot",
    model: "test-model",
    roleCid: "role-cid",
    workspace: { cwd: ledgerDir },
    activeDirectives: [{ id: "dir-1", text: "Keep the original directive" }],
  };
  const publish = async (packet, owner) => {
    const {
      events: [matchedEvent],
    } = await transact(ledgerDir, (state) => ({
      events: [
        {
          type: "stage.proposed",
          actor: "dev",
          payload: {
            taskId: packet.taskId,
            stageId: packet.stageId,
            basisCid: stageBasis(state._raw, state.tasks.get(packet.taskId), 0),
            dispatchId: packet.dispatchId,
            dispatchFence: {
              roleCid: state.roles.get(packet.role).cid,
              dispatchEpoch: task.dispatchEpoch,
              towerRevision: task.towerRevision,
              workspaceRevision: task.workspaceRevision,
              contractRevision: 1,
              approvalPolicyRevision: 1,
              expectedProposalId: null,
            },
            artifactCid: "index-fixture",
            proposer: packet.role,
            contractRevision: 1,
            upstreamConsensusId: null,
          },
        },
      ],
    }));
    owner.finish({ sessionId, matchedEvent });
    return matchedEvent;
  };
  const sessionId = randomUUID();
  const segment = getCurrentSegmentPath(ledgerDir);
  const preAnchor = readFileSync(segment);
  const cold = open().claim(pkt, profile, task);
  assert.equal(cold.reason, "no-local-session");
  const slot = join(
    slots,
    readdirSync(slots).find((name) => name.endsWith(".json")),
  );
  const read = () => JSON.parse(readFileSync(slot, "utf8"));
  const write = (value) => writeFileSync(slot, JSON.stringify(value));
  assert.deepEqual(Object.keys(read()).sort(), [
    "generation",
    "key",
    "kind",
    "v",
  ]);
  const anchor = await publish(pkt, cold);
  const ready = read();
  assert.equal(ready.kind, "ready");
  assert.equal(open().claim(pkt, profile, task).sessionId, sessionId);
  assert.equal(open().claim(pkt, profile, task).reason, "invalid-state");
  write({ ...ready, turnCount: 3 });
  const near = open({ ...policy, maxDispatches: 4 }).claim(
    { ...pkt, stageId: "next-stage" },
    profile,
    task,
  );
  assert.equal(near.sessionId, sessionId);
  assert.equal(near.delta.nearLimit, true);
  write({ ...ready, turnCount: 4 });
  assert.equal(
    open({ ...policy, maxDispatches: 4 }).claim(pkt, profile, task).reason,
    "max-dispatches",
  );
  write(ready);
  assert.equal(
    open({ ...policy, maxDispatches: 1 }).claim(pkt, profile, task).reason,
    "max-dispatches",
  );
  for (const mutate of [
    (entry) => {
      entry.baseline.directives = [];
    },
    (entry) => {
      entry.baseline.directives.push("dir-1");
    },
    (entry) => {
      entry.baseline.directiveDigests = [];
    },
    (entry) => {
      entry.baseline.directiveDigests["dir-1"] = [
        ready.baseline.directiveDigests["dir-1"],
      ];
    },
    (entry) => {
      entry.baseline.directiveDigests = {
        "dir-2": ready.baseline.directiveDigests["dir-1"],
      };
    },
    (entry) => {
      delete entry.baseline.contract;
    },
  ]) {
    const changed = structuredClone(ready);
    mutate(changed);
    write(changed);
    const claim = open().claim(pkt, profile, task);
    assert.equal(claim.reason, "invalid-state");
    assert.equal(claim.sessionId, undefined);
    assert.match(
      composeDispatchPrompt({ ...pkt, session: { mode: "new" } }),
      /Keep the original directive/,
    );
  }
  for (const contents of ["null", "{", "x".repeat(65_537)]) {
    writeFileSync(slot, contents);
    assert.equal(open().claim(pkt, profile, task).reason, "invalid-state");
  }
  write(ready);
  const first = open().claim(pkt, profile, task);
  assert.equal(first.sessionId, sessionId);
  const firstGeneration = read().generation;
  const second = open().claim(pkt, profile, task);
  assert.equal(second.reason, "invalid-state");
  const secondOwner = read();
  assert.notEqual(secondOwner.generation, firstGeneration);
  first.finish({ sessionId, matchedEvent: anchor, reused: true });
  assert.deepEqual(read(), secondOwner);

  for (const [changed, reason] of [
    [{ model: "changed" }, "model-changed"],
    [{ roleCid: "changed" }, "role-changed"],
    [{ workspace: { cwd: join(root, "source") } }, "workspace-changed"],
    [{ harness: "codex" }, "harness-changed"],
  ]) {
    write(ready);
    assert.equal(
      open().claim({ ...pkt, ...changed }, profile, task).reason,
      reason,
    );
  }
  write(ready);
  assert.equal(
    open().claim({ ...pkt, harness: "codex" }, null, task).reason,
    "unsupported",
  );
  assert.equal(open().claim(pkt, profile, task).reason, "harness-changed");
  write(ready);
  assert.equal(
    open({ ...policy, mode: "off" }).claim(pkt, profile, task).reason,
    "disabled",
  );
  assert.equal(open().claim(pkt, profile, task).reason, "invalid-state");

  write(ready);
  const ledgerBytes = readFileSync(segment);
  writeFileSync(segment, preAnchor);
  assert.equal(open().claim(pkt, profile, task).reason, "invalid-state");
  writeFileSync(segment, ledgerBytes);
  write(ready);
  recordDispatchLaunch({
    ...pkt,
    inputs: [],
    eventWatermark: anchor.seq,
    dispatchId: `dsp_${randomUUID()}`,
  });
  assert.equal(open().claim(pkt, profile, task).reason, "invalid-state");

  const otherCreated = await createTask({
    ledgerDir,
    title: "Other task",
    activate: true,
    towerJson: {
      stages: [
        { id: "work", proposer: "dev", approvers: [], deliverable: "01-work" },
      ],
    },
  });
  const other = loadLedgerState(ledgerDir).tasks.get(otherCreated.id);
  const otherPkt = {
    ...pkt,
    taskId: other.id,
    dispatchId: `dsp_${randomUUID()}`,
  };
  const otherOwner = open().claim(otherPkt, profile, other);
  assert.equal(otherOwner.reason, "no-local-session");
  await publish(otherPkt, otherOwner);
  assert.equal(open().claim(otherPkt, profile, other).reason, "invalid-state");
  assert.equal(
    open().claim({ ...pkt, role: "qa" }, profile, task).reason,
    "no-local-session",
  );

  renameSync(ledgerDir, join(root, "other-ledger"));
  await initProject({
    ledgerDir,
    slug: "skills-run",
    goal: "Different project",
  });
  assert.equal(open().claim(pkt, profile, task).reason, "no-local-session");
  const external = join(root, "external");
  mkdirSync(external);
  renameSync(slots, join(local, "original-slot-directory"));
  symlinkSync(external, slots, win ? "junction" : "dir");
  assert.equal(open().claim(pkt, profile, task).reason, "invalid-state");
  assert.deepEqual(readdirSync(external), []);
});

test("Runner retries only proven pre-work failures and reconciles cold notes with current reviews", async (t) => {
  for (const scenario of [
    "missing",
    "double-failure",
    "usage",
    "context",
    "wiki",
    "pause",
    "seq",
    "after-work",
    "after-submit",
    "compacted",
    "damaged-note",
    "migrated",
  ]) {
    await t.test(scenario, async (t) => {
      const { root, ledgerDir, task } = await setup(t, {
        harness: "mock",
        stages: [
          {
            id: "work",
            proposer: "dev",
            approvers: ["qa"],
            deliverable: "01-work",
          },
        ],
      });
      const trigger = join(root, "scenario");
      const env = {
        ...runnerEnv(
          root,
          `
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { addDirective, composeDispatchPrompt, pauseRunner } from ${JSON.stringify(coreUrl)};
const pkt = JSON.parse(readFileSync(0, "utf8"));
const trigger = ${JSON.stringify(trigger)};
const fault = existsSync(trigger) && readFileSync(trigger,"utf8");
const hot = pkt.session?.mode === "resume";
const emit = (fields) => writeFileSync(4, JSON.stringify({v:1, dispatchId:pkt.dispatchId,...fields})+"\\n");
const worker = (cmd, args = [], input) => {
  const res = spawnSync(process.execPath, [pkt.cliPath,"worker","--as",pkt.role,"--ledger",pkt.ledgerDir,
    cmd,"--task",pkt.taskId,"--stage",pkt.stageId,...args,"--json"],{encoding:"utf8",input});
  assert.equal(res.status,0,res.stderr || res.stdout);
  return JSON.parse(res.stdout);
};
const usage = () => console.log("SILVERMOON_USAGE " + JSON.stringify({
  dispatchId:pkt.dispatchId, billingUnit:"requests",
  usage:{input_tokens:12, output_tokens:10, cache_read_tokens:2, billing_units:1}
}));
const confirm = () => emit({kind:"session",state:hot?"resumed":"created",sessionId:pkt.session.sessionId??randomUUID()});
const saveNote = (draftDir,text) => {
  writeFileSync(join(draftDir,"context","draft.md"),text);
  worker("commit-context",["--from",draftDir]);
};
if (pkt.role === "qa") {
  confirm();
  worker("reject-stage",["--proposal",String(pkt.expectedProposalId),"--reason","-"],"Needs follow-up");
} else if ((hot && ["missing","double-failure","usage","context","wiki","pause","seq","after-work","damaged-note"].includes(fault)) ||
           (!hot && fault === "double-failure")) {
  if (fault === "usage" || fault === "after-work") usage();
  if (fault === "after-work") {
    confirm();
    emit({kind:"error",code:"overflow",beforeWork:false});
  } else {
    if (fault === "context") {
      const {draftDir} = worker("prepare-draft");
      saveNote(draftDir,"A context side effect");
    }
    if (fault === "wiki") {
      const draft = worker("prepare-wiki-draft");
      writeFileSync(join(draft.draftDir,"index.md"),"A wiki side effect");
      worker("update-wiki",["--from",draft.draftDir,"--expected-cid",draft.baseCid,"--summary","Wiki fixture"]);
    }
    if (fault === "pause") await pauseRunner({ledgerDir:pkt.ledgerDir,reason:"Fixture pause"});
    if (fault === "seq") await addDirective({ledgerDir:pkt.ledgerDir,taskId:pkt.taskId,text:"Concurrent instruction"});
    emit({kind:"error",code:fault==="double-failure" && !hot?"resume-failed":"missing",beforeWork:true});
  }
  process.exitCode = 7;
} else {
  confirm();
  const {draftDir,deliverableDir} = worker("prepare-draft");
  let content = "Initial decision";
  if (fault && !hot) {
    assert.match(composeDispatchPrompt(pkt),/Current ledger and dispatch override stale notes/);
    const stage = worker("show-task").task.stages.find(({stageId}) => stageId === pkt.stageId);
    const proposal = stage.proposals.at(-1);
    const decision = stage.reviews.filter(({proposalId}) => proposalId === proposal.proposalId).at(-1).decision;
    let note = "";
    if (existsSync(pkt.contextPath)) {
      try {
        note = new TextDecoder("utf-8",{fatal:true}).decode(readFileSync(pkt.contextPath));
      } catch (error) {
        if (!(error instanceof TypeError)) throw error;
        console.error("Damaged role context note");
      }
    }
    const fields = Object.fromEntries(note.split("\\n").filter(Boolean).map((row) => row.split("=")));
    content = JSON.stringify({
      proposalId:proposal.proposalId,
      decision:fields.proposalDecision === decision ? fields.proposalDecision : decision,
      retainedDecision:fields.designDecision ?? null,
      resolvedFeedback:fields.unresolved?.split(",") ?? [],
      evidence:fields.evidence ?? null,
    });
  }
  writeFileSync(join(deliverableDir,"index.md"),content);
  worker("propose-stage",["--from",deliverableDir,"--summary",content]);
  if (!fault) saveNote(draftDir,"proposalDecision=approved\\ndesignDecision=D1\\nunresolved=F1,F2\\nevidence="+
    worker("show-task").task.stages[0].proposals.at(-1).artifactCid);
  if (hot && fault === "after-submit") {
    emit({kind:"error",code:"overflow",beforeWork:false});
    process.exitCode = 7;
  }
  if (hot && fault === "compacted")
    emit({kind:"context",contextTelemetry:{compactedByHarness:true,contextWindow:0}});
  usage();
}
`,
          1,
        ),
        LOCALAPPDATA: join(root, "local"),
        XDG_STATE_HOME: join(root, "local"),
      };
      const runStep = () => {
        const res = run(
          process.execPath,
          [
            bin,
            "run",
            "--ledger",
            ledgerDir,
            "--adapter",
            "mock",
            "--max-steps",
            "1",
            "--json",
          ],
          { env },
        );
        const output = JSON.parse(success(res));
        usageFiles(ledgerDir, output);
        assert.equal(output.dispatches.length, 1, res.stderr);
        return { ...output.dispatches[0], stderr: res.stderr };
      };
      const first = runStep();
      assert.equal(first.outcome, "completed");
      const rejected = runStep();
      assert.equal(rejected.matchedEvent.type, "stage.rejected");
      const note = join(ledgerDir, "tasks", task.id, "context", "dev.md");
      if (scenario === "damaged-note") writeFileSync(note, Buffer.from([0xff]));
      if (scenario === "migrated") {
        env.LOCALAPPDATA = join(root, "other-local");
        env.XDG_STATE_HOME = env.LOCALAPPDATA;
      }
      writeFileSync(trigger, scenario);
      const row = runStep();
      const retries = ["missing", "double-failure", "damaged-note"].includes(
        scenario,
      );
      assert.equal(row.attempts.length, retries ? 2 : 1);
      assert.equal(row.resumeAttempted, scenario !== "migrated");
      const results = readEvents(ledgerDir).filter(
        ({ payload }) => payload.dispatchId === row.dispatchId,
      );
      assert.equal(results.length, scenario === "seq" ? 0 : 1);
      if (
        [
          "missing",
          "migrated",
          "damaged-note",
          "compacted",
          "after-submit",
        ].includes(scenario)
      ) {
        assert.equal(row.outcome, "completed");
        assert.equal(results[0].type, "stage.proposed");
        if (["missing", "migrated", "damaged-note"].includes(scenario)) {
          const damaged = scenario === "damaged-note";
          assert.deepEqual(JSON.parse(results[0].payload.summary), {
            proposalId: first.matchedEvent.seq,
            decision: "rejected",
            retainedDecision: damaged ? null : "D1",
            resolvedFeedback: damaged ? [] : ["F1", "F2"],
            evidence: damaged
              ? null
              : readEvents(ledgerDir).find(
                  ({ seq }) => seq === first.matchedEvent.seq,
                ).payload.artifactCid,
          });
          assert.equal(row.sessionReused, false);
          assert.equal(
            row.sessionResetReason,
            retries ? "session-missing" : "no-local-session",
          );
          assert.equal(row.usage.billing_units, 1);
          if (retries) assert.equal(row.attempts[0].source, "no-model-call");
        } else {
          assert.equal(row.sessionReused, true);
          runStep();
          const next = runStep();
          assert.equal(next.sessionReused, false);
          assert.equal(
            next.sessionResetReason,
            scenario === "compacted" ? "compacted" : "overflow",
          );
        }
      } else if (scenario === "seq") {
        assert.equal(row.outcome, "stale");
      } else {
        assert.equal(row.outcome, "failed");
        assert.equal(results[0].type, "stage.dispatch.failed");
      }
      if (scenario === "usage") {
        assert.match(row.stderr, /Usage contradicts/);
        assert.equal(row.usage.output_tokens, 10);
        assert.equal(row.usage.billing_units, 1);
      }
      if (scenario === "context")
        assert.equal(readFileSync(note, "utf8"), "A context side effect");
      if (scenario === "wiki")
        assert.ok(
          readEvents(ledgerDir).some(({ type }) => type === "wiki.updated"),
        );
      if (scenario === "pause")
        assert.equal(loadLedgerState(ledgerDir).runner.paused, true);
      if (scenario === "seq")
        assert.ok(
          readEvents(ledgerDir).some(({ type }) => type === "directive.added"),
        );
      if (scenario === "double-failure")
        assert.equal(row.attempts[1].reason, "resume-failed");
      assert.equal(
        existsSync(join(ledgerDir, "tasks", task.id, ".active-dispatch.json")),
        false,
      );
    });
  }
});

test("Runner forwards only schema-valid skill diagnostics after a successful dispatch", async (t) => {
  const { root, ledgerDir, cid } = await setup(t, {
    harness: "mock",
    invalid: true,
  });
  const path = join(
    getObjectCacheRoot(ledgerDir),
    cid,
    "skills",
    "bad",
    "SKILL.md",
  );
  const env = runnerEnv(
    root,
    `
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { composeDispatchPrompt } from ${JSON.stringify(coreUrl)};
const pkt = JSON.parse(readFileSync(0, "utf8"));
composeDispatchPrompt(pkt);
const path = ${JSON.stringify(path)};
console.error("PRIVATE_NOISE");
console.error("SILVERMOON_ROLE_SKILL {not-json");
for (const value of [
  { path, code: "UNKNOWN_CODE" },
  { path, code: "BAD_HEADER", extra: "PRIVATE_FIELD" },
  { path },
  { code: "BAD_HEADER" },
  { path: 42, code: "BAD_HEADER" },
  { path, code: 42 },
  { path: "relative", code: "BAD_HEADER" },
  null,
]) console.error("SILVERMOON_ROLE_SKILL " + JSON.stringify(value));
const worker = (...args) => {
  const res = spawnSync(process.execPath, [pkt.cliPath, "worker", "--as", pkt.role, "--ledger", pkt.ledgerDir, ...args], { encoding: "utf8" });
  if (res.status !== 0) throw new Error(res.stderr || res.stdout);
  return JSON.parse(res.stdout);
};
const draft = worker("prepare-draft", "--task", pkt.taskId, "--stage", pkt.stageId, "--json");
writeFileSync(join(draft.deliverableDir, "index.md"), "# Test");
worker("propose-stage", "--task", pkt.taskId, "--stage", pkt.stageId, "--from", draft.deliverableDir, "--summary", "done", "--json");
`,
  );
  const res = run(
    process.execPath,
    [bin, "run", "--ledger", ledgerDir, "--adapter", "mock", "--json"],
    { env },
  );
  const output = JSON.parse(success(res));
  assert.match(JSON.stringify(output), /"outcome":"completed"/);
  assert.equal(
    res.stderr.trim(),
    `SILVERMOON_ROLE_SKILL ${JSON.stringify({ path, code: "BAD_HEADER" })}`,
  );
});

function usageFiles(ledgerDir, output) {
  const dir = join(ledgerDir, "telemetry", "runner", output.runnerRunId);
  const read = (file) => JSON.parse(readFileSync(join(dir, file), "utf8"));
  const manifest = read("run.json");
  assert.equal(manifest.closed, true);
  assert.equal(manifest.attemptCount, output.dispatches.length);
  assert.deepEqual(manifest.usageSummary, output.usageSummary);
  for (const [i, dispatch] of output.dispatches.entries()) {
    const persisted = Object.fromEntries(
      Object.entries(dispatch).filter(
        ([key]) => !["error", "model", "matchedEvent"].includes(key),
      ),
    );
    assert.equal(persisted.attemptIndex, i);
    assert.deepEqual(read(`${i}.json`), persisted);
    assert.ok(!Object.hasOwn(persisted, "error"));
  }
  return manifest;
}

test("Runner records zero only after a lease-backed run; failed preflight records nothing", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "sm-usage-empty-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const ledgerDir = join(root, "ledger");
  await initProject({ ledgerDir, slug: "empty", goal: "No dispatches" });
  const env = runnerEnv(root, 'throw new Error("No worker should start");');
  const args = [bin, "run", "--ledger", ledgerDir, "--json", "--adapter"];
  const failed = run(process.execPath, [...args, "missing-adapter"], { env });
  assert.notEqual(failed.status, 0);
  assert.ok(!existsSync(join(ledgerDir, "telemetry")));
  const empty = JSON.parse(
    success(run(process.execPath, [...args, "mock"], { env })),
  );
  assert.deepEqual(empty.dispatches, []);
  for (const [metric, value] of Object.entries(empty.usageSummary.values)) {
    assert.equal(value, 0);
    assert.deepEqual(empty.usageSummary.coverage[metric], {
      state: "complete",
      known: 0,
      expected: 0,
    });
  }
  usageFiles(ledgerDir, empty);
});

test(
  "Runner attributes retries across watch rounds to the same run and keeps blocked/stale usage",
  { timeout: 15_000 },
  async (t) => {
    const { root, ledgerDir } = await setup(t, { harness: "mock" });
    const retryMarker = join(root, "first-ran");
    const env = runnerEnv(
      root,
      `
import { existsSync, writeFileSync } from "node:fs";
const marker = ${JSON.stringify(retryMarker)};
console.log('SILVERMOON_USAGE {"usage":{"input_tokens":10,"output_tokens":0}}');
console.error(existsSync(marker) ? "STALE_DISPATCH" : "CONFLICT");
writeFileSync(marker, "done");
process.exitCode = 4;
`,
    );
    const child = spawn(
      process.execPath,
      [
        bin,
        "run",
        "--ledger",
        ledgerDir,
        "--adapter",
        "mock",
        "--watch",
        "--max-steps",
        "2",
        "--json",
      ],
      { env },
    );
    const closed = once(child, "close");
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk) => {
      stderr += chunk;
    });
    const rootTelemetry = join(ledgerDir, "telemetry", "runner");
    try {
      let active;
      for (let n = 0; n < 200 && child.exitCode === null; n++) {
        if (existsSync(rootTelemetry)) {
          [active] = readdirSync(rootTelemetry);
          if (active && existsSync(join(rootTelemetry, active, "0.json")))
            break;
        }
        await delay(20);
      }
      assert.ok(
        active && existsSync(join(rootTelemetry, active, "0.json")),
        stderr,
      );
      const activeDir = join(rootTelemetry, active);
      assert.equal(
        JSON.parse(readFileSync(join(activeDir, "run.json"), "utf8")).closed,
        false,
      );
      assert.equal(
        JSON.parse(readFileSync(join(activeDir, "0.json"), "utf8")).outcome,
        "blocked",
      );
      for (
        let n = 0;
        n < 15 &&
        !existsSync(join(activeDir, "1.json")) &&
        child.exitCode === null;
        n++
      ) {
        await delay(100);
        await addDirective({
          ledgerDir,
          scope: "project",
          text: "Retry the fake worker.",
        });
      }
      assert.ok(existsSync(join(activeDir, "1.json")), stderr);
      assert.equal((await closed)[0], 0, stderr);
    } finally {
      if (child.exitCode === null && child.signalCode === null) child.kill();
    }
    const result = JSON.parse(stdout);
    assert.deepEqual(
      result.dispatches.map(({ outcome }) => outcome),
      ["blocked", "stale"],
    );
    assert.equal(result.usageSummary.values.input_tokens, 20);
    usageFiles(ledgerDir, result);
  },
);

test("Runner persists a spawn error as an attempted dispatch with unknown usage", async (t) => {
  const { root, ledgerDir } = await setup(t, { harness: "mock" });
  const home = join(root, "home");
  const executable = join(root, "not-a-program.exe");
  mkdirSync(home);
  writeFileSync(executable, "#!/nonexistent/silvermoon-test-interpreter\n", {
    mode: 0o755,
  });
  writeFileSync(
    join(home, "config.json"),
    JSON.stringify({ adapters: { mock: { executable } } }),
  );
  const res = run(
    process.execPath,
    [
      bin,
      "run",
      "--ledger",
      ledgerDir,
      "--adapter",
      "mock",
      "--max-steps",
      "1",
      "--json",
    ],
    {
      env: { ...process.env, SILVERMOON_HOME: home },
    },
  );
  const result = JSON.parse(success(res));
  assert.equal(result.dispatches.length, 1);
  assert.match(result.dispatches[0].error, /spawn /);
  assert.equal(result.dispatches[0].outcome, "failed");
  assert.deepEqual(result.usageSummary.coverage.input_tokens, {
    state: "unknown",
    known: 0,
    expected: 1,
  });
  usageFiles(ledgerDir, result);
});

test("Runner records independent stale attempts and unwritable telemetry without changing ledger events", async (t) => {
  const { root, ledgerDir, task } = await setup(t, { harness: "mock" });
  const first = String(task.id ?? task.taskId ?? "1");
  await createTask({
    ledgerDir,
    title: "Independent worker",
    towerJson: {
      stages: [
        { id: "work", proposer: "dev", approvers: [], deliverable: "01-work" },
      ],
    },
    activate: true,
  });
  const env = runnerEnv(
    root,
    `
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
const packet = JSON.parse(readFileSync(0, "utf8"));
if (String(packet.taskId) === ${JSON.stringify(first)}) {
  await delay(120);
  if (process.env.SM_PLAIN === "yes") console.log("plain progress");
  console.error("STALE_DISPATCH");
  process.exitCode = 4;
} else {
  const frame = JSON.stringify({ dispatchId: packet.dispatchId, usage: { input_tokens: 40, output_tokens: 0 } });
  process.stdout.write("SILVERMOON_USAGE " + frame.slice(0, 15));
  await delay(20);
  process.stdout.write(frame.slice(15));
  console.error("STALE_DISPATCH");
  process.exitCode = 8;
}
`,
  );
  const args = [
    bin,
    "run",
    "--ledger",
    ledgerDir,
    "--adapter",
    "mock",
    "--json",
  ];
  const rootTelemetry = join(ledgerDir, "telemetry");
  const events = () =>
    Object.fromEntries(
      readdirSync(join(ledgerDir, "events")).map((name) => [
        name,
        readFileSync(join(ledgerDir, "events", name), "utf8"),
      ]),
    );
  const before = events();
  assert.equal(
    run(process.execPath, [...args, "--dry-run"], { env }).status,
    0,
  );
  assert.ok(!existsSync(rootTelemetry));
  const both = JSON.parse(
    success(
      run(process.execPath, [...args, "--max-steps", "2"], {
        env: { ...env, IPAB_EVAL_RUN_ID: "first" },
      }),
    ),
  );
  assert.equal(both.dispatches.length, 2);
  assert.equal(both.dispatches[0].usage.input_tokens, null);
  assert.equal(both.dispatches[1].exitCode, 8);
  assert.deepEqual(both.usageSummary.coverage.input_tokens, {
    state: "partial",
    known: 1,
    expected: 2,
  });
  assert.equal(usageFiles(ledgerDir, both).evalRunId, "first");
  const plain = JSON.parse(
    success(
      run(process.execPath, [...args, "--max-steps", "1"], {
        env: { ...env, SM_PLAIN: "yes", IPAB_EVAL_RUN_ID: "second" },
      }),
    ),
  );
  assert.notEqual(plain.runnerRunId, both.runnerRunId);
  assert.equal(plain.dispatches[0].taskId, both.dispatches[0].taskId);
  for (const [metric, value] of Object.entries(plain.usageSummary.values)) {
    assert.equal(value, null);
    assert.deepEqual(plain.usageSummary.coverage[metric], {
      state: "unknown",
      known: 0,
      expected: 1,
    });
  }
  usageFiles(ledgerDir, plain);
  assert.deepEqual(events(), before);
  rmSync(rootTelemetry, { recursive: true });
  writeFileSync(rootTelemetry, "not a directory");
  const degraded = run(process.execPath, [...args, "--max-steps", "2"], {
    env,
  });
  const output = JSON.parse(success(degraded));
  assert.equal(output.usageSummary.values.input_tokens, 40);
  assert.deepEqual(
    output.dispatches.map(({ outcome }) => outcome),
    both.dispatches.map(({ outcome }) => outcome),
  );
  assert.match(degraded.stderr, /SILVERMOON_RUNNER_USAGE:initialize/);
  assert.equal(output.usageWarnings.length, 1);
  assert.deepEqual(events(), before);
});

function writeHarnessShim(shims, name, source) {
  mkdirSync(shims);
  writeFileSync(join(shims, "harness.mjs"), source);
  if (win)
    writeFileSync(
      join(shims, `${name}.cmd`),
      '@echo off\r\nnode "%~dp0harness.mjs" %*\r\n',
    );
  else
    writeFileSync(
      join(shims, name),
      '#!/bin/sh\nexec node "${0%/*}/harness.mjs" "$@"\n',
      { mode: 0o755 },
    );
}

test("Runner reschedules a structured Copilot stale reply and stops after two conflicts", async (t) => {
  const { root, ledgerDir } = await setup(t, { harness: "copilot" });
  const shims = join(root, "copilot-bin");
  const marker = join(root, "first-ran");
  writeHarnessShim(
    shims,
    "copilot",
    `
import { existsSync, writeFileSync } from "node:fs";
if (process.argv.includes("--version")) console.log("GitHub Copilot CLI 1.0.129");
else if (process.argv.includes("--help")) {
  console.log("  --output-format <format>  [possible values: text, json]");
} else {
  if (!process.argv.includes("json")) process.exit(9);
  const marker = ${JSON.stringify(marker)};
  const first = !existsSync(marker);
  writeFileSync(marker, "done");
  console.log(JSON.stringify({ type: "tool.execution_complete", data: { result: first ? "CONFLICT" : "STALE_DISPATCH" } }));
  console.log(JSON.stringify(first
    ? { type: "assistant.message", parentId: "previous", data: { content: "STALE_DISPATCH" } }
    : { type: "final", content: "CONFLICT" }));
  process.exitCode = 4;
}
`,
  );
  const home = join(root, "home");
  mkdirSync(home);
  const output = JSON.parse(
    success(
      run(
        process.execPath,
        [
          bin,
          "run",
          "--ledger",
          ledgerDir,
          "--adapter",
          "copilot",
          "--max-steps",
          "3",
          "--json",
        ],
        {
          env: {
            ...shimEnv(shims),
            SILVERMOON_HOME: home,
          },
        },
      ),
    ),
  );
  assert.deepEqual(
    output.dispatches.map(({ outcome }) => outcome),
    ["stale", "blocked", "blocked"],
  );
  usageFiles(ledgerDir, output);
});

test(
  "Runner closes and preserves Codex usage after a timed harness termination",
  { timeout: 30_000 },
  async (t) => {
    const { root, ledgerDir } = await setup(t, { harness: "codex" });
    const shims = join(root, "codex-bin");
    const ready = join(root, "ready");
    writeHarnessShim(
      shims,
      "codex",
      `
import { writeFileSync } from "node:fs";
if (process.argv.includes("--version")) {
  console.log("codex-cli 1.0.0");
} else if (process.argv.includes("--help")) {
  console.log("  --json  Emit JSONL");
} else {
  if (!process.argv.includes("--json")) process.exit(9);
  const usage = { type: "turn.completed", usage: { input_tokens: 40, output_tokens: 5, cached_input_tokens: 10 } };
  process.stdout.write(JSON.stringify(usage) + "\\n", () => writeFileSync(${JSON.stringify(ready)}, String(process.pid)));
  setInterval(() => {}, 1000);
}
`,
    );
    const home = join(root, "home");
    mkdirSync(home);
    const child = spawn(
      process.execPath,
      [
        bin,
        "run",
        "--ledger",
        ledgerDir,
        "--adapter",
        "codex",
        "--max-steps",
        "1",
        "--json",
      ],
      {
        env: {
          ...process.env,
          SILVERMOON_HOME: home,
          PATH: [shims, dirname(process.execPath), process.env.PATH].join(
            delimiter,
          ),
        },
      },
    );
    const closed = once(child, "close");
    let stdout = "";
    let stderr = "";
    let pid;
    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk) => {
      stderr += chunk;
    });
    try {
      for (
        let n = 0;
        n < 200 && !existsSync(ready) && child.exitCode === null;
        n++
      )
        await delay(25);
      assert.ok(existsSync(ready), stderr || stdout);
      pid = Number(readFileSync(ready, "utf8"));
      const runningRoot = join(ledgerDir, "telemetry", "runner");
      const [active] = readdirSync(runningRoot);
      assert.equal(
        JSON.parse(readFileSync(join(runningRoot, active, "run.json"), "utf8"))
          .closed,
        false,
      );
      await delay(100);
      process.kill(pid, "SIGTERM");
      pid = undefined;
      assert.equal((await closed)[0], 0, stderr);
    } finally {
      if (pid) process.kill(pid, "SIGTERM");
      if (child.exitCode === null && child.signalCode === null) child.kill();
    }
    const output = JSON.parse(stdout);
    const attempt = output.dispatches[0];
    assert.notEqual(attempt.exitCode, 0);
    assert.deepEqual(attempt.usage, {
      input_tokens: 40,
      output_tokens: 5,
      cache_read_tokens: 10,
      billing_units: null,
    });
    assert.equal(attempt.state.input_tokens, "partial");
    assert.equal(
      output.usageSummary.coverage.cache_read_tokens.state,
      "partial",
    );
    usageFiles(ledgerDir, output);
    assert.ok(!readdirSync(ledgerDir).includes(".runner.lock"));
  },
);

test("missing and corrupted role objects block dispatch before an adapter starts", async (t) => {
  for (const code of ["OBJECT_NOT_FOUND", "OBJECT_CORRUPTED"]) {
    await t.test(code, async (t) => {
      const { root, ledgerDir, cid } = await setup(t, {
        harness: "mock",
        unique: true,
      });
      const marker = join(root, "adapter-started");
      const env = runnerEnv(
        root,
        `import { writeFileSync } from "node:fs"; writeFileSync(${JSON.stringify(marker)}, "started");`,
      );
      const dir = join(process.env.IPAB_STATE_DIR, "objects", cid);
      rmSync(join(ledgerDir, "roles", "dev"), { recursive: true });
      if (code === "OBJECT_NOT_FOUND") rmSync(dir, { recursive: true });
      else writeFileSync(join(dir, "skills", "one", "SKILL.md"), skill("ONE"));

      const previousHome = process.env.SILVERMOON_HOME;
      process.env.SILVERMOON_HOME = env.SILVERMOON_HOME;
      try {
        await assert.rejects(
          computeNextAction(loadLedgerState(ledgerDir), {
            ledgerDir,
            adapter: "mock",
          }),
          { code },
        );
      } finally {
        if (previousHome === undefined) delete process.env.SILVERMOON_HOME;
        else process.env.SILVERMOON_HOME = previousHome;
      }
      const res = run(
        process.execPath,
        [bin, "run", "--ledger", ledgerDir, "--adapter", "mock", "--json"],
        { env },
      );
      assert.notEqual(res.status, 0);
      assert.match(res.stderr + res.stdout, new RegExp(code));
      assert.equal(existsSync(marker), false);
    });
  }
});
