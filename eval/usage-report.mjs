import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  opendirSync,
  readSync,
} from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import { isDeepStrictEqual } from "node:util";
import {
  aggregateUsage,
  groups,
  isRecord,
  metrics,
  normalizeUsage,
  premiumRequests,
  summarizePart,
  usageLimit,
  usageSchema,
  usageView,
  validValue,
} from "../src/usage.mjs";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const limit = 10_000;
const bytesLimit = 32 * 1024 * 1024;
const states = ["unknown", "complete", "partial", "incomparable"];
const count = (n) => Number.isSafeInteger(n) && n >= 0;
const resetReasons = new Set([
  "disabled",
  "explicit",
  "unsupported",
  "no-local-session",
  "invalid-state",
  "harness-changed",
  "model-changed",
  "role-changed",
  "workspace-changed",
  "resume-failed",
  "session-missing",
  "compacted",
  "overflow",
  "context-ratio",
  "max-dispatches",
]);
const identifier = (value) =>
  typeof value === "string" && value.length > 0 && value.length <= 256;

function directory(path) {
  if (!lstatSync(path).isDirectory()) throw new Error("unsafe-directory");
  return path;
}

function names(path, budget) {
  const dir = opendirSync(path);
  const result = [];
  try {
    for (let entry; (entry = dir.readSync()) !== null;) {
      if (--budget.entries < 0) {
        budget.limited = true;
        break;
      }
      result.push(entry.name);
    }
  } finally {
    dir.closeSync();
  }
  return result.sort();
}

function readJson(path, budget, max = usageLimit) {
  const info = lstatSync(path);
  if (!info.isFile() || info.size > max) throw new Error("unsafe-file");
  if (info.size > budget.bytes) {
    budget.limited = true;
    throw new Error("snapshot-limit");
  }
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const opened = fstatSync(fd);
    if (
      !opened.isFile() ||
      opened.ino !== info.ino ||
      opened.dev !== info.dev ||
      opened.size !== info.size
    )
      throw new Error("file-changed");
    const bytes = Buffer.alloc(info.size + 1);
    let length = 0;
    while (length < bytes.length) {
      const read = readSync(fd, bytes, length, bytes.length - length);
      if (!read) break;
      length += read;
    }
    budget.bytes -= length;
    if (length !== info.size) throw new Error("file-changed");
    return JSON.parse(bytes.toString("utf8", 0, length));
  } finally {
    closeSync(fd);
  }
}

function validPart(record) {
  if (!isRecord(record.usage) || !isRecord(record.state)) return false;
  const unit = record.billingUnit;
  if (
    unit !== null &&
    !(record.adapter === "copilot" && unit === premiumRequests) &&
    !(
      typeof unit === "string" &&
      unit.startsWith(`custom:${record.adapter}:`) &&
      /^[a-z0-9._-]{1,80}$/i.test(
        unit.slice(`custom:${record.adapter}:`.length),
      )
    )
  )
    return false;
  return metrics.every((metric) => {
    const value = record.usage[metric];
    const state = record.state[metric];
    return value === null
      ? state === "unknown" ||
          (metric === "billing_units" && state === "incomparable")
      : validValue(metric, value) &&
          (state === "complete" || state === "partial");
  });
}

export function readWorkerUsage(ledgerDir, run, snapshotDir) {
  const diagnostics = new Set();
  const sourceIds = [];
  const summaries = [];
  const dispatches = [];
  const budget = { entries: limit, bytes: bytesLimit, limited: false };
  let uncertain = run?.captureComplete !== true;
  if (uncertain) diagnostics.add("capture-incomplete");
  const warn = (code) => {
    uncertain = true;
    diagnostics.add(code);
  };
  if (identifier(run?.runId) && ledgerDir) {
    try {
      const rel = relative(snapshotDir, ledgerDir);
      if (isAbsolute(rel) || rel.split(sep).includes(".."))
        throw new Error("unsafe-directory");
      let checked = directory(snapshotDir);
      for (const part of rel.split(sep).filter(Boolean))
        checked = directory(join(checked, part));
      const root = directory(
        join(directory(join(directory(ledgerDir), "telemetry")), "runner"),
      );
      for (const runnerRunId of names(root, budget)) {
        if (!uuid.test(runnerRunId)) continue;
        let dir;
        let manifest;
        try {
          dir = directory(join(root, runnerRunId));
          try {
            manifest = readJson(join(dir, "run.json"), budget, bytesLimit);
          } catch {
            // A damaged or missing manifest can still leave attributable attempts.
            manifest = null;
          }
          if (
            (identifier(manifest?.evalRunId) || manifest?.evalRunId === null) &&
            manifest.evalRunId !== run.runId
          )
            continue;
          const validManifest =
            manifest?.schema === usageSchema &&
            manifest.evalRunId === run.runId &&
            manifest.runnerRunId === runnerRunId &&
            identifier(manifest.adapter) &&
            count(manifest.attemptCount) &&
            manifest.attemptCount <= limit;
          const parts = new Map();
          const conflicts = new Set();
          for (const name of names(dir, budget)) {
            if (!/^\d+\.json$/.test(name)) continue;
            try {
              const record = readJson(join(dir, name), budget);
              if (!isRecord(record)) throw new Error("attempt-invalid");
              if (record.evalRunId !== run.runId) {
                if (validManifest) warn("attempt-run-mismatch");
                continue;
              }
              const index = Number(name.slice(0, -5));
              if (
                record.schema !== usageSchema ||
                record.runnerRunId !== runnerRunId ||
                record.attemptIndex !== index ||
                !count(index) ||
                index >= limit ||
                !identifier(record.adapter) ||
                !identifier(record.dispatchId) ||
                (validManifest &&
                  (record.adapter !== manifest.adapter ||
                    index >= manifest.attemptCount)) ||
                !validPart(record)
              )
                throw new Error("attempt-invalid");
              if (
                parts.has(index) &&
                !isDeepStrictEqual(parts.get(index), record)
              ) {
                conflicts.add(index);
                warn("attempt-conflict");
              } else parts.set(index, record);
            } catch {
              warn("attempt-unreadable");
            }
          }
          if (!validManifest && parts.size === 0) {
            warn("manifest-unreadable");
            continue;
          }
          sourceIds.push(runnerRunId);
          const accepted = [...parts]
            .filter(([index]) => !conflicts.has(index))
            .sort(([a], [b]) => a - b);
          for (const [, record] of accepted) {
            const { comparable } = record;
            const input = comparable?.input;
            const cacheRead = comparable?.cacheRead;
            const tokens =
              count(input) && count(cacheRead) && cacheRead <= input
                ? {
                    input,
                    cacheRead,
                    totalTokens:
                      count(comparable.totalTokens) &&
                      comparable.totalTokens >= input
                        ? comparable.totalTokens
                        : null,
                  }
                : null;
            dispatches.push({
              taskId:
                typeof record.taskId === "string" && /^\d+$/.test(record.taskId)
                  ? record.taskId
                  : null,
              stageId:
                typeof record.stageId === "string" &&
                /^[a-z0-9_-]{1,96}$/i.test(record.stageId)
                  ? record.stageId
                  : null,
              dispatchStartSeq: count(record.dispatchStartSeq)
                ? record.dispatchStartSeq
                : null,
              launchConfirmed: record.launchConfirmed === true,
              sessionReused:
                typeof record.sessionReused === "boolean"
                  ? record.sessionReused
                  : null,
              sessionResetReason: resetReasons.has(record.sessionResetReason)
                ? record.sessionResetReason
                : null,
              resumeAttempted:
                typeof record.resumeAttempted === "boolean"
                  ? record.resumeAttempted
                  : null,
              attempts:
                Array.isArray(record.attempts) &&
                record.attempts.length >= 1 &&
                record.attempts.length <= 2
                  ? record.attempts.length
                  : null,
              firstOutputMs:
                Number.isFinite(record.firstOutputMs) &&
                record.firstOutputMs >= 0
                  ? record.firstOutputMs
                  : null,
              comparable: tokens,
            });
          }
          const leaves = accepted.map(([index, record]) =>
            summarizePart(record, `${runnerRunId}:${index}`),
          );
          const closed = validManifest && manifest.closed === true;
          const missing = closed ? manifest.attemptCount - leaves.length : null;
          if (!closed) warn("runner-unclosed");
          if (missing > 0) diagnostics.add("attempts-missing");
          const summary = aggregateUsage(leaves, missing);
          if (
            closed &&
            missing === 0 &&
            !isDeepStrictEqual(manifest.usageSummary, summary)
          )
            warn("manifest-summary-mismatch");
          summaries.push(summary);
        } catch {
          warn("runner-directory-unreadable");
        }
      }
    } catch (error) {
      warn(
        error.code === "ENOENT"
          ? "runner-telemetry-missing"
          : "runner-telemetry-unreadable",
      );
    }
  } else warn("run-unattributed");
  if (budget.limited) warn("snapshot-limit");
  if (!sourceIds.length) warn("no-attributed-runner");
  const workers = aggregateUsage(summaries, uncertain ? null : 0);
  return {
    workers,
    dispatches,
    sourceIds,
    diagnostics: [...diagnostics, ...workers.diagnostics],
  };
}

export function sessionMetrics(dispatches) {
  const known = dispatches.filter(
    ({ sessionReused }) => sessionReused !== null,
  );
  const latencies = dispatches
    .flatMap(({ firstOutputMs }) =>
      firstOutputMs === null ? [] : [firstOutputMs],
    )
    .sort((a, b) => a - b);
  const tokens = dispatches.flatMap(({ comparable }) =>
    comparable ? [comparable] : [],
  );
  const sum = (key, samples = tokens) =>
    samples.reduce((total, item) => total + item[key], 0);
  const input = sum("input");
  const cacheRead = sum("cacheRead");
  const totals = tokens.filter(({ totalTokens }) => totalTokens !== null);
  return {
    sm_session_dispatches: dispatches.length,
    sm_session_known: known.length,
    sm_session_reused: known.length
      ? known.filter((row) => row.sessionReused).length
      : null,
    sm_session_cache_known: tokens.length,
    sm_session_cache_read_ratio: input > 0 ? cacheRead / input : null,
    sm_session_uncached_input: tokens.length ? input - cacheRead : null,
    sm_session_total_tokens_known: totals.length,
    sm_session_total_tokens: totals.length ? sum("totalTokens", totals) : null,
    sm_session_first_output_known: latencies.length,
    sm_session_first_output_p50_ms:
      latencies[Math.ceil(latencies.length * 0.5) - 1] ?? null,
    sm_session_first_output_p95_ms:
      latencies[Math.ceil(latencies.length * 0.95) - 1] ?? null,
  };
}

export function findUsageLedger(snapshotDir) {
  for (const path of [
    join(snapshotDir, "repo", "ledger"),
    join(snapshotDir, "ledger"),
    join(snapshotDir, "trial", "ledger"),
  ]) {
    try {
      directory(path);
      directory(join(path, "events"));
      return path;
    } catch {
      // Use the canonical path if no candidate has a readable ledger.
    }
  }
  return join(snapshotDir, "repo", "ledger");
}

export function masterUsage(telemetry, runId, billingUnit = null) {
  return summarizePart(
    normalizeUsage(telemetry, { billingUnit, source: "ipab-eval" }),
    `master:${runId ?? "unattributed"}`,
  );
}

export function flatUsage(usage) {
  const result = { sm_usage_version: 1 };
  for (const group of groups) {
    const summary = usage[group];
    for (const metric of metrics) {
      const key = `sm_${group}_${metric}`;
      const item = summary.coverage[metric];
      result[key] = summary.values[metric];
      result[`${key}_state`] = states.indexOf(item.state);
      result[`${key}_known`] = item.known;
      result[`${key}_expected`] = item.expected;
    }
    result[`sm_${group}_billing_unit`] =
      summary.billingParts.length &&
      summary.billingParts.every(({ unit }) => unit === premiumRequests)
        ? 1
        : null;
  }
  return result;
}

export function graderUsage(ctx, ledgerDir, notes) {
  const { workers, diagnostics, dispatches } = readWorkerUsage(
    ledgerDir,
    ctx.run,
    ctx.snapshotDir,
  );
  const usage = usageView(
    masterUsage(ctx.run?.telemetry, ctx.run?.runId),
    workers,
  );
  for (const code of diagnostics) notes.push(`Silvermoon usage: ${code}`);
  if (usage.total.coverage.billing_units.state === "incomparable") {
    const parts = usage.total.billingParts
      .slice(0, 20)
      .map(
        ({ unit, value }) =>
          `${unit === premiumRequests ? unit : "unverified"}=${value}`,
      );
    notes.push(
      `Silvermoon usage: incomparable billing (${parts.join(", ")}${usage.total.billingParts.length > 20 ? ", …" : ""})`,
    );
  }
  return { ...flatUsage(usage), ...sessionMetrics(dispatches) };
}

export function reconcileWorkers(workers, telemetry, hasSnapshot, diagnostics) {
  if (telemetry?.sm_usage_version !== 1) return workers;
  const projected = {
    values: {},
    coverage: {},
    billingParts: [],
    diagnostics: [],
  };
  for (const metric of metrics) {
    const key = `sm_workers_${metric}`;
    const value = telemetry[key];
    const stateId = telemetry[`${key}_state`];
    const state = count(stateId) ? states[stateId] : undefined;
    const known = telemetry[`${key}_known`];
    const expected = telemetry[`${key}_expected`];
    if (
      !state ||
      !count(known) ||
      (expected !== null && (!count(expected) || known > expected)) ||
      (state === "complete" && expected !== known) ||
      (state === "complete" && known === 0 && value !== 0) ||
      (state === "partial" && known < 1) ||
      (state === "incomparable" && (metric !== "billing_units" || known < 2)) ||
      (state === "unknown" || state === "incomparable"
        ? value !== null
        : !validValue(metric, value))
    ) {
      diagnostics.push("grader-projection-invalid");
      return workers;
    }
    projected.values[metric] = value;
    projected.coverage[metric] = { state, known, expected };
  }
  if (!hasSnapshot) {
    diagnostics.push("grader-projection-only");
    if (
      projected.values.billing_units !== null &&
      projected.coverage.billing_units.known > 0
    ) {
      projected.billingParts.push({
        unit: telemetry.sm_workers_billing_unit === 1 ? premiumRequests : null,
        value: projected.values.billing_units,
        sourceId: "grader-workers-subtotal",
      });
    }
    return projected;
  }
  const result = {
    ...workers,
    coverage: { ...workers.coverage },
    values: { ...workers.values },
  };
  for (const metric of metrics) {
    if (
      workers.values[metric] === projected.values[metric] &&
      isDeepStrictEqual(workers.coverage[metric], projected.coverage[metric])
    )
      continue;
    diagnostics.push(`grader-projection-conflict:${metric}`);
    result.values[metric] = null;
    result.coverage[metric] = {
      state: "unknown",
      known: 0,
      expected: workers.coverage[metric].expected || null,
    };
    if (metric === "billing_units") result.billingParts = [];
  }
  return result;
}

export const batchUsage = (results) =>
  Object.fromEntries(
    groups.map((group) => [
      group,
      aggregateUsage(results.map(({ usage }) => usage[group])),
    ]),
  );

export const usageCell = ({ values, coverage }) =>
  metrics
    .map((metric) => {
      const { state, known, expected } = coverage[metric];
      const value = state === "incomparable" ? "≠" : (values[metric] ?? "—");
      return `${value}${state === "partial" ? "\\*" : ""} (${known}/${expected ?? "?"})`;
    })
    .join(" / ");
