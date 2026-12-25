import { watch } from "node:fs";
import { projectTaskGates } from "./dual-loop.mjs";
import { getEventsDir, readEvents } from "./events.mjs";
import { guardProjectAccess } from "./project-maintenance.mjs";
import { inspectRunner, isConfirmedRunner } from "./runner-status.mjs";
import { matchesTaskFocus } from "./task-focus.mjs";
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

function project(raw, { focus, taskId, adapter }, selected) {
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
    tasks.set(task.id, {
      status: task.status,
      stageId: current?.stageId ?? null,
      stageStatus: current?.status ?? null,
      progress: selected.has("task-change")
        ? JSON.stringify([stages, task.latestReopen?.seq])
        : null,
    });
  }
  const gates = new Map();
  if (selected.has("need-user") && tasks.size) {
    for (const gate of projectTaskGates(raw, adapter)) {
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
        blockSeq,
        targetStageId,
        message,
        nextStep,
        attempts,
        threshold,
        lastOutcome,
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
        blockSeq,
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
        ...(blockSeq !== undefined && {
          action,
          blockSeq,
          targetStageId,
          message,
          nextStep,
        }),
        ...(attempts !== undefined && { attempts, threshold, lastOutcome }),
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
    a.stageId.localeCompare(b.stageId) ||
    a.reason.localeCompare(b.reason) ||
    (a.role ?? "").localeCompare(b.role ?? "")
  );
}

export async function waitForSelection(
  ledgerDir,
  options,
  { sampleRunner = inspectRunner, watchEvents = watch } = {},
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
  let armed = false;
  let watcher;
  let wake;
  let timer;

  function scan() {
    check();
    const events = readEvents(ledgerDir);
    check();
    const latestSeq = events.at(-1)?.seq ?? 0;
    const matches = new Map();
    const pendingGates = new Set();
    if (!raw) {
      const from = options.afterSeq ?? latestSeq;
      if (from > latestSeq) {
        throw Object.assign(
          new Error("--after-seq exceeds the current ledger head."),
          {
            code: "INVALID_ARGUMENT",
          },
        );
      }
      raw = reduceEvents(events.slice(0, from))._raw;
      if (observesTasks) previous = project(raw, options, selected);
      if (options.afterSeq === undefined) {
        for (const key of previous?.gates.keys() ?? []) pendingGates.add(key);
      }
    } else if (latestSeq < raw.latestSeq) {
      throw Object.assign(
        new Error("Ledger head moved backwards while waiting."),
        {
          code: "EVENT_SEQUENCE_ERROR",
        },
      );
    }

    for (let i = raw.latestSeq; i < events.length; i++) {
      const event = events[i];
      applyEventToRawState(raw, event);
      if (!observesTasks) continue;
      const next = project(raw, options, selected);
      updateTaskMatches(previous, next, selected, matches, event.seq);
      for (const key of previous.gates.keys()) {
        if (!next.gates.has(key)) pendingGates.delete(key);
      }
      for (const key of next.gates.keys()) {
        if (!previous.gates.has(key)) pendingGates.add(key);
      }
      previous = next;
    }

    const runner = sampleRunner(ledgerDir, raw.runner);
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
    try {
      watcher = watchEvents(getEventsDir(ledgerDir), () => wake?.());
      watcher.on("error", () => {
        watcher.close();
        watcher = undefined;
        wake?.();
      });
    } catch {
      // Watching is only a wake-up hint; polling also observes the Runner lock.
    }
    while (true) {
      const expired = performance.now() >= deadline;
      result = scan();
      if (result.changed || expired) return result;
      await new Promise((resolve) => {
        wake = resolve;
        timer = setTimeout(
          resolve,
          Math.min(250, Math.max(0, deadline - performance.now())),
        );
      });
      clearTimeout(timer);
      wake = undefined;
    }
  } finally {
    clearTimeout(timer);
    watcher?.close();
  }
}
