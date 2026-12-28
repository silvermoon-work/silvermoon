import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import {
  DISPATCH_FAILURE_THRESHOLD,
  activateTask,
  addDirective,
  applyEventToRawState,
  approveStage,
  archiveProject,
  closeTask,
  createTask,
  deactivateTask,
  deserializeRawState,
  evaluateTask,
  importPreset,
  initProject,
  loadLedgerState,
  prepareDraftDir,
  proposeStage,
  readEvents,
  reduceEvents,
  rejectStage,
  resolveObject,
  resolveStorage,
  retryStage,
  restoreProject,
  retireDirective,
  serializeRawState,
  setRoleModel,
  setTaskDeps,
  setWorkspace,
  stageBasis,
  tagTask,
  transact,
  updateStage,
  writeSnapshot,
} from "../lib/core.mjs";
import { getCurrentSegmentPath } from "../src/events.mjs";
import { cliEnv } from "./cli-env.mjs";

const exec = promisify(execFile);
const repo = resolve(import.meta.dirname, "..");
const bin = join(repo, "bin", "silvermoon.mjs");
const coreUrl = new URL("../lib/core.mjs", import.meta.url).href;
const stage = (id, proposer = "dev", approvers = []) => ({
  id,
  proposer,
  approvers,
  deliverable: id,
});
const reason = "需要先解决冲突。\n保留 `Markdown`。";
const maximumReason = "灯".repeat(1365) + "!";
const relevantEvents = (events) =>
  events.filter(({ type }) =>
    ["stage.dispatch.failed", "stage.andon", "stage.retried"].includes(type),
  );

test("backlog input changes consume work without reactivating the task or reviving an Andon", async (t) => {
  const f = await fixture(
    t,
    [stage("design", "dev", ["user"]), stage("next")],
    `success(worker("andon", ["--reason=-"], reason));`,
  );
  const key = { ledgerDir: f.ledger, taskId: f.id };
  const basis = () => {
    const state = loadLedgerState(f.ledger);
    return stageBasis(state._raw, state.tasks.get(f.id), 0);
  };
  const human = {
    ...key,
    actor: "silvermoon",
    approver: "user",
    stageId: "design",
    confirmation: "Confirmed",
  };
  const { proposalId } = await f.submit("design");
  await deactivateTask({ ...key, reason });
  await addDirective({ ...key, scope: "task", text: "Task correction" });
  assert.equal(f.getTask().status, "backlog");
  assert.equal(f.getTask().tower.stages[0].currentProposalId, null);
  await activateTask(key);
  await assert.rejects(approveStage({ ...human, proposalId }));

  const targeted = await addDirective({
    ...key,
    scope: "task",
    stageId: "design",
    text: "Targeted correction",
  });
  f.run("--max-steps", "1");
  const original = f.getTask().andon;
  assert.ok(original);
  const originalEpoch = f.getTask().dispatchEpoch;
  f.cli([
    "insert-stage",
    "--task",
    f.id,
    "--after",
    "next",
    "--stage-spec",
    JSON.stringify(stage("later")),
  ]);
  assert.equal(f.getTask().dispatchEpoch, originalEpoch);
  assert.deepEqual(f.getTask().andon, original);
  await deactivateTask({ ...key, reason });
  await activateTask(key);
  assert.deepEqual(f.getTask().andon, original);

  await deactivateTask({ ...key, reason });
  const initialBasis = basis();
  const project = await addDirective({
    ledgerDir: f.ledger,
    scope: "project",
    text: "Project correction",
  });
  assert.notEqual(basis(), initialBasis);
  assert.equal(f.getTask().andon, undefined);
  await retireDirective({ ledgerDir: f.ledger, id: project.id });
  assert.equal(basis(), initialBasis);
  await activateTask(key);
  assert.equal(f.getTask().andon, undefined);

  await transact(f.ledger, (state) => ({
    events: [
      {
        type: "stage.dispatch.failed",
        actor: "silvermoon",
        payload: {
          taskId: f.id,
          stageId: "design",
          role: "dev",
          action: "propose",
          dispatchEpoch: state.tasks.get(f.id).dispatchEpoch,
          proposalId: null,
          basisCid: stageBasis(state._raw, state.tasks.get(f.id), 0),
          dispatchId: "attempt",
          outcome: "failed",
          exitCode: 1,
          signal: null,
        },
      },
    ],
  }));
  assert.equal(f.getTask().dispatchFailure.count, 1);
  await deactivateTask({ ...key, reason });
  await addDirective({ ...key, scope: "task", text: "After failure" });
  assert.equal(f.getTask().dispatchFailure, undefined);
  await activateTask(key);

  const replacement = await f.submit("design");
  await deactivateTask({ ...key, reason });
  await retireDirective({ ledgerDir: f.ledger, id: targeted.id });
  assert.equal(f.getTask().status, "backlog");
  await activateTask(key);
  await assert.rejects(
    approveStage({ ...human, proposalId: replacement.proposalId }),
  );
  const events = f.events();
  const cutoff = events.length - 4;
  const snapshot = serializeRawState(
    reduceEvents(events.slice(0, cutoff))._raw,
  );
  assert.deepEqual(
    serializeRawState(reduceEvents(events.slice(cutoff), snapshot)._raw),
    serializeRawState(reduceEvents(events)._raw),
  );
});

test("Worker task views keep Andon metadata but not local stop evidence across tasks and roles", async (t) => {
  const secret = "PRIVATE-WORKER-WAIT-EVIDENCE";
  const f = await fixture(
    t,
    [stage("design")],
    `success(worker("andon", ["--reason=-"], ${JSON.stringify(secret)}));`,
  );
  await f.makeTask("Unrelated task", { activate: false });
  f.run("--max-steps", "1");
  assert.equal(f.wait("--task", f.id).gates[0].message, secret);
  for (const role of ["dev", "qa"]) {
    const show = f.cli(["worker", "--as", role, "show-task", "--task", f.id]);
    const list = f.cli(["worker", "--as", role, "list-tasks"]);
    assert.equal(list.tasks.length, 2);
    for (const view of [show.task, list.tasks.find(({ id }) => id === f.id)]) {
      for (const gate of [view.gates[0], view.blockers[0]]) {
        assert.equal(gate.kind, "andon");
        assert.equal(gate.andonSeq, f.getTask().andon.seq);
        assert.equal(gate.basisCid, f.getTask().andon.basisCid);
      }
    }
    assert.doesNotMatch(JSON.stringify({ show, list }), new RegExp(secret));
  }
});

async function assertResultRejected(ledger, result, code) {
  const current = getCurrentSegmentPath(ledger);
  const before = readFileSync(current);
  const prefix = readEvents(ledger);
  const snapshot = serializeRawState(reduceEvents(prefix)._raw);
  const raw = deserializeRawState(snapshot);
  const event = {
    ...result,
    eventSchemaVersion: 2,
    seq: snapshot.seq + 1,
    ts: prefix.at(-1).ts,
  };
  assert.throws(() => applyEventToRawState(raw, event), { code });
  assert.deepEqual(serializeRawState(raw), snapshot);
  assert.throws(() => reduceEvents([...prefix, event]), { code });
  assert.throws(() => reduceEvents([event], snapshot), { code });
  await assert.rejects(
    transact(ledger, () => ({ events: [result] })),
    {
      code,
    },
  );
  assert.deepEqual(readFileSync(current), before);
  assert.deepEqual(serializeRawState(loadLedgerState(ledger)._raw), snapshot);
}

test("Andon dispatch is consumed after A-B-A in trial, full replay and snapshot replay", async (t) => {
  const ledger = mkdtempSync(join(tmpdir(), "sm-andon-aba-"));
  t.after(() => rmSync(ledger, { force: true, recursive: true }));
  await initProject({ ledgerDir: ledger, slug: "demo", goal: "Andon ABA" });
  const scope = { taskId: "1", stageId: "work" };
  const append = (...events) =>
    transact(ledger, () => ({ events }), { segmentSize: 999 });
  const { state: initial } = await append(
    {
      type: "role.defined",
      actor: "silvermoon",
      payload: { id: "dev", cid: "dev-cid" },
    },
    {
      type: "task.created",
      actor: "silvermoon",
      payload: {
        id: "1",
        title: "Work",
        status: "active",
        dependencies: [],
        towerSpec: { stages: [stage("work")] },
      },
    },
  );
  const basis = (state) => stageBasis(state._raw, state.tasks.get("1"), 0);
  const basisCid = basis(initial);
  const dispatch = { ...scope, basisCid, dispatchId: "old-dispatch" };
  const { state: stopped } = await append({
    type: "stage.andon",
    actor: "dev",
    payload: {
      ...dispatch,
      role: "dev",
      action: "propose",
      dispatchEpoch: 1,
      proposalId: null,
      kind: "reported",
      reason,
    },
  });
  assert.equal(stopped.tasks.get("1").andon.seq, 4);
  const { state: changed } = await append({
    type: "directive.added",
    actor: "silvermoon",
    payload: { scope: "task", taskId: "1", text: "Correction" },
  });
  assert.notEqual(basis(changed), basisCid);
  const { state: restored } = await append({
    type: "directive.retired",
    actor: "silvermoon",
    payload: { id: "dir-5", addedSeq: 5 },
  });
  assert.equal(restored.latestSeq, 6);
  assert.equal(basis(restored), basisCid);
  assert.equal(restored.tasks.get("1").dispatchEpoch, 3);
  assert.equal(restored.tasks.get("1").andon, undefined);
  const snapshot = serializeRawState(restored._raw);
  const snapshotPath = writeSnapshot(ledger, restored._raw);
  const snapshotBytes = readFileSync(snapshotPath);
  const old = {
    type: "stage.proposed",
    actor: "dev",
    payload: {
      ...dispatch,
      proposer: "dev",
      artifactCid: "fixture",
      contractRevision: 1,
      upstreamConsensusId: null,
    },
  };
  const fence = {
    roleCid: "dev-cid",
    dispatchEpoch: 3,
    towerRevision: 1,
    workspaceRevision: 1,
    contractRevision: 1,
    approvalPolicyRevision: 1,
    expectedProposalId: null,
  };
  const proposal = (dispatchId, patch = {}) => ({
    ...old,
    payload: {
      ...old.payload,
      dispatchId,
      dispatchFence: { ...fence, ...patch },
    },
  });
  for (const result of [
    old,
    proposal("old-dispatch", { dispatchEpoch: 1 }),
    proposal("old-dispatch"),
    proposal("unconsumed", { dispatchEpoch: 1 }),
    proposal("unconsumed", { roleCid: "stale-role" }),
    proposal("unconsumed", { expectedProposalId: 99 }),
  ]) {
    await assertResultRejected(ledger, result, "STALE_DISPATCH");
  }
  assert.deepEqual(readFileSync(snapshotPath), snapshotBytes);
  const { events, state } = await append(proposal("fresh-dispatch"));
  assert.equal(state.tasks.get("1").status, "completed");
  assert.equal(state.tasks.get("1").tower.stages[0].currentConsensusId, 7);
  assert.deepEqual(
    serializeRawState(reduceEvents(events, snapshot)._raw),
    serializeRawState(reduceEvents(readEvents(ledger))._raw),
  );
});

test("stage result trial, full replay and snapshot deltas reject invalid actors, work and reviews without side effects", async (t) => {
  const f = await fixture(
    t,
    [stage("design", "dev", ["arch", "user"])],
    `process.exitCode = 7;`,
  );
  const proposal = (task, extra = {}) => ({
    type: "stage.proposed",
    actor: "dev",
    payload: {
      taskId: f.id,
      stageId: "design",
      basisCid: stageBasis(loadLedgerState(f.ledger)._raw, task, 0),
      proposer: "dev",
      artifactCid: "fixture",
      contractRevision: 1,
      upstreamConsensusId: null,
      ...extra,
    },
  });
  const verify = (result, code) => assertResultRejected(f.ledger, result, code);
  await verify({ ...proposal(f.getTask()), actor: "arch" }, "FORBIDDEN");
  await verify(
    proposal(f.getTask(), { contractRevision: 2 }),
    "STALE_DISPATCH",
  );
  await verify(
    proposal(f.getTask(), { upstreamConsensusId: 99 }),
    "STALE_DISPATCH",
  );

  const { proposalId } = await f.submit("design");
  f.run("--max-steps", "1");
  assert.equal(f.getTask().dispatchFailure.count, 1);
  const review = (actor, patch = {}, type = "stage.approved") => ({
    type,
    actor,
    payload: {
      taskId: f.id,
      stageId: "design",
      basisCid: proposal(f.getTask()).payload.basisCid,
      proposalId,
      approver: "user",
      ...patch,
    },
  });
  await verify(proposal(f.getTask()), "STALE_DISPATCH");
  await verify(review("dev", { confirmation: "Confirmed" }), "FORBIDDEN");
  await verify(review("silvermoon"), "FORBIDDEN");
  await verify(review("qa", { approver: "arch" }), "FORBIDDEN");
  await verify(
    review("arch", { approver: "arch", proposalId: proposalId - 1 }),
    "STALE_DISPATCH",
  );
  await verify(
    review("arch", { approver: "arch" }, "stage.rejected"),
    "INVALID_TEXT_INPUT",
  );
  const task = f.getTask();
  for (const type of ["stage.approved", "stage.rejected"]) {
    await verify(
      review(
        "arch",
        {
          approver: "arch",
          reason: "Rework",
          dispatchId: "stale-review",
          dispatchFence: {
            roleCid: loadLedgerState(f.ledger).roles.get("arch").cid,
            dispatchEpoch: task.dispatchEpoch - 1,
            towerRevision: task.towerRevision,
            workspaceRevision: task.workspaceRevision,
            contractRevision: 1,
            approvalPolicyRevision: 1,
            expectedProposalId: proposalId,
          },
        },
        type,
      ),
      "STALE_DISPATCH",
    );
  }
  await transact(f.ledger, () => ({
    events: [review("silvermoon", { confirmation: "Confirmed" })],
  }));
  await verify(
    review("silvermoon", { confirmation: "Again" }),
    "INVALID_STATE",
  );
  await transact(f.ledger, () => ({
    events: [review("arch", { approver: "arch" })],
  }));
  assert.equal(f.getTask().status, "completed");
});

test("equal tower configuration preserves live submission; insertion before work revokes exactly once", async (t) => {
  const f = await fixture(
    t,
    [stage("design"), stage("future")],
    `
const { configureTower, insertStage, loadLedgerState, readEvents } = await import(${JSON.stringify(coreUrl)});
const key = { ledgerDir: pkt.ledgerDir, taskId: pkt.taskId };
const task = () => loadLedgerState(pkt.ledgerDir).tasks.get(pkt.taskId);
const original = task();
const before = readEvents(pkt.ledgerDir);
assert.equal((await configureTower({ ...key, enable: ["design"] })).seq, null);
assert.deepEqual(readEvents(pkt.ledgerDir), before);
assert.equal(task().towerRevision, original.towerRevision);
const dir = draft();
if (task().title === "Insert before") {
  await insertStage({ ...key, beforeStageId: "design", stageSpec: ${JSON.stringify(stage("earlier"))} });
  assert.equal(task().dispatchEpoch, original.dispatchEpoch + 1);
  failure(worker("propose-stage", ["--from", dir]), "STALE_DISPATCH");
} else {
  success(worker("propose-stage", ["--from", dir]));
}
`,
  );
  assert.equal(f.run("--max-steps", "1").dispatches[0].outcome, "completed");
  const second = await f.makeTask("Insert before", { priority: "urgent" });
  assert.equal(f.run("--max-steps", "1").dispatches[0].outcome, "stale");
  const replaced = loadLedgerState(f.ledger).tasks.get(second.id);
  assert.equal(replaced.tower.stages[0].stageId, "earlier");
  assert.equal(replaced.tower.stages[1].currentProposalId, null);
});

test("wait-event preserves the Check challenge kind and affected instance", async (t) => {
  const f = await fixture(
    t,
    [
      {
        ...stage("design"),
        checks: [
          {
            key: "workspace",
            cid: "bafybeibh5ipjaii26n5s5p5dscwkxbarz3x47ra62ldgjmlhxoulglsspi",
            bind: {},
          },
        ],
      },
    ],
    `
failure(worker("andon", ["--check", "unknown", "--reason=-"], reason));
success(worker("andon", ["--check", "workspace", "--reason=-"], reason));
`,
  );
  assert.equal(f.run("--max-steps", "1").dispatches[0].outcome, "blocked");
  const { outcome, gates } = f.wait("--task", f.id);
  assert.equal(outcome, "matched");
  assert.equal(gates.length, 1);
  const [gate] = gates;
  assert.equal(gate.reason, "andon");
  assert.equal(gate.kind, "challenged");
  assert.equal(gate.checkKey, "workspace");
  assert.equal(gate.stageId, "design");
  assert.equal(gate.andonSeq, f.getTask().andon.seq);
});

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
process.on("uncaughtExceptionMonitor", (error) => appendFileSync(log + ".errors", error.stack + "\\n"));
const prior = existsSync(log) ? readFileSync(log, "utf8").trim().split("\\n").map(JSON.parse) : [];
appendFileSync(log, JSON.stringify({ taskId: pkt.taskId, stageId: pkt.stageId, action: pkt.action, role: pkt.role }) + "\\n");
const reasonFile = ${JSON.stringify(reasonFile)};
const reason = ${JSON.stringify(reason)};
const identity = ["--task", pkt.taskId, "--stage", pkt.stageId, "--json"];
const worker = (cmd, extra = [], input, overrides = {}, target = identity) => spawnSync(process.execPath,
  [pkt.cliPath, "worker", cmd, ...target, ...extra], {
    env: { ...process.env, ...overrides }, encoding: "utf8", input, timeout: 10000,
  });
const success = (result) => {
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
};
const failure = (result, code) => {
  assert.ifError(result.error);
  assert.notEqual(result.status, 0);
  const error = JSON.parse(result.stderr);
  assert.equal(error.ok, false);
  assert.ok(error.code);
  if (code) assert.equal(error.code, code);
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
  const raw = (args, { input, extraEnv, json = true } = {}) =>
    spawnSync(
      process.execPath,
      [bin, ...args, "--ledger", ledger, ...(json ? ["--json"] : [])],
      {
        env: { ...env, ...extraEnv },
        encoding: "utf8",
        input,
        timeout: 25_000,
      },
    );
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
    errors: () =>
      existsSync(log + ".errors") ? readFileSync(log + ".errors", "utf8") : "",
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

test("directives preserve the approved prefix until explicitly targeted and never resurrect an old Andon", async (t) => {
  const f = await fixture(
    t,
    [stage("design", "dev", ["arch"]), stage("work")],
    `success(worker("andon", ["--reason=-"], reason));`,
  );
  const { proposalId, artifactCid } = await f.submit("design");
  const approve = (id) =>
    approveStage({
      ledgerDir: f.ledger,
      taskId: f.id,
      stageId: "design",
      actor: "arch",
      approver: "arch",
      proposalId: id,
    });
  await approve(proposalId);
  const upstream = f.getTask().tower.stages[0].currentConsensusId;
  assert.equal(f.run("--max-steps", "1").dispatches[0].outcome, "blocked");
  const first = f.getTask().andon;
  const directive = (options = {}) =>
    addDirective({
      ledgerDir: f.ledger,
      taskId: f.id,
      text: "Updated work inputs",
      ...options,
    });
  const other = await f.makeTask("Independent", { activate: false });
  const irrelevant = await directive({ taskId: other.id });
  await retireDirective({ ledgerDir: f.ledger, id: irrelevant.id });
  const tag = (option, value) =>
    f.cli(["tag-task", "--task", f.id, option, value]);
  tag("--add", "domain:ipab");
  tag("--add", "domain:silvermoon");
  assert.deepEqual(f.getTask().tags, ["domain:silvermoon"]);
  assert.equal(f.wait().gates[0].basisCid, first.basisCid);
  tag("--remove", "domain:");
  assert.deepEqual(f.getTask().tags, []);
  assert.equal(f.getTask().andon.seq, first.seq);
  const noOp = await updateStage({
    ledgerDir: f.ledger,
    taskId: f.id,
    stageId: "work",
    patch: { label: " work " },
  });
  assert.equal(noOp.seq, null);
  assert.equal(f.wait().gates[0].basisCid, first.basisCid);
  const workInput = await directive();
  assert.equal(f.getTask().tower.stages[0].currentConsensusId, upstream);
  assert.notEqual(f.status().parallelizable[0].basisCid, first.basisCid);
  assert.equal(f.wait("--after-seq", String(first.seq - 1)).outcome, "timeout");
  await retireDirective({ ledgerDir: f.ledger, id: workInput.id });
  assert.equal(f.status().parallelizable[0].basisCid, first.basisCid);
  assert.equal(f.wait().outcome, "timeout");
  assert.equal(f.run("--max-steps", "1").dispatches[0].outcome, "blocked");
  await directive({ stageId: "design" });
  assert.equal(f.getTask().andon, undefined);
  assert.equal(f.status().parallelizable[0].stageId, "design");
  assert.equal(f.getTask().tower.stages[0].currentConsensusId, null);
  const revised = await f.submit("design");
  assert.equal(revised.artifactCid, artifactCid);
  assert.notEqual(revised.proposalId, proposalId);
  assert.equal(f.getTask().tower.stages[0].currentConsensusId, null);
  await approve(revised.proposalId);
  assert.notEqual(f.getTask().tower.stages[0].currentConsensusId, upstream);
  assert.equal(f.run("--max-steps", "1").dispatches[0].outcome, "blocked");
  await closeTask({
    ledgerDir: f.ledger,
    taskId: f.id,
    resolution: "wont-fix",
    reason,
  });
  assert.equal(f.getTask().status, "closed");
  assert.equal(f.getTask().andon, undefined);
  assert.equal(f.wait().outcome, "timeout");
});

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
      { review, tags: ["recovery"], workspace: { mode: "dir", path: repo } },
    );
    assert.equal(f.run("--max-steps", "1").dispatches[0].outcome, first);
    const [attempt] = relevantEvents(f.events());
    assert.equal(f.getTask().dispatchFailure.count, 1);
    assert.equal(f.getTask().dispatchFailure.seq, attempt.seq);
    assert.equal(f.getTask().andon, undefined);
    if (!review)
      assert.equal(
        f.wait("--after-seq", String(attempt.seq - 1)).outcome,
        "timeout",
      );
    const other = await f.makeTask("Independent task", {
      towerJson: { stages: [stage("different")] },
      tags: ["other"],
    });
    await tagTask({ ledgerDir: f.ledger, taskId: f.id, add: ["triage"] });
    f.cli(["pause-runner"]);
    f.cli(["resume-runner"]);
    assert.equal(f.getTask().dispatchFailure.seq, attempt.seq);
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
    assert.equal(
      new Set(failures.map(({ payload }) => payload.dispatchId)).size,
      2,
    );
    const next = f.status("--tag", "recovery");
    const gate = assertSameGate(
      next,
      f.wait("--task", f.id, "--tag", "recovery", "--workspace", repo),
      "dispatch-stalled",
    );
    assert.equal(gate.action, review ? "review" : "propose");
    assert.equal(gate.andonSeq, failures[1].seq);
    assert.equal(gate.attempts, 2);
    assert.equal(gate.threshold, 2);
    assert.equal(gate.lastOutcome, second);
    assert.deepEqual(
      next.needUserItems.map(({ reason }) => reason),
      ["dispatch-stalled"],
    );
    assert.equal(f.wait("--task", f.id, "--tag", "other").outcome, "timeout");
    assert.equal(
      f.wait("--task", f.id, "--tag", "recovery", "--workspace", f.root)
        .outcome,
      "timeout",
    );
    if (review) return;
    f.cli(["pause-runner"]);
    assert.equal(f.status().kind, "paused");
    assertSameGate(f.status(), f.wait(), "dispatch-stalled");
    const paused = f.run();
    assert.equal(paused.stopReason, "paused");
    assert.equal(paused.stepsExecuted, 0);
    assert.deepEqual(paused.dispatches, []);
    assert.deepEqual(paused.needUserItems, f.status().needUserItems);
    assert.equal(paused.reportedNeedUserCount, 1);
    const human = f.raw(["run", "--adapter", "mock"], { json: false });
    assert.ifError(human.error);
    assert.equal(human.status, 0, human.stderr);
    assert.equal(
      human.stdout.match(/^\[need-user:dispatch-stalled\]/gm)?.length,
      1,
    );
    assert.equal(
      f.wait("--after-seq", String(gate.andonSeq)).outcome,
      "timeout",
    );
    const { dispatchEpoch, towerRevision } = f.getTask();
    const reopen = f.cli(
      ["retry-stage", "--task", f.id, "--stage", "design", "--reason=-"],
      { input: reason },
    );
    assert.equal(reopen.previousBasisCid, gate.basisCid);
    assert.notEqual(reopen.basisCid, gate.basisCid);
    assert.equal(f.getTask().dispatchEpoch, dispatchEpoch + 1);
    assert.equal(f.getTask().towerRevision, towerRevision);
    assert.equal(f.wait().outcome, "timeout");
    f.cli(["resume-runner"]);
    const before = f.events().at(-1).seq;
    f.run("--max-steps", "1");
    assert.equal(f.getTask().dispatchFailure.count, 1);
    assert.equal(f.wait("--after-seq", String(before)).outcome, "timeout");
    f.run("--max-steps", "1");
    assert.ok(
      f.wait("--after-seq", String(before)).gates[0].andonSeq > gate.andonSeq,
    );
  });
}

for (const review of [false, true]) {
  test(`live non-landing ${review ? "reviewer" : "proposer"} reports before exit and cannot submit the same dispatch`, async (t) => {
    const f = await fixture(
      t,
      [
        { ...stage("skipped"), skipped: true },
        stage("design", "dev", review ? ["arch", "qa"] : []),
        stage("future"),
      ],
      `
const { readEvents, addDirective } = await import(${JSON.stringify(coreUrl)});
const pre = JSON.parse(process.env.SILVERMOON_DISPATCH_PRECONDITIONS);
const block = ["--reason", reasonFile];
const badBlock = (...args) => failure(worker("andon", ...args));
const old = (patch) => ({ SILVERMOON_DISPATCH_PRECONDITIONS: JSON.stringify({ ...pre, ...patch }) });
const before = readEvents(pkt.ledgerDir);
const invalidFile = join(pkt.ledgerDir, "bad-reason.txt");
for (const bytes of [Buffer.alloc(0), Buffer.from([0xff]), Buffer.from("灯".repeat(1365) + "!!"), Buffer.from(" \\n ")]) {
  writeFileSync(invalidFile, bytes);
  badBlock(["--reason", invalidFile]);
}
for (const args of [
  ["--reason", pkt.ledgerDir], ["--reason", "inline reason"], ["--reason-file", reasonFile],
  [...block, "--manual"], [...block, "--reason", reasonFile], [...block, "--unknown"], [...block, "extra"],
  [...block, "--as", "qa"],
  ...["future", "skipped", "missing"].map((stage) => [...block, "--target-stage", stage]),
]) badBlock(args);
for (const [taskId, stageId] of [["2", "design"], [pkt.taskId, "future"]]) {
  failure(worker("andon", block, undefined, {}, ["--task", taskId, "--stage", stageId, "--json"]), "FORBIDDEN");
}
for (const patch of [{ dispatchId: "forged" }, { dispatchEpoch: pre.dispatchEpoch - 1 }, { directiveWatermarkSeq: pre.directiveWatermarkSeq + 1 }]) {
  failure(worker("andon", block, undefined, {
    ...old(patch), ...(patch.dispatchId && { SILVERMOON_DISPATCH_ID: patch.dispatchId }),
  }), "STALE_DISPATCH");
}
assert.deepEqual(readEvents(pkt.ledgerDir), before);
if (process.env.SM_STALE_DIRECTIVE) {
  await addDirective({ ledgerDir: pkt.ledgerDir, scope: "task", taskId: pkt.taskId, text: "Relevant change" });
  const updated = readEvents(pkt.ledgerDir);
  failure(worker("andon", block), "STALE_DISPATCH");
  assert.deepEqual(readEvents(pkt.ledgerDir), updated);
  writeFileSync(join(pkt.ledgerDir, "directive-checked"), "");
  process.exit(9);
}
writeFileSync(join(pkt.ledgerDir, "saved-env.json"), JSON.stringify(Object.fromEntries(
  Object.entries(process.env).filter(([key]) => key.startsWith("SILVERMOON_"))
)));
const args = pkt.action === "review" ? ["--reason=-"] : block;
const text = pkt.action === "review" ? reason + "\\x1b[31m" : ${JSON.stringify(maximumReason)};
if (pkt.action === "propose") writeFileSync(reasonFile, text);
const { taskId, stageId, action, andonSeq, basisCid } = success(worker("andon", args, text));
assert.deepEqual({ taskId, stageId, action, basisCid }, {
  taskId: pkt.taskId, stageId: pkt.stageId, action: pkt.action, basisCid: pkt.basisCid,
});
const recorded = readEvents(pkt.ledgerDir);
assert.equal(recorded.at(-1).seq, andonSeq);
assert.equal(recorded.at(-1).payload.reason, text);
failure(worker("andon", args, text));
if (pkt.action === "review") {
  failure(worker("approve-stage"), "STALE_DISPATCH");
  failure(worker("reject-stage", block), "STALE_DISPATCH");
} else {
  failure(worker("propose-stage", ["--from", draft()]), "STALE_DISPATCH");
}
assert.deepEqual(readEvents(pkt.ledgerDir), recorded);
writeFileSync(join(pkt.ledgerDir, "block-checked"), "");
for (let i = 0; i < 400 && !existsSync(join(pkt.ledgerDir, "released")); i++) await delay(25);
process.exitCode = 9;
`,
    );
    if (review) await f.submit("design");
    await f.makeTask("Different task", { activate: false });
    if (review) {
      const stale = f.cli(["run", "--adapter", "mock", "--max-steps", "1"], {
        extraEnv: { SM_STALE_DIRECTIVE: "1" },
      });
      assert.equal(stale.dispatches[0].outcome, "stale");
      assert.equal(f.errors(), "");
      assert.equal(
        readFileSync(join(f.ledger, "directive-checked"), "utf8"),
        "",
      );
      assert.deepEqual(relevantEvents(f.events()), []);
      await f.submit("design");
    }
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
    const running = f.asyncCli([
      "run",
      "--adapter",
      "mock",
      "--max-steps",
      "1",
    ]);
    let gate;
    try {
      const waited = await wait;
      gate = assertSameGate(f.status(), waited, "andon");
    } finally {
      writeFileSync(join(f.ledger, "released"), "");
      const result = await running;
      assert.equal(f.errors(), "");
      assert.equal(result.dispatches[0].exitCode, 9);
      assert.deepEqual(result.dispatches[0].matchedEvent, {
        seq: relevantEvents(f.events())[0].seq,
        type: "stage.andon",
      });
    }
    assert.equal(readFileSync(join(f.ledger, "block-checked"), "utf8"), "");
    assert.equal(gate.message, review ? reason + "\\u001b[31m" : maximumReason);
    assert.equal(gate.basisCid, f.getTask().andon.basisCid);
    const stillCurrent = f.getTask();
    const [blocked] = relevantEvents(f.events());
    assert.deepEqual(
      relevantEvents(f.events()).map(({ type }) => type),
      ["stage.andon"],
    );
    assert.equal(blocked.actor, review ? "arch" : "dev");
    const reopen = [
      "retry-stage",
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
        "retry-stage",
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
        "andon",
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
          "andon",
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
    const { previousBasisCid, basisCid, seq } = f.cli(reopen);
    assert.equal(previousBasisCid, blocked.payload.basisCid);
    assert.equal(f.getTask().tower.stages[1].retryNonce, seq);
    assert.deepEqual(
      f.getTask().tower.stages[1].proposals,
      stillCurrent.tower.stages[1].proposals,
    );
    assert.equal(f.getTask().tower.stages[1].currentProposalId, null);
    assert.notEqual(f.raw(reopen).status, 0);
    assert.equal(f.status().parallelizable[0].basisCid, basisCid);
    assert.equal(f.wait().outcome, "timeout");
    if (review) {
      const newProposal = await f.submit("design");
      assert.notEqual(
        newProposal.proposalId,
        stillCurrent.tower.stages[1].currentProposalId,
      );
      assert.equal(
        f.getTask().tower.stages[1].proposals[0].artifactCid,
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
} else if (prior.filter(({ taskId }) => taskId === "1").length < 2) {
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
      "retry-stage",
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
      const { addDirective } = await import(${JSON.stringify(coreUrl)});
      await addDirective({ ledgerDir: pkt.ledgerDir, scope: "task", taskId: pkt.taskId, text: "Relevant change" });
    }
    process.exitCode = 7;`,
    { review: true },
  );
  assert.equal(f.run("--max-steps", "1").dispatches[0].outcome, "failed");
  assert.equal(
    f.cli(["run", "--adapter", "mock", "--max-steps", "1"], {
      extraEnv: { SM_DIRECTIVE: "1" },
    }).dispatches[0].outcome,
    "stale",
  );
  assert.equal(f.getTask().dispatchFailure, undefined);
  const { proposalId: original } = await f.submit("design");
  assert.equal(f.run("--max-steps", "1").dispatches[0].outcome, "failed");
  const failed = relevantEvents(f.events()).at(-1);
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
  const { taskId, stageId, action, role, dispatchEpoch, proposalId } =
    failed.payload;
  const syntheticBlock = {
    type: "stage.andon",
    actor: role,
    payload: {
      taskId,
      stageId,
      action,
      role,
      dispatchEpoch,
      proposalId,
      dispatchId: "other",
      reason,
      basisCid: failed.payload.basisCid,
      kind: "reported",
    },
  };
  const beforeInvalid = f.events();
  for (const event of [
    {
      ...syntheticBlock,
      payload: { ...syntheticBlock.payload, reason: " \n" },
    },
    {
      ...syntheticBlock,
      payload: { ...syntheticBlock.payload, targetStageId: "missing" },
    },
    { ...syntheticBlock, type: "stage.recovery.unknown" },
  ]) {
    await assert.rejects(transact(f.ledger, () => ({ events: [event] })));
    assert.deepEqual(f.events(), beforeInvalid);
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
  assert.equal(f.getTask().dispatchFailure.role, "qa");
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
          type: "stage.retried",
          actor: "qa",
          payload: { taskId: f.id, stageId: "design", reason },
        },
      ],
    })),
    { code: "FORBIDDEN" },
  );
  f.cli([
    "retry-stage",
    "--task",
    f.id,
    "--stage",
    "design",
    "--reason",
    f.reasonFile,
  ]);
  const events = f.events();
  const full = serializeRawState(reduceEvents(events)._raw);
  for (const cutoff of [
    failed.seq - 1,
    failed.seq,
    before.dispatchFailure.seq,
  ]) {
    const snapshot = serializeRawState(
      reduceEvents(events.slice(0, cutoff))._raw,
    );
    assert.deepEqual(
      serializeRawState(reduceEvents(events.slice(cutoff), snapshot)._raw),
      full,
    );
  }
  const reopenedArchive = join(f.root, "reopened.tar.gz");
  await archiveProject({
    storage,
    project: "demo",
    out: reopenedArchive,
    keepSource: true,
  });
  const reopenedRestore = await restoreProject({
    storage,
    from: reopenedArchive,
    slug: "reopened",
  });
  assert.deepEqual(readEvents(reopenedRestore.ledgerDir), events);
  assert.deepEqual(
    loadLedgerState(reopenedRestore.ledgerDir).tasks.get(f.id),
    f.getTask(),
  );
});

test("workspace and lifecycle preserve the failure streak; proposal and rejection end it", async (t) => {
  const f = await fixture(
    t,
    [stage("design", "dev", ["arch"])],
    "process.exitCode = 7;",
  );
  const runOnce = () => {
    assert.equal(f.run("--max-steps", "1").dispatches[0].outcome, "failed");
    assert.equal(f.getTask().dispatchFailure.count, 1);
    assert.equal(f.getTask().andon, undefined);
  };
  const reset = () => {
    assert.equal(f.getTask().dispatchFailure, undefined);
    assert.equal(f.getTask().andon, undefined);
  };
  runOnce();
  await setWorkspace({
    ledgerDir: f.ledger,
    taskId: f.id,
    workspace: { mode: "dir", path: f.root },
  });
  assert.equal(f.getTask().dispatchFailure.count, 1);
  await deactivateTask({ ledgerDir: f.ledger, taskId: f.id });
  await activateTask({ ledgerDir: f.ledger, taskId: f.id });
  assert.equal(f.getTask().dispatchFailure.count, 1);
  const { proposalId } = await f.submit("design");
  reset();
  runOnce();
  assert.equal(f.getTask().dispatchFailure.action, "review");
  await rejectStage({
    ledgerDir: f.ledger,
    actor: "arch",
    approver: "arch",
    taskId: f.id,
    stageId: "design",
    proposalId,
    reason,
  });
  reset();
  runOnce();
  assert.equal(f.getTask().dispatchFailure.action, "propose");
  assert.equal(f.errors(), "");
});

for (const source of ["andon", "dispatch-stalled"]) {
  test(`TC-6.2 preserves ${source} across workspace and lifecycle changes until Master reopen`, async (t) => {
    const f = await fixture(t, [stage("work")], "");
    const task = { ledgerDir: f.ledger, taskId: f.id };
    const prerequisite = await f.makeTask("Prerequisite", { activate: false });
    const failed = source === "dispatch-stalled";
    await transact(f.ledger, (state) => ({
      events: Array.from(
        { length: failed ? DISPATCH_FAILURE_THRESHOLD : 1 },
        (_, i) => ({
          type: failed ? "stage.dispatch.failed" : "stage.andon",
          actor: failed ? "silvermoon" : "dev",
          payload: {
            taskId: f.id,
            stageId: "work",
            action: "propose",
            role: "dev",
            dispatchEpoch: 1,
            proposalId: null,
            basisCid: stageBasis(state._raw, state.tasks.get(f.id), 0),
            dispatchId: `dispatch-${i}`,
            ...(failed
              ? { outcome: "failed", exitCode: 7, signal: null }
              : { reason, kind: "reported" }),
          },
        }),
      ),
    }));
    const stop = (task) => (failed ? task.dispatchFailure : task.andon);
    const original = stop(f.getTask());
    const expectBlocked = (...kinds) => {
      const { _raw, tasks } = loadLedgerState(f.ledger);
      const current = tasks.get(f.id);
      const result = evaluateTask(_raw, current, { adapter: "mock" });
      assert.deepEqual(stop(current), original);
      assert.equal(result.status, "active");
      assert.deepEqual(
        result.blockers.map(({ kind }) => kind).sort(),
        kinds.sort(),
      );
      assert.deepEqual(result.actions, []);
    };
    await setWorkspace({
      ...task,
      workspace: { mode: "none" },
    });
    expectBlocked(source);
    await deactivateTask(task);
    await activateTask(task);
    expectBlocked(source);

    await setTaskDeps({ ...task, add: [prerequisite.id] });
    expectBlocked("dependency", source);
    await setTaskDeps({ ...task, clear: true });
    expectBlocked(source);
    const blockedEvents = f.events();
    await assert.rejects(f.submit("work"), { code: "STAGE_BLOCKED" });
    assert.deepEqual(f.events(), blockedEvents);
    assert.deepEqual(
      stop(reduceEvents(blockedEvents).tasks.get(f.id)),
      original,
    );
    const { previousBasisCid } = await retryStage({
      ...task,
      stageId: "work",
      reason,
    });
    assert.equal(previousBasisCid, original.basisCid);
    assert.equal(f.getTask().andon, undefined);
    assert.equal(f.getTask().dispatchFailure, undefined);
    assert.equal(f.status().parallelizable[0].taskId, f.id);
    assert.ok((await f.submit("work")).proposalId);
  });
}

test("reopen rejects inactive and ineligible targets without appending and can reopen rejected work", async (t) => {
  const f = await fixture(
    t,
    [
      stage("design", "dev", ["arch"]),
      { ...stage("skipped"), skipped: true },
      stage("future"),
    ],
    "",
  );
  const backlog = await f.makeTask("Backlog", { activate: false });
  const closed = await f.makeTask("Closed");
  await closeTask({
    ledgerDir: f.ledger,
    taskId: closed.id,
    resolution: "obsolete",
    reason,
  });
  const reopen = (taskId, stageId) => [
    "retry-stage",
    "--task",
    taskId,
    "--stage",
    stageId,
    "--reason",
    f.reasonFile,
  ];
  const before = f.events();
  for (const [args, code] of [
    [reopen(backlog.id, "design"), "INVALID_STATE"],
    [reopen(closed.id, "design"), "INVALID_STATE"],
    [reopen(f.id, "design"), "INVALID_STATE"],
    [reopen(f.id, "future"), "INVALID_STATE"],
    [reopen(f.id, "skipped"), "INVALID_STATE"],
    [reopen(f.id, "missing"), "INVALID_STAGE"],
    [[...reopen(f.id, "design"), "--actor", "silvermoon"]],
  ]) {
    const result = f.raw(args);
    assert.notEqual(result.status, 0);
    const error = JSON.parse(result.stderr);
    assert.equal(error.ok, false);
    if (code) assert.equal(error.code, code);
    assert.deepEqual(f.events(), before);
  }
  const { proposalId } = await f.submit("design");
  await rejectStage({
    ledgerDir: f.ledger,
    actor: "arch",
    approver: "arch",
    taskId: f.id,
    stageId: "design",
    proposalId,
    reason,
  });
  const rejected = f.getTask();
  const result = f.cli(reopen(f.id, "design"));
  assert.notEqual(result.basisCid, result.previousBasisCid);
  assert.equal(f.getTask().dispatchEpoch, rejected.dispatchEpoch + 1);
  const design = f.getTask().tower.stages[0];
  assert.deepEqual(design.reviews, rejected.tower.stages[0].reviews);
  assert.equal(design.currentProposalId, null);
  assert.equal(design.currentConsensusId, null);
  assert.equal(f.status().parallelizable[0].action, "propose");
});

test("reopening a completed prerequisite invalidates a live dispatch without revoking passed gates", async (t) => {
  const gate = stage("gate");
  const f = await fixture(
    t,
    [stage("early"), gate, stage("late")],
    `
    assert.equal(pkt.stageId, "late");
    writeFileSync(join(pkt.ledgerDir, "ancestor-started"), "");
    for (let i = 0; i < 400 && !existsSync(join(pkt.ledgerDir, "release-ancestor")); i++) await delay(25);
    assert.ok(existsSync(join(pkt.ledgerDir, "release-ancestor")));
    failure(worker("andon", ["--reason", reasonFile]), "STALE_DISPATCH");
    failure(worker("propose-stage", ["--from", draft()]), "STALE_DISPATCH");
    writeFileSync(join(pkt.ledgerDir, "ancestor-checked"), "");
    process.exitCode = 7;
  `,
  );
  const parent = await f.makeTask("Parent", {
    towerJson: { stages: [stage("early"), gate] },
  });
  const child = await f.makeTask("Child", {
    towerJson: { stages: [stage("child")] },
  });
  f.cli([
    "set-task-deps",
    "--task",
    parent.id,
    "--at",
    "gate",
    "--add",
    child.id,
  ]);
  f.cli([
    "set-task-deps",
    "--task",
    f.id,
    "--at",
    "late",
    "--add",
    `${child.id}:child`,
  ]);
  await f.submit("early");
  await f.submit("early", parent.id);
  await f.submit("child", child.id);
  await f.submit("gate", parent.id);
  await f.submit("gate");
  const state = () => loadLedgerState(f.ledger);
  assert.equal(state().tasks.get(child.id).status, "completed");
  assert.equal(state().tasks.get(parent.id).status, "completed");
  const reopen = [
    "retry-stage",
    "--task",
    child.id,
    "--stage",
    "child",
    "--reason",
    f.reasonFile,
  ];
  const snapshot = serializeRawState(state()._raw);
  for (const id of [child.id, f.id]) {
    const unsafe = deserializeRawState(snapshot);
    unsafe.tasks.get(id).dispatchEpoch = Number.MAX_SAFE_INTEGER;
    writeSnapshot(f.ledger, unsafe);
    const before = f.events();
    const beforeRaw = serializeRawState(state()._raw);
    const invalid = f.raw(reopen);
    assert.notEqual(invalid.status, 0);
    assert.equal(JSON.parse(invalid.stderr).code, "INVALID_STATE");
    assert.deepEqual(f.events(), before);
    assert.deepEqual(serializeRawState(state()._raw), beforeRaw);
  }
  writeSnapshot(f.ledger, deserializeRawState(snapshot));
  const original = state().tasks;
  const running = f.asyncCli(["run", "--adapter", "mock", "--max-steps", "1"]);
  try {
    const registered = join(f.ledger, "tasks", f.id, ".active-dispatch.json");
    const started = join(f.ledger, "ancestor-started");
    for (let i = 0; i < 200 && !existsSync(started); i++) await delay(25);
    assert.ok(existsSync(started));
    const { preconditions } = JSON.parse(readFileSync(registered, "utf8"));
    assert.equal(preconditions.dispatchEpoch, original.get(f.id).dispatchEpoch);
    const result = f.cli(reopen);
    assert.equal(result.status, "active");
    assert.deepEqual(state().tasks.get(parent.id), original.get(parent.id));
    for (const id of [f.id, child.id]) {
      const before = original.get(id);
      const after = state().tasks.get(id);
      assert.equal(after.status, "active");
      assert.equal(after.dispatchEpoch, before.dispatchEpoch + 1);
      assert.equal(after.towerRevision, before.towerRevision);
      const index = id === child.id ? 0 : 2;
      const oldGate = before.tower.stages[index];
      const newGate = after.tower.stages[index];
      if (id === child.id) assert.ok(oldGate.currentConsensusId);
      assert.equal(newGate.currentConsensusId, null);
      assert.equal(newGate.currentProposalId, null);
      assert.deepEqual(newGate.proposals, oldGate.proposals);
      if (index > 0)
        assert.deepEqual(
          after.tower.stages.slice(0, index),
          before.tower.stages.slice(0, index),
        );
    }
    assert.deepEqual(
      f.status().parallelizable.map(({ taskId }) => taskId),
      [child.id],
    );
  } finally {
    writeFileSync(join(f.ledger, "release-ancestor"), "");
    const result = await running;
    assert.equal(result.dispatches[0].outcome, "stale");
  }
  assert.equal(readFileSync(join(f.ledger, "ancestor-checked"), "utf8"), "");
  assert.deepEqual(
    relevantEvents(f.events()).map(({ type }) => type),
    ["stage.retried"],
  );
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
  const operations = join(gitRoot, "landing-operations.jsonl");
  const f = await fixture(
    t,
    [implementation, stage("landing")],
    `
    const git = (...args) => spawnSync("git", ["-C", ${JSON.stringify(checkout)}, ...args], { encoding: "utf8", timeout: 10000 });
    const checkedGit = (...args) => {
      const result = git(...args);
      assert.ifError(result.error);
      assert.equal(result.status, 0, result.stderr);
      return result.stdout.trim();
    };
    const trace = (operation, sha) =>
      appendFileSync(${JSON.stringify(operations)}, JSON.stringify({ operation, sha }) + "\\n");
    assert.equal(pkt.stageId, "landing");
    checkedGit("fetch", "origin", "main");
    const remote = checkedGit("rev-parse", "origin/main");
    const candidate = checkedGit("rev-parse", "candidate");
    trace("fetch", remote);
    const containsCandidate = git("merge-base", "--is-ancestor", candidate, remote);
    if (containsCandidate.status === 0) {
      const tree = checkedGit("show", remote + ":tracked");
      assert.equal(tree, "resolved");
      trace("verify", remote);
      const deliverable = draft();
      writeFileSync(join(deliverable, "index.md"), JSON.stringify({ verifiedSha: remote, tree }));
      success(worker("propose-stage", ["--from", deliverable]));
    } else {
      assert.equal(containsCandidate.status, 1, containsCandidate.stderr);
      const probe = git("merge-tree", "--write-tree", remote, candidate);
      if (probe.status === 1) {
        assert.ok(probe.stdout.split("\\n").some((line) => line.endsWith(" 2\\ttracked")));
        if (!process.env.SM_FALLBACK) success(worker("andon", ["--reason", "-"], reason));
        process.exitCode = 6;
      } else {
        assert.equal(probe.status, 0, probe.stderr);
        checkedGit("merge", "--ff-only", candidate);
        trace("merge", candidate);
        checkedGit("push", "origin", "main");
        trace("push", candidate);
        process.exitCode = 7; // Interrupted after the push but before verification.
      }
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
  assert.equal(f.errors(), "");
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
    "retry-stage",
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
  assert.equal(block.matchedEvent.type, "stage.andon");
  assert.equal(
    assertSameGate(f.status(), f.wait(), "andon").stageId,
    "landing",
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
  const trace = () =>
    readFileSync(operations, "utf8").trim().split("\n").map(JSON.parse);
  const traceBefore = trace().length;
  const commitCount = Number(git("rev-list", "--count", landed));
  assert.equal(f.run("--max-steps", "1").dispatches[0].outcome, "failed");
  assert.equal(f.getTask().tower.stages[1].proposals.length, 0);
  assert.equal(f.getTask().status, "active");
  assert.equal(
    git("ls-remote", "origin", "refs/heads/main").split("\t")[0],
    landed,
  );
  assert.deepEqual(trace().slice(traceBefore), [
    { operation: "fetch", sha: baseline },
    { operation: "merge", sha: landed },
    { operation: "push", sha: landed },
  ]);
  assert.equal(f.run().dispatches[0].outcome, "completed");
  assert.deepEqual(trace().slice(traceBefore + 3), [
    { operation: "fetch", sha: landed },
    { operation: "verify", sha: landed },
  ]);
  assert.equal(git("rev-parse", "origin/main"), landed);
  assert.equal(Number(git("rev-list", "--count", "origin/main")), commitCount);
  const proposals = f.getTask().tower.stages[1].proposals;
  assert.equal(proposals.length, 1);
  const artifactDir = await resolveObject(f.ledger, proposals[0].artifactCid);
  assert.deepEqual(
    JSON.parse(readFileSync(join(artifactDir, "index.md"), "utf8")),
    { verifiedSha: landed, tree: "resolved" },
  );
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
