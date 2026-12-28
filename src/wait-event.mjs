import { projectTaskGates } from "./dual-loop.mjs";
import { createEventWakeup, EVENT_POLL_MS } from "./event-wakeup.mjs";
import { getEventsDir, readEvents } from "./events.mjs";
import { guardProjectAccess } from "./project-maintenance.mjs";
import { inspectRunner, isConfirmedRunner } from "./runner-status.mjs";
import { mechanicalProjection } from "./proposer-state.mjs";
import { matchesTaskFocus } from "./task-focus.mjs";
import { resolveGateScope, taskWaitView } from "./task-wait-view.mjs";
import {
  applyEventToRawState,
  compareTaskIds,
  deriveStageStatus,
  isTerminalStatus,
  reduceEvents,
} from "./tower.mjs";

export const WAIT_REASONS = [
  "need-user",
  "task-change",
  "task-terminal",
  "runner-stopped",
];

function project(raw, { focus, taskId, adapter, maxRejections }, selected) {
  const tasks = new Map();
  const terminal = new Set();
  for (const task of raw.tasks.values()) {
    if (selected.has("task-terminal") && isTerminalStatus(task.status)) {
      terminal.add(task.id);
    }
    if ((taskId && task.id !== taskId) || !matchesTaskFocus(task, focus)) {
      continue;
    }
    const stages = (task.tower?.stages ?? []).map((stage, i) => ({
      stageId: stage.stageId,
      status: deriveStageStatus(task, i),
      proposal: stage.currentProposalId,
      consensus: stage.currentConsensusId,
      contract: stage.contractRevision,
      policy: stage.approvalPolicyRevision,
      decisions: [
        ...new Set(
          stage.reviews
            .filter((r) => r.proposalId === stage.currentProposalId)
            .map((r) => JSON.stringify([r.approver, r.decision])),
        ),
      ].sort(),
    }));
    const current = stages.find(
      (s) => s.status !== "skipped" && s.status !== "approved",
    );
    const projections = stages.map(({ status }, i) =>
      mechanicalProjection(raw, task, i, status),
    );
    const projected =
      projections[
        current
          ? stages.indexOf(current)
          : stages.findLastIndex((s) => s.status !== "skipped")
      ];
    tasks.set(task.id, {
      status: task.status,
      stageId: current?.stageId ?? null,
      stageStatus: current?.status ?? null,
      basisCid: projected?.basisCid ?? null,
      mechanical: projected?.mechanical ?? null,
      proposalSource: projected?.proposalSource ?? null,
      progress: selected.has("task-change")
        ? JSON.stringify(
            stages.map((stage, i) =>
              projections[i].mechanical.state === "unconfigured"
                ? { ...stage, ...projections[i] }
                : stage,
            ),
          )
        : null,
      mechanicalProgress: selected.has("task-change")
        ? JSON.stringify(
            projections.flatMap((stage, i) =>
              stage.mechanical.state === "unconfigured"
                ? []
                : [{ stageId: stages[i].stageId, ...stage }],
            ),
          )
        : null,
      waits:
        selected.has("task-change") && raw.waitModel === 2
          ? JSON.stringify(taskWaitView(raw, task, { adapter, maxRejections }))
          : null,
    });
  }
  const gates = new Map();
  if (selected.has("need-user") && tasks.size) {
    for (const gate of projectTaskGates(raw, adapter, maxRejections)) {
      const {
        taskId,
        reason,
        stageId,
        proposalId,
        role,
        harness,
        backlogChildIds,
        rejectionCount,
        action,
        andonSeq,
        basisCid,
        kind,
        checkKey,
        code,
        attemptSeq,
        message,
        nextStep,
        attempts,
        threshold,
        lastOutcome,
        target,
        actionable,
      } = gate;
      if (!tasks.has(taskId)) continue;
      const key = JSON.stringify([
        taskId,
        reason,
        stageId,
        proposalId,
        role,
        harness,
        backlogChildIds?.sort(compareTaskIds),
        rejectionCount,
        action,
        andonSeq,
        basisCid,
        target,
      ]);
      gates.set(key, {
        taskId,
        reason,
        stageId,
        proposalId,
        role,
        harness,
        ...(backlogChildIds && { backlogChildCount: backlogChildIds.length }),
        ...(rejectionCount !== undefined && { rejectionCount }),
        ...(andonSeq !== undefined && {
          action,
          andonSeq,
          basisCid,
          ...(kind !== undefined && { kind }),
          ...(checkKey !== undefined && { checkKey }),
          ...(code !== undefined && { code, attemptSeq }),
          message,
          nextStep,
        }),
        ...(attempts !== undefined && { attempts, threshold, lastOutcome }),
        ...(target && { target, nextStep }),
        ...(actionable === false && { actionable }),
      });
    }
  }
  return { tasks, terminal, gates };
}

function updateTaskMatches(previous, next, selected, matches, seq) {
  if (!selected.has("task-change") && !selected.has("task-terminal")) return;
  for (const id of new Set([...previous.tasks.keys(), ...next.tasks.keys()])) {
    const before = previous.tasks.get(id);
    const after = next.tasks.get(id);
    const changes = [];
    if (selected.has("task-change")) {
      if (!before) changes.push("entered");
      else if (!after) changes.push("left");
      else {
        if (before.status !== after.status) changes.push("status");
        if (before.progress !== after.progress) changes.push("stage");
        if (before.mechanicalProgress !== after.mechanicalProgress)
          changes.push("mechanical");
        if (changes.length === 0 && before.waits !== after.waits)
          changes.push("wait");
      }
    }
    const terminal =
      after && next.terminal.has(id) && !previous.terminal.has(id);
    if (!terminal && !changes.length) continue;
    const match = getTaskMatch(matches, id);
    if (terminal) {
      match.terminalStatus = after.status;
      match.terminalSeq = seq;
    }
    if (changes.length) {
      match.changes = [...new Set([...match.changes, ...changes])];
      match.lastChangeSeq = seq;
    }
  }
}

function getTaskMatch(matches, id) {
  if (!matches.has(id))
    matches.set(id, { id, changes: [], lastChangeSeq: null });
  return matches.get(id);
}

function compareGates(a, b) {
  return (
    compareTaskIds(a.taskId, b.taskId) ||
    (a.stageId ?? "").localeCompare(b.stageId ?? "") ||
    a.reason.localeCompare(b.reason) ||
    (a.role ?? "").localeCompare(b.role ?? "")
  );
}

export async function waitForSelection(
  ledgerDir,
  options,
  { sampleRunner = inspectRunner, watchEvents } = {},
) {
  const deadline = options.timeoutMs
    ? performance.now() + options.timeoutMs
    : Infinity;
  const { check } = guardProjectAccess(ledgerDir);
  const selected = new Set(options.on);
  const observesTasks = ["task-change", "task-terminal", "need-user"].some(
    (reason) => selected.has(reason),
  );
  let raw;
  let previous;
  let priorScope;
  let armed = false;
  let wakeup;
  let wake;

  function scan() {
    check();
    const events = readEvents(ledgerDir);
    check();
    const latestSeq = events.at(-1)?.seq ?? 0;
    const matches = new Map();
    const pendingGates = new Set();
    const initial = !raw;
    if (initial) {
      const from = options.afterSeq ?? latestSeq;
      if (from > latestSeq) {
        throw Object.assign(
          new Error("--after-seq exceeds the current ledger head."),
          { code: "INVALID_ARGUMENT" },
        );
      }
      raw = reduceEvents(events.slice(0, from))._raw;
    } else if (latestSeq < raw.latestSeq) {
      throw Object.assign(
        new Error("Ledger head moved backwards while waiting."),
        { code: "EVENT_SEQUENCE_ERROR" },
      );
    }
    const previousRunner = raw.runner;
    const observation = sampleRunner(ledgerDir, previousRunner);
    const gateScope = resolveGateScope(
      options.adapter,
      options.maxRejections,
      observation,
    );
    const projection = { ...options, ...gateScope };
    const scope = JSON.stringify(gateScope);
    const updateProjection = (seq) => {
      const next = project(raw, projection, selected);
      updateTaskMatches(previous, next, selected, matches, seq);
      for (const key of previous.gates.keys()) {
        if (!next.gates.has(key)) pendingGates.delete(key);
      }
      for (const [key, after] of next.gates) {
        const before = previous.gates.get(key);
        if (
          !before ||
          (before.actionable === false && after.actionable !== false)
        )
          pendingGates.add(key);
        else if (before.actionable !== false && after.actionable === false)
          pendingGates.delete(key);
      }
      previous = next;
    };
    if (initial) {
      if (observesTasks) previous = project(raw, projection, selected);
      if (options.afterSeq === undefined) {
        for (const key of previous?.gates.keys() ?? []) pendingGates.add(key);
      }
    }
    if (observesTasks && priorScope !== undefined && priorScope !== scope) {
      updateProjection(raw.latestSeq);
    }
    priorScope = scope;

    for (let i = raw.latestSeq; i < events.length; i++) {
      const event = events[i];
      applyEventToRawState(raw, event);
      if (!observesTasks) continue;
      updateProjection(event.seq);
    }

    const runner =
      raw.runner === previousRunner
        ? observation
        : sampleRunner(ledgerDir, raw.runner);
    check();
    const stopped =
      selected.has("runner-stopped") &&
      armed &&
      !runner.paused &&
      runner.status === "stopped";
    armed = isConfirmedRunner(runner);
    const gates = [...pendingGates]
      .map((key) => previous.gates.get(key))
      .sort(compareGates);
    for (const gate of gates) getTaskMatch(matches, gate.taskId);
    const reasons = WAIT_REASONS.filter((reason) => {
      if (reason === "need-user") return gates.length > 0;
      if (reason === "runner-stopped") return stopped;
      return [...matches.values()].some((match) =>
        reason === "task-change"
          ? match.changes.length
          : match.terminalSeq !== undefined,
      );
    });
    const tasks = [...matches.values()]
      .sort((a, b) => compareTaskIds(a.id, b.id))
      .map((match) => {
        const task = previous.tasks.get(match.id);
        return task
          ? {
              ...match,
              inScope: true,
              status: task.status,
              stageId: task.stageId,
              stageStatus: task.stageStatus,
              basisCid: task.basisCid,
              mechanical: task.mechanical,
              proposalSource: task.proposalSource,
            }
          : { ...match, inScope: false };
      });
    const changed = reasons.length > 0;
    return {
      ok: true,
      changed,
      outcome: changed ? "matched" : "timeout",
      latestSeq,
      reasons,
      tasks,
      gates,
      runner,
    };
  }

  try {
    let result = scan();
    if (result.changed) return result;
    wakeup = createEventWakeup(
      getEventsDir(ledgerDir),
      () => wake?.(),
      watchEvents,
    );
    while (true) {
      const expired = performance.now() >= deadline;
      result = scan();
      if (result.changed || expired) return result;
      await new Promise((resolve) => {
        wake = resolve;
        wakeup.poll(
          Math.min(EVENT_POLL_MS, Math.max(0, deadline - performance.now())),
        );
      });
      wake = undefined;
    }
  } finally {
    wakeup?.close();
  }
}
