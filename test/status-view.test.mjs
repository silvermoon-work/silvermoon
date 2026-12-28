import assert from "node:assert/strict";
import { test } from "node:test";
import {
  HISTORY_WINDOW,
  pageStatusEvents,
  projectStatusGates,
  projectStatusTasks,
  replayStatusEvents,
} from "../src/status-view.mjs";
import { resolveGateScope } from "../src/task-wait-view.mjs";
import { reduceEvents, stageBasis } from "../src/tower.mjs";

function ledger() {
  const events = [];
  function add(type, payload, actor = "silvermoon") {
    const seq = events.length + 1;
    if (type.startsWith("stage.")) {
      const state = reduceEvents(events);
      const task = state.tasks.get(payload.taskId);
      const index = task.tower.stages.findIndex(
        ({ stageId }) => stageId === payload.stageId,
      );
      const basisCid = stageBasis(state._raw, task, index);
      payload =
        type === "stage.retried"
          ? { ...payload, previousBasisCid: basisCid }
          : { ...payload, basisCid };
    }
    events.push({
      eventSchemaVersion: 2,
      seq,
      type,
      payload,
      actor,
      ts: "2026-12-01T11:00:00+01:00",
    });
    return seq;
  }
  add("project.initialized", { slug: "demo" });
  for (const id of ["arch", "pm", "qa"])
    add("role.defined", { id, artifactCid: "PRIVATE-ROLE" });
  return { events, add };
}

function create(
  add,
  id,
  {
    status = "active",
    parentId,
    dependsOn,
    stages = [stage()],
    title = "设计",
    kind,
    blocksParent,
    tags = ["api"],
  } = {},
) {
  return add("task.created", {
    id: String(id),
    title,
    kind,
    description: "PRIVATE-DESCRIPTION",
    tags,
    parentId,
    blocksParent,
    dependsOn,
    status,
    towerSpec: stages ? { stages } : null,
  });
}

function stage(overrides = {}) {
  return {
    id: "design",
    deliverable: "design",
    proposer: "arch",
    approvers: [],
    ...overrides,
  };
}

function propose(add, id) {
  return add(
    "stage.proposed",
    {
      taskId: String(id),
      stageId: "design",
      proposer: "arch",
      contractRevision: 1,
      upstreamConsensusId: null,
      artifactCid: "PRIVATE-ARTIFACT",
      summary: "PRIVATE-SUMMARY",
    },
    "arch",
  );
}

test("AC-9/10: attribute projection is single-valued per task, not per project", () => {
  const { events, add } = ledger();
  create(add, 1, { tags: ["domain", "domain:ipab"] });
  create(add, 2, { tags: ["domain:ipab"] });
  add("task.tags.updated", {
    taskId: "1",
    add: ["domain:silvermoon"],
    remove: ["domain:ipab"],
  });
  const project = () => {
    const { raw, completed } = replayStatusEvents(events);
    return projectStatusTasks(raw, completed);
  };
  const updated = project();
  assert.deepEqual(
    updated.tasks.map(({ tags }) => tags),
    [["domain", "domain:silvermoon"], ["domain:ipab"]],
  );
  assert.deepEqual(updated.tags, [
    "domain",
    "domain:ipab",
    "domain:silvermoon",
  ]);
  add("task.tags.updated", { taskId: "2", add: [], remove: ["domain:ipab"] });
  assert.deepEqual(project().tags, ["domain", "domain:silvermoon"]);
});

test("status projects all tasks, ordered effective towers and completion transitions, not later edits", () => {
  const { events, add } = ledger();
  for (let id = 1; id <= 15; id++) {
    create(add, id, {
      stages: [stage(), stage({ id: "optional", skipped: true })],
    });
    propose(add, id);
  }
  create(add, 16, {
    parentId: "1",
    blocksParent: false,
    dependsOn: ["2"],
    status: "backlog",
    stages: null,
    tags: ["remove"],
  });
  for (let id = 17; id <= 32; id++)
    create(add, id, { stages: [stage({ approvers: ["user"] })] });
  create(add, 33, { stages: null, status: "backlog", tags: ["closed"] });
  add("task.closed", {
    taskId: "33",
    resolution: "obsolete",
    targetTaskId: null,
    reason: "PRIVATE-CLOSURE",
  });
  add("task.tags.updated", { taskId: "16", add: [], remove: ["remove"] });
  const project = () => {
    const { raw, completed } = replayStatusEvents(events);
    assert.deepEqual(raw, reduceEvents(events)._raw);
    return projectStatusTasks(raw, completed);
  };
  const initial = project();
  assert.equal(initial.tasks.length, 33);
  assert.deepEqual(
    initial.tasks
      .filter(({ status }) => status === "completed")
      .map(({ id }) => id),
    Array.from({ length: 15 }, (_, i) => String(15 - i)),
  );
  assert.deepEqual(initial.tags, ["api", "closed"]);
  assert.deepEqual(initial.tasks[0], {
    id: "16",
    title: "设计",
    kind: "task",
    status: "backlog",
    priority: "normal",
    tags: [],
    parentId: "1",
    dependsOn: ["2"],
    waitModel: 1,
    blocked: false,
    blockers: [],
    gates: [],
    dependencies: [
      {
        at: null,
        taskId: "2",
        stageId: null,
        scope: "current",
        satisfied: true,
        reasonCode: null,
        targetStatus: "completed",
      },
    ],
    gateScope: {
      adapter: null,
      modelChecks: "unknown",
      maxRejections: 3,
      maxRejectionsSource: "default",
    },
    completedAt: null,
    completedSeq: null,
    currentStageId: null,
    stages: [],
  });
  assert.equal(initial.tasks[17].status, "closed");
  const completion = initial.tasks.at(-1);
  assert.equal(completion.completedAt, "2026-12-01T10:00:00.000Z");
  assert.deepEqual(
    completion.stages.map(({ status, currentProposalId }) => [
      status,
      currentProposalId,
    ]),
    [
      ["approved", completion.completedSeq],
      ["skipped", null],
    ],
  );
  add("stage.retried", {
    taskId: "15",
    stageId: "design",
    reason: "PRIVATE-REOPEN",
  });
  const reopened = project().tasks.find(({ id }) => id === "15");
  assert.equal(reopened.completedAt, null);
  assert.equal(reopened.stages[0].currentProposalId, null);
  const nextCompletion = propose(add, 15);
  add("task.tags.updated", { taskId: "15", add: ["late-edit"], remove: [] });
  assert.equal(
    project().tasks.find(({ status }) => status === "completed").completedSeq,
    nextCompletion,
  );
});

test("status gates distinguish approval, dispatch issues, review models, dependencies and pause", () => {
  const { events, add } = ledger();
  const gates = (adapter = null) =>
    projectStatusGates(replayStatusEvents(events).raw, adapter).needUserItems;
  assert.deepEqual(gates(), []);
  create(add, 1, { status: "backlog", stages: null });
  assert.equal(gates()[0].reason, "no-active-tasks");
  create(add, 2, { stages: [stage({ approvers: ["qa", "pm", "user"] })] });
  const proposalId = propose(add, 2);
  assert.deepEqual(
    gates().map(({ reason }) => reason),
    ["user-approval"],
  );
  assert.deepEqual(
    gates("copilot").map(({ role }) => role),
    ["pm", "qa", "user"],
  );
  add("stage.approved", {
    taskId: "2",
    stageId: "design",
    proposalId,
    approver: "user",
    confirmation: "PRIVATE-CONFIRMATION",
  });
  assert.deepEqual(gates(), []);
  const dispatch = {
    taskId: "2",
    stageId: "design",
    proposalId,
    role: "qa",
    action: "review",
    dispatchEpoch: 1,
    dispatchId: "dispatch-1",
  };
  add(
    "stage.andon",
    { ...dispatch, kind: "reported", reason: "PRIVATE-BLOCK" },
    "qa",
  );
  create(add, 3, { dependsOn: ["1"] });
  create(add, 4, { stages: [stage({ waitForChildren: true })] });
  create(add, 5, { parentId: "4", status: "backlog", stages: null });
  assert.deepEqual(
    gates().map(({ reason }) => reason),
    ["andon", "child-awaiting-activation"],
  );
  create(add, 6);
  for (const dispatchId of ["attempt-1", "attempt-2"])
    add("stage.dispatch.failed", {
      ...dispatch,
      taskId: "6",
      proposalId: null,
      role: "arch",
      action: "propose",
      dispatchId,
      outcome: "failed",
      exitCode: 1,
      signal: null,
    });
  create(add, 7, { stages: [stage({ approvers: ["user"] })] });
  for (let i = 0; i < 3; i++) {
    add("stage.rejected", {
      taskId: "7",
      stageId: "design",
      proposalId: propose(add, 7),
      approver: "user",
      reason: "PRIVATE-REJECTION",
    });
  }
  assert.deepEqual(
    gates().map(({ reason }) => reason),
    [
      "andon",
      "child-awaiting-activation",
      "dispatch-stalled",
      "max-rejections",
    ],
  );
  add("runner.paused", { reason: "PRIVATE-PAUSE" });
  assert.deepEqual(
    gates().map(({ reason }) => reason),
    ["andon", "dispatch-stalled"],
  );
  assert.ok(!JSON.stringify(gates()).includes("PRIVATE"));
});

test("status and summaries omit private content; summaries use event-time roles", () => {
  const { events, add } = ledger();
  create(add, 1);
  propose(add, 1);
  const added = add(
    "directive.added",
    { scope: "task", taskId: "1", text: "PRIVATE-DIRECTIVE" },
    "later",
  );
  add("directive.retired", { id: `dir-${added}`, addedSeq: added });
  add("role.defined", { id: "later" });
  add(
    "directive.added",
    { scope: "project", taskId: "1", text: "PRIVATE-DIRECTIVE" },
    "later",
  );
  const { raw, completed, summaries, digest, previousDigest } =
    replayStatusEvents(events, events.length);
  assert.equal(digest, previousDigest);
  assert.deepEqual(
    summaries
      .slice(-4)
      .map(({ actor, taskId, stageId }) => [actor, taskId, stageId]),
    [
      [null, "1", null],
      ["silvermoon", "1", null],
      ["silvermoon", null, null],
      ["later", null, null],
    ],
  );
  assert.ok(
    !JSON.stringify(projectStatusTasks(raw, completed)).includes("PRIVATE"),
  );
  assert.ok(!JSON.stringify(summaries).includes("PRIVATE"));
});

test("public task metadata preserves technical text and replaces control and format characters", () => {
  const { events, add } = ledger();
  const title = "支持属性型标签（key:value）与同属性覆盖清除";
  create(add, 4, {
    title,
    kind: "ops\u0000/token:refresh",
    stages: [stage({ label: "检查\u202eC:\\work\\app\t路径" })],
  });
  create(add, 5, {
    title: "检查\nsrc/status-view.mjs\r和 /api/v1/status",
  });
  const { raw, completed } = replayStatusEvents(events);
  assert.deepEqual(
    projectStatusTasks(raw, completed).tasks.map((task) => [
      task.title,
      task.kind,
      task.stages[0].label,
    ]),
    [
      [title, "ops /token:refresh", "检查 C:\\work\\app 路径"],
      ["检查 src/status-view.mjs 和 /api/v1/status", "task", null],
    ],
  );
});

test("public task metadata still rejects non-string values", () => {
  const { events, add } = ledger();
  create(add, 1, { title: 42 });
  const { raw, completed } = replayStatusEvents(events);
  assert.throws(
    () => projectStatusTasks(raw, completed),
    /Invalid display metadata/,
  );
});

test("public wait guidance uses fixed text rather than local model diagnostics", () => {
  const { events, add } = ledger();
  create(add, 1);
  const { raw, completed } = replayStatusEvents(events);
  for (const adapter of ["copilot", "token:example", "/home/demo/example"]) {
    const scope = resolveGateScope(adapter);
    const [task] = projectStatusTasks(raw, completed, scope).tasks;
    assert.deepEqual(
      task.gates.map(({ nextStep }) => nextStep),
      ["核对角色的模型配置。"],
    );
    assert.deepEqual(
      task.blockers.map(({ nextStep }) => nextStep),
      ["核对角色的模型配置。"],
    );
  }
});

test("status replay rejects invalid calendar dates before UTC conversion", () => {
  const { events } = ledger();
  for (const ts of [
    "2026-02-30T00:00:00.000Z",
    "2026-02-29T23:59:59-01:00",
    "2024-04-31T00:00:00+02:00",
  ]) {
    events[0].ts = ts;
    assert.throws(
      () => replayStatusEvents(events),
      /Invalid event sequence or timestamp/,
    );
  }
  events[0].ts = "2024-02-29T23:59:59.1-02:30";
  assert.equal(
    replayStatusEvents(events).summaries[0].ts,
    "2024-03-01T02:29:59.100Z",
  );
});

test("event paging distinguishes cold reads, retention edges, and history resets", () => {
  const historyId = "current";
  const firstAvailableSeq = 201;
  const latestSeq = firstAvailableSeq + HISTORY_WINDOW - 1;
  const history = Array.from({ length: HISTORY_WINDOW }, (_, index) => ({
    seq: firstAvailableSeq + index,
  }));
  const page = (query) =>
    pageStatusEvents({ latestSeq, historyId, history }, { limit: 2, ...query });
  const ok = (events, nextAfterSeq, hasMore) => ({
    status: 200,
    page: {
      historyId,
      latestSeq,
      firstAvailableSeq,
      events,
      nextAfterSeq,
      hasMore,
    },
  });
  assert.deepEqual(page({}), ok(history.slice(-2), latestSeq, false));
  assert.deepEqual(
    page({ afterSeq: 200, historyId }),
    ok(history.slice(0, 2), 202, true),
  );
  assert.deepEqual(
    page({ afterSeq: 202, historyId }),
    ok(history.slice(2, 4), 204, true),
  );
  assert.deepEqual(
    page({ afterSeq: latestSeq - 1 }),
    ok(history.slice(-1), latestSeq, false),
  );
  assert.deepEqual(page({ afterSeq: latestSeq }), ok([], latestSeq, false));
  assert.deepEqual(page({ afterSeq: 199 }), {
    status: 410,
    code: "HISTORY_EXPIRED",
  });
  const reset = { status: 409, code: "HISTORY_RESET" };
  assert.deepEqual(page({ afterSeq: 199, historyId: "old" }), reset);
  assert.deepEqual(page({ afterSeq: latestSeq + 1 }), reset);
});
