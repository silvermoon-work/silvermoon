function getProjectBlocker(next) {
  const items = next.needUserItems
    .filter((item) => item.taskId === null)
    .map(({ backlogIds, ...item }) =>
      backlogIds ? { ...item, backlogCount: backlogIds.length } : item,
    );
  if (next.kind !== "paused" && next.reason !== "no-tasks" && !items.length) {
    return null;
  }
  return {
    kind: next.kind,
    reason: next.reason,
    message: next.message ?? next.reason,
    items,
  };
}

export function statusTaskView(next, tasks, focused) {
  const taskCounts = {
    total: tasks.length,
    backlog: 0,
    active: 0,
    completed: 0,
    closed: 0,
  };
  for (const task of tasks) taskCounts[task.status] += 1;
  const projectBlocker = getProjectBlocker(next);
  if (!focused) return { taskCounts, projectBlocker, nextAction: next };

  const ids = new Set(tasks.map((task) => task.id));
  const scoped = {
    latestSeq: next.latestSeq,
    parallelizable: next.parallelizable.filter((item) => ids.has(item.taskId)),
    needUserItems: next.needUserItems.filter((item) => ids.has(item.taskId)),
    dependencyBlocks: next.dependencyBlocks.filter((item) =>
      ids.has(item.taskId),
    ),
  };
  let action;
  if (!tasks.length) {
    action = { kind: "empty" };
  } else if (taskCounts.completed + taskCounts.closed === tasks.length) {
    action = {
      kind: "done",
      completedCount: taskCounts.completed,
      closedCount: taskCounts.closed,
    };
  } else if (projectBlocker) {
    action = {
      kind: projectBlocker.kind,
      reason: projectBlocker.reason,
      message: projectBlocker.message,
      ...(next.backlogIds
        ? { backlogIds: next.backlogIds.filter((id) => ids.has(id)) }
        : {}),
    };
  } else if (scoped.parallelizable.length) {
    action = { kind: "dispatch" };
  } else if (scoped.needUserItems.length) {
    const { reason, message } = scoped.needUserItems[0];
    action = { kind: "need-user", reason, message };
  } else {
    action = {
      kind: "waiting",
      reason: "waiting",
      message: "No dispatchable actions in this task view.",
    };
  }
  return { taskCounts, projectBlocker, nextAction: { ...action, ...scoped } };
}
import {
  getFlagString,
  getMaxRejectionsFlag,
  resolveGateScope,
} from "../lib/core.mjs";

export function cliGateScope(
  flags,
  runner,
  adapter = getFlagString(flags, "adapter"),
) {
  return resolveGateScope(adapter, getMaxRejectionsFlag(flags), runner);
}

export function formatWaitTask(task) {
  const lines = [
    `#${task.id} ${task.title} (${task.status}; ${task.priority})${task.blocked ? " [blocked]" : ""}`,
  ];
  if (task.tags.length) lines.push(`  Tags: ${task.tags.join(", ")}`);
  for (const gate of task.gates) {
    const target = gate.target
      ? ` -> #${gate.target.taskId}${gate.target.stageId ? `:${gate.target.stageId}` : ""}`
      : "";
    lines.push(
      `  ${gate.at ?? "whole task"}: ${gate.kind}${target} (${gate.resolution})${gate.nextStep ? ` — ${gate.nextStep}` : ""}`,
    );
  }
  for (const edge of task.dependencies.filter(
    ({ scope }) => scope === "future",
  )) {
    lines.push(
      `  Future gate ${edge.at}: #${edge.taskId}${edge.stageId ? `:${edge.stageId}` : ""} (${edge.satisfied ? "satisfied" : "waiting"})`,
    );
  }
  return lines.join("\n");
}
