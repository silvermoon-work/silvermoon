import { randomUUID } from "node:crypto";
import { lstatSync, mkdirSync } from "node:fs";
import { basename, join } from "node:path";
import { atomicWriteSync } from "./atomic-write.mjs";
import {
  aggregateUsage,
  summarizePart,
  usageLimit,
  usageSchema,
} from "./usage.mjs";

function ensureDirectory(path) {
  try {
    mkdirSync(path);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
  if (!lstatSync(path).isDirectory()) throw new Error("Not a directory");
}

function atomicJson(dir, name, value, limit = usageLimit) {
  const json = JSON.stringify(value);
  if (Buffer.byteLength(json) > limit) throw new Error("Usage file limit");
  atomicWriteSync(join(dir, name), json);
}

export function startRunnerUsage(ledgerDir, adapter, evalId) {
  const runnerRunId = randomUUID();
  const evalRunId =
    typeof evalId === "string" && evalId.length > 0 && evalId.length <= 256
      ? evalId
      : null;
  const identity = { schema: usageSchema, runnerRunId, evalRunId, adapter };
  const parent = join(ledgerDir, "telemetry");
  const root = join(parent, "runner");
  const dir = join(root, runnerRunId);
  const warnings = new Set();
  const parts = [];
  let enabled = false;
  let attemptCount = 0;
  function persist(operation, write) {
    try {
      write();
    } catch (error) {
      const code = error.code ?? "INVALID_TELEMETRY_PATH_OR_SIZE";
      const cleanup = error.cleanupError
        ? `:staging-cleanup:${error.cleanupError.code}:${basename(error.stagingPath)}`
        : "";
      const warning = `SILVERMOON_RUNNER_USAGE:${operation}:${code}${cleanup}`;
      if (!warnings.has(warning)) console.warn(`[${warning}] ${runnerRunId}`);
      warnings.add(warning);
    }
  }
  const summary = () => {
    const observed = parts.filter(Boolean);
    return aggregateUsage(observed, attemptCount - observed.length);
  };
  const manifest = (closed, usageSummary) => {
    if (enabled)
      persist("manifest", () =>
        atomicJson(
          dir,
          "run.json",
          { ...identity, closed, attemptCount, usageSummary },
          32 * 1024 * 1024,
        ),
      );
  };
  persist("initialize", () => {
    ensureDirectory(parent);
    ensureDirectory(root);
    mkdirSync(dir);
    enabled = true;
    manifest(false, aggregateUsage([], null));
  });
  return {
    reserve(count) {
      attemptCount += count;
      manifest(false, aggregateUsage([], null));
    },
    record(attemptIndex, fields) {
      const record = { ...identity, attemptIndex, ...fields };
      parts[attemptIndex] = summarizePart(
        record,
        `${runnerRunId}:${attemptIndex}`,
      );
      if (enabled)
        persist("attempt", () =>
          atomicJson(dir, `${attemptIndex}.json`, record),
        );
      return record;
    },
    close() {
      const usageSummary = summary();
      manifest(true, usageSummary);
      return {
        runnerRunId,
        usageSummary,
        ...(warnings.size && { usageWarnings: [...warnings] }),
      };
    },
  };
}
