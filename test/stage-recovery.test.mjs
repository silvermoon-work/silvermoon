import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import {
  applyEventToRawState,
  approveStage,
  archiveProject,
  createTask,
  deserializeRawState,
  importPreset,
  initProject,
  loadLedgerState,
  prepareDraftDir,
  proposeStage,
  readEvents,
  reduceEvents,
  resolveStorage,
  restoreProject,
  serializeRawState,
  setRoleModel,
  transact,
} from "../lib/core.mjs";
import { cliEnv } from "./cli-env.mjs";

const exec = promisify(execFile);
const repo = resolve(import.meta.dirname, "..");
const bin = join(repo, "bin", "silvermoon.mjs");
const stage = (id, proposer = "dev", approvers = []) => ({
  id,
  proposer,
  approvers,
  deliverable: id,
});
const reason = "需要先解决冲突。\n保留 `Markdown`。";
const relevantEvents = (events) =>
  events.filter(({ type }) =>
    ["stage.dispatch.failed", "stage.blocked", "task.stage.reopened"].includes(
      type,
    ),
  );

async function fixture(
  t,
  stages,
  script,
  { review = false, workspace, tags } = {},
) {
  const root = mkdtempSync(join(tmpdir(), "sm-recovery-"));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const home = join(root, "home");
  const ledger = join(home, "projects", "demo");
  const log = join(root, "launches.jsonl");
  const reasonFile = join(root, "reason.md");
  const adapter = join(root, "adapter.mjs");
  mkdirSync(home);
  writeFileSync(reasonFile, reason);
  writeFileSync(
    join(home, "config.json"),
    JSON.stringify({
      adapters: { mock: { executable: process.execPath, args: [adapter] } },
    }),
  );
  writeFileSync(
    adapter,
    `
import assert from "node:assert/strict";
import { appendFileSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
const pkt = JSON.parse(readFileSync(0, "utf8"));
const log = ${JSON.stringify(log)};
const prior = existsSync(log) ? readFileSync(log, "utf8").trim().split("\\n").map(JSON.parse) : [];
appendFileSync(log, JSON.stringify({ taskId: pkt.taskId, stageId: pkt.stageId, action: pkt.action, role: pkt.role }) + "\\n");
const reasonFile = ${JSON.stringify(reasonFile)};
const reason = ${JSON.stringify(reason)};
const identity = ["--task", pkt.taskId, "--stage", pkt.stageId, "--json"];
const worker = (cmd, extra = [], input, overrides = {}) => spawnSync(process.execPath,
  [pkt.cliPath, "worker", cmd, ...identity, ...extra], {
    env: { ...process.env, ...overrides }, encoding: "utf8", input, timeout: 10000,
  });
const success = (result) => {
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
};
const draft = () => {
  const { deliverableDir } = success(worker("prepare-draft"));
  writeFileSync(join(deliverableDir, "index.md"), "# Test proposal");
  return deliverableDir;
};
${script}`,
  );
  const env = cliEnv({
    SILVERMOON_HOME: home,
    SILVERMOON_EVENT_SEGMENT_SIZE: "4",
  });
  await initProject({
    ledgerDir: ledger,
    slug: "demo",
    goal: "Stage recovery",
  });
  await importPreset({
    ledgerDir: ledger,
    presetRef: "software-dev",
    skillRoot: repo,
  });
  for (const role of ["dev", "arch", "qa"]) {
    await setRoleModel({
      ledgerDir: ledger,
      role,
      harness: "mock",
      model: "test-model",
    });
  }
  const makeTask = (title, overrides = {}) =>
    createTask({
      ledgerDir: ledger,
      title,
      towerJson: { stages },
      activate: true,
      workspace,
      tags,
      ...overrides,
    });
  const { id } = await makeTask("Recovery fixture");
  const raw = (args, { input, extraEnv } = {}) =>
    spawnSync(process.execPath, [bin, ...args, "--ledger", ledger, "--json"], {
      env: { ...env, ...extraEnv },
      encoding: "utf8",
      input,
      timeout: 25_000,
    });
  const cli = (args, options) => {
    const result = raw(args, options);
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    return JSON.parse(result.stdout);
  };
  const asyncCli = async (args) =>
    JSON.parse(
      (
        await exec(
          process.execPath,
          [bin, ...args, "--ledger", ledger, "--json"],
          { env, timeout: 25_000 },
        )
      ).stdout,
    );
  const submit = async (stageId, taskId = id) => {
    const { deliverableDir } = await prepareDraftDir({
      ledgerDir: ledger,
      role: "dev",
      task: loadLedgerState(ledger).tasks.get(taskId),
      stageId,
    });
    writeFileSync(join(deliverableDir, "index.md"), "# Test proposal");
    return proposeStage({
      ledgerDir: ledger,
      role: "dev",
      taskId,
      stageId,
      fromDir: deliverableDir,
    });
  };
  if (review) await submit(stages[0].id);
  return {
    root,
    home,
    ledger,
    id,
    reasonFile,
    env,
    raw,
    cli,
    asyncCli,
    submit,
    makeTask,
    run: (...args) => cli(["run", "--adapter", "mock", ...args]),
    status: (...args) =>
      cli(["show-status", "--adapter", "mock", ...args]).nextAction,
    wait: (...args) =>
      cli([
        "wait-event",
        "--adapter",
        "mock",
        "--on",
        "need-user",
        "--timeout-ms",
        "80",
        ...args,
      ]),
    getTask: () => loadLedgerState(ledger).tasks.get(id),
    events: () => readEvents(ledger),
    launches: () =>
      readFileSync(log, "utf8").trim().split("\n").map(JSON.parse),
  };
}

function assertSameGate(status, waited, why) {
  const { dedupKey, ...gate } = status.needUserItems.find(
    ({ reason }) => reason === why,
  );
  assert.ok(dedupKey);
  assert.deepEqual(
    waited.gates.find(({ reason }) => reason === why),
    gate,
  );
  return gate;
}

for (const [first, second] of [
  ["blocked", "blocked"],
  ["failed", "failed"],
  ["blocked", "failed"],
  ["failed", "blocked"],
]) {
  test(`fuses non-landing action across runs: ${first} then ${second}`, async (t) => {
    const review = first === "failed";
    const f = await fixture(
      t,
      [stage("design", "dev", review ? ["arch", "qa", "user"] : [])],
      `
if (pkt.taskId !== "1") {
  success(worker("propose-stage", ["--from", draft()]));
  process.exitCode = 7;
} else if ((${JSON.stringify([first, second])})[prior.filter((item) => item.taskId === "1").length] === "blocked") {
  console.error("CONFLICT");
  process.exitCode = 4;
}`,
      { review, tags: ["recovery"] },
    );
    assert.equal(f.run("--max-steps", "1").dispatches[0].outcome, first);
    const [attempt] = relevantEvents(f.events());
    assert.equal(f.getTask().dispatchFailure.count, 1);
    assert.equal(f.getTask().stageBlock, undefined);
    if (!review)
      assert.equal(
        f.wait("--after-seq", String(attempt.seq - 1)).outcome,
        "timeout",
      );
    const other = await f.makeTask("Independent task", {
      towerJson: { stages: [stage("different")] },
      tags: ["other"],
    });
    const result = f.run("--concurrency", "2");
    assert.deepEqual(
      result.dispatches.map(({ outcome }) => outcome).sort(),
      ["completed", second].sort(),
    );
    assert.equal(
      loadLedgerState(f.ledger).tasks.get(other.id).status,
      "completed",
    );
    assert.equal(
      f.launches().filter(({ taskId }) => taskId === f.id).length,
      2,
    );
    assert.equal(f.run().stepsExecuted, 0);
    const failures = relevantEvents(f.events());
    assert.deepEqual(
      failures.map(({ payload }) => payload.outcome),
      [first, second],
    );
    const next = f.status("--tag", "recovery");
    const gate = assertSameGate(
      next,
      f.wait("--task", f.id, "--tag", "recovery"),
      "dispatch-stalled",
    );
    assert.equal(gate.action, review ? "review" : "propose");
    assert.equal(gate.blockSeq, failures[1].seq);
    assert.equal(gate.attempts, 2);
    assert.equal(gate.threshold, 2);
    assert.equal(gate.lastOutcome, second);
    assert.deepEqual(
      next.needUserItems.map(({ reason }) => reason),
      review ? ["dispatch-stalled", "user-approval"] : ["dispatch-stalled"],
    );
    assert.equal(f.wait("--task", f.id, "--tag", "other").outcome, "timeout");
    if (review) return;
    f.cli(["pause-runner"]);
    assert.equal(f.status().kind, "paused");
    assertSameGate(f.status(), f.wait(), "dispatch-stalled");
    assert.equal(
      f.wait("--after-seq", String(gate.blockSeq)).outcome,
      "timeout",
    );
    const { dispatchEpoch, towerRevision } = f.getTask();
    const reopen = f.cli(
      ["reopen-stage", "--task", f.id, "--stage", "design", "--reason=-"],
      { input: reason },
    );
    assert.equal(reopen.blockSeq, gate.blockSeq);
    assert.equal(reopen.dispatchEpoch, dispatchEpoch + 1);
    assert.equal(f.getTask().towerRevision, towerRevision);
    assert.equal(f.wait().outcome, "timeout");
    f.cli(["resume-runner"]);
    const before = f.events().at(-1).seq;
    f.run();
    assert.ok(
      f.wait("--after-seq", String(before)).gates[0].blockSeq > gate.blockSeq,
    );
  });
}

for (const review of [false, true]) {
  test(`live non-landing ${review ? "reviewer" : "proposer"} reports before exit and cannot submit the same dispatch`, async (t) => {
    const f = await fixture(
      t,
      [stage("design", "dev", review ? ["arch", "qa"] : []), stage("future")],
      `
const invalidFile = join(pkt.ledgerDir, "bad-reason.txt");
for (const bytes of [Buffer.from([0xff]), Buffer.alloc(4097, 0x61), Buffer.from(" \\n ")]) {
  writeFileSync(invalidFile, bytes);
  assert.notEqual(worker("block-stage", ["--reason", invalidFile]).status, 0);
}
assert.notEqual(worker("block-stage", ["--manual", "--reason", reasonFile]).status, 0);
assert.notEqual(worker("block-stage", ["--target-stage", "future", "--reason", reasonFile]).status, 0);
assert.notEqual(worker("block-stage", ["--as", "qa", "--reason", reasonFile]).status, 0);
assert.notEqual(worker("block-stage", ["--reason", reasonFile], undefined, { SILVERMOON_DISPATCH_ID: "forged" }).status, 0);
writeFileSync(join(pkt.ledgerDir, "saved-env.json"), JSON.stringify(Object.fromEntries(
  Object.entries(process.env).filter(([key]) => key.startsWith("SILVERMOON_"))
)));
const args = pkt.action === "review" ? ["--reason=-"] : ["--target-stage", pkt.stageId, "--reason", reasonFile];
success(worker("block-stage", args, reason));
assert.notEqual(worker("block-stage", args, reason).status, 0);
const result = pkt.action === "review" ? worker("approve-stage") : worker("propose-stage", ["--from", draft()]);
assert.equal(JSON.parse(result.stderr).code, "STALE_DISPATCH");
for (let i = 0; i < 400 && !existsSync(join(pkt.ledgerDir, "released")); i++) await delay(25);
process.exitCode = 9;
`,
      { review },
    );
    const before = f.events().at(-1).seq;
    const wait = f.asyncCli([
      "wait-event",
      "--adapter",
      "mock",
      "--on",
      "need-user",
      "--after-seq",
      String(before),
      "--timeout-ms",
      "8000",
    ]);
    const running = f.asyncCli(["run", "--adapter", "mock"]);
    let gate;
    try {
      const waited = await wait;
      gate = assertSameGate(f.status(), waited, "worker-blocked");
    } finally {
      writeFileSync(join(f.ledger, "released"), "");
      const result = await running;
      assert.equal(result.dispatches[0].exitCode, 9);
      assert.deepEqual(result.dispatches[0].matchedEvent, {
        seq: relevantEvents(f.events())[0].seq,
        type: "stage.blocked",
      });
    }
    assert.equal(gate.message, reason);
    assert.equal(gate.targetStageId, review ? null : "design");
    const stillCurrent = f.getTask();
    const [blocked] = relevantEvents(f.events());
    assert.deepEqual(
      relevantEvents(f.events()).map(({ type }) => type),
      ["stage.blocked"],
    );
    assert.equal(blocked.actor, review ? "arch" : "dev");
    const reopen = [
      "reopen-stage",
      "--task",
      f.id,
      "--stage",
      "design",
      "--reason",
      f.reasonFile,
    ];
    for (const invalid of [
      f.raw(["worker", "--as", "dev", ...reopen]),
      f.raw(reopen, { extraEnv: { SILVERMOON_ROLE: "dev" } }),
      f.raw([...reopen, "--patch", "{}"]),
      f.raw([
        "reopen-stage",
        "--task",
        f.id,
        "--stage",
        "future",
        "--reason",
        f.reasonFile,
      ]),
      f.raw([
        "worker",
        "--as",
        "dev",
        "block-stage",
        "--task",
        f.id,
        "--stage",
        "design",
        "--reason",
        f.reasonFile,
      ]),
      f.raw(
        [
          "worker",
          "block-stage",
          "--task",
          f.id,
          "--stage",
          "design",
          "--reason",
          f.reasonFile,
        ],
        {
          extraEnv: JSON.parse(
            readFileSync(join(f.ledger, "saved-env.json"), "utf8"),
          ),
        },
      ),
    ])
      assert.notEqual(invalid.status, 0);
    assert.equal(f.events().at(-1).seq, blocked.seq);
    const { blockSeq, seq } = f.cli(reopen);
    assert.equal(blockSeq, blocked.seq);
    assert.equal(f.getTask().latestReopen.seq, seq);
    assert.deepEqual(
      f.getTask().tower.stages[0].proposals,
      stillCurrent.tower.stages[0].proposals,
    );
    assert.equal(f.getTask().tower.stages[0].currentProposalId, null);
    assert.notEqual(f.raw(reopen).status, 0);
    assert.equal(f.status().parallelizable[0].latestReopen.reason, reason);
    assert.equal(f.wait().outcome, "timeout");
    if (review) {
      const newProposal = await f.submit("design");
      assert.notEqual(
        newProposal.proposalId,
        stillCurrent.tower.stages[0].currentProposalId,
      );
      assert.equal(
        f.getTask().tower.stages[0].proposals[0].artifactCid,
        newProposal.artifactCid,
      );
    }
  });
}

test("the fast failure opens a gate during a parallel run and watch resumes after reopen", async (t) => {
  const f = await fixture(
    t,
    [stage("design")],
    `
if (pkt.taskId !== "1") {
  for (let i = 0; i < 400 && !existsSync(join(pkt.ledgerDir, "release-peer")); i++) await delay(25);
  assert.ok(existsSync(join(pkt.ledgerDir, "release-peer")));
} else if (!pkt.latestReopen) {
  process.exit(1);
}
success(worker("propose-stage", ["--from", draft()]));
`,
  );
  f.run("--max-steps", "1");
  const other = await f.makeTask("Slow independent worker");
  const cursor = f.events().at(-1).seq;
  const waiting = f.asyncCli([
    "wait-event",
    "--adapter",
    "mock",
    "--on",
    "need-user",
    "--task",
    f.id,
    "--after-seq",
    String(cursor),
    "--timeout-ms",
    "7000",
  ]);
  const running = f.asyncCli([
    "run",
    "--adapter",
    "mock",
    "--watch",
    "--concurrency",
    "2",
    "--max-steps",
    "3",
  ]);
  try {
    const result = await waiting;
    assert.equal(result.gates[0].reason, "dispatch-stalled");
    assert.equal(
      loadLedgerState(f.ledger).tasks.get(other.id).status,
      "active",
    );
    f.cli([
      "reopen-stage",
      "--task",
      f.id,
      "--stage",
      "design",
      "--reason",
      f.reasonFile,
    ]);
  } finally {
    writeFileSync(join(f.ledger, "release-peer"), "");
    const result = await running;
    assert.deepEqual(
      result.dispatches.map(({ outcome }) => outcome),
      ["failed", "completed", "completed"],
    );
  }
  assert.equal(f.getTask().status, "completed");
});

test("replay, snapshots and archive preserve failure counts, open gates and explicit recovery", async (t) => {
  const f = await fixture(
    t,
    [stage("design", "dev", ["arch", "qa"])],
    `
    if (process.env.SM_DIRECTIVE) {
      const { addDirective } = await import(${JSON.stringify(new URL("../lib/core.mjs", import.meta.url).href)});
      await addDirective({ ledgerDir: pkt.ledgerDir, scope: "task", taskId: pkt.taskId, text: "Relevant change" });
    }
    process.exitCode = 7;`,
    { review: true },
  );
  const original = f.getTask().tower.stages[0].currentProposalId;
  assert.equal(f.run("--max-steps", "1").dispatches[0].outcome, "failed");
  assert.equal(
    f.cli(["run", "--adapter", "mock", "--max-steps", "1"], {
      extraEnv: { SM_DIRECTIVE: "1" },
    }).dispatches[0].outcome,
    "stale",
  );
  assert.equal(f.getTask().dispatchFailure.count, 1);
  const failed = relevantEvents(f.events())[0];
  for (const [actor, patch] of [
    ["dev", {}],
    ["silvermoon", { outcome: "completed", dispatchId: "other" }],
    ["silvermoon", { dispatchEpoch: 0, dispatchId: "other" }],
    ["silvermoon", {}],
  ]) {
    const snapshot = serializeRawState(loadLedgerState(f.ledger)._raw);
    const raw = deserializeRawState(snapshot);
    assert.throws(() =>
      applyEventToRawState(raw, {
        ...failed,
        actor,
        seq: snapshot.seq + 1,
        payload: { ...failed.payload, ...patch },
      }),
    );
    assert.deepEqual(serializeRawState(raw), snapshot);
  }
  await approveStage({
    ledgerDir: f.ledger,
    actor: "arch",
    approver: "arch",
    taskId: f.id,
    stageId: "design",
    proposalId: original,
  });
  assert.equal(f.getTask().dispatchFailure, undefined);
  f.run();
  assert.equal(f.getTask().stageBlock.role, "qa");
  const before = f.getTask();
  const storage = resolveStorage({
    projectSlug: "demo",
    env: { SILVERMOON_HOME: f.home },
  });
  const archive = join(f.root, "recovery.tar.gz");
  await archiveProject({
    storage,
    project: "demo",
    out: archive,
    keepSource: true,
  });
  const restored = await restoreProject({
    storage,
    from: archive,
    slug: "restored",
  });
  assert.deepEqual(loadLedgerState(restored.ledgerDir).tasks.get(f.id), before);
  await assert.rejects(
    transact(f.ledger, () => ({
      events: [
        {
          type: "task.stage.reopened",
          actor: "qa",
          payload: { taskId: f.id, stageId: "design", reason },
        },
      ],
    })),
    { code: "FORBIDDEN" },
  );
  f.cli([
    "reopen-stage",
    "--task",
    f.id,
    "--stage",
    "design",
    "--reason",
    f.reasonFile,
  ]);
  const events = f.events();
  const full = serializeRawState(reduceEvents(events)._raw);
  for (const cutoff of [failed.seq - 1, failed.seq, before.stageBlock.seq]) {
    const snapshot = serializeRawState(
      reduceEvents(events.slice(0, cutoff))._raw,
    );
    assert.deepEqual(
      serializeRawState(reduceEvents(events.slice(cutoff), snapshot)._raw),
      full,
    );
  }
});

test("a real landing conflict waits for Master reopen and fresh review before the remote moves", async (t) => {
  const gitRoot = mkdtempSync(join(tmpdir(), "sm-landing-origin-"));
  t.after(() => rmSync(gitRoot, { recursive: true, force: true }));
  const origin = join(gitRoot, "origin.git");
  const checkout = join(gitRoot, "checkout");
  const git = (...args) => {
    const result = spawnSync("git", ["-C", checkout, ...args], {
      encoding: "utf8",
      timeout: 10000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  mkdirSync(checkout);
  git("init", "--bare", origin);
  git("init", "-b", "main");
  git("config", "user.name", "Landing test");
  git("config", "user.email", "test@example.invalid");
  git("remote", "add", "origin", origin);
  const commit = (text) => {
    writeFileSync(join(checkout, "tracked"), text);
    git("add", "tracked");
    git("commit", "-m", text);
    return git("rev-parse", "HEAD");
  };
  commit("base");
  git("switch", "-c", "candidate");
  commit("candidate");
  git("switch", "main");
  const baseline = commit("main advanced");
  git("push", "origin", "main");

  const implementation = stage("implementation", "dev", ["arch"]);
  const f = await fixture(
    t,
    [implementation, stage("landing")],
    `
    const git = (...args) => spawnSync("git", ["-C", ${JSON.stringify(checkout)}, ...args], { encoding: "utf8" });
    assert.equal(pkt.stageId, "landing");
    const probe = git("merge-tree", "--write-tree", "main", "candidate");
    if (probe.status === 1) {
      assert.match(probe.stdout, /CONFLICT/);
      if (!process.env.SM_FALLBACK) success(worker("block-stage", ["--target-stage", "implementation", "--reason", reasonFile]));
      process.exitCode = 6;
    } else {
      assert.equal(probe.status, 0, probe.stderr);
      assert.equal(git("merge", "--ff-only", "candidate").status, 0);
      assert.equal(git("push", "origin", "main").status, 0);
      success(worker("propose-stage", ["--from", draft()]));
    }`,
  );
  const approve = (proposalId) =>
    approveStage({
      ledgerDir: f.ledger,
      approver: "arch",
      actor: "arch",
      taskId: f.id,
      stageId: implementation.id,
      proposalId,
    });
  const first = await f.submit(implementation.id);
  await approve(first.proposalId);
  const fallback = f.cli(["run", "--adapter", "mock"], {
    extraEnv: { SM_FALLBACK: "1" },
  });
  assert.deepEqual(
    fallback.dispatches.map(({ outcome }) => outcome),
    ["failed", "failed"],
  );
  assertSameGate(f.status(), f.wait(), "dispatch-stalled");
  assert.equal(
    git("ls-remote", "origin", "refs/heads/main").split("\t")[0],
    baseline,
  );
  const reopen = [
    "reopen-stage",
    "--task",
    f.id,
    "--stage",
    implementation.id,
    "--reason",
    f.reasonFile,
  ];
  f.cli(reopen);
  const second = await f.submit(implementation.id);
  await approve(second.proposalId);
  const block = f.run().dispatches[0];
  assert.equal(block.matchedEvent.type, "stage.blocked");
  assert.equal(
    assertSameGate(f.status(), f.wait(), "worker-blocked").targetStageId,
    implementation.id,
  );
  assert.equal(f.run().stepsExecuted, 0);
  assert.equal(f.getTask().tower.stages[1].proposals.length, 0);
  assert.equal(
    git("ls-remote", "origin", "refs/heads/main").split("\t")[0],
    baseline,
  );
  f.cli(reopen);
  assert.equal(f.status().parallelizable[0].stageId, implementation.id);
  git("switch", "candidate");
  assert.equal(
    spawnSync("git", ["merge", "--no-edit", "main"], { cwd: checkout }).status,
    1,
  );
  const landed = commit("resolved");
  git("switch", "main");
  const third = await f.submit(implementation.id);
  const next = f.status().parallelizable;
  assert.deepEqual(
    next.map(({ action, stageId }) => [action, stageId]),
    [["review", implementation.id]],
  );
  await approve(third.proposalId);
  assert.equal(f.run().dispatches[0].outcome, "completed");
  git("fetch", "origin", "main");
  assert.equal(git("rev-parse", "origin/main"), landed);
  assert.equal(f.getTask().status, "completed");
  assert.equal(f.run().stepsExecuted, 0);
  assert.equal(
    git("ls-remote", "origin", "refs/heads/main").split("\t")[0],
    landed,
  );
  const completed = f.cli(reopen);
  assert.equal(completed.status, "active");
  assert.equal(f.getTask().tower.stages[1].currentConsensusId, null);
});
