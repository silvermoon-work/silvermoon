import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  approveStage,
  closeTask,
  computeNextAction,
  configureTower,
  createTask,
  defineRole,
  evaluateTask,
  getCurrentSegmentPath,
  initProject,
  loadLedgerState,
  migrateDependencies,
  proposeStage,
  readEvents,
  reduceEvents,
  retryStage,
  serializeRawState,
  setStageApprovers,
  setTaskDeps,
} from "../lib/core.mjs";
import { withRegisteredDispatch } from "./fixtures/registered-dispatch.mjs";

function temporary(t) {
  const root = mkdtempSync(join(tmpdir(), "silvermoon-waits-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test("stage prerequisites separate release from acceptance and invalidate only in-flight work", async (t) => {
  const root = temporary(t);
  const ledgerDir = join(root, "project");
  await initProject({
    ledgerDir,
    slug: "project",
    goal: "Release then integrate",
  });
  await defineRole({ ledgerDir, id: "dev", fromDir: makeRole(root) });
  const stage = (id, approvers = []) => ({ id, proposer: "dev", approvers });
  const add = async (title, stages) =>
    (
      await createTask({
        ledgerDir,
        title,
        towerJson: { stages },
        activate: true,
      })
    ).id;
  const release = await add("Release", [
    stage("deploy"),
    stage("accept", ["user"]),
  ]);
  const first = await add("Consumer", [stage("work")]);
  const second = await add("Another consumer", [stage("work")]);
  const edit = (taskId, options) =>
    setTaskDeps({ ledgerDir, taskId, ...options });
  const state = () => loadLedgerState(ledgerDir);
  const projected = (id) => {
    const current = state();
    return evaluateTask(current._raw, current.tasks.get(id));
  };
  const submit = (taskId, stageId, packet) => {
    const propose = (dispatchPreconditions) =>
      proposeStage({
        ledgerDir,
        taskId,
        stageId,
        role: "dev",
        fromDir: join(root, "evidence"),
        dispatchPreconditions,
      });
    return packet
      ? withRegisteredDispatch(ledgerDir, packet, propose)
      : propose(null);
  };
  const next = () => computeNextAction(state(), { ledgerDir });
  const dispatch = async (taskId) =>
    (await next()).parallelizable.find((pkt) => pkt.taskId === taskId);
  const releaseDispatch = await dispatch(release);
  await edit(release, { at: "accept", add: [first, second] });
  assert.equal(
    state().tasks.get(release).dispatchEpoch,
    releaseDispatch.dispatchEpoch,
  );
  const old = await dispatch(first);
  for (const taskId of [first, second]) {
    await edit(taskId, { at: "work", add: [`${release}:deploy`] });
    assert.equal(projected(taskId).blocked, true);
    assert.ok(!(await dispatch(taskId)));
  }
  const seq = state().latestSeq;
  await assert.rejects(
    edit(release, { at: "accept", add: [`${release}:deploy`] }),
    (error) => error.code === "INVALID_DEPENDENCY" && !error.details.cycle,
  );
  await assert.rejects(
    edit(release, { at: "deploy", add: [`${release}:deploy`] }),
    (error) => {
      assert.equal(error.code, "DEPENDENCY_CYCLE");
      assert.deepEqual(error.details.cycle, [
        `${release}:deploy`,
        `${release}:deploy`,
      ]);
      return true;
    },
  );
  await assert.rejects(
    edit(first, { add: [release] }),
    (error) =>
      error.code === "DEPENDENCY_CYCLE" &&
      error.details.cycle.includes(`${release}:accept`),
  );
  await assert.rejects(
    configureTower({ ledgerDir, taskId: release, skip: ["deploy"] }),
    { code: "INVALID_DEPENDENCY" },
  );
  await assert.rejects(submit(first, "work", old), { code: "STALE_DISPATCH" });
  assert.equal(state().latestSeq, seq);
  await submit(release, "deploy", releaseDispatch);
  assert.equal(projected(first).blocked, false);
  assert.equal(projected(release).blockers.length, 2);
  await assert.rejects(submit(release, "accept"), {
    code: "DEPENDENCY_UNSATISFIED",
  });
  await assert.rejects(submit(first, "work", old), { code: "STALE_DISPATCH" });
  await submit(first, "work", await dispatch(first));
  const previous = await dispatch(second);
  await retryStage({
    ledgerDir,
    taskId: release,
    stageId: "deploy",
    reason: "Renew release evidence",
  });
  assert.equal(projected(second).blocked, true);
  assert.equal(state().tasks.get(first).status, "completed");
  await submit(release, "deploy");
  await assert.rejects(submit(second, "work", previous), {
    code: "STALE_DISPATCH",
  });
  assert.equal(projected(release).blockers.length, 1);
  await closeTask({
    ledgerDir,
    taskId: second,
    resolution: "obsolete",
    reason: "No delivery needed",
  });
  const accepted = await submit(release, "accept");
  assert.equal(projected(release).status, "active");
  assert.equal(projected(release).blockers[0].kind, "user-approval");
  await approveStage({
    ledgerDir,
    taskId: release,
    stageId: "accept",
    proposalId: accepted.proposalId,
    approver: "user",
    actor: "silvermoon",
    confirmation: "Confirmed",
  });
  assert.equal(projected(release).status, "completed");
  await assert.rejects(
    setStageApprovers({
      ledgerDir,
      taskId: second,
      stageId: "work",
      approvers: [],
    }),
    { code: "INVALID_STATE" },
  );
});

function makeRole(root) {
  const dir = join(root, "role");
  const evidence = join(root, "evidence");
  mkdirSync(dir);
  mkdirSync(evidence);
  writeFileSync(join(dir, "index.md"), "# Developer\n");
  writeFileSync(join(evidence, "index.md"), "# Evidence\n");
  return dir;
}

test("whole-task waits release completed-stage consumers transitively without dispatch", async (t) => {
  const root = temporary(t);
  const ledgerDir = join(root, "project");
  await initProject({
    ledgerDir,
    slug: "project",
    goal: "Release the whole chain",
  });
  await defineRole({ ledgerDir, id: "dev", fromDir: makeRole(root) });
  const producer = await createTask({ ledgerDir, title: "Producer" });
  const add = async (target) => {
    const { id } = await createTask({
      ledgerDir,
      title: `Wait for ${target}`,
      towerJson: {
        stages: ["work", "optional"].map((id) => ({ id, proposer: "dev" })),
      },
      activate: true,
    });
    await proposeStage({
      ledgerDir,
      taskId: id,
      stageId: "work",
      role: "dev",
      fromDir: join(root, "evidence"),
    });
    await setTaskDeps({ ledgerDir, taskId: id, add: [target] });
    await configureTower({ ledgerDir, taskId: id, skip: ["optional"] });
    return id;
  };
  const first = await add(producer.id);
  const second = await add(first);
  const before = loadLedgerState(ledgerDir);
  for (const id of [first, second]) {
    const task = before.tasks.get(id);
    assert.equal(task.status, "active");
    assert.equal(evaluateTask(before._raw, task).blocked, true);
  }
  await closeTask({
    ledgerDir,
    taskId: producer.id,
    resolution: "obsolete",
    reason: "No delivery needed",
  });
  const after = loadLedgerState(ledgerDir);
  assert.equal(after.latestSeq, before.latestSeq + 1);
  for (const id of [first, second]) {
    assert.equal(after.tasks.get(id).status, "completed");
    assert.equal(
      after.tasks.get(id).dispatchEpoch,
      before.tasks.get(id).dispatchEpoch,
    );
  }
});

test("legacy waits replay and migrate at a single cutover without touching the prefix", async (t) => {
  const root = temporary(t);
  const ledgerDir = join(root, "project");
  await initProject({
    ledgerDir,
    slug: "project",
    goal: "Synthetic legacy prefix",
  });
  const file = getCurrentSegmentPath(ledgerDir);
  const events = readEvents(ledgerDir);
  delete events[0].payload.waitModel;
  const event = (type, payload, actor = "silvermoon") =>
    events.push({
      eventSchemaVersion: 2,
      seq: events.length + 1,
      ts: events[0].ts,
      type,
      actor,
      payload,
    });
  const stages = (id, legacy = {}) => ({
    stages: [{ id, deliverable: id, proposer: "dev", ...legacy }],
  });
  event("task.created", {
    id: "1",
    title: "Explicit",
    status: "active",
    towerSpec: stages("accept", { waitForChildren: true }),
  });
  event("task.created", { id: "2", title: "Inherited waiting", parentId: "1" });
  event("task.created", {
    id: "3",
    title: "Display only",
    parentId: "1",
    blocksParent: false,
  });
  event("task.created", {
    id: "4",
    title: "Default last gate",
    status: "active",
    towerSpec: stages("finish"),
    dependsOn: ["3", "3"],
  });
  event("task.created", { id: "5", title: "Legacy wait", parentId: "4" });
  const prefix = events.map((item) => `${JSON.stringify(item)}\n`).join("");
  writeFileSync(file, prefix);
  const before = loadLedgerState(ledgerDir);
  assert.equal(before.waitModel, 1);
  await assert.rejects(createTask({ ledgerDir, title: "Not allowed yet" }), {
    code: "WAIT_MIGRATION_REQUIRED",
  });
  const dry = await migrateDependencies({ ledgerDir, dryRun: true });
  assert.equal(dry.ok, true);
  assert.equal(readFileSync(file, "utf8"), prefix);
  await assert.rejects(
    migrateDependencies({ ledgerDir, expectedSeq: dry.latestSeq - 1 }),
    { code: "WAIT_MIGRATION_CONFLICT" },
  );
  const result = await migrateDependencies({
    ledgerDir,
    expectedSeq: dry.latestSeq,
  });
  assert.equal(result.latestSeq, dry.latestSeq + 1);
  assert.ok(readFileSync(file, "utf8").startsWith(prefix));
  const after = loadLedgerState(ledgerDir);
  assert.deepEqual(after.tasks.get("1").dependencies, [
    { at: "accept", taskId: "2", stageId: null },
  ]);
  assert.deepEqual(after.tasks.get("4").dependencies, [
    { at: null, taskId: "3", stageId: null },
    { at: "finish", taskId: "5", stageId: null },
  ]);
  assert.equal(
    after.tasks.get("1").dispatchEpoch,
    before.tasks.get("1").dispatchEpoch + 1,
  );
  assert.equal(
    (await migrateDependencies({ ledgerDir, expectedSeq: dry.latestSeq }))
      .alreadyMigrated,
    true,
  );
  const head = readEvents(ledgerDir);
  assert.deepEqual(
    reduceEvents(head.slice(before.latestSeq), serializeRawState(before._raw)),
    reduceEvents(head),
  );
});

test("offline cutover refuses a live legacy wait with no gate and leaves history intact", async (t) => {
  const ledgerDir = join(temporary(t), "project");
  await initProject({
    ledgerDir,
    slug: "project",
    goal: "Reject a lossy cutover",
  });
  const segment = getCurrentSegmentPath(ledgerDir);
  const events = readEvents(ledgerDir);
  delete events[0].payload.waitModel;
  for (const payload of [
    { id: "1", title: "No tower" },
    { id: "2", title: "Blocking", parentId: "1" },
  ])
    events.push({
      seq: events.length + 1,
      ts: events[0].ts,
      type: "task.created",
      actor: "silvermoon",
      eventSchemaVersion: events[0].eventSchemaVersion,
      payload,
    });
  const prefix = events.map((event) => `${JSON.stringify(event)}\n`).join("");
  writeFileSync(segment, prefix);
  const dry = await migrateDependencies({ ledgerDir, dryRun: true });
  assert.equal(dry.ok, false);
  assert.deepEqual(
    dry.diagnostics.map(({ taskId, code }) => ({ taskId, code })),
    [{ taskId: "1", code: "missing-gate" }],
  );
  await assert.rejects(
    migrateDependencies({ ledgerDir, expectedSeq: dry.latestSeq }),
    { code: "WAIT_MIGRATION_CONFLICT" },
  );
  assert.equal(readFileSync(segment, "utf8"), prefix);
  assert.equal(loadLedgerState(ledgerDir).waitModel, 1);
});
