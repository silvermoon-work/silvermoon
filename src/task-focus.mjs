import { getFlagString, getStrictOptionalString } from "./cli-shared.mjs";
import { compareTaskIds, isTerminalStatus } from "./tower.mjs";
import { normalizeTaskTag } from "./task-tags.mjs";
import { normalizeResourceLockKey } from "./workspace.mjs";

export function parseTaskFocus(flags) {
  const workspace = getStrictOptionalString(flags, "workspace")?.trim();
  if (workspace?.includes("\0")) {
    throw new Error("Flag --workspace cannot contain a NUL character.");
  }
  const tag = getStrictOptionalString(flags, "tag");
  return {
    workspace: workspace ? normalizeResourceLockKey(workspace) : null,
    tag: tag === undefined ? null : normalizeTaskTag(tag),
  };
}

export function matchesTaskFocus(task, focus) {
  return (
    (!focus.tag || task.tags.includes(focus.tag)) &&
    (!focus.workspace ||
      ((task.workspace?.mode === "dir" ||
        task.workspace?.mode === "git-worktree") &&
        task.workspace.path &&
        normalizeResourceLockKey(task.workspace.path) === focus.workspace))
  );
}

export function selectListedTasks(tasks, flags) {
  const focus = parseTaskFocus(flags);
  const kind = getFlagString(flags, "kind");
  const parent = getFlagString(flags, "parent");
  const status = getFlagString(flags, "status");
  return [...tasks]
    .filter(
      (task) =>
        (!kind || task.kind === kind) &&
        (!parent || task.parentId === parent) &&
        (!status || task.status === status) &&
        (!flags.incomplete || !isTerminalStatus(task.status)) &&
        matchesTaskFocus(task, focus),
    )
    .sort((a, b) => compareTaskIds(a.id, b.id));
}
