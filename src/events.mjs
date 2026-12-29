import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import net from "node:net";
import { basename, dirname, join, resolve } from "node:path";
import { atomicWriteSync, renameWithRetrySync } from "./atomic-write.mjs";
import { RESTORE_MARKER, withProjectWriter } from "./project-maintenance.mjs";
import {
  encodeExecutions,
  RUNNER_EXECUTIONS_FILENAME,
  RUNNER_LEASE_MS,
} from "./runner-executions.mjs";
import {
  parseRunnerLockBytes,
  readRunnerLockBytes,
  RUNNER_LOCK_MAX_BYTES,
} from "./runner-status.mjs";
import {
  applyEventsToRawState,
  assertAndonEventVersion,
  createEmptyRawState,
  deserializeRawState,
  EVENT_SCHEMA_VERSION,
  projectLedgerState,
  reduceEvents,
  serializeRawState,
  SNAPSHOT_SCHEMA_VERSION,
} from "./tower.mjs";
import { hasMechanicalConfiguration } from "./proposer-state.mjs";

export const EVENTS_DIRNAME = "events";
export const SNAPSHOTS_DIRNAME = "snapshots";
export const CURRENT_SEGMENT_FILENAME = "current.jsonl";
export const LEDGER_LOCK_FILENAME = ".ledger.lock";
export const DEFAULT_SEGMENT_SIZE = 500;
export { atomicWriteSync };

const SEALED_SEGMENT_RE = /^(\d+)-(\d+)\.jsonl$/;
const SNAPSHOT_FILE_RE = /^(\d+)\.json$/;

import { makeError } from "./errors.mjs";

export function padSeq(seq) {
  return String(seq).padStart(6, "0");
}

export function getEventsDir(ledgerDir) {
  return join(ledgerDir, EVENTS_DIRNAME);
}

export function getCurrentSegmentPath(ledgerDir) {
  return join(getEventsDir(ledgerDir), CURRENT_SEGMENT_FILENAME);
}

export function getSnapshotsDir(ledgerDir) {
  return join(ledgerDir, SNAPSHOTS_DIRNAME);
}

export function getSnapshotPath(ledgerDir, seq) {
  return join(getSnapshotsDir(ledgerDir), `${padSeq(seq)}.json`);
}

export function getLedgerLockPath(ledgerDir) {
  return join(ledgerDir, LEDGER_LOCK_FILENAME);
}

export function isLedgerInitialized(ledgerDir) {
  return (
    !lstatSync(join(ledgerDir, RESTORE_MARKER), { throwIfNoEntry: false }) &&
    existsSync(getEventsDir(ledgerDir))
  );
}

export function assertLedgerInitialized(ledgerDir) {
  const eventsDir = getEventsDir(ledgerDir);
  if (!isLedgerInitialized(ledgerDir)) {
    throw new Error(
      `Project ledger not initialized or restore is incomplete: ${eventsDir}.`,
    );
  }
}

export function resolveSegmentSize(explicitSize) {
  if (Number.isInteger(explicitSize) && explicitSize > 0) {
    return explicitSize;
  }
  const envRaw = process.env.SILVERMOON_EVENT_SEGMENT_SIZE;
  if (envRaw) {
    const parsed = Number.parseInt(envRaw, 10);
    if (Number.isInteger(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return DEFAULT_SEGMENT_SIZE;
}

export function parseJsonlFile(filePath) {
  if (!existsSync(filePath)) return [];
  return parseJsonl(readFileSync(filePath, "utf8"), filePath);
}

export function parseJsonl(raw, filePath) {
  const events = [];
  const lines = raw.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;
    try {
      events.push(JSON.parse(line));
    } catch (err) {
      throw new Error(
        `Invalid JSON on line ${i + 1} of ${filePath}: ${err.message}`,
        { cause: err },
      );
    }
  }
  return events;
}

export function listSealedSegments(ledgerDir) {
  const eventsDir = getEventsDir(ledgerDir);
  if (!existsSync(eventsDir)) return [];
  const entries = readdirSync(eventsDir);
  const segments = [];
  for (const file of entries) {
    const match = SEALED_SEGMENT_RE.exec(file);
    if (!match) continue;
    const startSeq = Number.parseInt(match[1], 10);
    const endSeq = Number.parseInt(match[2], 10);
    segments.push({
      file,
      path: join(eventsDir, file),
      startSeq,
      endSeq,
    });
  }
  segments.sort((a, b) => a.startSeq - b.startSeq || a.endSeq - b.endSeq);
  return segments;
}

export function cleanupResidualTempFiles(ledgerDir) {
  const eventsDir = getEventsDir(ledgerDir);
  if (!existsSync(eventsDir)) return 0;
  let removed = 0;
  for (const name of readdirSync(eventsDir)) {
    if (name.includes(".tmp-")) {
      try {
        unlinkSync(join(eventsDir, name));
        removed += 1;
      } catch {
        // ignore
      }
    }
  }
  return removed;
}

/**
 * Read ALL physical events across sealed segments + current.jsonl, verifying:
 * 1. Each sealed segment's filename range matches its first/last event seq.
 * 2. Strict global sequence continuity (1, 2, 3, ...) across every physical segment boundary and current.jsonl.
 * 3. Manifest consistency: enumerates sealed segments BEFORE and AFTER reading; if a concurrent rotation
 *    changed the segment manifest mid-read (or caused ENOENT), retries until a consistent snapshot is observed.
 */
function readAllEventsVerified(
  ledgerDir,
  restoring = false,
  readSegment = parseJsonlFile,
) {
  if (!restoring) assertLedgerInitialized(ledgerDir);
  const maxAttempts = 8;
  let lastError = null;
  let prevErrorMsg = null;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const sealedBefore = listSealedSegments(ledgerDir);
      const manifestBefore = sealedBefore.map((s) => s.file).join(",");
      const all = [];
      let expected = 1;

      for (const seg of sealedBefore) {
        const segEvents = readSegment(seg.path, false);
        if (segEvents.length === 0) {
          const err = new Error(`Sealed segment is empty: ${seg.file}`);
          err.code = "EVENT_SEQUENCE_ERROR";
          throw err;
        }
        if (
          segEvents[0].seq !== seg.startSeq ||
          segEvents[segEvents.length - 1].seq !== seg.endSeq
        ) {
          const err = new Error(
            `Sealed segment ${seg.file} boundary mismatch: actual [${segEvents[0].seq}..${segEvents[segEvents.length - 1].seq}].`,
          );
          err.code = "EVENT_SEQUENCE_ERROR";
          throw err;
        }
        for (const ev of segEvents) {
          if (!Number.isInteger(ev.seq) || ev.seq !== expected) {
            const err = new Error(
              `Event sequence integrity violation in ${seg.file}: expected seq=${expected}, got seq=${ev.seq} (type=${ev.type}).`,
            );
            err.code = "EVENT_SEQUENCE_ERROR";
            throw err;
          }
          all.push(ev);
          expected += 1;
        }
      }

      const currentPath = getCurrentSegmentPath(ledgerDir);
      {
        const currentEvents = readSegment(currentPath, true);
        for (const ev of currentEvents) {
          if (!Number.isInteger(ev.seq) || ev.seq !== expected) {
            const err = new Error(
              `Event sequence integrity violation in current.jsonl: expected seq=${expected}, got seq=${ev.seq} (type=${ev.type}).`,
            );
            err.code = "EVENT_SEQUENCE_ERROR";
            throw err;
          }
          all.push(ev);
          expected += 1;
        }
      }

      // Re-check segment manifest after reading to ensure no rotation occurred mid-read
      const sealedAfter = listSealedSegments(ledgerDir);
      const manifestAfter = sealedAfter.map((s) => s.file).join(",");
      if (manifestBefore !== manifestAfter) {
        if (attempt < maxAttempts - 1) {
          sleepSync(15);
          continue;
        }
        const err = new Error(
          `Concurrent log rotation prevented consistent read after ${maxAttempts} attempts.`,
        );
        err.code = "CONCURRENT_ROTATION";
        throw err;
      }

      for (const event of all) assertAndonEventVersion(event);
      return all;
    } catch (err) {
      lastError = err;
      const isTransientRotation =
        err?.code === "ENOENT" ||
        (err?.code === "EVENT_SEQUENCE_ERROR" &&
          attempt < maxAttempts - 1 &&
          prevErrorMsg !== err.message);
      prevErrorMsg = err?.message || null;
      if (isTransientRotation && attempt < maxAttempts - 1) {
        sleepSync(15);
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

export function readEventsAfter(ledgerDir, afterSeq = 0) {
  const all = readAllEventsVerified(ledgerDir);
  if (afterSeq <= 0) return all;
  return all.filter((ev) => ev.seq > afterSeq);
}

export function readEvents(ledgerDir, { restoring = false, readSegment } = {}) {
  return readAllEventsVerified(ledgerDir, restoring, readSegment);
}

export function getLatestSeq(ledgerDir) {
  assertLedgerInitialized(ledgerDir);
  const all = readAllEventsVerified(ledgerDir);
  return all.length > 0 ? all[all.length - 1].seq : 0;
}

export function listSnapshots(ledgerDir) {
  const snapshotsDir = getSnapshotsDir(ledgerDir);
  if (!existsSync(snapshotsDir)) return [];
  const entries = readdirSync(snapshotsDir);
  const snapshots = [];
  for (const file of entries) {
    const match = SNAPSHOT_FILE_RE.exec(file);
    if (!match) continue;
    const seq = Number.parseInt(match[1], 10);
    snapshots.push({ file, path: join(snapshotsDir, file), seq });
  }
  snapshots.sort((a, b) => a.seq - b.seq);
  return snapshots;
}

export function readLatestSnapshot(ledgerDir, maxSeq = Infinity) {
  return readSnapshotCandidate(ledgerDir, maxSeq, (snapshot) => snapshot);
}

function readUsableRawSnapshot(ledgerDir, maxSeq) {
  return readSnapshotCandidate(ledgerDir, maxSeq, (snapshot) =>
    Array.isArray(snapshot.consensusHistory)
      ? deserializeRawState(snapshot)
      : null,
  );
}

function readSnapshotCandidate(ledgerDir, maxSeq, decode) {
  const candidates = listSnapshots(ledgerDir)
    .filter((s) => s.seq <= maxSeq)
    .reverse();
  for (const cand of candidates) {
    try {
      const parsed = JSON.parse(readFileSync(cand.path, "utf8"));
      if (
        parsed &&
        parsed.snapshotSchemaVersion === SNAPSHOT_SCHEMA_VERSION &&
        Array.isArray(parsed.consumedDispatchIds) &&
        parsed.seq === cand.seq
      ) {
        const snapshot = decode(parsed);
        if (snapshot) return snapshot;
      }
    } catch {
      // Corrupt snapshot: fall back to earlier snapshot or full replay
    }
  }
  return null;
}

export function writeSnapshot(ledgerDir, rawState) {
  const snapshotsDir = getSnapshotsDir(ledgerDir);
  mkdirSync(snapshotsDir, { recursive: true });
  const serialized = serializeRawState(rawState);
  const targetPath = getSnapshotPath(ledgerDir, serialized.seq);
  atomicWriteSync(targetPath, `${JSON.stringify(serialized, null, 2)}\n`);
  return targetPath;
}

export const PROJECT_IDENTITY_FILE = ".project-identity.json";

export function applyProjectIdentity(ledgerDir, state) {
  const stat = lstatSync(join(ledgerDir, PROJECT_IDENTITY_FILE), {
    throwIfNoEntry: false,
  });
  if (!stat || !state.project) return state;
  if (!stat.isFile() || stat.size > 4096)
    throw new Error("Invalid local project identity file.");
  const identity = JSON.parse(
    readFileSync(join(ledgerDir, PROJECT_IDENTITY_FILE), "utf8"),
  );
  return validateProjectIdentity(
    basename(realpathSync(ledgerDir)),
    state,
    identity,
  );
}

export function validateProjectIdentity(directorySlug, state, identity) {
  if (
    !state.project ||
    identity?.version !== 1 ||
    identity.historySlug !== state.project.slug ||
    identity.slug !== directorySlug
  )
    throw new Error(
      "Local project identity does not match ledger history or directory.",
    );
  return { ...state, project: { ...state.project, slug: identity.slug } };
}

export function loadLedgerState(
  ledgerDir,
  { upToSeq, restoring = false, useSnapshot = true } = {},
) {
  const cap = upToSeq === undefined ? Infinity : upToSeq;
  // Always verify full physical segment boundaries & sequence continuity before filtering!
  const allEvents = readAllEventsVerified(ledgerDir, restoring);
  const raw =
    (useSnapshot ? readUsableRawSnapshot(ledgerDir, cap) : null) ||
    createEmptyRawState();
  const minSeq = raw.latestSeq;
  const deltaEvents = allEvents.filter((e) => e.seq > minSeq && e.seq <= cap);
  applyEventsToRawState(raw, deltaEvents);
  return applyProjectIdentity(ledgerDir, projectLedgerState(raw));
}

function sleepSync(ms) {
  const buf = new SharedArrayBuffer(4);
  const arr = new Int32Array(buf);
  Atomics.wait(arr, 0, 0, ms);
}

function readLockMeta(lockPath) {
  try {
    const raw = readFileSync(lockPath, "utf8").trim();
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function sleepAsync(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function getOsLockKeyHash(lockPath) {
  const norm = join(
    realpathSync(dirname(resolve(lockPath))),
    basename(lockPath),
  );
  const canonical = process.platform === "win32" ? norm.toLowerCase() : norm;
  return createHash("sha256").update(canonical).digest("hex").slice(0, 32);
}

function tryListenNetLock(listenOptions, confirmAccessDenied) {
  return new Promise((resolveAttempt, rejectAttempt) => {
    const server = net.createServer((sock) => sock.destroy());
    const onError = (err) => {
      server.removeListener("listening", onListening);
      try {
        server.close();
      } catch {
        // ignore
      }
      if (err?.code === "EACCES" && confirmAccessDenied) {
        if (process.platform !== "win32") {
          rejectAttempt(err);
          return;
        }
        // Windows can report access denied for an occupied named pipe.
        const probe = net.createConnection(listenOptions.path);
        const finish = (occupied) => {
          probe.destroy();
          if (occupied) resolveAttempt(null);
          else rejectAttempt(err);
        };
        probe.once("connect", () => finish(true));
        probe.once("error", () => finish(false));
        probe.setTimeout(250, () => finish(false));
      } else if (err && (err.code === "EADDRINUSE" || err.code === "EACCES")) {
        resolveAttempt(null);
      } else {
        rejectAttempt(err);
      }
    };
    const onListening = () => {
      server.removeListener("error", onError);
      resolveAttempt({
        check() {
          if (!server.listening)
            throw new Error("OS lock is no longer listening.");
        },
        async release() {
          await new Promise((done) => {
            try {
              server.close(() => done());
            } catch {
              done();
            }
          });
        },
      });
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(listenOptions);
  });
}

export function resolveFlockPath(lockPath) {
  return `${lockPath}.flock`;
}

function tryPosixFlock(lockPath) {
  const flockFile = resolveFlockPath(lockPath);
  const existing = lstatSync(flockFile, { throwIfNoEntry: false });
  if (existing && (!existing.isFile() || existing.nlink !== 1))
    throw new Error("Unsafe flock file.");
  return new Promise((resolveAttempt, rejectAttempt) => {
    const pyScript = `import fcntl, sys
f = open(sys.argv[1], "a+")
try:
    fcntl.flock(f.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
except BlockingIOError:
    sys.exit(11)
sys.stdout.write("LOCKED\\n")
sys.stdout.flush()
sys.stdin.read()
`;
    const child = spawn("python3", ["-c", pyScript, flockFile], {
      stdio: ["pipe", "pipe", "pipe"],
    });
    let out = "";
    let settled = false;
    let closed = false;
    const finish = (val, err = null) => {
      if (settled) return;
      settled = true;
      if (err) rejectAttempt(err);
      else resolveAttempt(val);
    };
    child.stdout.on("data", (chunk) => {
      out += String(chunk);
      if (out.includes("LOCKED")) {
        finish({
          check() {
            if (closed || child.exitCode !== null || child.signalCode !== null)
              throw new Error(
                "POSIX flock helper exited while holding the lock.",
              );
          },
          async release() {
            if (closed) return;
            await new Promise((done) => {
              child.once("close", () => done());
              try {
                child.stdin.end();
              } catch {
                try {
                  child.kill();
                } catch {
                  done();
                }
              }
            });
          },
        });
      }
    });
    child.on("error", (err) => finish(null, err));
    child.on("close", (code) => {
      closed = true;
      if (code === 11) finish(null);
      else
        finish(null, new Error(`POSIX flock helper exited with code ${code}`));
    });
  });
}

export async function withOsMutex(lockPath, fn, { timeoutMs = 0 } = {}) {
  const lock = await acquireOsMutex(lockPath, timeoutMs);
  const check = () => lock.check?.();
  try {
    check();
    return await fn(check);
  } finally {
    await lock.release();
  }
}

/**
 * Acquire an OS-kernel-managed mutual exclusion lock that is automatically released
 * by the OS kernel if the holding process exits or is forcibly killed (SIGKILL / TerminateProcess).
 * - Windows: exclusive named pipe `\\.\pipe\silvermoon-lock-<sha256>` via `node:net`.
 * - Linux: abstract Unix domain socket `\0silvermoon-lock-<sha256>` via `node:net`.
 * - macOS / other POSIX: kernel `flock(2)` held across stdin lifetime.
 */
function tryOsMutex(lockPath, keyHash, confirmAccessDenied = false) {
  if (process.platform === "win32") {
    return tryListenNetLock(
      {
        path: `\\\\.\\pipe\\silvermoon-lock-${keyHash}`,
        exclusive: true,
      },
      confirmAccessDenied,
    );
  }
  if (process.platform === "linux") {
    return tryListenNetLock(
      {
        path: `\0silvermoon-lock-${keyHash}`,
        exclusive: true,
      },
      confirmAccessDenied,
    );
  }
  return tryPosixFlock(lockPath);
}

async function acquireOsMutex(lockPath, timeoutMs) {
  const keyHash = getOsLockKeyHash(lockPath);
  const deadline = Date.now() + timeoutMs;
  while (true) {
    const handle = await tryOsMutex(lockPath, keyHash);
    if (handle) {
      return handle;
    }

    if (Date.now() > deadline) {
      const lockErr = new Error(
        `Timed out acquiring OS mutex lock: ${lockPath}`,
      );
      lockErr.code = "LOCK_TIMEOUT";
      throw lockErr;
    }
    await sleepAsync(15);
  }
}

/**
 * Exclusive OS-kernel-backed lock with diagnostic metadata `{ ownerToken, pid, createdAt, renewedAt }`.
 * - Mutual exclusion is enforced strictly by the OS kernel (auto-released on crash/SIGKILL; zero stale-lock reclaim race).
 * - Diagnostic metadata is written to `lockPath` for observability; release checks `ownerToken` before removing metadata.
 * - Supports periodic lease renewal (`renewIntervalMs`) for long-running Runner leases.
 */
export async function withExclusiveLock(
  lockPath,
  fn,
  {
    timeoutMs = 15_000,
    leaseMs = RUNNER_LEASE_MS,
    renewIntervalMs = 0,
    runnerInfo,
    validate,
    onContention,
  } = {},
) {
  if (!validate) mkdirSync(resolve(lockPath, ".."), { recursive: true });
  const osLock = onContention
    ? await tryOsMutex(lockPath, getOsLockKeyHash(lockPath), true)
    : await acquireOsMutex(lockPath, timeoutMs);
  if (!osLock) return onContention();
  try {
    osLock.check?.();
    validate?.();
    if (typeof runnerInfo === "function") runnerInfo = runnerInfo();
  } catch (error) {
    await osLock.release();
    throw error;
  }
  const ownerToken = randomUUID();
  const createdAt = new Date().toISOString();
  const runnerFields = runnerInfo
    ? {
        startedAt: createdAt,
        adapter: runnerInfo.adapter,
        concurrency: runnerInfo.concurrency,
        activeWorkers: runnerInfo.activeWorkers,
        maxRejections: runnerInfo.maxRejections,
      }
    : {};
  const readOwner = () =>
    runnerInfo
      ? parseRunnerLockBytes(readRunnerLockBytes(lockPath))?.ownerToken
      : readLockMeta(lockPath)?.ownerToken;

  const lastWarningByPhase = new Map();
  const warnRunnerLock = (phase, error) => {
    if (!runnerInfo) return;
    const now = performance.now();
    if (now - (lastWarningByPhase.get(phase) ?? -Infinity) < 60_000) return;
    lastWarningByPhase.set(phase, now);
    console.error(
      `[RUNNER_LOCK_DIAGNOSTIC] ${phase} failed (${error?.code ?? "ERROR"}); OS mutex still held.`,
    );
  };
  const executionsPath = join(dirname(lockPath), RUNNER_EXECUTIONS_FILENAME);
  let executionRef;
  let desiredExecutions = [];
  const checkOwner = () => {
    osLock.check?.();
    if (readOwner() !== ownerToken)
      throw new Error("Runner lock owner changed.");
  };
  const encodeMeta = (renewedAt, omitMetrics = false) => {
    const meta = {
      ownerToken,
      pid: process.pid,
      createdAt,
      renewedAt,
      leaseMs,
      ...runnerFields,
      ...(omitMetrics && { concurrency: undefined, activeWorkers: undefined }),
    };
    let payload = `${JSON.stringify({
      ...meta,
      executionRef: omitMetrics ? undefined : executionRef,
    })}\n`;
    if (
      executionRef &&
      !omitMetrics &&
      Buffer.byteLength(payload) > RUNNER_LOCK_MAX_BYTES
    ) {
      executionRef = undefined;
      warnRunnerLock("execution reference size", { code: "LOCK_TOO_LARGE" });
      payload = `${JSON.stringify(meta)}\n`;
    }
    return payload;
  };
  const writeMeta = (renewedAt, omitMetrics) =>
    atomicWriteSync(lockPath, encodeMeta(renewedAt, omitMetrics));

  let previousLock;
  if (runnerInfo && !onContention) {
    try {
      previousLock = readRunnerLockBytes(lockPath);
    } catch (error) {
      if (error?.code !== "ENOENT") warnRunnerLock("initial read", error);
    }
  }
  let metadataPublished = false;
  try {
    writeMeta(createdAt);
    metadataPublished = true;
  } catch (error) {
    if (onContention) {
      await osLock.release();
      throw error;
    }
    warnRunnerLock("initial write", error);
    if (runnerInfo) {
      // A lease without a reference means unknown, not a stopped Runner.
      // Establish it before dispatch, even when a crashed Runner left a lock.
      try {
        osLock.check?.();
        if (previousLock) {
          if (
            previousLock.length > RUNNER_LOCK_MAX_BYTES ||
            !previousLock.equals(readRunnerLockBytes(lockPath))
          ) {
            throw Object.assign(
              new Error("Runner lock changed during takeover."),
              {
                code: "LOCK_CHANGED",
              },
            );
          }
          osLock.check?.();
          writeMeta(createdAt);
        } else {
          writeFileSync(lockPath, encodeMeta(createdAt), { flag: "wx" });
        }
      } catch (reservationError) {
        warnRunnerLock("initial reservation", reservationError);
        await osLock.release();
        throw reservationError;
      }
    }
  }

  let held = true;
  const commitExecutions = (phase) => {
    executionRef = undefined;
    let withdrawing = false;
    try {
      checkOwner();
      try {
        const ref = randomUUID();
        atomicWriteSync(
          executionsPath,
          encodeExecutions(ref, desiredExecutions),
          { mode: 0o600 },
        );
        executionRef = ref;
      } catch (error) {
        warnRunnerLock(phase, error);
      }
      withdrawing = !executionRef;
      checkOwner();
      writeMeta(new Date().toISOString());
      metadataPublished = true;
    } catch (error) {
      // A replaced sidecar already invalidates the old reference. Do not retry
      // the same failed lock write synchronously; the next renewal can recover.
      warnRunnerLock(withdrawing ? "execution withdrawal" : phase, error);
      executionRef = undefined;
    }
  };
  const publishExecutions = (items) => {
    if (!runnerInfo || !held) return;
    desiredExecutions = items;
    if (metadataPublished) commitExecutions("execution write");
  };
  if (runnerInfo) publishExecutions([]);

  let renewTimer = null;
  if (renewIntervalMs > 0) {
    renewTimer = setInterval(() => {
      if (runnerInfo && !executionRef) {
        commitExecutions("renewal");
        return;
      }
      try {
        osLock.check?.();
        if (readOwner() === ownerToken) writeMeta(new Date().toISOString());
      } catch (error) {
        warnRunnerLock("renewal", error);
      }
    }, renewIntervalMs);
    if (typeof renewTimer.unref === "function") {
      renewTimer.unref();
    }
  }

  const publishRunnerMetrics = ({ concurrency, activeWorkers }) => {
    if (!runnerInfo || !held) throw new Error("Runner lease is not held.");
    if (
      runnerFields.concurrency === concurrency &&
      runnerFields.activeWorkers === activeWorkers
    )
      return;
    Object.assign(runnerFields, { concurrency, activeWorkers });
    if (!metadataPublished) return;
    try {
      osLock.check?.();
      if (readOwner() !== ownerToken)
        throw new Error("Runner lock owner changed.");
    } catch (error) {
      warnRunnerLock("metrics write", error);
      return;
    }
    try {
      writeMeta(new Date().toISOString());
    } catch (error) {
      warnRunnerLock("metrics write", error);
      try {
        osLock.check?.();
        if (readOwner() === ownerToken)
          writeMeta(new Date().toISOString(), true);
      } catch (withdrawalError) {
        warnRunnerLock("metrics withdrawal", withdrawalError);
      }
    }
  };
  try {
    return await fn({
      ownerToken,
      check: () => osLock.check?.(),
      ...(runnerInfo && { publishRunnerMetrics, publishExecutions }),
    });
  } finally {
    held = false;
    if (renewTimer) {
      clearInterval(renewTimer);
    }
    if (runnerInfo) {
      try {
        checkOwner();
        try {
          if (metadataPublished) {
            executionRef = undefined;
            writeMeta(new Date().toISOString());
          }
        } finally {
          unlinkSync(executionsPath);
        }
      } catch (error) {
        if (error?.code !== "ENOENT")
          warnRunnerLock("execution cleanup", error);
      }
    }
    try {
      if (runnerInfo) osLock.check?.();
      if (readOwner() === ownerToken) {
        unlinkSync(lockPath);
      }
    } catch {
      // ignore if already gone
    }
    await osLock.release();
  }
}

function sealCurrentSegment(ledgerDir, currentEvents) {
  const startSeq = currentEvents[0].seq;
  const endSeq = currentEvents[currentEvents.length - 1].seq;
  const eventsDir = getEventsDir(ledgerDir);
  const currentPath = getCurrentSegmentPath(ledgerDir);
  const sealedName = `${padSeq(startSeq)}-${padSeq(endSeq)}.jsonl`;
  const sealedPath = join(eventsDir, sealedName);

  const rawState =
    readUsableRawSnapshot(ledgerDir, startSeq - 1) || createEmptyRawState();
  if (rawState.latestSeq === startSeq - 1) {
    applyEventsToRawState(rawState, currentEvents);
  } else {
    const missing = readEventsAfter(ledgerDir, rawState.latestSeq).filter(
      (e) => e.seq <= endSeq,
    );
    applyEventsToRawState(rawState, missing);
  }

  // Atomically rename current.jsonl -> sealedPath so there is NEVER a crash window
  // where both sealedPath and current.jsonl contain the same events!
  renameWithRetrySync(currentPath, sealedPath);
  atomicWriteSync(currentPath, "");
  writeSnapshot(ledgerDir, rawState);
}

/**
 * The single ledger transaction primitive:
 * acquire `.ledger.lock` -> clean residual .tmp -> reload & verify full log -> validate & decide via `fn(state)`
 * -> dry-run pure reducer -> atomic temp+fsync+rename commit & rotate/checkpoint -> optional `afterCommit` under lock
 * -> token-verified lock release.
 */
export async function transact(
  ledgerDir,
  fn,
  {
    segmentSize,
    beforeCommit = null,
    afterCommit = null,
    migrateWaits = false,
  } = {},
) {
  assertLedgerInitialized(ledgerDir);
  const lockPath = getLedgerLockPath(ledgerDir);
  const segSize = resolveSegmentSize(segmentSize);

  return withProjectWriter(ledgerDir, (check) =>
    withExclusiveLock(
      lockPath,
      async () => {
        const state = loadLedgerState(ledgerDir, {
          useSnapshot: !migrateWaits,
        });
        if (state.project && state.waitModel !== 2 && !migrateWaits) {
          throw makeError(
            "WAIT_MIGRATION_REQUIRED",
            "This ledger uses legacy waits. Stop writers and run migrate-dependencies --dry-run first.",
          );
        }
        cleanupResidualTempFiles(ledgerDir);
        const outcome = await fn(state);
        const pending = Array.isArray(outcome?.events) ? outcome.events : [];
        if (
          migrateWaits &&
          pending.some(({ type }) => type !== "project.waits.migrated")
        ) {
          throw makeError(
            "INVALID_STATE",
            "A dependency migration transaction can only record the cutover.",
          );
        }
        const result = outcome?.result;

        if (pending.length === 0) {
          return { events: [], state, result };
        }

        const now = new Date().toISOString();
        let seq = state.latestSeq;
        const enableMechanical =
          !state._raw.mechanicalVersion &&
          pending.some(hasMechanicalConfiguration);
        const proposed = enableMechanical
          ? [
              {
                type: "mechanical.enabled",
                actor: "silvermoon",
                payload: { version: 1 },
              },
              ...pending,
            ]
          : pending;
        const committed = proposed.map((ev) => {
          seq += 1;
          return {
            seq,
            eventSchemaVersion: EVENT_SCHEMA_VERSION,
            ts: ev.ts || now,
            type: ev.type,
            actor: ev.actor,
            payload: ev.payload || {},
          };
        });

        // Dry-run pure reducer before touching disk so invalid events never corrupt the log.
        const nextRaw = deserializeRawState(serializeRawState(state._raw));
        applyEventsToRawState(nextRaw, committed);
        const operationEvents = enableMechanical
          ? committed.slice(1)
          : committed;

        const currentPath = getCurrentSegmentPath(ledgerDir);
        const existingRaw = existsSync(currentPath)
          ? readFileSync(currentPath, "utf8")
          : "";
        const lines = committed.map((e) => `${JSON.stringify(e)}\n`).join("");
        if (beforeCommit)
          await beforeCommit({ events: operationEvents, result });
        atomicWriteSync(currentPath, existingRaw + lines);

        const currentEvents = parseJsonlFile(currentPath);
        if (currentEvents.length >= segSize) {
          sealCurrentSegment(ledgerDir, currentEvents);
        }

        const nextState = applyProjectIdentity(
          ledgerDir,
          reduceEvents([], serializeRawState(nextRaw)),
        );
        if (typeof afterCommit === "function") {
          await afterCommit({
            events: operationEvents,
            state: nextState,
            result,
          });
        }
        return { events: operationEvents, state: nextState, result };
      },
      {
        validate: () => {
          check();
          assertLedgerInitialized(ledgerDir);
        },
      },
    ),
  );
}
