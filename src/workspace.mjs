import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, join, normalize, resolve } from "node:path";
import { atomicWriteSync } from "./atomic-write.mjs";
import {
  assertDisjoint,
  assertStorage,
  inspectStoragePath,
  normalizeStoragePath,
  resolveStorage,
  slugifyProjectName,
  storageError,
} from "./config.mjs";
import { loadLedgerState, withExclusiveLock } from "./events.mjs";
import { isCanonicalTaskId } from "./tower.mjs";

const utf8 = new TextDecoder("utf-8", { fatal: true });
const instanceMarker = "silvermoon-worktree-instance";
const instanceIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function normalizeResourceLockKey(targetPath) {
  const normalized = normalize(resolve(targetPath));
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}

export function samePath(a, b) {
  return (
    typeof a === "string" &&
    isAbsolute(a) &&
    typeof b === "string" &&
    isAbsolute(b) &&
    normalizeResourceLockKey(a) === normalizeResourceLockKey(b)
  );
}

// On Windows only the native resolver expands 8.3 names.
export const realWorkspacePath =
  process.platform === "win32" ? realpathSync.native : realpathSync;

export function inspectWorkspacePath(field, path, options = {}) {
  return inspectStoragePath(field, path, {
    ...options,
    resolvePhysical: realWorkspacePath,
  });
}

function sameRecordedPhysicalPath(recorded, expected) {
  if (samePath(recorded, expected)) return true;
  if (
    process.platform !== "win32" ||
    typeof recorded !== "string" ||
    !isAbsolute(recorded)
  )
    return false;
  try {
    // Older records may retain 8.3 names, but must not follow a new redirect.
    return (
      samePath(realpathSync(recorded), recorded) &&
      samePath(realWorkspacePath(recorded), expected)
    );
  } catch (cause) {
    if (cause.code === "ENOENT" || cause.code === "ENOTDIR") return false;
    throw cause;
  }
}

export function getTaskWorktreePath(worktreeDir, slug, taskId) {
  if (!isCanonicalTaskId(taskId) || typeof slug !== "string") {
    throw new Error(
      "Worktree location requires a project slug and canonical task ID.",
    );
  }
  return normalizeStoragePath(
    join(slugifyProjectName(slug), `task-${taskId}`),
    worktreeDir,
    "worktreeDir",
  );
}

export function getTaskWorktreeMetaPath(ledgerDir, taskId) {
  if (!isCanonicalTaskId(taskId)) throw new Error("Invalid worktree task ID.");
  const taskDir = join(ledgerDir, "tasks", String(taskId));
  inspectStoragePath("ledger task directory", taskDir, {
    noLinksBelow: ledgerDir,
  });
  return join(taskDir, ".worktree-meta.json");
}

export function getTaskBranchName(taskId) {
  return `silvermoon/task-${taskId}`;
}

export function workspaceError(code, message) {
  return Object.assign(new Error(message), { code });
}

export function mismatch(path, detail) {
  return workspaceError(
    "WORKSPACE_MISMATCH",
    `${path}: ${detail}. Restore the original settings and verify the Git registration manually.`,
  );
}

export function git(repo, args, { statuses = [0], path = repo } = {}) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)),
  );
  const res = spawnSync(
    "git",
    ["--no-replace-objects", "-c", "core.fsmonitor=false", ...args],
    {
      cwd: repo,
      env: {
        ...env,
        GIT_TERMINAL_PROMPT: "0",
        GCM_INTERACTIVE: "Never",
        GIT_OPTIONAL_LOCKS: "0",
        GIT_SSH_COMMAND: "ssh -o BatchMode=yes",
        LC_ALL: "C",
      },
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 15_000,
      maxBuffer: 8 * 1024 * 1024,
    },
  );
  if (res.error || !statuses.includes(res.status)) {
    const cause =
      res.error ??
      Object.assign(
        new Error(
          res.stderr?.toString("utf8").trim() ||
            `Git exited with ${res.status ?? res.signal}`,
        ),
        { code: res.status ?? res.signal },
      );
    throw storageError(
      "GIT_FAILED",
      "git-worktree",
      path,
      `git ${args.slice(0, 2).join(" ")}`,
      cause,
    );
  }
  return res;
}

export function gitText(repo, args, options) {
  const text = utf8.decode(git(repo, args, options).stdout);
  return text.replace(process.platform === "win32" ? /\r?\n$/ : /\n$/, "");
}

export function repository(path) {
  const repoPath = realWorkspacePath(path);
  const root = gitText(repoPath, ["rev-parse", "--show-toplevel"]);
  if (!samePath(realWorkspacePath(root), repoPath)) {
    throw mismatch(path, "configured source is not the Git working tree root");
  }
  const gitCommonDir = realWorkspacePath(
    gitText(repoPath, [
      "rev-parse",
      "--path-format=absolute",
      "--git-common-dir",
    ]),
  );
  return { repoPath, gitCommonDir };
}

export function withRepositoryLock(repo, fn) {
  return withExclusiveLock(
    join(repo.gitCommonDir, "silvermoon-worktrees.lock"),
    fn,
  );
}

export function worktreeList(repo) {
  const raw = git(repo, ["worktree", "list", "--porcelain", "-z"]).stdout;
  const records = [];
  let record = null;
  let start = 0;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] !== 0) continue;
    const line = utf8.decode(raw.subarray(start, i));
    start = i + 1;
    if (!line && record) {
      if (
        !record.path ||
        (!record.bare &&
          !/^(?:[\da-f]{40}|[\da-f]{64})$/.test(record.HEAD ?? ""))
      ) {
        throw mismatch(repo, "incomplete Git worktree record");
      }
      records.push(record);
      record = null;
      continue;
    }
    const split = line.indexOf(" ");
    const key = split === -1 ? line : line.slice(0, split);
    const value = split === -1 ? true : line.slice(split + 1);
    if (
      key === "worktree" &&
      !record &&
      typeof value === "string" &&
      isAbsolute(value)
    ) {
      record = { path: value };
    } else if (
      record &&
      ["HEAD", "branch", "bare", "detached", "locked", "prunable"].includes(
        key,
      ) &&
      !Object.hasOwn(record, key)
    ) {
      record[key] = value;
    } else {
      throw mismatch(repo, "unexpected Git worktree registry format");
    }
  }
  if (record || start !== raw.length || !records.length) {
    throw mismatch(repo, "incomplete Git worktree registry");
  }
  return records;
}

function readRegularJson(path) {
  const st = lstatSync(path, { throwIfNoEntry: false });
  if (!st) return null;
  if (!st.isFile()) throw mismatch(path, "expected a regular metadata file");
  try {
    const value = JSON.parse(utf8.decode(readFileSync(path)));
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("expected an object");
    }
    return value;
  } catch (cause) {
    throw mismatch(path, `cannot read metadata: ${cause.message}`);
  }
}

export function writeWorkspaceRecord(path, value) {
  try {
    atomicWriteSync(path, `${JSON.stringify(value, null, 2)}\n`);
  } catch (cause) {
    throw storageError(
      "PATH_ACCESS",
      "worktree metadata",
      path,
      "Persist",
      cause,
    );
  }
}

function occupancyPath(ledgerDir, taskId) {
  return join(
    dirname(getTaskWorktreeMetaPath(ledgerDir, taskId)),
    ".worktree-in-use.json",
  );
}

export function assertWorktreeIdle(ledgerDir, taskId) {
  const path = occupancyPath(ledgerDir, taskId);
  if (lstatSync(path, { throwIfNoEntry: false })) {
    throw workspaceError(
      "IN_USE",
      `Worktree execution has not been confirmed stopped: ${path}. Verify the worker and its children are no longer running.`,
    );
  }
}

export function markWorktreeInUse(ledgerDir, pkt) {
  assertWorktreeIdle(ledgerDir, pkt.taskId);
  writeWorkspaceRecord(occupancyPath(ledgerDir, pkt.taskId), {
    dispatchId: pkt.dispatchId,
    workspaceRevision: pkt.workspaceRevision,
  });
}

export function clearWorktreeInUse(ledgerDir, pkt) {
  const path = occupancyPath(ledgerDir, pkt.taskId);
  const record = readRegularJson(path);
  if (
    record?.dispatchId !== pkt.dispatchId ||
    record?.workspaceRevision !== pkt.workspaceRevision
  ) {
    throw mismatch(path, "dispatch occupancy changed before confirmed exit");
  }
  unlinkSync(path);
}

export function integrationRef(repo, baseRef, branch) {
  const hasOrigin = gitText(repo, ["remote"]).split(/\r?\n/).includes("origin");
  const target = baseRef || "main";
  if (target === "HEAD" || /^[\da-f]{7,64}$/i.test(target)) return null;
  const requested = target.replace(
    /^(?:refs\/heads\/|(?:refs\/remotes\/)?origin\/)/,
    "",
  );
  if (requested === branch || requested.startsWith("refs/")) return null;
  const local = `refs/heads/${requested}`;
  const tracked = `refs/remotes/origin/${requested}`;
  const ref = hasOrigin ? tracked : local;
  if (git(repo, ["check-ref-format", ref], { statuses: [0, 1] }).status !== 0)
    return null;
  if (baseRef) {
    const sym = git(
      repo,
      [
        "rev-parse",
        "--verify",
        "--symbolic-full-name",
        "--end-of-options",
        baseRef,
      ],
      { statuses: [0, 128] },
    );
    if (sym.status !== 0 || sym.stderr.length) return null;
    const resolved = utf8.decode(sym.stdout).replace(/\r?\n$/, "");
    if (resolved !== local && (!hasOrigin || resolved !== tracked)) return null;
  }
  return git(repo, ["show-ref", "--verify", "--quiet", ref], {
    statuses: [0, 1],
  }).status === 0
    ? ref
    : null;
}

export function worktreeContext(ledgerDir, task, projectSlug, storage) {
  assertStorage(storage, ["configHome", "dataDir", "worktreeDir", "ledger"]);
  const worktreeDir = storage.paths.worktreeDir.path;
  const worktreePath = getTaskWorktreePath(worktreeDir, projectSlug, task.id);
  const location = inspectWorkspacePath("worktreeDir", worktreePath, {
    noLinksBelow: worktreeDir,
  });
  const ledgerRealPath = realWorkspacePath(ledgerDir);
  const worktreeDirRealPath = inspectWorkspacePath(
    "worktreeDir",
    worktreeDir,
  ).physical;
  assertDisjoint("worktreeDir", location.physical, "ledger", ledgerRealPath);
  const repo = repository(task.workspace.path);
  assertDisjoint(
    "worktreeDir",
    location.physical,
    "source repository",
    repo.repoPath,
  );
  return {
    worktreePath,
    worktreeRealPath: location.physical,
    exists: location.exists,
    metaPath: getTaskWorktreeMetaPath(ledgerDir, task.id),
    expected: {
      version: 2,
      taskId: String(task.id),
      workspaceRevision: task.workspaceRevision,
      projectSlug,
      ledgerRealPath,
      ...repo,
      worktreeDirRealPath,
      worktreePath,
      worktreeRealPath: location.physical,
      branch: getTaskBranchName(task.id),
    },
  };
}

export function readWorktreeRecord(ctx) {
  const meta = readRegularJson(ctx.metaPath);
  if (!meta) return null;
  for (const [key, expected] of Object.entries(ctx.expected)) {
    const equal = [
      "ledgerRealPath",
      "repoPath",
      "gitCommonDir",
      "worktreeDirRealPath",
      "worktreeRealPath",
    ].includes(key)
      ? sameRecordedPhysicalPath(meta[key], expected)
      : key === "worktreePath"
        ? samePath(meta[key], expected)
        : meta[key] === expected;
    if (
      !equal &&
      !(
        key === "worktreeRealPath" &&
        process.platform === "win32" &&
        !ctx.exists &&
        // A removed checkout can only be resolved through its existing parent.
        samePath(
          meta[key],
          inspectStoragePath("worktreeDir", ctx.worktreePath).physical,
        )
      )
    )
      throw mismatch(ctx.worktreePath, `recorded ${key} does not match`);
  }
  if (
    typeof meta.instanceId !== "string" ||
    !instanceIdPattern.test(meta.instanceId)
  ) {
    throw mismatch(
      ctx.worktreePath,
      "missing or invalid recorded worktree instance ID",
    );
  }
  if (
    !["ready", "removing", "prunePending", "removed"].includes(meta.phase) ||
    typeof meta.gitDir !== "string" ||
    !isAbsolute(meta.gitDir) ||
    typeof meta.createdAt !== "string" ||
    (meta.integrationRef !== null && typeof meta.integrationRef !== "string")
  ) {
    throw mismatch(ctx.worktreePath, "invalid worktree metadata");
  }
  return meta;
}

export function matchingRegistration(ctx) {
  const matches = worktreeList(ctx.expected.repoPath)
    .map((entry, index) => ({ entry, index }))
    .filter(
      ({ entry }) =>
        samePath(entry.path, ctx.worktreePath) ||
        samePath(
          inspectWorkspacePath("registered worktree", entry.path).physical,
          ctx.worktreeRealPath,
        ),
    );
  if (!matches.length) return null;
  const [{ entry, index }] = matches;
  if (
    matches.length !== 1 ||
    index === 0 ||
    entry.bare ||
    entry.detached ||
    entry.prunable !== undefined ||
    entry.branch !== `refs/heads/${ctx.expected.branch}`
  ) {
    throw mismatch(
      ctx.worktreePath,
      "Git registration is not the expected linked worktree",
    );
  }
  if (entry.locked !== undefined)
    throw workspaceError(
      "IN_USE",
      `Git worktree is locked: ${ctx.worktreePath}`,
    );
  return entry;
}

export function verifyWorktree(ctx, registration, meta) {
  const { worktreePath, expected } = ctx;
  if (!ctx.exists || !registration)
    throw mismatch(
      worktreePath,
      "directory and Git registration were not both found",
    );
  const root = gitText(worktreePath, ["rev-parse", "--show-toplevel"]);
  const common = realWorkspacePath(
    gitText(worktreePath, [
      "rev-parse",
      "--path-format=absolute",
      "--git-common-dir",
    ]),
  );
  const gitDir = realWorkspacePath(
    gitText(worktreePath, ["rev-parse", "--absolute-git-dir"]),
  );
  const dotGit = join(ctx.worktreeRealPath, ".git");
  const backlink = utf8
    .decode(readFileSync(join(gitDir, "gitdir")))
    .replace(process.platform === "win32" ? /\r?\n$/ : /\n$/, "");
  const branch = gitText(worktreePath, ["symbolic-ref", "HEAD"]);
  if (
    !samePath(realWorkspacePath(root), ctx.worktreeRealPath) ||
    !samePath(common, expected.gitCommonDir) ||
    !samePath(dirname(gitDir), join(common, "worktrees")) ||
    !lstatSync(dotGit).isFile() ||
    !samePath(realWorkspacePath(resolve(gitDir, backlink)), dotGit) ||
    branch !== registration.branch ||
    (meta && !sameRecordedPhysicalPath(meta.gitDir, gitDir))
  ) {
    throw mismatch(worktreePath, "Git directory identity or branch changed");
  }
  if (meta) {
    const markerPath = join(gitDir, instanceMarker);
    let marker;
    try {
      if (lstatSync(markerPath, { throwIfNoEntry: false })?.isFile())
        marker = readFileSync(markerPath, "utf8");
    } catch (cause) {
      throw mismatch(
        worktreePath,
        `cannot read Git worktree instance marker: ${cause.message}`,
      );
    }
    if (marker !== `${meta.instanceId}\n`) {
      throw mismatch(
        worktreePath,
        "Git worktree instance marker is missing or does not match",
      );
    }
  }
  return gitDir;
}

function ensureTaskWorktree(ledgerDir, task, projectSlug, storage) {
  const original = worktreeContext(ledgerDir, task, projectSlug, storage);
  return withRepositoryLock(original.expected, () => {
    const ctx = worktreeContext(ledgerDir, task, projectSlug, storage);
    if (!samePath(ctx.expected.gitCommonDir, original.expected.gitCommonDir)) {
      throw mismatch(
        ctx.worktreePath,
        "source Git directory changed while acquiring the lock",
      );
    }
    assertWorktreeIdle(ledgerDir, task.id);
    const meta = readWorktreeRecord(ctx);
    const registration = matchingRegistration(ctx);
    if (meta) {
      if (meta.phase !== "ready")
        throw mismatch(ctx.worktreePath, `record is in phase ${meta.phase}`);
      verifyWorktree(ctx, registration, meta);
      return;
    }
    if (ctx.exists || registration)
      throw mismatch(
        ctx.worktreePath,
        "missing required metadata for occupied worktree",
      );
    const { repoPath, branch } = ctx.expected;
    if (
      git(
        repoPath,
        ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`],
        {
          statuses: [0, 1],
        },
      ).status === 0
    ) {
      throw mismatch(
        ctx.worktreePath,
        `task branch ${branch} exists without bound metadata`,
      );
    }
    const parent = dirname(ctx.worktreePath);
    try {
      mkdirSync(parent, { recursive: true });
    } catch (cause) {
      throw storageError("PATH_ACCESS", "worktreeDir", parent, "Create", cause);
    }
    const before = worktreeContext(ledgerDir, task, projectSlug, storage);
    if (
      before.exists ||
      !samePath(before.worktreeRealPath, ctx.worktreeRealPath) ||
      !samePath(before.expected.gitCommonDir, ctx.expected.gitCommonDir)
    ) {
      throw mismatch(
        ctx.worktreePath,
        "worktree or repository location changed before creation",
      );
    }
    const baseRef = task.workspace.baseRef;
    const target = integrationRef(repoPath, baseRef, branch);
    const startPoint = gitText(repoPath, [
      "rev-parse",
      "--verify",
      "--end-of-options",
      `${baseRef || "HEAD"}^{commit}`,
    ]);
    git(
      repoPath,
      ["worktree", "add", "-b", branch, "--", ctx.worktreePath, startPoint],
      { path: ctx.worktreePath },
    );
    try {
      const after = worktreeContext(ledgerDir, task, projectSlug, storage);
      if (
        !samePath(after.worktreeRealPath, ctx.worktreeRealPath) ||
        !samePath(after.expected.gitCommonDir, ctx.expected.gitCommonDir)
      ) {
        throw mismatch(
          ctx.worktreePath,
          "worktree or repository location changed after creation",
        );
      }
      const gitDir = verifyWorktree(after, matchingRegistration(after), null);
      // Git removes this private directory when the linked worktree is removed.
      const instanceId = randomUUID();
      writeFileSync(join(gitDir, instanceMarker), `${instanceId}\n`, {
        flag: "wx",
        flush: true,
      });
      writeWorkspaceRecord(ctx.metaPath, {
        ...after.expected,
        gitDir,
        instanceId,
        integrationRef: target,
        createdAt: new Date().toISOString(),
        phase: "ready",
      });
    } catch (cause) {
      throw storageError(
        cause.code ?? "WORKSPACE_MISMATCH",
        "worktreeDir",
        ctx.worktreePath,
        "Git created a worktree; verify the retained worktree and metadata manually",
        cause,
      );
    }
  });
}

export function resolveWorkspaceRuntime(
  ledgerDir,
  task,
  { ensure = false, storage, projectSlug } = {},
) {
  const ws = task.workspace || { mode: "none" };
  if (ws.mode === "none" || ws.mode === "dir") {
    const cwd =
      ws.mode === "none"
        ? join(ledgerDir, "tasks", String(task.id))
        : resolve(ws.path);
    if (ensure && ws.mode === "none") mkdirSync(cwd, { recursive: true });
    if (ensure && ws.mode === "dir" && !existsSync(cwd)) {
      throw new Error(
        `Workspace directory does not exist for task ${task.id}: ${cwd}`,
      );
    }
    return {
      mode: ws.mode,
      cwd,
      resourceLockKey: ws.mode === "dir" ? normalizeResourceLockKey(cwd) : null,
      repoPath: ws.mode === "dir" ? cwd : null,
      worktreePath: null,
      branch: null,
    };
  }
  if (ws.mode !== "git-worktree")
    throw new Error(`Unsupported workspace mode: "${ws.mode}"`);
  storage ??= resolveStorage({ ledgerOption: ledgerDir });
  projectSlug ??= loadLedgerState(ledgerDir).project.slug;
  assertStorage(storage, ["configHome", "dataDir", "worktreeDir", "ledger"]);
  const worktreePath = getTaskWorktreePath(
    storage.paths.worktreeDir.path,
    projectSlug,
    task.id,
  );
  const runtime = {
    mode: ws.mode,
    cwd: worktreePath,
    resourceLockKey: null,
    repoPath: resolve(ws.path),
    worktreePath,
    branch: getTaskBranchName(task.id),
  };
  return ensure
    ? ensureTaskWorktree(ledgerDir, task, projectSlug, storage).then(
        () => runtime,
      )
    : runtime;
}
