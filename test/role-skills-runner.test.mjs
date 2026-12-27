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
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, relative, resolve } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import {
  addDirective,
  composeDispatchPrompt,
  computeNextAction,
  createTask,
  defineRole,
  getObjectCacheRoot,
  initProject,
  loadLedgerState,
  measureStageConvergence,
  readEvents,
  reopenStage,
  resolveWorkspaceRuntime,
  resolveStorage,
  setRoleModel,
} from "../src/core.mjs";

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
      assert.equal(relative(cwd, captured.cwd), "");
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

test("role sessions survive rejection, ordinary reopen and Runner replacement; missing handle retries once", async (t) => {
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
if (stageId === "next" && role === "dev" && resume) {
  emit({kind:"error", code:"missing", beforeWork:true});
  process.exit(1);
}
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
if (session) {
  emit({kind:"session", state:resume?"resumed":"created", sessionId:session.sessionId??randomUUID()});
  emit({kind:"first-output"});
}
if (pkt.action === "review") {
  if (stageId === "next") {
    const text = readFileSync(join(pkt.currentDeliverablePath,"index.md"),"utf8");
    assert.match(text,/F1 resolved under current upstream consensus/);
    ok(run("approve-stage",["--proposal",String(pkt.expectedProposalId)]));
  } else if (!resume) ok(run("reject-stage",["--proposal",String(pkt.expectedProposalId),"--reason","-"],"Fix B1; retain B2."));
  else {
    const task = JSON.parse(spawnSync(process.execPath, [pkt.cliPath,"worker","--as",role,"--ledger",pkt.ledgerDir,"show-task","--task",taskId,"--json"],{encoding:"utf8"}).stdout).task;
    const previous = task.stages[0].proposals[0].proposalId;
    const stale = run("approve-stage",["--proposal",String(previous)]);
    assert.notEqual(stale.status,0);
    assert.match(stale.stderr + stale.stdout,/STALE_DISPATCH|INVALID_PROPOSAL/);
    assert.match(readFileSync(join(pkt.currentDeliverablePath,"index.md"),"utf8"),/B1 resolved; B2 retained/);
    ok(run("approve-stage",["--proposal",String(pkt.expectedProposalId)]));
    emit({kind:"error", code:"overflow", beforeWork:false});
    process.exitCode = 7;
  }
} else {
  const { draftDir } = ok(run("prepare-draft",[]));
  let content = "B2 retained";
  if (stageId === "work" && resume) content = "B1 resolved; B2 retained";
  if (stageId === "next") {
    assert.match(readFileSync(pkt.contextPath,"utf8"),/Unresolved F1/);
    assert.match(prompt,/Current ledger and dispatch override stale notes/);
    content = "F1 resolved under current upstream consensus";
  }
  writeFileSync(join(draftDir,"deliverable","index.md"),content);
  const draftNote = join(draftDir,"context","draft.md");
  writeFileSync(draftNote,"Unresolved F1; prior decision superseded by ledger.");
  ok(run("propose-stage",["--from",join(draftDir,"deliverable"),"--summary",content]));
  ok(run("commit-context",["--from",draftDir,"--cleanup"]));
}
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
            "1",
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
  const one = step();
  const reject = step();
  assert.equal(one.sessionResetReason, "no-local-session");
  assert.equal(reject.sessionResetReason, "no-local-session");
  await reopenStage({
    ledgerDir,
    taskId: task.id,
    stageId: "work",
    reason: "Finish B1 without losing B2.",
  });
  const repropose = step();
  const review = step();
  for (const row of [repropose, review]) {
    assert.equal(row.outcome, "completed");
    assert.equal(row.sessionReused, true);
    assert.equal(row.sessionResetReason, null);
  }
  assert.equal(review.exitCode, 7);
  assert.equal(review.attempts[0].reason, "overflow");
  assert.equal(review.attempts.length, 1);
  const retry = step();
  assert.equal(retry.outcome, "completed");
  assert.equal(retry.sessionReused, false);
  assert.equal(retry.sessionResetReason, "session-missing");
  assert.equal(retry.attempts.length, 2);
  assert.equal(retry.usage.input_tokens, 10);
  assert.equal(retry.launchConfirmed, true);
  assert.doesNotMatch(
    JSON.stringify([one, reject, repropose, review, retry]),
    /sessionId|copilotUsage/,
  );
  const observations = readFileSync(captures, "utf8")
    .trim()
    .split("\n")
    .map(JSON.parse);
  assert.deepEqual(
    observations.map(({ mode }) => mode),
    ["new", "new", "resume", "resume", "resume", "new"],
  );
  const [, , hotProposal, hotReview, failedResume, coldRetry] = observations;
  assert.match(
    hotProposal.prompt,
    /^These instructions and authorizations replace all prior/,
  );
  assert.match(hotProposal.prompt, /expectedProposalId=null/);
  assert.match(hotProposal.prompt, /Fix B1; retain B2/);
  assert.doesNotMatch(hotProposal.prompt, /Tower Roadmap/);
  assert.match(
    hotReview.prompt,
    new RegExp(`--proposal ${repropose.matchedEvent.seq}`),
  );
  assert.equal(failedResume.dispatchId, coldRetry.dispatchId);
  const events = readEvents(ledgerDir);
  assert.equal(
    events.filter((event) => event.payload.dispatchId === retry.dispatchId)
      .length,
    1,
  );
  const convergence = measureStageConvergence(
    [...events, ...events],
    [one, reject, repropose, review, retry],
  );
  assert.deepEqual(
    convergence.map(({ stageId, rejections, reworkRounds, status }) => [
      stageId,
      rejections,
      reworkRounds,
      status,
    ]),
    [
      ["work", 1, 1, "passed"],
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
  const final = step(...reset);
  assert.equal(final.sessionResetReason, "explicit");
  assert.equal(final.sessionReused, false);
  assert.equal(final.outcome, "completed");
  assert.deepEqual(fileNames(), []);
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
