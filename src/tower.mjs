import { isDeepStrictEqual } from "node:util";
import {
  assertMilestoneGraph,
  detectJointDependencyCycle,
  edgeKey,
  sortDependencies,
  wholeTaskDependencies,
} from "./dependency-graph.mjs";
import { makeError } from "./errors.mjs";
import {
  assertMasterTaskPriority,
  DEFAULT_TASK_PRIORITY,
  validateTaskPriority,
} from "./task-priority.mjs";
import { normalizeTaskTags } from "./task-tags.mjs";
import {
  bindTaskParameters,
  effectiveChecks,
  gateSatisfied,
  proposalGatePlan,
} from "./check-contract.mjs";
import { canonicalJson } from "./check-json.mjs";
import { isObjectCid } from "./ipab-store.mjs";
import {
  normalizeMechanicalProposer,
  validateMechanicalPredecessors,
} from "./proposer-contract.mjs";
import {
  applyMechanicalEvent,
  assertProposalSource,
  hasMechanicalConfiguration,
  mechanicalAttempt,
} from "./proposer-state.mjs";
import {
  currentStop,
  indexDirective,
  matchesDirective,
  stageBasis,
  stageDirectives,
  stageRoleDirectives,
} from "./stage-basis.mjs";

export { DISPATCH_FAILURE_THRESHOLD, stageBasis } from "./stage-basis.mjs";
export const EVENT_SCHEMA_VERSION = 2;
export const SNAPSHOT_SCHEMA_VERSION = 5;
const STAGE_RESULT_EVENTS = new Set([
  "stage.proposed",
  "stage.approved",
  "stage.rejected",
]);
const DISPATCH_END_EVENTS = new Set([
  ...STAGE_RESULT_EVENTS,
  "stage.dispatch.failed",
  "stage.andon",
]);
const WAIT_GRAPH_EVENTS = new Set([
  "task.created",
  "task.waits.updated",
  "task.tower.set",
  "task.tower.configured",
  "task.stage.inserted",
]);
const MILESTONE_EVENTS = new Set([
  ...WAIT_GRAPH_EVENTS,
  "task.activated",
  "task.deactivated",
  "task.closed",
  "task.workspace.set",
  "task.stage.approvers.set",
  "task.stage.updated",
  "stage.retried",
  "stage.proposed",
  "stage.approved",
  "stage.rejected",
  "check.finished",
]);

export const KNOWN_EVENT_TYPES = new Set([
  "project.initialized",
  "project.waits.migrated",
  "preset.imported",
  "role.defined",
  "role.retired",
  "role.model.set",
  "template.defined",
  "wiki.updated",
  "task.created",
  "task.priority.set",
  "task.tags.updated",
  "task.dependencies.updated",
  "task.waits.updated",
  "task.tower.set",
  "task.workspace.set",
  "task.activated",
  "task.deactivated",
  "task.closed",
  "task.tower.configured",
  "task.stage.approvers.set",
  "task.stage.inserted",
  "task.stage.updated",
  "stage.retried",
  "mechanical.enabled",
  "mechanical.started",
  "mechanical.finished",
  "mechanical.revalidated",
  "stage.dispatch.failed",
  "stage.andon",
  "stage.proposed",
  "stage.approved",
  "stage.rejected",
  "check.started",
  "check.recorded",
  "check.finished",
  "check.authorizationLost",
  "directive.added",
  "directive.retired",
  "runner.paused",
  "runner.concurrency.set",
  "runner.resumed",
]);

export function isTerminalStatus(status) {
  return status === "completed" || status === "closed";
}

export function assertTaskNotClosed(task) {
  if (task?.status === "closed") {
    throw makeError(
      "INVALID_STATE",
      `Task ${task.id} is closed and cannot be reopened or changed.`,
    );
  }
}

export function isCanonicalTaskId(value) {
  return typeof value === "string" && /^[1-9][0-9]*$/.test(value);
}

export function validateTaskPriorityChange(state, actor, { taskId, priority }) {
  assertMasterTaskPriority(actor);
  if (!isCanonicalTaskId(taskId)) {
    throw makeError(
      "INVALID_ARGUMENT",
      "set-task-priority requires --task <id> (a positive integer).",
    );
  }
  const task = state.tasks.get(taskId);
  if (!task) throw makeError("TASK_NOT_FOUND", `Unknown task "${taskId}".`);
  if (task.status !== "backlog" && task.status !== "active") {
    throw makeError(
      "INVALID_STATE",
      `Task ${taskId} is "${task.status}"; only backlog or active tasks can change priority.`,
    );
  }
  validateTaskPriority(priority);
  return task;
}

export function getIncompleteDependencies(state, task) {
  return (task.dependsOn ?? [])
    .map(String)
    .filter((id) => !isTerminalStatus(state.tasks.get(id)?.status));
}

function milestoneSatisfied(raw, { taskId, stageId }) {
  const target = raw.tasks.get(taskId);
  return stageId === null
    ? isTerminalStatus(target?.status)
    : isStageConsensusValid(
        target,
        target?.tower?.stages.findIndex((stage) => stage.stageId === stageId),
      );
}

export function evaluateDependencies(raw, task) {
  const stages = task.tower?.stages ?? [];
  const current = currentStageIndex(task);
  return (task.dependencies ?? wholeTaskDependencies(task.dependsOn)).map(
    (edge) => {
      const target = raw.tasks.get(edge.taskId);
      const index = stages.findIndex((stage) => stage.stageId === edge.at);
      const satisfied = milestoneSatisfied(raw, edge);
      return {
        ...edge,
        scope: isTerminalStatus(task.status)
          ? "terminal"
          : edge.at === null || index === current
            ? "current"
            : current === -1 || index < current
              ? "passed"
              : "future",
        satisfied,
        reasonCode: satisfied
          ? null
          : !target
            ? "missing-target"
            : target.status === "closed"
              ? "closed-without-consensus"
              : edge.stageId === null
                ? "await-terminal"
                : "await-consensus",
        targetStatus: target?.status ?? null,
      };
    },
  );
}

function unmetAt(raw, task, at) {
  return task.dependencies.filter(
    (edge) =>
      (edge.at === null || edge.at === at) && !milestoneSatisfied(raw, edge),
  );
}

export function assertStageDependencies(raw, task, at, dispatch = false) {
  if (raw.waitModel !== 2) return;
  const dependencies = unmetAt(raw, task, at);
  if (dependencies.length) {
    throw makeError(
      dispatch ? "STALE_DISPATCH" : "DEPENDENCY_UNSATISFIED",
      `Task ${task.id}:${at} is waiting for ${dependencies
        .map(({ taskId, stageId }) =>
          stageId ? `${taskId}:${stageId}` : taskId,
        )
        .join(", ")}.`,
      { taskId: task.id, at, dependencies },
    );
  }
}

function assertCanonicalEdges(dependencies) {
  if (
    !Array.isArray(dependencies) ||
    !dependencies.every(
      (edge) =>
        edge &&
        isCanonicalTaskId(edge.taskId) &&
        [edge.at, edge.stageId].every(
          (id) =>
            id === null ||
            (typeof id === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)),
        ) &&
        (edge.at !== null || edge.stageId === null),
    ) ||
    new Set(dependencies.map(edgeKey)).size !== dependencies.length ||
    sortDependencies(dependencies).some((edge, i) => edge !== dependencies[i])
  ) {
    throw makeError(
      "INVALID_DEPENDENCY",
      "Dependencies must be unique, canonical and sorted.",
    );
  }
}

function setDependencies(task, dependencies) {
  task.dependencies = dependencies.map(({ at, taskId, stageId }) => ({
    at,
    taskId,
    stageId,
  }));
  task.dependsOn = dependencies
    .filter(({ at }) => at === null)
    .map(({ taskId }) => taskId);
}

function indexDependencies(raw, task) {
  for (const edge of task.dependencies) {
    const incoming = raw.waiters.get(edge.taskId) ?? new Map();
    const edges = incoming.get(task.id) ?? [];
    edges.push(edge);
    incoming.set(task.id, edges);
    raw.waiters.set(edge.taskId, incoming);
  }
}

function reindexDependencies(raw) {
  raw.waiters.clear();
  for (const task of raw.tasks.values()) indexDependencies(raw, task);
}

const currentStageId = (task) =>
  task.tower?.stages[currentStageIndex(task)]?.stageId ?? null;

function snapshotWaiters(raw, targetId) {
  const waits = [];
  for (const [taskId, edges] of raw.waiters.get(targetId) ?? []) {
    const task = raw.tasks.get(taskId);
    if (task.status !== "active") continue;
    const at = currentStageId(task);
    waits.push({
      task,
      epoch: task.dispatchEpoch,
      satisfied: edges.filter(
        (edge) =>
          (edge.at === null || edge.at === at) && milestoneSatisfied(raw, edge),
      ),
    });
  }
  return waits;
}

function propagateMilestones(raw, changed, wasTerminal, waits) {
  for (const { task, epoch, satisfied } of waits) {
    if (
      task.status === "active" &&
      task.dispatchEpoch === epoch &&
      satisfied.some((edge) => !milestoneSatisfied(raw, edge))
    ) {
      task.dispatchEpoch = nextDispatchEpoch(task);
    }
  }
  if (wasTerminal || !isTerminalStatus(changed?.status)) return [];
  const queue = [changed.id];
  for (let i = 0; i < queue.length; i += 1) {
    for (const [taskId, edges] of raw.waiters.get(queue[i]) ?? []) {
      const task = raw.tasks.get(taskId);
      if (task.status !== "active" || !edges.some(({ at }) => at === null))
        continue;
      recomputeTaskCompletion(raw, task);
      if (task.status === "completed") queue.push(taskId);
    }
  }
  return queue;
}

export function planDependencyMigration(raw) {
  const diagnostics = [];
  const mappings = [];
  const candidates = new Map();
  const childrenByParent = new Map();
  for (const child of raw.tasks.values()) {
    if (!child.parentId) continue;
    if (!raw.tasks.has(child.parentId)) {
      diagnostics.push({
        taskId: child.id,
        at: null,
        target: { taskId: child.parentId, stageId: null },
        code: "missing-parent",
        remedy: "Recover the missing legacy reference before migrating.",
      });
    } else if (child.blocksParent) {
      const children = childrenByParent.get(child.parentId) ?? [];
      children.push(child);
      childrenByParent.set(child.parentId, children);
    }
  }
  for (const task of raw.tasks.values()) {
    const edges = wholeTaskDependencies([...new Set(task.dependsOn)]);
    if (!isTerminalStatus(task.status)) {
      const index = getEffectiveWaitStageIndex(task);
      const at = task.tower?.stages[index]?.stageId ?? null;
      for (const child of childrenByParent.get(task.id) ?? []) {
        if (
          !at ||
          (isStageConsensusValid(task, index) &&
            !isTerminalStatus(child.status))
        ) {
          diagnostics.push({
            taskId: task.id,
            at,
            target: { taskId: child.id, stageId: null },
            code: at ? "passed-gate-still-waiting" : "missing-gate",
            remedy:
              "Resolve the legacy wait in an isolated copy before migrating.",
          });
        } else {
          edges.push({ at, taskId: child.id, stageId: null });
        }
      }
    }
    if (
      task.status === "active" &&
      !Number.isSafeInteger(task.dispatchEpoch + 1)
    ) {
      diagnostics.push({
        taskId: task.id,
        at: null,
        target: null,
        code: "dispatch-epoch-overflow",
        remedy: "Resolve the invalid dispatch epoch before migrating.",
      });
    }
    const dependencies = sortDependencies(edges);
    candidates.set(task.id, { ...task, dependencies });
    mappings.push({ taskId: task.id, dependencies });
  }
  try {
    assertMilestoneGraph(candidates);
  } catch (error) {
    if (!["INVALID_DEPENDENCY", "DEPENDENCY_CYCLE"].includes(error.code))
      throw error;
    diagnostics.push({
      taskId: error.details?.taskId ?? null,
      at: error.details?.at ?? null,
      target: error.details?.target ?? null,
      code: error.code,
      remedy: error.message,
    });
  }
  mappings.sort((a, b) => compareTaskIds(a.taskId, b.taskId));
  return { mappings, diagnostics };
}

export function requireEditableDependencyTask(state, taskId) {
  if (!isCanonicalTaskId(taskId)) {
    throw new Error("Expected --task <id> with a positive decimal task ID.");
  }
  const task = state.tasks.get(taskId);
  if (!task) throw new Error(`Unknown task "${taskId}".`);
  if (task.status !== "backlog" && task.status !== "active") {
    throw makeError(
      "INVALID_STATE",
      `Task ${taskId} is ${task.status}; terminal task dependencies cannot be changed.`,
    );
  }
  return task;
}

function dependencyCycleError(cycle) {
  return makeError(
    "DEPENDENCY_CYCLE",
    `Joint dependency cycle detected: ${cycle.join(" -> ")}`,
    { cycle },
  );
}

export function assertDependencyTargets(state, taskId, ids) {
  for (const id of ids) {
    if (id === taskId) throw dependencyCycleError([taskId, taskId]);
    if (!state.tasks.has(id))
      throw new Error(`Unknown dependency task "${id}".`);
  }
}

function validateDependencyUpdate(state, actor, { taskId, dependsOn }) {
  if (actor !== "silvermoon") {
    throw new Error("task.dependencies.updated requires the silvermoon actor.");
  }
  const task = requireEditableDependencyTask(state, taskId);
  if (
    !Array.isArray(dependsOn) ||
    ![...dependsOn].every(isCanonicalTaskId) ||
    new Set(dependsOn).size !== dependsOn.length
  ) {
    throw new Error(
      "Expected dependsOn to be an array of unique canonical task IDs.",
    );
  }
  assertDependencyTargets(state, taskId, dependsOn);
  const { cycle } = detectJointDependencyCycle(
    [...state.tasks.values()].map((t) =>
      t === task ? { ...t, dependsOn } : t,
    ),
  );
  if (cycle) {
    const start = cycle.indexOf(taskId);
    throw dependencyCycleError(
      start > 0
        ? [...cycle.slice(start, -1), ...cycle.slice(0, start + 1)]
        : cycle,
    );
  }
  return task;
}

export function parseTaskResolution(spec) {
  if (spec === "wont-fix" || spec === "obsolete") {
    return { resolution: spec, targetTaskId: null };
  }
  if (typeof spec === "string") {
    const [resolution, targetTaskId, ...extra] = spec.split(":");
    if (
      (resolution === "resolved-in" || resolution === "duplicate-to") &&
      isCanonicalTaskId(targetTaskId) &&
      extra.length === 0
    ) {
      return { resolution, targetTaskId };
    }
  }
  throw makeError(
    "INVALID_ARGUMENT",
    "--resolution must be resolved-in:<taskId>, duplicate-to:<taskId>, wont-fix, or obsolete.",
  );
}

function validateTaskClosure(
  state,
  actor,
  { taskId, resolution, targetTaskId, reason },
) {
  const task = state.tasks.get(taskId);
  if (!task) throw makeError("TASK_NOT_FOUND", `Unknown task "${taskId}".`);
  if (task.status !== "backlog" && task.status !== "active") {
    throw makeError(
      "INVALID_STATE",
      `Task ${taskId} is "${task.status}"; only backlog or active tasks can be closed.`,
    );
  }
  if (actor !== "silvermoon") {
    throw makeError("FORBIDDEN", "Only the Master can close a task.");
  }
  if (typeof reason !== "string" || !reason.trim()) {
    throw makeError(
      "INVALID_TEXT_INPUT",
      "close-task requires a non-blank --reason.",
    );
  }
  if (resolution === "wont-fix" || resolution === "obsolete") {
    if (targetTaskId === null) return task;
    throw makeError(
      "INVALID_ARGUMENT",
      `--resolution ${resolution} cannot reference a target task.`,
    );
  }
  if (
    (resolution !== "resolved-in" && resolution !== "duplicate-to") ||
    !isCanonicalTaskId(targetTaskId) ||
    targetTaskId === taskId
  ) {
    throw makeError(
      "INVALID_ARGUMENT",
      "--resolution must reference another task in this project.",
    );
  }
  const target = state.tasks.get(targetTaskId);
  if (!target) {
    throw makeError(
      "INVALID_ARGUMENT",
      `--resolution references unknown task "${targetTaskId}".`,
    );
  }
  if (
    resolution === "resolved-in"
      ? target.status !== "completed"
      : target.status !== "backlog" &&
        target.status !== "active" &&
        target.status !== "completed"
  ) {
    throw makeError(
      "INVALID_ARGUMENT",
      `--resolution ${resolution} cannot reference task ${targetTaskId} in status "${target.status}".`,
    );
  }
  return task;
}

export function compareTaskIds(a, b) {
  const na = Number.parseInt(String(a), 10);
  const nb = Number.parseInt(String(b), 10);
  if (
    Number.isFinite(na) &&
    Number.isFinite(nb) &&
    String(na) === String(a) &&
    String(nb) === String(b)
  ) {
    return na - nb;
  }
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}

function cloneJson(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function validateStoredTags(values) {
  const tags = normalizeTaskTags(values);
  if (
    tags.length !== values.length ||
    tags.some((tag, index) => tag !== values[index])
  ) {
    throw new Error("Stored task tags must be normalized, unique and sorted.");
  }
  return tags;
}

export function changesStageContract(stage, patch) {
  return [
    "label",
    "deliverable",
    "proposer",
    "allowSelfReview",
    "waitForChildren",
    "propose",
    "review",
    "checks",
    "checkSlots",
    "mechanicalProposer",
  ].some(
    (key) =>
      Object.hasOwn(patch, key) &&
      !isDeepStrictEqual(
        stage[key] ??
          (["checks", "checkSlots"].includes(key)
            ? []
            : key === "mechanicalProposer"
              ? null
              : undefined),
        patch[key],
      ),
  );
}

function buildStageStateFromSpec(specStage) {
  return {
    stageId: specStage.id,
    ...(specStage.label !== undefined && { label: specStage.label }),
    deliverable: specStage.deliverable,
    proposer: specStage.proposer,
    approvers: [...(specStage.approvers || [])],
    allowSelfReview: Boolean(specStage.allowSelfReview),
    skipped: Boolean(specStage.skipped),
    ...(specStage.checks ? { checks: cloneJson(specStage.checks) } : {}),
    ...(specStage.checkSlots
      ? { checkSlots: cloneJson(specStage.checkSlots) }
      : {}),
    ...(specStage.mechanicalProposer && {
      mechanicalProposer: cloneJson(specStage.mechanicalProposer),
    }),
    ...(Object.hasOwn(specStage, "waitForChildren") && {
      waitForChildren: Boolean(specStage.waitForChildren),
    }),
    ...(specStage.propose !== undefined && {
      propose: cloneJson(specStage.propose),
    }),
    ...(specStage.review !== undefined && {
      review: cloneJson(specStage.review),
    }),
    contractRevision: 1,
    approvalPolicyRevision: 1,
    currentProposalId: null,
    currentConsensusId: null,
    consensusPolicyRevision: null,
    proposals: [],
    reviews: [],
  };
}

function buildTowerFromPayload(towerSpec, origin, assetReferences) {
  if (!towerSpec || !Array.isArray(towerSpec.stages)) return null;
  return {
    origin: cloneJson(origin || { kind: "custom" }),
    ...(towerSpec.parametersSchema
      ? { parametersSchema: cloneJson(towerSpec.parametersSchema) }
      : {}),
    assetReferences: cloneJson(assetReferences || []),
    stages: towerSpec.stages.map((s) => buildStageStateFromSpec(s)),
  };
}

export function getEffectiveWaitStageIndex(task) {
  if (!task?.tower?.stages?.length) return -1;
  const stages = task.tower.stages;
  for (let i = 0; i < stages.length; i += 1) {
    if (!stages[i].skipped && stages[i].waitForChildren) {
      return i;
    }
  }
  // Fallback when no explicit waitForChildren is declared: last active stage
  for (let i = stages.length - 1; i >= 0; i -= 1) {
    if (!stages[i].skipped) {
      return i;
    }
  }
  return -1;
}

export function getNearestActiveUpstreamConsensusId(task, stageIndex) {
  if (!task?.tower?.stages) return null;
  for (let i = stageIndex - 1; i >= 0; i -= 1) {
    const prev = task.tower.stages[i];
    if (!prev.skipped) {
      return prev.currentConsensusId ?? null;
    }
  }
  return null;
}

export function isStageConsensusValid(task, stageIndex) {
  const stage = task?.tower?.stages?.[stageIndex];
  if (!stage || stage.skipped) return false;
  if (stage.currentProposalId === null || stage.currentConsensusId === null) {
    return false;
  }
  const proposal = stage.proposals.find(
    (p) => p.proposalId === stage.currentProposalId,
  );
  if (!proposal) return false;
  if (!gateSatisfied(task, stageIndex, proposal)) return false;
  if (proposal.contractRevision !== stage.contractRevision) return false;
  const expectedUpstream = getNearestActiveUpstreamConsensusId(
    task,
    stageIndex,
  );
  if (proposal.upstreamConsensusId !== expectedUpstream) return false;
  if (stage.consensusPolicyRevision !== stage.approvalPolicyRevision) {
    return false;
  }
  const proposalReviews = stage.reviews.filter(
    (r) => r.proposalId === proposal.proposalId,
  );
  if (proposalReviews.some((r) => r.decision === "rejected")) {
    return false;
  }
  for (const approver of stage.approvers) {
    const approved = proposalReviews.some(
      (r) => r.approver === approver && r.decision === "approved",
    );
    if (!approved) return false;
  }
  return true;
}

function clearDispatchBlock(task, matches = () => true) {
  for (const key of ["dispatchFailure", "andon"]) {
    if (task[key] && matches(task[key].stageId)) delete task[key];
  }
}

function invalidateStagesFrom(
  task,
  startIndex,
  { advanceEpoch = true, previousIndex = currentStageIndex(task) } = {},
) {
  if (!task?.tower?.stages) return;
  const revoke =
    (previousIndex >= 0 && startIndex <= previousIndex) ||
    (task.status === "completed" && startIndex < task.tower.stages.length);
  for (let i = startIndex; i < task.tower.stages.length; i += 1) {
    const s = task.tower.stages[i];
    clearDispatchBlock(task, (id) => id === s.stageId);
    s.currentProposalId = null;
    s.currentConsensusId = null;
    s.consensusPolicyRevision = null;
    delete s.mechanicalCycle;
    delete s.frozenDirectiveIds;
    s.rejectionReviewOffset = s.reviews.length;
    s.rejectionProposalOffset = s.proposals.length;
  }
  if (advanceEpoch && revoke) task.dispatchEpoch = nextDispatchEpoch(task);
}

export function currentStageIndex(task) {
  return (
    task?.tower?.stages.findIndex(
      (stage, i) => !stage.skipped && !isStageConsensusValid(task, i),
    ) ?? -1
  );
}

export function currentWorkerAction(task, stageIndex, role) {
  if (
    task?.status !== "active" ||
    stageIndex < 0 ||
    stageIndex !== currentStageIndex(task) ||
    role === "user"
  )
    return null;
  const stage = task.tower.stages[stageIndex];
  const status = deriveStageStatus(task, stageIndex);
  if (status === "pending" || status === "rejected") {
    return role === stage.proposer ? "propose" : null;
  }
  if (
    status === "proposed" &&
    stage.approvers.includes(role) &&
    !stage.reviews.some(
      (r) =>
        r.proposalId === stage.currentProposalId &&
        r.approver === role &&
        r.decision === "approved",
    )
  )
    return "review";
  return null;
}

export function validateStageReason(reason) {
  if (
    typeof reason !== "string" ||
    !reason.isWellFormed() ||
    !reason.trim() ||
    Buffer.byteLength(reason, "utf8") > 4096
  ) {
    throw makeError(
      "INVALID_TEXT_INPUT",
      "--reason must contain non-blank UTF-8 text (at most 4096 bytes).",
    );
  }
}

export function basisChangeIndex(raw, task, stageId, { retry = false } = {}) {
  const index =
    task?.tower?.stages.findIndex((s) => s.stageId === stageId) ?? -1;
  if (!task) throw makeError("TASK_NOT_FOUND", "Unknown task.");
  if (index < 0)
    throw makeError("INVALID_STAGE", `Unknown stage "${stageId}".`);
  const stage = task.tower.stages[index];
  const current = currentStageIndex(task);
  if (
    (task.status !== "active" && task.status !== "completed") ||
    stage.skipped ||
    !(
      isStageConsensusValid(task, index) ||
      (index === current &&
        (!retry ||
          stage.currentProposalId !== null ||
          currentStop(raw, task, index) ||
          mechanicalAttempt(task, stageBasis(raw, task, index))))
    )
  ) {
    throw makeError(
      "INVALID_STATE",
      `Task ${task.id} stage "${stageId}" has no eligible work or consensus to recompute.`,
    );
  }
  return index;
}

function isUnconsumedDispatch(state, dispatchId) {
  return (
    typeof dispatchId === "string" &&
    dispatchId.trim().length > 0 &&
    !state.consumedDispatchIds.has(dispatchId)
  );
}

function applyDispatchBlock(state, ev, p) {
  const task = state.tasks.get(p.taskId);
  const idx = currentStageIndex(task);
  const stage = task?.tower?.stages[idx];
  const failed = ev.type === "stage.dispatch.failed";
  const attempts = task?.dispatchFailure;
  if (
    !isCanonicalTaskId(p.taskId) ||
    !stage ||
    stage.stageId !== p.stageId ||
    !state.roles.has(p.role) ||
    !["propose", "review"].includes(p.action) ||
    currentWorkerAction(task, idx, p.role) !== p.action ||
    currentStop(state, task, idx) ||
    p.basisCid !== stageBasis(state, task, idx) ||
    task.dispatchEpoch !== p.dispatchEpoch ||
    stage.currentProposalId !== p.proposalId ||
    !isUnconsumedDispatch(state, p.dispatchId) ||
    ev.actor !== (failed ? "silvermoon" : p.role) ||
    (state.waitModel === 2
      ? unmetAt(state, task, p.stageId).length > 0
      : (idx === getEffectiveWaitStageIndex(task) &&
          !areAllBlockingChildrenTerminal(state, task.id)) ||
        getIncompleteDependencies(state, task).length > 0)
  ) {
    throw makeError(
      "STALE_DISPATCH",
      "Cannot record a block or failure for this dispatch.",
    );
  }
  if (failed) {
    if (
      !["blocked", "failed"].includes(p.outcome) ||
      !(p.exitCode === null || Number.isSafeInteger(p.exitCode)) ||
      !(
        p.signal === null ||
        (typeof p.signal === "string" && /^SIG[A-Z0-9]+$/.test(p.signal))
      )
    ) {
      throw makeError("INVALID_STATE", "Invalid dispatch failure outcome.");
    }
    const count =
      (attempts?.stageId === p.stageId &&
      attempts.action === p.action &&
      attempts.basisCid === p.basisCid
        ? attempts.count
        : 0) + 1;
    task.dispatchFailure = { ...p, count, seq: ev.seq };
  } else {
    validateStageReason(p.reason);
    if (
      !["reported", "challenged", "invalid-addition"].includes(p.kind) ||
      Object.hasOwn(p, "targetStageId") ||
      (p.kind === "challenged" &&
        (p.action !== "propose" ||
          !effectiveChecks(task, idx).some(({ key }) => key === p.checkKey)))
    )
      throw makeError("INVALID_STATE", "Invalid Andon report.");
    delete task.dispatchFailure;
    task.andon = {
      stageId: p.stageId,
      action: p.action,
      role: p.role,
      dispatchId: p.dispatchId,
      seq: ev.seq,
      source: "andon",
      basisCid: p.basisCid,
      proposalId: p.proposalId,
      reason: p.reason,
      ...(p.kind ? { kind: p.kind } : {}),
      ...(p.checkKey ? { checkKey: p.checkKey } : {}),
    };
  }
}

export function getBlockingChildren(rawState, taskId) {
  const children = [];
  for (const t of rawState.tasks.values()) {
    if (t.parentId === taskId && t.blocksParent) {
      children.push(t);
    }
  }
  children.sort((a, b) => compareTaskIds(a.id, b.id));
  return children;
}

function areAllBlockingChildrenTerminal(rawState, taskId) {
  for (const child of getBlockingChildren(rawState, taskId)) {
    if (!isTerminalStatus(child.status)) return false;
  }
  return true;
}

function recomputeTaskCompletion(rawState, task) {
  if (task.status === "backlog" || task.status === "closed" || !task.tower) {
    return;
  }
  const stages = task.tower.stages;
  let hasActive = false;
  let allConsensus = true;
  for (let i = 0; i < stages.length; i += 1) {
    if (stages[i].skipped) continue;
    hasActive = true;
    if (!isStageConsensusValid(task, i)) {
      allConsensus = false;
      break;
    }
  }
  if (
    hasActive &&
    allConsensus &&
    (rawState.waitModel === 2
      ? task.status === "completed" ||
        unmetAt(rawState, task, null).length === 0
      : areAllBlockingChildrenTerminal(rawState, task.id))
  ) {
    task.status = "completed";
  } else if (task.status === "completed") {
    task.status = "active";
  }
}

function nextDispatchEpoch(task) {
  if (
    !Number.isSafeInteger(task.dispatchEpoch) ||
    task.dispatchEpoch < 1 ||
    task.dispatchEpoch >= Number.MAX_SAFE_INTEGER
  ) {
    throw makeError(
      "INVALID_STATE",
      `Cannot increment dispatchEpoch for task ${task.id}.`,
    );
  }
  return task.dispatchEpoch + 1;
}

export function* blockingAncestors(rawState, childTask) {
  if (rawState.waitModel === 2) return;
  let cur = childTask;
  const visited = new Set([cur.id]);
  while (cur && cur.parentId && cur.blocksParent) {
    const parent = rawState.tasks.get(cur.parentId);
    if (!parent || parent.status === "closed" || visited.has(parent.id)) break;
    visited.add(parent.id);
    yield parent;
    cur = parent;
  }
}

/**
 * Invalidate outstanding ancestor dispatches. When a child starts blocking,
 * also invalidate gate consensus and reopen completed ancestors.
 */
function propagateBlockingChildChange(rawState, childTask, { invalidateGate }) {
  for (const parent of blockingAncestors(rawState, childTask)) {
    parent.dispatchEpoch = nextDispatchEpoch(parent);
    if (invalidateGate && parent.tower) {
      const gateIdx = getEffectiveWaitStageIndex(parent);
      if (gateIdx >= 0) {
        invalidateStagesFrom(parent, gateIdx, { advanceEpoch: false });
      }
      if (parent.status === "completed") {
        parent.status = "active";
      }
    }
  }
}

/**
 * Unified completion recomputation + ancestor propagation helper.
 * Ensures EVERY event branch that can enter or leave `completed` propagates
 * `dispatchEpoch` (and gate invalidation on reopen) consistently up the ancestor chain.
 */
function finalizeTaskStateTransition(rawState, task, wasCompleted) {
  recomputeTaskCompletion(rawState, task);
  if (rawState.waitModel === 2) return;
  const isCompletedNow = task.status === "completed";
  if (task.parentId && task.blocksParent) {
    if (wasCompleted && !isCompletedNow) {
      propagateBlockingChildChange(rawState, task, { invalidateGate: true });
    } else if (!wasCompleted && isCompletedNow) {
      propagateBlockingChildChange(rawState, task, { invalidateGate: false });
    }
  }
}

function applyDirectiveBasisChange(raw, directive, ts) {
  const tasks =
    directive.scope === "project"
      ? raw.tasks.values()
      : [raw.tasks.get(directive.taskId)];
  for (const task of tasks) {
    if (!task?.tower || task.status === "closed") continue;
    const current = currentStageIndex(task);
    const index =
      directive.stageId == null
        ? current
        : task.tower.stages.findIndex(
            ({ stageId }) => stageId === directive.stageId,
          );
    const stage = task.tower.stages[index];
    if (
      !stage ||
      stage.skipped ||
      (index !== current && !isStageConsensusValid(task, index)) ||
      ![stage.proposer, ...stage.approvers].some(
        (role) =>
          role !== "user" &&
          matchesDirective(directive, task.id, stage.stageId, role),
      )
    )
      continue;
    const wasCompleted = task.status === "completed";
    invalidateStagesFrom(task, index);
    finalizeTaskStateTransition(raw, task, wasCompleted);
    task.updatedAt = ts;
  }
}

/**
 * Check if a topology mutation migrated the effective `waitForChildren` gate stage.
 * If the effective gate changed and the task has incomplete blocking children OR the new gate
 * already holds a proposal/consensus (e.g. gate migrated backward onto an already-approved stage),
 * irreversibly invalidate from the new gate index onward so the task cannot stall.
 */
function handleGateMigration(
  rawState,
  task,
  prevGateStageId,
  earliestAffected,
) {
  if (rawState.waitModel === 2) return earliestAffected;
  const nextGateIdx = getEffectiveWaitStageIndex(task);
  const nextGateStageId =
    nextGateIdx >= 0 ? task.tower.stages[nextGateIdx].stageId : null;
  if (nextGateStageId !== prevGateStageId && nextGateIdx >= 0) {
    const newGateStage = task.tower.stages[nextGateIdx];
    const hasIncompleteChildren = !areAllBlockingChildrenTerminal(
      rawState,
      task.id,
    );
    if (
      hasIncompleteChildren ||
      newGateStage.currentProposalId !== null ||
      newGateStage.currentConsensusId !== null
    ) {
      return Math.min(earliestAffected, nextGateIdx);
    }
  }
  return earliestAffected;
}

function recordDirectiveAck(rawState, taskId, stageId, role, ackDirectiveSeq) {
  if (
    !taskId ||
    !role ||
    !Number.isInteger(ackDirectiveSeq) ||
    ackDirectiveSeq <= 0
  ) {
    return;
  }
  const key = `${taskId}:${role}:${stageId}`;
  const prev = rawState.directiveWatermarks.get(key) || 0;
  if (ackDirectiveSeq > prev) {
    rawState.directiveWatermarks.set(key, ackDirectiveSeq);
  }
}

export function getRetirableDirective(state, id) {
  if (
    typeof id !== "string" ||
    id !== id.trim() ||
    !/^dir-[1-9]\d*$/.test(id)
  ) {
    throw makeError(
      "INVALID_DIRECTIVE_ID",
      "Specify one directive ID as --id <dir-N>.",
    );
  }
  const directive = state.directives.get(id);
  if (!directive) {
    throw makeError("DIRECTIVE_NOT_FOUND", `Unknown directive "${id}".`);
  }
  if (directive.role || !["project", "task"].includes(directive.scope)) {
    throw makeError(
      "UNSUPPORTED_DIRECTIVE_TARGET",
      `Directive "${id}" is not an untargeted project or task directive.`,
    );
  }
  if (directive.retiredSeq != null) {
    throw makeError(
      "DIRECTIVE_ALREADY_RETIRED",
      `Directive "${id}" is already retired.`,
    );
  }
  return directive;
}

function validateDirectiveRetirement(
  rawState,
  { actor, seq },
  { id, addedSeq },
) {
  if (actor !== "silvermoon") {
    throw makeError("FORBIDDEN", "Only the Master can retire a directive.");
  }
  const directive = getRetirableDirective(rawState, id);
  if (
    addedSeq !== directive.seq ||
    !Number.isSafeInteger(seq) ||
    seq <= directive.seq
  ) {
    throw makeError(
      "INVALID_DIRECTIVE_RETIREMENT",
      `Invalid retirement sequence or addedSeq for directive "${id}".`,
    );
  }
  return directive;
}

export function createEmptyRawState() {
  return {
    project: null,
    waitModel: 1,
    waiters: new Map(),
    presets: new Map(),
    roles: new Map(),
    roleModels: {},
    templates: new Map(),
    consensusHistory: new Map(),
    wiki: { cid: null, updatedAt: null, updatedBy: null, summary: null },
    tasks: new Map(),
    consumedDispatchIds: new Set(),
    directives: new Map(),
    directiveIndex: new Map(),
    directiveWatermarks: new Map(),
    runner: {
      paused: false,
      reason: null,
      updatedAt: null,
      concurrencySetting: null,
    },
    nextTaskSeq: 1,
    latestSeq: 0,
    eventCount: 0,
  };
}

export function assertAndonEventVersion(ev) {
  if (
    ev.eventSchemaVersion !== EVENT_SCHEMA_VERSION ||
    ["stage.blocked", "task.stage.reopened"].includes(ev.type)
  ) {
    const type =
      KNOWN_EVENT_TYPES.has(ev.type) ||
      ["stage.blocked", "task.stage.reopened"].includes(ev.type)
        ? ev.type
        : "unknown";
    const version =
      ev.eventSchemaVersion == null
        ? "missing"
        : Number.isSafeInteger(ev.eventSchemaVersion)
          ? ev.eventSchemaVersion
          : "invalid";
    throw makeError(
      "ANDON_LEDGER_INCOMPATIBLE",
      `Incompatible event at seq=${Number.isSafeInteger(ev.seq) ? ev.seq : "invalid"}, type=${type}, version=${version} (expected ${EVENT_SCHEMA_VERSION}). Use the original release offline to back up this project, then rebuild in an independent new project.`,
    );
  }
}

function validateStageResult(raw, task, ev, p) {
  assertTaskNotClosed(task);
  const index = currentStageIndex(task);
  const stage = task?.tower?.stages[index];
  if (
    task?.status !== "active" ||
    !stage ||
    stage.stageId !== p.stageId ||
    currentStop(raw, task, index) ||
    p.basisCid !== stageBasis(raw, task, index)
  )
    throw makeError(
      "STALE_DISPATCH",
      "Stage result does not match the current basis.",
    );
  const status = deriveStageStatus(task, index);
  const upstream = getNearestActiveUpstreamConsensusId(task, index);
  if (ev.type === "stage.proposed") {
    if (p.proposer !== stage.proposer)
      throw makeError("FORBIDDEN", "Invalid stage proposer.");
    assertProposalSource(raw, task, index, ev, p);
    if (
      !["pending", "rejected"].includes(status) ||
      p.contractRevision !== stage.contractRevision ||
      p.upstreamConsensusId !== upstream
    )
      throw makeError(
        "STALE_DISPATCH",
        "Proposal does not match current work.",
      );
  } else {
    const human = p.approver === "user";
    if (
      !stage.approvers.includes(p.approver) ||
      (!stage.allowSelfReview && p.approver === stage.proposer) ||
      ev.actor !== (human ? "silvermoon" : p.approver) ||
      (human &&
        (p.dispatchId != null ||
          (ev.type === "stage.approved" &&
            (typeof p.confirmation !== "string" ||
              !p.confirmation.isWellFormed() ||
              !p.confirmation.trim()))))
    )
      throw makeError("FORBIDDEN", "Invalid stage reviewer or confirmation.");
    const proposal = stage.proposals.find(
      ({ proposalId }) => proposalId === stage.currentProposalId,
    );
    if (
      !proposal ||
      proposal.proposalId !== p.proposalId ||
      proposal.basisCid !== p.basisCid ||
      proposal.contractRevision !== stage.contractRevision ||
      proposal.upstreamConsensusId !== upstream
    )
      throw makeError("STALE_DISPATCH", "Review does not match current work.");
    if (!gateSatisfied(task, index, proposal))
      throw makeError("CHECK_GATE_PENDING", "Current gate has not passed.");
    if (
      status !== "proposed" ||
      stage.reviews.some(
        (review) =>
          review.proposalId === p.proposalId && review.approver === p.approver,
      )
    )
      throw makeError(
        "INVALID_STATE",
        "No review is pending for this reviewer.",
      );
    if (
      ev.type === "stage.rejected" &&
      (typeof p.reason !== "string" ||
        !p.reason.isWellFormed() ||
        !p.reason.trim())
    )
      throw makeError("INVALID_TEXT_INPUT", "Rejection requires a reason.");
  }
  const dispatched = p.dispatchId != null;
  const fence = p.dispatchFence;
  if (
    dispatched
      ? !isUnconsumedDispatch(raw, p.dispatchId) ||
        !fence ||
        !raw.roles.has(ev.actor) ||
        fence.roleCid !== raw.roles.get(ev.actor).cid ||
        fence.dispatchEpoch !== task.dispatchEpoch ||
        fence.towerRevision !== task.towerRevision ||
        fence.workspaceRevision !== task.workspaceRevision ||
        fence.contractRevision !== stage.contractRevision ||
        fence.approvalPolicyRevision !== stage.approvalPolicyRevision ||
        fence.expectedProposalId !== stage.currentProposalId
      : Object.hasOwn(p, "dispatchFence")
  )
    throw makeError(
      "STALE_DISPATCH",
      "Stage result dispatch is stale, invalid or consumed.",
    );
  assertStageDependencies(raw, task, stage.stageId, dispatched);
}

export function applyEventToRawState(rawState, ev) {
  if (!ev || typeof ev !== "object") {
    throw new Error("Invalid event object.");
  }
  assertAndonEventVersion(ev);
  if (!KNOWN_EVENT_TYPES.has(ev.type)) {
    throw new Error(`Unknown event type: "${ev.type}" (seq=${ev.seq}).`);
  }

  const p = ev.payload || {};
  if (
    hasMechanicalConfiguration(ev) &&
    (rawState.mechanicalVersion !== 1 || ev.actor !== "silvermoon")
  )
    throw makeError(
      "MECHANICAL_FORMAT",
      "Mechanical proposer configuration requires format version 1 and Master authorization.",
    );
  for (const spec of [
    p.towerSpec,
    ...(p.templates ?? []).map((t) => t.towerSpec),
  ]) {
    if (spec?.stages?.some((s) => s.mechanicalProposer))
      validateMechanicalPredecessors(spec.stages);
  }
  if (
    p.stage &&
    Object.hasOwn(p.stage, "mechanicalProposer") &&
    !(ev.type === "task.stage.updated" && p.stage.mechanicalProposer === null)
  )
    normalizeMechanicalProposer(p.stage.mechanicalProposer);
  const v2 = rawState.waitModel === 2;
  const retiring =
    ev.type === "directive.retired" ? rawState.directives.get(p.id) : null;
  const changedId = String(
    ev.type === "task.created" ? p.id : (retiring?.taskId ?? p.taskId),
  );
  const trackMilestones =
    v2 &&
    (MILESTONE_EVENTS.has(ev.type) ||
      (ev.type === "directive.added" && p.stageId != null) ||
      retiring?.stageId != null);
  const changedBefore = rawState.tasks.get(changedId);
  const wasTerminal = isTerminalStatus(changedBefore?.status);
  const waitersBefore = trackMilestones
    ? snapshotWaiters(rawState, changedId)
    : [];
  if (STAGE_RESULT_EVENTS.has(ev.type))
    validateStageResult(rawState, changedBefore, ev, p);
  if (v2) {
    const specs = [
      ...(p.towerSpec?.stages ?? []),
      ...(p.templates ?? []).flatMap(
        (template) => template.towerSpec?.stages ?? [],
      ),
      ...(p.stage ? [p.stage] : []),
    ];
    if (
      ev.type === "task.dependencies.updated" ||
      ["parentId", "blocksParent", "reopenParent"].some((key) =>
        Object.hasOwn(p, key),
      ) ||
      specs.some((spec) =>
        ["parentId", "blocksParent", "waitForChildren"].some((key) =>
          Object.hasOwn(spec, key),
        ),
      )
    ) {
      throw makeError(
        "LEGACY_WAIT_SYNTAX",
        "Use tags, explicit dependencies (set-task-deps --at), or retry-stage instead of parent/child waits.",
      );
    }
    if (
      ["stage.proposed", "stage.approved", "stage.rejected"].includes(
        ev.type,
      ) &&
      changedBefore
    ) {
      assertStageDependencies(rawState, changedBefore, p.stageId);
    }
  } else if (ev.type === "task.waits.updated") {
    throw makeError(
      "WAIT_MIGRATION_REQUIRED",
      "Migrate legacy task dependencies first.",
    );
  }
  const dependencyTask =
    ev.type === "task.dependencies.updated"
      ? validateDependencyUpdate(rawState, ev.actor, p)
      : null;
  const closingTask =
    ev.type === "task.closed"
      ? validateTaskClosure(rawState, ev.actor, p)
      : null;
  const reprioritizedTask =
    ev.type === "task.priority.set"
      ? validateTaskPriorityChange(rawState, ev.actor, p)
      : null;
  let initialPriority = DEFAULT_TASK_PRIORITY;
  if (ev.type === "task.created" && Object.hasOwn(p, "priority")) {
    assertMasterTaskPriority(ev.actor);
    initialPriority = validateTaskPriority(p.priority);
  }
  const retiringDirective =
    ev.type === "directive.retired"
      ? validateDirectiveRetirement(rawState, ev, p)
      : null;
  if (closingTask) {
    if (closingTask.status === "active") nextDispatchEpoch(closingTask);
    for (const parent of blockingAncestors(rawState, closingTask))
      nextDispatchEpoch(parent);
  } else if (
    ev.type === "task.created" &&
    p.parentId &&
    p.blocksParent !== false
  ) {
    assertTaskNotClosed(rawState.tasks.get(String(p.parentId)));
  } else if (
    ev.type !== "task.tags.updated" &&
    (ev.type.startsWith("task.") || ev.type.startsWith("stage."))
  ) {
    assertTaskNotClosed(rawState.tasks.get(String(p.taskId)));
  }
  switch (ev.type) {
    case "project.initialized": {
      if (
        rawState.project ||
        (Object.hasOwn(p, "waitModel") && p.waitModel !== 2)
      ) {
        throw makeError(
          "INVALID_STATE",
          "Invalid project initialization or wait model.",
        );
      }
      rawState.waitModel = p.waitModel ?? 1;
      rawState.project = {
        slug: p.slug,
        goal: p.goal,
        createdAt: ev.ts,
      };
      if (p.wikiCid) {
        rawState.wiki = {
          cid: p.wikiCid,
          updatedAt: ev.ts,
          updatedBy: ev.actor,
          summary: "Initial project wiki",
        };
      }
      break;
    }

    case "project.waits.migrated": {
      if (
        v2 ||
        !rawState.project ||
        ev.actor !== "silvermoon" ||
        p.version !== 2 ||
        p.fromSeq !== rawState.latestSeq ||
        ev.seq !== p.fromSeq + 1
      ) {
        throw makeError(
          "INVALID_STATE",
          "Invalid or repeated dependency migration boundary.",
        );
      }
      const { mappings, diagnostics } = planDependencyMigration(rawState);
      if (diagnostics.length || !isDeepStrictEqual(mappings, p.mappings)) {
        throw makeError(
          "WAIT_MIGRATION_CONFLICT",
          "The legacy dependency mapping does not match replay.",
          { diagnostics },
        );
      }
      for (const { taskId, dependencies } of mappings) {
        const task = rawState.tasks.get(taskId);
        setDependencies(task, dependencies);
        delete task.parentId;
        delete task.blocksParent;
        for (const stage of task.tower?.stages ?? [])
          delete stage.waitForChildren;
        if (task.status === "active")
          task.dispatchEpoch = nextDispatchEpoch(task);
      }
      rawState.waitModel = 2;
      reindexDependencies(rawState);
      break;
    }

    case "preset.imported": {
      rawState.presets.set(p.id, {
        id: p.id,
        title: p.title || p.id,
        sourceCid: p.sourceCid,
        importedAt: ev.ts,
        roleMappings: cloneJson(p.roleMappings || []),
        templateMappings: cloneJson(p.templateMappings || []),
      });
      for (const r of p.roles || []) {
        rawState.roles.set(r.id, {
          id: r.id,
          title: r.title || r.id,
          summary: r.summary || "",
          modelProfile: r.modelProfile || "balanced",
          cid: r.cid,
          status: "active",
          definedAt: ev.ts,
          retiredAt: null,
        });
      }
      for (const t of p.templates || []) {
        rawState.templates.set(t.id, {
          id: t.id,
          title: t.title || t.id,
          description: t.description || "",
          cid: t.cid,
          workspace: cloneJson(t.workspace || { mode: "none" }),
          towerSpec: cloneJson(t.towerSpec),
          definedAt: ev.ts,
        });
      }
      break;
    }

    case "role.defined": {
      const existing = rawState.roles.get(p.id);
      rawState.roles.set(p.id, {
        id: p.id,
        title: p.title || p.id,
        summary: p.summary || "",
        modelProfile: p.modelProfile || "balanced",
        cid: p.cid,
        status: existing?.status === "retired" ? "active" : "active",
        definedAt: ev.ts,
        retiredAt: null,
      });
      break;
    }

    case "role.retired": {
      const role = rawState.roles.get(p.id);
      if (!role) {
        throw new Error(
          `Cannot retire unknown role "${p.id}" at seq=${ev.seq}.`,
        );
      }
      role.status = "retired";
      role.retiredAt = ev.ts;
      break;
    }

    case "role.model.set": {
      if (!rawState.roleModels[p.harness]) {
        rawState.roleModels[p.harness] = {};
      }
      rawState.roleModels[p.harness][p.role] = {
        model: p.model,
        reason: p.reason || null,
        updatedAt: ev.ts,
        actor: ev.actor,
      };
      break;
    }

    case "template.defined": {
      rawState.templates.set(p.id, {
        id: p.id,
        title: p.title || p.id,
        description: p.description || "",
        cid: p.cid,
        workspace: cloneJson(p.workspace || { mode: "none" }),
        towerSpec: cloneJson(p.towerSpec),
        definedAt: ev.ts,
      });
      break;
    }

    case "wiki.updated": {
      rawState.wiki = {
        cid: p.cid,
        updatedAt: ev.ts,
        updatedBy: ev.actor,
        summary: p.summary || null,
      };
      break;
    }

    case "task.created": {
      const id = String(p.id);
      const numericId = Number.parseInt(id, 10);
      if (Number.isFinite(numericId) && numericId >= rawState.nextTaskSeq) {
        rawState.nextTaskSeq = numericId + 1;
      }
      const tower = p.towerSpec
        ? buildTowerFromPayload(p.towerSpec, p.origin, p.assetReferences)
        : null;
      const task = {
        id,
        title: p.title,
        kind: p.kind || "task",
        priority: initialPriority,
        tags: Object.hasOwn(p, "tags") ? validateStoredTags(p.tags) : [],
        description: p.description || "",
        ...(!v2 && {
          parentId: p.parentId ? String(p.parentId) : null,
          blocksParent: p.parentId ? p.blocksParent !== false : false,
        }),
        dependsOn: Array.isArray(p.dependsOn)
          ? p.dependsOn.map((d) => String(d))
          : [],
        relatedTo: Array.isArray(p.relatedTo)
          ? p.relatedTo.map((r) => String(r))
          : [],
        status: p.status === "active" ? "active" : "backlog",
        tower,
        ...bindTaskParameters(p.towerSpec, p.params),
        towerRevision: tower ? 1 : 0,
        dispatchEpoch: 1,
        workspace: cloneJson(p.workspace || { mode: "none" }),
        workspaceRevision: 1,
        createdAt: ev.ts,
        updatedAt: ev.ts,
      };
      if (v2) {
        if (Object.hasOwn(p, "dependsOn")) {
          throw makeError(
            "LEGACY_WAIT_SYNTAX",
            "New task events must use canonical dependencies.",
          );
        }
        assertCanonicalEdges(p.dependencies);
        if (p.dependencies.some(({ at }) => at !== null)) {
          throw makeError(
            "INVALID_DEPENDENCY",
            "Configure stage dependencies after task creation.",
          );
        }
        setDependencies(task, p.dependencies);
        indexDependencies(rawState, task);
      }
      rawState.tasks.set(id, task);

      if (task.parentId && task.blocksParent) {
        propagateBlockingChildChange(rawState, task, { invalidateGate: true });
      }
      break;
    }

    case "task.priority.set": {
      reprioritizedTask.priority = p.priority;
      reprioritizedTask.updatedAt = ev.ts;
      break;
    }

    case "task.tags.updated": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task) {
        throw new Error(`Unknown task "${p.taskId}" in task.tags.updated.`);
      }
      const add = validateStoredTags(p.add);
      const remove = new Set(validateStoredTags(p.remove));
      if (add.some((tag) => remove.has(tag))) {
        throw new Error("Cannot add and remove the same task tag.");
      }
      task.tags = normalizeTaskTags([
        ...task.tags.filter((tag) => !remove.has(tag)),
        ...add,
      ]);
      task.updatedAt = ev.ts;
      break;
    }

    case "task.dependencies.updated": {
      dependencyTask.dependsOn = [...p.dependsOn];
      dependencyTask.updatedAt = ev.ts;
      break;
    }

    case "task.waits.updated": {
      if (ev.actor !== "silvermoon") {
        throw makeError(
          "FORBIDDEN",
          "Only the Master can edit task dependencies.",
        );
      }
      const task = requireEditableDependencyTask(rawState, p.taskId);
      assertCanonicalEdges(p.dependencies);
      const prior = new Set(task.dependencies.map(edgeKey));
      const at = currentStageId(task);
      let bumpsEpoch = false;
      for (const edge of p.dependencies) {
        if (prior.has(edgeKey(edge))) continue;
        const index = task.tower?.stages.findIndex(
          (stage) => stage.stageId === edge.at,
        );
        if (edge.at !== null && isStageConsensusValid(task, index)) {
          throw makeError(
            "INVALID_DEPENDENCY",
            `Task ${task.id}:${edge.at} already has consensus. Reopen the stage before adding a dependency.`,
          );
        }
        if (
          edge.stageId !== null &&
          rawState.tasks.get(edge.taskId)?.status === "closed" &&
          !milestoneSatisfied(rawState, edge)
        ) {
          throw makeError(
            "INVALID_DEPENDENCY",
            `Task ${edge.taskId} closed without consensus at ${edge.stageId}.`,
          );
        }
        if (edge.at === null || edge.at === at) bumpsEpoch = true;
      }
      for (const { taskId } of task.dependencies) {
        const incoming = rawState.waiters.get(taskId);
        incoming?.delete(task.id);
        if (incoming?.size === 0) rawState.waiters.delete(taskId);
      }
      setDependencies(task, p.dependencies);
      indexDependencies(rawState, task);
      if (bumpsEpoch && task.status === "active")
        task.dispatchEpoch = nextDispatchEpoch(task);
      recomputeTaskCompletion(rawState, task);
      task.updatedAt = ev.ts;
      break;
    }

    case "task.tower.set": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task) {
        throw new Error(`Unknown task "${p.taskId}" in task.tower.set.`);
      }
      const binding = bindTaskParameters(p.towerSpec, p.params);
      if (
        task.paramsDigest !== undefined &&
        binding.paramsDigest !== task.paramsDigest
      )
        throw makeError(
          "CHECK_PARAMS_FROZEN",
          "Already-bound task parameters cannot be changed.",
        );
      task.tower = buildTowerFromPayload(
        p.towerSpec,
        p.origin,
        p.assetReferences,
      );
      Object.assign(task, binding);
      clearDispatchBlock(task);
      task.towerRevision += 1;
      task.updatedAt = ev.ts;
      break;
    }

    case "task.workspace.set": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task) {
        throw new Error(`Unknown task "${p.taskId}" in task.workspace.set.`);
      }
      task.workspace = cloneJson(p.workspace);
      task.workspaceRevision += 1;
      const gated =
        task.tower?.stages.findIndex((stage) =>
          stage.proposals.some(
            (proposal) =>
              proposal.proposalId === stage.currentProposalId &&
              proposal.gatePlan,
          ),
        ) ?? -1;
      if (gated !== -1) {
        const block = v2 ? task.andon : null;
        const failure = v2 ? task.dispatchFailure : null;
        invalidateStagesFrom(task, gated);
        if (block) task.andon = block;
        if (failure) task.dispatchFailure = failure;
        finalizeTaskStateTransition(
          rawState,
          task,
          task.status === "completed",
        );
      }
      task.updatedAt = ev.ts;
      break;
    }

    case "task.activated": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task) {
        throw new Error(`Unknown task "${p.taskId}" in task.activated.`);
      }
      const wasCompleted = task.status === "completed";
      task.status = "active";
      finalizeTaskStateTransition(rawState, task, wasCompleted);
      task.updatedAt = ev.ts;
      break;
    }

    case "task.deactivated": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task) {
        throw new Error(`Unknown task "${p.taskId}" in task.deactivated.`);
      }
      const wasCompleted = task.status === "completed";
      task.status = "backlog";
      task.dispatchEpoch += 1;
      task.updatedAt = ev.ts;
      if (wasCompleted && task.parentId && task.blocksParent) {
        propagateBlockingChildChange(rawState, task, { invalidateGate: true });
      }
      break;
    }

    case "task.closed": {
      if (closingTask.status === "active")
        closingTask.dispatchEpoch = nextDispatchEpoch(closingTask);
      closingTask.status = "closed";
      clearDispatchBlock(closingTask);
      closingTask.closure = {
        resolution: p.resolution,
        targetTaskId: p.targetTaskId,
        reason: p.reason,
        actor: ev.actor,
        seq: ev.seq,
        closedAt: ev.ts,
      };
      closingTask.updatedAt = ev.ts;
      propagateBlockingChildChange(rawState, closingTask, {
        invalidateGate: false,
      });
      break;
    }

    case "task.tower.configured": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task || !task.tower) {
        throw new Error(
          `Unknown task or missing tower "${p.taskId}" in task.tower.configured.`,
        );
      }
      const wasCompleted = task.status === "completed";
      const previousIndex = currentStageIndex(task);
      const prevGateIdx = getEffectiveWaitStageIndex(task);
      const prevGateStageId =
        prevGateIdx >= 0 ? task.tower.stages[prevGateIdx].stageId : null;

      const skipSet = new Set(p.skip || []);
      const enableSet = new Set(p.enable || []);
      let earliestAffected = Infinity;

      for (let i = 0; i < task.tower.stages.length; i += 1) {
        const s = task.tower.stages[i];
        if (skipSet.has(s.stageId) && !s.skipped) {
          s.skipped = true;
          earliestAffected = Math.min(earliestAffected, i);
        } else if (enableSet.has(s.stageId) && s.skipped) {
          s.skipped = false;
          earliestAffected = Math.min(earliestAffected, i);
        }
      }
      if (earliestAffected === Infinity) break;
      task.towerRevision += 1;
      earliestAffected = handleGateMigration(
        rawState,
        task,
        prevGateStageId,
        earliestAffected,
      );
      if (earliestAffected < Infinity) {
        invalidateStagesFrom(task, earliestAffected, { previousIndex });
      }
      if (p.reopen && task.status === "completed") {
        task.status = "active";
      }
      finalizeTaskStateTransition(rawState, task, wasCompleted);
      task.updatedAt = ev.ts;
      break;
    }

    case "task.stage.approvers.set": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task || !task.tower) {
        throw new Error(
          `Unknown task or missing tower "${p.taskId}" in task.stage.approvers.set.`,
        );
      }
      const idx = task.tower.stages.findIndex((s) => s.stageId === p.stageId);
      if (idx < 0) {
        throw new Error(
          `Unknown stage "${p.stageId}" on task "${p.taskId}" in task.stage.approvers.set.`,
        );
      }
      const wasCompleted = task.status === "completed";
      const stage = task.tower.stages[idx];
      if (
        isDeepStrictEqual([...stage.approvers].sort(), [...p.approvers].sort())
      )
        break;
      stage.approvers = [...(p.approvers || [])];
      stage.approvalPolicyRevision += 1;
      task.towerRevision += 1;
      invalidateStagesFrom(task, idx);

      if (p.reopen && task.status === "completed") {
        task.status = "active";
      }
      finalizeTaskStateTransition(rawState, task, wasCompleted);
      task.updatedAt = ev.ts;
      break;
    }

    case "task.stage.inserted": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task || !task.tower) {
        throw new Error(
          `Unknown task or missing tower "${p.taskId}" in task.stage.inserted.`,
        );
      }
      const wasCompleted = task.status === "completed";
      const previousIndex = currentStageIndex(task);
      const prevGateIdx = getEffectiveWaitStageIndex(task);
      const prevGateStageId =
        prevGateIdx >= 0 ? task.tower.stages[prevGateIdx].stageId : null;

      const newStage = buildStageStateFromSpec(p.stage);
      const insertIdx = Math.max(
        0,
        Math.min(p.index ?? task.tower.stages.length, task.tower.stages.length),
      );
      task.tower.stages.splice(insertIdx, 0, newStage);
      if (Array.isArray(p.assetReferences) && p.assetReferences.length > 0) {
        const existing = new Set(
          task.tower.assetReferences.map((a) => `${a.sourceCid}:${a.path}`),
        );
        for (const ref of p.assetReferences) {
          const key = `${ref.sourceCid}:${ref.path}`;
          if (!existing.has(key)) {
            existing.add(key);
            task.tower.assetReferences.push(cloneJson(ref));
          }
        }
      }
      task.towerRevision += 1;
      let earliestAffected = !newStage.skipped ? insertIdx : Infinity;
      earliestAffected = handleGateMigration(
        rawState,
        task,
        prevGateStageId,
        earliestAffected,
      );
      if (earliestAffected < Infinity) {
        invalidateStagesFrom(task, earliestAffected, { previousIndex });
      }
      if (p.reopen && task.status === "completed") {
        task.status = "active";
      }
      finalizeTaskStateTransition(rawState, task, wasCompleted);
      task.updatedAt = ev.ts;
      break;
    }

    case "task.stage.updated": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task || !task.tower) {
        throw new Error(
          `Unknown task or missing tower "${p.taskId}" in task.stage.updated.`,
        );
      }
      const idx = task.tower.stages.findIndex((s) => s.stageId === p.stageId);
      if (idx < 0) {
        throw new Error(
          `Unknown stage "${p.stageId}" on task "${p.taskId}" in task.stage.updated.`,
        );
      }
      const wasCompleted = task.status === "completed";
      const previousIndex = currentStageIndex(task);
      const prevGateIdx = getEffectiveWaitStageIndex(task);
      const prevGateStageId =
        prevGateIdx >= 0 ? task.tower.stages[prevGateIdx].stageId : null;

      const stage = task.tower.stages[idx];
      const patch = p.stage || {};
      if (p.checkCorrection !== undefined) {
        const correction = p.checkCorrection;
        const plan = proposalGatePlan(task, idx);
        const instance = plan?.checks.find(
          ({ key }) => key === correction?.key,
        );
        if (
          ev.actor !== "silvermoon" ||
          !instance ||
          currentStop(rawState, task, idx)?.source !== "andon" ||
          task.andon?.seq !== correction.andonSeq ||
          task.andon?.basisCid !== correction.basisCid ||
          (task.andon?.checkKey != null &&
            task.andon.checkKey !== correction.key) ||
          plan.gateDigest !== correction.gateDigest ||
          correction.sourceSeq !== instance.source?.seq ||
          correction.sourceConsensusId !== instance.source?.consensusId
        )
          throw makeError(
            "CHECK_CORRECTION_CONFLICT",
            "Check correction is stale.",
          );
        validateStageReason(correction.reason);
      }
      if (!p.checkCorrection && !changesStageContract(stage, patch)) break;
      if (patch.label !== undefined) stage.label = patch.label;
      if (patch.deliverable !== undefined)
        stage.deliverable = patch.deliverable;
      if (patch.proposer !== undefined) stage.proposer = patch.proposer;
      if (patch.allowSelfReview !== undefined) {
        stage.allowSelfReview = Boolean(patch.allowSelfReview);
      }
      if (patch.waitForChildren !== undefined) {
        stage.waitForChildren = Boolean(patch.waitForChildren);
      }
      if (patch.propose !== undefined) stage.propose = cloneJson(patch.propose);
      if (patch.review !== undefined) stage.review = cloneJson(patch.review);
      if (patch.checks !== undefined) stage.checks = cloneJson(patch.checks);
      if (patch.checkSlots !== undefined)
        stage.checkSlots = cloneJson(patch.checkSlots);
      if (patch.mechanicalProposer === null) delete stage.mechanicalProposer;
      else if (patch.mechanicalProposer !== undefined)
        stage.mechanicalProposer = cloneJson(patch.mechanicalProposer);
      if (p.checkCorrection?.sourceSeq !== undefined)
        stage.checkCorrections = [
          ...(stage.checkCorrections ?? []),
          cloneJson(p.checkCorrection),
        ];

      stage.contractRevision += 1;
      task.towerRevision += 1;
      let earliestAffected = idx;
      earliestAffected = handleGateMigration(
        rawState,
        task,
        prevGateStageId,
        earliestAffected,
      );
      invalidateStagesFrom(task, earliestAffected, { previousIndex });

      if (p.reopen && task.status === "completed") {
        task.status = "active";
      }
      finalizeTaskStateTransition(rawState, task, wasCompleted);
      task.updatedAt = ev.ts;
      break;
    }

    case "stage.dispatch.failed":
    case "stage.andon":
      applyDispatchBlock(rawState, ev, p);
      break;

    case "mechanical.enabled":
      if (
        rawState.mechanicalVersion ||
        ev.actor !== "silvermoon" ||
        p.version !== 1 ||
        Object.keys(p).length !== 1
      )
        throw makeError(
          "MECHANICAL_FORMAT",
          "Unsupported or repeated mechanical proposer format marker.",
        );
      rawState.mechanicalVersion = 1;
      break;

    case "mechanical.started":
    case "mechanical.finished":
    case "mechanical.revalidated": {
      const task = rawState.tasks.get(p.taskId);
      const index = currentStageIndex(task);
      applyMechanicalEvent(rawState, ev, task, index, () => {
        if (
          task?.status !== "active" ||
          task.tower.stages[index]?.stageId !== p.stageId ||
          currentStop(rawState, task, index) ||
          !["pending", "rejected"].includes(deriveStageStatus(task, index)) ||
          (ev.type === "mechanical.started" && rawState.runner.paused)
        )
          throw makeError(
            "MECHANICAL_STALE",
            "Mechanical proposer is no longer actionable.",
          );
        assertStageDependencies(rawState, task, p.stageId, true);
      });
      task.updatedAt = ev.ts;
      break;
    }

    case "stage.retried": {
      if (ev.actor !== "silvermoon")
        throw makeError("FORBIDDEN", "Only the Master can retry a stage.");
      validateStageReason(p.reason);
      const task = rawState.tasks.get(p.taskId);
      const index = basisChangeIndex(rawState, task, p.stageId, {
        retry: true,
      });
      if (p.previousBasisCid !== stageBasis(rawState, task, index)) {
        throw makeError(
          "INVALID_STATE",
          "Stage retry basis does not match current state.",
        );
      }
      const wasCompleted = task.status === "completed";
      task.tower.stages[index].retryNonce = ev.seq;
      invalidateStagesFrom(task, index);
      task.status = "active";
      finalizeTaskStateTransition(rawState, task, wasCompleted);
      task.updatedAt = ev.ts;
      break;
    }
    case "stage.proposed": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task || !task.tower) {
        throw new Error(
          `Unknown task or missing tower "${p.taskId}" in stage.proposed.`,
        );
      }
      const idx = task.tower.stages.findIndex((s) => s.stageId === p.stageId);
      if (idx < 0) {
        throw new Error(
          `Unknown stage "${p.stageId}" on task "${p.taskId}" in stage.proposed.`,
        );
      }
      const wasCompleted = task.status === "completed";
      const stage = task.tower.stages[idx];
      const gatePlan = proposalGatePlan(task, idx);
      if (canonicalJson(gatePlan) !== canonicalJson(p.gatePlan ?? null))
        throw makeError(
          "CHECK_GATE_PLAN",
          "Proposal is missing its current gate plan.",
        );
      clearDispatchBlock(task, (id) => id === stage.stageId);
      const proposal = {
        proposalId: ev.seq,
        basisCid: p.basisCid,
        artifactCid: p.artifactCid,
        summary: p.summary || null,
        contractRevision: p.contractRevision,
        upstreamConsensusId: p.upstreamConsensusId,
        dispatchId: p.dispatchId || null,
        proposer: p.proposer,
        source: p.source ?? "llm",
        ...(p.attemptSeq !== undefined && { attemptSeq: p.attemptSeq }),
        ...(p.source === "mechanical" && {
          proposerCid: p.proposerCid,
          authorizationDigest: p.authorizationDigest,
        }),
        seq: ev.seq,
        ts: ev.ts,
        ...(gatePlan ? { gatePlan: cloneJson(gatePlan) } : {}),
        ...(p.appendChecks?.length
          ? { appendChecks: cloneJson(p.appendChecks) }
          : {}),
      };
      if (p.source === "mechanical")
        Object.assign(mechanicalAttempt(task, p.basisCid), {
          outcome: "proposed",
          finishedSeq: ev.seq,
          proposalId: ev.seq,
        });
      stage.proposals.push(proposal);
      stage.currentProposalId = ev.seq;

      if (stage.approvers.length === 0 && !gatePlan) {
        stage.currentConsensusId = ev.seq;
        stage.consensusPolicyRevision = stage.approvalPolicyRevision;
      } else {
        stage.currentConsensusId = null;
        stage.consensusPolicyRevision = null;
      }
      invalidateStagesFrom(task, idx + 1, { advanceEpoch: false });
      recordDirectiveAck(
        rawState,
        task.id,
        stage.stageId,
        proposal.proposer,
        p.ackDirectiveSeq,
      );

      finalizeTaskStateTransition(rawState, task, wasCompleted);
      task.updatedAt = ev.ts;
      break;
    }

    case "stage.approved": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task || !task.tower) {
        throw new Error(
          `Unknown task or missing tower "${p.taskId}" in stage.approved.`,
        );
      }
      const idx = task.tower.stages.findIndex((s) => s.stageId === p.stageId);
      if (idx < 0) {
        throw new Error(
          `Unknown stage "${p.stageId}" on task "${p.taskId}" in stage.approved.`,
        );
      }
      const wasCompleted = task.status === "completed";
      const stage = task.tower.stages[idx];
      const review = {
        proposalId: p.proposalId,
        basisCid: p.basisCid,
        approver: p.approver,
        decision: "approved",
        comment: p.comment || null,
        reason: null,
        actor: ev.actor,
        confirmation: p.confirmation || null,
        dispatchId: p.dispatchId || null,
        seq: ev.seq,
        ts: ev.ts,
        ...(p.appendChecks?.length
          ? { appendChecks: cloneJson(p.appendChecks) }
          : {}),
      };
      stage.reviews.push(review);

      clearDispatchBlock(task, (id) => id === stage.stageId);
      if (
        stage.approvers.every((approver) =>
          stage.reviews.some(
            (r) =>
              r.proposalId === p.proposalId &&
              r.approver === approver &&
              r.decision === "approved",
          ),
        )
      ) {
        stage.currentConsensusId = ev.seq;
        stage.consensusPolicyRevision = stage.approvalPolicyRevision;
        invalidateStagesFrom(task, idx + 1, { advanceEpoch: false });
      }

      recordDirectiveAck(
        rawState,
        task.id,
        stage.stageId,
        p.approver,
        p.ackDirectiveSeq,
      );
      finalizeTaskStateTransition(rawState, task, wasCompleted);
      task.updatedAt = ev.ts;
      break;
    }

    case "stage.rejected": {
      const task = rawState.tasks.get(String(p.taskId));
      if (!task || !task.tower) {
        throw new Error(
          `Unknown task or missing tower "${p.taskId}" in stage.rejected.`,
        );
      }
      const idx = task.tower.stages.findIndex((s) => s.stageId === p.stageId);
      if (idx < 0) {
        throw new Error(
          `Unknown stage "${p.stageId}" on task "${p.taskId}" in stage.rejected.`,
        );
      }
      const wasCompleted = task.status === "completed";
      const stage = task.tower.stages[idx];
      stage.reviews.push({
        proposalId: p.proposalId,
        basisCid: p.basisCid,
        approver: p.approver,
        decision: "rejected",
        comment: null,
        reason: p.reason,
        actor: ev.actor,
        confirmation: p.confirmation || null,
        dispatchId: p.dispatchId || null,
        seq: ev.seq,
        ts: ev.ts,
      });
      clearDispatchBlock(task, (id) => id === stage.stageId);
      stage.currentConsensusId = null;
      stage.consensusPolicyRevision = null;
      invalidateStagesFrom(task, idx + 1, { advanceEpoch: false });
      recordDirectiveAck(
        rawState,
        task.id,
        stage.stageId,
        p.approver,
        p.ackDirectiveSeq,
      );
      finalizeTaskStateTransition(rawState, task, wasCompleted);
      task.updatedAt = ev.ts;
      break;
    }

    case "check.started":
    case "check.recorded":
    case "check.finished":
    case "check.authorizationLost": {
      const task = rawState.tasks.get(String(p.taskId));
      const idx =
        task?.tower?.stages.findIndex((stage) => stage.stageId === p.stageId) ??
        -1;
      const stage = idx < 0 ? null : task.tower.stages[idx];
      const proposal = stage?.proposals.find(
        ({ proposalId }) => proposalId === p.proposalId,
      );
      const check = proposal?.check;
      const plan = proposal?.gatePlan;
      const reject = () => {
        throw makeError("CHECK_EVENT_FENCE", "Invalid or stale check event.");
      };
      if (
        ev.actor !== "silvermoon" ||
        task?.status !== "active" ||
        stage?.currentProposalId !== p.proposalId ||
        !plan ||
        currentStageIndex(task) !== idx ||
        stage.currentConsensusId !== null ||
        currentStop(rawState, task, idx) ||
        p.basisCid !== stageBasis(rawState, task, idx) ||
        p.artifactCid !== proposal.artifactCid ||
        p.upstreamConsensusId !== proposal.upstreamConsensusId ||
        p.contractRevision !== proposal.contractRevision ||
        p.approvalPolicyRevision !== stage.approvalPolicyRevision ||
        p.workspaceRevision !== task.workspaceRevision ||
        p.paramsDigest !== plan.paramsDigest ||
        p.gateDigest !== plan.gateDigest ||
        canonicalJson(plan) !== canonicalJson(proposalGatePlan(task, idx))
      )
        reject();
      assertStageDependencies(rawState, task, stage.stageId);
      if (ev.type === "check.started") {
        if (
          check ||
          typeof p.attemptId !== "string" ||
          !p.attemptId ||
          typeof p.owner !== "string" ||
          !p.owner
        )
          reject();
        proposal.check = {
          attemptId: p.attemptId,
          owner: p.owner,
          startedSeq: ev.seq,
          results: [],
        };
      } else {
        if (check?.attemptId !== p.attemptId) reject();
        if (ev.type === "check.recorded") {
          const instance = plan.checks[p.ordinal];
          if (
            check.decision ||
            !Number.isSafeInteger(p.ordinal) ||
            p.ordinal !== check.results.length ||
            !instance ||
            instance.cid !== p.cid ||
            instance.key !== p.key ||
            !["PASS", "FAIL", "ERROR"].includes(p.decision) ||
            !isObjectCid(p.resultCid) ||
            (p.decision === "ERROR"
              ? p.trustDigest !== null ||
                !/^CHECK_[A-Z0-9_]{1,80}$/u.test(p.code)
              : !/^[0-9a-f]{64}$/u.test(p.trustDigest) || p.code !== undefined)
          )
            reject();
          check.results.push({ ...cloneJson(p), seq: ev.seq });
        } else if (ev.type === "check.finished") {
          const complete = check.results.length === plan.checks.length;
          const sorted = [...check.results].sort(
            (a, b) => a.ordinal - b.ordinal,
          );
          const expected =
            !complete || sorted.some(({ decision }) => decision === "ERROR")
              ? "ERROR"
              : sorted.some(({ decision }) => decision === "FAIL")
                ? "FAIL"
                : "PASS";
          if (
            check.decision ||
            !["PASS", "FAIL", "ERROR"].includes(p.decision) ||
            (p.decision !== "ERROR" && p.decision !== expected) ||
            canonicalJson(p.results) !==
              canonicalJson(sorted.map(({ seq }) => seq))
          )
            reject();
          check.decision = p.decision;
          check.finishedSeq = ev.seq;
          if (p.decision === "PASS" && stage.approvers.length === 0) {
            stage.currentConsensusId = ev.seq;
            stage.consensusPolicyRevision = stage.approvalPolicyRevision;
            invalidateStagesFrom(task, idx + 1);
          }
        } else {
          if (
            check.decision !== "PASS" ||
            check.finishedSeq !== p.finishedSeq ||
            check.authorizationLostSeq !== undefined
          )
            reject();
          check.authorizationLostSeq = ev.seq;
        }
      }
      if (
        ev.type === "check.authorizationLost" ||
        (ev.type === "check.finished" && p.decision === "ERROR")
      ) {
        validateStageReason(p.reason);
        task.andon = {
          stageId: p.stageId,
          action: "propose",
          role: stage.proposer,
          seq: ev.seq,
          source: "andon",
          kind: "execution-error",
          basisCid: p.basisCid,
          proposalId: p.proposalId,
          reason: p.reason,
          ...(p.checkKey ? { checkKey: p.checkKey } : {}),
        };
        task.dispatchEpoch = nextDispatchEpoch(task);
      }
      finalizeTaskStateTransition(rawState, task, false);
      task.updatedAt = ev.ts;
      break;
    }

    case "directive.added": {
      const id = String(p.id || `dir-${ev.seq}`);
      if (id !== `dir-${ev.seq}` || rawState.directives.has(id))
        throw makeError(
          "INVALID_DIRECTIVE_ID",
          "Directive ID does not match the addition event.",
        );
      const directive = {
        id,
        seq: ev.seq,
        scope: p.scope === "project" ? "project" : "task",
        taskId: p.scope === "project" ? null : String(p.taskId),
        stageId: p.stageId ?? null,
        role: p.role ? String(p.role) : null,
        text: String(p.text || ""),
        actor: ev.actor,
        ts: ev.ts,
      };
      if (directive.stageId !== null) {
        if (ev.actor !== "silvermoon" || p.scope !== "task")
          throw makeError(
            "FORBIDDEN",
            "Only Master task directives can target a stage.",
          );
        const task = rawState.tasks.get(directive.taskId);
        const index = basisChangeIndex(rawState, task, directive.stageId);
        const stage = task.tower.stages[index];
        if (
          directive.role &&
          (directive.role === "user" ||
            ![stage.proposer, ...stage.approvers].includes(directive.role))
        )
          throw makeError(
            "INVALID_ROLE",
            "The role does not participate in this stage.",
          );
      }
      rawState.directives.set(id, directive);
      indexDirective(rawState, directive);
      applyDirectiveBasisChange(rawState, directive, ev.ts);
      break;
    }

    case "directive.retired": {
      rawState.directives.set(retiringDirective.id, {
        ...retiringDirective,
        retiredSeq: ev.seq,
      });
      applyDirectiveBasisChange(rawState, retiringDirective, ev.ts);
      break;
    }

    case "runner.paused": {
      rawState.runner = {
        ...rawState.runner,
        paused: true,
        reason: p.reason || null,
        updatedAt: ev.ts,
      };
      break;
    }

    case "runner.resumed": {
      rawState.runner = {
        ...rawState.runner,
        paused: false,
        reason: null,
        updatedAt: ev.ts,
      };
      break;
    }

    case "runner.concurrency.set": {
      if (
        ev.actor !== "silvermoon" ||
        !Number.isSafeInteger(p.concurrency) ||
        p.concurrency < 1 ||
        !Number.isSafeInteger(ev.seq) ||
        ev.seq < 1
      ) {
        throw new Error(
          `Invalid runner.concurrency.set event (seq=${ev.seq}).`,
        );
      }
      rawState.runner.concurrencySetting = {
        value: p.concurrency,
        seq: ev.seq,
      };
      break;
    }

    default:
      throw new Error(`Unhandled event type: "${ev.type}".`);
  }
  if (v2 && WAIT_GRAPH_EVENTS.has(ev.type)) {
    assertMilestoneGraph(rawState.tasks);
    const changed = rawState.tasks.get(changedId);
    if (changed?.dependencies.some((edge) => edge.taskId === changedId)) {
      throw makeError(
        "INVALID_DEPENDENCY",
        "Task dependencies must reference another task; stage order already defines internal waits.",
      );
    }
    if (
      [
        "task.stage.inserted",
        "task.stage.updated",
        "task.tower.configured",
      ].includes(ev.type)
    ) {
      const stages = rawState.tasks.get(changedId)?.tower?.stages;
      if (stages?.some((s) => s.mechanicalProposer))
        validateMechanicalPredecessors(stages);
    }
  }
  const terminalChanges = trackMilestones
    ? propagateMilestones(
        rawState,
        rawState.tasks.get(changedId),
        wasTerminal,
        waitersBefore,
      )
    : [];
  if (
    ev.type === "stage.proposed" ||
    ev.type === "stage.approved" ||
    ev.type === "check.finished" ||
    ev.type === "task.stage.approvers.set"
  ) {
    const taskId = String(p.taskId);
    const stage = rawState.tasks
      .get(taskId)
      ?.tower?.stages.find(({ stageId }) => stageId === p.stageId);
    if (stage?.currentConsensusId === ev.seq) {
      const task = rawState.tasks.get(taskId);
      stage.frozenDirectiveIds = stageDirectives(rawState, task, stage)
        .filter(({ stageId }) => stageId == null)
        .map(({ id }) => id);
      const proposal = stage.proposals.find(
        ({ proposalId }) => proposalId === stage.currentProposalId,
      );
      rawState.consensusHistory.set(ev.seq, {
        taskId,
        stageId: stage.stageId,
        proposalId: proposal.proposalId,
        cid: proposal.artifactCid,
        parentConsensusId: proposal.upstreamConsensusId,
      });
    }
  }
  if (p.dispatchId != null && DISPATCH_END_EVENTS.has(ev.type))
    rawState.consumedDispatchIds.add(p.dispatchId);
  rawState.latestSeq = ev.seq;
  rawState.eventCount += 1;
  return terminalChanges;
}

export function applyEventsToRawState(rawState, events) {
  for (const ev of events) {
    applyEventToRawState(rawState, ev);
  }
  return rawState;
}

export function serializeRawState(rawState) {
  const presets = [...rawState.presets.entries()].sort((a, b) =>
    a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0,
  );
  const roles = [...rawState.roles.entries()].sort((a, b) =>
    a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0,
  );
  const templates = [...rawState.templates.entries()].sort((a, b) =>
    a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0,
  );
  const tasks = [...rawState.tasks.entries()].sort((a, b) =>
    compareTaskIds(a[0], b[0]),
  );
  const directives = [...rawState.directives.values()].sort(
    (a, b) => a.seq - b.seq,
  );
  const directiveWatermarks = [...rawState.directiveWatermarks.entries()].sort(
    (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0),
  );

  return {
    snapshotSchemaVersion: SNAPSHOT_SCHEMA_VERSION,
    seq: rawState.latestSeq,
    eventCount: rawState.eventCount,
    nextTaskSeq: rawState.nextTaskSeq,
    project: cloneJson(rawState.project),
    waitModel: rawState.waitModel,
    ...(rawState.mechanicalVersion && {
      mechanicalVersion: rawState.mechanicalVersion,
    }),
    presets: cloneJson(presets),
    roles: cloneJson(roles),
    roleModels: cloneJson(rawState.roleModels),
    templates: cloneJson(templates),
    ...(rawState.consensusHistory && {
      consensusHistory: cloneJson([...rawState.consensusHistory]),
    }),
    wiki: cloneJson(rawState.wiki),
    tasks: cloneJson(tasks),
    consumedDispatchIds: [...rawState.consumedDispatchIds],
    directives: cloneJson(directives),
    directiveWatermarks: cloneJson(directiveWatermarks),
    runner: cloneJson(rawState.runner),
  };
}

export function deserializeRawState(snapshot) {
  if (!snapshot || snapshot.snapshotSchemaVersion !== SNAPSHOT_SCHEMA_VERSION) {
    return null;
  }
  const raw = createEmptyRawState();
  raw.latestSeq = snapshot.seq || 0;
  raw.eventCount = snapshot.eventCount || 0;
  raw.nextTaskSeq = snapshot.nextTaskSeq || 1;
  raw.project = cloneJson(snapshot.project);
  raw.waitModel = snapshot.waitModel ?? 1;
  if (snapshot.mechanicalVersion !== undefined) {
    if (snapshot.mechanicalVersion !== 1) return null;
    raw.mechanicalVersion = snapshot.mechanicalVersion;
  }
  raw.presets = new Map(cloneJson(snapshot.presets || []));
  raw.roles = new Map(cloneJson(snapshot.roles || []));
  raw.roleModels = cloneJson(snapshot.roleModels || {});
  raw.templates = new Map(cloneJson(snapshot.templates || []));
  raw.consensusHistory = new Map(cloneJson(snapshot.consensusHistory || []));
  raw.wiki = cloneJson(
    snapshot.wiki || {
      cid: null,
      updatedAt: null,
      updatedBy: null,
      summary: null,
    },
  );
  raw.tasks = new Map(cloneJson(snapshot.tasks || []));
  if (!Array.isArray(snapshot.consumedDispatchIds)) return null;
  raw.consumedDispatchIds = new Set(snapshot.consumedDispatchIds);
  for (const task of raw.tasks.values()) {
    task.priority = Object.hasOwn(task, "priority")
      ? validateTaskPriority(task.priority)
      : DEFAULT_TASK_PRIORITY;
    task.tags = Object.hasOwn(task, "tags")
      ? validateStoredTags(task.tags)
      : [];
  }
  if (raw.waitModel === 2) reindexDependencies(raw);
  raw.directives = new Map();
  for (const d of cloneJson(snapshot.directives || [])) {
    raw.directives.set(d.id, d);
    indexDirective(raw, d);
  }
  raw.directiveWatermarks = new Map(
    cloneJson(snapshot.directiveWatermarks || []),
  );
  Object.assign(raw.runner, cloneJson(snapshot.runner ?? {}));
  const setting = raw.runner.concurrencySetting;
  if (
    setting !== null &&
    (!Number.isSafeInteger(setting?.value) ||
      setting.value < 1 ||
      !Number.isSafeInteger(setting.seq) ||
      setting.seq < 1 ||
      setting.seq > raw.latestSeq)
  ) {
    throw new Error("Invalid runner concurrency setting in snapshot.");
  }
  return raw;
}

function scanRelevantDirectives(state, taskId, role, stageId, visit) {
  const taskKey = String(taskId);
  let maxSeq = 0;
  for (const d of stageRoleDirectives(
    state._raw ?? state,
    taskKey,
    stageId,
    role,
  )) {
    if (matchesDirective(d, taskKey, stageId, role, { includeRetired: true })) {
      maxSeq = Math.max(maxSeq, d.seq);
      visit?.(d);
    }
  }
  return maxSeq;
}

export function getMaxRelevantDirectiveSeq(state, taskId, role, stageId) {
  return scanRelevantDirectives(state, taskId, role, stageId);
}

export function getDirectiveDispatchState(state, taskId, role, stageId) {
  const watermark =
    state.directiveWatermarks.get(`${taskId}:${role}:${stageId}`) ?? 0;
  const active = [];
  const directiveWatermarkSeq = scanRelevantDirectives(
    state,
    taskId,
    role,
    stageId,
    (d) => {
      if (d.retiredSeq == null) active.push(d);
    },
  );
  active.sort((a, b) => a.seq - b.seq);
  return {
    directiveWatermarkSeq,
    activeDirectives: active.map((d) => ({
      ...d,
      acknowledged: d.seq <= watermark,
    })),
    pendingDirectives: active.filter((d) => d.seq > watermark),
  };
}

export function getPendingDirectives(state, taskId, role, stageId) {
  return getDirectiveDispatchState(state, taskId, role, stageId)
    .pendingDirectives;
}

export function deriveStageStatus(task, stageIndex) {
  const stage = task.tower.stages[stageIndex];
  if (stage.skipped) return "skipped";
  if (isStageConsensusValid(task, stageIndex)) return "approved";
  if (stage.currentProposalId === null) return "pending";
  const proposal = stage.proposals.find(
    ({ proposalId }) => proposalId === stage.currentProposalId,
  );
  if (proposal?.gatePlan && !gateSatisfied(task, stageIndex, proposal)) {
    if (proposal.check?.decision === "FAIL") return "rejected";
    if (
      proposal.check?.decision === "ERROR" ||
      proposal.check?.authorizationLostSeq
    )
      return "blocked";
    return "checking";
  }
  const proposalReviews = stage.reviews.filter(
    (r) => r.proposalId === stage.currentProposalId,
  );
  if (proposalReviews.some((r) => r.decision === "rejected")) {
    return "rejected";
  }
  return "proposed";
}

export function reduceEvents(events, baseSnapshot = null) {
  const raw =
    (baseSnapshot ? deserializeRawState(baseSnapshot) : null) ||
    createEmptyRawState();
  applyEventsToRawState(raw, events);
  return projectLedgerState(raw);
}

export function projectLedgerState(raw) {
  return {
    project: raw.project,
    waitModel: raw.waitModel,
    presets: raw.presets,
    roles: raw.roles,
    roleModels: raw.roleModels,
    templates: raw.templates,
    wiki: raw.wiki,
    tasks: raw.tasks,
    directives: raw.directives,
    directiveWatermarks: raw.directiveWatermarks,
    runner: raw.runner,
    nextTaskSeq: raw.nextTaskSeq,
    latestSeq: raw.latestSeq,
    eventCount: raw.eventCount,
    _raw: raw,
  };
}
