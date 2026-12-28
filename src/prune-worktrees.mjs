import { lstatSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { containsPath, requireLedger } from "./config.mjs";
import {
  assertLedgerInitialized,
  getLedgerLockPath,
  loadLedgerState,
  withExclusiveLock,
} from "./events.mjs";
import { isCanonicalTaskId, isTerminalStatus } from "./tower.mjs";
import { guardProjectAccess } from "./project-maintenance.mjs";
import {
  assertWorktreeIdle,
  getTaskWorktreePath,
  git,
  gitText,
  inspectWorkspacePath,
  integrationRef,
  matchingRegistration,
  mismatch,
  readWorktreeRecord,
  realWorkspacePath,
  verifyWorktree,
  withRepositoryLock,
  workspaceError,
  worktreeContext,
  writeWorkspaceRecord,
} from "./workspace.mjs";

const skipped = new Set([
  "IN_USE",
  "NOT_TERMINAL",
  "NOT_GIT_WORKTREE",
  "WORKSPACE_MISMATCH",
  "DIRTY",
  "IGNORED_PRESENT",
  "UNVERIFIABLE",
  "NOT_MERGED",
  "OTHER_PRUNE_CANDIDATES",
]);
const oidPattern = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;

function assertClean(ctx) {
  const cwd = ctx.worktreePath;
  for (const name of [
    "MERGE_HEAD",
    "CHERRY_PICK_HEAD",
    "REVERT_HEAD",
    "REBASE_HEAD",
    "rebase-apply",
    "rebase-merge",
    "sequencer",
    "BISECT_START",
    "index.lock",
  ]) {
    const path = gitText(cwd, [
      "rev-parse",
      "--path-format=absolute",
      "--git-path",
      name,
    ]);
    if (!isAbsolute(path) || lstatSync(path, { throwIfNoEntry: false })) {
      throw workspaceError(
        "UNVERIFIABLE",
        `Worktree has an in-progress Git operation (${name}) at ${cwd}.`,
      );
    }
  }
  const sparse = gitText(
    cwd,
    ["config", "--type=bool", "--get", "core.sparseCheckout"],
    { statuses: [0, 1] },
  );
  if (sparse === "true")
    throw workspaceError("UNVERIFIABLE", `Sparse checkout at ${cwd}.`);
  const index = git(cwd, ["ls-files", "-v", "--stage", "-z"]).stdout;
  let start = 0;
  for (let i = 0; i < index.length; i++) {
    if (index[i] !== 0) continue;
    const prefix = index.subarray(start, start + 8).toString("ascii");
    if (!/^H (?:100644|100755|120000)$/.test(prefix)) {
      throw workspaceError(
        "UNVERIFIABLE",
        `Submodule, hidden or unmerged index entry at ${cwd}.`,
      );
    }
    start = i + 1;
  }
  if (start !== index.length)
    throw workspaceError(
      "UNVERIFIABLE",
      `Incomplete Git index output at ${cwd}.`,
    );
  const { stdout: status, stderr } = git(cwd, [
    "status",
    "--porcelain=v1",
    "-z",
    "--untracked-files=all",
    "--ignored=matching",
    "--ignore-submodules=none",
    "--no-renames",
  ]);
  if (stderr.length) {
    throw workspaceError(
      "UNVERIFIABLE",
      `Cannot verify a complete Git status scan at ${cwd}: ${stderr.toString("utf8").trim()}`,
    );
  }
  if (!status.length) return;
  const items = status.toString("utf8").split("\0");
  if (items.at(-1) !== "")
    throw workspaceError("UNVERIFIABLE", `Incomplete Git status at ${cwd}.`);
  items.pop();
  const ignored = items.filter((item) => item.startsWith("!! "));
  if (ignored.length) {
    const examples = ignored
      .slice(0, 3)
      .map((item) => JSON.stringify(item.slice(3)))
      .join(", ");
    throw workspaceError(
      "IGNORED_PRESENT",
      `Ignored files at ${cwd}: ${examples}. Back up private files and move disposable build output out of the worktree before retrying.`,
    );
  }
  throw workspaceError("DIRTY", `Uncommitted or untracked work at ${cwd}.`);
}

function commitOid(repo, ref) {
  const oid = gitText(repo, [
    "rev-parse",
    "--verify",
    "--end-of-options",
    `${ref}^{commit}`,
  ]);
  if (!oidPattern.test(oid))
    throw workspaceError(
      "UNVERIFIABLE",
      `Invalid commit for ${ref} at ${repo}.`,
    );
  return oid;
}

function verifyMerged(ctx, task, meta, registration) {
  verifyWorktree(ctx, registration, meta);
  assertClean(ctx);
  const repo = meta.repoPath;
  const headOid = commitOid(repo, `refs/heads/${meta.branch}`);
  const target = integrationRef(repo, task.workspace.baseRef, meta.branch);
  if (
    registration.HEAD !== headOid ||
    commitOid(ctx.worktreePath, "HEAD") !== headOid ||
    !target ||
    target !== meta.integrationRef ||
    gitText(repo, ["rev-parse", "--is-shallow-repository"]) !== "false"
  ) {
    throw workspaceError(
      "UNVERIFIABLE",
      `Cannot verify complete history and the integration target for ${ctx.worktreePath}.`,
    );
  }
  const targetOid = commitOid(repo, target);
  if (target.startsWith("refs/remotes/origin/")) {
    const remoteRef = `refs/heads/${target.slice("refs/remotes/origin/".length)}`;
    const remote = gitText(
      repo,
      ["ls-remote", "--exit-code", "--refs", "origin", remoteRef],
      { statuses: [0, 2, 128] },
    );
    if (remote !== `${targetOid}\t${remoteRef}`) {
      throw workspaceError(
        "UNVERIFIABLE",
        `Cannot confirm ${target} at the local tip. Check connectivity and synchronize the tracking branch.`,
      );
    }
  }
  if (
    git(repo, ["merge-base", "--is-ancestor", headOid, targetOid], {
      statuses: [0, 1],
    }).status === 1
  ) {
    throw workspaceError(
      "NOT_MERGED",
      `${headOid} is not an ancestor of ${target} (${targetOid}).`,
    );
  }
  assertPruneIsolated(repo);
  return { headOid, targetOid };
}

function assertPruneIsolated(repo) {
  const probe = git(repo, [
    "worktree",
    "prune",
    "--dry-run",
    "--verbose",
    "--expire",
    "never",
  ]);
  if (probe.stdout.length || probe.stderr.length) {
    throw workspaceError(
      "OTHER_PRUNE_CANDIDATES",
      `Git prune could affect another registration in ${repo}; inspect git worktree list before retrying.`,
    );
  }
}

function checkOtherUsers(state, task, ctx, storage, cwd) {
  if (
    containsPath(ctx.worktreePath, cwd) ||
    containsPath(ctx.worktreeRealPath, realWorkspacePath(cwd))
  ) {
    throw workspaceError("IN_USE", `Invoke from outside ${ctx.worktreePath}.`);
  }
  for (const other of state.tasks.values()) {
    if (other.id === task.id || isTerminalStatus(other.status)) continue;
    const paths = other.workspace?.path ? [other.workspace.path] : [];
    if (other.workspace?.mode === "git-worktree") {
      paths.push(
        getTaskWorktreePath(
          storage.paths.worktreeDir.path,
          state.project.slug,
          other.id,
        ),
      );
    }
    for (const path of paths) {
      const { physical } = inspectWorkspacePath("other task workspace", path);
      if (
        containsPath(ctx.worktreeRealPath, physical) ||
        (other.workspace.mode === "dir" &&
          containsPath(physical, ctx.worktreeRealPath))
      ) {
        throw workspaceError(
          "IN_USE",
          `Task ${other.id} uses ${path}, which overlaps ${ctx.worktreePath}.`,
        );
      }
    }
  }
}

// The Runner lease spans preflight, final revalidation, and removal. During
// preflight, the repository lock is released before reacquiring the ledger lock.
export async function pruneTaskWorktree({
  storage,
  taskId,
  dryRun = false,
  cwd = process.cwd(),
}) {
  return runPrune({ storage, taskId, dryRun, cwd });
}

export function pruneUnderArchiveLocks({
  storage,
  taskId,
  dryRun,
  cwd,
  check,
}) {
  return runPrune({ storage, taskId, dryRun, cwd, check });
}

async function runPrune({ storage, taskId, dryRun, cwd, check }) {
  const result = {
    ok: false,
    taskId,
    status: "failed",
    reason: null,
    worktreePath: null,
    removed: false,
    pruned: false,
    hint: null,
  };
  try {
    if (!isCanonicalTaskId(taskId))
      throw workspaceError(
        "INVALID_TASK",
        "Provide a positive decimal --task ID.",
      );
    const ledger = requireLedger(storage);
    assertLedgerInitialized(ledger);
    const validate = check ?? guardProjectAccess(ledger).check;
    const withLedger = (fn) =>
      check
        ? fn()
        : withExclusiveLock(getLedgerLockPath(ledger), fn, { validate });
    const withRunner = (fn) =>
      check
        ? fn()
        : withExclusiveLock(join(ledger, ".runner.lock"), fn, {
            timeoutMs: 200,
            validate,
          });
    const inspect = () => {
      const state = loadLedgerState(ledger);
      const task = state.tasks.get(String(taskId));
      if (!task)
        throw workspaceError("INVALID_TASK", `Unknown task ${taskId}.`);
      if (!isTerminalStatus(task.status))
        throw workspaceError(
          "NOT_TERMINAL",
          `Task ${taskId} is ${task.status}.`,
        );
      if (task.workspace?.mode !== "git-worktree")
        throw workspaceError(
          "NOT_GIT_WORKTREE",
          `Task ${taskId} does not use a Git worktree.`,
        );
      assertWorktreeIdle(ledger, taskId);
      result.worktreePath = getTaskWorktreePath(
        storage.paths.worktreeDir.path,
        state.project.slug,
        task.id,
      );
      const ctx = worktreeContext(ledger, task, state.project.slug, storage);
      checkOtherUsers(state, task, ctx, storage, cwd);
      const meta = readWorktreeRecord(ctx);
      if (!meta) throw mismatch(ctx.worktreePath, "missing worktree metadata");
      return { task, ctx, meta };
    };
    const evaluate = ({ task, ctx, meta }) => {
      const registration = matchingRegistration(ctx);
      if (
        (meta.phase === "removing" ||
          meta.phase === "prunePending" ||
          meta.phase === "removed") &&
        !ctx.exists &&
        !registration
      ) {
        assertWorktreeAbsent(ctx);
        result.removed = true;
        assertBranchPreserved(ctx, meta);
        if (meta.phase !== "removed") assertPruneIsolated(meta.repoPath);
        return { recovery: true };
      }
      if (!["ready", "removing"].includes(meta.phase)) {
        throw mismatch(
          ctx.worktreePath,
          `unexpected directory or registration in phase ${meta.phase}`,
        );
      }
      return {
        recovery: false,
        ...verifyMerged(ctx, task, meta, registration),
      };
    };
    const outcome = await withRunner(async () => {
      const initial = await withLedger(inspect);
      const preflight = await withRepositoryLock(initial.meta, () =>
        evaluate(initial),
      );
      if (dryRun) {
        if (preflight.recovery) result.removed = true;
        if (initial.meta.phase === "removed") result.pruned = true;
        return initial.meta.phase === "removed" ? "alreadyRemoved" : "eligible";
      }
      return withLedger(async () => {
        const final = inspect();
        if (JSON.stringify(final.meta) !== JSON.stringify(initial.meta)) {
          throw mismatch(
            final.ctx.worktreePath,
            "worktree metadata changed after preflight",
          );
        }
        return withRepositoryLock(final.meta, () => {
          // Reread under both locks; acquiring the repository lock can wait.
          const current = inspect();
          const { ctx, meta } = current;
          if (JSON.stringify(meta) !== JSON.stringify(final.meta)) {
            throw mismatch(
              ctx.worktreePath,
              "worktree metadata changed while locking the repository",
            );
          }
          const proof = evaluate(current);
          if (JSON.stringify(proof) !== JSON.stringify(preflight)) {
            throw mismatch(
              ctx.worktreePath,
              "Git evidence changed after preflight",
            );
          }
          if (meta.phase === "removed") {
            result.removed = true;
            result.pruned = true;
            return "alreadyRemoved";
          }
          if (!proof.recovery) {
            Object.assign(meta, {
              phase: "removing",
              headOid: proof.headOid,
              targetOid: proof.targetOid,
            });
            writeWorkspaceRecord(ctx.metaPath, meta);
            const check = inspect();
            const evidence = evaluate(check);
            if (
              JSON.stringify(check.meta) !== JSON.stringify(meta) ||
              JSON.stringify(evidence) !== JSON.stringify(proof)
            ) {
              throw mismatch(
                ctx.worktreePath,
                "worktree changed immediately before removal",
              );
            }
            validate();
            git(meta.repoPath, ["worktree", "remove", "--", ctx.worktreePath], {
              path: ctx.worktreePath,
            });
            assertRemoved(ctx, meta);
          }
          result.removed = true;
          if (meta.phase !== "prunePending")
            writeWorkspaceRecord(ctx.metaPath, {
              ...meta,
              phase: "prunePending",
            });
          assertPruneIsolated(meta.repoPath);
          validate();
          git(meta.repoPath, ["worktree", "prune", "--expire", "never"]);
          assertRemoved(ctx, meta);
          result.pruned = true;
          writeWorkspaceRecord(ctx.metaPath, { ...meta, phase: "removed" });
          return "removed";
        });
      });
    });
    return { ...result, ok: true, status: outcome };
  } catch (err) {
    const reason =
      err.code === "LOCK_TIMEOUT" ? "IN_USE" : (err.code ?? "ERROR");
    return {
      ...result,
      reason,
      status: skipped.has(reason) && !result.removed ? "skipped" : "failed",
      hint:
        reason === "IN_USE"
          ? `${err.message} Stop the Runner and verify no worker or editor is using the worktree.`
          : err.message,
      ...(err.details && { details: err.details }),
    };
  }
}

function assertRemoved(ctx, meta) {
  assertWorktreeAbsent(ctx);
  assertBranchPreserved(ctx, meta);
}

function assertWorktreeAbsent(ctx) {
  if (
    lstatSync(ctx.worktreePath, { throwIfNoEntry: false }) ||
    matchingRegistration(ctx)
  ) {
    throw mismatch(
      ctx.worktreePath,
      "cannot confirm removal of both the directory and Git registration",
    );
  }
}

function assertBranchPreserved(ctx, meta) {
  if (
    !oidPattern.test(meta.headOid ?? "") ||
    !oidPattern.test(meta.targetOid ?? "") ||
    commitOid(meta.repoPath, `refs/heads/${meta.branch}`) !== meta.headOid
  ) {
    throw mismatch(ctx.worktreePath, "cannot confirm the preserved branch");
  }
}
