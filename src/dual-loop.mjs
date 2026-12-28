import { randomUUID } from "node:crypto";
import { watch } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  resolveAdapter,
  resolveBoundModel,
  resolveStorage,
} from "./config.mjs";
import { getContextFilePath } from "./context.mjs";
import { dispatchInputs, planComparisons } from "./dispatch-comparisons.mjs";
import { getEventsDir, getLatestSeq } from "./events.mjs";
import {
  OBJECT_PREVIEW_TTL_MS,
  resolveBoundObject,
  resolveObject,
} from "./objects.mjs";
import { readObjectIndex } from "./object-index.mjs";
import {
  mechanicalHandoff,
  mechanicalIdentity,
  mechanicalMode,
  mechanicalProjection,
} from "./proposer-state.mjs";
import { currentStop, stageBasis } from "./stage-basis.mjs";
import { taskPriorityRank } from "./task-priority.mjs";
import {
  compareTaskIds,
  currentStageIndex,
  DISPATCH_FAILURE_THRESHOLD,
  deriveStageStatus,
  evaluateDependencies,
  getBlockingChildren,
  getDirectiveDispatchState,
  getEffectiveWaitStageIndex,
  getIncompleteDependencies,
  getNearestActiveUpstreamConsensusId,
  isTerminalStatus,
} from "./tower.mjs";
import { resolveWorkspaceRuntime } from "./workspace.mjs";
import { validateRoleId } from "./validate.mjs";
import { checkFailureDetails } from "./check-lifecycle.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));

export function resolveSkillRoot() {
  return resolve(__dirname, "..");
}

export async function resolveDispatchBindings(pkt, state) {
  const { ledgerDir, role, roleCid, wikiCid } = pkt;
  if (roleCid && validateRoleId(role) !== role)
    throw new Error("Invalid bound role ID.");
  const roleObjectPath = roleCid
    ? join(
        await resolveBoundObject(
          ledgerDir,
          roleCid,
          state.roles.get(role)?.cid === roleCid
            ? join(ledgerDir, "roles", role)
            : null,
          { stable: true },
        ),
        "index.md",
      )
    : null;
  const wikiPath = wikiCid
    ? await resolveBoundObject(
        ledgerDir,
        wikiCid,
        state.wiki?.cid === wikiCid ? join(ledgerDir, "wiki") : null,
        { stable: true },
      )
    : join(ledgerDir, "wiki");
  return {
    ...pkt,
    roleObjectPath,
    wikiPath,
    ...(readObjectIndex(ledgerDir) && {
      objectPathsExpireAt: new Date(
        Date.now() + OBJECT_PREVIEW_TTL_MS,
      ).toISOString(),
    }),
  };
}

function buildNeedUserDedupKey({
  reason,
  harness,
  role,
  taskId,
  stageId,
  proposalId,
  action,
  andonSeq,
  basisCid,
  target,
}) {
  return [
    reason || "",
    harness || "",
    role || "",
    taskId || "",
    stageId || "",
    proposalId ?? "",
    action ?? "",
    andonSeq ?? "",
    basisCid ?? "",
    target?.taskId ?? "",
    target?.stageId ?? "",
  ].join("|");
}

function* projectDispatchBlocks(raw, adapter, tasks = raw.tasks.values()) {
  for (const task of tasks) {
    const index = currentStageIndex(task);
    const block = currentStop(raw, task, index);
    if (!block) continue;
    const stage = task.tower.stages[index];
    const failure = task.dispatchFailure;
    const exitDetail = failure?.signal
      ? ` (signal ${failure.signal})`
      : failure?.exitCode != null
        ? ` (exit ${failure.exitCode})`
        : "";
    yield {
      taskId: task.id,
      stageId: stage.stageId,
      action: block.action,
      reason: block.source,
      role: block.role,
      proposalId: stage.currentProposalId,
      harness: adapter || null,
      andonSeq: block.seq,
      basisCid: block.basisCid,
      ...(block.kind ? { kind: block.kind } : {}),
      ...(block.checkKey ? { checkKey: block.checkKey } : {}),
      ...(block.code ? { code: block.code, attemptSeq: block.attemptSeq } : {}),
      message:
        block.source === "andon"
          ? Array.from(block.reason, (char) => {
              const code = char.charCodeAt(0);
              return (code < 32 && code !== 9 && code !== 10) ||
                (code >= 127 && code <= 159)
                ? `\\u${code.toString(16).padStart(4, "0")}`
                : char;
            }).join("")
          : `Task ${task.id} stage "${stage.stageId}" (${block.action}) stalled after ${block.count} attempts; last outcome: ${block.outcome}${exitDetail}.`,
      nextStep: `Verify the cause and change the affected inputs, close the task, or after an external fix use retry-stage --task ${task.id} --stage ${stage.stageId} --reason <file|->.`,
      ...(block.source === "dispatch-stalled" && {
        attempts: block.count,
        threshold: DISPATCH_FAILURE_THRESHOLD,
        lastOutcome: block.outcome,
      }),
    };
  }
}

function* planTaskActions(raw, ordered, adapter, maxRejections) {
  for (const task of ordered) {
    const stageIdx = currentStageIndex(task);
    if (stageIdx < 0) continue;
    if (currentStop(raw, task, stageIdx)) continue;

    const stage = task.tower.stages[stageIdx];
    const gate = (reason, role, fields) => ({
      reason,
      harness: adapter || null,
      role,
      taskId: task.id,
      stageId: stage.stageId,
      proposalId: stage.currentProposalId,
      ...fields,
    });
    const incompleteBlocking =
      raw.waitModel === 2
        ? []
        : getBlockingChildren(raw, task.id).filter(
            (child) => !isTerminalStatus(child.status),
          );
    if (
      incompleteBlocking.length &&
      stageIdx === getEffectiveWaitStageIndex(task)
    ) {
      const backlogChildIds = incompleteBlocking
        .filter((child) => child.status === "backlog")
        .map((child) => child.id);
      if (backlogChildIds.length) {
        yield {
          gate: gate("child-awaiting-activation", null, {
            backlogChildIds,
            message: `Task ${task.id} stage "${stage.stageId}" is waiting on backlog blocking children: ${backlogChildIds.join(", ")}.`,
          }),
        };
      }
      continue;
    }

    const stageStatus = deriveStageStatus(task, stageIdx);
    const rejectionCount =
      stage.reviews
        .slice(stage.rejectionReviewOffset ?? 0)
        .filter((review) => review.decision === "rejected").length +
      stage.proposals
        .slice(stage.rejectionProposalOffset ?? 0)
        .filter(({ check }) => check?.decision === "FAIL").length;
    if (stageStatus === "rejected" && rejectionCount >= maxRejections) {
      yield {
        gate: gate("max-rejections", stage.proposer, {
          rejectionCount,
          message: `Task ${task.id} stage "${stage.stageId}" reached ${rejectionCount} rejections; human intervention required.`,
          nextStep: `Correct the affected inputs or use retry-stage --task ${task.id} --stage ${stage.stageId} --reason <file|->.`,
        }),
      };
      continue;
    }

    const entries = [];
    const addDispatch = (action, role) => {
      const bound = adapter ? resolveBoundModel(raw, adapter, role) : null;
      if (bound && !bound.bound) {
        entries.push({
          gate: gate("missing-role-model", role, {
            action,
            message: `No model bound in project ledger for harness="${adapter}", role="${role}". Run set-role-model or sync-role-models.`,
            nextStep: `Bind a model for ${role} on ${adapter} with set-role-model.`,
          }),
        });
      } else {
        entries.push({ action, role, model: bound?.model ?? null });
      }
    };
    if (stageStatus === "pending" || stageStatus === "rejected") {
      const mode = stage.mechanicalProposer
        ? mechanicalMode(task, stage, stageBasis(raw, task, stageIdx))
        : null;
      if (mode)
        entries.push({
          action: "mechanical-propose",
          mode,
          role: stage.proposer,
        });
      else addDispatch("propose", stage.proposer);
    } else if (stageStatus === "proposed") {
      for (const approver of stage.approvers) {
        if (
          stage.reviews.some(
            (r) =>
              r.proposalId === stage.currentProposalId &&
              r.approver === approver &&
              r.decision === "approved",
          )
        )
          continue;
        if (approver === "user") {
          entries.push({
            gate: gate("user-approval", "user", {
              action: "review",
              message: `Task ${task.id} stage "${stage.stageId}" (proposalId=${stage.currentProposalId}) awaits user approval.`,
              nextStep:
                "Review the current proposal and record the user's decision.",
            }),
          });
        } else {
          addDispatch("review", approver);
        }
      }
    }
    yield { task, stageIdx, stage, stageStatus, entries };
  }
}

function orderedReadyTasks(raw, readyTasks) {
  if (raw.waitModel === 2) return readyTasks;
  const leaves = [];
  const parents = [];
  for (const task of readyTasks) {
    const hasIncompleteChild = getBlockingChildren(raw, task.id).some(
      (child) => !isTerminalStatus(child.status),
    );
    (hasIncompleteChild ? parents : leaves).push(task);
  }
  return [...leaves, ...parents];
}

export function evaluateTask(
  raw,
  task,
  { adapter = null, maxRejections = 3 } = {},
) {
  const dependencies = evaluateDependencies(raw, task);
  const gates = [];
  const blockers = [];
  let actions = [];
  const hard = [];
  const describe = (gate, resolution = "action") => ({
    kind: gate.reason,
    taskId: task.id,
    at: gate.stageId ?? null,
    target: gate.target ?? null,
    resolution,
    reasonCode: gate.reason,
    role: gate.role ?? null,
    proposalId: gate.proposalId ?? null,
    andonSeq: gate.andonSeq ?? null,
    basisCid: gate.basisCid ?? null,
    action: gate.action ?? null,
    nextStep: gate.nextStep ?? null,
    ...(gate.andonSeq != null && {
      reason: gate.reason,
      harness: gate.harness,
      message: gate.message,
      stopKind: gate.kind,
      ...(gate.checkKey != null && { checkKey: gate.checkKey }),
      ...(gate.code != null && {
        code: gate.code,
        attemptSeq: gate.attemptSeq,
      }),
      ...(gate.attempts != null && {
        attempts: gate.attempts,
        threshold: gate.threshold,
        lastOutcome: gate.lastOutcome,
      }),
    }),
  });
  const needUserItems = [];
  let plan;
  if (!isTerminalStatus(task.status)) {
    for (const edge of dependencies) {
      if (edge.satisfied || edge.scope !== "current") continue;
      const target = { taskId: edge.taskId, stageId: edge.stageId };
      const unavailable = [
        "closed-without-consensus",
        "missing-target",
      ].includes(edge.reasonCode);
      const label = edge.stageId
        ? `${edge.taskId}:${edge.stageId}`
        : edge.taskId;
      const resolution = unavailable ? "action" : "auto";
      const nextStep = unavailable
        ? `Remove or retarget the dependency on ${label} with set-task-deps.`
        : edge.targetStatus === "backlog"
          ? `Activate prerequisite task ${edge.taskId} when ready.`
          : edge.stageId
            ? `Wait for valid consensus at ${label}.`
            : `Wait for task ${label} to complete or close.`;
      const gate = { reason: "dependency", stageId: edge.at, nextStep };
      hard.push({
        ...describe(gate, resolution),
        target,
        reasonCode: edge.reasonCode,
      });
      if (unavailable)
        needUserItems.push({
          ...gate,
          taskId: task.id,
          target,
          reasonCode: edge.reasonCode,
          message: nextStep,
        });
    }
  }
  if (task.status === "active") {
    for (const block of projectDispatchBlocks(raw, adapter, [task])) {
      hard.push(describe(block));
      needUserItems.push(block);
    }
    plan = planTaskActions(raw, [task], adapter, maxRejections).next().value;
    if (plan?.gate) {
      hard.push(describe(plan.gate));
      needUserItems.push(plan.gate);
    } else if (plan) {
      actions = plan.entries.filter((entry) => !entry.gate);
      for (const { gate } of plan.entries.filter((entry) => entry.gate)) {
        gates.push(describe(gate));
        needUserItems.push({ ...gate, actionable: hard.length === 0 });
      }
    }
  }
  blockers.push(...hard);
  if (!actions.length || hard.length) blockers.push(...gates);
  return {
    status: task.status,
    blocked: blockers.length > 0,
    blockers,
    gates: [...hard, ...gates],
    dependencies,
    actions: hard.length ? [] : actions,
    needUserItems,
    plan,
  };
}

export function* projectTaskGates(raw, adapter, maxRejections = 3) {
  if (raw.waitModel === 2) {
    for (const task of raw.tasks.values()) {
      yield* evaluateTask(raw, task, { adapter, maxRejections }).needUserItems;
    }
    return;
  }
  yield* projectDispatchBlocks(raw, adapter);
  if (raw.runner.paused) return;
  const active = [...raw.tasks.values()].filter(
    (task) =>
      task.status === "active" && !getIncompleteDependencies(raw, task).length,
  );
  for (const plan of planTaskActions(
    raw,
    orderedReadyTasks(raw, active),
    adapter,
    maxRejections,
  )) {
    if (plan.gate) yield plan.gate;
    else
      for (const entry of plan.entries) {
        if (entry.gate) yield entry.gate;
      }
  }
}

/**
 * Compute next parallelizable dispatch packets and need-user items for the given `--adapter <harness>`.
 */
export async function computeNextAction(
  state,
  {
    ledgerDir: ledgerPath,
    storage = resolveStorage({ ledgerOption: ledgerPath }),
    adapterInfo: knownAdapter = null,
    adapter = null,
    skillRoot = resolveSkillRoot(),
    maxRejections = 3,
    bindingOverrides = null,
  } = {},
) {
  const ledgerDir = ledgerPath && resolve(ledgerPath);
  const latestSeq = state.latestSeq ?? state.eventCount ?? 0;
  const dispatchBlocks = [...projectDispatchBlocks(state._raw, adapter)].map(
    (item) => ({ ...item, dedupKey: buildNeedUserDedupKey(item) }),
  );

  if (state.runner?.paused) {
    return {
      kind: "paused",
      reason: state.runner.reason || "Paused by silvermoon",
      latestSeq,
      parallelizable: [],
      needUserItems: dispatchBlocks,
      dependencyBlocks: [],
    };
  }

  let adapterInfo = null;
  if (adapter) {
    try {
      adapterInfo =
        knownAdapter ??
        resolveAdapter(adapter, {
          skillRoot,
          userConfig: storage.config ?? undefined,
        });
    } catch (err) {
      const item = {
        reason: "adapter-not-found",
        harness: adapter,
        role: null,
        taskId: null,
        stageId: null,
        proposalId: null,
        message: err.message,
      };
      item.dedupKey = buildNeedUserDedupKey(item);
      return {
        kind: "need-user",
        reason: "adapter-not-found",
        message: err.message,
        latestSeq,
        parallelizable: [],
        needUserItems: [...dispatchBlocks, item],
        dependencyBlocks: [],
      };
    }
  }

  const allTasks = [...state.tasks.values()].sort((a, b) =>
    compareTaskIds(a.id, b.id),
  );
  const incomplete = allTasks.filter((t) => !isTerminalStatus(t.status));

  if (allTasks.length === 0) {
    return {
      kind: "need-user",
      reason: "no-tasks",
      message: "No tasks created yet. Use silvermoon create-task.",
      latestSeq,
      parallelizable: [],
      needUserItems: [],
      dependencyBlocks: [],
    };
  }

  if (incomplete.length === 0) {
    const completedCount = allTasks.filter(
      (t) => t.status === "completed",
    ).length;
    return {
      kind: "done",
      completedCount,
      closedCount: allTasks.length - completedCount,
      latestSeq,
      parallelizable: [],
      needUserItems: [],
      dependencyBlocks: [],
    };
  }

  const activeIncomplete = incomplete.filter((t) => t.status === "active");
  if (activeIncomplete.length === 0) {
    const item = {
      reason: "no-active-tasks",
      harness: adapter || null,
      role: null,
      taskId: null,
      stageId: null,
      proposalId: null,
      backlogIds: incomplete.map((t) => t.id),
      message:
        "All remaining tasks are in backlog. Call activate-task to schedule them.",
    };
    item.dedupKey = buildNeedUserDedupKey(item);
    return {
      kind: "need-user",
      reason: "no-active-tasks",
      message: item.message,
      backlogIds: item.backlogIds,
      latestSeq,
      parallelizable: [],
      needUserItems: [item],
      dependencyBlocks: [],
    };
  }

  const parallelizable = [];
  const needUserItems = [...dispatchBlocks];
  const dependencyBlocks = [];
  const readyTasks = [];
  const explicitPlans = [];
  for (const task of activeIncomplete) {
    if (state.waitModel === 2) {
      const projected = evaluateTask(state._raw, task, {
        adapter,
        maxRejections,
      });
      const dependencies = projected.dependencies.filter(
        ({ scope, satisfied }) => scope === "current" && !satisfied,
      );
      if (dependencies.length)
        dependencyBlocks.push({
          taskId: task.id,
          incompleteDeps: dependencies
            .filter(({ at }) => at === null)
            .map(({ taskId }) => taskId),
          dependencies,
        });
      if (projected.plan?.stage) {
        explicitPlans.push({
          ...projected.plan,
          checkBlocked: projected.blocked,
          entries: [
            ...projected.actions,
            ...projected.needUserItems.map((gate) => ({ gate })),
          ],
        });
      } else {
        needUserItems.push(
          ...projected.needUserItems
            .filter(
              (gate) =>
                !dispatchBlocks.some(
                  (block) =>
                    buildNeedUserDedupKey(block) ===
                    buildNeedUserDedupKey(gate),
                ),
            )
            .map((gate) => ({
              ...gate,
              dedupKey: buildNeedUserDedupKey(gate),
            })),
        );
      }
      continue;
    }
    const incompleteDeps = getIncompleteDependencies(state, task);
    if (incompleteDeps.length) {
      dependencyBlocks.push({ taskId: task.id, incompleteDeps });
    } else {
      readyTasks.push(task);
    }
  }
  const seenNeedUserKeys = new Set(needUserItems.map((item) => item.dedupKey));

  const pushNeedUser = (item) => {
    const key = buildNeedUserDedupKey(item);
    if (!seenNeedUserKeys.has(key)) {
      seenNeedUserKeys.add(key);
      needUserItems.push({ ...item, dedupKey: key });
    }
  };

  for (const plan of state.waitModel === 2
    ? explicitPlans
    : planTaskActions(
        state._raw,
        orderedReadyTasks(state._raw, readyTasks),
        adapter,
        maxRejections,
      )) {
    if (plan.gate) {
      pushNeedUser(plan.gate);
      continue;
    }
    const { task, stageIdx, stage, stageStatus, entries } = plan;
    const projection = mechanicalProjection(
      state._raw,
      task,
      stageIdx,
      stageStatus,
    );
    const mechanical = entries.find(
      ({ action }) => action === "mechanical-propose",
    );
    if (mechanical) {
      parallelizable.push({
        ...mechanicalIdentity(state._raw, task, stageIdx),
        ...projection,
        ...mechanical,
        dispatchId: `mech_${randomUUID()}`,
        workspace: resolveWorkspaceRuntime(ledgerDir, task, {
          ensure: false,
          storage,
          projectSlug: state.project.slug,
        }),
      });
      continue;
    }
    if (stageStatus === "checking" && !plan.checkBlocked) {
      parallelizable.push({
        action: "check",
        taskId: task.id,
        stageId: stage.stageId,
        ...projection,
        dispatchId: `dsp_${randomUUID()}`,
        expectedProposalId: stage.currentProposalId,
        dispatchEpoch: task.dispatchEpoch,
        towerRevision: task.towerRevision,
        contractRevision: stage.contractRevision,
        approvalPolicyRevision: stage.approvalPolicyRevision,
        workspaceRevision: task.workspaceRevision,
        workspace: resolveWorkspaceRuntime(ledgerDir, task, {
          ensure: false,
          storage,
          projectSlug: state.project.slug,
        }),
      });
      continue;
    }
    if (
      !entries.some(
        (entry) => !entry.gate || entry.gate.reason === "user-approval",
      )
    ) {
      for (const { gate } of entries) pushNeedUser(gate);
      continue;
    }

    // Build shared metadata for packets
    const towerRoadmap = task.tower.stages.map((s, idx) => ({
      stageId: s.stageId,
      label: s.label,
      deliverable: s.deliverable,
      skipped: s.skipped,
      status: deriveStageStatus(task, idx),
      proposer: s.proposer,
      approvers: s.approvers,
    }));

    let upstreamArtifact = null;
    const inputs = dispatchInputs(task, stageIdx);
    for (let i = stageIdx - 1; i >= 0; i -= 1) {
      const prev = task.tower.stages[i];
      if (!prev.skipped && prev.currentProposalId !== null) {
        const prevProp = prev.proposals.find(
          (p) => p.proposalId === prev.currentProposalId,
        );
        if (prevProp) {
          const objectPath = await resolveObject(
            ledgerDir,
            prevProp.artifactCid,
          );
          upstreamArtifact = {
            stageId: prev.stageId,
            consensusId: prev.currentConsensusId,
            artifactCid: prevProp.artifactCid,
            summary: prevProp.summary || null,
            objectPath,
          };
        }
        break;
      }
    }

    const wsRuntime = resolveWorkspaceRuntime(ledgerDir, task, {
      ensure: false,
      storage,
      projectSlug: state.project.slug,
    });
    const upstreamConsensusId = getNearestActiveUpstreamConsensusId(
      task,
      stageIdx,
    );

    const makeDispatchPacket = async (action, role, model) => {
      const roleRec = state.roles.get(role);

      const rawAtts =
        action === "propose"
          ? stage.propose?.attachments || []
          : stage.review?.attachments || [];
      const attachmentPaths = [];
      for (const att of rawAtts) {
        const attObjDir = await resolveObject(ledgerDir, att.sourceCid);
        attachmentPaths.push({
          path: att.path,
          sourceCid: att.sourceCid,
          fullPath: join(attObjDir, att.path),
        });
      }

      const currentProp =
        stage.currentProposalId !== null
          ? stage.proposals.find(
              (p) => p.proposalId === stage.currentProposalId,
            )
          : null;
      const currentDeliverablePath = currentProp
        ? await resolveObject(ledgerDir, currentProp.artifactCid)
        : null;
      const rejectedProposalId =
        stageStatus === "rejected" ? stage.currentProposalId : null;
      const rejectedProposal = stage.proposals.find(
        (proposal) => proposal.proposalId === rejectedProposalId,
      );
      const latestRejection =
        rejectedProposal?.check?.decision === "FAIL"
          ? JSON.stringify(
              await checkFailureDetails(
                ledgerDir,
                task,
                stage,
                rejectedProposal,
              ),
            )
          : rejectedProposalId
            ? (stage.reviews.findLast(
                (r) =>
                  r.proposalId === rejectedProposalId &&
                  r.decision === "rejected",
              )?.reason ?? null)
            : null;
      const { basisCid } = projection;
      const handoff =
        action === "propose" ? mechanicalHandoff(task, stage, basisCid) : null;

      return resolveDispatchBindings(
        {
          protocolVersion: 1,
          dispatchId: `dsp_${randomUUID()}`,
          harness: adapter || null,
          adapter: adapterInfo
            ? { id: adapterInfo.id, source: adapterInfo.source }
            : null,
          model,
          taskId: task.id,
          taskTitle: task.title,
          taskDescription: task.description || "",
          taskReadmePath: join(ledgerDir, "tasks", task.id, "README.md"),
          stageId: stage.stageId,
          stageLabel: stage.label,
          action,
          role,
          roleCid: bindingOverrides?.roleCid ?? roleRec?.cid ?? null,
          dispatchEpoch: task.dispatchEpoch,
          towerRevision: task.towerRevision,
          contractRevision: stage.contractRevision,
          approvalPolicyRevision: stage.approvalPolicyRevision,
          expectedUpstreamConsensusId: upstreamConsensusId,
          expectedProposalId: stage.currentProposalId,
          eventWatermark: latestSeq,
          inputs,
          comparisons: planComparisons(
            ledgerDir,
            task,
            stage,
            action,
            inputs,
            state._raw.consensusHistory,
          ),
          workspaceRevision: task.workspaceRevision,
          ...projection,
          ...(handoff && { mechanicalHandoff: handoff }),
          ...getDirectiveDispatchState(state, task.id, role, stage.stageId),
          wikiCid: bindingOverrides?.wikiCid ?? state.wiki?.cid ?? null,
          ledgerDir,
          cliPath: join(skillRoot, "bin", "silvermoon.mjs"),
          workerProtocolPath: join(
            skillRoot,
            "skills",
            "silvermoon",
            "WORKER_PROTOCOL.md",
          ),
          contextPath: getContextFilePath(ledgerDir, task.id, role),
          workspace: wsRuntime,
          stageContract: action === "propose" ? stage.propose : stage.review,
          attachmentPaths,
          towerRoadmap,
          upstreamArtifact,
          currentArtifactCid: currentProp?.artifactCid || null,
          currentDeliverablePath,
          rejectionReason: latestRejection,
          ...(currentProp?.gatePlan && action === "review"
            ? {
                checkFinishedSeq: currentProp.check.finishedSeq,
              }
            : {}),
        },
        state,
      );
    };

    for (const entry of entries) {
      if (entry.gate) {
        if (entry.gate.reason === "user-approval") {
          const currentProp = stage.proposals.find(
            (p) => p.proposalId === stage.currentProposalId,
          );
          pushNeedUser({
            ...entry.gate,
            artifactCid: currentProp?.artifactCid || null,
            deliverablePath: currentProp
              ? await resolveObject(ledgerDir, currentProp.artifactCid)
              : null,
          });
        } else {
          pushNeedUser(entry.gate);
        }
      } else {
        parallelizable.push(
          await makeDispatchPacket(entry.action, entry.role, entry.model),
        );
      }
    }
  }

  if (parallelizable.length > 0) {
    parallelizable.sort(
      (a, b) =>
        taskPriorityRank(state.tasks.get(a.taskId).priority) -
          taskPriorityRank(state.tasks.get(b.taskId).priority) ||
        compareTaskIds(a.taskId, b.taskId),
    );
    return {
      kind: "dispatch",
      latestSeq,
      parallelizable,
      needUserItems,
      dependencyBlocks,
    };
  }

  return {
    kind: "need-user",
    reason: needUserItems[0]?.reason || "waiting",
    message:
      needUserItems[0]?.message ||
      "No dispatchable actions available; waiting on dependencies or user action.",
    latestSeq,
    parallelizable: [],
    needUserItems,
    dependencyBlocks,
  };
}

export function waitForLedgerEvent(
  ledgerDir,
  afterSeq,
  { timeoutMs = 0, signal } = {},
) {
  const eventsDir = getEventsDir(ledgerDir);
  return new Promise((resolveWait, rejectWait) => {
    let settled = false;
    let watcher = null;
    let poller = null;
    let timer = null;
    let rotationFailures = 0;

    const finish = (res, error) => {
      if (settled) return;
      settled = true;
      watcher?.close();
      if (poller) clearInterval(poller);
      if (timer) clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      if (error) rejectWait(error);
      else resolveWait(res);
    };

    const abort = () =>
      finish({ changed: false, latestSeq: afterSeq, cancelled: true });

    const check = (timedOut = false) => {
      try {
        const seq = getLatestSeq(ledgerDir);
        rotationFailures = 0;
        if (seq > afterSeq || timedOut) {
          finish({ changed: seq > afterSeq, latestSeq: seq });
        }
      } catch (error) {
        if (
          error?.code !== "CONCURRENT_ROTATION" ||
          timedOut ||
          ++rotationFailures >= 4
        )
          finish(null, error);
      }
    };

    if (signal?.aborted) return abort();
    signal?.addEventListener("abort", abort, { once: true });
    check();
    if (settled) return;
    try {
      watcher = watch(eventsDir, (_event, filename) => {
        if (typeof filename !== "string" || filename.endsWith(".jsonl"))
          check();
      }).on("error", () => {
        watcher?.close();
        watcher = null;
      });
    } catch {
      // fallback to polling
    }
    poller = setInterval(check, 250);
    if (timeoutMs > 0) {
      timer = setTimeout(() => check(true), timeoutMs);
    }
    check();
  });
}
