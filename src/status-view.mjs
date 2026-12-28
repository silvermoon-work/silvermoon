import { createHash } from "node:crypto";
import { projectTaskGates } from "./dual-loop.mjs";
import { currentStop, STAGE_BASIS_CID_RE } from "./stage-basis.mjs";
import { mechanicalProjection } from "./proposer-state.mjs";
import { resolveGateScope, taskWaitView } from "./task-wait-view.mjs";
import {
  applyEventToRawState,
  blockingAncestors,
  compareTaskIds,
  createEmptyRawState,
  currentStageIndex,
  deriveStageStatus,
} from "./tower.mjs";
import { RESERVED_ROLE_IDS, ROLE_ID_RE, STAGE_ID_RE } from "./validate.mjs";

export const RECENT_EVENTS = 20;
export const HISTORY_WINDOW = 1000;

function identifier(value, pattern) {
  if (typeof value === "string" && pattern.exec(value)?.[0] === value)
    return value;
  throw new Error("Invalid public identifier.");
}

function taskId(value) {
  return identifier(value, /^[1-9][0-9]*$/);
}

function displayText(value) {
  if (typeof value !== "string") throw new Error("Invalid display metadata.");
  return value.replace(/[\p{Cc}\p{Cf}]/gu, " ");
}

function publicBasis(value) {
  return value == null ? null : identifier(value, STAGE_BASIS_CID_RE);
}

function affectedTasks(raw, id, createdParent) {
  const task = raw.tasks.get(id) ?? createdParent;
  return [
    id,
    ...(task
      ? [...blockingAncestors(raw, task)].map((parent) => parent.id)
      : []),
  ];
}

function eventTarget(raw, type, payload) {
  switch (type) {
    case "task.created":
      return [taskId(String(payload.id)), null];
    case "task.priority.set":
    case "task.tags.updated":
    case "task.dependencies.updated":
    case "task.waits.updated":
    case "task.tower.set":
    case "task.workspace.set":
    case "task.activated":
    case "task.deactivated":
    case "task.closed":
    case "task.tower.configured":
      return [taskId(String(payload.taskId)), null];
    case "task.stage.inserted":
      return [
        taskId(String(payload.taskId)),
        identifier(payload.stage?.id, STAGE_ID_RE),
      ];
    case "task.stage.approvers.set":
    case "task.stage.updated":
    case "stage.retried":
    case "mechanical.started":
    case "mechanical.finished":
    case "mechanical.revalidated":
    case "stage.dispatch.failed":
    case "stage.andon":
    case "stage.proposed":
    case "stage.approved":
    case "stage.rejected":
    case "check.started":
    case "check.recorded":
    case "check.finished":
    case "check.authorizationLost":
      return [
        taskId(String(payload.taskId)),
        identifier(payload.stageId, STAGE_ID_RE),
      ];
    case "directive.added":
      if (payload.scope !== "project")
        return [
          taskId(String(payload.taskId)),
          payload.stageId == null
            ? null
            : identifier(payload.stageId, STAGE_ID_RE),
        ];
      break;
    case "directive.retired": {
      const directive = raw.directives.get(payload.id);
      if (directive?.scope === "task")
        return [
          taskId(directive.taskId),
          directive.stageId == null
            ? null
            : identifier(directive.stageId, STAGE_ID_RE),
        ];
      break;
    }
  }
  return [null, null];
}

function parseEventTime(value) {
  if (typeof value !== "string") return NaN;
  const match =
    /^(\d{4}-\d\d-\d\d)T\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.exec(
      value,
    );
  if (!match || match[0] !== value) return NaN;
  const [, date] = match;
  const midnight = new Date(`${date}T00:00:00.000Z`);
  // Check the written calendar day before the offset can move it to another day.
  if (
    !Number.isFinite(midnight.getTime()) ||
    !midnight.toISOString().startsWith(`${date}T`)
  )
    return NaN;
  return Date.parse(value);
}

export function replayStatusEvents(events, previousSeq = 0) {
  const raw = createEmptyRawState();
  const completed = new Map();
  const hash = createHash("sha256");
  let previousDigest = null;
  const summaries = events.map((event) => {
    const { seq, type, actor, payload = {} } = event;
    const tsMs = parseEventTime(event.ts);
    if (
      !Number.isSafeInteger(seq) ||
      seq !== raw.latestSeq + 1 ||
      !Number.isFinite(tsMs)
    ) {
      throw new Error("Invalid event sequence or timestamp.");
    }
    const ts = new Date(tsMs).toISOString();
    const [id, stageId] = eventTarget(raw, type, payload);
    const publicActor =
      typeof actor === "string" &&
      ROLE_ID_RE.exec(actor)?.[0] === actor &&
      (RESERVED_ROLE_IDS.has(actor) || raw.roles.has(actor))
        ? actor
        : null;
    const createdParent =
      type === "task.created" && payload.parentId
        ? {
            id,
            parentId: taskId(String(payload.parentId)),
            blocksParent: payload.blocksParent !== false,
          }
        : null;
    const before = id === null ? [] : affectedTasks(raw, id, createdParent);
    const terminalChanges = applyEventToRawState(raw, event);
    if (id !== null) {
      for (const affectedId of new Set([
        ...before,
        ...affectedTasks(raw, id),
        ...terminalChanges,
      ])) {
        if (raw.tasks.get(affectedId)?.status === "completed") {
          if (!completed.has(affectedId))
            completed.set(affectedId, { completedAt: ts, completedSeq: seq });
        } else {
          completed.delete(affectedId);
        }
      }
    }
    hash.update(JSON.stringify(event)).update("\n");
    if (seq === previousSeq) previousDigest = hash.copy().digest("hex");
    const mechanicalEvent = [
      "mechanical.started",
      "mechanical.finished",
      "mechanical.revalidated",
    ].includes(type);
    return {
      seq,
      ts,
      type,
      actor: publicActor,
      taskId: id,
      stageId,
      ...(mechanicalEvent && {
        basisCid: publicBasis(payload.basisCid),
        attemptSeq: proposalId(
          type === "mechanical.started" ? seq : payload.attemptSeq,
        ),
        ...(type !== "mechanical.started" && {
          outcome: payload.outcome,
          code: payload.code,
        }),
      }),
      ...(type === "stage.proposed" && {
        proposalSource: payload.source ?? "llm",
        ...(payload.attemptSeq !== undefined && {
          attemptSeq: proposalId(payload.attemptSeq),
        }),
      }),
    };
  });
  return {
    raw,
    completed,
    summaries,
    previousDigest,
    digest: hash.digest("hex"),
  };
}

function proposalId(value) {
  if (value === null) return null;
  if (Number.isSafeInteger(value) && value > 0) return value;
  throw new Error("Invalid proposal identifier.");
}

export function projectStatusTasks(
  raw,
  completed,
  gateScope = resolveGateScope(null),
) {
  const tasks = [...raw.tasks.values()].map((task) => {
    const { id, title, kind, status, tags, tower } = task;
    const completion = completed.get(id);
    const current = currentStageIndex(task);
    const stop = currentStop(raw, task, current);
    const stages = (tower?.stages ?? []).map((stage, index) => {
      const stageStatus = deriveStageStatus(task, index);
      return {
        stageId: identifier(stage.stageId, STAGE_ID_RE),
        label: stage.label == null ? null : displayText(stage.label),
        status: stageStatus,
        skipped: stage.skipped,
        ...mechanicalProjection(raw, task, index, stageStatus),
        andonSeq: current === index ? proposalId(stop?.seq ?? null) : null,
        proposer: identifier(stage.proposer, ROLE_ID_RE),
        approvers: stage.approvers.map((role) => identifier(role, ROLE_ID_RE)),
        currentProposalId:
          status === "closed" || !["approved", "proposed"].includes(stageStatus)
            ? null
            : proposalId(stage.currentProposalId),
      };
    });
    return {
      id: taskId(id),
      title: displayText(title),
      kind: displayText(kind),
      status,
      priority: task.priority,
      tags,
      ...publicWaitView(raw, task, gateScope),
      completedAt: completion?.completedAt ?? null,
      completedSeq: completion?.completedSeq ?? null,
      currentStageId:
        status === "active" && tower
          ? (stages[currentStageIndex(task)]?.stageId ?? null)
          : null,
      stages,
    };
  });
  tasks.sort((a, b) => {
    if (a.status !== b.status) {
      if (a.status === "completed") return 1;
      if (b.status === "completed") return -1;
    }

    if (a.completedAt && b.completedAt) {
      if (a.completedAt !== b.completedAt)
        return a.completedAt < b.completedAt ? 1 : -1;
      if (a.completedSeq !== b.completedSeq)
        return b.completedSeq - a.completedSeq;
    }
    return compareTaskIds(a.id, b.id);
  });
  return {
    tasks,
    tags: [...new Set(tasks.flatMap((task) => task.tags))].sort(),
  };
}

function publicWaitView(raw, task, gateScope) {
  const view = taskWaitView(raw, task, gateScope);
  const stage = (id) => (id == null ? null : identifier(id, STAGE_ID_RE));
  const safe = ({
    kind,
    taskId: id,
    at,
    target,
    resolution,
    reasonCode,
    role,
    proposalId: proposal,
    andonSeq,
    basisCid,
    action,
  }) => ({
    kind,
    taskId: taskId(id),
    at: stage(at),
    target: target
      ? { taskId: taskId(target.taskId), stageId: stage(target.stageId) }
      : null,
    resolution,
    reasonCode,
    role: role == null ? null : identifier(role, ROLE_ID_RE),
    proposalId: proposalId(proposal),
    andonSeq: proposalId(andonSeq),
    basisCid: publicBasis(basisCid),
    action: action == null ? null : identifier(action, /^(propose|review)$/u),
    nextStep: publicGateGuidance.get(kind) ?? null,
  });
  return {
    status: view.status,
    waitModel: view.waitModel,
    blocked: view.blocked,
    gateScope: view.gateScope,
    parentId: view.parentId === null ? null : taskId(view.parentId),
    dependsOn: view.dependsOn.map(taskId),
    dependencies: view.dependencies.map(
      ({
        at,
        taskId: id,
        stageId,
        satisfied,
        scope,
        reasonCode,
        targetStatus,
      }) => ({
        at: stage(at),
        taskId: taskId(id),
        stageId: stage(stageId),
        satisfied,
        scope,
        reasonCode,
        targetStatus,
      }),
    ),
    blockers: view.blockers.map(safe),
    gates: view.gates.map(safe),
  };
}

const gateMessages = new Map([
  ["dependency", "依赖目标不可达"],
  ["user-approval", "等待用户审批"],
  ["andon", "工位已拉响安灯"],
  ["dispatch-stalled", "派发停滞"],
  ["child-awaiting-activation", "等待激活子任务"],
  ["missing-role-model", "缺少角色模型绑定"],
  ["max-rejections", "拒绝次数达到上限"],
  ["no-active-tasks", "等待激活任务"],
]);

const recoveryGuidance = "核实停线原因，修正受影响的输入或等待环境恢复。";
const publicGateGuidance = new Map([
  ["dependency", "查看前置任务或阶段的状态。"],
  ["user-approval", "核对当前提案并等待用户审批。"],
  ["andon", recoveryGuidance],
  ["dispatch-stalled", recoveryGuidance],
  ["child-awaiting-activation", "核对待激活的子任务。"],
  ["missing-role-model", "核对角色的模型配置。"],
  ["max-rejections", "核对退回原因并修正受影响的输入。"],
]);

export function projectStatusGates(
  raw,
  adapter,
  gateScope = resolveGateScope(adapter),
) {
  const items = new Map();
  function add({
    reason,
    taskId: task,
    stageId,
    proposalId: proposal,
    role,
    andonSeq,
    basisCid,
    action,
    kind,
    target,
    actionable,
  }) {
    const message = gateMessages.get(reason);
    if (!message) throw new Error("Unregistered status gate.");
    const fields = {
      taskId: task == null ? null : taskId(task),
      stageId: stageId == null ? null : identifier(stageId, STAGE_ID_RE),
      proposalId: proposalId(proposal ?? null),
      role: role == null ? null : identifier(role, ROLE_ID_RE),
    };
    const stop =
      andonSeq == null
        ? {}
        : {
            andonSeq: proposalId(andonSeq),
            basisCid: publicBasis(basisCid),
            action: identifier(action, /^(propose|review)$/u),
            kind: identifier(
              kind,
              /^(reported|challenged|invalid-addition|execution-error|dispatch-stalled|mechanical-governance|mechanical-internal)$/u,
            ),
          };
    const id = JSON.stringify([
      reason,
      fields.taskId,
      fields.stageId,
      fields.proposalId,
      fields.role,
      ...(andonSeq == null
        ? [null]
        : [stop.andonSeq, stop.basisCid, stop.action]),
      reason === "missing-role-model" ? adapter : null,
      ...(target
        ? [
            taskId(target.taskId),
            target.stageId == null
              ? null
              : identifier(target.stageId, STAGE_ID_RE),
          ]
        : []),
    ]);
    items.set(id, {
      id,
      reason,
      message,
      ...fields,
      ...stop,
      ...(actionable === false && { actionable }),
    });
  }
  for (const item of projectTaskGates(raw, adapter, gateScope.maxRejections))
    add(item);
  if (!raw.runner.paused) {
    const tasks = [...raw.tasks.values()];
    if (
      tasks.some((task) => task.status === "backlog") &&
      !tasks.some((task) => task.status === "active")
    )
      add({ reason: "no-active-tasks" });
  }
  const needUserItems = [...items.keys()].sort().map((key) => items.get(key));
  return { gateScope, needUserItems };
}

export function pageStatusEvents({ latestSeq, historyId, history }, query) {
  const { afterSeq, limit, historyId: expected } = query;
  const firstAvailableSeq = Math.max(1, latestSeq - HISTORY_WINDOW + 1);
  if (
    (expected !== undefined && expected !== historyId) ||
    afterSeq > latestSeq
  )
    return { status: 409, code: "HISTORY_RESET" };
  if (afterSeq !== undefined && afterSeq < firstAvailableSeq - 1)
    return { status: 410, code: "HISTORY_EXPIRED" };
  const start =
    afterSeq === undefined ? null : afterSeq + 1 - firstAvailableSeq;
  const events =
    start === null
      ? history.slice(-limit)
      : history.slice(start, start + limit);
  const nextAfterSeq = events.at(-1)?.seq ?? afterSeq ?? 0;
  return {
    status: 200,
    page: {
      historyId,
      latestSeq,
      firstAvailableSeq,
      events,
      nextAfterSeq,
      hasMore: nextAfterSeq < latestSeq,
    },
  };
}
