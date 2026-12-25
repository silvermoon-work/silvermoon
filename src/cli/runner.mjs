import { spawn } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { collectUsage } from "../adapter-usage.mjs";
import { startRunnerUsage } from "../runner-usage.mjs";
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
    directiveWatermarkSeq: pkt.directiveWatermarkSeq,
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
    SILVERMOON_EXPECTED_UPSTREAM_CONSENSUS_ID:
      pkt.expectedUpstreamConsensusId === null
        ? "null"
        : String(pkt.expectedUpstreamConsensusId),
    SILVERMOON_EXPECTED_PROPOSAL_ID:
      pkt.expectedProposalId === null ? "null" : String(pkt.expectedProposalId),
    SILVERMOON_DIRECTIVE_WATERMARK_SEQ: String(pkt.directiveWatermarkSeq),
    SILVERMOON_DISPATCH_PRECONDITIONS: JSON.stringify(preconditions),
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
        stdio: ["pipe", "pipe", "pipe"],
      });
    } catch (err) {
      finish({
        status: null,
        signal: null,
        error: err,
        stdout,
        stderr,
        exited: true,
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
      stderr = stderr
        .split(/\r?\n/)
        .filter((line) => {
          if (!line.startsWith(ROLE_SKILL_DIAGNOSTIC_PREFIX)) return true;
          const issue = parseRoleSkillIssue(line);
          if (issue) console.warn(formatRoleSkillIssue(issue));
          return false;
        })
        .join("\n");
      finish({
        status: code,
        signal,
        error,
        stdout,
        stderr,
        exited: !child.pid || (signal === null && code !== null),
      });
    });

    try {
      child.stdin.end(JSON.stringify(pkt));
    } catch {
      // ignore EPIPE
    }
  });
}

function classifyDispatchOutcome(pkt, eventsAfter, diagnostic) {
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

  if (
    diagnostic.stale ||
    eventsAfter.some(
      (ev) => ev.type === "task.closed" && ev.payload.taskId === pkt.taskId,
    )
  ) {
    return { outcome: "stale", matchedEvent: null };
  }
  if (diagnostic.blocked) {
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
      : runDoctor({ adapter: adapterId, storage, runner: true });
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
        const telemetry = startRunnerUsage(
          ledgerDir,
          adapterInfo.id,
          process.env.IPAB_EVAL_RUN_ID,
        );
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
                  task.workspaceRevision !== pkt.workspaceRevision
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
              telemetry.reserve(batch.length);
              return batch.map((pkt) =>
                spawnAdapter(adapterInfo, pkt, buildChildEnv(pkt, storage)),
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
              const { diagnostic, ...usage } = collectUsage(
                adapterInfo.id,
                runRes.stdout,
                runRes.stderr,
                pkt.dispatchId,
                runRes.signal !== null ||
                  runRes.status !== 0 ||
                  runRes.error !== null,
                adapterInfo.source === "builtin",
              );
              let classification = { outcome: null, matchedEvent: null };
              let record;
              try {
                if (pkt.workspace.mode === "git-worktree" && runRes.exited) {
                  await withExclusiveLock(getLedgerLockPath(ledgerDir), () =>
                    clearWorktreeInUse(ledgerDir, pkt),
                  );
                }
                const eventsAfter = readEventsAfter(ledgerDir, next.latestSeq);
                classification = classifyDispatchOutcome(
                  pkt,
                  eventsAfter,
                  diagnostic,
                );
                if (
                  classification.outcome === "failed" ||
                  classification.outcome === "blocked"
                ) {
                  failedTaskIds.add(
                    `${pkt.taskId}:${pkt.stageId}:${pkt.action}:${pkt.role}`,
                  );
                }
              } finally {
                record = telemetry.record(steps - batch.length + i, {
                  dispatchId: pkt.dispatchId,
                  taskId: pkt.taskId,
                  stageId: pkt.stageId,
                  action: pkt.action,
                  role: pkt.role,
                  outcome: classification.outcome,
                  exitCode: runRes.status,
                  signal: runRes.signal,
                  ...usage,
                });
              }
              return {
                ...record,
                model: pkt.model,
                matchedEvent: classification.matchedEvent,
                error: runRes.error ? runRes.error.message : null,
              };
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
