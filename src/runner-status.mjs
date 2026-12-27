import {
  constants,
  closeSync,
  fstatSync,
  lstatSync,
  openSync,
  readSync,
} from "node:fs";
import { join } from "node:path";
import { readExecutions, RUNNER_LEASE_MS } from "./runner-executions.mjs";

export const RUNNER_LOCK_FILENAME = ".runner.lock";
export const RUNNER_LOCK_MAX_BYTES = 16 * 1024;
const LOCK_READ_LIMIT = RUNNER_LOCK_MAX_BYTES + 1;
const LOCK_DECODER = new TextDecoder("utf-8", { fatal: true });

export function readRunnerLockBytes(lockPath) {
  const entry = lstatSync(lockPath, { bigint: true });
  if (!entry.isFile()) throw new Error("Runner lock is not a regular file.");

  const fd = openSync(
    lockPath,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const opened = fstatSync(fd, { bigint: true });
    const current = lstatSync(lockPath, { bigint: true });
    if (!opened.isFile() || !current.isFile()) {
      throw new Error("Runner lock is not a regular file.");
    }
    if (
      opened.dev !== entry.dev ||
      opened.ino !== entry.ino ||
      opened.dev !== current.dev ||
      opened.ino !== current.ino
    ) {
      const error = new Error("Runner lock changed during open.");
      error.code = "LOCK_CHANGED";
      throw error;
    }
    const bytes = Buffer.alloc(LOCK_READ_LIMIT);
    let length = 0;
    while (length < bytes.length) {
      const count = readSync(fd, bytes, length, bytes.length - length, null);
      if (!count) break;
      length += count;
    }
    return bytes.subarray(0, length);
  } finally {
    closeSync(fd);
  }
}

export function parseRunnerLockBytes(bytes) {
  if (bytes.length >= LOCK_READ_LIMIT)
    throw new Error("Runner lock is too large.");
  return JSON.parse(LOCK_DECODER.decode(bytes));
}

function isIsoTimestamp(value) {
  if (typeof value !== "string") return false;
  const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,3}))?Z$/.exec(
    value,
  );
  const ms = Date.parse(value);
  return (
    match !== null &&
    Number.isFinite(ms) &&
    new Date(ms).toISOString() ===
      `${match[1]}.${(match[2] ?? "").padEnd(3, "0")}Z`
  );
}

function readRunnerLock(lockPath, readLockBytes) {
  let bytes;
  try {
    bytes = readLockBytes(lockPath);
  } catch (error) {
    if (error?.code === "ENOENT") return { status: "stopped" };
    return {
      status: "unknown",
      diagnostic:
        error?.code === "LOCK_CHANGED" ? "lock-changing" : "lock-unreadable",
    };
  }
  let meta;
  try {
    meta = parseRunnerLockBytes(bytes);
  } catch {
    return { status: "unknown", diagnostic: "lock-invalid" };
  }
  if (
    meta &&
    typeof meta === "object" &&
    !Array.isArray(meta) &&
    typeof meta.ownerToken === "string" &&
    meta.ownerToken.trim() &&
    Number.isInteger(meta.pid) &&
    meta.pid > 0 &&
    meta.pid <= 0x7fffffff &&
    isIsoTimestamp(meta.createdAt) &&
    isIsoTimestamp(meta.renewedAt) &&
    Number.isFinite(meta.leaseMs) &&
    meta.leaseMs > 0 &&
    (!Object.hasOwn(meta, "startedAt") || meta.startedAt === meta.createdAt) &&
    (!Object.hasOwn(meta, "adapter") ||
      (typeof meta.adapter === "string" &&
        /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(meta.adapter))) &&
    (!Object.hasOwn(meta, "concurrency") ||
      (Number.isSafeInteger(meta.concurrency) && meta.concurrency > 0)) &&
    (!Object.hasOwn(meta, "activeWorkers") ||
      (Number.isSafeInteger(meta.activeWorkers) && meta.activeWorkers >= 0)) &&
    (!Object.hasOwn(meta, "maxRejections") ||
      (Number.isSafeInteger(meta.maxRejections) && meta.maxRejections >= 1))
  ) {
    return { meta };
  }
  return { status: "unknown", diagnostic: "lock-invalid" };
}

export function inspectRunner(ledgerDir, pause, options) {
  return observeRunner(ledgerDir, pause, options, false);
}

export function inspectRunnerExecutions(ledgerDir, pause, options) {
  return observeRunner(ledgerDir, pause, options, true);
}

function observeRunner(
  ledgerDir,
  { paused, reason, updatedAt },
  {
    now,
    probePid = (pid) => process.kill(pid, 0),
    readLockBytes = readRunnerLockBytes,
    expectedOwnerToken,
  } = {},
  includeExecutions,
) {
  if (typeof paused !== "boolean") {
    throw new Error("Invalid runner pause state in project ledger.");
  }
  const lockPath = join(ledgerDir, RUNNER_LOCK_FILENAME);
  const report = (status, fields = {}, observed = null, ref) => {
    const runner = {
      paused,
      reason,
      updatedAt,
      status,
      running: status === "unknown" ? null : status === "running",
      pid: null,
      startedAt: null,
      uptimeMs: null,
      adapter: null,
      concurrency: null,
      activeWorkers: null,
      diagnostic: null,
      ...fields,
    };
    if (!includeExecutions) return runner;
    const executions = status === "stopped" ? [] : observed;
    return {
      runner,
      executions,
      executionKey: JSON.stringify([ref, executions]),
    };
  };

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { meta, status, diagnostic } = readRunnerLock(
      lockPath,
      readLockBytes,
    );
    if (!meta) {
      if (diagnostic === "lock-changing") continue;
      return report(status, { diagnostic: diagnostic ?? null });
    }

    const items =
      includeExecutions && meta.adapter && meta.concurrency
        ? readExecutions(ledgerDir, meta.executionRef, meta.activeWorkers)
        : null;
    let probeFailure;
    try {
      probePid(meta.pid);
    } catch (error) {
      probeFailure = error?.code ?? "PROBE_FAILED";
    }

    const confirmed = readRunnerLock(lockPath, readLockBytes);
    const current = confirmed.meta;
    if (
      !current ||
      current.ownerToken !== meta.ownerToken ||
      current.pid !== meta.pid
    ) {
      continue;
    }
    if (
      expectedOwnerToken !== undefined &&
      current.ownerToken !== expectedOwnerToken
    ) {
      return report("unknown", { diagnostic: "lock-owner-changed" });
    }
    if (probeFailure === "ESRCH") {
      return report("stale", { pid: meta.pid, diagnostic: "stale-lock" });
    }
    if (probeFailure) {
      return report("unknown", {
        diagnostic: probeFailure === "EPERM" ? "probe-denied" : "probe-failed",
      });
    }
    const age = (now ?? Date.now()) - Date.parse(current.renewedAt);
    if (age > current.leaseMs) {
      return report("unknown", { diagnostic: "renewal-expired" });
    }
    const startedAt = current.startedAt ?? current.createdAt;
    const sameExecution =
      startedAt === (meta.startedAt ?? meta.createdAt) &&
      current.executionRef === meta.executionRef;
    if (includeExecutions && !sameExecution && attempt === 0) continue;
    const observed =
      sameExecution &&
      current.adapter &&
      current.concurrency &&
      age >= 0 &&
      age <= RUNNER_LEASE_MS &&
      current.leaseMs <= RUNNER_LEASE_MS &&
      items &&
      items.length <= current.activeWorkers
        ? items
        : null;
    return report(
      "running",
      {
        pid: current.pid,
        startedAt,
        uptimeMs: Math.max(0, (now ?? Date.now()) - Date.parse(startedAt)),
        adapter: current.adapter ?? null,
        ...(current.maxRejections === undefined
          ? {}
          : { maxRejections: current.maxRejections }),
        concurrency: current.adapter ? (current.concurrency ?? null) : null,
        activeWorkers:
          current.adapter && current.concurrency
            ? (current.activeWorkers ?? null)
            : null,
        diagnostic:
          current.adapter && current.concurrency
            ? null
            : "legacy-config-unavailable",
      },
      observed,
      observed && `${current.ownerToken}:${current.executionRef}`,
    );
  }
  return report("unknown", { diagnostic: "lock-changing" });
}

export function isConfirmedRunner({ paused, status, diagnostic }) {
  // A live generic lease is "running" for legacy status, but only Runner leases
  // publish both adapter and concurrency (and have no diagnostic).
  return !paused && status === "running" && diagnostic === null;
}

function formatUptime(ms) {
  if (ms === null) return "unknown";
  const seconds = Math.floor(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const remainder = String(seconds % 60);
  if (hours)
    return `${hours}h ${String(minutes).padStart(2, "0")}m ${remainder.padStart(2, "0")}s`;
  if (minutes) return `${minutes}m ${remainder.padStart(2, "0")}s`;
  return `${remainder}s`;
}

export function formatRunnerStatus({ runner }) {
  return [
    `Runner: ${runner.status}`,
    `Paused: ${runner.paused ? "yes" : "no"}`,
    ...(runner.reason ? [`Pause reason: ${runner.reason}`] : []),
    `PID: ${runner.pid ?? "unknown"}`,
    `Started at: ${runner.startedAt ?? "unknown"}`,
    `Uptime: ${formatUptime(runner.uptimeMs)}`,
    `Adapter: ${runner.adapter ?? "unknown"}`,
    `Concurrency: ${runner.concurrency ?? "unknown"}`,
    `Active workers: ${runner.activeWorkers ?? "unknown"}`,
    `Diagnostic: ${runner.diagnostic ?? "none"}`,
  ].join("\n");
}
