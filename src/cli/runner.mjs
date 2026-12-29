import { dirname, join, resolve } from "node:path";
import { lstatSync, realpathSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { collectUsage } from "../adapter-usage.mjs";
import { normalizeUsage, premiumRequests } from "../usage.mjs";
import {
  attemptUsage,
  comparableTokens,
  differenceUsage,
} from "../runner-session-usage.mjs";
import { copilotSessionProfile } from "../../adapters/copilot-session.mjs";
import { startRunnerUsage } from "../runner-usage.mjs";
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
  withExclusiveLock,
} from "../lib/core.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const skillRoot = resolve(__dirname, "..");
const isInternalAction = (action) =>
  action === "check" || action === "mechanical-propose";

export const RUNNER_CONCURRENCY_HELP = `Runner 并发（1..9007199254740991 的十进制整数）：
  silvermoon set-runner-concurrency --project demo --concurrency 2 --json
  silvermoon run --project demo --adapter copilot
  silvermoon runner-status --project demo --json

仅 Master 可写入项目账本。已有 Runner 无需重启，调高即补槽，调低不打断在途 Worker；
设置不会启动或恢复 Runner。run 未传 --concurrency 时读账本设定，未设置则为 3。
显式值只覆盖本次启动的初始目标，不写账本；后续设置取代覆盖，无参重启仍读账本。
runner-status 和 show-status 的 JSON 中，concurrency 是已采纳目标，activeWorkers 是已占槽数。
首次写入新设置前，先协调停写、备份账本并升级全部共享读写端及 Runner。`;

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
  --concurrency <n>        本次启动的初始并发目标（1..9007199254740991）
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
    directiveWatermarkSeq: pkt.directiveWatermarkSeq,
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
      diagnostic,
    };
  }
  const state = runner.paused ? "paused" : runner.status;
  return Object.assign(
    new Error(`Runner state is ${state}; operator verification required.`),
    { code: `RUNNER_${state.toUpperCase()}`, details: { runner } },
  );
}

function dispatchRetryIdentity(pkt) {
  try {
    const cwd = realpathSync.native(pkt.workspace?.cwd || pkt.ledgerDir);
    const note = lstatSync(pkt.contextPath, { throwIfNoEntry: false });
    return JSON.stringify([
      cwd,
      note && [note.dev, note.ino, note.size, note.mtimeMs, note.ctimeMs],
    ]);
  } catch {
    // An unverifiable environment disqualifies automatic replay.
    return null;
  }
}

async function observeContendedRunner(observe) {
  const deadline = performance.now() + 2_000;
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
        dispatches: [],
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

export async function runRunnerCli(
  argv = process.argv.slice(2),
  {
    onBeforeBatchLock,
    prepareWorkspace = resolveWorkspaceRuntime,
    proposerGithubToken,
  } = {},
) {
  const { flags } = parseArgs(argv);
  if (flags.help) {
    printHelp();
    process.exit(0);
  }

  try {
    const sessionPolicy = parseSessionPolicy(flags);
    const explicitConcurrency = getRunnerConcurrencyFlag(flags, {
      optional: true,
    });
    const storage = resolveStorage({
      ledgerOption: flags.ledger,
      projectSlug: flags.project,
    });
    const adapterId =
      getFlagString(flags, "adapter") || process.env.SILVERMOON_ADAPTER || "";

    const maxSteps = Math.max(1, getFlagInt(flags, "max-steps", 50));
    const maxRejections = getMaxRejectionsFlag(flags) ?? 3;
    const watchMode = Boolean(flags.watch);
    const dryRun = Boolean(flags["dry-run"]);
    const once = flags["if-not-running"] === true;
    if (flags["if-not-running"] !== undefined && (!once || dryRun)) {
      throw Object.assign(
        new Error(
          "--if-not-running must be used without a value and cannot be combined with --dry-run.",
        ),
        { code: "INVALID_ARGUMENT" },
      );
    }

    // Fail-fast read-only preflight before acquiring lease or dispatching workers
    const preflight = dryRun
      ? null
      : await runDoctorWithIpab({ adapter: adapterId, storage, runner: true });
    if (preflight && !preflight.ok) {
      const failedChecks = preflight.checks.filter(
        (c) => c.blocking && c.status === "fail",
      );
      if (flags.json) {
        console.error(
          JSON.stringify(
            {
              ok: false,
              code: "PREFLIGHT_FAILED",
              exitCode: preflight.exitCode,
              preflight,
            },
            null,
            2,
          ),
        );
      } else {
        console.error("[PREFLIGHT_FAILED] Runner preflight check failed:");
        console.error(
          formatDoctorHuman({ ...preflight, checks: failedChecks }),
        );
      }
      process.exit(preflight.exitCode);
    }
    const storageWarnings =
      preflight?.checks.filter(
        (check) => check.status === "warn" && check.id.startsWith("paths."),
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
            "This ledger uses legacy waits. Stop writers and run migrate-dependencies --dry-run first.",
          ),
          { code: "WAIT_MIGRATION_REQUIRED" },
        );
      }
    };
    assertWaitModel(loadLedgerState(ledgerDir));
    const adapterInfo = resolveAdapter(adapterId, {
      skillRoot,
      userConfig: storage.config,
    });
    const planOptions = {
      ledgerDir,
      storage,
      adapter: adapterInfo.id,
      adapterInfo,
      skillRoot,
      maxRejections,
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
          args: adapterInfo.args,
        },
        nextAction: next,
      });
      return;
    }

    const runnerLockPath = join(ledgerDir, RUNNER_LOCK_FILENAME);
    const { check } = guardProjectAccess(ledgerDir);
    const observe = () => {
      check();
      const runner = inspectRunner(
        ledgerDir,
        loadLedgerState(ledgerDir).runner,
      );
      check();
      return runner;
    };

    let target;
    let seenSettingSeq;
    const summary = await withExclusiveLock(
      runnerLockPath,
      async ({ ownerToken, publishRunnerMetrics, publishExecutions }) => {
        if (
          lstatSync(join(ledgerDir, OBJECT_VIEW_JOURNAL), {
            throwIfNoEntry: false,
          })
        )
          await repairObjectViews(ledgerDir);
        const sessions = openRunnerSessions({
          ledgerDir,
          storage,
          state: loadLedgerState(ledgerDir),
          policy: sessionPolicy,
        });
        const profile =
          adapterInfo.source === "builtin" && adapterInfo.id === "copilot"
            ? copilotSessionProfile()
            : adapterInfo.sessionProtocol === 1
              ? [
                  1,
                  adapterInfo.id,
                  adapterInfo.executable,
                  adapterInfo.args,
                  adapterInfo.configPath,
                ]
              : null;
        const telemetry = startRunnerUsage(
          ledgerDir,
          adapterInfo.id,
          process.env.IPAB_EVAL_RUN_ID,
        );
        const dispatches = [];
        const reportedNeedUserKeys = new Set();
        let needUserItems;
        const failures = new Map();
        const launchedIds = new Set();
        const inFlight = new Map();
        const executions = new Map();
        const endExecution = (dispatchId) => {
          if (executions.delete(dispatchId))
            publishExecutions([...executions.values()]);
        };
        const completed = [];
        const failureKey = (pkt) =>
          `${pkt.taskId}:${pkt.stageId}:${pkt.action}:${pkt.role}:${pkt.dispatchEpoch}`;
        const publish = () =>
          publishRunnerMetrics({
            concurrency: target,
            activeWorkers: inFlight.size,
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
                  action,
                });
                publishExecutions([...executions.values()]);
              },
              onEnded: () => endExecution(pkt.dispatchId),
            },
          ).then(
            (runRes) => enqueue(pkt.dispatchId, { runRes }),
            (error) => enqueue(pkt.dispatchId, { error }),
          );
        };
        const wait = async (seq) => {
          if (completed.length) return;
          if (seq === undefined) {
            await new Promise((resolve) => {
              wake = resolve;
            });
            wake = undefined;
            return;
          }
          const controller = new AbortController();
          wake = () => controller.abort();
          try {
            await waitForLedgerEvent(ledgerDir, seq, {
              signal: controller.signal,
            });
          } finally {
            wake = undefined;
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
                  "[CHECK_THREAD_RECOVERY] Check thread exit unconfirmed. Dispatch suspended; stop this Runner before retrying.",
                );
                await error.whenThreadExits;
              }
              if (isInternalAction(pkt.action)) {
                if (
                  pkt.action === "check" &&
                  pkt.workspace.mode === "git-worktree"
                )
                  clearWorktreeInUse(ledgerDir, pkt);
                if (error) throw error;
                dispatches[ordinal] = {
                  taskId: pkt.taskId,
                  stageId: pkt.stageId,
                  dispatchId,
                  action: pkt.action,
                  outcome: runRes.decision,
                };
                continue;
              }
              if (error) throw error;
              const { diagnostic, modelUsageReported, ...usage } = collectUsage(
                adapterInfo.id,
                runRes.stdout,
                runRes.stderr,
                dispatchId,
                runRes.signal !== null ||
                  runRes.status !== 0 ||
                  runRes.error !== null,
                adapterInfo.source === "builtin",
              );
              const control = runRes.control ?? {};
              const resumeAttempted = Boolean(claim.sessionId);
              const resumed =
                resumeAttempted &&
                attempts.length === 0 &&
                Boolean(control.sessionId);
              const normalExit =
                runRes.status === 0 && !runRes.signal && !runRes.error;
              const noModelCall =
                control.beforeWork &&
                !normalExit &&
                runRes.exited &&
                !runRes.signal &&
                !runRes.error &&
                !modelUsageReported;
              if (control.beforeWork && modelUsageReported)
                console.warn(
                  "[SILVERMOON_RUNNER_SESSION:control] Usage contradicts the adapter's pre-work error.",
                );
              const nativeSession =
                adapterInfo.source === "builtin" &&
                adapterInfo.id === "copilot" &&
                profile;
              const currentFailure =
                control.failure ||
                (resumeAttempted && attempts.length === 0 && !resumed
                  ? "resume-failed"
                  : null);
              const part = noModelCall
                ? normalizeUsage(
                    {
                      input_tokens: 0,
                      output_tokens: 0,
                      cache_read_tokens: 0,
                      billing_units: 0,
                    },
                    {
                      source: "no-model-call",
                      billingUnit: nativeSession
                        ? premiumRequests
                        : usage.billingUnit,
                    },
                  )
                : nativeSession
                  ? resumeAttempted && attempts.length === 0
                    ? differenceUsage(claim.priorUsage, control.copilotUsage)
                    : normalizeUsage(control.copilotUsage?.usage, {
                        source: "copilot.current-turn",
                        billingUnit: premiumRequests,
                      })
                  : usage;
              attempts.push({
                index: attempts.length,
                outcome: currentFailure
                  ? "session-error"
                  : normalExit
                    ? "exited"
                    : "failed",
                reason: currentFailure,
                sessionReused: resumed,
                firstOutputMs: control.firstOutputMs ?? null,
                ...part,
              });
              if (control.invalid)
                console.warn(
                  "[SILVERMOON_RUNNER_SESSION:control] Invalid adapter session control.",
                );
              if (
                !fatalError &&
                !drainingForPause &&
                resumeAttempted &&
                attempts.length === 1 &&
                noModelCall &&
                control.failure &&
                !diagnostic.stale &&
                !diagnostic.blocked
              ) {
                const ledgerLock = getLedgerLockPath(ledgerDir);
                let retryRelease;
                const gatedRetry = pkt.checkFinishedSeq !== undefined;
                const verifyRetry = async (prepareOnly = false) => {
                  const state = loadLedgerState(ledgerDir);
                  if (
                    !canRetryWorkerDispatch(ledgerDir, state, preconditions) ||
                    flight.retryIdentity === null ||
                    flight.retryIdentity !== dispatchRetryIdentity(pkt) ||
                    (pkt.objectPathsExpireAt &&
                      Date.parse(pkt.objectPathsExpireAt) <= Date.now())
                  )
                    return false;
                  const workspace = await resolveWorkspaceRuntime(
                    ledgerDir,
                    state.tasks.get(pkt.taskId),
                    {
                      storage,
                      projectSlug: state.project.slug,
                    },
                  );
                  if (
                    workspace.cwd !== pkt.workspace.cwd ||
                    workspace.resourceLockKey !== pkt.workspace.resourceLockKey
                  )
                    return false;
                  if (prepareOnly) return true;
                  if (
                    gatedRetry &&
                    (!retryRelease ||
                      retryRelease.deadline <= performance.now())
                  )
                    return false;
                  launch(flight, { v: 1, mode: "new" });
                  return true;
                };
                try {
                  if (
                    !gatedRetry ||
                    (await withExclusiveLock(ledgerLock, () =>
                      verifyRetry(true),
                    ))
                  ) {
                    if (gatedRetry)
                      retryRelease = await authorizeCheckRelease(ledgerDir, {
                        ...pkt,
                        dispatchPreconditions: preconditions,
                      });
                    retrying = await withExclusiveLock(ledgerLock, () =>
                      verifyRetry(),
                    );
                  }
                } catch {
                  console.warn(
                    "[SILVERMOON_RUNNER_SESSION:retry] Cannot verify a safe retry.",
                  );
                }
                if (retrying) continue;
              }
              let classification = { outcome: null, matchedEvent: null };
              let record;
              const resetReason = attempts[0].reason ?? claim.reason;
              const combined = attemptUsage(
                attempts.map(({ usage, state, source, billingUnit }) => ({
                  usage,
                  state,
                  source,
                  billingUnit,
                })),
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
                  },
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
                  firstOutputMs:
                    attempts.find((attempt) => attempt.firstOutputMs !== null)
                      ?.firstOutputMs ?? null,
                  dispatchStartSeq: preconditions.dispatchStartSeq,
                  launchConfirmed: flight.launchReceipt.recorded,
                  contextTelemetry: control.contextTelemetry ?? null,
                  comparable: comparableTokens(
                    combined,
                    nativeSession ? true : undefined,
                  ),
                });
              }
              claim.finish?.({
                sessionId:
                  classification.outcome === "completed" &&
                  normalExit &&
                  !currentFailure
                    ? control.sessionId
                    : null,
                contextTelemetry: control.contextTelemetry,
                matchedEvent: classification.matchedEvent,
                failure:
                  currentFailure === "overflow"
                    ? "overflow"
                    : control.contextTelemetry?.compactedByHarness
                      ? "compacted"
                      : currentFailure,
                reused: resumed,
                copilotUsage: control.copilotUsage,
              });
              dispatches[ordinal] = {
                ...record,
                model: pkt.model,
                matchedEvent: classification.matchedEvent,
                error: runRes.error ? runRes.error.message : null,
              };
              if (
                classification.outcome === "failed" ||
                classification.outcome === "blocked"
              ) {
                failures.set(failureKey(pkt), getLatestSeq(ledgerDir));
              }
            } catch (error) {
              fatalError ??= error;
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
              new Set([...inFlight.values()].map(({ pkt }) => pkt.taskId)),
            );
            const setting = state.runner.concurrencySetting;
            if (setting && setting.seq > seenSettingSeq) {
              target = setting.value;
              seenSettingSeq = setting.seq;
              publish();
            }
            if (
              failures.size &&
              consumedSeq !== undefined &&
              state.latestSeq > consumedSeq
            ) {
              const externalChange = readEventsAfter(
                ledgerDir,
                consumedSeq,
              ).findLast(
                (event) =>
                  event.seq <= state.latestSeq &&
                  event.type !== "runner.concurrency.set" &&
                  !launchedIds.has(event.payload?.dispatchId),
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
            if (
              inFlight.size &&
              (drainingForPause || state.runner.paused || free <= 0)
            ) {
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
                    `[need-user:${item.reason}] ${item.reason === "andon" ? "Stage stopped; inspect local task status for evidence." : item.message}`,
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
              ({ action }) => action === "check",
            ).length;
            let gatedReview = false;
            const usedTasks = new Set(occupied.map((pkt) => pkt.taskId));
            const usedResourceKeys = new Set(
              occupied
                .map((pkt) => pkt.workspace?.resourceLockKey)
                .filter(Boolean),
            );

            for (const pkt of next.parallelizable || []) {
              if (batch.length >= free) break;
              if (pkt.action === "check" && checkJobs >= 2) continue;
              if (pkt.checkFinishedSeq !== undefined && gatedReview) continue;
              // Preserve the stall retry after the active work drains, without
              // consuming it just because a resize opened a slot mid-flight.
              if (inFlight.size && failures.has(failureKey(pkt))) continue;
              if (usedTasks.has(pkt.taskId)) continue;
              const resKey = pkt.workspace?.resourceLockKey || null;
              if (resKey && usedResourceKeys.has(resKey)) continue;

              usedTasks.add(pkt.taskId);
              if (resKey) usedResourceKeys.add(resKey);
              if (pkt.action === "check") checkJobs++;
              if (pkt.checkFinishedSeq !== undefined) gatedReview = true;
              batch.push(pkt);
            }

            if (!batch.length) {
              if (!inFlight.size) {
                if (next.kind === "done" || steps >= maxSteps) {
                  stopReason = next.kind === "done" ? "done" : "max-steps";
                  break;
                }
                stopReason =
                  next.kind === "paused"
                    ? "paused"
                    : next.reason || "need-user";
                if (!watchMode) break;
              }
              await wait(next.latestSeq);
              continue;
            }

            await executeComparisons(
              ledgerDir,
              batch.filter(({ action }) => !isInternalAction(action)),
            );
            if (onBeforeBatchLock)
              await onBeforeBatchLock(next.latestSeq, batch);
            if (getLatestSeq(ledgerDir) !== next.latestSeq) continue;

            const ledgerLock = getLedgerLockPath(ledgerDir);
            const batchIsCurrent = () =>
              getLatestSeq(ledgerDir) === next.latestSeq && !completed.length;
            const prepareBatch = async () => {
              if (!batchIsCurrent()) return false;
              const latest = loadLedgerState(ledgerDir);
              for (const pkt of batch) {
                const task = latest.tasks.get(pkt.taskId);
                if (
                  !task ||
                  task.status !== "active" ||
                  task.dispatchEpoch !== pkt.dispatchEpoch ||
                  task.workspaceRevision !== pkt.workspaceRevision ||
                  objectPathsExpired(pkt)
                )
                  return false;
                const workspace = await prepareWorkspace(ledgerDir, task, {
                  ensure: true,
                  storage,
                  projectSlug: latest.project.slug,
                });
                if (
                  workspace.cwd !== pkt.workspace.cwd ||
                  workspace.resourceLockKey !== pkt.workspace.resourceLockKey
                ) {
                  throw new Error(
                    `Planned workspace changed for task ${pkt.taskId}.`,
                  );
                }
                pkt.workspace = workspace;
              }
              return !completed.length;
            };
            const objectPathsExpired = (pkt) =>
              pkt.objectPathsExpireAt &&
              Date.parse(pkt.objectPathsExpireAt) <= Date.now();
            const gated = batch.find(
              (pkt) => pkt.checkFinishedSeq !== undefined,
            );
            let release;
            if (gated) {
              // Git and repository locks may outlast a fresh Trust observation.
              if (!(await withExclusiveLock(ledgerLock, prepareBatch)))
                continue;
              try {
                release = await authorizeCheckRelease(ledgerDir, gated);
              } catch (error) {
                if (
                  !["CHECK_AUTHORIZATION_LOST", "CHECK_EVENT_FENCE"].includes(
                    error.code,
                  )
                )
                  throw error;
                continue;
              }
            }
            const releaseExpired = () =>
              !release || release.deadline <= performance.now();
            const preconditions = batch.map((pkt) =>
              isInternalAction(pkt.action)
                ? null
                : dispatchPreconditions(pkt, next.latestSeq),
            );
            await withExclusiveLock(ledgerLock, async () => {
              if (gated) {
                if (
                  !batchIsCurrent() ||
                  batch.some(objectPathsExpired) ||
                  releaseExpired()
                )
                  return;
              } else if (!(await prepareBatch())) return;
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
                      ownerToken,
                    );
                  } catch (cleanupError) {
                    console.error(
                      `Failed to clear active dispatch for task ${pre.taskId}: ${cleanupError.message}`,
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
                      `Failed to clear worktree marker for task ${pkt.taskId}: ${cleanupError.message}`,
                    );
                    if (dispatchId) throw cleanupError;
                  }
                }
              };
              try {
                for (const pkt of batch) {
                  if (pkt.workspace.mode !== "git-worktree") continue;
                  // Landing reads immutable Git objects; its external writer
                  // is fenced separately and must be recoverable after a crash.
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
                  // Internal jobs transact after the batch releases its ledger lock.
                  setImmediate(() => {
                    const job =
                      pkt.action === "check"
                        ? runCheckJob(ledgerDir, pkt, ownerToken)
                        : runMechanicalJob(ledgerDir, pkt, ownerToken, {
                            githubToken: proposerGithubToken,
                          });
                    return job.then(
                      (runRes) => enqueue(dispatchId, { runRes }),
                      (error) => enqueue(dispatchId, { error }),
                    );
                  });
                  continue;
                }
                const startedAt = performance.now();
                const claim = sessions.claim(
                  pkt,
                  profile,
                  latest.tasks.get(pkt.taskId),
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
                  retryIdentity: claim.sessionId
                    ? dispatchRetryIdentity(pkt)
                    : null,
                };
                inFlight.set(dispatchId, flight);
                launchedIds.add(dispatchId);
                telemetry.reserve(1);
                const instrument =
                  profile &&
                  (sessionPolicy.mode !== "off" ||
                    adapterInfo.source === "builtin");
                launch(
                  flight,
                  claim.sessionId
                    ? {
                        v: 1,
                        mode: "resume",
                        sessionId: claim.sessionId,
                        delta: claim.delta,
                      }
                    : instrument
                      ? { v: 1, mode: "new" }
                      : null,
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
          ...(once && { outcome: "started" }),
          adapter: adapterInfo.id,
          stopReason,
          stepsExecuted: steps,
          dispatches,
          needUserItems,
          ...telemetry.close(),
          ...(storageWarnings.length > 0 && { storageWarnings }),
          reportedNeedUserCount: reportedNeedUserKeys.size,
        };
      },
      {
        timeoutMs: 2_000,
        validate: once
          ? () => {
              const runner = observe();
              if (runner.paused || runner.status !== "stopped") {
                throw runnerBlocked(
                  runner,
                  runner.status === "running"
                    ? "owner-mutex-mismatch"
                    : undefined,
                );
              }
            }
          : check,
        onContention: sessionPolicy.resetKey
          ? () => {
              throw runnerBlocked(
                observe(),
                "session-reset-requires-new-owner",
              );
            }
          : once
            ? () => observeContendedRunner(observe)
            : undefined,
        renewIntervalMs: 5_000,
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
            maxRejections,
          };
        },
      },
    );

    printOutput(flags, summary);
  } catch (err) {
    handleCliError(flags, err);
  }
}
