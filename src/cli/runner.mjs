import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
  BUILTIN_ADAPTER_NAMES,
  RUNNER_LOCK_FILENAME,
  assertLedgerInitialized,
  guardProjectAccess,
  clearWorktreeInUse,
  computeNextAction,
  executeComparisons,
  formatDoctorHuman,
  getFlagInt,
  getFlagString,
  getLedgerLockPath,
  getLatestSeq,
  handleCliError,
  inspectRunner,
  isConfirmedRunner,
  loadLedgerState,
  markWorktreeInUse,
  parseArgs,
  printOutput,
  readEventsAfter,
  resolveAdapter,
  requireLedger,
  resolveStorage,
  resolveWorkspaceRuntime,
  runDoctorWithIpab,
  startDispatch,
  waitForLedgerEvent,
  withExclusiveLock,
} from "../lib/core.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const skillRoot = resolve(__dirname, "..");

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
  --concurrency <n>        Max concurrent workers (default: 3)
  --watch                  Keep running on user gates, auto-resuming when ledger changes
  --max-steps <n>          Maximum dispatch steps before stopping (default: 50)
  --max-rejections <n>     Escalate after N rejections on a stage (default: 3)
  --dry-run                Print resolved adapter & next computed action without executing
  --if-not-running         Start once or report a healthy existing Runner (not with --dry-run)
  --json                   Output structured JSON summary
  -h, --help               Show this help message
`);
}

function classifyDispatchOutcome(pkt, eventsAfter, runResult) {
  const expectedTypes =
    pkt.action === "propose"
      ? new Set(["stage.proposed"])
      : new Set(["stage.approved", "stage.rejected"]);

  const matched = eventsAfter.find(
    (ev) =>
      expectedTypes.has(ev.type) &&
      ev.payload?.dispatchId === pkt.dispatchId &&
      String(ev.payload?.taskId) === String(pkt.taskId) &&
      ev.payload?.stageId === pkt.stageId,
  );
  if (matched) {
    return {
      outcome: "completed",
      matchedEvent: { seq: matched.seq, type: matched.type },
    };
  }

  const combinedErr = `${runResult.stderr}\n${runResult.stdout}`;
  if (
    combinedErr.includes("STALE_DISPATCH") ||
    eventsAfter.some(
      (ev) => ev.type === "task.closed" && ev.payload.taskId === pkt.taskId,
    )
  ) {
    return { outcome: "stale", matchedEvent: null };
  }
  if (
    combinedErr.includes("CHILDREN_INCOMPLETE") ||
    combinedErr.includes("CONFLICT")
  ) {
    return { outcome: "blocked", matchedEvent: null };
  }
  return { outcome: "failed", matchedEvent: null };
}

function runnerBlocked(runner, diagnostic) {
  if (diagnostic && !runner.paused) {
    runner = { ...runner, status: "unknown", running: null, diagnostic };
  }
  const state = runner.paused ? "paused" : runner.status;
  return Object.assign(
    new Error(`Runner state is ${state}; operator verification required.`),
    { code: `RUNNER_${state.toUpperCase()}`, details: { runner } },
  );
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

export async function runRunnerCli(argv = process.argv.slice(2)) {
  const { flags } = parseArgs(argv);
  if (flags.help) {
    printHelp();
    process.exit(0);
  }

  try {
    const storage = resolveStorage({
      ledgerOption: flags.ledger,
      projectSlug: flags.project,
    });
    const adapterId =
      getFlagString(flags, "adapter") || process.env.SILVERMOON_ADAPTER || "";

    const concurrency = Math.max(1, getFlagInt(flags, "concurrency", 3));
    const maxSteps = Math.max(1, getFlagInt(flags, "max-steps", 50));
    const maxRejections = Math.max(1, getFlagInt(flags, "max-rejections", 3));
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

    const summary = await withExclusiveLock(
      runnerLockPath,
      async () => {
        const dispatches = [];
        const reportedNeedUserKeys = new Set();
        const failedTaskIds = new Set();
        let steps = 0;
        let stopReason = "done";

        while (steps < maxSteps) {
          const state = loadLedgerState(ledgerDir);
          const next = await computeNextAction(state, planOptions);

          // Report new deduped need-user items
          for (const item of next.needUserItems || []) {
            if (!reportedNeedUserKeys.has(item.dedupKey)) {
              reportedNeedUserKeys.add(item.dedupKey);
              if (!flags.json) {
                console.log(`[need-user:${item.reason}] ${item.message}`);
              }
            }
          }

          if (next.kind === "done") {
            stopReason = "done";
            break;
          }
          if (next.kind === "paused") {
            stopReason = "paused";
            if (!watchMode) break;
            await waitForLedgerEvent(ledgerDir, next.latestSeq);
            continue;
          }

          // Filter out tasks that already failed in this run without intervening events
          const candidates = (next.parallelizable || []).filter(
            (pkt) =>
              !failedTaskIds.has(
                `${pkt.taskId}:${pkt.stageId}:${pkt.action}:${pkt.role}`,
              ),
          );

          if (candidates.length === 0) {
            stopReason = next.reason || "need-user";
            if (!watchMode) break;
            const prevSeq = getLatestSeq(ledgerDir);
            await waitForLedgerEvent(ledgerDir, prevSeq);
            failedTaskIds.clear();
            continue;
          }

          // Select up to `concurrency` non-conflicting packets (serialize same taskId and same dir resourceLockKey)
          const batch = [];
          const usedTasks = new Set();
          const usedResourceKeys = new Set();

          for (const pkt of candidates) {
            if (batch.length >= concurrency) break;
            if (steps + batch.length >= maxSteps) break;
            if (usedTasks.has(pkt.taskId)) continue;
            const resKey = pkt.workspace?.resourceLockKey || null;
            if (resKey && usedResourceKeys.has(resKey)) continue;

            usedTasks.add(pkt.taskId);
            if (resKey) usedResourceKeys.add(resKey);
            batch.push(pkt);
          }

          await executeComparisons(ledgerDir, batch);
          // Serialize the freshness check and process start, not the workers' execution.
          const launches = await withExclusiveLock(
            getLedgerLockPath(ledgerDir),
            async () => {
              if (getLatestSeq(ledgerDir) !== next.latestSeq) return null;
              const latest = loadLedgerState(ledgerDir);
              for (const pkt of batch) {
                const task = latest.tasks.get(pkt.taskId);
                if (
                  !task ||
                  task.status !== "active" ||
                  task.workspaceRevision !== pkt.workspaceRevision ||
                  (pkt.objectPathsExpireAt &&
                    Date.parse(pkt.objectPathsExpireAt) <= Date.now())
                )
                  return null;
                const workspace = await resolveWorkspaceRuntime(
                  ledgerDir,
                  task,
                  {
                    ensure: true,
                    storage,
                    projectSlug: latest.project.slug,
                  },
                );
                if (workspace.cwd !== pkt.workspace.cwd) {
                  throw new Error(
                    `Planned workspace changed for task ${pkt.taskId}.`,
                  );
                }
                pkt.workspace = workspace;
              }
              const marked = [];
              try {
                for (const pkt of batch) {
                  if (pkt.workspace.mode !== "git-worktree") continue;
                  markWorktreeInUse(ledgerDir, pkt);
                  marked.push(pkt);
                }
              } catch (err) {
                for (const pkt of marked) clearWorktreeInUse(ledgerDir, pkt);
                throw err;
              }
              return batch.map((pkt) =>
                startDispatch(adapterInfo, pkt, storage),
              );
            },
          );
          if (!launches) {
            failedTaskIds.clear();
            continue;
          }
          steps += batch.length;

          const results = await Promise.allSettled(
            batch.map(async (pkt, i) => {
              const runRes = await launches[i];
              if (pkt.workspace.mode === "git-worktree" && runRes.exited) {
                await withExclusiveLock(getLedgerLockPath(ledgerDir), () =>
                  clearWorktreeInUse(ledgerDir, pkt),
                );
              }
              const eventsAfter = readEventsAfter(ledgerDir, next.latestSeq);
              const classification = classifyDispatchOutcome(
                pkt,
                eventsAfter,
                runRes,
              );
              const record = {
                dispatchId: pkt.dispatchId,
                taskId: pkt.taskId,
                stageId: pkt.stageId,
                action: pkt.action,
                role: pkt.role,
                model: pkt.model,
                outcome: classification.outcome,
                matchedEvent: classification.matchedEvent,
                exitCode: runRes.status,
                error: runRes.error ? runRes.error.message : null,
              };
              if (
                classification.outcome === "failed" ||
                classification.outcome === "blocked"
              ) {
                failedTaskIds.add(
                  `${pkt.taskId}:${pkt.stageId}:${pkt.action}:${pkt.role}`,
                );
              }
              return record;
            }),
          );

          for (const result of results) {
            if (result.status === "rejected") throw result.reason;
            dispatches.push(result.value);
          }
        }

        if (steps >= maxSteps && stopReason === "done") {
          const finalState = loadLedgerState(ledgerDir);
          const finalNext = await computeNextAction(finalState, planOptions);
          if (finalNext.kind !== "done") {
            stopReason = "max-steps";
          }
        }

        return {
          ok: true,
          ...(once && { outcome: "started" }),
          adapter: adapterInfo.id,
          stopReason,
          stepsExecuted: steps,
          dispatches,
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
        onContention: once ? () => observeContendedRunner(observe) : undefined,
        leaseMs: 60_000,
        renewIntervalMs: 5_000,
        runnerInfo: { adapter: adapterInfo.id, concurrency },
      },
    );

    printOutput(flags, summary);
  } catch (err) {
    handleCliError(flags, err);
  }
}
