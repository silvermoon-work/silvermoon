import {
  closeSync,
  fsyncSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmdirSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, isAbsolute, join } from "node:path";
import {
  archiveError,
  assertArchiveSlug,
  scanLedger,
  verifyArchive,
  writeArchive,
} from "./archive-format.mjs";
import { replayArchiveLedger, verifyLedger } from "./archive-ledger.mjs";
import {
  exportArchiveObjects,
  migrateObjectLayout,
} from "./migrate-objects.mjs";
import { OBJECT_INDEX, readObjectIndex } from "./object-index.mjs";
import { OBJECT_VIEW_JOURNAL } from "./object-views.mjs";
import {
  assertStorage,
  containsPath,
  inspectStoragePath,
  normalizeStoragePath,
  resolveStorage,
} from "./config.mjs";
import {
  getLedgerLockPath,
  PROJECT_IDENTITY_FILE,
  readEvents,
  withOsMutex,
} from "./events.mjs";
import {
  assertSameLedger,
  ledgerIdentity,
  RESTORE_MARKER,
  withProjectMaintenance,
} from "./project-maintenance.mjs";
import { pruneUnderArchiveLocks } from "./prune-worktrees.mjs";
import { inspectRunner, RUNNER_LOCK_FILENAME } from "./runner-status.mjs";
import { isCanonicalTaskId } from "./tower.mjs";
import {
  getTaskWorktreePath,
  repository,
  samePath,
  worktreeList,
} from "./workspace.mjs";

const present = (path, bigint = false) =>
  lstatSync(path, { throwIfNoEntry: false, bigint });
const equalJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function storageUnsafe(message) {
  throw archiveError("STORAGE_UNSAFE", message);
}

function getStorage(storage, cwd) {
  const resolved =
    storage ??
    resolveStorage({
      cwd,
      env: { ...process.env, SILVERMOON_LEDGER: undefined },
    });
  const selected = { ...resolved, paths: { ...resolved.paths, ledger: null } };
  try {
    assertStorage(selected, [
      "configHome",
      "dataDir",
      "worktreeDir",
      "archiveDir",
    ]);
    return selected;
  } catch (cause) {
    throw archiveError("STORAGE_UNSAFE", cause.message, { cause });
  }
}

function inspect(field, path, options) {
  try {
    return inspectStoragePath(field, path, options);
  } catch (cause) {
    throw archiveError("STORAGE_UNSAFE", cause.message, { cause });
  }
}

function cliPath(value, cwd, option) {
  try {
    return normalizeStoragePath(value, cwd, option);
  } catch (cause) {
    throw archiveError("INVALID_ARGUMENT", cause.message, { cause });
  }
}

function projectLocation(storage, slug, createParent = false) {
  const data = storage.paths.dataDir.path;
  const parent = join(data, "projects");
  const checkParent = () =>
    inspect("projects", parent, {
      noLinksBelow: dirname(data),
      write: createParent,
    });
  let location = checkParent();
  if (!location.exists && createParent) {
    mkdirSync(parent, { recursive: true, mode: 0o700 });
    location = checkParent();
  }
  return { parent, location, ledger: join(parent, slug) };
}

function checkRunner(ledger) {
  const { status } = inspectRunner(ledger, { paused: false });
  if (status === "running")
    throw archiveError(
      "RUNNER_BUSY",
      "Stop the project's Runner before archiving.",
    );
  if (status !== "stopped" || present(join(ledger, RUNNER_LOCK_FILENAME)))
    throw archiveError(
      "RUNNER_UNCERTAIN",
      "Runner status could not be confirmed; inspect its lock and occupancy records.",
    );
}

async function lockForArchive(path, fn, runner) {
  let entered = false;
  try {
    return await withOsMutex(path, (check) => {
      entered = true;
      return fn(() => {
        try {
          check();
        } catch (cause) {
          throw archiveError(
            "RUNNER_UNCERTAIN",
            "The archive mutex was lost.",
            { cause },
          );
        }
      });
    });
  } catch (error) {
    if (entered) throw error;
    if (error.code === "LOCK_TIMEOUT")
      throw archiveError(
        "LOCK_BUSY",
        `Could not acquire the ${runner ? "Runner" : "ledger"} mutex.`,
      );
    throw archiveError(
      "RUNNER_UNCERTAIN",
      "Could not confirm the project mutex.",
      { cause: error },
    );
  }
}

function historyWorkspacePaths(events, state) {
  return new Set(
    [
      ...events.map((event) => event.payload?.workspace?.path),
      ...Array.from(state.tasks.values(), (task) => task.workspace?.path),
    ].filter((path) => typeof path === "string" && isAbsolute(path)),
  );
}

function readCheckoutRecords(ledger) {
  const records = new Map();
  for (const id of readdirSync(join(ledger, "tasks"))) {
    if (!isCanonicalTaskId(id)) continue;
    const taskDir = join(ledger, "tasks", id);
    if (!present(taskDir)?.isDirectory()) continue;
    const legacy = join(taskDir, ".worktree");
    const meta = join(taskDir, ".worktree-meta.json");
    const stat = present(meta);
    if (stat) {
      let record = null;
      if (stat.isFile() && stat.size < 64 * 1024) {
        try {
          record = JSON.parse(readFileSync(meta, "utf8"));
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
        }
      }
      records.set(id, { meta: true, record, legacy: Boolean(present(legacy)) });
    } else if (present(legacy)) {
      records.set(id, { legacy: true });
    }
  }
  return records;
}

function outputPath(storage, cwd, out, slug, ledger, projects, records) {
  const date = new Date().toISOString();
  const start = `${slug}-${date.slice(0, 10)}`;
  const candidates =
    out !== undefined
      ? [cliPath(out, cwd, "--out")]
      : [
          join(storage.paths.archiveDir.path, `${start}.tar.gz`),
          join(
            storage.paths.archiveDir.path,
            `${start}-${date.slice(11, 19).replaceAll(":", "")}.tar.gz`,
          ),
        ];
  const roots = [projects, ledger, storage.paths.worktreeDir.path];
  for (const { record } of records.values()) {
    for (const path of [
      record?.worktreePath,
      record?.worktreeRealPath,
      record?.worktreeDirRealPath,
    ])
      if (typeof path === "string" && isAbsolute(path)) roots.push(path);
  }
  const physicalRoots = roots.map(
    (root) => inspect("protected directory", root).physical,
  );
  const validate = (path) => {
    const parent = dirname(path);
    const leaf = basename(path);
    if (
      process.platform === "win32" &&
      (/[<>:"|?*]|[ .]$/.test(leaf) ||
        /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/iu.test(leaf))
    )
      throw archiveError(
        "INVALID_ARGUMENT",
        "Archive output has an invalid filename.",
      );
    const location = inspect("archive output", parent, { write: true });
    if (
      roots.some((root) => containsPath(root, path)) ||
      physicalRoots.some((root) =>
        containsPath(root, join(location.physical, leaf)),
      )
    )
      storageUnsafe(
        "Archive output cannot be placed inside project or worktree storage.",
      );
    return location;
  };
  const initial = validate(candidates[0]);
  mkdirSync(dirname(candidates[0]), { recursive: true, mode: 0o700 });
  const final = validate(candidates[0]);
  if (!samePath(initial.physical, final.physical))
    storageUnsafe("Archive output directory changed.");
  const paths = candidates.map((path) => join(final.physical, basename(path)));
  return { paths, parent: final.physical };
}

function assertSeparateSource(ledger, storage, cwd, keepSource, events, state) {
  const config = inspect("configHome", storage.paths.configHome.path).physical;
  if (
    containsPath(ledger, config) ||
    (!keepSource && containsPath(ledger, realpathSync(cwd)))
  )
    storageUnsafe(
      "Project overlaps the configuration home or the invoking directory.",
    );
  for (const path of historyWorkspacePaths(events, state)) {
    const workspace = inspect("task workspace", path).physical;
    if (
      containsPath(ledger, workspace) ||
      (containsPath(workspace, ledger) && present(join(workspace, ".git")))
    )
      storageUnsafe("Project storage overlaps a task workspace or repository.");
  }
}

function fileIdentity(path) {
  const stat = present(path, true);
  if (!stat?.isFile())
    storageUnsafe("Published archive is not a regular file.");
  return `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}`;
}

function syncPath(path) {
  const fd = openSync(path, "r");
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

function publish(temp, paths) {
  for (const path of paths) {
    try {
      linkSync(temp, path);
      return path;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  }
  throw archiveError(
    "OUTPUT_EXISTS",
    "Archive output already exists; choose a new --out path.",
  );
}

function checkoutCandidates(storage, ledger, state, records, events) {
  const projectTrees = join(storage.paths.worktreeDir.path, state.project.slug);
  const location = inspect("project worktrees", projectTrees, {
    noLinksBelow: storage.paths.worktreeDir.path,
  });
  const ids = new Set();
  const blocked = [];
  function include(id, code) {
    if (code) blocked.push({ taskId: id, code });
    else ids.add(id);
  }
  for (const [id, record] of records) {
    if (record.legacy) include(id, "LEGACY_WORKTREE");
    else if (!state.tasks.has(id) || !record.record)
      include(id, "WORKSPACE_MISMATCH");
    else include(id);
  }
  const byPath = new Map();
  for (const task of state.tasks.values()) {
    if (task.workspace?.mode !== "git-worktree") continue;
    const path = getTaskWorktreePath(
      storage.paths.worktreeDir.path,
      state.project.slug,
      task.id,
    );
    const physical = inspect("task worktree", path, {
      noLinksBelow: storage.paths.worktreeDir.path,
    }).physical;
    byPath.set(physical, task.id);
    if (present(path)) include(task.id);
  }
  if (location.exists) {
    for (const name of readdirSync(projectTrees)) {
      const path = join(location.physical, name);
      if (!byPath.has(path))
        include(
          /^task-([1-9]\d*)$/.exec(name)?.[1] ?? null,
          "UNKNOWN_WORKTREE",
        );
    }
  }
  const repositories = new Set();
  for (const path of historyWorkspacePaths(events, state)) {
    if (!present(join(path, ".git"))) continue;
    const repo = repository(path);
    if (repositories.has(repo.gitCommonDir)) continue;
    repositories.add(repo.gitCommonDir);
    for (const entry of worktreeList(repo.repoPath)) {
      const physical = inspect("registered checkout", entry.path).physical;
      if (
        [entry.path, physical].some(
          (path) =>
            containsPath(projectTrees, path) ||
            containsPath(location.physical, path) ||
            containsPath(ledger, path),
        )
      ) {
        const id = byPath.get(physical);
        if (id) include(id);
        else include(null, "UNKNOWN_REGISTRATION");
      }
    }
  }
  return { ids, blocked };
}

function removeStaging(path) {
  try {
    rmSync(path, { recursive: true, force: true });
  } catch (cause) {
    throw archiveError("IO_ERROR", "Archive staging cleanup failed.", {
      cause,
      residualPath: path,
    });
  }
}

function cleanupFailure(result, blocked) {
  result.cleanup.status = result.cleanup.removedTaskIds.length
    ? "partial"
    : "blocked";
  result.cleanup.blocked.push(...blocked);
  throw archiveError(
    "CLEANUP_BLOCKED",
    "Verified archive retained; worktree cleanup blocked. Resolve the reported condition or use --keep-source.",
  );
}

async function cleanupProject({
  storage,
  ledger,
  state,
  events,
  entries,
  cwd,
  check,
  result,
  records,
}) {
  const args = { storage, cwd, check };
  const { ids, blocked } = checkoutCandidates(
    storage,
    ledger,
    state,
    records,
    events,
  );
  for (const taskId of ids) {
    const preflight = await pruneUnderArchiveLocks({
      ...args,
      taskId,
      dryRun: true,
    });
    if (!preflight.ok) blocked.push({ taskId, code: preflight.reason });
  }
  if (blocked.length) cleanupFailure(result, blocked);
  for (const taskId of ids) {
    check();
    const outcome = await pruneUnderArchiveLocks({
      ...args,
      taskId,
      dryRun: false,
    });
    if (outcome.removed && !(outcome.ok && outcome.status === "alreadyRemoved"))
      result.cleanup.removedTaskIds.push(taskId);
    if (!outcome.ok) cleanupFailure(result, [{ taskId, code: outcome.reason }]);
  }
  if (!equalJson(entries, await scanLedger(ledger))) {
    result.cleanup.status = result.cleanup.removedTaskIds.length
      ? "partial"
      : "blocked";
    throw archiveError(
      "CLEANUP_FAILED",
      "Project content changed after archive verification; active ledger was retained.",
    );
  }
  const final = checkoutCandidates(
    storage,
    ledger,
    state,
    readCheckoutRecords(ledger),
    events,
  );
  if (final.blocked.length || [...final.ids].some((id) => !ids.has(id)))
    cleanupFailure(
      result,
      final.blocked.length
        ? final.blocked
        : [{ taskId: null, code: "WORKTREE_CHANGED" }],
    );
  for (const taskId of final.ids) {
    const outcome = await pruneUnderArchiveLocks({
      ...args,
      taskId,
      dryRun: true,
    });
    if (!outcome.ok || outcome.status !== "alreadyRemoved")
      cleanupFailure(result, [
        { taskId, code: outcome.reason ?? "WORKTREE_CHANGED" },
      ]);
  }
  check();
  const identity = ledgerIdentity(ledger);
  const quarantine = mkdtempSync(join(dirname(ledger), ".silvermoon-retired-"));
  const dest = join(quarantine, "ledger");
  try {
    check();
    renameSync(ledger, dest);
    result.sourceRemoved = true;
    assertSameLedger(dest, identity);
    rmSync(dest, { recursive: true });
    rmdirSync(quarantine);
    result.cleanup.status = "complete";
  } catch (cause) {
    if (!result.sourceRemoved) rmdirSync(quarantine);
    else result.residualPath = quarantine;
    throw archiveError(
      "CLEANUP_FAILED",
      "Verified archive retained; ledger isolation or disposal failed.",
      { cause },
    );
  }
}

export async function archiveProject({
  storage,
  project,
  out,
  keepSource = false,
  cwd = process.cwd(),
}) {
  let phase = "validate";
  let result;
  try {
    const slug = assertArchiveSlug(project);
    if (typeof keepSource !== "boolean")
      throw archiveError(
        "INVALID_ARGUMENT",
        "--keep-source must be a boolean switch.",
      );
    storage = getStorage(storage, cwd);
    const { parent, ledger, location } = projectLocation(storage, slug);
    const source = present(ledger);
    if (!source)
      throw archiveError(
        "LEDGER_INVALID",
        "Project does not exist in the effective dataDir.",
      );
    if (!source.isDirectory())
      storageUnsafe("Project source must be a real directory.");
    const identity = ledgerIdentity(ledger);
    storage.paths.ledger = { path: ledger };
    phase = "lock";
    checkRunner(ledger);
    return await withProjectMaintenance(ledger, "archive", async (actual) => {
      if (!samePath(dirname(actual), location.physical))
        storageUnsafe("Project parent was redirected.");
      assertSameLedger(actual, identity);
      checkRunner(actual);
      return lockForArchive(
        join(actual, RUNNER_LOCK_FILENAME),
        async (checkRunnerMutex) => {
          checkRunner(actual);
          return lockForArchive(
            getLedgerLockPath(actual),
            async (checkLedgerMutex) => {
              const check = () => {
                checkRunnerMutex();
                checkLedgerMutex();
                assertSameLedger(ledger, identity);
                checkRunner(actual);
              };
              check();
              phase = "scan";
              if (present(join(actual, OBJECT_VIEW_JOURNAL)))
                throw archiveError(
                  "LEDGER_INVALID",
                  "Repair the pending object views before archiving this ledger.",
                );
              const sourceEntries = await scanLedger(actual);
              let history;
              try {
                history = replayArchiveLedger(actual);
                if (history.state.project.slug !== slug)
                  throw new Error("Project slug mismatch.");
              } catch (cause) {
                throw archiveError(
                  "LEDGER_INVALID",
                  "Source project history or identity is invalid.",
                  { cause },
                );
              }
              const { state, events, historySlug } = history;
              assertSeparateSource(
                actual,
                storage,
                cwd,
                keepSource,
                events,
                state,
              );
              const records = readCheckoutRecords(actual);
              const output = outputPath(
                storage,
                cwd,
                out,
                slug,
                actual,
                parent,
                records,
              );
              if (output.paths.every((path) => present(path)))
                throw archiveError(
                  "OUTPUT_EXISTS",
                  "Archive output already exists; choose a new --out path.",
                );
              phase = "write";
              const tempDir = mkdtempSync(
                join(output.parent, ".silvermoon-archive-"),
              );
              const temp = join(tempDir, "bundle.tar.gz");
              let finalIdentity;
              try {
                let objects;
                if (readObjectIndex(actual)) {
                  objects = join(tempDir, "objects");
                  mkdirSync(objects, { mode: 0o700 });
                  await exportArchiveObjects(actual, events, objects);
                }
                const manifest = {
                  format: "silvermoon-project",
                  version: 1,
                  slug,
                  historySlug,
                  latestSeq: state.latestSeq,
                  entries: objects
                    ? await scanLedger(actual, { objects })
                    : sourceEntries,
                };
                await writeArchive(temp, actual, manifest, { objects });
                phase = "verify";
                const verification = join(tempDir, "verification");
                mkdirSync(verification, { mode: 0o700 });
                await verifyArchive(temp, async (read, extract) => {
                  if (!equalJson(read, manifest))
                    throw archiveError(
                      "ARCHIVE_INVALID",
                      "Written archive differs from the source manifest.",
                    );
                  await extract(verification);
                  await verifyLedger(verification, manifest, historySlug);
                });
                check();
                phase = "publish";
                finalIdentity = fileIdentity(temp);
                const archivePath = publish(temp, output.paths);
                result = {
                  slug,
                  archivePath,
                  latestSeq: state.latestSeq,
                  verified: true,
                  sourceRemoved: false,
                  cleanup: {
                    status: "skipped",
                    removedTaskIds: [],
                    blocked: [],
                  },
                };
                if (fileIdentity(archivePath) !== finalIdentity)
                  storageUnsafe("Published archive identity changed.");
                if (process.platform !== "win32") syncPath(output.parent);
              } finally {
                removeStaging(tempDir);
              }
              if (!keepSource) {
                phase = "cleanup";
                const recheck = () => {
                  check();
                  if (fileIdentity(result.archivePath) !== finalIdentity)
                    storageUnsafe(
                      "Published archive changed; will not remove the source.",
                    );
                };
                await cleanupProject({
                  storage,
                  ledger: actual,
                  state,
                  events,
                  entries: sourceEntries,
                  cwd,
                  check: recheck,
                  result,
                  records,
                });
              }
              return result;
            },
            false,
          );
        },
        true,
      );
    });
  } catch (error) {
    if (phase === "cleanup" && result.cleanup.status === "skipped")
      result.cleanup.status =
        result.sourceRemoved || result.cleanup.removedTaskIds.length
          ? "partial"
          : "blocked";
    throw classify(error, phase, result);
  }
}

function classify(error, phase, result) {
  const code =
    typeof error.code === "string" &&
    /^(?:INVALID_ARGUMENT|STORAGE_UNSAFE|RUNNER_BUSY|RUNNER_UNCERTAIN|LOCK_BUSY|OUTPUT_EXISTS|ARCHIVE_INVALID|LIMIT_EXCEEDED|LEDGER_INVALID|ANDON_LEDGER_INCOMPATIBLE|CLEANUP_BLOCKED|CLEANUP_FAILED|TARGET_EXISTS|IO_ERROR)$/.test(
      error.code,
    )
      ? error.code
      : phase === "cleanup"
        ? "CLEANUP_FAILED"
        : "IO_ERROR";
  return archiveError(code, error.message, {
    ...result,
    phase,
    cause: error,
    ...(error.residualPath && { residualPath: error.residualPath }),
  });
}

export async function restoreProject(
  { storage, from, slug, cwd = process.cwd() },
  verificationLimits,
) {
  let phase = "validate";
  try {
    if (slug !== undefined) assertArchiveSlug(slug);
    const archivePath = cliPath(from, cwd, "--from");
    storage = getStorage(storage, cwd);
    phase = "verify";
    const restore = async (manifest, extract) => {
      const target = slug ?? manifest.slug;
      phase = "claim";
      const { ledger, location } = projectLocation(storage, target, true);
      return withProjectMaintenance(ledger, "restore", async (actual) => {
        if (!samePath(dirname(actual), location.physical))
          storageUnsafe("Restore parent was redirected.");
        try {
          mkdirSync(actual, { mode: 0o700 });
        } catch (error) {
          if (error.code === "EEXIST")
            throw archiveError(
              "TARGET_EXISTS",
              "Restore target already exists; choose another --slug.",
            );
          throw error;
        }
        const identity = ledgerIdentity(actual);
        const marker = join(actual, RESTORE_MARKER);
        const owned = [];
        const remember = (path, directory) => {
          const stat = present(path, true);
          owned.push({ path, directory, device: stat.dev, inode: stat.ino });
        };
        const write = (path, text) => {
          writeFileSync(path, text, { flag: "wx", mode: 0o600 });
          remember(path, false);
        };
        let eventsMoved = false;
        try {
          write(marker, "Restore in progress\n");
          phase = "extract";
          await extract(actual, { stageEvents: true, created: remember });
          assertSameLedger(actual, identity);
          if (present(join(actual, "events")))
            storageUnsafe(
              "Restore events destination unexpectedly already exists.",
            );
          renameSync(join(actual, ".restore-events"), join(actual, "events"));
          eventsMoved = true;
          const snapshots = join(actual, "snapshots");
          mkdirSync(snapshots, { mode: 0o700 });
          remember(snapshots, true);
          if (target !== manifest.historySlug)
            write(
              join(actual, PROJECT_IDENTITY_FILE),
              JSON.stringify({
                version: 1,
                historySlug: manifest.historySlug,
                slug: target,
              }),
            );
          phase = "replay";
          await verifyLedger(actual, manifest, target, { restoring: true });
          const migration = await migrateObjectLayout(
            actual,
            readEvents(actual, { restoring: true }),
            { check: () => assertSameLedger(actual, identity) },
          );
          if (!migration.ok)
            throw archiveError(
              "IO_ERROR",
              "Restore could not clean up verified staging objects.",
            );
          assertSameLedger(actual, identity);
          unlinkSync(marker);
          return {
            archivePath,
            sourceSlug: manifest.slug,
            slug: target,
            ledgerDir: ledger,
            latestSeq: manifest.latestSeq,
          };
        } catch (error) {
          try {
            assertSameLedger(actual, identity);
            if (present(join(actual, OBJECT_INDEX)))
              unlinkSync(join(actual, OBJECT_INDEX));
            if (eventsMoved)
              renameSync(
                join(actual, "events"),
                join(actual, ".restore-events"),
              );
            for (const { path, directory, device, inode } of owned.reverse()) {
              const stat = present(path, true);
              if (
                !stat &&
                path.startsWith(
                  `${join(actual, "objects")}${process.platform === "win32" ? "\\" : "/"}`,
                )
              )
                continue;
              if (stat?.dev !== device || stat.ino !== inode)
                storageUnsafe("Restore staging data changed during rollback.");
              if (path !== marker) (directory ? rmdirSync : unlinkSync)(path);
            }
            if (present(marker) && readdirSync(actual).length === 1)
              unlinkSync(marker);
            rmdirSync(actual);
          } catch (cause) {
            throw archiveError(
              error.code ?? "IO_ERROR",
              `${error.message} Restore could not be fully cleaned up.`,
              { cause, residualPath: actual },
            );
          }
          throw error;
        }
      });
    };
    return await verifyArchive(archivePath, restore, verificationLimits);
  } catch (error) {
    throw classify(error, phase);
  }
}
