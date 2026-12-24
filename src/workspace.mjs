import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, normalize, resolve } from "node:path";

export function normalizeResourceLockKey(targetPath) {
  const normalized = normalize(resolve(targetPath));
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}

export function getTaskWorktreePath(ledgerDir, taskId) {
  return join(ledgerDir, "tasks", String(taskId), ".worktree");
}

export function getTaskWorktreeMetaPath(ledgerDir, taskId) {
  return join(ledgerDir, "tasks", String(taskId), ".worktree-meta.json");
}

export function getTaskBranchName(taskId) {
  return `silvermoon/task-${taskId}`;
}

function runGit(repoDir, args) {
  const res = spawnSync("git", args, {
    cwd: repoDir,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return {
    ok: res.status === 0,
    status: res.status,
    stdout: (res.stdout || "").trim(),
    stderr: (res.stderr || "").trim(),
    error: res.error || null,
  };
}

function resolveGitCommonDir(dir) {
  const res = runGit(dir, ["rev-parse", "--git-common-dir"]);
  if (!res.ok || !res.stdout) return null;
  return normalizeResourceLockKey(resolve(dir, res.stdout));
}

function verifyExistingWorktree({
  taskId,
  repoPath,
  worktreePath,
  metaPath,
  expectedBranch,
  expectedWorkspaceRevision,
}) {
  const repoCommon = resolveGitCommonDir(repoPath);
  const wtCommon = resolveGitCommonDir(worktreePath);
  if (!repoCommon || !wtCommon || repoCommon !== wtCommon) {
    const err = new Error(
      `Existing worktree for task ${taskId} (${worktreePath}) does not belong to target repo ${repoPath} (expected git-common-dir=${repoCommon}, actual=${wtCommon}). Clean up or migrate the worktree explicitly.`,
    );
    err.code = "WORKSPACE_MISMATCH";
    throw err;
  }

  const headBranch = runGit(worktreePath, [
    "rev-parse",
    "--abbrev-ref",
    "HEAD",
  ]);
  if (!headBranch.ok || headBranch.stdout !== expectedBranch) {
    const err = new Error(
      `Existing worktree for task ${taskId} is on branch "${headBranch.stdout || "unknown"}" (expected "${expectedBranch}"). Clean up or reset the worktree explicitly.`,
    );
    err.code = "WORKSPACE_MISMATCH";
    throw err;
  }

  if (!existsSync(metaPath)) {
    const err = new Error(
      `Existing worktree for task ${taskId} (${worktreePath}) is missing required metadata file ${metaPath}. Clean up or migrate the worktree explicitly.`,
    );
    err.code = "WORKSPACE_MISMATCH";
    throw err;
  }

  let meta;
  try {
    meta = JSON.parse(readFileSync(metaPath, "utf8"));
  } catch {
    meta = null;
  }
  if (
    !meta ||
    typeof meta.repoPath !== "string" ||
    typeof meta.branch !== "string" ||
    !Number.isInteger(meta.workspaceRevision) ||
    normalizeResourceLockKey(meta.repoPath) !==
      normalizeResourceLockKey(repoPath) ||
    meta.branch !== expectedBranch ||
    (expectedWorkspaceRevision !== undefined &&
      meta.workspaceRevision !== expectedWorkspaceRevision)
  ) {
    const err = new Error(
      `Existing worktree metadata mismatch or corruption for task ${taskId} (recorded repo=${meta?.repoPath}, branch=${meta?.branch}, rev=${meta?.workspaceRevision}; expected repo=${repoPath}, branch=${expectedBranch}, rev=${expectedWorkspaceRevision}). Clean up or migrate the worktree explicitly.`,
    );
    err.code = "WORKSPACE_MISMATCH";
    throw err;
  }
}

/**
 * Resolve runtime execution directory and resource lock key for a single task's workspace.
 * - `none`: neutral `<ledger>/tasks/<id>/`, never inherits Runner cwd.
 * - `dir`: normalized absolute path as `resourceLockKey` for serial scheduling.
 * - `git-worktree`: creates or reuses isolated task worktree & branch on demand.
 */
export function resolveWorkspaceRuntime(
  ledgerDir,
  task,
  { ensure = false } = {},
) {
  const ws = task.workspace || { mode: "none" };

  if (ws.mode === "none") {
    const taskDir = join(ledgerDir, "tasks", String(task.id));
    if (ensure) {
      mkdirSync(taskDir, { recursive: true });
    }
    return {
      mode: "none",
      cwd: taskDir,
      resourceLockKey: null,
      repoPath: null,
      worktreePath: null,
      branch: null,
    };
  }

  if (ws.mode === "dir") {
    const absDir = resolve(ws.path);
    if (ensure && !existsSync(absDir)) {
      throw new Error(
        `Workspace directory does not exist for task ${task.id}: ${absDir}`,
      );
    }
    return {
      mode: "dir",
      cwd: absDir,
      resourceLockKey: normalizeResourceLockKey(absDir),
      repoPath: absDir,
      worktreePath: null,
      branch: null,
    };
  }

  if (ws.mode === "git-worktree") {
    const repoPath = resolve(ws.path);
    const worktreePath = getTaskWorktreePath(ledgerDir, task.id);
    const metaPath = getTaskWorktreeMetaPath(ledgerDir, task.id);
    const branch = getTaskBranchName(task.id);

    if (ensure) {
      if (!existsSync(repoPath)) {
        throw new Error(
          `Git repository does not exist for task ${task.id}: ${repoPath}`,
        );
      }
      if (existsSync(worktreePath)) {
        verifyExistingWorktree({
          taskId: task.id,
          repoPath,
          worktreePath,
          metaPath,
          expectedBranch: branch,
          expectedWorkspaceRevision: task.workspaceRevision,
        });
      } else {
        mkdirSync(resolve(worktreePath, ".."), { recursive: true });
        const branchCheck = runGit(repoPath, [
          "show-ref",
          "--verify",
          "--quiet",
          `refs/heads/${branch}`,
        ]);
        let addRes;
        if (branchCheck.ok) {
          addRes = runGit(repoPath, ["worktree", "add", worktreePath, branch]);
        } else {
          const baseRef = ws.baseRef || "HEAD";
          addRes = runGit(repoPath, [
            "worktree",
            "add",
            "-b",
            branch,
            worktreePath,
            baseRef,
          ]);
        }
        if (!addRes.ok) {
          throw new Error(
            `Failed to create git worktree for task ${task.id} at ${worktreePath}: ${addRes.stderr || addRes.stdout}`,
          );
        }
        const gitCommonDir = resolveGitCommonDir(repoPath);
        writeFileSync(
          metaPath,
          `${JSON.stringify(
            {
              taskId: String(task.id),
              repoPath,
              gitCommonDir,
              branch,
              workspaceRevision: task.workspaceRevision,
              createdAt: new Date().toISOString(),
            },
            null,
            2,
          )}\n`,
          "utf8",
        );
      }
    }

    return {
      mode: "git-worktree",
      cwd: worktreePath,
      resourceLockKey: null, // isolated per-task worktree
      repoPath,
      worktreePath,
      branch,
    };
  }

  throw new Error(`Unsupported workspace mode: "${ws.mode}"`);
}

export function cleanupTaskWorktree(ledgerDir, task) {
  const ws = task.workspace || { mode: "none" };
  if (ws.mode !== "git-worktree") {
    return { cleaned: false, reason: "not-git-worktree" };
  }
  const repoPath = resolve(ws.path);
  const worktreePath = getTaskWorktreePath(ledgerDir, task.id);
  const metaPath = getTaskWorktreeMetaPath(ledgerDir, task.id);
  if (!existsSync(worktreePath)) {
    rmSync(metaPath, { force: true });
    return { cleaned: false, reason: "absent" };
  }
  if (existsSync(repoPath)) {
    const res = runGit(repoPath, [
      "worktree",
      "remove",
      "--force",
      worktreePath,
    ]);
    if (res.ok) {
      rmSync(metaPath, { force: true });
      return { cleaned: true, worktreePath };
    }
  }
  rmSync(worktreePath, { recursive: true, force: true });
  rmSync(metaPath, { force: true });
  if (existsSync(repoPath)) {
    runGit(repoPath, ["worktree", "prune"]);
  }
  return { cleaned: true, worktreePath };
}
