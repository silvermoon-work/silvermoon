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
import { getEventsDir, getLatestSeq } from "./events.mjs";
import { resolveObject } from "./objects.mjs";
import {
  compareTaskIds,
  deriveStageStatus,
  getBlockingChildren,
  getEffectiveWaitStageIndex,
  getNearestActiveUpstreamConsensusId,
  getPendingDirectives,
  isStageConsensusValid,
  isTerminalStatus,
} from "./tower.mjs";
import { resolveWorkspaceRuntime } from "./workspace.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));

export function resolveSkillRoot() {
  return resolve(__dirname, "..");
}

function getMaxRelevantDirectiveSeq(state, taskId, role) {
  let maxSeq = 0;
  for (const d of state.directives.values()) {
    const scopeMatch =
      d.scope === "project" ||
      (d.scope === "task" && d.taskId === String(taskId));
    const roleMatch = !d.role || d.role === role;
    if (scopeMatch && roleMatch && d.seq > maxSeq) {
      maxSeq = d.seq;
    }
  }
  return maxSeq;
}

function buildNeedUserDedupKey({
  reason,
  harness,
  role,
  taskId,
  stageId,
  proposalId,
}) {
  return [
    reason || "",
    harness || "",
    role || "",
    taskId || "",
    stageId || "",
    proposalId ?? "",
  ].join("|");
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
  } = {},
) {
  const ledgerDir = ledgerPath && resolve(ledgerPath);
  const latestSeq = state.latestSeq ?? state.eventCount ?? 0;

  if (state.runner?.paused) {
    return {
      kind: "paused",
      reason: state.runner.reason || "Paused by silvermoon",
      latestSeq,
      parallelizable: [],
      needUserItems: [],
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
        needUserItems: [item],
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
    };
  }

  // Filter active tasks whose dependencies are terminal; schedule leaves before parents.
  const readyByDeps = activeIncomplete.filter((t) =>
    (t.dependsOn || []).every((depId) =>
      isTerminalStatus(state.tasks.get(String(depId))?.status),
    ),
  );
  const leaves = [];
  const parents = [];
  for (const t of readyByDeps) {
    const blocking = getBlockingChildren(state._raw, t.id).filter(
      (c) => !isTerminalStatus(c.status),
    );
    if (blocking.length === 0) leaves.push(t);
    else parents.push(t);
  }
  const ordered = [...leaves, ...parents];

  const parallelizable = [];
  const needUserItems = [];
  const seenNeedUserKeys = new Set();

  const pushNeedUser = (item) => {
    const key = buildNeedUserDedupKey(item);
    if (!seenNeedUserKeys.has(key)) {
      seenNeedUserKeys.add(key);
      needUserItems.push({ ...item, dedupKey: key });
    }
  };

  for (const task of ordered) {
    if (!task.tower || !task.tower.stages?.length) continue;

    // Find first active stage without valid consensus
    let stageIdx = -1;
    for (let i = 0; i < task.tower.stages.length; i += 1) {
      if (task.tower.stages[i].skipped) continue;
      if (!isStageConsensusValid(task, i)) {
        stageIdx = i;
        break;
      }
    }
    if (stageIdx < 0) continue;

    const stage = task.tower.stages[stageIdx];
    const blockingChildren = getBlockingChildren(state._raw, task.id);
    const incompleteBlocking = blockingChildren.filter(
      (c) => !isTerminalStatus(c.status),
    );
    const effectiveGateIdx = getEffectiveWaitStageIndex(task);

    // Check waitForChildren gate before dispatching
    if (incompleteBlocking.length > 0 && stageIdx === effectiveGateIdx) {
      const backlogChildren = incompleteBlocking.filter(
        (c) => c.status === "backlog",
      );
      if (backlogChildren.length > 0) {
        pushNeedUser({
          reason: "child-awaiting-activation",
          harness: adapter || null,
          role: null,
          taskId: task.id,
          stageId: stage.stageId,
          proposalId: stage.currentProposalId,
          backlogChildIds: backlogChildren.map((c) => c.id),
          message: `Task ${task.id} stage "${stage.stageId}" is waiting on backlog blocking children: ${backlogChildren.map((c) => c.id).join(", ")}.`,
        });
      }
      // Do not dispatch gated stage while blocking children remain incomplete
      continue;
    }

    const stageStatus = deriveStageStatus(task, stageIdx);
    const rejectionsCount = stage.reviews.filter(
      (r) => r.decision === "rejected",
    ).length;
    if (stageStatus === "rejected" && rejectionsCount >= maxRejections) {
      pushNeedUser({
        reason: "max-rejections",
        harness: adapter || null,
        role: stage.proposer,
        taskId: task.id,
        stageId: stage.stageId,
        proposalId: stage.currentProposalId,
        rejectionCount: rejectionsCount,
        message: `Task ${task.id} stage "${stage.stageId}" reached ${rejectionsCount} rejections; human intervention required.`,
      });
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

    const makeDispatchPacket = async (action, role) => {
      const roleRec = state.roles.get(role);
      let model = null;
      if (adapter) {
        const bound = resolveBoundModel(state, adapter, role);
        if (!bound.bound) {
          pushNeedUser({
            reason: "missing-role-model",
            harness: adapter,
            role,
            taskId: task.id,
            stageId: stage.stageId,
            proposalId: stage.currentProposalId,
            message: `No model bound in project ledger for harness="${adapter}", role="${role}". Run set-role-model or sync-role-models.`,
          });
          return null;
        }
        model = bound.model;
      }

      const pendingDirectives = getPendingDirectives(state, task.id, role);
      const directiveWatermarkSeq = getMaxRelevantDirectiveSeq(
        state,
        task.id,
        role,
      );

      let roleObjectPath = null;
      if (roleRec?.cid) {
        roleObjectPath = join(
          await resolveObject(ledgerDir, roleRec.cid),
          "index.md",
        );
      }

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
      const wikiPath = state.wiki?.cid
        ? await resolveObject(ledgerDir, state.wiki.cid)
        : join(ledgerDir, "wiki");
      const latestRejection =
        stageStatus === "rejected"
          ? [...stage.reviews].reverse().find((r) => r.decision === "rejected")
              ?.reason || null
          : null;

      return {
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
        roleCid: roleRec?.cid || null,
        dispatchEpoch: task.dispatchEpoch,
        towerRevision: task.towerRevision,
        contractRevision: stage.contractRevision,
        approvalPolicyRevision: stage.approvalPolicyRevision,
        expectedUpstreamConsensusId: upstreamConsensusId,
        expectedProposalId: stage.currentProposalId,
        workspaceRevision: task.workspaceRevision,
        directiveWatermarkSeq,
        wikiCid: state.wiki?.cid || null,
        wikiPath,
        ledgerDir,
        cliPath: join(skillRoot, "bin", "silvermoon.mjs"),
        workerProtocolPath: join(
          skillRoot,
          "skills",
          "silvermoon",
          "WORKER_PROTOCOL.md",
        ),
        roleObjectPath,
        contextPath: getContextFilePath(ledgerDir, task.id, role),
        workspace: wsRuntime,
        stageContract: action === "propose" ? stage.propose : stage.review,
        attachmentPaths,
        towerRoadmap,
        upstreamArtifact,
        currentArtifactCid: currentProp?.artifactCid || null,
        currentDeliverablePath,
        rejectionReason: latestRejection,
        pendingDirectives,
      };
    };

    if (stageStatus === "pending" || stageStatus === "rejected") {
      const pkt = await makeDispatchPacket("propose", stage.proposer);
      if (pkt) parallelizable.push(pkt);
    } else if (stageStatus === "proposed") {
      const propReviews = stage.reviews.filter(
        (r) => r.proposalId === stage.currentProposalId,
      );
      const pendingApprovers = stage.approvers.filter(
        (app) =>
          !propReviews.some(
            (r) => r.approver === app && r.decision === "approved",
          ),
      );
      for (const app of pendingApprovers) {
        if (app === "user") {
          const currentProp = stage.proposals.find(
            (p) => p.proposalId === stage.currentProposalId,
          );
          pushNeedUser({
            reason: "user-approval",
            harness: adapter || null,
            role: "user",
            taskId: task.id,
            stageId: stage.stageId,
            proposalId: stage.currentProposalId,
            artifactCid: currentProp?.artifactCid || null,
            deliverablePath: currentProp
              ? await resolveObject(ledgerDir, currentProp.artifactCid)
              : null,
            message: `Task ${task.id} stage "${stage.stageId}" (proposalId=${stage.currentProposalId}) awaits user approval.`,
          });
        } else {
          const pkt = await makeDispatchPacket("review", app);
          if (pkt) parallelizable.push(pkt);
        }
      }
    }
  }

  if (parallelizable.length > 0) {
    return {
      kind: "dispatch",
      latestSeq,
      parallelizable,
      needUserItems,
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
  };
}

export function waitForLedgerEvent(
  ledgerDir,
  afterSeq,
  { timeoutMs = 0 } = {},
) {
  const eventsDir = getEventsDir(ledgerDir);
  return new Promise((resolveWait) => {
    const current = getLatestSeq(ledgerDir);
    if (current > afterSeq) {
      resolveWait({ changed: true, latestSeq: current });
      return;
    }

    let settled = false;
    let watcher = null;
    let poller = null;
    let timer = null;

    const finish = (res) => {
      if (settled) return;
      settled = true;
      if (watcher) {
        try {
          watcher.close();
        } catch {
          // ignore
        }
      }
      if (poller) clearInterval(poller);
      if (timer) clearTimeout(timer);
      resolveWait(res);
    };

    const check = () => {
      try {
        const seq = getLatestSeq(ledgerDir);
        if (seq > afterSeq) {
          finish({ changed: true, latestSeq: seq });
        }
      } catch {
        // ignore transient read during rotation
      }
    };

    try {
      watcher = watch(eventsDir, () => check());
    } catch {
      // fallback to polling
    }
    poller = setInterval(check, 250);
    if (timeoutMs > 0) {
      timer = setTimeout(
        () => finish({ changed: false, latestSeq: getLatestSeq(ledgerDir) }),
        timeoutMs,
      );
    }
  });
}
