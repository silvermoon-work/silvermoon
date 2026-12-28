import assert from "node:assert/strict";
import { test } from "node:test";
import {
  HISTORY_WINDOW,
  pageStatusEvents,
  projectStatusGates,
  projectStatusTasks,
  replayStatusEvents,
} from "../src/status-view.mjs";
import { reduceEvents } from "../src/tower.mjs";

function ledger() {
  const events = [];
  function add(type, payload, actor = "silvermoon") {
    const seq = events.length + 1;
    events.push({ seq, type, payload, actor, ts: "2026-12-01T11:00:00+01:00" });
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
    blocksParent,
    tags = ["api"],
  } = {},
) {
  return add("task.created", {
    id: String(id),
    title,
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
  return { id: "design", proposer: "arch", approvers: [], ...overrides };
}

function propose(add, id) {
  return add(
    "stage.proposed",
    { taskId: String(id), stageId: "design", summary: "PRIVATE-SUMMARY" },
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
  add("task.stage.reopened", {
    taskId: "15",
    stageId: "design",
    reason: "PRIVATE-REOPEN",
    previousProposalId: initial.tasks.find(({ id }) => id === "15")
      .completedSeq,
    previousConsensusId: initial.tasks.find(({ id }) => id === "15")
      .completedSeq,
    blockSeq: null,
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
    "stage.blocked",
    { ...dispatch, targetStageId: null, reason: "PRIVATE-BLOCK" },
    "qa",
  );
  create(add, 3, { dependsOn: ["1"] });
  create(add, 4, { stages: [stage({ waitForChildren: true })] });
  create(add, 5, { parentId: "4", status: "backlog", stages: null });
  assert.deepEqual(
    gates().map(({ reason }) => reason),
    ["child-awaiting-activation", "worker-blocked"],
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
    });
  }
  assert.deepEqual(
    gates().map(({ reason }) => reason),
    [
      "child-awaiting-activation",
      "dispatch-stalled",
      "max-rejections",
      "worker-blocked",
    ],
  );
  add("runner.paused", { reason: "PRIVATE-PAUSE" });
  assert.deepEqual(
    gates().map(({ reason }) => reason),
    ["dispatch-stalled", "worker-blocked"],
  );
  assert.ok(!JSON.stringify(gates()).includes("PRIVATE"));
});

test("summaries use event-time roles and omit private content; metadata redaction also applies to the tower", () => {
  const { events, add } = ledger();
  create(add, 1, {
    title: "demo C:\\PRIVATE-WORKTREE\\file",
    stages: [stage({ label: "Bearer PRIVATE-TOKEN" })],
  });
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
  const view = projectStatusTasks(raw, completed).tasks[0];
  assert.equal(view.title, "[redacted]");
  assert.equal(view.stages[0].label, "[redacted]");
  assert.ok(!JSON.stringify(summaries).includes("PRIVATE"));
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
