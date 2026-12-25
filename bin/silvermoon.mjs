#!/usr/bin/env node

// src/cli/silvermoon.mjs
import { readFileSync } from "node:fs";
import { dirname as dirname2, join as join2, resolve as resolve2 } from "node:path";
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
  exportPreset,
  formatDoctorHuman as formatDoctorHuman2,
  formatRunnerStatus,
  getFlagArray as getFlagArray2,
  getFlagBool as getFlagBool2,
  getFlagInt as getFlagInt3,
  getFlagString as getFlagString3,
  getLatestSeq as getLatestSeq2,
  getRunnerConcurrencyFlag as getRunnerConcurrencyFlag2,
  getStrictOptionalString,
  getTaskTagList as getTaskTagList2,
  handleCliError as handleCliError3,
  importPreset,
  initProject,
  insertStage,
  inspectRunner as inspectRunner2,
  isCanonicalTaskId,
  listAvailablePresets,
  loadLedgerState as loadLedgerState3,
  matchesTaskFocus,
  parseArgs as parseArgs3,
  parseTaskFocus,
  parseTaskResolution,
  pauseRunner,
  planTextInputs as planTextInputs2,
  preferencesError,
  preparePreferencesUpdate,
  prepareWikiDraft as prepareWikiDraft2,
  printOutput as printOutput3,
  pruneTaskWorktree,
  readTextInputs as readTextInputs2,
  readUserConfig,
  recommendModel,
  rejectStage as rejectStage2,
  resolveAdapter as resolveAdapter2,
  resolveBoundModel,
  resolveLedgerDir as resolveLedgerDir2,
  resolveObject,
  requireLedger as requireLedger2,
  resolvePreferences,
  resolveSoul,
  resolveStorage as resolveStorage2,
  restoreProject,
  resumeRunner,
  retireRole,
  runDoctor as runDoctor2,
  selectListedTasks as selectListedTasks2,
  setRoleModel,
  setRunnerConcurrency,
  setSoul,
  setStageApprovers as setStageApprovers2,
  setTower,
  setWorkspace,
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
import { spawn } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
  BUILTIN_ADAPTER_NAMES,
  ROLE_SKILL_DIAGNOSTIC_PREFIX,
  RUNNER_LOCK_FILENAME,
  assertLedgerInitialized,
  guardProjectAccess,
  clearWorktreeInUse,
  computeNextAction,
  formatDoctorHuman,
  formatRoleSkillIssue,
  getFlagInt,
  getFlagString,
  getLedgerLockPath,
  getLatestSeq,
  getRunnerConcurrencyFlag,
  handleCliError,
  inspectRunner,
  isConfirmedRunner,
  loadLedgerState,
  markWorktreeInUse,
  parseArgs,
  parseRoleSkillIssue,
  printOutput,
  readEventsAfter,
  resolveAdapter,
  requireLedger,
  resolveStorage,
  resolveWorkspaceRuntime,
  runDoctor,
  waitForLedgerEvent,
  withExclusiveLock
} from "../lib/core.mjs";
var __dirname = dirname(fileURLToPath(import.meta.url));
var skillRoot = resolve(__dirname, "..");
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
  --dry-run                Print resolved adapter & next computed action without executing
  --if-not-running         Start once or report a healthy existing Runner (not with --dry-run)
  --json                   Output structured JSON summary
  -h, --help               Show this help message

${RUNNER_CONCURRENCY_HELP}
`);
}
function buildChildEnv(pkt, storage) {
  const preconditions = {
    dispatchId: pkt.dispatchId,
    taskId: pkt.taskId,
    stageId: pkt.stageId,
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
  return {
    ...process.env,
    SILVERMOON_HOME: storage.paths.configHome.path,
    SILVERMOON_LEDGER: pkt.ledgerDir,
    SILVERMOON_ROLE: pkt.role,
    SILVERMOON_TASK_ID: String(pkt.taskId),
    SILVERMOON_STAGE_ID: pkt.stageId,
    SILVERMOON_ACTION: pkt.action,
    SILVERMOON_DISPATCH_ID: pkt.dispatchId,
    SILVERMOON_ROLE_CID: pkt.roleCid || "",
    SILVERMOON_DISPATCH_EPOCH: String(pkt.dispatchEpoch),
    SILVERMOON_TOWER_REVISION: String(pkt.towerRevision),
    SILVERMOON_CONTRACT_REVISION: String(pkt.contractRevision),
    SILVERMOON_APPROVAL_POLICY_REVISION: String(pkt.approvalPolicyRevision),
    SILVERMOON_WORKSPACE_REVISION: String(pkt.workspaceRevision),
    SILVERMOON_EXPECTED_UPSTREAM_CONSENSUS_ID: pkt.expectedUpstreamConsensusId === null ? "null" : String(pkt.expectedUpstreamConsensusId),
    SILVERMOON_EXPECTED_PROPOSAL_ID: pkt.expectedProposalId === null ? "null" : String(pkt.expectedProposalId),
    SILVERMOON_DIRECTIVE_WATERMARK_SEQ: String(pkt.directiveWatermarkSeq),
    SILVERMOON_DISPATCH_PRECONDITIONS: JSON.stringify(preconditions)
  };
}
function spawnAdapter(adapterInfo, pkt, childEnv) {
  return new Promise((resolveRun) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      resolveRun(res);
    };
    let child;
    try {
      child = spawn(adapterInfo.executable, adapterInfo.args, {
        cwd: pkt.workspace?.cwd || pkt.ledgerDir,
        env: childEnv,
        stdio: ["pipe", "pipe", "pipe"]
      });
    } catch (err) {
      finish({
        status: null,
        signal: null,
        error: err,
        stdout,
        stderr,
        exited: true
      });
      return;
    }
    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk) => {
      stderr += chunk;
    });
    let error = null;
    child.on("error", (err) => {
      error = err;
    });
    child.stdin.on("error", (err) => {
      error ??= err;
    });
    child.on("close", (code, signal) => {
      stderr = stderr.split(/\r?\n/).filter((line) => {
        if (!line.startsWith(ROLE_SKILL_DIAGNOSTIC_PREFIX)) return true;
        const issue = parseRoleSkillIssue(line);
        if (issue) console.warn(formatRoleSkillIssue(issue));
        return false;
      }).join("\n");
      finish({
        status: code,
        signal,
        error,
        stdout,
        stderr,
        exited: !child.pid || signal === null && code !== null
      });
    });
    try {
      child.stdin.end(JSON.stringify(pkt));
    } catch {
    }
  });
}
function classifyDispatchOutcome(pkt, eventsAfter, runResult) {
  const expectedTypes = pkt.action === "propose" ? /* @__PURE__ */ new Set(["stage.proposed"]) : /* @__PURE__ */ new Set(["stage.approved", "stage.rejected"]);
  const matched = eventsAfter.find(
    (ev) => expectedTypes.has(ev.type) && ev.payload?.dispatchId === pkt.dispatchId && String(ev.payload?.taskId) === String(pkt.taskId) && ev.payload?.stageId === pkt.stageId
  );
  if (matched) {
    return {
      outcome: "completed",
      matchedEvent: { seq: matched.seq, type: matched.type }
    };
  }
  const combinedErr = `${runResult.stderr}
${runResult.stdout}`;
  if (combinedErr.includes("STALE_DISPATCH") || eventsAfter.some(
    (ev) => ev.type === "task.closed" && ev.payload.taskId === pkt.taskId
  )) {
    return { outcome: "stale", matchedEvent: null };
  }
  if (combinedErr.includes("CHILDREN_INCOMPLETE") || combinedErr.includes("CONFLICT")) {
    return { outcome: "blocked", matchedEvent: null };
  }
  return { outcome: "failed", matchedEvent: null };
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
async function runRunnerCli(argv = process.argv.slice(2)) {
  const { flags } = parseArgs(argv);
  if (flags.help) {
    printHelp();
    process.exit(0);
  }
  try {
    const explicitConcurrency = getRunnerConcurrencyFlag(flags, {
      optional: true
    });
    const storage = resolveStorage({
      ledgerOption: flags.ledger,
      projectSlug: flags.project
    });
    const adapterId = getFlagString(flags, "adapter") || process.env.SILVERMOON_ADAPTER || "";
    const maxSteps = Math.max(1, getFlagInt(flags, "max-steps", 50));
    const maxRejections = Math.max(1, getFlagInt(flags, "max-rejections", 3));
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
    const preflight = dryRun ? null : runDoctor({ adapter: adapterId, storage, runner: true });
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
    const runnerLockPath = join(ledgerDir, RUNNER_LOCK_FILENAME);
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
      async ({ publishRunnerMetrics }) => {
        const dispatches = [];
        const reportedNeedUserKeys = /* @__PURE__ */ new Set();
        const failures = /* @__PURE__ */ new Map();
        const launchedIds = /* @__PURE__ */ new Set();
        const inFlight = /* @__PURE__ */ new Map();
        const completed = [];
        const failureKey = (pkt) => `${pkt.taskId}:${pkt.stageId}:${pkt.action}:${pkt.role}`;
        const publish = () => publishRunnerMetrics({
          concurrency: target,
          activeWorkers: inFlight.size
        });
        let wake;
        const enqueue = (dispatchId, result) => {
          completed.push({ dispatchId, ...result });
          wake?.();
        };
        const wait = async (seq) => {
          if (completed.length) return;
          if (seq === void 0) {
            await new Promise((resolve3) => {
              wake = resolve3;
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
        let stopReason;
        let drainingForPause = false;
        while (true) {
          for (const { dispatchId, runRes, error } of completed.splice(0)) {
            const { pkt, launchSeq, ordinal } = inFlight.get(dispatchId);
            try {
              if (error) throw error;
              if (pkt.workspace.mode === "git-worktree" && runRes.exited) {
                await withExclusiveLock(
                  getLedgerLockPath(ledgerDir),
                  () => clearWorktreeInUse(ledgerDir, pkt)
                );
              }
              const eventsAfter = readEventsAfter(ledgerDir, launchSeq);
              const { outcome, matchedEvent } = classifyDispatchOutcome(
                pkt,
                eventsAfter,
                runRes
              );
              dispatches[ordinal] = {
                dispatchId,
                taskId: pkt.taskId,
                stageId: pkt.stageId,
                action: pkt.action,
                role: pkt.role,
                model: pkt.model,
                outcome,
                matchedEvent,
                exitCode: runRes.status,
                error: runRes.error ? runRes.error.message : null
              };
              if (outcome === "failed" || outcome === "blocked") {
                failures.set(
                  failureKey(pkt),
                  eventsAfter.at(-1)?.seq ?? launchSeq
                );
              }
            } catch (error2) {
              fatalError ??= error2;
            } finally {
              inFlight.delete(dispatchId);
              publish();
            }
          }
          if (fatalError) {
            if (!inFlight.size) throw fatalError;
            await wait();
            continue;
          }
          if (completed.length) continue;
          try {
            const state = loadLedgerState(ledgerDir);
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
            if (drainingForPause && !inFlight.size) {
              stopReason = "paused";
              break;
            }
            const free = Math.min(target - inFlight.size, maxSteps - steps);
            if (inFlight.size && (drainingForPause || state.runner.paused || free <= 0)) {
              await wait(state.latestSeq);
              continue;
            }
            const next = await computeNextAction(state, planOptions);
            for (const item of next.needUserItems || []) {
              if (!reportedNeedUserKeys.has(item.dedupKey)) {
                reportedNeedUserKeys.add(item.dedupKey);
                if (!flags.json) {
                  console.log(`[need-user:${item.reason}] ${item.message}`);
                }
              }
            }
            const batch = [];
            const occupied = [...inFlight.values()].map(({ pkt }) => pkt);
            const usedTasks = new Set(occupied.map((pkt) => pkt.taskId));
            const usedResourceKeys = new Set(
              occupied.map((pkt) => pkt.workspace?.resourceLockKey).filter(Boolean)
            );
            for (const pkt of next.parallelizable || []) {
              if (batch.length >= free) break;
              if (failures.has(failureKey(pkt))) continue;
              if (usedTasks.has(pkt.taskId)) continue;
              const resKey = pkt.workspace?.resourceLockKey || null;
              if (resKey && usedResourceKeys.has(resKey)) continue;
              usedTasks.add(pkt.taskId);
              if (resKey) usedResourceKeys.add(resKey);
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
            await withExclusiveLock(getLedgerLockPath(ledgerDir), async () => {
              if (getLatestSeq(ledgerDir) !== next.latestSeq || completed.length)
                return;
              const latest = loadLedgerState(ledgerDir);
              for (const pkt of batch) {
                const task = latest.tasks.get(pkt.taskId);
                if (!task || task.status !== "active" || task.workspaceRevision !== pkt.workspaceRevision)
                  return;
                const workspace = await resolveWorkspaceRuntime(
                  ledgerDir,
                  task,
                  {
                    ensure: true,
                    storage,
                    projectSlug: latest.project.slug
                  }
                );
                if (workspace.cwd !== pkt.workspace.cwd || workspace.resourceLockKey !== pkt.workspace.resourceLockKey) {
                  throw new Error(
                    `Planned workspace changed for task ${pkt.taskId}.`
                  );
                }
                pkt.workspace = workspace;
              }
              if (completed.length) return;
              const childEnvs = batch.map((pkt) => buildChildEnv(pkt, storage));
              const marked = [];
              try {
                for (const pkt of batch) {
                  if (pkt.workspace.mode !== "git-worktree") continue;
                  markWorktreeInUse(ledgerDir, pkt);
                  marked.push(pkt);
                }
              } catch (err) {
                for (const pkt of marked) {
                  try {
                    clearWorktreeInUse(ledgerDir, pkt);
                  } catch (cleanupError) {
                    console.error(
                      `Failed to clear worktree marker for task ${pkt.taskId}: ${cleanupError.message}`
                    );
                  }
                }
                throw err;
              }
              for (const [index, pkt] of batch.entries()) {
                const { dispatchId } = pkt;
                inFlight.set(dispatchId, {
                  pkt,
                  launchSeq: next.latestSeq,
                  ordinal: steps++
                });
                launchedIds.add(dispatchId);
                spawnAdapter(adapterInfo, pkt, childEnvs[index]).then(
                  (runRes) => enqueue(dispatchId, { runRes }),
                  (error) => enqueue(dispatchId, { error })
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
        onContention: once ? () => observeContendedRunner(observe) : void 0,
        leaseMs: 6e4,
        renewIntervalMs: 5e3,
        runnerInfo: () => {
          const setting = loadLedgerState(ledgerDir).runner.concurrencySetting;
          seenSettingSeq = setting?.seq ?? 0;
          target = explicitConcurrency ?? setting?.value ?? 3;
          return {
            adapter: adapterInfo.id,
            concurrency: target,
            activeWorkers: 0
          };
        }
      }
    );
    printOutput(flags, summary);
  } catch (err) {
    handleCliError(flags, err);
  }
}

// src/cli/status-view.mjs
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
    needUserItems: next.needUserItems.filter((item) => ids.has(item.taskId))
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

// src/cli/worker.mjs
import {
  approveStage,
  cleanupDraftDir,
  withProjectWriter,
  commitContextFromDraft,
  configureTower,
  createTask,
  deriveStageStatus,
  getFlagArray,
  getFlagBool,
  getFlagInt as getFlagInt2,
  getFlagString as getFlagString2,
  getTaskTagList,
  handleCliError as handleCliError2,
  loadLedgerState as loadLedgerState2,
  parseArgs as parseArgs2,
  planTextInputs,
  prepareDraftDir,
  prepareWikiDraft,
  printOutput as printOutput2,
  proposeStage,
  readContextNote,
  readTextInputs,
  rejectStage,
  resolveLedgerDir,
  selectListedTasks,
  setStageApprovers,
  updateWiki,
  validateRoleId
} from "../lib/core.mjs";
function printHelp2() {
  console.log(`Silvermoon Worker CLI (Perspective-Isolated Role Entrypoint)

Usage:
  silvermoon worker --as <role> --ledger <path> <command> [options]
  node bin/silvermoon.mjs worker --as <role> --ledger <path> <command> [options]
  (role also falls back to SILVERMOON_ROLE; ledger to SILVERMOON_LEDGER)

Commands:
  Task Creation (backlog only):
    create-task     --title <text> [--kind <k>] [--description <file|->] [--parent <id>] [--no-blocks-parent]
                    [--depends-on <id1,id2>] [--related <id1,id2>] [--tags <t1,t2>]

  Monotonic Tower Tightening:
    enable-stage    --task <id> --stage <s1,s2>
    add-approver    --task <id> --stage <stage> --approver <r1,r2>

  Consensus Transitions:
    propose-stage   --task <id> --stage <stage> --from <dir> [--summary <text>] [--ack-directives <seq>] [--manual]
    approve-stage   --task <id> --stage <stage> [--proposal <seq>] [--comment <file|->] [--ack-directives <seq>] [--manual]
    reject-stage    --task <id> --stage <stage> --reason <file|-> [--proposal <seq>] [--ack-directives <seq>] [--manual]

  Drafts & Context Notes (CAS):
    prepare-draft   --task <id> [--stage <stage>] [--draft-dir <dir>]
    read-context    --task <id>
    commit-context  --task <id> --from <draftDir> [--expected-cid <cid>] [--cleanup]
    cleanup-draft   --from <draftDir>

  Knowledge & Queries:
    prepare-wiki-draft [--draft-dir <dir>]
    update-wiki        --from <draftDir> --expected-cid <cid> [--summary <text>]
    list-tasks         [--kind <k>] [--parent <id>] [--status backlog|active|completed|closed] [--incomplete]
                       [--workspace <path>] [--tag <tag>] [--json]
    show-task          --task <id>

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
  const raw = getFlagString2(flags, "as") || process.env.SILVERMOON_ROLE || "";
  if (!raw.trim()) {
    throw new Error(
      "Missing worker role. Pass --as <role> or set SILVERMOON_ROLE."
    );
  }
  return validateRoleId(raw);
}
var DISPATCH_OVERRIDE_FLAGS = [
  "dispatch-id",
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
function formatTask(task) {
  return {
    id: task.id,
    title: task.title,
    kind: task.kind,
    tags: task.tags,
    description: task.description || "",
    status: task.status,
    closure: task.closure ?? null,
    parentId: task.parentId,
    blocksParent: task.blocksParent,
    dependsOn: task.dependsOn,
    relatedTo: task.relatedTo,
    workspace: task.workspace,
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
      contractRevision: s.contractRevision,
      approvalPolicyRevision: s.approvalPolicyRevision,
      currentProposalId: s.currentProposalId,
      currentConsensusId: s.currentConsensusId,
      proposals: s.proposals,
      reviews: s.reviews
    })) : []
  };
}
async function runWorkerCli(argv = process.argv.slice(2)) {
  const { command, flags } = parseArgs2(argv);
  if (!command || flags.help) {
    printHelp2();
    process.exit(0);
  }
  try {
    const textPlan = planTextInputs("worker", command, flags);
    const role = resolveWorkerRole(flags);
    const ledgerDir = resolveLedgerDir(flags.ledger, flags.project);
    const textInputs = await readTextInputs(textPlan);
    switch (command) {
      case "create-task": {
        const res = await createTask({
          ledgerDir,
          actor: role,
          isWorker: true,
          // forced backlog
          title: getFlagString2(flags, "title"),
          kind: getFlagString2(flags, "kind", "bug"),
          tags: getTaskTagList(flags, "tags"),
          description: textInputs.description ?? "",
          parentId: getFlagString2(flags, "parent"),
          blocksParent: !flags["no-blocks-parent"],
          dependsOn: getFlagArray(flags, "depends-on"),
          relatedTo: getFlagArray(flags, "related"),
          activate: false,
          dispatchPreconditions: readDispatchPreconditionsStrict(flags, {
            requireManual: false
          })
        });
        printOutput2(flags, { ok: true, ...res });
        break;
      }
      case "enable-stage": {
        const res = await configureTower({
          ledgerDir,
          actor: role,
          taskId: getFlagString2(flags, "task"),
          skip: [],
          enable: getFlagArray(flags, "stage"),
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
        const res = await setStageApprovers({
          ledgerDir,
          actor: role,
          taskId: getFlagString2(flags, "task"),
          stageId: getFlagString2(flags, "stage"),
          approvers: getFlagArray(flags, "approver"),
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
        const fromDir = getFlagString2(flags, "from");
        if (!fromDir) throw new Error("propose-stage requires --from <dir>.");
        const res = await proposeStage({
          ledgerDir,
          role,
          taskId: getFlagString2(flags, "task"),
          stageId: getFlagString2(flags, "stage"),
          fromDir,
          summary: getFlagString2(flags, "summary"),
          dispatchPreconditions: readDispatchPreconditionsStrict(flags),
          ackDirectiveSeq: getFlagInt2(flags, "ack-directives", null)
        });
        printOutput2(flags, { ok: true, ...res });
        break;
      }
      case "approve-stage": {
        const res = await approveStage({
          ledgerDir,
          actor: role,
          approver: role,
          taskId: getFlagString2(flags, "task"),
          stageId: getFlagString2(flags, "stage"),
          proposalId: getFlagInt2(flags, "proposal", null),
          comment: textInputs.comment ?? null,
          dispatchPreconditions: readDispatchPreconditionsStrict(flags),
          ackDirectiveSeq: getFlagInt2(flags, "ack-directives", null)
        });
        printOutput2(flags, { ok: true, ...res });
        break;
      }
      case "reject-stage": {
        const res = await rejectStage({
          ledgerDir,
          actor: role,
          approver: role,
          taskId: getFlagString2(flags, "task"),
          stageId: getFlagString2(flags, "stage"),
          proposalId: getFlagInt2(flags, "proposal", null),
          reason: textInputs.reason,
          dispatchPreconditions: readDispatchPreconditionsStrict(flags),
          ackDirectiveSeq: getFlagInt2(flags, "ack-directives", null)
        });
        printOutput2(flags, { ok: true, ...res });
        break;
      }
      case "prepare-draft": {
        const taskId = getFlagString2(flags, "task");
        if (!taskId) throw new Error("prepare-draft requires --task <id>.");
        const state = loadLedgerState2(ledgerDir);
        const task = state.tasks.get(String(taskId));
        if (!task) throw new Error(`Unknown task "${taskId}".`);
        const res = await prepareDraftDir({
          ledgerDir,
          task,
          role,
          stageId: getFlagString2(flags, "stage"),
          draftDir: getFlagString2(flags, "draft-dir")
        });
        printOutput2(flags, { ok: true, ...res });
        break;
      }
      case "read-context": {
        const taskId = getFlagString2(flags, "task");
        if (!taskId) throw new Error("read-context requires --task <id>.");
        const res = await readContextNote({ ledgerDir, taskId, role });
        printOutput2(flags, { ok: true, ...res });
        break;
      }
      case "commit-context": {
        const taskId = getFlagString2(flags, "task");
        const fromDir = getFlagString2(flags, "from");
        if (!taskId || !fromDir) {
          throw new Error(
            "commit-context requires --task <id> and --from <draftDir>."
          );
        }
        const expectedCid = flags["expected-cid"] !== void 0 ? getFlagString2(flags, "expected-cid") : void 0;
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
        const fromDir = getFlagString2(flags, "from");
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
          draftDir: getFlagString2(flags, "draft-dir")
        });
        printOutput2(flags, { ok: true, ...res });
        break;
      }
      case "update-wiki": {
        const res = await updateWiki({
          ledgerDir,
          actor: role,
          fromDir: getFlagString2(flags, "from"),
          expectedCid: getFlagString2(flags, "expected-cid"),
          summary: getFlagString2(flags, "summary")
        });
        printOutput2(flags, { ok: true, ...res });
        break;
      }
      case "list-tasks": {
        const state = loadLedgerState2(ledgerDir);
        const tasks = selectListedTasks(state.tasks.values(), flags).map(
          formatTask
        );
        printOutput2(flags, { ok: true, tasks });
        break;
      }
      case "show-task": {
        const taskId = getFlagString2(flags, "task");
        if (!taskId) throw new Error("show-task requires --task <id>.");
        const state = loadLedgerState2(ledgerDir);
        const task = state.tasks.get(String(taskId));
        if (!task) throw new Error(`Unknown task "${taskId}".`);
        printOutput2(flags, { ok: true, task: formatTask(task) });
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

// src/cli/silvermoon.mjs
var __dirname2 = dirname2(fileURLToPath2(import.meta.url));
var skillRoot2 = resolve2(__dirname2, "..");
function getPackageVersion() {
  const pkg = JSON.parse(readFileSync(join2(skillRoot2, "package.json"), "utf8"));
  return pkg.version || "0.0.0";
}
function printHelp3() {
  console.log(`Silvermoon Master CLI (Project Spirit)

Usage:
  silvermoon <command> [--ledger <path> | --project <slug>] [options]
  silvermoon run --ledger <path> --adapter <id> [options]
  silvermoon worker --as <role> --ledger <path> <worker-command> [options]
  silvermoon --version | -V
  (or via: node bin/silvermoon.mjs ...)

Top-Level Namespaces:
  run                 Deterministic dual-loop Runner scheduler (run \`silvermoon run --help\`)
  worker              Perspective-isolated Worker CLI (run \`silvermoon worker --help\`)

Master Commands:
  Project & Preset:
    init-project        --slug <slug> [--goal <file|->] [--ledger <path>]
    archive-project     --project <slug> [--out <path>] [--keep-source] [--json]
    restore-project     --from <archive-path> [--slug <new-slug>] [--json]
    import-preset       --preset <id-or-path> [--on-conflict fail|reuse|overwrite] [--rename old=new]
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
    set-soul            (--from <file|-> | --clear) [--json]
      Path:      $SILVERMOON_HOME/soul.md (default ~/.silvermoon/soul.md)
      Examples:  node bin/silvermoon.mjs set-soul --from examples/soul/silvermoon.md
                 node bin/silvermoon.mjs set-soul --from -
                 node bin/silvermoon.mjs set-soul --clear

  Templates:
    define-template     --from <dir> [--id <id>]
    list-templates
    show-template       --id <template>

  Preferences (Spirit collaboration only \u2014 not tone, Wiki, or workflow configuration):
    show-preferences    [--json]
    set-preferences     (--from <file|-> | --clear) [--json]
      $SILVERMOON_HOME/preferences.md (default ~/.silvermoon/preferences.md).
      Use templates for formal workflow rules. Workers cannot use these commands.

  Tasks & Workspace:
    create-task         --title <text> [--kind <k>] [--description <file|->] [--parent <id>] [--no-blocks-parent]
                        [--depends-on <id1,id2>] [--related <id1,id2>] [--template <id> | --tower <file-or-json>]
                        [--workspace-mode none|dir|git-worktree] [--workspace-path <path>] [--base-ref <ref>]
                        [--activate] [--reopen-parent] [--tags <t1,t2>]
    tag-task            --task <id> [--add <t1,t2>] [--remove <t3>]
    set-tower           --task <id> (--template <id> | --tower <file-or-json>)
    set-workspace       --task <id> --mode none|dir|git-worktree [--path <path>] [--base-ref <ref>]
    activate-task       --task <id> [--template <id> | --tower <file-or-json>]
                        [--workspace-mode ...] [--workspace-path ...] [--base-ref ...]
    deactivate-task     --task <id> [--reason <file|->]
    close-task          --task <id> --resolution <spec> --reason <file|->
    prune-worktrees     --task <id> [--dry-run] (stop the Runner first)
                        spec: resolved-in:<taskId> | duplicate-to:<taskId> | wont-fix | obsolete

  Tower Adjustments:
    configure-tower     --task <id> [--skip <s1,s2>] [--enable <s1,s2>] [--reopen]
    set-stage-approvers --task <id> --stage <stage> [--approvers <r1,r2> | --clear] [--reopen]
    insert-stage        --task <id> --stage-spec <file-or-json> [--before <stage> | --after <stage> | --index <n>] [--reopen]
    update-stage        --task <id> --stage <stage> --patch <file-or-json> [--reopen]

  User Gate Consensus:
    approve-stage       --task <id> --stage <stage> --proposal <seq> --confirmation <file|-> [--comment <file|->]
    reject-stage        --task <id> --stage <stage> --proposal <seq> --reason <file|-> [--confirmation <file|->]

  Knowledge & Queries:
    prepare-wiki-draft  [--draft-dir <dir>]
    update-wiki         --from <draftDir> --expected-cid <cid> [--summary <text>]
    list-tasks          [--kind <k>] [--parent <id>] [--status backlog|active|completed|closed] [--incomplete]
                        [--workspace <path>] [--tag <tag>] [--json]
    list-tags           [--json]
    show-task           --task <id>
    show-status         [--adapter <harness>] [--workspace <path>] [--tag <tag>] [--json]
    runner-status       [--json]

  Steering & Scheduling:
    doctor              [--adapter <id>] [--ledger <path> | --project <slug>] [--json]
    add-directive       --text <file|-> [--scope task|project] [--task <id>] [--role <role>]
    pause-runner        [--reason <file|->]
    resume-runner
    set-runner-concurrency --concurrency <n> [--json]  \u6301\u4E45\u5316\u9879\u76EE Runner \u5E76\u53D1\u76EE\u6807\uFF08\u4EC5 Master\uFF09
    next-action         --adapter <harness> [--max-rejections <n>]
    wait-event          [--tag <tag>] [--workspace <path>] [--task <id>]
                        [--on need-user,task-change,task-terminal,runner-stopped]
                        [--adapter <id>] [--after-seq <n>] [--timeout-ms <n>] [--json]

${RUNNER_CONCURRENCY_HELP}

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
    return JSON.parse(trimmed);
  }
  return JSON.parse(readFileSync(resolve2(trimmed), "utf8"));
}
function parseWorkspaceFlags(flags, prefix = "workspace-") {
  const mode = getFlagString3(flags, `${prefix}mode`, null);
  const wsPath = getFlagString3(flags, `${prefix}path`, null);
  const baseRef = getFlagString3(flags, `${prefix}base-ref`, null);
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
function getWaitOptions(flags, args) {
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
    if (args.length || Object.keys(flags).some((key) => !allowed.has(key))) {
      throw new Error("Invalid wait-event arguments. See silvermoon --help.");
    }
    const focus = parseTaskFocus(flags);
    const taskId = getStrictOptionalString(flags, "task");
    if (taskId !== void 0 && !isCanonicalTaskId(taskId)) {
      throw new Error("--task must be a canonical task ID.");
    }
    const on = (getStrictOptionalString(flags, "on") ?? "task-change").split(",").map((event) => event.trim().toLowerCase());
    if (on.some((event) => !WAIT_REASONS.includes(event))) {
      throw new Error(`--on accepts only: ${WAIT_REASONS.join(", ")}.`);
    }
    const integer = (key) => {
      const raw = getStrictOptionalString(flags, key);
      if (raw === void 0) return void 0;
      if (!/^[0-9]+$/.test(raw) || !Number.isSafeInteger(Number(raw))) {
        throw new Error(`--${key} must be a non-negative safe integer.`);
      }
      return Number(raw);
    };
    const adapterId = getStrictOptionalString(flags, "adapter");
    const afterSeq = integer("after-seq");
    const timeoutMs = integer("timeout-ms") ?? 0;
    getStrictBoolFlag(flags, "json");
    return { focus, taskId, on, adapterId, afterSeq, timeoutMs };
  } catch (error) {
    throw Object.assign(error, { code: "INVALID_ARGUMENT" });
  }
}
async function runPreferencesCli(command, args) {
  let flags;
  const writing = command === "set-preferences";
  try {
    if (process.env.SILVERMOON_ROLE !== void 0) {
      throw preferencesError(
        command,
        "WORKER_FORBIDDEN",
        "Use a Spirit session, not a Worker."
      );
    }
    let plan;
    try {
      const { values, tokens } = parseStrictArgs({
        args,
        tokens: true,
        options: {
          json: { type: "boolean" },
          ...writing ? {
            from: { type: "string" },
            clear: { type: "boolean" }
          } : {}
        }
      });
      flags = values;
      const keys = /* @__PURE__ */ new Set();
      for (const token of tokens) {
        if (token.kind !== "option" || keys.has(token.name)) throw new Error();
        keys.add(token.name);
      }
      plan = planTextInputs2("master", command, flags);
      if (writing && Boolean(flags.clear) === plan.length > 0)
        throw new Error();
    } catch {
      throw preferencesError(
        command,
        "INVALID_OPTIONS",
        writing ? "Specify either --from <file|-> or --clear, optionally with --json." : "Only --json is supported."
      );
    }
    if (!writing) {
      const result = resolvePreferences();
      printOutput3(
        flags,
        { ok: true, ...result },
        ({ present, active, effective }) => `Preferences: ${active ? "present (active)" : present ? "present (empty)" : "absent"}${active ? `

${effective}` : ""}`
      );
      return;
    }
    const update = preparePreferencesUpdate({ clear: flags.clear });
    let text;
    try {
      text = (await readTextInputs2(plan)).from;
    } catch (error) {
      const code = error?.code === "INVALID_UTF8" ? "INVALID_UTF8" : "INPUT_FAILED";
      throw preferencesError(
        command,
        code,
        "Supply readable UTF-8 from a regular file or stdin via --from."
      );
    }
    printOutput3(
      flags,
      { ok: true, ...update(text) },
      ({ cleared }) => cleared ? "Preferences cleared." : "Preferences saved."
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
function formatTaskSummary(task) {
  return {
    id: task.id,
    title: task.title,
    kind: task.kind,
    tags: task.tags,
    description: task.description || "",
    status: task.status,
    closure: task.closure ?? null,
    parentId: task.parentId,
    blocksParent: task.blocksParent,
    dependsOn: task.dependsOn,
    relatedTo: task.relatedTo,
    workspace: task.workspace,
    workspaceRevision: task.workspaceRevision,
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
      contractRevision: s.contractRevision,
      approvalPolicyRevision: s.approvalPolicyRevision,
      currentProposalId: s.currentProposalId,
      currentConsensusId: s.currentConsensusId,
      consensusPolicyRevision: s.consensusPolicyRevision,
      proposals: s.proposals,
      reviews: s.reviews
    })) : []
  };
}
function validateSoulOptions(command, args, flags, textPlan) {
  const isSet = command === "set-soul";
  const allowed = isSet ? ["from", "clear", "json"] : ["json"];
  for (const key of Object.keys(flags)) {
    if (!allowed.includes(key)) {
      throw new Error(`${command}: unsupported option --${key}.`);
    }
  }
  if (args.length > 0) {
    throw new Error(`${command}: unexpected argument "${args[0]}".`);
  }
  getStrictBoolFlag(flags, "json");
  if (!isSet) return false;
  const clear = getStrictBoolFlag(flags, "clear");
  if (clear === textPlan.some(({ key }) => key === "from")) {
    throw new Error(
      "set-soul: specify exactly one of --from <file|-> or --clear."
    );
  }
  return clear;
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
  getStrictOptionalString(flags, "ledger");
  getStrictOptionalString(flags, "project");
  const taskId = getStrictOptionalString(flags, "task");
  if (!isCanonicalTaskId(taskId)) {
    throw new Error(
      "close-task requires --task <id> with a positive decimal task ID."
    );
  }
  const resolution = getStrictOptionalString(flags, "resolution");
  parseTaskResolution(resolution);
  return { taskId, resolution };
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
  if (rawArgv[0] === "--version" || rawArgv[0] === "-V") {
    console.log(getPackageVersion());
    process.exit(0);
  }
  if (rawArgv[0] === "run") {
    await runRunnerCli(rawArgv.slice(1));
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
  if (rawArgv[0] === "show-preferences" || rawArgv[0] === "set-preferences") {
    await runPreferencesCli(rawArgv[0], rawArgv.slice(1));
    return;
  }
  const { command, args, flags } = parseArgs3(rawArgv);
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
  if (!command || flags.help) {
    printHelp3();
    process.exit(0);
  }
  try {
    const closeTaskOptions = command === "close-task" ? validateCloseTaskOptions(flags, args) : null;
    const textPlan = planTextInputs2("master", command, flags);
    const clearSoul = (command === "show-soul" || command === "set-soul") && validateSoulOptions(command, args, flags, textPlan);
    const textInputs = await readTextInputs2(textPlan);
    switch (command) {
      case "init-project": {
        const name = getStrictOptionalString(flags, "slug") ?? getStrictOptionalString(flags, "project");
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
        const presetRef = getFlagString3(flags, "preset");
        if (!presetRef)
          throw new Error("import-preset requires --preset <id-or-path>.");
        const onConflict = getFlagString3(flags, "on-conflict", "fail");
        const renames = getFlagArray2(flags, "rename");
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
        const outputDir = getFlagString3(flags, "out");
        if (!outputDir) throw new Error("export-preset requires --out <dir>.");
        const res = await exportPreset({
          ledgerDir,
          outputDir,
          id: getFlagString3(flags, "id"),
          title: getFlagString3(flags, "title"),
          description: textInputs.description ?? "",
          defaultTemplate: getFlagString3(flags, "default-template"),
          defaultTaskKind: getFlagString3(flags, "default-task-kind", "task")
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "show-soul": {
        const res = resolveSoul();
        printOutput3(flags, { ok: true, ...res }, formatSoulHuman);
        break;
      }
      case "set-soul": {
        const res = setSoul(
          clearSoul ? { clear: true } : { text: textInputs.from }
        );
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "define-role": {
        const ledgerDir = getLedger(flags);
        const fromDir = getFlagString3(flags, "from");
        if (!fromDir) throw new Error("define-role requires --from <dir>.");
        const res = await defineRole({
          ledgerDir,
          fromDir,
          id: getFlagString3(flags, "id"),
          title: getFlagString3(flags, "title"),
          summary: getFlagString3(flags, "summary"),
          modelProfile: getFlagString3(flags, "model-profile")
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "retire-role": {
        const ledgerDir = getLedger(flags);
        const id = getFlagString3(flags, "id") || getFlagString3(flags, "role");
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
        const id = getFlagString3(flags, "id") || getFlagString3(flags, "role");
        if (!id) throw new Error("show-role requires --id <role>.");
        const state = loadLedgerState3(ledgerDir);
        const role = state.roles.get(id);
        if (!role) throw new Error(`Unknown role "${id}".`);
        const objDir = await resolveObject(ledgerDir, role.cid);
        const content = readFileSync(join2(objDir, "index.md"), "utf8");
        printOutput3(flags, { ok: true, role, objectDir: objDir, content });
        break;
      }
      case "set-role-model": {
        const ledgerDir = getLedger(flags);
        const res = await setRoleModel({
          ledgerDir,
          harness: getFlagString3(flags, "harness") || getFlagString3(flags, "adapter"),
          role: getFlagString3(flags, "role"),
          model: getFlagString3(flags, "model"),
          reason: textInputs.reason ?? null
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "sync-role-models": {
        const ledgerDir = getLedger(flags);
        const harness = getFlagString3(flags, "harness") || getFlagString3(flags, "adapter");
        const res = await syncRoleModels({ ledgerDir, harness });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "list-role-models": {
        const ledgerDir = getLedger(flags);
        const state = loadLedgerState3(ledgerDir);
        const localConfig = readUserConfig();
        const filterHarness = getFlagString3(flags, "harness") || getFlagString3(flags, "adapter");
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
        const fromDir = getFlagString3(flags, "from");
        if (!fromDir) throw new Error("define-template requires --from <dir>.");
        const res = await defineTemplate({
          ledgerDir,
          fromDir,
          id: getFlagString3(flags, "id")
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
        const id = getFlagString3(flags, "id") || getFlagString3(flags, "template");
        if (!id) throw new Error("show-template requires --id <template>.");
        const state = loadLedgerState3(ledgerDir);
        const tpl = state.templates.get(id);
        if (!tpl) throw new Error(`Unknown template "${id}".`);
        const objDir = await resolveObject(ledgerDir, tpl.cid);
        printOutput3(flags, { ok: true, template: tpl, objectDir: objDir });
        break;
      }
      case "create-task": {
        const ledgerDir = getLedger(flags);
        const res = await createTask2({
          ledgerDir,
          actor: "silvermoon",
          isWorker: false,
          title: getFlagString3(flags, "title"),
          kind: getFlagString3(flags, "kind", "task"),
          tags: getTaskTagList2(flags, "tags"),
          description: textInputs.description ?? "",
          parentId: getFlagString3(flags, "parent"),
          blocksParent: !getFlagBool2(flags, "no-blocks-parent", false),
          dependsOn: getFlagArray2(flags, "depends-on"),
          relatedTo: getFlagArray2(flags, "related"),
          templateId: getFlagString3(flags, "template"),
          towerJson: readJsonArg(getFlagString3(flags, "tower")),
          workspace: parseWorkspaceFlags(flags, "workspace-"),
          activate: getFlagBool2(flags, "activate", false),
          reopenParent: getFlagBool2(flags, "reopen-parent", false)
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "set-tower": {
        const ledgerDir = getLedger(flags);
        const res = await setTower({
          ledgerDir,
          taskId: getFlagString3(flags, "task"),
          templateId: getFlagString3(flags, "template"),
          towerJson: readJsonArg(getFlagString3(flags, "tower"))
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "set-workspace": {
        const ledgerDir = getLedger(flags);
        const ws = {
          mode: getFlagString3(flags, "mode", "none"),
          ...getFlagString3(flags, "path") ? { path: getFlagString3(flags, "path") } : {},
          ...getFlagString3(flags, "base-ref") ? { baseRef: getFlagString3(flags, "base-ref") } : {}
        };
        const res = await setWorkspace({
          ledgerDir,
          taskId: getFlagString3(flags, "task"),
          workspace: ws
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "activate-task": {
        const ledgerDir = getLedger(flags);
        const res = await activateTask({
          ledgerDir,
          taskId: getFlagString3(flags, "task"),
          templateId: getFlagString3(flags, "template"),
          towerJson: readJsonArg(getFlagString3(flags, "tower")),
          workspace: parseWorkspaceFlags(flags, "workspace-")
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "deactivate-task": {
        const ledgerDir = getLedger(flags);
        const res = await deactivateTask({
          ledgerDir,
          taskId: getFlagString3(flags, "task"),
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
          taskId: getFlagString3(flags, "task"),
          skip: getFlagArray2(flags, "skip"),
          enable: getFlagArray2(flags, "enable"),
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
            "set-stage-approvers: --clear=false is not allowed; omit --clear and pass --approvers <r1,r2> instead."
          );
        }
        const hasApprovers = flags.approvers !== void 0;
        if (hasClear && hasApprovers) {
          throw new Error(
            "set-stage-approvers: specify either --approvers <r1,r2> or --clear, not both."
          );
        }
        if (!hasClear && !hasApprovers) {
          throw new Error(
            "set-stage-approvers requires either --approvers <r1,r2> or --clear."
          );
        }
        const approvers = hasClear ? [] : getFlagArray2(flags, "approvers");
        if (!hasClear && approvers.length === 0) {
          throw new Error(
            "set-stage-approvers: --approvers must be non-empty (use --clear to remove all approvers)."
          );
        }
        const res = await setStageApprovers2({
          ledgerDir,
          actor: "silvermoon",
          taskId: getFlagString3(flags, "task"),
          stageId: getFlagString3(flags, "stage"),
          approvers,
          addOnly: false,
          reopen: getFlagBool2(flags, "reopen", false)
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "insert-stage": {
        const ledgerDir = getLedger(flags);
        const specRaw = getFlagString3(flags, "stage-spec");
        if (!specRaw)
          throw new Error("insert-stage requires --stage-spec <file-or-json>.");
        const res = await insertStage({
          ledgerDir,
          taskId: getFlagString3(flags, "task"),
          stageSpec: readJsonArg(specRaw),
          beforeStageId: getFlagString3(flags, "before"),
          afterStageId: getFlagString3(flags, "after"),
          index: getFlagInt3(flags, "index", null),
          reopen: getFlagBool2(flags, "reopen", false)
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "update-stage": {
        const ledgerDir = getLedger(flags);
        const patchRaw = getFlagString3(flags, "patch");
        if (!patchRaw)
          throw new Error("update-stage requires --patch <file-or-json>.");
        const res = await updateStage({
          ledgerDir,
          taskId: getFlagString3(flags, "task"),
          stageId: getFlagString3(flags, "stage"),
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
          taskId: getFlagString3(flags, "task"),
          stageId: getFlagString3(flags, "stage"),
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
          taskId: getFlagString3(flags, "task"),
          stageId: getFlagString3(flags, "stage"),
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
          draftDir: getFlagString3(flags, "draft-dir")
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "update-wiki": {
        const ledgerDir = getLedger(flags);
        const res = await updateWiki2({
          ledgerDir,
          actor: "silvermoon",
          fromDir: getFlagString3(flags, "from"),
          expectedCid: getFlagString3(flags, "expected-cid"),
          summary: getFlagString3(flags, "summary")
        });
        printOutput3(flags, { ok: true, ...res });
        break;
      }
      case "list-tasks": {
        const ledgerDir = getLedger(flags);
        const state = loadLedgerState3(ledgerDir);
        const tasks = selectListedTasks2(state.tasks.values(), flags).map(
          formatTaskSummary
        );
        printOutput3(flags, { ok: true, tasks });
        break;
      }
      case "tag-task": {
        const ledgerDir = getLedger(flags);
        const res = await tagTask({
          ledgerDir,
          taskId: getStrictOptionalString(flags, "task"),
          add: getTaskTagList2(flags, "add"),
          remove: getTaskTagList2(flags, "remove")
        });
        printOutput3(flags, res);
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
        const runner = inspectRunner2(ledgerDir, state.runner);
        printOutput3(flags, { ok: true, runner }, formatRunnerStatus);
        break;
      }
      case "show-task": {
        const ledgerDir = getLedger(flags);
        const taskId = getFlagString3(flags, "task");
        if (!taskId) throw new Error("show-task requires --task <id>.");
        const state = loadLedgerState3(ledgerDir);
        const task = state.tasks.get(String(taskId));
        if (!task) throw new Error(`Unknown task "${taskId}".`);
        printOutput3(flags, { ok: true, task: formatTaskSummary(task) });
        break;
      }
      case "show-status": {
        const focus = parseTaskFocus(flags);
        const storage = getStorage(flags);
        const ledgerDir = requireLedger2(storage);
        const state = loadLedgerState3(ledgerDir);
        const adapter = getFlagString3(flags, "adapter");
        const next = await computeNextAction2(state, {
          ledgerDir,
          storage,
          adapter,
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
          tags: t.tags,
          status: t.status,
          parentId: t.parentId,
          blocksParent: t.blocksParent,
          hasTower: Boolean(t.tower)
        }));
        printOutput3(flags, {
          ok: true,
          project: state.project,
          latestSeq: state.latestSeq,
          wiki: state.wiki,
          runner: inspectRunner2(ledgerDir, state.runner),
          rolesCount: state.roles.size,
          roles,
          templatesCount: state.templates.size,
          tasks,
          ...statusTaskView(next, tasks, Boolean(focus.tag || focus.workspace))
        });
        break;
      }
      case "doctor": {
        if (flags.ledger !== void 0 && flags.project !== void 0) {
          throw new Error(
            "Specify either --ledger <path> or --project <slug>, not both."
          );
        }
        const adapter = getFlagString3(flags, "adapter");
        const report = runDoctor2({ adapter, storage: getStorage(flags) });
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
          taskId: getStrictOptionalString(flags, "task") ?? null,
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
          scope: getFlagString3(flags, "scope", "task"),
          taskId: getFlagString3(flags, "task"),
          role: getFlagString3(flags, "role"),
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
        const adapter = getFlagString3(flags, "adapter") || process.env.SILVERMOON_ADAPTER || null;
        const maxRejections = getFlagInt3(flags, "max-rejections", 3);
        const state = loadLedgerState3(ledgerDir);
        const next = await computeNextAction2(state, {
          ledgerDir,
          storage,
          adapter,
          skillRoot: skillRoot2,
          maxRejections
        });
        printOutput3(flags, { ok: true, ...next });
        break;
      }
      case "wait-event": {
        if (["tag", "workspace", "task", "on"].some(
          (key) => Object.hasOwn(flags, key)
        )) {
          const options = getWaitOptions(flags, args);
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
