import assert from "node:assert/strict";
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  addDirective,
  approveStage,
  applyEventToRawState,
  closeTask,
  computeNextAction,
  configureTower,
  countTaskTags,
  createTask,
  deactivateTask,
  deserializeRawState,
  defineRole,
  defineTemplate,
  importPreset,
  initProject,
  insertStage,
  loadLedgerState,
  listSnapshots,
  matchesTaskFocus,
  normalizeTowerSpec,
  pauseRunner,
  proposeStage,
  readEvents,
  reduceEvents,
  rejectStage,
  resolveObject,
  resumeRunner,
  retireRole,
  serializeRawState,
  setRoleModel,
  setRunnerConcurrency,
  setStageApprovers,
  setTaskDeps,
  setTaskPriority,
  tagTask,
  transact,
  updateStage,
  validateRoleId,
  validateTowerSpec,
} from "../lib/core.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const skillRoot = resolve(__dirname, "..");
const tmpRoot = join(skillRoot, ".test-tmp", `es-${process.pid}-${Date.now()}`);
mkdirSync(tmpRoot, { recursive: true });

after(() => {
  rmSync(tmpRoot, { recursive: true, force: true });
});

function makeDraft(dir, text) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.md"), `# Deliverable\n\n${text}\n`, "utf8");
  return dir;
}

it("replays project concurrency across old snapshots, settings and pause transitions", async () => {
  const ledgerDir = join(tmpRoot, "runner-settings");
  await initProject({
    ledgerDir,
    slug: "runner-settings",
    goal: "Replay settings",
  });
  await createTask({ ledgerDir, title: "Historical task" });
  const historical = loadLedgerState(ledgerDir);
  const oldSnapshot = serializeRawState(historical._raw);
  delete oldSnapshot.runner.concurrencySetting;
  assert.deepEqual(reduceEvents([], oldSnapshot), historical);
  assert.equal(historical.runner.concurrencySetting, null);
  await setRunnerConcurrency({ ledgerDir, concurrency: 4 });
  await pauseRunner({ ledgerDir, reason: "maintenance" });
  const paused = loadLedgerState(ledgerDir);
  const first = await setRunnerConcurrency({ ledgerDir, concurrency: 2 });
  const second = await setRunnerConcurrency({ ledgerDir, concurrency: 2 });
  const current = loadLedgerState(ledgerDir);
  assert.equal(second.seq, first.seq + 1);
  assert.deepEqual(current.runner, {
    ...paused.runner,
    concurrencySetting: { value: 2, seq: second.seq },
  });
  for (const key of ["tasks", "directives", "directiveWatermarks"]) {
    assert.deepEqual(current[key], historical[key]);
  }
  await resumeRunner({ ledgerDir });
  const events = readEvents(ledgerDir);
  const full = reduceEvents(events);
  assert.equal(full.runner.paused, false);
  assert.deepEqual(
    full.runner.concurrencySetting,
    current.runner.concurrencySetting,
  );
  for (let i = 0; i <= events.length; i++) {
    const snapshot = serializeRawState(reduceEvents(events.slice(0, i))._raw);
    assert.deepEqual(reduceEvents(events.slice(i), snapshot), full);
  }
  assert.deepEqual(
    reduceEvents(events.slice(oldSnapshot.seq), oldSnapshot),
    full,
  );
  const example = events.find((event) => event.seq === first.seq);
  assert.throws(
    () => reduceEvents([{ ...example, actor: "dev" }]),
    /Invalid runner.concurrency.set/,
  );
  for (const concurrency of [null, "2", 0, -1, 2.5, 2 ** 53]) {
    assert.throws(
      () => reduceEvents([{ ...example, payload: { concurrency } }]),
      /Invalid runner.concurrency.set/,
    );
    await assert.rejects(setRunnerConcurrency({ ledgerDir, concurrency }), {
      code: "INVALID_ARGUMENT",
    });
  }
  const badSnapshot = serializeRawState(full._raw);
  badSnapshot.runner.concurrencySetting.seq = badSnapshot.seq + 1;
  assert.throws(
    () => deserializeRawState(badSnapshot),
    /Invalid runner concurrency setting in snapshot/,
  );
  assert.deepEqual(readEvents(ledgerDir), events);
});

describe("Task priority event sourcing and planning", () => {
  const tower = (approvers = [], extras = []) => ({
    stages: [
      { id: "work", deliverable: "work", proposer: "pm", approvers },
      ...extras,
    ],
  });

  async function setup(name) {
    const ledgerDir = join(tmpRoot, name);
    await initProject({ ledgerDir, slug: name, goal: "Priority tests" });
    return {
      ledgerDir,
      add: (title, options) => createTask({ ledgerDir, title, ...options }),
      change: (taskId, priority, options) =>
        setTaskPriority({ ledgerDir, taskId, priority, ...options }),
      state: () => loadLedgerState(ledgerDir),
      events: () => readEvents(ledgerDir),
    };
  }

  it("TP-A01–A04, A06–A07: validates writes and replays history and old snapshots", async () => {
    const f = await setup("priority-replay");
    const levels = ["urgent", "high", "normal", "low", undefined];
    const [urgent, , normal, , old] = await Promise.all(
      levels.map((priority) => f.add(`Task ${priority}`, { priority })),
    );
    for (const [index, priority] of levels.entries()) {
      const event = f
        .events()
        .find((ev) => ev.payload.title === `Task ${priority}`);
      assert.equal(
        Object.hasOwn(event.payload, "priority"),
        priority !== undefined,
      );
      assert.equal(event.payload.priority, priority);
      assert.equal(
        f.state().tasks.get(event.payload.id).priority,
        priority ?? "normal",
        String(index),
      );
    }
    const before = f.state();
    const oldSnapshot = serializeRawState(before._raw);
    const oldEntry = oldSnapshot.tasks.find(([id]) => id === old.id)[1];
    delete oldEntry.priority;
    assert.equal(
      deserializeRawState(oldSnapshot).tasks.get(old.id).priority,
      "normal",
    );
    assert.equal(
      before.tasks.get(normal.id).priority,
      before.tasks.get(old.id).priority,
    );
    const originalEvents = f.events();
    const taskDir = join(f.ledgerDir, "tasks");
    const originalTaskDirs = readdirSync(taskDir).sort();
    assert.equal(
      originalEvents.filter((ev) => ev.type === "task.priority.set").length,
      0,
    );
    for (const priority of ["HIGH", " high ", "", 1, "p0", "medium", null]) {
      const error = {
        code: "INVALID_ARGUMENT",
        message: /urgent, high, normal, low/,
      };
      await assert.rejects(f.add("Invalid", { priority }), error);
      await assert.rejects(f.change(old.id, priority), error);
    }
    for (const options of [{ isWorker: true }, { actor: "dev" }]) {
      await assert.rejects(
        f.add("Forbidden", { priority: "high", ...options }),
        { code: "FORBIDDEN" },
      );
      await assert.rejects(f.change(old.id, "high", options), {
        code: "FORBIDDEN",
      });
    }
    await assert.rejects(f.change("999", "high"), { code: "TASK_NOT_FOUND" });
    assert.equal(f.state().latestSeq, before.latestSeq);
    assert.equal(f.state().nextTaskSeq, before.nextTaskSeq);
    assert.deepEqual(readdirSync(taskDir).sort(), originalTaskDirs);
    for (const priority of ["urgent", "low", "high"]) {
      const next = await f.change(old.id, priority);
      const event = f.events().at(-1);
      assert.deepEqual(next, {
        ok: true,
        taskId: old.id,
        priority,
        changed: true,
        seq: event.seq,
      });
      assert.equal(event.type, "task.priority.set");
      assert.equal(event.actor, "silvermoon");
      assert.deepEqual(event.payload, { taskId: old.id, priority });
      assert.equal(f.state().tasks.get(old.id).updatedAt, event.ts);
    }
    const changed = f.state();
    assert.deepEqual(await f.change(old.id, "high"), {
      ok: true,
      taskId: old.id,
      priority: "high",
      changed: false,
      seq: null,
    });
    assert.deepEqual(f.state().tasks.get(old.id), changed.tasks.get(old.id));
    assert.equal(f.state().latestSeq, changed.latestSeq);
    const events = f.events();
    assert.deepEqual(events.slice(0, originalEvents.length), originalEvents);
    const full = reduceEvents(events);
    assert.equal(full.tasks.get(old.id).priority, "high");
    assert.deepEqual(
      reduceEvents(events.slice(before.latestSeq), oldSnapshot),
      full,
    );
    assert.deepEqual(reduceEvents([], serializeRawState(full._raw)), full);

    const createEvent = originalEvents.find((ev) => ev.type === "task.created");
    const changeEvent = events.at(-1);
    for (const priority of [null, "", "critical"]) {
      assert.throws(
        () =>
          reduceEvents([
            { ...createEvent, payload: { ...createEvent.payload, priority } },
          ]),
        { code: "INVALID_ARGUMENT" },
      );
      assert.throws(
        () =>
          applyEventToRawState(deserializeRawState(oldSnapshot), {
            ...changeEvent,
            payload: { taskId: old.id, priority },
          }),
        { code: "INVALID_ARGUMENT" },
      );
      const invalidSnapshot = structuredClone(oldSnapshot);
      invalidSnapshot.tasks.find(([id]) => id === old.id)[1].priority =
        priority;
      assert.throws(() => deserializeRawState(invalidSnapshot), {
        code: "INVALID_ARGUMENT",
      });
    }
    assert.throws(
      () =>
        reduceEvents([
          {
            ...createEvent,
            actor: "dev",
            payload: { ...createEvent.payload, priority: "high" },
          },
        ]),
      { code: "FORBIDDEN" },
    );
    assert.throws(
      () =>
        applyEventToRawState(deserializeRawState(oldSnapshot), {
          ...changeEvent,
          actor: "dev",
        }),
      { code: "FORBIDDEN" },
    );
    assert.throws(
      () =>
        applyEventToRawState(deserializeRawState(oldSnapshot), {
          ...changeEvent,
          payload: { taskId: old.id },
        }),
      { code: "INVALID_ARGUMENT" },
    );
    await closeTask({
      ledgerDir: f.ledgerDir,
      taskId: urgent.id,
      resolution: "obsolete",
      reason: "Not needed",
    });
    const closedSeq = f.state().latestSeq;
    await assert.rejects(f.change(urgent.id, "urgent"), {
      code: "INVALID_STATE",
      message: /closed/,
    });
    assert.equal(f.state().latestSeq, closedSeq);
  });

  it("TP-A03–A05, C01–C03: ranks only eligible work without changing tower or gate state", async () => {
    const f = await setup("priority-plan");
    const { ledgerDir } = f;
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
    for (const role of ["pm", "arch", "qa"])
      await setRoleModel({
        ledgerDir,
        harness: "copilot",
        role,
        model: "test",
      });
    const add = (title, priority, options) =>
      f.add(title, {
        priority,
        activate: true,
        towerJson: tower(),
        ...options,
      });
    const later = {
      id: "later",
      deliverable: "later",
      proposer: "pm",
      approvers: ["qa", "arch"],
    };
    const earlier = await add("Normal");
    const two = await add("High two", "high");
    const low = await add("Low", "low");
    const parent = await add("Urgent parent", "urgent", {
      towerJson: tower([], [later]),
    });
    const child = await f.add("Acceptance prerequisite");
    await setTaskDeps({
      ledgerDir,
      taskId: parent.id,
      at: "later",
      add: [child.id],
    });
    const gate = await add("Urgent human gate", "urgent", {
      towerJson: tower(["user"]),
    });
    const missing = await add("Urgent missing model", "urgent", {
      towerJson: {
        stages: [
          { id: "work", deliverable: "work", proposer: "dev", approvers: [] },
        ],
      },
    });
    const done = await add("Will finish");
    const rejected = await add("Urgent rejection limit", "urgent", {
      towerJson: tower(["arch"]),
    });
    const ten = await add("High ten", "high");
    assert.deepEqual([two.id, ten.id], ["2", "10"]);
    const fromDir = makeDraft(
      join(tmpRoot, "priority-plan-draft"),
      "Priority planning",
    );
    const submit = (taskId, stageId = "work") =>
      proposeStage({ ledgerDir, taskId, role: "pm", stageId, fromDir });
    await submit(gate.id);
    await submit(done.id);
    const rejectedProposal = await submit(rejected.id);
    await rejectStage({
      ledgerDir,
      taskId: rejected.id,
      stageId: "work",
      actor: "arch",
      approver: "arch",
      proposalId: rejectedProposal.proposalId,
      reason: "Keep the review gate",
    });
    await assert.rejects(f.change(done.id, "normal"), {
      code: "INVALID_STATE",
      message: /completed/,
    });
    const plan = (state = f.state()) =>
      computeNextAction(state, {
        ledgerDir,
        skillRoot,
        adapter: "copilot",
        maxRejections: 1,
      });
    const packages = (next) =>
      next.parallelizable.map(({ taskId, stageId, action, role }) => [
        taskId,
        stageId,
        action,
        role,
      ]);
    const before = await plan();
    assert.deepEqual(
      packages(before).map(([id]) => id),
      [parent.id, two.id, ten.id, earlier.id, low.id],
    );
    assert.ok(
      before.needUserItems.some(
        (item) => item.taskId === gate.id && item.reason === "user-approval",
      ),
    );
    assert.ok(
      before.needUserItems.some(
        (item) =>
          item.taskId === missing.id && item.reason === "missing-role-model",
      ),
    );
    assert.ok(
      before.needUserItems.some(
        (item) =>
          item.taskId === rejected.id && item.reason === "max-rejections",
      ),
    );
    const reordered = f.state();
    reordered.tasks = new Map([...reordered.tasks].reverse());
    assert.deepEqual(packages(await plan(reordered)), packages(before));

    await submit(parent.id);
    assert.deepEqual(
      packages(await plan()).map(([id]) => id),
      [two.id, ten.id, earlier.id, low.id],
    );
    await closeTask({
      ledgerDir,
      taskId: child.id,
      resolution: "obsolete",
      reason: "Unblock parent",
    });
    assert.equal((await plan()).parallelizable[0].taskId, parent.id);
    await addDirective({
      ledgerDir,
      scope: "task",
      taskId: parent.id,
      text: "Keep stage state",
    });
    const proposal = await submit(parent.id, "later");
    const beforeChange = f.state();
    for (const priority of ["low", "high", "urgent"]) {
      const result = await f.change(parent.id, priority);
      assert.equal(result.changed, true);
      assert.equal(
        f.state().tasks.get(parent.id).updatedAt,
        f.events().at(-1).ts,
      );
    }
    const afterChange = f.state();
    assert.deepEqual(afterChange.tasks.get(parent.id), {
      ...beforeChange.tasks.get(parent.id),
      updatedAt: afterChange.tasks.get(parent.id).updatedAt,
    });
    assert.deepEqual(afterChange.directives, beforeChange.directives);
    assert.deepEqual(
      afterChange.directiveWatermarks,
      beforeChange.directiveWatermarks,
    );
    assert.deepEqual(
      afterChange.tasks.get(child.id),
      beforeChange.tasks.get(child.id),
    );
    assert.deepEqual(packages(await plan()).slice(0, 2), [
      [parent.id, "later", "review", "qa"],
      [parent.id, "later", "review", "arch"],
    ]);
    await approveStage({
      ledgerDir,
      taskId: parent.id,
      stageId: "later",
      actor: "qa",
      approver: "qa",
      proposalId: proposal.proposalId,
    });
  });
});

describe("task.waits.updated persistence and replay", () => {
  it("appends only changed after-images and preserves snapshot equivalence", async () => {
    const ledgerDir = join(tmpRoot, "dependency-replay");
    await initProject({ ledgerDir, slug: "dependency-replay", goal: "test" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
    const create = (title, options) =>
      createTask({ ledgerDir, title, ...options });
    const old = await create("Historical dependency");
    const added = await create("New dependency");
    const task = await create("Scheduled task", {
      dependsOn: [old.id, old.id],
      activate: true,
      towerJson: {
        stages: [
          { id: "work", deliverable: "work", proposer: "pm", approvers: [] },
        ],
      },
    });
    const prefix = readEvents(ledgerDir);
    const initial = reduceEvents(prefix);
    const edges = (...ids) =>
      ids.map((taskId) => ({ at: null, taskId, stageId: null }));
    assert.deepEqual(initial.tasks.get(task.id).dependsOn, [old.id]);
    const edit = (options) =>
      setTaskDeps({ ledgerDir, taskId: task.id, ...options });
    assert.deepEqual(await edit({ add: [old.id] }), {
      ok: true,
      taskId: task.id,
      dependsOn: [old.id],
      dependencies: edges(old.id),
      dispatchEpoch: initial.tasks.get(task.id).dispatchEpoch,
      changed: false,
      seq: null,
    });
    assert.deepEqual(
      loadLedgerState(ledgerDir).tasks.get(task.id),
      initial.tasks.get(task.id),
    );
    assert.deepEqual(readEvents(ledgerDir), prefix);
    const change = await edit({ add: [added.id] });
    const clear = await edit({ clear: true });
    const events = readEvents(ledgerDir);
    assert.deepEqual(events.slice(0, prefix.length), prefix);
    assert.deepEqual(
      events
        .slice(prefix.length)
        .map(({ type, actor, payload, seq }) => [type, actor, payload, seq]),
      [
        [
          "task.waits.updated",
          "silvermoon",
          { taskId: task.id, dependencies: edges(old.id, added.id) },
          change.seq,
        ],
        [
          "task.waits.updated",
          "silvermoon",
          { taskId: task.id, dependencies: [] },
          clear.seq,
        ],
      ],
    );
    const full = reduceEvents(events);
    assert.deepEqual(full.tasks.get(task.id), {
      ...initial.tasks.get(task.id),
      dependsOn: [],
      dependencies: [],
      dispatchEpoch: initial.tasks.get(task.id).dispatchEpoch + 1,
      updatedAt: events.at(-1).ts,
    });
    const plan = (state) => computeNextAction(state, { ledgerDir });
    assert.deepEqual((await plan(initial)).parallelizable, []);
    assert.deepEqual(
      (await plan(reduceEvents(events.slice(0, -1)))).dependencyBlocks.map(
        ({ taskId, incompleteDeps }) => ({ taskId, incompleteDeps }),
      ),
      [{ taskId: task.id, incompleteDeps: [old.id, added.id] }],
    );
    assert.deepEqual(
      (await plan(full)).parallelizable.map((p) => p.taskId),
      [task.id],
    );
    for (let n = 0; n <= events.length; ++n) {
      const snapshot = serializeRawState(reduceEvents(events.slice(0, n))._raw);
      const tail = reduceEvents(events.slice(n), snapshot);
      assert.deepEqual(
        serializeRawState(tail._raw),
        serializeRawState(full._raw),
      );
      assert.deepEqual(
        (await plan(tail)).parallelizable.map((p) => p.taskId),
        [task.id],
      );
    }
  });

  it("rejects malformed or cyclic dependency events both before append and on replay", async () => {
    const ledgerDir = join(tmpRoot, "dependency-invalid-event");
    await initProject({
      ledgerDir,
      slug: "dependency-invalid-event",
      goal: "test",
    });
    const create = (title, options) =>
      createTask({ ledgerDir, title, ...options });
    const a = await create("Open task");
    const b = await create("Waiting on open task", { dependsOn: [a.id] });
    const closed = await create("Closed");
    await closeTask({
      ledgerDir,
      taskId: closed.id,
      resolution: "obsolete",
      reason: "Test",
    });
    const events = readEvents(ledgerDir);
    for (const [actor, taskId, dependsOn, error] of [
      ["dev", a.id, [], { code: "FORBIDDEN" }],
      ["silvermoon", 1, [], /positive decimal/],
      ["silvermoon", "999", [], /Unknown task/],
      ["silvermoon", closed.id, [], { code: "INVALID_STATE" }],
      ["silvermoon", a.id, null, { code: "INVALID_DEPENDENCY" }],
      ["silvermoon", a.id, [b.id, b.id], { code: "INVALID_DEPENDENCY" }],
      ["silvermoon", a.id, [1], { code: "INVALID_DEPENDENCY" }],
      ["silvermoon", a.id, ["01"], { code: "INVALID_DEPENDENCY" }],
      ["silvermoon", a.id, ["999"], { code: "INVALID_DEPENDENCY" }],
      ["silvermoon", a.id, [a.id], { code: "DEPENDENCY_CYCLE" }],
      ["silvermoon", a.id, [b.id], { code: "DEPENDENCY_CYCLE" }],
    ]) {
      const update = {
        type: "task.waits.updated",
        actor,
        eventSchemaVersion: events[0].eventSchemaVersion,
        payload: {
          taskId,
          dependencies:
            dependsOn?.map((id) => ({ at: null, taskId: id, stageId: null })) ??
            null,
        },
      };
      await assert.rejects(
        transact(ledgerDir, () => ({ events: [update] })),
        error,
      );
      assert.throws(
        () => reduceEvents([...events, { ...update, seq: events.length + 1 }]),
        error,
      );
      assert.deepEqual(readEvents(ledgerDir), events);
    }
  });
});

describe("task.closed persistence and replay", () => {
  it("TC-B1–B5: appends single audited events, preserves history, and replays snapshots across closure", async () => {
    const ledgerDir = join(tmpRoot, "ledger-closed");
    await initProject({ ledgerDir, slug: "closure-replay", goal: "test" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
    await setRoleModel({
      ledgerDir,
      harness: "copilot",
      role: "pm",
      model: "test",
    });
    await setRoleModel({
      ledgerDir,
      harness: "copilot",
      role: "arch",
      model: "test",
    });
    const towerJson = (approvers) => ({
      stages: [{ id: "work", deliverable: "work", proposer: "pm", approvers }],
    });
    const create = (title, options) =>
      createTask({ ledgerDir, title, ...options });
    const master = await create("Open duplicate target");
    const delivered = await create("Delivered fix", {
      towerJson: towerJson([]),
      activate: true,
    });
    const active = await create("Unfinished proposal", {
      towerJson: towerJson(["arch"]),
      activate: true,
    });
    const inactive = await create("Previously active", {
      towerJson: towerJson([]),
      activate: true,
    });
    await deactivateTask({ ledgerDir, taskId: inactive.id });
    const backlog = await create("No tower");
    const parent = await create("Parent gate", {
      towerJson: towerJson(["arch"]),
      activate: true,
      dependsOn: [active.id],
    });
    const child = await create("Stage prerequisite");
    await setTaskDeps({
      ledgerDir,
      taskId: parent.id,
      at: "work",
      add: [child.id],
    });
    const fromDir = makeDraft(
      join(tmpRoot, "close-replay-draft"),
      "Keep this proposal",
    );
    for (const { id } of [delivered, active]) {
      await proposeStage({
        ledgerDir,
        taskId: id,
        role: "pm",
        stageId: "work",
        fromDir,
      });
    }

    const before = loadLedgerState(ledgerDir);
    const snapshot = serializeRawState(before._raw);
    const reason = "  核销说明\nWith history.\n";
    const expected = [
      [active, "resolved-in", delivered.id],
      [backlog, "duplicate-to", master.id],
      [inactive, "wont-fix", null],
      [child, "obsolete", null],
    ];
    const closures = new Map();
    for (const [{ id }, resolution, targetTaskId] of expected) {
      const prev = loadLedgerState(ledgerDir);
      const result = await closeTask({
        ledgerDir,
        taskId: id,
        resolution: targetTaskId ? `${resolution}:${targetTaskId}` : resolution,
        reason,
      });
      const tail = readEvents(ledgerDir).slice(prev.latestSeq);
      assert.equal(tail.length, 1);
      const [ev] = tail;
      assert.equal(ev.type, "task.closed");
      assert.equal(ev.actor, "silvermoon");
      assert.equal(ev.seq, prev.latestSeq + 1);
      assert.ok(Number.isFinite(Date.parse(ev.ts)));
      assert.deepEqual(ev.payload, {
        taskId: id,
        resolution,
        targetTaskId,
        reason,
      });
      const closure = {
        resolution,
        targetTaskId,
        reason,
        actor: ev.actor,
        seq: ev.seq,
        closedAt: ev.ts,
      };
      closures.set(id, closure);
      const priorTask = prev.tasks.get(id);
      const dispatchEpoch =
        priorTask.dispatchEpoch + Number(priorTask.status === "active");
      assert.deepEqual(result, {
        taskId: id,
        status: "closed",
        dispatchEpoch,
        seq: ev.seq,
        closure,
        affectedDependencies: [],
      });
      assert.deepEqual(loadLedgerState(ledgerDir).tasks.get(id), {
        ...priorTask,
        status: "closed",
        dispatchEpoch,
        closure,
        updatedAt: ev.ts,
      });
    }
    await closeTask({
      ledgerDir,
      taskId: master.id,
      resolution: "obsolete",
      reason,
    });

    const beforeTags = loadLedgerState(ledgerDir);
    const tagSnapshot = serializeRawState(beforeTags._raw);
    for (const [id, status] of [
      [active.id, "closed"],
      [delivered.id, "completed"],
    ]) {
      const prior = beforeTags.tasks.get(id);
      assert.equal(prior.status, status);
      for (const [add, remove, changed] of [
        [["triage"], [], true],
        [["archive"], ["triage"], true],
        [[], ["archive"], true],
        [[], ["archive"], false],
      ]) {
        const head = loadLedgerState(ledgerDir).latestSeq;
        const result = await tagTask({ ledgerDir, taskId: id, add, remove });
        assert.deepEqual(result, {
          ok: true,
          taskId: id,
          tags: add,
          changed,
          seq: changed ? head + 1 : null,
        });
        const tail = readEvents(ledgerDir).slice(head);
        assert.equal(tail.length, changed ? 1 : 0);
        if (changed) {
          const [event] = tail;
          assert.equal(event.type, "task.tags.updated");
          assert.equal(event.actor, "silvermoon");
          assert.deepEqual(event.payload, { taskId: id, add, remove });
          assert.deepEqual(loadLedgerState(ledgerDir).tasks.get(id), {
            ...prior,
            tags: add,
            updatedAt: event.ts,
          });
        }
      }
    }
    const taggedEvents = readEvents(ledgerDir);
    const tagged = loadLedgerState(ledgerDir);
    assert.deepEqual(reduceEvents(taggedEvents), tagged);
    assert.deepEqual(
      reduceEvents(taggedEvents.slice(tagSnapshot.seq), tagSnapshot),
      tagged,
    );
    assert.deepEqual(reduceEvents([], serializeRawState(tagged._raw)), tagged);

    await updateStage({
      ledgerDir,
      taskId: delivered.id,
      stageId: "work",
      patch: { label: "Reopened" },
      reopen: true,
    });

    const events = readEvents(ledgerDir);
    const full = reduceEvents(events);
    const tailed = reduceEvents(events.slice(snapshot.seq), snapshot);
    const reloaded = reduceEvents([], serializeRawState(full._raw));
    const plan = async (state) => {
      const next = await computeNextAction(state, {
        ledgerDir,
        adapter: "copilot",
        skillRoot,
      });
      return next.parallelizable.map(
        ({ taskId, stageId, action, dispatchEpoch }) => ({
          taskId,
          stageId,
          action,
          dispatchEpoch,
        }),
      );
    };
    const next = await plan(full);
    assert.ok(
      next.some((p) => p.taskId === parent.id),
      "closed prerequisites release the waiting task",
    );
    for (const replay of [full, tailed, reloaded]) {
      assert.deepEqual(replay.tasks, full.tasks);
      assert.deepEqual(await plan(replay), next);
      for (const [id, closure] of closures)
        assert.deepEqual(replay.tasks.get(id).closure, closure);
    }
    assert.equal(full.tasks.get(delivered.id).status, "active");
    assert.equal(full.tasks.get(master.id).status, "closed");

    const invalid = (payload, actor = "silvermoon") => ({
      seq: before.latestSeq + 1,
      ts: events.at(-1).ts,
      type: "task.closed",
      eventSchemaVersion: events[0].eventSchemaVersion,
      actor,
      payload: {
        taskId: active.id,
        resolution: "obsolete",
        targetTaskId: null,
        reason,
        ...payload,
      },
    });
    for (const ev of [
      invalid({ targetTaskId: master.id }),
      invalid({ reason: " \n" }),
      invalid({}, "dev"),
    ]) {
      const raw = deserializeRawState(snapshot);
      assert.throws(() => applyEventToRawState(raw, ev));
      assert.deepEqual(serializeRawState(raw), snapshot);
    }
    const raw = deserializeRawState(snapshot);
    raw.tasks.get(active.id).dispatchEpoch = Number.MAX_SAFE_INTEGER;
    const unsafe = serializeRawState(raw);
    assert.throws(() => applyEventToRawState(raw, invalid({})), {
      code: "INVALID_STATE",
    });
    assert.deepEqual(serializeRawState(raw), unsafe);
    const closedSnapshot = serializeRawState(full._raw);
    for (const type of [
      "task.activated",
      "task.workspace.set",
      "task.stage.updated",
      "stage.approved",
    ]) {
      const closed = deserializeRawState(closedSnapshot);
      assert.throws(
        () => applyEventToRawState(closed, { ...invalid({}), type }),
        { code: "INVALID_STATE" },
      );
      assert.deepEqual(serializeRawState(closed), closedSnapshot);
    }
  });
});

describe("Phase 4.1 — Event Sourcing Invariants, Object Store & Tower Validation", () => {
  it("satisfies reduce(allEvents) === reduce(snapshotAtN, eventsAfterN) for every split point N", async () => {
    const ledgerDir = join(tmpRoot, "ledger-split");
    const prevSeg = process.env.SILVERMOON_EVENT_SEGMENT_SIZE;
    process.env.SILVERMOON_EVENT_SEGMENT_SIZE = "4";
    try {
      await initProject({
        ledgerDir,
        slug: "split-test",
        goal: "Verify deterministic replay",
      });
      await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
      await setRoleModel({
        ledgerDir,
        harness: "copilot",
        role: "pm",
        model: "claude-sonnet-4.6",
      });
      await setRoleModel({
        ledgerDir,
        harness: "copilot",
        role: "arch",
        model: "claude-opus-4.6",
      });

      const t1 = await createTask({
        ledgerDir,
        title: "Task One",
        templateId: "bug",
        workspace: { mode: "none" },
        activate: true,
        tags: [" API ", "api", "old"],
      });
      const beforeTag = loadLedgerState(ledgerDir);
      const tagged = await tagTask({
        ledgerDir,
        taskId: t1.id,
        add: ["Beta", "alpha"],
        remove: ["old", "missing"],
      });
      const afterTag = loadLedgerState(ledgerDir);
      const tagEvent = readEvents(ledgerDir).at(-1);
      assert.deepEqual(tagEvent.payload, {
        taskId: t1.id,
        add: ["alpha", "beta"],
        remove: ["old"],
      });
      assert.equal(tagEvent.type, "task.tags.updated");
      assert.equal(tagEvent.actor, "silvermoon");
      assert.deepEqual(tagged, {
        ok: true,
        taskId: t1.id,
        tags: ["alpha", "api", "beta"],
        changed: true,
        seq: beforeTag.latestSeq + 1,
      });
      assert.deepEqual(afterTag.tasks.get(t1.id), {
        ...beforeTag.tasks.get(t1.id),
        tags: tagged.tags,
        updatedAt: tagEvent.ts,
      });
      assert.deepEqual(
        afterTag.directiveWatermarks,
        beforeTag.directiveWatermarks,
      );
      assert.deepEqual(
        loadLedgerState(ledgerDir, { upToSeq: t1.seq }).tasks.get(t1.id).tags,
        ["api", "old"],
      );
      assert.deepEqual(
        await tagTask({
          ledgerDir,
          taskId: t1.id,
          add: ["API"],
          remove: ["missing"],
        }),
        {
          ok: true,
          taskId: t1.id,
          tags: tagged.tags,
          changed: false,
          seq: null,
        },
      );
      assert.deepEqual(
        loadLedgerState(ledgerDir).tasks.get(t1.id),
        afterTag.tasks.get(t1.id),
      );
      assert.equal(loadLedgerState(ledgerDir).latestSeq, afterTag.latestSeq);
      await addDirective({
        ledgerDir,
        scope: "project",
        text: "Keep it concise",
      });
      await addDirective({
        ledgerDir,
        scope: "task",
        taskId: t1.id,
        role: "pm",
        text: "Include repro",
      });

      const d1 = makeDraft(join(tmpRoot, "d1"), "Repro steps v1");
      await proposeStage({
        ledgerDir,
        role: "pm",
        taskId: t1.id,
        stageId: "requirements",
        fromDir: d1,
        summary: "v1",
        ackDirectiveSeq: 6,
      });

      await insertStage({
        ledgerDir,
        taskId: t1.id,
        beforeStageId: "implementation",
        stageSpec: {
          id: "security-check",
          label: "Security Check",
          deliverable: "03b-security",
          proposer: "arch",
          approvers: ["pm"],
        },
      });
      await configureTower({
        ledgerDir,
        taskId: t1.id,
        skip: ["security-check"],
      });
      await setStageApprovers({
        ledgerDir,
        taskId: t1.id,
        stageId: "implementation",
        approvers: ["arch", "pm"],
      });

      const allEvents = readEvents(ledgerDir);
      assert.ok(
        allEvents.length >= 10,
        `Expected >=10 events, got ${allEvents.length}`,
      );

      const fullRaw = serializeRawState(reduceEvents(allEvents)._raw);

      for (let n = 0; n <= allEvents.length; n += 1) {
        const prefix = allEvents.slice(0, n);
        const suffix = allEvents.slice(n);
        const snap = serializeRawState(reduceEvents(prefix)._raw);
        const fromSnapRaw = serializeRawState(reduceEvents(suffix, snap)._raw);
        assert.deepEqual(
          fromSnapRaw,
          fullRaw,
          `State mismatch at split point N=${n} of ${allEvents.length}`,
        );
      }

      // Verify loadLedgerState matches full replay even with segmented snapshots on disk
      assert.ok(listSnapshots(ledgerDir).length > 1);
      const loaded = loadLedgerState(ledgerDir);
      const replayed = reduceEvents(allEvents);
      assert.deepEqual(serializeRawState(loaded._raw), fullRaw);
      const query = (state) => ({
        tags: countTaskTags(state.tasks.values()),
        ids: [...state.tasks.values()]
          .filter((task) =>
            matchesTaskFocus(task, { workspace: null, tag: "api" }),
          )
          .map((task) => task.id),
      });
      assert.deepEqual(query(loaded), query(replayed));
      assert.deepEqual(query(loaded).ids, [t1.id]);

      const created = allEvents.find((event) => event.seq === t1.seq);
      assert.deepEqual(created.payload.tags, ["api", "old"]);
      const oldCreated = structuredClone(created);
      delete oldCreated.payload.tags;
      const oldEvents = [...allEvents.slice(0, t1.seq - 1), oldCreated];
      const legacy = reduceEvents(oldEvents);
      assert.deepEqual(legacy.tasks.get(t1.id).tags, []);
      const legacySnapshot = serializeRawState(legacy._raw);
      delete legacySnapshot.tasks[0][1].tags;
      assert.deepEqual(
        reduceEvents([], legacySnapshot).tasks.get(t1.id).tags,
        [],
      );
      assert.deepEqual(
        reduceEvents([tagEvent], legacySnapshot).tasks.get(t1.id).tags,
        ["alpha", "beta"],
      );
      for (const invalid of [null, ["a b"], ["X"], ["a", "a"], ["z", "a"]]) {
        oldCreated.payload.tags = invalid;
        legacySnapshot.tasks[0][1].tags = invalid;
        assert.throws(() => reduceEvents(oldEvents), /task tag/i);
        assert.throws(() => reduceEvents([], legacySnapshot), /task tag/i);
      }
    } finally {
      if (prevSeg === undefined)
        delete process.env.SILVERMOON_EVENT_SEGMENT_SIZE;
      else process.env.SILVERMOON_EVENT_SEGMENT_SIZE = prevSeg;
    }
  });

  it("AC-3/5/11: attribute deltas replay through snapshots without implicit override", async () => {
    const ledgerDir = join(tmpRoot, "attribute-replay");
    await initProject({ ledgerDir, slug: "attribute-replay", goal: "Replay" });
    const legacy = await createTask({
      ledgerDir,
      title: "Plain",
      tags: ["api"],
    });
    await tagTask({ ledgerDir, taskId: legacy.id, add: ["area:cli"] });
    const { id, seq } = await createTask({
      ledgerDir,
      title: "Attribute",
      tags: ["area:cli", "domain", "domain:ipab", "old"],
    });
    const set = await tagTask({
      ledgerDir,
      taskId: id,
      add: ["domain:silvermoon", "new", "area:"],
      remove: ["old"],
    });
    assert.deepEqual(set.tags, ["domain", "domain:silvermoon", "new"]);
    assert.equal(set.seq, seq + 1);
    await assert.rejects(
      tagTask({ ledgerDir, taskId: id, add: ["domain:", "domain:new"] }),
      /--add.*domain/,
    );
    const clear = await tagTask({ ledgerDir, taskId: id, remove: ["domain:"] });
    assert.equal(clear.seq, set.seq + 1);
    const events = readEvents(ledgerDir);
    const override = events.find((event) => event.seq === set.seq);
    assert.deepEqual(override.payload, {
      taskId: id,
      add: ["domain:silvermoon", "new"],
      remove: ["area:cli", "domain:ipab", "old"],
    });
    const full = serializeRawState(reduceEvents(events)._raw);
    const prefix = events.filter((event) => event.seq <= seq);
    const snapshot = serializeRawState(reduceEvents(prefix)._raw);
    assert.deepEqual(
      serializeRawState(reduceEvents(events.slice(seq), snapshot)._raw),
      full,
    );
    assert.deepEqual(serializeRawState(loadLedgerState(ledgerDir)._raw), full);
    const create = prefix.at(-1);
    for (const tags of [
      ["domain:"],
      ["domain:a", "domain:b"],
      ["Domain:a"],
      ["z", "domain:a"],
      ["domain:a", "domain:a"],
    ]) {
      const badSnapshot = structuredClone(snapshot);
      badSnapshot.tasks.find(([taskId]) => taskId === id)[1].tags = tags;
      assert.throws(() => reduceEvents([], badSnapshot), /task tag/i);
      const file = join(ledgerDir, "snapshots", `${seq}.json`);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify(badSnapshot));
      assert.deepEqual(
        serializeRawState(loadLedgerState(ledgerDir)._raw),
        full,
      );
      assert.throws(
        () =>
          reduceEvents([
            ...prefix.slice(0, -1),
            { ...create, payload: { ...create.payload, tags } },
          ]),
        /task tag/i,
      );
      assert.throws(
        () =>
          reduceEvents(
            [{ ...override, payload: { ...override.payload, add: tags } }],
            snapshot,
          ),
        /task tag/i,
      );
    }
    assert.throws(
      () =>
        reduceEvents(
          [{ ...override, payload: { ...override.payload, remove: [] } }],
          snapshot,
        ),
      /conflicting task tags for attribute "domain"/,
    );
    assert.deepEqual(reduceEvents(events).tasks.get(legacy.id).tags, [
      "api",
      "area:cli",
    ]);
    assert.deepEqual(reduceEvents(events).tasks.get(id).tags, [
      "domain",
      "new",
    ]);
  });

  it("rejects unknown event types and sequence gaps/duplicates", async () => {
    assert.throws(
      () =>
        reduceEvents([
          {
            seq: 1,
            eventSchemaVersion: 2,
            ts: "2026-01-01T00:00:00Z",
            type: "totally.unknown",
            actor: "x",
            payload: {},
          },
        ]),
      /Unknown event type/,
    );

    const ledgerDir = join(tmpRoot, "ledger-corrupt");
    await initProject({ ledgerDir, slug: "corrupt", goal: "test seq" });
    const currentPath = join(ledgerDir, "events", "current.jsonl");
    const existing = readFileSync(currentPath, "utf8");
    // Inject a gapped seq=5
    writeFileSync(
      currentPath,
      existing +
        JSON.stringify({
          seq: 5,
          eventSchemaVersion: 2,
          ts: "2026-01-01T00:00:00Z",
          type: "runner.paused",
          actor: "silvermoon",
          payload: {},
        }) +
        "\n",
      "utf8",
    );
    assert.throws(
      () => readEvents(ledgerDir),
      (err) => err.code === "EVENT_SEQUENCE_ERROR",
    );
  });

  it("stores immutable objects and freezes template attachment CIDs", async () => {
    const ledgerDir = join(tmpRoot, "ledger-objects");
    await initProject({ ledgerDir, slug: "obj-test", goal: "objects" });

    const roleDir = join(tmpRoot, "role-writer");
    mkdirSync(roleDir, { recursive: true });
    writeFileSync(
      join(roleDir, "index.md"),
      "---\nid: writer\ntitle: Writer\nsummary: Writes docs\nmodelProfile: writing\n---\n# Writer\n",
      "utf8",
    );
    const r = await defineRole({ ledgerDir, fromDir: roleDir });
    const resolvedRoleDir = await resolveObject(ledgerDir, r.cid);
    assert.ok(
      readFileSync(join(resolvedRoleDir, "index.md"), "utf8").includes(
        "# Writer",
      ),
    );

    const tplDir = join(tmpRoot, "tpl-doc");
    mkdirSync(tplDir, { recursive: true });
    writeFileSync(join(tplDir, "style-guide.md"), "# Style Guide\n", "utf8");
    writeFileSync(
      join(tplDir, "template.json"),
      JSON.stringify({
        schemaVersion: 1,
        id: "doc",
        title: "Doc",
        stages: [
          {
            id: "draft",
            label: "Draft",
            deliverable: "01-draft",
            proposer: "writer",
            approvers: ["user"],
            propose: {
              instructions: "Write doc",
              attachments: ["style-guide.md"],
            },
          },
        ],
      }),
      "utf8",
    );
    const tpl = await defineTemplate({ ledgerDir, fromDir: tplDir });
    const task = await createTask({
      ledgerDir,
      title: "Write RFC",
      templateId: "doc",
      activate: true,
    });
    const state = loadLedgerState(ledgerDir);
    const tObj = state.tasks.get(task.id);
    assert.deepEqual(tObj.tower.assetReferences, [
      { path: "style-guide.md", sourceCid: tpl.cid },
    ]);
    assert.deepEqual(tObj.tower.stages[0].propose.attachments, [
      { path: "style-guide.md", sourceCid: tpl.cid },
    ]);
    // Also verify role cannot be retired while referenced by incomplete task
    await assert.rejects(
      () => retireRole({ ledgerDir, id: "writer" }),
      (err) => err.code === "ROLE_IN_USE",
    );
  });

  it("enforces all unified validateTowerSpec rules", async () => {
    const ledgerDir = join(tmpRoot, "ledger-val");
    await initProject({ ledgerDir, slug: "val-test", goal: "validate" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
    const state = loadLedgerState(ledgerDir);

    assert.throws(() => validateRoleId("user"), /reserved/);
    assert.throws(() => validateRoleId("silvermoon"), /reserved/);

    // Deliverable "context" forbidden
    assert.throws(
      () =>
        normalizeTowerSpec({
          stages: [
            { id: "s1", deliverable: "context", proposer: "pm", approvers: [] },
          ],
        }),
      /context/,
    );

    // Self-review forbidden when allowSelfReview is false
    await assert.rejects(
      () =>
        validateTowerSpec(
          normalizeTowerSpec({
            stages: [
              {
                id: "s1",
                deliverable: "01-s1",
                proposer: "pm",
                approvers: ["pm"],
              },
            ],
          }),
          { roles: state.roles, ledgerDir },
        ),
      /self-review/,
    );

    // Explicit legacy flags are forbidden even when false.
    assert.throws(
      () =>
        normalizeTowerSpec({
          stages: [
            {
              id: "s1",
              deliverable: "01-s1",
              proposer: "pm",
              approvers: [],
              waitForChildren: false,
            },
          ],
        }),
      { code: "LEGACY_WAIT_SYNTAX" },
    );

    assert.throws(
      () =>
        normalizeTowerSpec({
          stages: [
            { id: "s1", deliverable: "01-s1", proposer: "pm", approvers: [] },
            {
              id: "s2",
              deliverable: "02-s2",
              proposer: "arch",
              approvers: [],
              skipped: true,
              waitForChildren: true,
            },
          ],
        }),
      { code: "LEGACY_WAIT_SYNTAX" },
    );

    // All stages skipped forbidden
    await assert.rejects(
      () =>
        validateTowerSpec(
          normalizeTowerSpec({
            stages: [
              {
                id: "s1",
                deliverable: "01-s1",
                proposer: "pm",
                approvers: [],
                skipped: true,
              },
            ],
          }),
          { roles: state.roles, ledgerDir },
        ),
      /at least 1 stage must be active/,
    );

    // Duplicate stage id / deliverable forbidden
    await assert.rejects(
      () =>
        validateTowerSpec(
          normalizeTowerSpec({
            stages: [
              { id: "s1", deliverable: "01-a", proposer: "pm", approvers: [] },
              {
                id: "s1",
                deliverable: "02-b",
                proposer: "arch",
                approvers: [],
              },
            ],
          }),
          { roles: state.roles, ledgerDir },
        ),
      /Duplicate stage id/,
    );
  });
});
