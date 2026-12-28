import { getFlagString, getStrictOptionalString } from "./cli-shared.mjs";
import { makeError } from "./errors.mjs";
import { validateTaskPriority } from "./task-priority.mjs";
import { compareTaskIds, isTerminalStatus } from "./tower.mjs";
import { normalizeTaskTag } from "./task-tags.mjs";
import { normalizeResourceLockKey } from "./workspace.mjs";

export function parseTaskFocus(flags) {
  const workspace = getStrictOptionalString(flags, "workspace")?.trim();
  if (workspace?.includes("\0")) {
    throw new Error("Flag --workspace cannot contain a NUL character.");
  }
  const tag = getStrictOptionalString(flags, "tag");
  let normalizedTag = null;
  if (tag !== undefined) {
    try {
      normalizedTag = normalizeTaskTag(tag);
    } catch (error) {
      throw makeError("INVALID_ARGUMENT", `--tag: ${error.message}`);
    }
  }
  return {
    workspace: workspace ? normalizeResourceLockKey(workspace) : null,
    tag: normalizedTag,
  };
}

export function parsePriorityTaskFocus(flags) {
  const priority = getStrictOptionalString(flags, "priority", {
    allowEmpty: true,
  });
  return {
    ...parseTaskFocus(flags),
    priority: priority === undefined ? null : validateTaskPriority(priority),
  };
}

export function matchesTaskFocus(task, focus) {
  return (
    (!focus.priority || task.priority === focus.priority) &&
    (!focus.tag || task.tags.includes(focus.tag)) &&
    (!focus.workspace ||
      ((task.workspace?.mode === "dir" ||
        task.workspace?.mode === "git-worktree") &&
        task.workspace.path &&
        normalizeResourceLockKey(task.workspace.path) === focus.workspace))
  );
}

export function selectListedTasks(tasks, flags) {
  const focus = parsePriorityTaskFocus(flags);
  const kind = getFlagString(flags, "kind");
  const status = getFlagString(flags, "status");
  return [...tasks]
    .filter(
      (task) =>
        (!kind || task.kind === kind) &&
        (!status || task.status === status) &&
        (!flags.incomplete || !isTerminalStatus(task.status)) &&
        matchesTaskFocus(task, focus),
    )
    .sort((a, b) => compareTaskIds(a.id, b.id));
}

export function validateWaitFlags(flags) {
  const obsolete = [
    "parent",
    "blocks-parent",
    "no-blocks-parent",
    "reopen-parent",
  ].find((key) => Object.hasOwn(flags, key));
  if (obsolete) {
    throw makeError(
      "LEGACY_WAIT_SYNTAX",
      `--${obsolete} was removed. Use --tags/--tag for grouping, set-task-deps --at for waits, or reopen-stage to redo a stage.`,
    );
  }
  if (flags.status === "blocked") {
    throw makeError(
      "INVALID_ARGUMENT",
      "Blocked is not a lifecycle status. Use --blocked, optionally with --status active or backlog.",
    );
  }
  if (flags.blocked !== undefined && flags.blocked !== true) {
    throw makeError("INVALID_ARGUMENT", "Use --blocked without a value.");
  }
}
