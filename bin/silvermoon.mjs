#!/usr/bin/env node

// src/cli/silvermoon.mjs
import { readFileSync as readFileSync3 } from "node:fs";
import { dirname as dirname2, join as join4, resolve as resolve4 } from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";
import { parseArgs as parseStrictArgs } from "node:util";
import {
  BUILTIN_ADAPTER_NAMES as BUILTIN_ADAPTER_NAMES2,
  WAIT_REASONS,
  activateTask,
  addDirective,
  approveStage as approveStage2,
  archiveProject,
  assertStorage,
  closeTask,
  compareTaskIds,
  computeNextAction as computeNextAction2,
  configureTower as configureTower2,
  countTaskTags,
  createTask as createTask2,
  deactivateTask,
  defineRole,
  defineTemplate,
  deriveStageStatus as deriveStageStatus2,
  mechanicalProjection as mechanicalProjection2,
  mechanicalHandoff,
  stageBasis,
  exportPreset,
  formatDoctorHuman as formatDoctorHuman2,
  formatRunnerStatus,
  getFlagBool as getFlagBool2,
  getFlagInt as getFlagInt3,
  getFlagString as getFlagString4,
  getLatestSeq as getLatestSeq2,
  getRunnerConcurrencyFlag as getRunnerConcurrencyFlag2,
  getStrictOptionalString as getStrictOptionalString3,
  readRepeatableOptions as readRepeatableOptions2,
  handleCliError as handleCliError3,
  importPreset,
  migrateDependencies,
  initProject,
  insertStage,
  inspectRunner as inspectRunner3,
  isCanonicalTaskId as isCanonicalTaskId2,
  listAvailablePresets,
  loadLedgerState as loadLedgerState3,
  matchesTaskFocus,
  migrateObjects,
  parseArgs as parseArgs4,
  parseInteractionExpectedCid,
  parsePriorityTaskFocus,
  parseTaskFocus,
  parseTaskResolution,
  pauseRunner,
  planTextInputs as planTextInputs2,
  preferencesError,
  prepareInteractionDocumentUpdate,
  prepareWikiDraft as prepareWikiDraft2,
  printOutput as printOutput3,
  pruneTaskWorktree,
  readTextInputs as readTextInputs2,
  readUserConfig,
  recommendModel,
  rejectStage as rejectStage2,
  retryStage,
  repairObjectViews as repairObjectViews2,
  resolveAdapter as resolveAdapter2,
  resolveBoundModel,
  resolveLedgerDir as resolveLedgerDir2,
  resolveBoundObject,
  requireLedger as requireLedger2,
  resolveStorage as resolveStorage2,
  restoreProject,
  resumeRunner,
  retireDirective,
  retireRole,
  runDoctorWithIpab as runDoctorWithIpab2,
  selectListedTasks as selectListedTasks2,
  setRoleModel,
  setRunnerConcurrency,
  setStageApprovers as setStageApprovers2,
  setTaskDeps,
  taskWaitView,
  validateWaitFlags as validateWaitFlags2,
  setTaskPriority,
  setTower,
  setWorkspace,
  showInteractionDocument,
  slugifyProjectName,
  storageError,
  syncRoleModels,
  tagTask,
  updateStage,
  updateWiki as updateWiki2,
  waitForLedgerEvent as waitForLedgerEvent2,
  waitForSelection
} from "../lib/core.mjs";

// src/cli/runner.mjs
import { dirname, join as join3, resolve as resolve2 } from "node:path";
import { lstatSync as lstatSync3, realpathSync as realpathSync2 } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

// src/usage.mjs
var metrics = [
  "input_tokens",
  "output_tokens",
  "cache_read_tokens",
  "billing_units"
];
var premiumRequests = "copilot.premium_request.v1";
var usageSchema = "silvermoon/runner-usage@1";
var usageLimit = 64 * 1024;
var metricMap = (fn) => Object.fromEntries(metrics.map((metric) => [metric, fn(metric)]));
var isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
var own = (value, key) => isRecord(value) && Object.hasOwn(value, key) ? value[key] : void 0;
var validValue = (metric, value) => typeof value === "number" && value >= 0 && (metric === "billing_units" ? Number.isFinite(value) : Number.isSafeInteger(value));
function normalizeUsage(raw, { aliases = {}, billingUnit = null, source = "no-report" } = {}) {
  const usage2 = metricMap((metric) => {
    const values = [metric, ...aliases[metric] ?? []].map((key) => own(raw, key)).filter((value) => value !== void 0 && value !== null);
    return values.length && validValue(metric, values[0]) && values.every((value) => value === values[0]) ? values[0] : null;
  });
  return {
    usage: usage2,
    state: metricMap(
      (metric) => usage2[metric] === null ? "unknown" : "complete"
    ),
    billingUnit: usage2.billing_units === null ? null : billingUnit,
    source
  };
}
function summarizePart(part, sourceId) {
  return {
    values: part.usage,
    coverage: metricMap((metric) => ({
      state: part.state[metric],
      known: Number(part.usage[metric] !== null),
      expected: 1
    })),
    billingParts: part.usage.billing_units === null ? [] : [
      {
        unit: part.billingUnit,
        value: part.usage.billing_units,
        sourceId
      }
    ],
    diagnostics: []
  };
}
function aggregateUsage(parts, expectedExtra = 0) {
  const values = {};
  const coverage = {};
  const diagnostics = new Set(parts.flatMap((part) => part.diagnostics));
  const billingParts = parts.flatMap((part) => part.billingParts);
  for (const metric of metrics) {
    let expected = expectedExtra;
    let known = 0;
    let sum = 0;
    let partial = false;
    let unavailable = false;
    for (const part of parts) {
      const item = part.coverage[metric];
      known += item.known;
      expected = expected === null || item.expected === null ? null : expected + item.expected;
      partial ||= item.state === "partial";
      unavailable ||= item.state === "incomparable" || item.known > 0 && part.values[metric] === null;
      sum += part.values[metric] ?? 0;
    }
    const incomparable = metric === "billing_units" && (parts.some((part) => part.coverage[metric].state === "incomparable") || billingParts.length > 1 && (!billingParts[0].unit || billingParts.some(({ unit }) => unit !== billingParts[0].unit)));
    const overflow = !validValue(metric, sum);
    if (overflow) diagnostics.add(`overflow:${metric}`);
    const state = incomparable ? "incomparable" : overflow || unavailable || known === 0 && expected !== 0 ? "unknown" : partial || expected !== known ? "partial" : "complete";
    values[metric] = state === "unknown" || state === "incomparable" ? null : sum;
    coverage[metric] = { state, known, expected };
  }
  return {
    values,
    coverage,
    billingParts,
    diagnostics: [...diagnostics].sort()
  };
}

// src/adapter-usage.mjs
var limit = 1024 * 1024;
var prefix = "SILVERMOON_USAGE ";
var copilotAliases = {
  input_tokens: ["inputTokens"],
  output_tokens: ["outputTokens"],
  cache_read_tokens: ["cacheReadTokens"],
  billing_units: ["premiumRequests", "totalPremiumRequests"]
};
function parseRecord(text) {
  if (!text.startsWith("{") || Buffer.byteLength(text) > limit) return null;
  try {
    const value = JSON.parse(text);
    return isRecord(value) ? value : null;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return null;
  }
}
function* frames(text) {
  const document = text.length <= limit && parseRecord(text.trim());
  if (document) {
    yield { raw: document, line: text, protocol: false, document: true };
    return;
  }
  for (let start = 0; start < text.length; ) {
    const newline = text.indexOf("\n", start);
    const end = newline < 0 ? text.length : newline;
    const line = text.slice(start, end);
    start = end + 1;
    const trimmed = line.trim();
    const protocol = trimmed.startsWith(prefix);
    const body = protocol ? trimmed.slice(prefix.length).trim() : trimmed;
    const oversized = body.startsWith("{") && (body.length > limit || Buffer.byteLength(body) > limit);
    yield {
      raw: oversized ? null : parseRecord(body),
      line,
      protocol,
      oversized
    };
  }
}
var nested = (record) => [record, record.data].some(
  (value) => value?.agentId != null || value?.agent_id != null || value?.parentAgentId != null || value?.parentToolCallId != null || value?.toolCallId != null || value?.tool_call_id != null || value?.role === "tool" || value?.role === "subagent"
);
var strings = (...values) => values.filter((x) => typeof x === "string");
function copilotUsage(usage2, source) {
  return normalizeUsage(usage2, {
    aliases: copilotAliases,
    billingUnit: own(usage2, "billing_units") == null ? premiumRequests : null,
    source
  });
}
function consensus(parts, source) {
  const result = normalizeUsage(null, { source });
  const first = parts[0];
  if (!first) return result;
  for (const metric of metrics) {
    if (parts.every(
      (part) => part.usage[metric] === first.usage[metric] && (metric !== "billing_units" || part.billingUnit === first.billingUnit)
    )) {
      result.usage[metric] = first.usage[metric];
      result.state[metric] = first.state[metric];
    }
  }
  if (result.usage.billing_units !== null)
    result.billingUnit = first.billingUnit;
  return result;
}
function collectUsage(adapter, stdout, stderr, dispatchId, interrupted, builtin = ["copilot", "claude", "codex"].includes(adapter)) {
  const finals = [];
  const updates = [];
  const turns = /* @__PURE__ */ new Map();
  let stale = false;
  let blocked = false;
  let lastAgentMessage = "";
  let terminalReply = false;
  const diagnose = (...texts) => {
    for (const text of strings(...texts)) {
      stale ||= text.includes("STALE_DISPATCH");
      blocked ||= text.includes("CHILDREN_INCOMPLETE") || text.includes("CONFLICT");
    }
  };
  let oversized = false;
  let dispatchMismatch = false;
  let sessionId;
  for (const text of [stdout, stderr]) {
    let turn = 0;
    let activeTurnId;
    let completed = true;
    for (const { raw, line, protocol, document, oversized: large } of frames(
      text
    )) {
      oversized ||= large;
      if (large || protocol && !builtin && !raw) continue;
      if (!raw) {
        diagnose(line);
        continue;
      }
      if (!builtin) {
        const usageFrame = (document || protocol) && isRecord(raw.usage) && Object.keys(raw).every(
          (key) => ["usage", "billingUnit", "dispatchId"].includes(key)
        );
        if (usageFrame && (!Object.hasOwn(raw, "dispatchId") || raw.dispatchId === dispatchId)) {
          const unit = raw.billingUnit;
          finals.push(
            normalizeUsage(raw.usage, {
              billingUnit: typeof unit === "string" && /^[a-z0-9._-]{1,80}$/i.test(unit) ? `custom:${adapter}:${unit}` : null,
              source: "custom"
            })
          );
        } else if (usageFrame) {
          dispatchMismatch = true;
        } else if (!protocol) {
          diagnose(line);
        }
        continue;
      }
      if ([raw, raw.data].some(
        (value) => isRecord(value) && Object.hasOwn(value, "dispatchId") && value.dispatchId !== dispatchId
      )) {
        dispatchMismatch = true;
        continue;
      }
      const type = raw.type ?? raw.kind;
      if (typeof type !== "string") {
        diagnose(line);
        continue;
      }
      if (nested(raw)) continue;
      if (adapter === "copilot") {
        const eventSession = raw.sessionId ?? raw.data?.sessionId;
        if (type === "session.start" && typeof eventSession === "string")
          sessionId ??= eventSession;
        if (sessionId && eventSession && sessionId !== eventSession) continue;
      }
      if (type === "error" || type === "turn.failed") {
        diagnose(raw.message, raw.error?.message, raw.data?.message, raw.error);
      }
      if (adapter === "codex") {
        const id = strings(raw.turn_id, raw.turnId, raw.id).find(Boolean);
        if (type === "turn.started") {
          if (completed) {
            turn += 1;
            activeTurnId = void 0;
          }
          activeTurnId = id ?? activeTurnId;
          completed = false;
        }
        if (type === "turn.completed") {
          activeTurnId = id ?? activeTurnId;
          const key = activeTurnId ? `id:${activeTurnId}` : `turn:${turn}`;
          if (!turns.has(key)) turns.set(key, []);
          if (isRecord(raw.usage))
            turns.get(key).push(
              normalizeUsage(raw.usage, {
                aliases: { cache_read_tokens: ["cached_input_tokens"] },
                source: "codex.turn"
              })
            );
          completed = true;
        }
        if (type === "item.completed" && raw.item?.type === "agent_message") {
          if (typeof raw.item.text === "string")
            lastAgentMessage = raw.item.text;
        }
      } else if (type === "result" || adapter === "copilot" && type === "final") {
        const reply = strings(
          raw.result,
          raw.text,
          raw.content,
          raw.message,
          raw.data?.content,
          raw.data?.result
        );
        terminalReply ||= reply.some((text2) => text2.trim() !== "");
        diagnose(...reply);
        const usage2 = raw.usage ?? raw.data?.usage;
        if (isRecord(usage2))
          finals.push(
            adapter === "copilot" ? copilotUsage(usage2, "copilot.result") : normalizeUsage(usage2, {
              aliases: { cache_read_tokens: ["cache_read_input_tokens"] },
              source: "claude.result"
            })
          );
      } else if (adapter === "copilot" && type === "usage") {
        updates.push(
          copilotUsage(raw.usage ?? raw.data?.usage ?? raw, "copilot.usage")
        );
      } else if (adapter === "copilot" && (type === "assistant.message" || type === "assistant_message")) {
        lastAgentMessage = strings(raw.data?.content, raw.text, raw.content)[0] ?? lastAgentMessage;
      }
    }
  }
  let part;
  if (builtin && adapter === "codex" && turns.size) {
    const summary = aggregateUsage(
      [...turns.values()].map(
        (values, i) => summarizePart(consensus(values, "codex.turn"), String(i))
      )
    );
    part = {
      usage: summary.values,
      state: metricMap(
        (metric) => summary.values[metric] === null ? "unknown" : interrupted || oversized ? "partial" : summary.coverage[metric].state
      ),
      source: summary.diagnostics.length ? "codex.overflow" : "codex.turn",
      billingUnit: null
    };
  } else {
    const candidates = finals.length ? finals : builtin && adapter === "copilot" ? updates : [];
    part = consensus(
      candidates,
      candidates[0]?.source ?? (oversized ? "frame-limit" : dispatchMismatch ? "dispatch-mismatch" : "no-report")
    );
    if (oversized || interrupted && !finals.length) {
      for (const metric of metrics)
        if (part.usage[metric] !== null) part.state[metric] = "partial";
    }
  }
  if (builtin && (adapter === "codex" || adapter === "copilot" && !terminalReply))
    diagnose(lastAgentMessage);
  return {
    ...part,
    // Keep evidence of a report even when conflicting values normalize to unknown.
    modelUsageReported: finals.length > 0 || updates.length > 0 || turns.size > 0,
    diagnostic: { stale, blocked }
  };
}

// src/runner-session-usage.mjs
function attemptUsage(parts) {
  if (parts.length === 1) return parts[0];
  const billingUnit = parts.find(({ billingUnit: billingUnit2 }) => billingUnit2)?.billingUnit ?? null;
  const summary = aggregateUsage(
    parts.map(
      (part, index) => summarizePart(
        part.source === "no-model-call" ? { ...part, billingUnit } : part,
        String(index)
      )
    )
  );
  return {
    usage: summary.values,
    state: metricMap((key) => summary.coverage[key].state),
    billingUnit: summary.values.billing_units === null ? null : billingUnit,
    source: "session-attempts"
  };
}
function differenceUsage(before, after) {
  if (!before?.domain || before.domain !== after?.domain)
    return normalizeUsage(null, { source: "unverified-cumulative" });
  const values = metricMap(
    (key) => validValue(key, before.usage?.[key]) && validValue(key, after.usage?.[key]) && after.usage[key] >= before.usage[key] ? after.usage[key] - before.usage[key] : null
  );
  return normalizeUsage(values, {
    source: "copilot.current-turn",
    billingUnit: premiumRequests
  });
}
function comparableTokens(part, inputIncludesCache, cacheWrite) {
  const complete = (name) => part.state[name] === "complete" ? part.usage[name] : null;
  const raw = complete("input_tokens");
  const read = complete("cache_read_tokens");
  const output = complete("output_tokens");
  const totalInput = raw === null || read === null ? null : inputIncludesCache === true ? raw : inputIncludesCache === false && Number.isSafeInteger(cacheWrite) && cacheWrite >= 0 ? raw + read + cacheWrite : null;
  const input = Number.isSafeInteger(totalInput) && totalInput >= read ? totalInput : null;
  const total = input === null || output === null ? null : input + output;
  return {
    input,
    cacheRead: input === null ? null : read,
    uncachedInput: input === null ? null : input - read,
    totalTokens: Number.isSafeInteger(total) ? total : null,
    cacheReadRatio: input > 0 ? read / input : null
  };
}

// adapters/copilot-session.mjs
import { spawnSync } from "node:child_process";
import {
  closeSync,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  readSync,
  realpathSync,
  writeSync
} from "node:fs";
import { homedir } from "node:os";
import { delimiter, isAbsolute, join, resolve } from "node:path";
function physical(path) {
  const real = realpathSync.native(path);
  return process.platform === "win32" ? real.toLowerCase() : real;
}
function copilotSessionProfile() {
  const name = process.platform === "win32" ? "copilot.exe" : "copilot";
  const home = process.env.COPILOT_HOME || join(homedir(), ".copilot");
  if (!isAbsolute(home)) return null;
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    if (!isAbsolute(dir)) continue;
    const executable = join(dir, name);
    const stat = lstatSync(executable, { throwIfNoEntry: false });
    if (!stat) continue;
    const probe = spawnSync(executable, ["--version"], {
      input: "",
      encoding: "utf8",
      windowsHide: true,
      timeout: 5e3
    });
    if (probe.status !== 0 || !/^GitHub Copilot CLI 1\.0\.129\.?\r?$/m.test(probe.stdout))
      return null;
    const homePath = resolve(home);
    return {
      executable,
      fingerprint: [physical(executable), stat.size, stat.mtimeMs, "1.0.129"],
      home: homePath,
      physicalHome: lstatSync(homePath, { throwIfNoEntry: false }) ? physical(homePath) : process.platform === "win32" ? homePath.toLowerCase() : homePath
    };
  }
  return null;
}

// src/runner-usage.mjs
import { randomUUID as randomUUID2 } from "node:crypto";
import { lstatSync as lstatSync2, mkdirSync } from "node:fs";
import { basename, join as join2 } from "node:path";

// src/atomic-write.mjs
import { randomUUID } from "node:crypto";
import {
  closeSync as closeSync2,
  fsyncSync,
  openSync as openSync2,
  renameSync,
  rmSync,
  writeFileSync
} from "node:fs";
var retryableCodes = /* @__PURE__ */ new Set(["EPERM", "EACCES", "EBUSY"]);
var retryDelaysMs = [5, 10, 20, 40, 80, 120, 120];
var sleeper = new Int32Array(new SharedArrayBuffer(4));
function renameWithRetrySync(source, target) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      renameSync(source, target);
      return;
    } catch (error) {
      const delay2 = retryDelaysMs[attempt];
      if (process.platform !== "win32" || !retryableCodes.has(error?.code) || delay2 === void 0) {
        throw error;
      }
      Atomics.wait(sleeper, 0, 0, delay2);
    }
  }
}
function cleanupStagingAfterError(path, error, { recursive = false } = {}) {
  try {
    rmSync(path, { force: true, recursive });
  } catch (cleanupError) {
    error.message += `; could not remove staging path ${path}: ${cleanupError.message}`;
    error.cleanupError = cleanupError;
    error.stagingPath = path;
  }
}
function atomicWriteSync(target, content, { mode = 438 } = {}) {
  const tmp = `${target}.tmp-${randomUUID()}`;
  let fd = openSync2(tmp, "wx", mode);
  try {
    writeFileSync(fd, content, "utf8");
    fsyncSync(fd);
    const writtenFd = fd;
    fd = void 0;
    closeSync2(writtenFd);
    renameWithRetrySync(tmp, target);
  } catch (error) {
    if (fd !== void 0) {
      try {
        closeSync2(fd);
      } catch (closeError) {
        error.message += `; could not close staging file ${tmp}: ${closeError.message}`;
      }
    }
    cleanupStagingAfterError(tmp, error);
    throw error;
  }
}

// src/runner-usage.mjs
function ensureDirectory(path) {
  try {
    mkdirSync(path);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
  if (!lstatSync2(path).isDirectory()) throw new Error("Not a directory");
}
function atomicJson(dir, name, value, limit2 = usageLimit) {
  const json = JSON.stringify(value);
  if (Buffer.byteLength(json) > limit2) throw new Error("Usage file limit");
  atomicWriteSync(join2(dir, name), json);
}
function startRunnerUsage(ledgerDir, adapter, evalId) {
  const runnerRunId = randomUUID2();
  const evalRunId = typeof evalId === "string" && evalId.length > 0 && evalId.length <= 256 ? evalId : null;
  const identity = { schema: usageSchema, runnerRunId, evalRunId, adapter };
  const parent = join2(ledgerDir, "telemetry");
  const root = join2(parent, "runner");
  const dir = join2(root, runnerRunId);
  const warnings = /* @__PURE__ */ new Set();
  const parts = [];
  let enabled = false;
  let attemptCount = 0;
  function persist(operation, write) {
    try {
      write();
    } catch (error) {
      const code = error.code ?? "INVALID_TELEMETRY_PATH_OR_SIZE";
      const cleanup = error.cleanupError ? `:staging-cleanup:${error.cleanupError.code}:${basename(error.stagingPath)}` : "";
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
      persist(
        "manifest",
        () => atomicJson(
          dir,
          "run.json",
          { ...identity, closed, attemptCount, usageSummary },
          32 * 1024 * 1024
        )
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
        `${runnerRunId}:${attemptIndex}`
      );
      if (enabled)
        persist(
          "attempt",
          () => atomicJson(dir, `${attemptIndex}.json`, record)
        );
      return record;
    },
    close() {
      const usageSummary = summary();
      manifest(true, usageSummary);
      return {
        runnerRunId,
        usageSummary,
        ...warnings.size && { usageWarnings: [...warnings] }
      };
    }
  };
}

// src/cli/runner.mjs
import {
  BUILTIN_ADAPTER_NAMES,
  OBJECT_VIEW_JOURNAL,
  RUNNER_LOCK_FILENAME,
  assertLedgerInitialized,
  authorizeCheckRelease,
  guardProjectAccess,
  clearWorktreeInUse,
  computeNextAction,
  executeComparisons,
  formatDoctorHuman,
  getFlagInt,
  getMaxRejectionsFlag,
  getFlagString,
  getLedgerLockPath,
  getLatestSeq,
  getRunnerConcurrencyFlag,
  handleCliError,
  inspectRunner,
  isConfirmedRunner,
  loadLedgerState,
  markWorktreeInUse,
  openRunnerSessions,
  parseArgs,
  parseSessionPolicy,
  printOutput,
  readEventsAfter,
  registerActiveDispatch,
  repairObjectViews,
  clearActiveDispatch,
  canRetryWorkerDispatch,
  settleWorkerDispatch,
  resolveAdapter,
  requireLedger,
  resolveStorage,
  resolveWorkspaceRuntime,
  runDoctorWithIpab,
  runCheckJob,
  runMechanicalJob,
  startDispatch,
  waitForLedgerEvent,
  withExclusiveLock
} from "../lib/core.mjs";
var __dirname = dirname(fileURLToPath(import.meta.url));
var skillRoot = resolve2(__dirname, "..");
var isInternalAction = (action) => action === "check" || action === "mechanical-propose";
var RUNNER_CONCURRENCY_HELP = `Runner \u5E76\u53D1\uFF081..9007199254740991 \u7684\u5341\u8FDB\u5236\u6574\u6570\uFF09\uFF1A
  silvermoon set-runner-concurrency --project demo --concurrency 2 --json
  silvermoon run --project demo --adapter copilot
  silvermoon runner-status --project demo --json

\u4EC5 Master \u53EF\u5199\u5165\u9879\u76EE\u8D26\u672C\u3002\u5DF2\u6709 Runner \u65E0\u9700\u91CD\u542F\uFF0C\u8C03\u9AD8\u5373\u8865\u69FD\uFF0C\u8C03\u4F4E\u4E0D\u6253\u65AD\u5728\u9014 Worker\uFF1B
\u8BBE\u7F6E\u4E0D\u4F1A\u542F\u52A8\u6216\u6062\u590D Runner\u3002run \u672A\u4F20 --concurrency \u65F6\u8BFB\u8D26\u672C\u8BBE\u5B9A\uFF0C\u672A\u8BBE\u7F6E\u5219\u4E3A 3\u3002
\u663E\u5F0F\u503C\u53EA\u8986\u76D6\u672C\u6B21\u542F\u52A8\u7684\u521D\u59CB\u76EE\u6807\uFF0C\u4E0D\u5199\u8D26\u672C\uFF1B\u540E\u7EED\u8BBE\u7F6E\u53D6\u4EE3\u8986\u76D6\uFF0C\u65E0\u53C2\u91CD\u542F\u4ECD\u8BFB\u8D26\u672C\u3002
runner-status \u548C show-status \u7684 JSON \u4E2D\uFF0Cconcurrency \u662F\u5DF2\u91C7\u7EB3\u76EE\u6807\uFF0CactiveWorkers \u662F\u5DF2\u5360\u69FD\u6570\u3002
\u9996\u6B21\u5199\u5165\u65B0\u8BBE\u7F6E\u524D\uFF0C\u5148\u534F\u8C03\u505C\u5199\u3001\u5907\u4EFD\u8D26\u672C\u5E76\u5347\u7EA7\u5168\u90E8\u5171\u4EAB\u8BFB\u5199\u7AEF\u53CA Runner\u3002`;
function printHelp() {
  console.log(`Silvermoon Deterministic Runner (Single-Lease Dual-Loop Scheduler)

Usage:
  silvermoon run --ledger <path> --adapter <id> [options]
  node bin/silvermoon.mjs run --ledger <path> --adapter <id> [options]

Supported Adapters:
  Built-ins: ${BUILTIN_ADAPTER_NAMES.join(", ")}
  Custom: explicitly registered in ~/.silvermoon/config.json under "adapters.<id>"

Options:
  --ledger <path>          Project ledger directory (or --project <slug>)
  --adapter <id>           Adapter ID (or SILVERMOON_ADAPTER env var)
  --concurrency <n>        \u672C\u6B21\u542F\u52A8\u7684\u521D\u59CB\u5E76\u53D1\u76EE\u6807\uFF081..9007199254740991\uFF09
  --watch                  Keep running on user gates, auto-resuming when ledger changes
  --max-steps <n>          Maximum dispatch steps before stopping (default: 50)
  --max-rejections <n>     Escalate after N rejections on a stage (default: 3)
  --session-mode <mode>    Local harness sessions: auto (default) or off
  --reset-session <id:role> Invalidate one role session before starting a new Runner
  --session-context-ratio <n> Rebuild at this fraction of the context window (default: 0.60)
  --session-max-dispatches <n> Rebuild after N dispatches without window telemetry (default: 12)
  --dry-run                Print resolved adapter & next computed action without executing
  --if-not-running         Start once or report a healthy existing Runner (not with --dry-run)
  --json                   Output structured JSON summary
  -h, --help               Show this help message

${RUNNER_CONCURRENCY_HELP}
`);
}
function dispatchPreconditions(pkt, dispatchStartSeq) {
  return {
    dispatchStartSeq,
    dispatchId: pkt.dispatchId,
    taskId: pkt.taskId,
    stageId: pkt.stageId,
    basisCid: pkt.basisCid,
    action: pkt.action,
    role: pkt.role,
    roleCid: pkt.roleCid,
    dispatchEpoch: pkt.dispatchEpoch,
    towerRevision: pkt.towerRevision,
    contractRevision: pkt.contractRevision,
    approvalPolicyRevision: pkt.approvalPolicyRevision,
    expectedUpstreamConsensusId: pkt.expectedUpstreamConsensusId,
    expectedProposalId: pkt.expectedProposalId,
    workspaceRevision: pkt.workspaceRevision,
    directiveWatermarkSeq: pkt.directiveWatermarkSeq
  };
}
function runnerBlocked(runner, diagnostic) {
  if (diagnostic && !runner.paused) {
    runner = {
      ...runner,
      status: "unknown",
      running: null,
      concurrency: null,
      activeWorkers: null,
      diagnostic
    };
  }
  const state = runner.paused ? "paused" : runner.status;
  return Object.assign(
    new Error(`Runner state is ${state}; operator verification required.`),
    { code: `RUNNER_${state.toUpperCase()}`, details: { runner } }
  );
}
function dispatchRetryIdentity(pkt) {
  try {
    const cwd = realpathSync2.native(pkt.workspace?.cwd || pkt.ledgerDir);
    const note = lstatSync3(pkt.contextPath, { throwIfNoEntry: false });
    return JSON.stringify([
      cwd,
      note && [note.dev, note.ino, note.size, note.mtimeMs, note.ctimeMs]
    ]);
  } catch {
    return null;
  }
}
async function observeContendedRunner(observe) {
  const deadline = performance.now() + 2e3;
  while (true) {
    const runner = observe();
    if (runner.paused || runner.status === "stale") throw runnerBlocked(runner);
    if (runner.status === "running") {
      if (!isConfirmedRunner(runner)) {
        throw runnerBlocked(runner, "runner-identity-unconfirmed");
      }
      return {
        ok: true,
        outcome: "already-running",
        runner,
        stepsExecuted: 0,
        dispatches: []
      };
    }
    if (runner.status === "unknown" && runner.diagnostic !== "lock-changing") {
      throw runnerBlocked(runner);
    }
    const remaining = deadline - performance.now();
    if (remaining <= 0) {
      throw runnerBlocked(runner, "owner-unconfirmed");
    }
    await delay(Math.min(25, remaining));
  }
}
async function runRunnerCli(argv = process.argv.slice(2), {
  onBeforeBatchLock,
  prepareWorkspace = resolveWorkspaceRuntime,
  proposerGithubToken
} = {}) {
  const { flags } = parseArgs(argv);
  if (flags.help) {
    printHelp();
    process.exit(0);
  }
  try {
    const sessionPolicy = parseSessionPolicy(flags);
    const explicitConcurrency = getRunnerConcurrencyFlag(flags, {
      optional: true
    });
    const storage = resolveStorage({
      ledgerOption: flags.ledger,
      projectSlug: flags.project
    });
    const adapterId = getFlagString(flags, "adapter") || process.env.SILVERMOON_ADAPTER || "";
    const maxSteps = Math.max(1, getFlagInt(flags, "max-steps", 50));
    const maxRejections = getMaxRejectionsFlag(flags) ?? 3;
    const watchMode = Boolean(flags.watch);
    const dryRun = Boolean(flags["dry-run"]);
    const once = flags["if-not-running"] === true;
    if (flags["if-not-running"] !== void 0 && (!once || dryRun)) {
      throw Object.assign(
        new Error(
          "--if-not-running must be used without a value and cannot be combined with --dry-run."
        ),
        { code: "INVALID_ARGUMENT" }
      );
    }
    const preflight = dryRun ? null : await runDoctorWithIpab({ adapter: adapterId, storage, runner: true });
    if (preflight && !preflight.ok) {
      const failedChecks = preflight.checks.filter(
        (c) => c.blocking && c.status === "fail"
      );
      if (flags.json) {
        console.error(
          JSON.stringify(
            {
              ok: false,
              code: "PREFLIGHT_FAILED",
              exitCode: preflight.exitCode,
              preflight
            },
            null,
            2
          )
        );
      } else {
        console.error("[PREFLIGHT_FAILED] Runner preflight check failed:");
        console.error(
          formatDoctorHuman({ ...preflight, checks: failedChecks })
        );
      }
      process.exit(preflight.exitCode);
    }
    const storageWarnings = preflight?.checks.filter(
      (check2) => check2.status === "warn" && check2.id.startsWith("paths.")
    ) ?? [];
    if (!flags.json) {
      for (const warning of storageWarnings)
        console.warn(`[${warning.code}] ${warning.detail}`);
    }
    const ledgerDir = requireLedger(storage);
    assertLedgerInitialized(ledgerDir);
    const assertWaitModel = (state) => {
      if (state.waitModel !== 2) {
        throw Object.assign(
          new Error(
            "This ledger uses legacy waits. Stop writers and run migrate-dependencies --dry-run first."
          ),
          { code: "WAIT_MIGRATION_REQUIRED" }
        );
      }
    };
    assertWaitModel(loadLedgerState(ledgerDir));
    const adapterInfo = resolveAdapter(adapterId, {
      skillRoot,
      userConfig: storage.config
    });
    const planOptions = {
      ledgerDir,
      storage,
      adapter: adapterInfo.id,
      adapterInfo,
      skillRoot,
      maxRejections
    };
    if (dryRun) {
      const state = loadLedgerState(ledgerDir);
      const next = await computeNextAction(state, planOptions);
      printOutput(flags, {
        ok: true,
        dryRun: true,
        sessionPolicy,
        adapter: {
          id: adapterInfo.id,
          source: adapterInfo.source,
          executable: adapterInfo.executable,
          args: adapterInfo.args
        },
        nextAction: next
      });
      return;
    }
    const runnerLockPath = join3(ledgerDir, RUNNER_LOCK_FILENAME);
    const { check } = guardProjectAccess(ledgerDir);
    const observe = () => {
      check();
      const runner = inspectRunner(
        ledgerDir,
        loadLedgerState(ledgerDir).runner
      );
      check();
      return runner;
    };
    let target;
    let seenSettingSeq;
    const summary = await withExclusiveLock(
      runnerLockPath,
      async ({ ownerToken, publishRunnerMetrics, publishExecutions }) => {
        if (lstatSync3(join3(ledgerDir, OBJECT_VIEW_JOURNAL), {
          throwIfNoEntry: false
        }))
          await repairObjectViews(ledgerDir);
        const sessions = openRunnerSessions({
          ledgerDir,
          storage,
          state: loadLedgerState(ledgerDir),
          policy: sessionPolicy
        });
        const profile = adapterInfo.source === "builtin" && adapterInfo.id === "copilot" ? copilotSessionProfile() : adapterInfo.sessionProtocol === 1 ? [
          1,
          adapterInfo.id,
          adapterInfo.executable,
          adapterInfo.args,
          adapterInfo.configPath
        ] : null;
        const telemetry = startRunnerUsage(
          ledgerDir,
          adapterInfo.id,
          process.env.IPAB_EVAL_RUN_ID
        );
        const dispatches = [];
        const reportedNeedUserKeys = /* @__PURE__ */ new Set();
        let needUserItems;
        const failures = /* @__PURE__ */ new Map();
        const launchedIds = /* @__PURE__ */ new Set();
        const inFlight = /* @__PURE__ */ new Map();
        const executions = /* @__PURE__ */ new Map();
        const endExecution = (dispatchId) => {
          if (executions.delete(dispatchId))
            publishExecutions([...executions.values()]);
        };
        const completed = [];
        const failureKey = (pkt) => `${pkt.taskId}:${pkt.stageId}:${pkt.action}:${pkt.role}:${pkt.dispatchEpoch}`;
        const publish = () => publishRunnerMetrics({
          concurrency: target,
          activeWorkers: inFlight.size
        });
        let wake;
        const enqueue = (dispatchId, result) => {
          completed.push({ dispatchId, ...result });
          wake?.();
        };
        const launch = (flight, session) => {
          const { pkt, preconditions, launchReceipt, startedAt } = flight;
          startDispatch(
            adapterInfo,
            session ? { ...pkt, session } : pkt,
            storage,
            preconditions,
            {
              launchReceipt,
              startedAt,
              onStarted() {
                const { dispatchId, taskId, stageId, role, action } = pkt;
                executions.set(dispatchId, {
                  taskId: String(taskId),
                  stageId,
                  role,
                  action
                });
                publishExecutions([...executions.values()]);
              },
              onEnded: () => endExecution(pkt.dispatchId)
            }
          ).then(
            (runRes) => enqueue(pkt.dispatchId, { runRes }),
            (error) => enqueue(pkt.dispatchId, { error })
          );
        };
        const wait = async (seq) => {
          if (completed.length) return;
          if (seq === void 0) {
            await new Promise((resolve5) => {
              wake = resolve5;
            });
            wake = void 0;
            return;
          }
          const controller = new AbortController();
          wake = () => controller.abort();
          try {
            await waitForLedgerEvent(ledgerDir, seq, {
              signal: controller.signal
            });
          } finally {
            wake = void 0;
          }
        };
        let fatalError;
        let consumedSeq;
        let steps = 0;
        let workerAttempts = 0;
        let stopReason;
        let drainingForPause = false;
        while (true) {
          for (const { dispatchId, runRes, error } of completed.splice(0)) {
            const flight = inFlight.get(dispatchId);
            const { pkt, preconditions, ordinal, claim, attempts } = flight;
            let retrying = false;
            try {
              if (error?.code === "CHECK_THREAD_RECOVERY") {
                console.error(
                  "[CHECK_THREAD_RECOVERY] Check thread exit unconfirmed. Dispatch suspended; stop this Runner before retrying."
                );
                await error.whenThreadExits;
              }
              if (isInternalAction(pkt.action)) {
                if (pkt.action === "check" && pkt.workspace.mode === "git-worktree")
                  clearWorktreeInUse(ledgerDir, pkt);
                if (error) throw error;
                dispatches[ordinal] = {
                  taskId: pkt.taskId,
                  stageId: pkt.stageId,
                  dispatchId,
                  action: pkt.action,
                  outcome: runRes.decision
                };
                continue;
              }
              if (error) throw error;
              const { diagnostic, modelUsageReported, ...usage2 } = collectUsage(
                adapterInfo.id,
                runRes.stdout,
                runRes.stderr,
                dispatchId,
                runRes.signal !== null || runRes.status !== 0 || runRes.error !== null,
                adapterInfo.source === "builtin"
              );
              const control = runRes.control ?? {};
              const resumeAttempted = Boolean(claim.sessionId);
              const resumed = resumeAttempted && attempts.length === 0 && Boolean(control.sessionId);
              const normalExit = runRes.status === 0 && !runRes.signal && !runRes.error;
              const noModelCall = control.beforeWork && !normalExit && runRes.exited && !runRes.signal && !runRes.error && !modelUsageReported;
              if (control.beforeWork && modelUsageReported)
                console.warn(
                  "[SILVERMOON_RUNNER_SESSION:control] Usage contradicts the adapter's pre-work error."
                );
              const nativeSession = adapterInfo.source === "builtin" && adapterInfo.id === "copilot" && profile;
              const currentFailure = control.failure || (resumeAttempted && attempts.length === 0 && !resumed ? "resume-failed" : null);
              const part = noModelCall ? normalizeUsage(
                {
                  input_tokens: 0,
                  output_tokens: 0,
                  cache_read_tokens: 0,
                  billing_units: 0
                },
                {
                  source: "no-model-call",
                  billingUnit: nativeSession ? premiumRequests : usage2.billingUnit
                }
              ) : nativeSession ? resumeAttempted && attempts.length === 0 ? differenceUsage(claim.priorUsage, control.copilotUsage) : normalizeUsage(control.copilotUsage?.usage, {
                source: "copilot.current-turn",
                billingUnit: premiumRequests
              }) : usage2;
              attempts.push({
                index: attempts.length,
                outcome: currentFailure ? "session-error" : normalExit ? "exited" : "failed",
                reason: currentFailure,
                sessionReused: resumed,
                firstOutputMs: control.firstOutputMs ?? null,
                ...part
              });
              if (control.invalid)
                console.warn(
                  "[SILVERMOON_RUNNER_SESSION:control] Invalid adapter session control."
                );
              if (!fatalError && !drainingForPause && resumeAttempted && attempts.length === 1 && noModelCall && control.failure && !diagnostic.stale && !diagnostic.blocked) {
                const ledgerLock = getLedgerLockPath(ledgerDir);
                let retryRelease;
                const gatedRetry = pkt.checkFinishedSeq !== void 0;
                const verifyRetry = async (prepareOnly = false) => {
                  const state = loadLedgerState(ledgerDir);
                  if (!canRetryWorkerDispatch(ledgerDir, state, preconditions) || flight.retryIdentity === null || flight.retryIdentity !== dispatchRetryIdentity(pkt) || pkt.objectPathsExpireAt && Date.parse(pkt.objectPathsExpireAt) <= Date.now())
                    return false;
                  const workspace = await resolveWorkspaceRuntime(
                    ledgerDir,
                    state.tasks.get(pkt.taskId),
                    {
                      storage,
                      projectSlug: state.project.slug
                    }
                  );
                  if (workspace.cwd !== pkt.workspace.cwd || workspace.resourceLockKey !== pkt.workspace.resourceLockKey)
                    return false;
                  if (prepareOnly) return true;
                  if (gatedRetry && (!retryRelease || retryRelease.deadline <= performance.now()))
                    return false;
                  launch(flight, { v: 1, mode: "new" });
                  return true;
                };
                try {
                  if (!gatedRetry || await withExclusiveLock(
                    ledgerLock,
                    () => verifyRetry(true)
                  )) {
                    if (gatedRetry)
                      retryRelease = await authorizeCheckRelease(ledgerDir, {
                        ...pkt,
                        dispatchPreconditions: preconditions
                      });
                    retrying = await withExclusiveLock(
                      ledgerLock,
                      () => verifyRetry()
                    );
                  }
                } catch {
                  console.warn(
                    "[SILVERMOON_RUNNER_SESSION:retry] Cannot verify a safe retry."
                  );
                }
                if (retrying) continue;
              }
              let classification = { outcome: null, matchedEvent: null };
              let record;
              const resetReason = attempts[0].reason ?? claim.reason;
              const combined = attemptUsage(
                attempts.map(({ usage: usage3, state, source, billingUnit }) => ({
                  usage: usage3,
                  state,
                  source,
                  billingUnit
                }))
              );
              try {
                classification = await settleWorkerDispatch({
                  ledgerDir,
                  preconditions,
                  ownerToken,
                  diagnostic,
                  exitCode: runRes.status,
                  signal: runRes.signal,
                  onExit: () => {
                    if (pkt.workspace.mode === "git-worktree" && runRes.exited)
                      clearWorktreeInUse(ledgerDir, pkt);
                  }
                });
              } finally {
                record = telemetry.record(flight.attemptIndex, {
                  dispatchId,
                  taskId: pkt.taskId,
                  stageId: pkt.stageId,
                  action: pkt.action,
                  role: pkt.role,
                  outcome: classification.outcome,
                  exitCode: runRes.status,
                  signal: runRes.signal,
                  ...combined,
                  sessionReused: resumed,
                  sessionResetReason: resumed ? null : resetReason,
                  resumeAttempted,
                  attempts,
                  firstOutputMs: attempts.find((attempt) => attempt.firstOutputMs !== null)?.firstOutputMs ?? null,
                  dispatchStartSeq: preconditions.dispatchStartSeq,
                  launchConfirmed: flight.launchReceipt.recorded,
                  contextTelemetry: control.contextTelemetry ?? null,
                  comparable: comparableTokens(
                    combined,
                    nativeSession ? true : void 0
                  )
                });
              }
              claim.finish?.({
                sessionId: classification.outcome === "completed" && normalExit && !currentFailure ? control.sessionId : null,
                contextTelemetry: control.contextTelemetry,
                matchedEvent: classification.matchedEvent,
                failure: currentFailure === "overflow" ? "overflow" : control.contextTelemetry?.compactedByHarness ? "compacted" : currentFailure,
                reused: resumed,
                copilotUsage: control.copilotUsage
              });
              dispatches[ordinal] = {
                ...record,
                model: pkt.model,
                matchedEvent: classification.matchedEvent,
                error: runRes.error ? runRes.error.message : null
              };
              if (classification.outcome === "failed" || classification.outcome === "blocked") {
                failures.set(failureKey(pkt), getLatestSeq(ledgerDir));
              }
            } catch (error2) {
              fatalError ??= error2;
            } finally {
              if (!retrying) {
                endExecution(dispatchId);
                inFlight.delete(dispatchId);
                publish();
              }
            }
          }
          if (fatalError) {
            if (!inFlight.size) {
              telemetry.close();
              throw fatalError;
            }
            await wait();
            continue;
          }
          if (completed.length) continue;
          try {
            const state = loadLedgerState(ledgerDir);
            sessions.prune(
              state,
              new Set([...inFlight.values()].map(({ pkt }) => pkt.taskId))
            );
            const setting = state.runner.concurrencySetting;
            if (setting && setting.seq > seenSettingSeq) {
              target = setting.value;
              seenSettingSeq = setting.seq;
              publish();
            }
            if (failures.size && consumedSeq !== void 0 && state.latestSeq > consumedSeq) {
              const externalChange = readEventsAfter(
                ledgerDir,
                consumedSeq
              ).findLast(
                (event) => event.seq <= state.latestSeq && event.type !== "runner.concurrency.set" && !launchedIds.has(event.payload?.dispatchId)
              );
              if (externalChange) {
                for (const [key, seq] of failures) {
                  if (externalChange.seq > seq) failures.delete(key);
                }
              }
            }
            consumedSeq = state.latestSeq;
            if (state.runner.paused && !watchMode) drainingForPause = true;
            const free = Math.min(target - inFlight.size, maxSteps - steps);
            if (inFlight.size && (drainingForPause || state.runner.paused || free <= 0)) {
              await wait(state.latestSeq);
              continue;
            }
            const next = await computeNextAction(state, planOptions);
            needUserItems = next.needUserItems;
            for (const item of needUserItems) {
              if (!reportedNeedUserKeys.has(item.dedupKey)) {
                reportedNeedUserKeys.add(item.dedupKey);
                if (!flags.json) {
                  console.log(
                    `[need-user:${item.reason}] ${item.reason === "andon" ? "Stage stopped; inspect local task status for evidence." : item.message}`
                  );
                }
              }
            }
            if (drainingForPause) {
              stopReason = "paused";
              break;
            }
            const batch = [];
            const occupied = [...inFlight.values()].map(({ pkt }) => pkt);
            let checkJobs = occupied.filter(
              ({ action }) => action === "check"
            ).length;
            let gatedReview = false;
            const usedTasks = new Set(occupied.map((pkt) => pkt.taskId));
            const usedResourceKeys = new Set(
              occupied.map((pkt) => pkt.workspace?.resourceLockKey).filter(Boolean)
            );
            for (const pkt of next.parallelizable || []) {
              if (batch.length >= free) break;
              if (pkt.action === "check" && checkJobs >= 2) continue;
              if (pkt.checkFinishedSeq !== void 0 && gatedReview) continue;
              if (inFlight.size && failures.has(failureKey(pkt))) continue;
              if (usedTasks.has(pkt.taskId)) continue;
              const resKey = pkt.workspace?.resourceLockKey || null;
              if (resKey && usedResourceKeys.has(resKey)) continue;
              usedTasks.add(pkt.taskId);
              if (resKey) usedResourceKeys.add(resKey);
              if (pkt.action === "check") checkJobs++;
              if (pkt.checkFinishedSeq !== void 0) gatedReview = true;
              batch.push(pkt);
            }
            if (!batch.length) {
              if (!inFlight.size) {
                if (next.kind === "done" || steps >= maxSteps) {
                  stopReason = next.kind === "done" ? "done" : "max-steps";
                  break;
                }
                stopReason = next.kind === "paused" ? "paused" : next.reason || "need-user";
                if (!watchMode) break;
              }
              await wait(next.latestSeq);
              continue;
            }
            await executeComparisons(
              ledgerDir,
              batch.filter(({ action }) => !isInternalAction(action))
            );
            if (onBeforeBatchLock)
              await onBeforeBatchLock(next.latestSeq, batch);
            if (getLatestSeq(ledgerDir) !== next.latestSeq) continue;
            const ledgerLock = getLedgerLockPath(ledgerDir);
            const batchIsCurrent = () => getLatestSeq(ledgerDir) === next.latestSeq && !completed.length;
            const prepareBatch = async () => {
              if (!batchIsCurrent()) return false;
              const latest = loadLedgerState(ledgerDir);
              for (const pkt of batch) {
                const task = latest.tasks.get(pkt.taskId);
                if (!task || task.status !== "active" || task.dispatchEpoch !== pkt.dispatchEpoch || task.workspaceRevision !== pkt.workspaceRevision || objectPathsExpired(pkt))
                  return false;
                const workspace = await prepareWorkspace(ledgerDir, task, {
                  ensure: true,
                  storage,
                  projectSlug: latest.project.slug
                });
                if (workspace.cwd !== pkt.workspace.cwd || workspace.resourceLockKey !== pkt.workspace.resourceLockKey) {
                  throw new Error(
                    `Planned workspace changed for task ${pkt.taskId}.`
                  );
                }
                pkt.workspace = workspace;
              }
              return !completed.length;
            };
            const objectPathsExpired = (pkt) => pkt.objectPathsExpireAt && Date.parse(pkt.objectPathsExpireAt) <= Date.now();
            const gated = batch.find(
              (pkt) => pkt.checkFinishedSeq !== void 0
            );
            let release;
            if (gated) {
              if (!await withExclusiveLock(ledgerLock, prepareBatch))
                continue;
              try {
                release = await authorizeCheckRelease(ledgerDir, gated);
              } catch (error) {
                if (!["CHECK_AUTHORIZATION_LOST", "CHECK_EVENT_FENCE"].includes(
                  error.code
                ))
                  throw error;
                continue;
              }
            }
            const releaseExpired = () => !release || release.deadline <= performance.now();
            const preconditions = batch.map(
              (pkt) => isInternalAction(pkt.action) ? null : dispatchPreconditions(pkt, next.latestSeq)
            );
            await withExclusiveLock(ledgerLock, async () => {
              if (gated) {
                if (!batchIsCurrent() || batch.some(objectPathsExpired) || releaseExpired())
                  return;
              } else if (!await prepareBatch()) return;
              const latest = loadLedgerState(ledgerDir);
              const marked = [];
              const registered = [];
              const clearReservations = (dispatchId) => {
                for (const pre of registered) {
                  if (dispatchId && dispatchId !== pre.dispatchId) continue;
                  try {
                    clearActiveDispatch(
                      ledgerDir,
                      pre.taskId,
                      pre.dispatchId,
                      ownerToken
                    );
                  } catch (cleanupError) {
                    console.error(
                      `Failed to clear active dispatch for task ${pre.taskId}: ${cleanupError.message}`
                    );
                    if (dispatchId) throw cleanupError;
                  }
                }
                for (const pkt of marked) {
                  if (dispatchId && dispatchId !== pkt.dispatchId) continue;
                  try {
                    clearWorktreeInUse(ledgerDir, pkt);
                  } catch (cleanupError) {
                    console.error(
                      `Failed to clear worktree marker for task ${pkt.taskId}: ${cleanupError.message}`
                    );
                    if (dispatchId) throw cleanupError;
                  }
                }
              };
              try {
                for (const pkt of batch) {
                  if (pkt.workspace.mode !== "git-worktree") continue;
                  if (pkt.action === "mechanical-propose") continue;
                  markWorktreeInUse(ledgerDir, pkt);
                  marked.push(pkt);
                }
                for (const pre of preconditions) {
                  if (!pre) continue;
                  registerActiveDispatch(ledgerDir, pre, ownerToken);
                  registered.push(pre);
                }
              } catch (err) {
                clearReservations();
                throw err;
              }
              for (const [index, pkt] of batch.entries()) {
                const { dispatchId } = pkt;
                if (pkt === gated && releaseExpired()) {
                  clearReservations(dispatchId);
                  continue;
                }
                if (isInternalAction(pkt.action)) {
                  inFlight.set(dispatchId, { pkt, ordinal: steps++ });
                  launchedIds.add(dispatchId);
                  setImmediate(() => {
                    const job = pkt.action === "check" ? runCheckJob(ledgerDir, pkt, ownerToken) : runMechanicalJob(ledgerDir, pkt, ownerToken, {
                      githubToken: proposerGithubToken
                    });
                    return job.then(
                      (runRes) => enqueue(dispatchId, { runRes }),
                      (error) => enqueue(dispatchId, { error })
                    );
                  });
                  continue;
                }
                const startedAt = performance.now();
                const claim = sessions.claim(
                  pkt,
                  profile,
                  latest.tasks.get(pkt.taskId)
                );
                if (pkt === gated && releaseExpired()) {
                  claim.finish?.({ failure: "invalid-state" });
                  clearReservations(dispatchId);
                  continue;
                }
                const flight = {
                  pkt,
                  preconditions: preconditions[index],
                  ordinal: steps++,
                  attemptIndex: workerAttempts++,
                  claim,
                  attempts: [],
                  launchReceipt: { recorded: false },
                  startedAt,
                  retryIdentity: claim.sessionId ? dispatchRetryIdentity(pkt) : null
                };
                inFlight.set(dispatchId, flight);
                launchedIds.add(dispatchId);
                telemetry.reserve(1);
                const instrument = profile && (sessionPolicy.mode !== "off" || adapterInfo.source === "builtin");
                launch(
                  flight,
                  claim.sessionId ? {
                    v: 1,
                    mode: "resume",
                    sessionId: claim.sessionId,
                    delta: claim.delta
                  } : instrument ? { v: 1, mode: "new" } : null
                );
              }
              publish();
            });
          } catch (error) {
            fatalError = error;
          }
        }
        return {
          ok: true,
          ...once && { outcome: "started" },
          adapter: adapterInfo.id,
          stopReason,
          stepsExecuted: steps,
          dispatches,
          needUserItems,
          ...telemetry.close(),
          ...storageWarnings.length > 0 && { storageWarnings },
          reportedNeedUserCount: reportedNeedUserKeys.size
        };
      },
      {
        timeoutMs: 2e3,
        validate: once ? () => {
          const runner = observe();
          if (runner.paused || runner.status !== "stopped") {
            throw runnerBlocked(
              runner,
              runner.status === "running" ? "owner-mutex-mismatch" : void 0
            );
          }
        } : check,
        onContention: sessionPolicy.resetKey ? () => {
          throw runnerBlocked(
            observe(),
            "session-reset-requires-new-owner"
          );
        } : once ? () => observeContendedRunner(observe) : void 0,
        renewIntervalMs: 5e3,
        runnerInfo: () => {
          const state = loadLedgerState(ledgerDir);
          assertWaitModel(state);
          const setting = state.runner.concurrencySetting;
          seenSettingSeq = setting?.seq ?? 0;
          target = explicitConcurrency ?? setting?.value ?? 3;
          return {
            adapter: adapterInfo.id,
            concurrency: target,
            activeWorkers: 0,
            maxRejections
          };
        }
      }
    );
    printOutput(flags, summary);
  } catch (err) {
    handleCliError(flags, err);
  }
}

// src/cli/serve.mjs
import { isIP } from "node:net";
import { parseArgs as parseArgs2 } from "node:util";
import {
  decodeStrictUtf8,
  digestToken,
  getDefaultProjectsDir,
  isLoopback,
  MAX_TOKEN_BYTES,
  readRegularFile,
  startStatusServer,
  validBearerToken
} from "../lib/core.mjs";
var usage = "Usage: silvermoon serve [--host <ip>] [--port <n>] [--token <file|->]";
function parse(argv) {
  const { values, tokens } = parseArgs2({
    args: argv,
    options: {
      host: { type: "string", default: "127.0.0.1" },
      port: { type: "string", default: "8787" },
      token: { type: "string" },
      help: { type: "boolean", short: "h" }
    },
    tokens: true
  });
  const names = /* @__PURE__ */ new Set();
  for (const token of tokens) {
    if (token.kind !== "option" || names.has(token.name)) {
      throw new Error("Invalid serve options.");
    }
    names.add(token.name);
  }
  const { host, port } = values;
  if (!isIP(host) || host.includes("%") || !/^[0-9]+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error("Invalid host or port.");
  }
  return { ...values, port: Number(port) };
}
async function readStdinToken() {
  const chunks = [];
  let length = 0;
  for await (const chunk of process.stdin) {
    length += chunk.length;
    if (length > MAX_TOKEN_BYTES) throw new Error("Token is too large.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, length);
}
async function readToken(source) {
  const bytes = source === "-" ? await readStdinToken() : readRegularFile(source, { limit: MAX_TOKEN_BYTES });
  if (bytes.subarray(0, 3).equals(Buffer.from([239, 187, 191]))) {
    throw new Error("Token source contains a BOM.");
  }
  const text = decodeStrictUtf8(bytes).replace(/\r?\n$/, "");
  if (!validBearerToken(text)) throw new Error("Invalid Bearer token.");
  return digestToken(text);
}
async function runServeCli(argv) {
  function fail(message) {
    console.error(`silvermoon serve: ${message}`);
    process.exitCode = 1;
  }
  let options;
  try {
    options = parse(argv);
  } catch {
    return fail(`invalid arguments. ${usage}`);
  }
  if (options.help) {
    console.log(`${usage}
  --help, -h   Show this help.`);
    return;
  }
  let tokenDigest;
  if (options.token !== void 0) {
    try {
      tokenDigest = await readToken(options.token);
    } catch {
      return fail("invalid or unreadable token source.");
    }
  }
  let projectsDir;
  try {
    projectsDir = getDefaultProjectsDir();
  } catch {
    return fail("invalid Silvermoon storage configuration.");
  }
  let service;
  function stop() {
    void service.close().finally(removeSignals);
  }
  function removeSignals() {
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }
  try {
    service = await startStatusServer({
      host: options.host,
      port: options.port,
      projectsDir,
      tokenDigest,
      onError() {
        fail("HTTP server failed.");
        stop();
      }
    });
  } catch (error) {
    const reasons = {
      EADDRINUSE: "address already in use.",
      EADDRNOTAVAIL: "address not available.",
      EACCES: "permission denied binding address."
    };
    return fail(
      Object.hasOwn(reasons, error?.code) ? reasons[error.code] : "could not bind address."
    );
  }
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  const { address, family, port } = service.address;
  const authority = family === "IPv6" ? `[${address}]:${port}` : `${address}:${port}`;
  console.log(
    `silvermoon serve listening on http://${authority} (Bearer authentication ${tokenDigest ? "enabled" : "disabled"})`
  );
  if (!tokenDigest && !isLoopback(address)) {
    console.error(
      "WARNING: anonymous non-loopback listener; restrict network access. Wildcard binds are not Tailnet-only."
    );
  }
}

// src/cli/stage-recovery.mjs
import {
  getStrictOptionalString,
  isCanonicalTaskId,
  validateStageId
} from "../lib/core.mjs";
function getStageRecoveryOptions(command, flags, args) {
  const worker = command === "andon";
  const allowed = /* @__PURE__ */ new Set([
    "ledger",
    "task",
    "stage",
    "reason",
    "json",
    ...worker ? ["as", "check"] : ["project"]
  ]);
  if (args.length || Object.keys(flags).some((key) => !allowed.has(key)) || flags.json !== void 0 && flags.json !== true) {
    throw new Error(`Invalid arguments for ${command}. See --help.`);
  }
  for (const key of ["ledger", "project", "as"])
    getStrictOptionalString(flags, key);
  const taskId = getStrictOptionalString(flags, "task");
  if (!isCanonicalTaskId(taskId))
    throw new Error(`${command} requires a positive decimal --task ID.`);
  const stageId = validateStageId(getStrictOptionalString(flags, "stage"));
  const checkKey = getStrictOptionalString(flags, "check");
  if (checkKey !== void 0 && !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,383}$/u.test(checkKey))
    throw new Error("Invalid --check key.");
  return {
    taskId,
    stageId,
    ...worker && checkKey !== void 0 && { checkKey }
  };
}
function rejectRetiredRecoverySyntax(command, flags) {
  if (command === "block-stage" || Object.hasOwn(flags, "target-stage"))
    throw new Error(
      "block-stage and --target-stage were removed. Workers report facts with andon; the Master decides which inputs to change."
    );
  if (command === "reopen-stage")
    throw new Error(
      "reopen-stage was removed. Change stage inputs or use retry-stage after resolving an external fault."
    );
}

// src/cli/status-view.mjs
import {
  getFlagString as getFlagString2,
  getMaxRejectionsFlag as getMaxRejectionsFlag2,
  resolveGateScope
} from "../lib/core.mjs";
function getProjectBlocker(next) {
  const items = next.needUserItems.filter((item) => item.taskId === null).map(
    ({ backlogIds, ...item }) => backlogIds ? { ...item, backlogCount: backlogIds.length } : item
  );
  if (next.kind !== "paused" && next.reason !== "no-tasks" && !items.length) {
    return null;
  }
  return {
    kind: next.kind,
    reason: next.reason,
    message: next.message ?? next.reason,
    items
  };
}
function statusTaskView(next, tasks, focused) {
  const taskCounts = {
    total: tasks.length,
    backlog: 0,
    active: 0,
    completed: 0,
    closed: 0
  };
  for (const task of tasks) taskCounts[task.status] += 1;
  const projectBlocker = getProjectBlocker(next);
  if (!focused) return { taskCounts, projectBlocker, nextAction: next };
  const ids = new Set(tasks.map((task) => task.id));
  const scoped = {
    latestSeq: next.latestSeq,
    parallelizable: next.parallelizable.filter((item) => ids.has(item.taskId)),
    needUserItems: next.needUserItems.filter((item) => ids.has(item.taskId)),
    dependencyBlocks: next.dependencyBlocks.filter(
      (item) => ids.has(item.taskId)
    )
  };
  let action;
  if (!tasks.length) {
    action = { kind: "empty" };
  } else if (taskCounts.completed + taskCounts.closed === tasks.length) {
    action = {
      kind: "done",
      completedCount: taskCounts.completed,
      closedCount: taskCounts.closed
    };
  } else if (projectBlocker) {
    action = {
      kind: projectBlocker.kind,
      reason: projectBlocker.reason,
      message: projectBlocker.message,
      ...next.backlogIds ? { backlogIds: next.backlogIds.filter((id) => ids.has(id)) } : {}
    };
  } else if (scoped.parallelizable.length) {
    action = { kind: "dispatch" };
  } else if (scoped.needUserItems.length) {
    const { reason, message } = scoped.needUserItems[0];
    action = { kind: "need-user", reason, message };
  } else {
    action = {
      kind: "waiting",
      reason: "waiting",
      message: "No dispatchable actions in this task view."
    };
  }
  return { taskCounts, projectBlocker, nextAction: { ...action, ...scoped } };
}
function cliGateScope(flags, runner, adapter = getFlagString2(flags, "adapter")) {
  return resolveGateScope(adapter, getMaxRejectionsFlag2(flags), runner);
}
function formatWaitTask(task) {
  const lines = [
    `#${task.id} ${task.title} (${task.status}; ${task.priority})${task.blocked ? " [blocked]" : ""}`
  ];
  if (task.tags.length) lines.push(`  Tags: ${task.tags.join(", ")}`);
  for (const gate of task.gates) {
    const target = gate.target ? ` -> #${gate.target.taskId}${gate.target.stageId ? `:${gate.target.stageId}` : ""}` : "";
    lines.push(
      `  ${gate.at ?? "whole task"}: ${gate.kind}${target} (${gate.resolution})${gate.nextStep ? ` \u2014 ${gate.nextStep}` : ""}`
    );
  }
  for (const edge of task.dependencies.filter(
    ({ scope }) => scope === "future"
  )) {
    lines.push(
      `  Future gate ${edge.at}: #${edge.taskId}${edge.stageId ? `:${edge.stageId}` : ""} (${edge.satisfied ? "satisfied" : "waiting"})`
    );
  }
  return lines.join("\n");
}

// src/cli/worker.mjs
import { resolve as resolve3 } from "node:path";
import {
  approveStage,
  assertMasterTaskPriority,
  raiseAndon,
  cleanupDraftDir,
  withProjectWriter,
  commitContextFromDraft,
  configureTower,
  createTask,
  deriveStageStatus,
  mechanicalProjection,
  getFlagBool,
  getFlagInt as getFlagInt2,
  getFlagString as getFlagString3,
  getStrictOptionalString as getStrictOptionalString2,
  handleCliError as handleCliError2,
  inspectRunner as inspectRunner2,
  loadLedgerState as loadLedgerState2,
  parseArgs as parseArgs3,
  planTextInputs,
  prepareDraftDir,
  prepareWikiDraft,
  preflightStageChecks,
  printOutput as printOutput2,
  proposeStage,
  readContextNote,
  readRepeatableOptions,
  readTextInputs,
  rejectStage,
  resolveLedgerDir,
  selectListedTasks,
  setStageApprovers,
  workerTaskWaitView,
  updateWiki,
  validateRoleId,
  effectiveChecks,
  describeCheckAdditions,
  validateWaitFlags
} from "../lib/core.mjs";
function printHelp2() {
  console.log(`Silvermoon Worker CLI (Perspective-Isolated Role Entrypoint)

Usage:
  silvermoon worker --as <role> --ledger <path> <command> [options]
  node bin/silvermoon.mjs worker --as <role> --ledger <path> <command> [options]
  (role also falls back to SILVERMOON_ROLE; ledger to SILVERMOON_LEDGER)

Commands:
  Task Creation (backlog only):
    create-task     --title <text> [--kind <k>] [--description <file|->]
                    [--depends-on <id>]... [--related <id>]... [--tags <tag>]...

  Monotonic Tower Tightening:
    enable-stage    --task <id> --stage <stage> [--stage <stage>]...
    add-approver    --task <id> --stage <stage> --approver <role> [--approver <role>]...

  Consensus Transitions:
    propose-stage   --task <id> --stage <stage> --from <dir> [--summary <text>] [--append-checks <JSON file>] [--ack-directives <seq>] [--manual]
    approve-stage   --task <id> --stage <stage> [--proposal <seq>] [--comment <file|->] [--append-checks <JSON file>] [--ack-directives <seq>] [--manual]
    reject-stage    --task <id> --stage <stage> --reason <file|-> [--proposal <seq>] [--ack-directives <seq>] [--manual]
    andon           --task <id> --stage <stage> --reason <file|-> [--check <key>] (live dispatch only)
                    Use --check <key> to challenge an effective gate.
    run-check       --task <id> --stage <stage> --from <draft deliverable> (preflight only)
    Follow both [NEW] and [ACTIVE] directives. Acknowledgment does not retire them.
    If supplied, --ack-directives must be a non-negative safe integer in decimal digits.
    Use the Runner's directive watermark. On STALE_DISPATCH, keep the draft and wait for redispatch.

  Drafts & Context Notes (CAS):
    prepare-draft   --task <id> [--stage <stage>] [--draft-dir <dir>]
                    For rework verify the prior proposalId/CID and feedback. Edit only the
                    affected parts in the isolated draft; explain any full rewrite in the summary.
    read-context    --task <id>
    commit-context  --task <id> --from <draftDir> [--expected-cid <cid>] [--cleanup]
    cleanup-draft   --from <draftDir>

  Knowledge & Queries:
    prepare-wiki-draft [--draft-dir <dir>]
                       Edit only affected pages in the isolated draft, not shared Wiki.
    update-wiki        --from <draftDir> --expected-cid <cid> [--summary <text>]
    list-tasks         [--kind <k>] [--status backlog|active|completed|closed] [--blocked] [--incomplete]
                       [--priority <level>]
                       [--workspace <path>] [--tag <tag>] [--json]
    show-task          --task <id>

Repeatable options (...): pass one value each time, never a comma-separated list.
Tags: --tags accepts plain tags and key:value with one value per key; --tag
  matches one complete tag. Each segment is 1\u201364 ASCII letters, digits, ".", "_"
  or "-", starting with a letter or digit. Tags are trimmed and lowercased.
  An empty value after ":" is not accepted.
  silvermoon worker --as dev --ledger ./ledger add-approver --task 1 --stage work --approver arch --approver qa

Text Input Convention (<file|->):
  - Options typed <file|-> read strict UTF-8 text from a file path or "-" (stdin); inline text is not accepted.
  - At most one option per command invocation may use "-" (stdin); multiple "-" inputs fail immediately.
  - On Windows PowerShell, avoid double quotes for Markdown containing backticks; use a UTF-8 file or
    set UTF-8 pipe output and pipe a multiline single-quoted here-string (closing '@ must start at column 1):

$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
@'
Preserve \`backticks\`, $var, and multiline **Markdown**.
'@ | node bin/silvermoon.mjs worker --as arch --ledger ./ledger reject-stage --task 1 --stage implementation --proposal 1 --reason -
`);
}
function resolveWorkerRole(flags) {
  const raw = getFlagString3(flags, "as") || process.env.SILVERMOON_ROLE || "";
  if (!raw.trim()) {
    throw new Error(
      "Missing worker role. Pass --as <role> or set SILVERMOON_ROLE."
    );
  }
  return validateRoleId(raw);
}
var DISPATCH_OVERRIDE_FLAGS = [
  "dispatch-id",
  "basis-cid",
  "dispatch-epoch",
  "tower-revision",
  "contract-revision",
  "approval-policy-revision",
  "workspace-revision",
  "expected-upstream-consensus",
  "expected-proposal",
  "directive-watermark",
  "role-cid"
];
function readDirectiveAck(flags) {
  const raw = flags["ack-directives"];
  if (raw === void 0) return null;
  const seq = typeof raw === "string" && /^[0-9]+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(seq)) {
    const err = new Error(
      "--ack-directives requires one non-negative safe integer in decimal digits."
    );
    err.code = "INVALID_DIRECTIVE_ACK";
    throw err;
  }
  return seq;
}
function readDispatchPreconditionsStrict(flags, { requireManual = true } = {}) {
  const inDispatchEnv = Boolean(
    process.env.SILVERMOON_DISPATCH_PRECONDITIONS !== void 0 || process.env.SILVERMOON_DISPATCH_ID !== void 0 || process.env.SILVERMOON_DISPATCH_EPOCH !== void 0 || process.env.SILVERMOON_DISPATCH !== void 0
  );
  if (inDispatchEnv) {
    const attemptedOverrides = DISPATCH_OVERRIDE_FLAGS.filter(
      (f) => flags[f] !== void 0
    );
    if (attemptedOverrides.length > 0) {
      const err = new Error(
        `Cannot override Runner-injected dispatch preconditions via CLI flags: ${attemptedOverrides.map((f) => `--${f}`).join(", ")}.`
      );
      err.code = "FORBIDDEN";
      throw err;
    }
    const rawJson = process.env.SILVERMOON_DISPATCH_PRECONDITIONS;
    if (!rawJson || !rawJson.trim()) {
      const err = new Error(
        "Missing or empty SILVERMOON_DISPATCH_PRECONDITIONS in Runner dispatch environment."
      );
      err.code = "INVALID_DISPATCH_ENV";
      throw err;
    }
    let parsed;
    try {
      parsed = JSON.parse(rawJson);
    } catch (parseErr) {
      const err = new Error(
        `Corrupted SILVERMOON_DISPATCH_PRECONDITIONS JSON: ${parseErr.message}`
      );
      err.code = "INVALID_DISPATCH_ENV";
      throw err;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      const err = new Error(
        "SILVERMOON_DISPATCH_PRECONDITIONS must be a JSON object."
      );
      err.code = "INVALID_DISPATCH_ENV";
      throw err;
    }
    return parsed;
  }
  if (requireManual && !getFlagBool(flags, "manual", false)) {
    const err = new Error(
      "Standalone worker stage submission outside Runner requires explicit --manual flag."
    );
    err.code = "MANUAL_MODE_REQUIRED";
    throw err;
  }
  return null;
}
function formatTask(task, state, gateScope) {
  return {
    id: task.id,
    title: task.title,
    kind: task.kind,
    priority: task.priority,
    tags: task.tags,
    description: task.description || "",
    ...workerTaskWaitView(state._raw, task, gateScope),
    closure: task.closure ?? null,
    blocksParent: task.blocksParent,
    relatedTo: task.relatedTo,
    workspace: task.workspace,
    ...task.params !== void 0 ? { params: task.params, paramsDigest: task.paramsDigest } : {},
    towerRevision: task.towerRevision,
    dispatchEpoch: task.dispatchEpoch,
    stages: task.tower ? task.tower.stages.map((s, idx) => ({
      stageId: s.stageId,
      label: s.label,
      deliverable: s.deliverable,
      proposer: s.proposer,
      approvers: s.approvers,
      skipped: s.skipped,
      waitForChildren: s.waitForChildren,
      status: deriveStageStatus(task, idx),
      ...mechanicalProjection(
        state._raw,
        task,
        idx,
        deriveStageStatus(task, idx)
      ),
      contractRevision: s.contractRevision,
      approvalPolicyRevision: s.approvalPolicyRevision,
      currentProposalId: s.currentProposalId,
      currentConsensusId: s.currentConsensusId,
      proposals: s.proposals,
      reviews: s.reviews,
      ...s.checks ? { checks: s.checks } : {},
      ...s.checkSlots ? { checkSlots: s.checkSlots } : {},
      ...s.checks || s.checkSlots ? {
        effectiveChecks: effectiveChecks(task, idx),
        checkAdditions: describeCheckAdditions(task, idx)
      } : {}
    })) : []
  };
}
async function runWorkerCli(argv = process.argv.slice(2)) {
  const { command, args, flags } = parseArgs3(argv);
  try {
    rejectRetiredRecoverySyntax(command, flags);
    if (!command || flags.help) {
      printHelp2();
      return;
    }
    if (Object.hasOwn(flags, "append-checks") && !["propose-stage", "approve-stage"].includes(command))
      throw new Error(
        "--append-checks is only accepted by propose-stage or approve-stage."
      );
    if (Object.hasOwn(flags, "params"))
      throw new Error("Only the Master may bind task parameters.");
    validateWaitFlags(flags);
    const lists = readRepeatableOptions("worker", command, flags, args);
    const textPlan = planTextInputs("worker", command, flags);
    const role = resolveWorkerRole(flags);
    const ledgerDir = resolveLedgerDir(flags.ledger, flags.project);
    let andonOptions;
    if (command === "andon") {
      andonOptions = getStageRecoveryOptions(command, flags, args);
      const pre = readDispatchPreconditionsStrict(flags, {
        requireManual: false
      });
      if (!pre || !process.env.SILVERMOON_LEDGER || resolve3(process.env.SILVERMOON_LEDGER) !== ledgerDir || process.env.SILVERMOON_ROLE !== role || process.env.SILVERMOON_TASK_ID !== andonOptions.taskId || process.env.SILVERMOON_STAGE_ID !== andonOptions.stageId || process.env.SILVERMOON_ACTION !== pre.action || process.env.SILVERMOON_DISPATCH_ID !== pre.dispatchId) {
        const error = new Error(
          "andon requires the Worker's own active Runner dispatch."
        );
        error.code = "FORBIDDEN";
        throw error;
      }
      andonOptions.dispatchPreconditions = pre;
    }
    const textInputs = await readTextInputs(textPlan);
    switch (command) {
      case "andon": {
        const res = await raiseAndon({
          ledgerDir,
          role,
          ...andonOptions,
          reason: textInputs.reason
        });
        printOutput2(flags, { ok: true, ...res });
        break;
      }
      case "create-task": {
        if (Object.hasOwn(flags, "priority"))
          assertMasterTaskPriority(role, true);
        const res = await createTask({
          ledgerDir,
          actor: role,
          isWorker: true,
          // forced backlog
          title: getFlagString3(flags, "title"),
          kind: getFlagString3(flags, "kind", "bug"),
          tags: lists.tags,
          description: textInputs.description ?? "",
          dependsOn: lists["depends-on"],
          relatedTo: lists.related,
          activate: false,
          dispatchPreconditions: readDispatchPreconditionsStrict(flags, {
            requireManual: false
          })
        });
        printOutput2(flags, { ok: true, ...res });
        break;
      }
      case "enable-stage": {
        if (!lists.stage.length) {
          throw new Error("enable-stage requires --stage <stage>.");
        }
        const res = await configureTower({
          ledgerDir,
          actor: role,
          taskId: getFlagString3(flags, "task"),
          skip: [],
          enable: lists.stage,
          reopen: false,
          monotonicOnly: true,
          dispatchPreconditions: readDispatchPreconditionsStrict(flags, {
            requireManual: false
          })
        });
        printOutput2(flags, { ok: true, ...res });
        break;
      }
      case "add-approver": {
        if (!lists.approver.length) {
          throw new Error("add-approver requires --approver <role>.");
        }
        const res = await setStageApprovers({
          ledgerDir,
          actor: role,
          taskId: getFlagString3(flags, "task"),
          stageId: getStrictOptionalString2(flags, "stage"),
          approvers: lists.approver,
          addOnly: true,
          reopen: false,
          dispatchPreconditions: readDispatchPreconditionsStrict(flags, {
            requireManual: false
          })
        });
        printOutput2(flags, { ok: true, ...res });
        break;
      }
      case "propose-stage": {
        const fromDir = getFlagString3(flags, "from");
        if (!fromDir) throw new Error("propose-stage requires --from <dir>.");
        const res = await proposeStage({
          ledgerDir,
          role,
          taskId: getFlagString3(flags, "task"),
          stageId: getFlagString3(flags, "stage"),
          fromDir,
          summary: getFlagString3(flags, "summary"),
          dispatchPreconditions: readDispatchPreconditionsStrict(flags),
          ackDirectiveSeq: readDirectiveAck(flags),
          appendChecksFile: getStrictOptionalString2(flags, "append-checks")
        });
        printOutput2(flags, { ok: true, ...res });
        break;
      }
      case "approve-stage": {
        const res = await approveStage({
          ledgerDir,
          actor: role,
          approver: role,
          taskId: getFlagString3(flags, "task"),
          stageId: getFlagString3(flags, "stage"),
          proposalId: getFlagInt2(flags, "proposal", null),
          comment: textInputs.comment ?? null,
          dispatchPreconditions: readDispatchPreconditionsStrict(flags),
          ackDirectiveSeq: readDirectiveAck(flags),
          appendChecksFile: getStrictOptionalString2(flags, "append-checks")
        });
        printOutput2(flags, { ok: true, ...res });
        break;
      }
      case "run-check": {
        const fromDir = getStrictOptionalString2(flags, "from");
        if (!fromDir)
          throw new Error("run-check requires --from <draft deliverable>.");
        const result = await preflightStageChecks({
          ledgerDir,
          role,
          taskId: getFlagString3(flags, "task"),
          stageId: getFlagString3(flags, "stage"),
          fromDir,
          dispatchPreconditions: readDispatchPreconditionsStrict(flags, {
            requireManual: false
          })
        });
        printOutput2(flags, result);
        break;
      }
      case "reject-stage": {
        const res = await rejectStage({
          ledgerDir,
          actor: role,
          approver: role,
          taskId: getFlagString3(flags, "task"),
          stageId: getFlagString3(flags, "stage"),
          proposalId: getFlagInt2(flags, "proposal", null),
          reason: textInputs.reason,
          dispatchPreconditions: readDispatchPreconditionsStrict(flags),
          ackDirectiveSeq: readDirectiveAck(flags)
        });
        printOutput2(flags, { ok: true, ...res });
        break;
      }
      case "prepare-draft": {
        const taskId = getFlagString3(flags, "task");
        if (!taskId) throw new Error("prepare-draft requires --task <id>.");
        const state = loadLedgerState2(ledgerDir);
        const task = state.tasks.get(String(taskId));
        if (!task) throw new Error(`Unknown task "${taskId}".`);
        const res = await prepareDraftDir({
          ledgerDir,
          task,
          role,
          stageId: getFlagString3(flags, "stage"),
          draftDir: getFlagString3(flags, "draft-dir")
        });
        printOutput2(flags, { ok: true, ...res });
        break;
      }
      case "read-context": {
        const taskId = getFlagString3(flags, "task");
        if (!taskId) throw new Error("read-context requires --task <id>.");
        const res = await readContextNote({ ledgerDir, taskId, role });
        printOutput2(flags, { ok: true, ...res });
        break;
      }
      case "commit-context": {
        const taskId = getFlagString3(flags, "task");
        const fromDir = getFlagString3(flags, "from");
        if (!taskId || !fromDir) {
          throw new Error(
            "commit-context requires --task <id> and --from <draftDir>."
          );
        }
        const expectedCid = flags["expected-cid"] !== void 0 ? getFlagString3(flags, "expected-cid") : void 0;
        const res = await commitContextFromDraft({
          ledgerDir,
          taskId,
          role,
          draftDir: fromDir,
          expectedCid,
          cleanup: Boolean(flags.cleanup),
          dispatchPreconditions: readDispatchPreconditionsStrict(flags, {
            requireManual: false
          })
        });
        printOutput2(flags, { ok: true, ...res });
        break;
      }
      case "cleanup-draft": {
        const fromDir = getFlagString3(flags, "from");
        if (!fromDir)
          throw new Error("cleanup-draft requires --from <draftDir>.");
        const res = await withProjectWriter(
          ledgerDir,
          () => cleanupDraftDir(fromDir)
        );
        printOutput2(flags, { ok: true, ...res });
        break;
      }
      case "prepare-wiki-draft": {
        const res = await prepareWikiDraft({
          ledgerDir,
          draftDir: getFlagString3(flags, "draft-dir")
        });
        printOutput2(flags, { ok: true, ...res });
        break;
      }
      case "update-wiki": {
        const res = await updateWiki({
          ledgerDir,
          actor: role,
          fromDir: getFlagString3(flags, "from"),
          expectedCid: getFlagString3(flags, "expected-cid"),
          summary: getFlagString3(flags, "summary")
        });
        printOutput2(flags, { ok: true, ...res });
        break;
      }
      case "list-tasks": {
        const state = loadLedgerState2(ledgerDir);
        const gateScope = cliGateScope(
          flags,
          inspectRunner2(ledgerDir, state.runner)
        );
        const tasks = selectListedTasks(state.tasks.values(), flags).map((task) => formatTask(task, state, gateScope)).filter((task) => !flags.blocked || task.blocked);
        printOutput2(
          flags,
          { ok: true, tasks },
          ({ tasks: tasks2 }) => tasks2.map(formatWaitTask).join("\n") || "No matching tasks."
        );
        break;
      }
      case "show-task": {
        const taskId = getFlagString3(flags, "task");
        if (!taskId) throw new Error("show-task requires --task <id>.");
        const state = loadLedgerState2(ledgerDir);
        const task = state.tasks.get(String(taskId));
        if (!task) throw new Error(`Unknown task "${taskId}".`);
        const gateScope = cliGateScope(
          flags,
          inspectRunner2(ledgerDir, state.runner)
        );
        printOutput2(flags, {
          ok: true,
          task: formatTask(task, state, gateScope)
        });
        break;
      }
      default:
        throw new Error(
          `Unknown worker command: "${command}". Run with --help.`
        );
    }
  } catch (err) {
    handleCliError2(flags, err);
  }
}

// src/errors.mjs
function makeError(code, message, details = null) {
  const err = new Error(message);
  err.code = code;
  if (details) err.details = details;
  return err;
}

// src/check-json.mjs
var checkError = (code) => makeError(code, code);
var safeKey = (key) => !["__proto__", "constructor", "prototype"].includes(key);
function parseCheckJson(bytes, limit2, depthLimit = 16) {
  if (Buffer.byteLength(bytes) > limit2) throw checkError("CHECK_JSON_LIMIT");
  let text;
  let value;
  try {
    text = typeof bytes === "string" ? bytes : new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      bytes
    );
    value = JSON.parse(text);
  } catch (error) {
    if (!(error instanceof SyntaxError || error instanceof TypeError))
      throw error;
    throw checkError("CHECK_JSON_INVALID");
  }
  const token = /"(?:[^"\\]|\\.)*"|[{}[\]:,]|[^\s{}[\]:,"]+/gu;
  const stack = [];
  for (const match of text.matchAll(token)) {
    const part = match[0];
    const frame = stack.at(-1);
    if (part === "{") stack.push({ keys: /* @__PURE__ */ new Set(), expectingKey: true });
    else if (part === "[") stack.push(null);
    else if (part === "}" || part === "]") stack.pop();
    else if (frame && part === ",") frame.expectingKey = true;
    else if (frame?.expectingKey) {
      const key = JSON.parse(part);
      if (!safeKey(key) || !key.isWellFormed() || frame.keys.has(key))
        throw checkError("CHECK_JSON_KEY");
      frame.keys.add(key);
      frame.expectingKey = false;
    } else if (part.startsWith('"')) {
      if (!JSON.parse(part).isWellFormed())
        throw checkError("CHECK_JSON_INVALID");
    } else if (/^-?\d/u.test(part)) {
      const number = Number(part);
      if (!Number.isFinite(number) || Number.isInteger(number) && !Number.isSafeInteger(number))
        throw checkError("CHECK_JSON_NUMBER");
    }
    if (stack.length > depthLimit) throw checkError("CHECK_JSON_DEPTH");
  }
  return value;
}
var bounds = {
  string: ["minLength", "maxLength"],
  integer: ["minimum", "maximum"],
  number: ["minimum", "maximum"],
  array: ["minItems", "maxItems"]
};
var types = [...Object.keys(bounds), "object", "boolean", "null"];

// src/read-regular-file.mjs
import {
  closeSync as closeSync3,
  constants,
  fstatSync as fstatSync2,
  lstatSync as lstatSync4,
  openSync as openSync3,
  readFileSync as readFileSync2,
  readSync as readSync2
} from "node:fs";
function readRegularFile2(path, { optional = false, limit: limit2 } = {}) {
  const entry = lstatSync4(path, { bigint: true, throwIfNoEntry: !optional });
  if (!entry) return null;
  if (!entry.isFile()) throw new Error("Expected a regular file.");
  const fd = openSync3(
    path,
    constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0)
  );
  try {
    const opened = fstatSync2(fd, { bigint: true });
    const current = lstatSync4(path, { bigint: true });
    if (!opened.isFile() || !current.isFile() || opened.dev !== entry.dev || opened.ino !== entry.ino || opened.dev !== current.dev || opened.ino !== current.ino) {
      throw new Error("File changed during open.");
    }
    if (limit2 === void 0) return readFileSync2(fd);
    if (opened.size > limit2) throw new Error("File is too large.");
    const bytes = Buffer.alloc(limit2 + 1);
    let length = 0;
    while (length < bytes.length) {
      const count = readSync2(fd, bytes, length, bytes.length - length, null);
      if (!count) return bytes.subarray(0, length);
      length += count;
    }
    throw new Error("File is too large.");
  } finally {
    closeSync3(fd);
  }
}

// src/cli/silvermoon.mjs
var __dirname2 = dirname2(fileURLToPath2(import.meta.url));
var skillRoot2 = resolve4(__dirname2, "..");
function getPackageVersion() {
  const pkg = JSON.parse(readFileSync3(join4(skillRoot2, "package.json"), "utf8"));
  return pkg.version || "0.0.0";
}
function printHelp3() {
  console.log(`Silvermoon Master CLI (Project Spirit)

Usage:
  silvermoon <command> [--ledger <path> | --project <slug>] [options]
  silvermoon run --ledger <path> --adapter <id> [options]
  silvermoon serve [--host <ip>] [--port <n>] [--token <file|->]
  silvermoon worker --as <role> --ledger <path> <worker-command> [options]
  silvermoon --version | -V
  (or via: node bin/silvermoon.mjs ...)

Top-Level Namespaces:
  run                 Deterministic dual-loop Runner scheduler (run \`silvermoon run --help\`)
  serve               Read-only HTTP and SSE status server (run \`silvermoon serve --help\`)
  worker              Perspective-isolated Worker CLI (run \`silvermoon worker --help\`)

Master Commands:
  Project & Preset:
    init-project        --slug <slug> [--goal <file|->] [--ledger <path>]
    archive-project     --project <slug> [--out <path>] [--keep-source] [--json]
    restore-project     --from <archive-path> [--slug <new-slug>] [--json]
    migrate-objects     --project <slug> [--dry-run] [--json]
    repair-object-views --project <slug> [--json]
    import-preset       --preset <id-or-path> [--on-conflict fail|reuse|overwrite] [--rename <old=new>]...
    list-presets
    export-preset       --out <dir> [--id <id>] [--title <text>] [--description <file|->]

  Roles & Models:
    define-role         --from <dir> [--id <id>] [--title <text>] [--summary <text>] [--model-profile <p>]
    retire-role         --id <role>
    list-roles
    show-role           --id <role>
    set-role-model      --harness <id> --role <role> --model <model> [--reason <file|->]
    sync-role-models    --harness <id>
    list-role-models    [--harness <id>]

  Soul (Spirit Persona \u2014 interaction-only, zero ledger events, never injected into Worker prompts):
    show-soul           [--json]
    set-soul            (--from <file|-> | --patch <file|-> | --clear) [--expected-cid <cid|none>] [--json]
      Path:      $SILVERMOON_HOME/soul.md (default ~/.silvermoon/soul.md)
      Whitespace-only --from clears Soul and is also subject to --expected-cid.

  Templates:
    define-template     --from <dir> [--id <id>]
    list-templates
    show-template       --id <template>

  Preferences (Spirit collaboration only \u2014 not tone, Wiki, or workflow configuration):
    show-preferences    [--json]
    set-preferences     (--from <file|-> | --patch <file|-> | --clear) [--expected-cid <cid|none>] [--json]
      $SILVERMOON_HOME/preferences.md (default ~/.silvermoon/preferences.md).
      Use templates for formal workflow rules. Workers cannot use these commands.

    For both documents: show-soul --json and show-preferences --json return the
      raw file's cid (null only if missing; an empty file still has a CID).
      Pass that CID to --expected-cid for conditional --from, --patch, or --clear.
      Lowercase none requires a missing file, not an empty file or a skipped check.
      On INTERACTION_CAS_CONFLICT, re-read with the matching show command and --json,
      reconcile the edit, and retry with the new CID (none if missing), not unconditionally.
      --patch takes one JSON operation: append (text), replace (match, text), or
      delete (match). Match must occur exactly once; append does not create a file.

  Tasks & Workspace:
    create-task         --title <text> [--kind <k>] [--description <file|->]
                        [--priority <level>]
                        [--depends-on <id>]... [--related <id>]... [--template <id> | --tower <file-or-json>]
                        [--params <file>]
                        [--workspace-mode none|dir|git-worktree] [--workspace-path <path>] [--base-ref <ref>]
                        [--activate] [--tags <tag>]...
    tag-task            --task <id> [--add <tag|key:>]... [--remove <tag|key:>]... [--json]
                        Master only; any task status, including completed and closed.
                        --add key:value replaces the current value for key.
                        --remove key:value removes only an exact match; either option with key: clears key.
                        Do not combine --add and --remove for the same key.
    set-task-deps       --task <id> [--at <stage>] [--add <task[:stage]>]... [--remove <task[:stage]>]... [--clear] [--json]
                        Master only; repeat --add or --remove for each ID (no comma lists).
    migrate-dependencies (--dry-run | --expected-seq <seq>) [--json]
    set-task-priority   --task <id> --priority <level> [--json]  (Master only; backlog or active)
    set-tower           --task <id> (--template <id> | --tower <file-or-json>)
    set-workspace       --task <id> --mode none|dir|git-worktree [--path <path>] [--base-ref <ref>]
    activate-task       --task <id> [--template <id> | --tower <file-or-json>]
                        [--params <file>]
                        [--workspace-mode ...] [--workspace-path ...] [--base-ref ...]
    deactivate-task     --task <id> [--reason <file|->]
    close-task          --task <id> --resolution <spec> --reason <file|->
    retry-stage         --task <id> --stage <stage> --reason <file|->
      Retrying a stage invalidates it and downstream work, requiring fresh proposals and approvals. This can reactivate a completed task.
      Mechanical proposers attempt once per basis. Retry creates a new basis; it does not reset external state.
    prune-worktrees     --task <id> [--dry-run] (stop the Runner first)
                        spec: resolved-in:<taskId> | duplicate-to:<taskId> | wont-fix | obsolete

  Tower Adjustments:
    configure-tower     --task <id> [--skip <stage>]... [--enable <stage>]... [--reopen]
    set-stage-approvers --task <id> --stage <stage> (--approvers <role> [--approvers <role>]... | --clear) [--reopen]
    insert-stage        --task <id> --stage-spec <file-or-json> [--before <stage> | --after <stage> | --index <n>] [--reopen]
                        Stage specs may opt into a CID-pinned mechanicalProposer; proposer remains the fallback role. [--reopen]
                        Runs once per basis; recover read-only after writer exit. For handoff,
                        idempotency, authorization and upgrades: https://github.com/silvermoon-work/silvermoon/blob/main/docs/mechanical-proposer.zh-CN.md
    update-stage        --task <id> --stage <stage> --patch <file-or-json> [--reopen]

  User Gate Consensus:
    approve-stage       --task <id> --stage <stage> --proposal <seq> --confirmation <file|-> [--comment <file|->]
    reject-stage        --task <id> --stage <stage> --proposal <seq> --reason <file|-> [--confirmation <file|->]

  Knowledge & Queries:
    prepare-wiki-draft  [--draft-dir <dir>]
                        Edit only affected pages in the isolated draft, not shared Wiki.
    update-wiki         --from <draftDir> --expected-cid <cid> [--summary <text>]
    For stage rework, use worker prepare-draft; verify the prior proposalId/CID and
    feedback, and make local edits only. Explain any full rewrite in the summary.
    list-tasks          [--kind <k>] [--status backlog|active|completed|closed] [--blocked] [--incomplete]
                        [--priority <level>]
                        [--workspace <path>] [--tag <tag>] [--json]
    list-tags           [--json]
    show-task           --task <id>
    show-status         [--adapter <harness>] [--workspace <path>] [--tag <tag>] [--priority <level>] [--blocked] [--json]
    runner-status       [--json]

  \u4EFB\u52A1\u4F18\u5148\u7EA7\uFF1A
    urgent > high > normal > low\uFF08\u9ED8\u8BA4 normal\uFF0C\u542B\u5386\u53F2\u4EFB\u52A1\uFF09\u3002
    list-tasks / show-status \u7684 --priority \u7CBE\u786E\u7B5B\u9009\uFF0C\u53EA\u5F71\u54CD\u67E5\u8BE2\uFF1B\u4EFB\u52A1\u5217\u8868\u4ECD\u6309 ID \u6392\u5E8F\u3002
    Runner \u540C\u7EA7\u6309\u6570\u5B57 ID \u5347\u5E8F\u6D3E\u53D1\uFF0C\u4E0D\u62A2\u5360\u5728\u9014\u5DE5\u4F5C\uFF1B\u4F9D\u8D56\u4E0E\u8D44\u6E90\u9501\u4E0D\u53D8\u3002
    \u9996\u6B21\u5199\u5165\u4F18\u5148\u7EA7\u524D\u8BF7\u5907\u4EFD\u5E76\u7EDF\u4E00\u5347\u7EA7\u8D26\u672C\u8BFB\u5199\u7AEF\u53CA Runner\uFF1B\u4E0D\u4FDD\u8BC1\u65E7\u7248\u80FD\u8BFB\u53D6\u65B0\u8D26\u672C\u3002

  Steering & Scheduling:
    doctor              [--adapter <id>] [--ledger <path> | --project <slug>] [--json]
    add-directive       --text <file|-> [--scope task|project] [--task <id>] [--stage <id>] [--role <role>]
    retire-directive    --id <dir-N> [--json] (Master only; including stage directives without --role)
      Acknowledgment does not retire a directive. Retirement preserves history but may change the stage basis.
      Adding or retiring a stage-targeted directive can reactivate a completed task: the affected stage and downstream work must be proposed and approved again.
    pause-runner        [--reason <file|->]
    resume-runner
    set-runner-concurrency --concurrency <n> [--json]  \u6301\u4E45\u5316\u9879\u76EE Runner \u5E76\u53D1\u76EE\u6807\uFF08\u4EC5 Master\uFF09
    next-action         --adapter <harness> [--max-rejections <n>]
    wait-event          [--tag <tag>] [--workspace <path>] [--task <id>]
                        [--on <event>]...
                        [--adapter <id>] [--after-seq <n>] [--timeout-ms <n>] [--json]

${RUNNER_CONCURRENCY_HELP}

Repeatable options (...): pass one value each time, never a comma-separated list.
Tags: use a plain tag or key:value (one value per key on each task). Each segment
  is 1\u201364 ASCII letters, digits, ".", "_" or "-", starting with a letter or digit.
  Tags are trimmed and lowercased. --tag matches one complete tag; --tags and
  --tag require a nonempty value after ":".
  Before first writing an attribute tag, stop the Runner and other writers,
  back up the ledger, and upgrade all readers, writers, and the Runner.
  Older versions cannot replay attribute tag history, even after clearing tags.
  --on events: ${WAIT_REASONS.join(" | ")}
  silvermoon wait-event --project demo --adapter copilot --on need-user --on task-terminal --on runner-stopped --json

Text Input Convention (<file|->):
  - Options typed <file|-> read strict UTF-8 text from a file path or "-" (stdin); inline text is not accepted.
  - At most one option per command invocation may use "-" (stdin); multiple "-" inputs fail immediately.
  - On Windows PowerShell, avoid double quotes for Markdown containing backticks; use a UTF-8 file or
    set UTF-8 pipe output and pipe a multiline single-quoted here-string (closing '@ must start at column 1):

$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
@'
Preserve \`backticks\`, $var, and multiline **Markdown**.
'@ | node bin/silvermoon.mjs add-directive --project demo --scope task --task 1 --text -
`);
}
function readJsonArg(raw) {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    return parseCheckJson(trimmed, 1024 * 1024);
  }
  return parseCheckJson(
    readRegularFile2(resolve4(trimmed), { limit: 1024 * 1024 }),
    1024 * 1024
  );
}
function readCheckParams(flags) {
  const file = getStrictOptionalString3(flags, "params");
  if (file === void 0) return void 0;
  return parseCheckJson(
    readRegularFile2(resolve4(file), { limit: 64 * 1024 }),
    64 * 1024
  );
}
function parseWorkspaceFlags(flags, prefix2 = "workspace-") {
  const mode = getFlagString4(flags, `${prefix2}mode`, null);
  const wsPath = getFlagString4(flags, `${prefix2}path`, null);
  const baseRef = getFlagString4(flags, `${prefix2}base-ref`, null);
  if (!mode && !wsPath && !baseRef) return null;
  const ws = { mode: mode || "none" };
  if (wsPath) ws.path = wsPath;
  if (baseRef) ws.baseRef = baseRef;
  return ws;
}
function getLedger(flags) {
  return resolveLedgerDir2(flags.ledger, flags.project);
}
function getStorage(flags, projectSlug = flags.project) {
  return resolveStorage2({ ledgerOption: flags.ledger, projectSlug });
}
function getStrictBoolFlag(flags, key) {
  const raw = flags[key];
  if (raw === void 0) return false;
  if (Array.isArray(raw)) {
    throw new Error(`Flag --${key} cannot be specified more than once.`);
  }
  if (raw === true) return true;
  throw new Error(
    `Flag --${key} does not accept a value; pass --${key} alone.`
  );
}
function getWaitOptions(flags, events) {
  const allowed = /* @__PURE__ */ new Set([
    "ledger",
    "project",
    "tag",
    "workspace",
    "task",
    "on",
    "adapter",
    "after-seq",
    "timeout-ms",
    "json"
  ]);
  try {
    if (Object.keys(flags).some((key) => !allowed.has(key))) {
      throw new Error("Invalid wait-event arguments. See silvermoon --help.");
    }
    const focus = parseTaskFocus(flags);
    const taskId = getStrictOptionalString3(flags, "task");
    if (taskId !== void 0 && !isCanonicalTaskId2(taskId)) {
      throw new Error("--task must be a canonical task ID.");
    }
    const selected = new Set(events.map((event) => event.toLowerCase()));
    if ([...selected].some((event) => !WAIT_REASONS.includes(event))) {
      throw new Error(`--on accepts only: ${WAIT_REASONS.join(", ")}.`);
    }
    const on = selected.size ? WAIT_REASONS.filter((event) => selected.has(event)) : ["task-change"];
    const integer = (key) => {
      const raw = getStrictOptionalString3(flags, key);
      if (raw === void 0) return void 0;
      if (!/^[0-9]+$/.test(raw) || !Number.isSafeInteger(Number(raw))) {
        throw new Error(`--${key} must be a non-negative safe integer.`);
      }
      return Number(raw);
    };
    const adapterId = getStrictOptionalString3(flags, "adapter");
    const afterSeq = integer("after-seq");
    const timeoutMs = integer("timeout-ms") ?? 0;
    getStrictBoolFlag(flags, "json");
    return { focus, taskId, on, adapterId, afterSeq, timeoutMs };
  } catch (error) {
    throw Object.assign(error, { code: "INVALID_ARGUMENT" });
  }
}
async function runInteractionCli(command, args, flags) {
  const soul = command.endsWith("-soul");
  const writing = command.startsWith("set-");
  try {
    if (process.env.SILVERMOON_ROLE !== void 0) {
      throw preferencesError(
        command,
        "WORKER_FORBIDDEN",
        "Use a Spirit session, not a Worker."
      );
    }
    let plan;
    let expectedCid;
    try {
      if (writing)
        expectedCid = parseInteractionExpectedCid(flags["expected-cid"]);
      plan = planTextInputs2("master", command, flags);
      const allowed = writing ? ["json", "from", "patch", "clear", "expected-cid"] : ["json"];
      for (const key of Object.keys(flags)) {
        if (!allowed.includes(key)) {
          throw new Error(`${command}: unsupported option --${key}.`);
        }
      }
      if (args.length > 0) throw new Error(`${command}: unexpected argument.`);
      getStrictBoolFlag(flags, "json");
      if (writing && Number(getStrictBoolFlag(flags, "clear")) + plan.length !== 1) {
        throw new Error(
          `${command}: specify exactly one of --from <file|->, --patch <file|->, or --clear.`
        );
      }
    } catch (error) {
      if (soul || error?.code === "INVALID_EXPECTED_CID") throw error;
      throw preferencesError(
        command,
        "INVALID_OPTIONS",
        writing ? "Specify exactly one of --from <file|->, --patch <file|->, or --clear." : "Only --json is supported."
      );
    }
    if (!writing) {
      const result = await showInteractionDocument(command, flags.json);
      printOutput3(
        flags,
        { ok: true, ...result },
        soul ? formatSoulHuman : ({ present, active, effective }) => `Preferences: ${active ? "present (active)" : present ? "present (empty)" : "absent"}${active ? `

${effective}` : ""}`
      );
      return;
    }
    const update = prepareInteractionDocumentUpdate(command, expectedCid);
    let input;
    try {
      input = await readTextInputs2(plan);
    } catch (error) {
      if (soul && plan[0]?.key === "from") throw error;
      const code = error?.code === "INVALID_UTF8" ? "INVALID_UTF8" : "INPUT_FAILED";
      throw preferencesError(
        command,
        code,
        `Supply readable UTF-8 from a regular file or stdin via --${plan[0].key}.`
      );
    }
    printOutput3(
      flags,
      { ok: true, ...await update(input) },
      soul ? void 0 : ({ cleared }) => cleared ? "Preferences cleared." : "Preferences saved."
    );
  } catch (error) {
    handleCliError3(flags, error);
  }
}
function formatSoulHuman(payload) {
  const lines = [
    `User soul: ${payload.path}`,
    `Status:    ${payload.active ? "\u5DF2\u542F\u7528" : "\u672A\u542F\u7528"}`
  ];
  if (payload.active) lines.push("", payload.effective);
  return lines.join("\n");
}
function formatTaskSummary(task, state, gateScope) {
  return {
    id: task.id,
    title: task.title,
    kind: task.kind,
    priority: task.priority,
    tags: task.tags,
    description: task.description || "",
    ...taskWaitView(state._raw, task, gateScope),
    closure: task.closure ?? null,
    blocksParent: task.blocksParent,
    relatedTo: task.relatedTo,
    workspace: task.workspace,
    workspaceRevision: task.workspaceRevision,
    ...task.params !== void 0 ? { params: task.params, paramsDigest: task.paramsDigest } : {},
    towerRevision: task.towerRevision,
    dispatchEpoch: task.dispatchEpoch,
    hasTower: Boolean(task.tower),
    stages: task.tower ? task.tower.stages.map((s, idx) => ({
      stageId: s.stageId,
      label: s.label,
      deliverable: s.deliverable,
      proposer: s.proposer,
      approvers: s.approvers,
      skipped: s.skipped,
      waitForChildren: s.waitForChildren,
      status: deriveStageStatus2(task, idx),
      ...mechanicalProjection2(
        state._raw,
        task,
        idx,
        deriveStageStatus2(task, idx)
      ),
      contractRevision: s.contractRevision,
      approvalPolicyRevision: s.approvalPolicyRevision,
      currentProposalId: s.currentProposalId,
      currentConsensusId: s.currentConsensusId,
      consensusPolicyRevision: s.consensusPolicyRevision,
      proposals: s.proposals,
      reviews: s.reviews,
      ...s.checks ? { checks: s.checks } : {},
      ...s.checkSlots ? { checkSlots: s.checkSlots } : {},
      ...s.mechanicalProposer && {
        mechanicalProposer: s.mechanicalProposer
      },
      ...s.mechanicalProposer && {
        mechanicalHandoff: mechanicalHandoff(
          task,
          s,
          stageBasis(state._raw, task, idx)
        )
      }
    })) : []
  };
}
function validateCloseTaskOptions(flags, args) {
  if (args.length)
    throw new Error("close-task does not accept positional arguments.");
  for (const key of Object.keys(flags)) {
    if (!["task", "resolution", "reason", "ledger", "project", "json"].includes(
      key
    )) {
      throw new Error(`close-task does not accept --${key}.`);
    }
  }
  getStrictBoolFlag(flags, "json");
  getStrictOptionalString3(flags, "ledger");
  getStrictOptionalString3(flags, "project");
  const taskId = getStrictOptionalString3(flags, "task");
  if (!isCanonicalTaskId2(taskId)) {
    throw new Error(
      "close-task requires --task <id> with a positive decimal task ID."
    );
  }
  const resolution = getStrictOptionalString3(flags, "resolution");
  parseTaskResolution(resolution);
  return { taskId, resolution };
}
function validateRetireDirectiveOptions(flags, args) {
  if (args.length || Object.keys(flags).some(
    (key) => !["id", "ledger", "project", "json"].includes(key)
  ) || typeof flags.id !== "string") {
    throw Object.assign(
      new Error(
        "Specify one --id <dir-N> with only ledger selection and --json options."
      ),
      { code: "INVALID_DIRECTIVE_ID" }
    );
  }
  getStrictBoolFlag(flags, "json");
  getStrictOptionalString3(flags, "ledger");
  getStrictOptionalString3(flags, "project");
  return flags.id;
}
function validateSetTaskDepsOptions(flags, args) {
  if (args.length)
    throw new Error("set-task-deps does not accept positional arguments.");
  for (const key of Object.keys(flags)) {
    if (![
      "task",
      "at",
      "add",
      "remove",
      "clear",
      "ledger",
      "project",
      "json"
    ].includes(key)) {
      throw new Error(`set-task-deps does not accept --${key}.`);
    }
  }
  getStrictBoolFlag(flags, "json");
  getStrictOptionalString3(flags, "ledger");
  getStrictOptionalString3(flags, "project");
  const taskId = getStrictOptionalString3(flags, "task");
  if (!isCanonicalTaskId2(taskId)) {
    throw new Error(
      "set-task-deps requires --task <id> with a positive decimal task ID."
    );
  }
  return {
    taskId,
    at: getStrictOptionalString3(flags, "at") ?? null,
    add: [flags.add ?? []].flat(),
    remove: [flags.remove ?? []].flat(),
    clear: getStrictBoolFlag(flags, "clear")
  };
}
async function runProjectArchiveCli(command, args) {
  const archiving = command === "archive-project";
  const json = args.includes("--json");
  if (args.length === 1 && args[0] === "--help") {
    console.log(
      archiving ? "Usage: silvermoon archive-project --project <slug> [--out <path>] [--keep-source] [--json]\nStop the Runner and other project writers first. The verified .tar.gz defaults to <archiveDir>/<slug>-<YYYY-MM-DD>[-HHMMSS].tar.gz (UTC). Existing files are never overwritten. By default, clean eligible worktrees and the active ledger are removed; --keep-source only makes a backup." : "Usage: silvermoon restore-project --from <archive-path> [--slug <new-slug>] [--json]\nVerify and replay the ledger into <dataDir>/projects/<slug>. The default slug comes from the archive. Existing targets are never overwritten; worktrees are not restored."
    );
    return;
  }
  try {
    let values;
    try {
      const options = archiving ? {
        project: { type: "string" },
        out: { type: "string" },
        "keep-source": { type: "boolean" }
      } : { from: { type: "string" }, slug: { type: "string" } };
      const parsed = parseStrictArgs({
        args,
        options: { ...options, json: { type: "boolean" } },
        strict: true,
        tokens: true
      });
      const seen = /* @__PURE__ */ new Set();
      for (const token of parsed.tokens) {
        if (token.kind !== "option" || seen.has(token.name) || token.inlineValue)
          throw new Error(
            "Use each supported option at most once, without inline values."
          );
        seen.add(token.name);
      }
      values = parsed.values;
      if (!(archiving ? values.project : values.from))
        throw new Error(
          archiving ? "Missing required --project <slug>." : "Missing required --from <archive-path>."
        );
    } catch (error) {
      throw Object.assign(new Error(error.message), {
        code: "INVALID_ARGUMENT",
        phase: "arguments"
      });
    }
    const result = archiving ? await archiveProject({
      project: values.project,
      out: values.out,
      keepSource: values["keep-source"]
    }) : await restoreProject({ from: values.from, slug: values.slug });
    if (json) console.log(JSON.stringify({ ok: true, command, ...result }));
    else if (!archiving)
      console.log(
        `Restored ${result.slug} to ${result.ledgerDir} (sequence ${result.latestSeq}).`
      );
    else
      console.log(
        `Verified archive: ${result.archivePath}. ${result.sourceRemoved ? "Active ledger removed." : "Source retained."}`
      );
  } catch (error) {
    const {
      code,
      phase,
      message,
      archivePath,
      verified,
      sourceRemoved,
      cleanup,
      residualPath
    } = error;
    if (json)
      console.log(
        JSON.stringify({
          ok: false,
          command,
          code,
          phase,
          message,
          archivePath,
          verified,
          sourceRemoved,
          cleanup,
          residualPath
        })
      );
    else {
      console.error(`[${code}] ${message}`);
      if (archivePath)
        console.error(
          `Verified archive: ${archivePath}. ${sourceRemoved ? "Active ledger removed." : "Active ledger retained."}`
        );
      if (cleanup?.removedTaskIds.length)
        console.error(
          `Removed worktrees for tasks: ${cleanup.removedTaskIds.join(", ")}.`
        );
      if (cleanup?.blocked.length)
        console.error(
          `Worktree cleanup: ${cleanup.blocked.map(({ taskId, code: code2 }) => `${taskId ?? "unknown"}: ${code2}`).join(", ")}.`
        );
      if (residualPath)
        console.error(`Inspect residual data at ${residualPath}.`);
    }
    process.exitCode = 1;
  }
}
async function main() {
  const rawArgv = process.argv.slice(2);
  const proposerGithubToken = process.env.SILVERMOON_PROPOSER_GITHUB_TOKEN;
  delete process.env.SILVERMOON_PROPOSER_GITHUB_TOKEN;
  if (rawArgv[0] === "--version" || rawArgv[0] === "-V") {
    console.log(getPackageVersion());
    process.exit(0);
  }
  if (rawArgv[0] === "run") {
    await runRunnerCli(rawArgv.slice(1), { proposerGithubToken });
    return;
  }
  if (rawArgv[0] === "serve") {
    await runServeCli(rawArgv.slice(1));
    return;
  }
  if (rawArgv[0] === "worker") {
    await runWorkerCli(rawArgv.slice(1));
    return;
  }
  if (rawArgv[0] === "archive-project" || rawArgv[0] === "restore-project") {
    await runProjectArchiveCli(rawArgv[0], rawArgv.slice(1));
    return;
  }
  const { command, args, flags } = parseArgs4(rawArgv);
  if (["show-soul", "set-soul", "show-preferences", "set-preferences"].includes(
    command
  )) {
    if (command.endsWith("-soul") && rawArgv.length === 2 && ["--help", "-h"].includes(rawArgv[1])) {
      printHelp3();
      return;
    }
    await runInteractionCli(command, args, flags);
    return;
  }
  if (command === "set-runner-concurrency" && flags.help) {
    console.log(`\u7528\u6CD5\uFF1Asilvermoon set-runner-concurrency [--project <slug> | --ledger <path>] --concurrency <n> [--json]

${RUNNER_CONCURRENCY_HELP}`);
    return;
  }
  if (command === "prune-worktrees" && flags.help) {
    console.log(
      "Usage: silvermoon prune-worktrees [--project <slug> | --ledger <path>] --task <id> [--dry-run] [--json]\nStop the Runner and verify no external process is using the worktree. Only clean, merged worktrees of completed or closed tasks are eligible."
    );
    return;
  }
  if (command === "set-task-deps" && rawArgv.length === 2 && ["--help", "-h"].includes(rawArgv[1])) {
    console.log(`Usage: silvermoon set-task-deps [--project <slug> | --ledger <path>] --task <id> [--at <stage>] [--add <task[:stage]>]... [--remove <task[:stage]>]... [--clear] [--json]
Master only. Repeat --add or --remove for each prerequisite; do not use comma lists.
Only --at accepts task:stage targets. --clear clears the selected scope only.
Completed and closed tasks cannot be changed. DEPENDENCY_CYCLE includes the milestone path.`);
    return;
  }
  try {
    rejectRetiredRecoverySyntax(command, flags);
    if (!command || flags.help && command !== "set-task-deps") {
      printHelp3();
      return;
    }
    validateWaitFlags2(flags);
    const lists = readRepeatableOptions2("master", command, flags, args);
    const closeTaskOptions = command === "close-task" ? validateCloseTaskOptions(flags, args) : null;
    let retryOptions;
    if (command === "retry-stage") {
      if (process.env.SILVERMOON_ROLE !== void 0 || Object.keys(process.env).some(
        (key) => key.startsWith("SILVERMOON_DISPATCH")
      )) {
        const error = new Error("Only the Master can retry a stage.");
        error.code = "FORBIDDEN";
        throw error;
      }
      retryOptions = getStageRecoveryOptions(command, flags, args);
    }
    const textPlan = planTextInputs2("master", command, flags);
    if (command === "add-directive") {
      if (process.env.SILVERMOON_ROLE !== void 0 || process.env.SILVERMOON_DISPATCH_ID !== void 0)
        throw Object.assign(new Error("Only the Master can add directives."), {
          code: "FORBIDDEN"
        });
      if (args.length || Object.keys(flags).some(
        (key) => ![
          "ledger",
          "project",
          "scope",
          "task",
          "stage",
          "role",
          "text",
          "json"
        ].includes(key)
      ))
        throw new Error("Invalid arguments for add-directive.");
      for (const key of ["ledger", "project", "scope", "task", "stage", "role"])
        getStrictOptionalString3(flags, key);
    }
    const textInputs = await readTextInputs2(textPlan);
    switch (command) {
      case "migrate-dependencies": {
        if (process.env.SILVERMOON_ROLE || process.env.SILVERMOON_DISPATCH_ID)
          throw Object.assign(
            new Error("Only the Master can migrate dependencies."),
            { code: "FORBIDDEN" }
          );
        const allowed = [
          "ledger",
          "project",
          "json",
          "dry-run",
          "expected-seq"
        ];
        const seq = getStrictOptionalString3(flags, "expected-seq");
        if (args.length || Object.keys(flags).some((key) => !allowed.includes(key)) || seq !== void 0 && !isCanonicalTaskId2(seq)) {
          throw new Error(
            "Usage: migrate-dependencies (--dry-run | --expected-seq N) [--json]"
          );
        }
        const result = await migrateDependencies({
          ledgerDir: getLedger(flags),
          dryRun: getStrictBoolFlag(flags, "dry-run"),
          expectedSeq: seq === void 0 ? void 0 : Number(seq)
        });
        printOutput3(flags, result);
        if (!result.ok) process.exitCode = 1;
        break;
      }
      case "migrate-objects": {
        if (args.length || flags["dry-run"] !== void 0 && flags["dry-run"] !== true)
          throw new Error(
            "Usage: migrate-objects --project <slug> [--dry-run] [--json]"
          );
        const result = await migrateObjects({
          ledgerDir: getLedger(flags),
          dryRun: flags["dry-run"] === true
        });
        printOutput3(flags, result);
        if (!result.ok) process.exitCode = 1;
        break;
      }
      case "repair-object-views": {
        await repairObjectViews2(getLedger(flags));
        printOutput3(flags, { ok: true });
        break;
      }
      case "init-project": {
        const name = getStrictOptionalString3(flags, "slug") ?? getStrictOptionalString3(flags, "project");
        if (name === void 0)
          throw new Error("init-project requires --slug <slug>.");
        const slug = slugifyProjectName(name);
        const goal = textInputs.goal ?? "";
        const storage = getStorage(flags, slug);
        const ledgerDir = requireLedger2(storage);
        assertStorage(storage, ["ledger"], ["ledger"]);
        let res;
        try {
          res = await initProject({ ledgerDir, slug, goal });
        } catch (cause) {
          if (![
            "EACCES",
            "EPERM",
            "EXDEV",
            "ENAMETOOLONG",
            "ENOTDIR",
            "EROFS",
            "ENOSPC"
          ].includes(cause.code))
            throw cause;
          throw storageError(
            "PATH_ACCESS",
            "ledger",
            ledgerDir,
            "Initialize",
            cause
          );
        }
        printOutput3(flags, {
          ok: true,
          ledgerDir: res.ledgerDir,
          slug: res.slug,
          goal: res.goal,
          wikiCid: res.wikiCid,
          seq: res.seq
        });
        break;
      }
      case "import-preset": {
        const ledgerDir = getLedger(flags);
        const presetRef = getFlagString4(flags, "preset");
        if (!presetRef)
          throw new Error("import-preset requires --preset <id-or-path>.");
        const onConflict = getFlagString4(flags, "on-conflict", "fail");
        const renames = lists.rename;
        const res = await importPreset({
          ledgerDir,
          presetRef,
          skillRoot: skillRoot2,
          onConflict,
          renames
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "list-presets": {
        let ledgerDir = null;
        try {
          ledgerDir = getLedger(flags);
        } catch {
          ledgerDir = null;
        }
        const res = listAvailablePresets({ ledgerDir, skillRoot: skillRoot2 });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "export-preset": {
        const ledgerDir = getLedger(flags);
        const outputDir = getFlagString4(flags, "out");
        if (!outputDir) throw new Error("export-preset requires --out <dir>.");
        const res = await exportPreset({
          ledgerDir,
          outputDir,
          id: getFlagString4(flags, "id"),
          title: getFlagString4(flags, "title"),
          description: textInputs.description ?? "",
          defaultTemplate: getFlagString4(flags, "default-template"),
          defaultTaskKind: getFlagString4(flags, "default-task-kind", "task")
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "define-role": {
        const ledgerDir = getLedger(flags);
        const fromDir = getFlagString4(flags, "from");
        if (!fromDir) throw new Error("define-role requires --from <dir>.");
        const res = await defineRole({
          ledgerDir,
          fromDir,
          id: getFlagString4(flags, "id"),
          title: getFlagString4(flags, "title"),
          summary: getFlagString4(flags, "summary"),
          modelProfile: getFlagString4(flags, "model-profile")
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "retire-role": {
        const ledgerDir = getLedger(flags);
        const id = getFlagString4(flags, "id") || getFlagString4(flags, "role");
        if (!id) throw new Error("retire-role requires --id <role>.");
        const res = await retireRole({ ledgerDir, id });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "list-roles": {
        const ledgerDir = getLedger(flags);
        const state = loadLedgerState3(ledgerDir);
        const roles = [...state.roles.values()].sort(
          (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0
        );
        printOutput3(flags, { ok: true, roles });
        break;
      }
      case "show-role": {
        const ledgerDir = getLedger(flags);
        const id = getFlagString4(flags, "id") || getFlagString4(flags, "role");
        if (!id) throw new Error("show-role requires --id <role>.");
        const state = loadLedgerState3(ledgerDir);
        const role = state.roles.get(id);
        if (!role) throw new Error(`Unknown role "${id}".`);
        const objDir = await resolveBoundObject(
          ledgerDir,
          role.cid,
          join4(ledgerDir, "roles", role.id),
          { stable: true }
        );
        const content = readFileSync3(join4(objDir, "index.md"), "utf8");
        printOutput3(flags, { ok: true, role, objectDir: objDir, content });
        break;
      }
      case "set-role-model": {
        const ledgerDir = getLedger(flags);
        const res = await setRoleModel({
          ledgerDir,
          harness: getFlagString4(flags, "harness") || getFlagString4(flags, "adapter"),
          role: getFlagString4(flags, "role"),
          model: getFlagString4(flags, "model"),
          reason: textInputs.reason ?? null
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "sync-role-models": {
        const ledgerDir = getLedger(flags);
        const harness = getFlagString4(flags, "harness") || getFlagString4(flags, "adapter");
        const res = await syncRoleModels({ ledgerDir, harness });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "list-role-models": {
        const ledgerDir = getLedger(flags);
        const state = loadLedgerState3(ledgerDir);
        const localConfig = readUserConfig();
        const filterHarness = getFlagString4(flags, "harness") || getFlagString4(flags, "adapter");
        const harnesses = filterHarness ? [filterHarness] : [
          .../* @__PURE__ */ new Set([
            ...BUILTIN_ADAPTER_NAMES2,
            ...Object.keys(state.roleModels || {}),
            ...Object.keys(localConfig.adapters || {})
          ])
        ];
        const matrix = {};
        for (const h of harnesses) {
          matrix[h] = {};
          for (const role of state.roles.values()) {
            matrix[h][role.id] = {
              bound: resolveBoundModel(state, h, role.id),
              recommended: recommendModel(h, role, localConfig)
            };
          }
        }
        printOutput3(flags, { ok: true, matrix });
        break;
      }
      case "define-template": {
        const ledgerDir = getLedger(flags);
        const fromDir = getFlagString4(flags, "from");
        if (!fromDir) throw new Error("define-template requires --from <dir>.");
        const res = await defineTemplate({
          ledgerDir,
          fromDir,
          id: getFlagString4(flags, "id")
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "list-templates": {
        const ledgerDir = getLedger(flags);
        const state = loadLedgerState3(ledgerDir);
        const templates = [...state.templates.values()].map((t) => ({
          id: t.id,
          title: t.title,
          description: t.description,
          cid: t.cid,
          workspace: t.workspace,
          stages: (t.towerSpec?.stages || []).map((s) => s.id)
        }));
        printOutput3(flags, { ok: true, templates });
        break;
      }
      case "show-template": {
        const ledgerDir = getLedger(flags);
        const id = getFlagString4(flags, "id") || getFlagString4(flags, "template");
        if (!id) throw new Error("show-template requires --id <template>.");
        const state = loadLedgerState3(ledgerDir);
        const tpl = state.templates.get(id);
        if (!tpl) throw new Error(`Unknown template "${id}".`);
        const objDir = await resolveBoundObject(
          ledgerDir,
          tpl.cid,
          join4(ledgerDir, "templates", tpl.id),
          { stable: true }
        );
        printOutput3(flags, { ok: true, template: tpl, objectDir: objDir });
        break;
      }
      case "create-task": {
        const ledgerDir = getLedger(flags);
        const res = await createTask2({
          ledgerDir,
          actor: "silvermoon",
          isWorker: false,
          title: getFlagString4(flags, "title"),
          kind: getFlagString4(flags, "kind", "task"),
          priority: getStrictOptionalString3(flags, "priority", {
            allowEmpty: true
          }),
          tags: lists.tags,
          description: textInputs.description ?? "",
          dependsOn: lists["depends-on"],
          relatedTo: lists.related,
          templateId: getFlagString4(flags, "template"),
          towerJson: readJsonArg(getFlagString4(flags, "tower")),
          params: readCheckParams(flags),
          workspace: parseWorkspaceFlags(flags, "workspace-"),
          activate: getFlagBool2(flags, "activate", false)
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "set-tower": {
        const ledgerDir = getLedger(flags);
        const res = await setTower({
          ledgerDir,
          taskId: getFlagString4(flags, "task"),
          templateId: getFlagString4(flags, "template"),
          towerJson: readJsonArg(getFlagString4(flags, "tower")),
          params: readCheckParams(flags)
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "set-workspace": {
        const ledgerDir = getLedger(flags);
        const ws = {
          mode: getFlagString4(flags, "mode", "none"),
          ...getFlagString4(flags, "path") ? { path: getFlagString4(flags, "path") } : {},
          ...getFlagString4(flags, "base-ref") ? { baseRef: getFlagString4(flags, "base-ref") } : {}
        };
        const res = await setWorkspace({
          ledgerDir,
          taskId: getFlagString4(flags, "task"),
          workspace: ws
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "activate-task": {
        const ledgerDir = getLedger(flags);
        const res = await activateTask({
          ledgerDir,
          taskId: getFlagString4(flags, "task"),
          templateId: getFlagString4(flags, "template"),
          towerJson: readJsonArg(getFlagString4(flags, "tower")),
          params: readCheckParams(flags),
          workspace: parseWorkspaceFlags(flags, "workspace-")
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "deactivate-task": {
        const ledgerDir = getLedger(flags);
        const res = await deactivateTask({
          ledgerDir,
          taskId: getFlagString4(flags, "task"),
          reason: textInputs.reason ?? null
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "close-task": {
        const res = await closeTask({
          ledgerDir: getLedger(flags),
          ...closeTaskOptions,
          reason: textInputs.reason
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "configure-tower": {
        const ledgerDir = getLedger(flags);
        const res = await configureTower2({
          ledgerDir,
          actor: "silvermoon",
          taskId: getFlagString4(flags, "task"),
          skip: lists.skip,
          enable: lists.enable,
          reopen: getFlagBool2(flags, "reopen", false),
          monotonicOnly: false
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "set-stage-approvers": {
        const ledgerDir = getLedger(flags);
        const clearProvided = flags.clear !== void 0;
        const hasClear = clearProvided ? getFlagBool2(flags, "clear") : false;
        if (clearProvided && !hasClear) {
          throw new Error(
            "set-stage-approvers: --clear=false is not allowed; omit --clear and pass --approvers <role> instead."
          );
        }
        const hasApprovers = flags.approvers !== void 0;
        if (hasClear && hasApprovers) {
          throw new Error(
            "set-stage-approvers: specify either --approvers <role> or --clear, not both."
          );
        }
        if (!hasClear && !hasApprovers) {
          throw new Error(
            "set-stage-approvers requires either --approvers <role> or --clear."
          );
        }
        const res = await setStageApprovers2({
          ledgerDir,
          actor: "silvermoon",
          taskId: getFlagString4(flags, "task"),
          stageId: getFlagString4(flags, "stage"),
          approvers: lists.approvers,
          addOnly: false,
          reopen: getFlagBool2(flags, "reopen", false)
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "insert-stage": {
        const ledgerDir = getLedger(flags);
        const specRaw = getFlagString4(flags, "stage-spec");
        if (!specRaw)
          throw new Error("insert-stage requires --stage-spec <file-or-json>.");
        const res = await insertStage({
          ledgerDir,
          taskId: getFlagString4(flags, "task"),
          stageSpec: readJsonArg(specRaw),
          beforeStageId: getFlagString4(flags, "before"),
          afterStageId: getFlagString4(flags, "after"),
          index: getFlagInt3(flags, "index", null),
          reopen: getFlagBool2(flags, "reopen", false)
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "retry-stage": {
        const res = await retryStage({
          ledgerDir: getLedger(flags),
          ...retryOptions,
          reason: textInputs.reason
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "update-stage": {
        const ledgerDir = getLedger(flags);
        const patchRaw = getFlagString4(flags, "patch");
        if (!patchRaw)
          throw new Error("update-stage requires --patch <file-or-json>.");
        const res = await updateStage({
          ledgerDir,
          taskId: getFlagString4(flags, "task"),
          stageId: getFlagString4(flags, "stage"),
          patch: readJsonArg(patchRaw),
          reopen: getFlagBool2(flags, "reopen", false)
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "approve-stage": {
        const ledgerDir = getLedger(flags);
        const res = await approveStage2({
          ledgerDir,
          actor: "silvermoon",
          approver: "user",
          taskId: getFlagString4(flags, "task"),
          stageId: getFlagString4(flags, "stage"),
          proposalId: getFlagInt3(flags, "proposal", null),
          comment: textInputs.comment ?? null,
          confirmation: textInputs.confirmation
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "reject-stage": {
        const ledgerDir = getLedger(flags);
        const res = await rejectStage2({
          ledgerDir,
          actor: "silvermoon",
          approver: "user",
          taskId: getFlagString4(flags, "task"),
          stageId: getFlagString4(flags, "stage"),
          proposalId: getFlagInt3(flags, "proposal", null),
          reason: textInputs.reason,
          confirmation: textInputs.confirmation ?? null
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "prepare-wiki-draft": {
        const ledgerDir = getLedger(flags);
        const res = await prepareWikiDraft2({
          ledgerDir,
          draftDir: getFlagString4(flags, "draft-dir")
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "update-wiki": {
        const ledgerDir = getLedger(flags);
        const res = await updateWiki2({
          ledgerDir,
          actor: "silvermoon",
          fromDir: getFlagString4(flags, "from"),
          expectedCid: getFlagString4(flags, "expected-cid"),
          summary: getFlagString4(flags, "summary")
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "list-tasks": {
        const ledgerDir = getLedger(flags);
        const state = loadLedgerState3(ledgerDir);
        const gateScope = cliGateScope(
          flags,
          inspectRunner3(ledgerDir, state.runner)
        );
        const tasks = selectListedTasks2(state.tasks.values(), flags).map((task) => formatTaskSummary(task, state, gateScope)).filter((task) => !flags.blocked || task.blocked);
        printOutput3(
          flags,
          { ok: true, tasks },
          ({ tasks: tasks2 }) => tasks2.map(formatWaitTask).join("\n") || "No matching tasks."
        );
        break;
      }
      case "tag-task": {
        const ledgerDir = getLedger(flags);
        const res = await tagTask({
          ledgerDir,
          taskId: getStrictOptionalString3(flags, "task"),
          add: lists.add,
          remove: lists.remove
        });
        printOutput3(flags, res);
        break;
      }
      case "set-task-priority": {
        const res = await setTaskPriority({
          ledgerDir: getLedger(flags),
          taskId: getStrictOptionalString3(flags, "task"),
          priority: getStrictOptionalString3(flags, "priority", {
            allowEmpty: true
          })
        });
        printOutput3(
          flags,
          res,
          ({ taskId, priority, changed, seq }) => `Task ${taskId}: priority ${priority} (${changed ? `changed, seq=${seq}` : "unchanged, seq=null"}).`
        );
        break;
      }
      case "set-task-deps": {
        const options = validateSetTaskDepsOptions(flags, args);
        const result = await setTaskDeps({
          ledgerDir: getLedger(flags),
          ...options
        });
        printOutput3(
          flags,
          result,
          ({ taskId, dependencies, changed }) => `Task ${taskId}: ${changed ? "dependencies updated" : "no change"}; ${dependencies.map(
            ({ at, taskId: taskId2, stageId }) => `${at ?? "whole task"} waits for ${taskId2}${stageId ? `:${stageId}` : ""}`
          ).join("; ") || "no dependencies"}.`
        );
        break;
      }
      case "list-tags": {
        const state = loadLedgerState3(getLedger(flags));
        const tags = countTaskTags(state.tasks.values());
        printOutput3(
          flags,
          { ok: true, tags },
          (result) => result.tags.map(({ tag, count }) => `${tag}: ${count}`).join("\n") || "No task tags."
        );
        break;
      }
      case "runner-status": {
        const ledgerDir = getLedger(flags);
        const state = loadLedgerState3(ledgerDir);
        const runner = inspectRunner3(ledgerDir, state.runner);
        printOutput3(flags, { ok: true, runner }, formatRunnerStatus);
        break;
      }
      case "show-task": {
        const ledgerDir = getLedger(flags);
        const taskId = getFlagString4(flags, "task");
        if (!taskId) throw new Error("show-task requires --task <id>.");
        const state = loadLedgerState3(ledgerDir);
        const task = state.tasks.get(String(taskId));
        if (!task) throw new Error(`Unknown task "${taskId}".`);
        const gateScope = cliGateScope(
          flags,
          inspectRunner3(ledgerDir, state.runner)
        );
        printOutput3(flags, {
          ok: true,
          task: formatTaskSummary(task, state, gateScope)
        });
        break;
      }
      case "show-status": {
        const focus = parsePriorityTaskFocus(flags);
        const storage = getStorage(flags);
        const ledgerDir = requireLedger2(storage);
        const state = loadLedgerState3(ledgerDir);
        const runner = inspectRunner3(ledgerDir, state.runner);
        const gateScope = cliGateScope(flags, runner);
        const { adapter, maxRejections } = gateScope;
        const next = await computeNextAction2(state, {
          ledgerDir,
          storage,
          adapter,
          maxRejections,
          skillRoot: skillRoot2
        });
        const roles = [...state.roles.values()].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0).map((r) => ({
          id: r.id,
          title: r.title
        }));
        const tasks = [...state.tasks.values()].filter((task) => matchesTaskFocus(task, focus)).sort((a, b) => compareTaskIds(a.id, b.id)).map((t) => ({
          id: t.id,
          title: t.title,
          kind: t.kind,
          priority: t.priority,
          tags: t.tags,
          ...taskWaitView(state._raw, t, gateScope),
          hasTower: Boolean(t.tower)
        })).filter(
          (task) => (!flags.blocked || task.blocked) && (!flags.status || flags.status === task.status)
        );
        printOutput3(
          flags,
          {
            ok: true,
            project: state.project,
            latestSeq: state.latestSeq,
            wiki: state.wiki,
            runner,
            waitModel: state.waitModel,
            gateScope,
            rolesCount: state.roles.size,
            roles,
            templatesCount: state.templates.size,
            tasks,
            ...statusTaskView(
              next,
              tasks,
              Boolean(
                focus.tag || focus.workspace || focus.priority || flags.blocked || flags.status
              )
            )
          },
          ({ tasks: tasks2, nextAction, gateScope: gateScope2 }) => `${tasks2.map(formatWaitTask).join("\n") || "No matching tasks."}
Model checks: ${gateScope2.modelChecks}; max rejections: ${gateScope2.maxRejections}${nextAction?.message ? `
${nextAction.reason ?? nextAction.kind}: ${nextAction.message}` : ""}`
        );
        break;
      }
      case "doctor": {
        if (flags.ledger !== void 0 && flags.project !== void 0) {
          throw new Error(
            "Specify either --ledger <path> or --project <slug>, not both."
          );
        }
        const adapter = getFlagString4(flags, "adapter");
        const report = await runDoctorWithIpab2({
          adapter,
          storage: getStorage(flags)
        });
        printOutput3(flags, report, formatDoctorHuman2);
        if (!report.ok) {
          process.exit(report.exitCode);
        }
        break;
      }
      case "prune-worktrees": {
        const allowed = /* @__PURE__ */ new Set([
          "ledger",
          "project",
          "task",
          "dry-run",
          "json"
        ]);
        if (args.length || Object.keys(flags).some((key) => !allowed.has(key))) {
          throw new Error(
            "Invalid prune-worktrees arguments. See prune-worktrees --help."
          );
        }
        const res = await pruneTaskWorktree({
          storage: getStorage(flags),
          taskId: getStrictOptionalString3(flags, "task") ?? null,
          dryRun: getStrictBoolFlag(flags, "dry-run")
        });
        printOutput3(
          flags,
          res,
          (report) => `Task ${report.taskId}: ${report.status}${report.worktreePath ? ` (${report.worktreePath})` : ""}${report.reason ? ` [${report.reason}] ${report.hint}` : ""}
removed=${report.removed}, pruned=${report.pruned}`
        );
        if (!res.ok) process.exitCode = 1;
        break;
      }
      case "add-directive": {
        const ledgerDir = getLedger(flags);
        const res = await addDirective({
          ledgerDir,
          scope: getFlagString4(flags, "scope", "task"),
          taskId: getFlagString4(flags, "task"),
          stageId: getStrictOptionalString3(flags, "stage") ?? null,
          role: getFlagString4(flags, "role"),
          text: textInputs.text
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "set-runner-concurrency": {
        if (process.env.SILVERMOON_ROLE !== void 0 || process.env.SILVERMOON_DISPATCH_ID !== void 0) {
          throw Object.assign(new Error("\u4EC5 Master \u53EF\u8BBE\u7F6E Runner \u5E76\u53D1\u3002"), {
            code: "WORKER_FORBIDDEN"
          });
        }
        const concurrency = getRunnerConcurrencyFlag2(flags);
        const res = await setRunnerConcurrency({
          ledgerDir: getLedger(flags),
          concurrency
        });
        printOutput3(
          flags,
          { ok: true, ...res },
          ({ concurrency: concurrency2, seq }) => `\u5DF2\u8BB0\u5F55 Runner \u5E76\u53D1\u76EE\u6807 ${concurrency2}\uFF08\u8D26\u672C\u5E8F\u53F7 ${seq}\uFF09\u3002`
        );
        break;
      }
      case "retire-directive": {
        const id = validateRetireDirectiveOptions(flags, args);
        const result = await retireDirective({
          ledgerDir: getLedger(flags),
          id
        });
        printOutput3(flags, { ok: true, ...result });
        break;
      }
      case "pause-runner": {
        const ledgerDir = getLedger(flags);
        const res = await pauseRunner({
          ledgerDir,
          reason: textInputs.reason ?? null
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "resume-runner": {
        const ledgerDir = getLedger(flags);
        const res = await resumeRunner({ ledgerDir });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "next-action": {
        const storage = getStorage(flags);
        const ledgerDir = requireLedger2(storage);
        const adapter = getFlagString4(flags, "adapter") || process.env.SILVERMOON_ADAPTER || null;
        const state = loadLedgerState3(ledgerDir);
        const gateScope = cliGateScope(
          flags,
          inspectRunner3(ledgerDir, state.runner),
          adapter
        );
        const next = await computeNextAction2(state, {
          ledgerDir,
          storage,
          adapter: gateScope.adapter,
          skillRoot: skillRoot2,
          maxRejections: gateScope.maxRejections
        });
        printOutput3(flags, { ok: true, ...next });
        break;
      }
      case "wait-event": {
        if (["tag", "workspace", "task", "on", "priority"].some(
          (key) => Object.hasOwn(flags, key)
        )) {
          const options = getWaitOptions(flags, lists.on);
          const storage = getStorage(flags);
          const ledgerDir2 = requireLedger2(storage);
          let adapter = null;
          if (options.adapterId !== void 0) {
            try {
              adapter = resolveAdapter2(options.adapterId, {
                skillRoot: skillRoot2,
                userConfig: storage.config
              }).id;
            } catch (error) {
              throw Object.assign(error, {
                code: error.code ?? "INVALID_ARGUMENT"
              });
            }
          }
          printOutput3(
            flags,
            await waitForSelection(ledgerDir2, { ...options, adapter })
          );
          break;
        }
        const ledgerDir = getLedger(flags);
        const afterSeq = getFlagInt3(
          flags,
          "after-seq",
          getLatestSeq2(ledgerDir)
        );
        const timeoutMs = getFlagInt3(flags, "timeout-ms", 0);
        const res = await waitForLedgerEvent2(ledgerDir, afterSeq, {
          timeoutMs
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      default:
        throw new Error(
          `Unknown silvermoon command: "${command}". Run with --help.`
        );
    }
  } catch (err) {
    handleCliError3(flags, err);
  }
}
main();
