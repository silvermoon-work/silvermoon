#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  BUILTIN_ADAPTER_NAMES,
  computeNextAction,
  getUserConfigPath,
  parseArgs,
  readEvents,
  reduceEvents,
  resolveAdapter,
  resolveLedgerDir,
} from "../lib/core.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const skillRoot = resolve(__dirname, "..");

function printHelp() {
  console.log(`PMO Deterministic Runner (Dual-Loop Execution Engine)

Usage:
  node bin/runner.mjs --ledger <path> --adapter <name-or-cmd> [options]

Adapter Resolution Order:
  1. ~/.pmo/config.json "adapters.<name>" (user override or custom alias)
  2. Builtin official adapters: ${BUILTIN_ADAPTER_NAMES.join(", ")}
  3. Raw shell command (executed directly)

Options:
  --ledger <path>          Project ledger directory (or --project <slug> / PMO_LEDGER)
  --repo <path>            Target git repository path passed to adapter (PMO_REPO)
  --adapter <val>          Adapter alias (${BUILTIN_ADAPTER_NAMES.join("|")}|custom) or shell command
                           (also falls back to PMO_ADAPTER env var)
  --max-steps <n>          Maximum dispatch iterations before stopping (default: 50)
  --max-rejections <n>     Escalate after N rejections on a stage (default: 3)
  --dry-run                Print resolved adapter & next computed action without executing
  --json                   Print output and diagnostics as JSON
  -h, --help               Show this help message
`);
}

function buildTroubleshooting({
  adapterInfo,
  exitCode,
  spawnError,
  advanced,
  action,
}) {
  const hints = [];
  if (spawnError || exitCode === 127 || exitCode === 9009) {
    hints.push(
      `Adapter command failed to start (exit=${exitCode}${spawnError ? `, error=${spawnError}` : ""}). Verify the executable is installed and on PATH.`,
    );
  }
  if (adapterInfo.source === "user-config") {
    hints.push(
      `Adapter "${adapterInfo.requested}" came from user config (${adapterInfo.configPath} -> adapters.${adapterInfo.requested}). Check or fix that entry.`,
    );
  } else if (adapterInfo.source === "builtin") {
    hints.push(
      `Using builtin "${adapterInfo.requested}" adapter. You can override its command in ${adapterInfo.configPath} under "adapters.${adapterInfo.requested}".`,
    );
  } else {
    hints.push(
      `Adapter was executed as a raw shell command ("${adapterInfo.command}"). Check quoting, executable path, or register a named alias in ${adapterInfo.configPath}.`,
    );
  }
  if (exitCode === 0 && !advanced && action) {
    hints.push(
      `Adapter exited 0 without appending any ledger event. Ensure the "${action.role}" subagent called ${action.cliPath} to propose/approve/reject stage "${action.stage}".`,
    );
  }
  hints.push(
    `Run runner.mjs with --dry-run --json to inspect the resolved adapter and next dispatch packet.`,
  );
  return hints;
}

function main() {
  const { flags } = parseArgs(process.argv.slice(2));
  if (flags.help) {
    printHelp();
    return;
  }

  const ledgerDir = resolveLedgerDir(flags.ledger, flags.project);
  if (!existsSync(join(ledgerDir, "events.jsonl"))) {
    throw new Error(`Project ledger not initialized: ${ledgerDir}`);
  }

  const repoDir = flags.repo ? resolve(String(flags.repo)) : process.cwd();
  const rawAdapter =
    typeof flags.adapter === "string" && flags.adapter.trim()
      ? flags.adapter.trim()
      : (process.env.PMO_ADAPTER || "").trim();
  const dryRun = flags["dry-run"] === true;
  const maxSteps = flags["max-steps"]
    ? Number.parseInt(String(flags["max-steps"]), 10)
    : 50;
  const maxRejections = flags["max-rejections"]
    ? Number.parseInt(String(flags["max-rejections"]), 10)
    : 3;

  const adapterInfo =
    rawAdapter || !dryRun
      ? resolveAdapter(rawAdapter, { skillRoot })
      : {
          requested: null,
          command: null,
          source: "unset",
          configPath: getUserConfigPath(),
        };

  const history = [];

  for (let step = 1; step <= maxSteps; step += 1) {
    const eventsBefore = readEvents(ledgerDir);
    const stateBefore = reduceEvents(eventsBefore);
    const action = computeNextAction(stateBefore, {
      ledgerDir,
      maxRejections,
    });

    if (dryRun || action.kind !== "dispatch") {
      const summary = {
        status: action.kind,
        adapter: adapterInfo,
        stepsExecuted: history.length,
        action,
        history,
      };
      if (flags.json) {
        console.log(JSON.stringify(summary, null, 2));
      } else {
        console.log(
          `RUNNER_STOPPED: kind=${action.kind} steps=${history.length} seq=${action.latestSeq} adapter=${adapterInfo.requested || "(none)"} [${adapterInfo.source}]`,
        );
      }
      return;
    }

    const packet = {
      step,
      ledgerDir,
      repoDir,
      ...action,
    };

    const childEnv = {
      ...process.env,
      PMO_LEDGER: ledgerDir,
      PMO_REPO: repoDir,
      PMO_WORK_ITEM: String(action.workItemId),
      PMO_STAGE: String(action.stage),
      PMO_ROLE: String(action.role),
      PMO_ACTION: String(action.action),
      PMO_MODEL: String(action.model || ""),
      PMO_SKILL_PATH: String(action.skillPath || ""),
      PMO_CLI_PATH: String(action.cliPath || ""),
      PMO_CONTEXT_PATH: String(action.contextPath || ""),
    };

    const run = spawnSync(adapterInfo.command, {
      shell: true,
      input: JSON.stringify(packet),
      encoding: "utf8",
      env: childEnv,
    });

    const eventsAfter = readEvents(ledgerDir);
    const advanced = eventsAfter.length > eventsBefore.length;
    const spawnError = run.error ? run.error.message : null;
    const stepRecord = {
      step,
      workItemId: action.workItemId,
      stage: action.stage,
      role: action.role,
      action: action.action,
      model: action.model,
      exitCode: run.status,
      signal: run.signal || null,
      spawnError,
      eventsBefore: eventsBefore.length,
      eventsAfter: eventsAfter.length,
      advanced,
    };
    history.push(stepRecord);

    if (run.error || run.status !== 0 || !advanced) {
      const reason = run.error
        ? `Adapter spawn error: ${run.error.message}`
        : run.status !== 0
          ? `Adapter exited with code ${run.status}`
          : "Adapter finished without recording any ledger transition event";
      const troubleshooting = buildTroubleshooting({
        adapterInfo,
        exitCode: run.status,
        spawnError,
        advanced,
        action,
      });
      const summary = {
        status: "escalate",
        reason,
        adapter: adapterInfo,
        stepsExecuted: history.length,
        lastStep: stepRecord,
        stdoutTail: (run.stdout || "").trim().slice(-1000),
        stderrTail: (run.stderr || "").trim().slice(-1000),
        troubleshooting,
        history,
      };
      if (flags.json) {
        console.log(JSON.stringify(summary, null, 2));
      } else {
        console.error(
          [
            `RUNNER_ESCALATE: ${summary.reason}`,
            `  adapter:     ${adapterInfo.requested} (source=${adapterInfo.source})`,
            `  command:     ${adapterInfo.command}`,
            `  configPath:  ${adapterInfo.configPath}`,
            `  step:        wi=${action.workItemId} stage=${action.stage} role=${action.role} action=${action.action} exit=${run.status}`,
            summary.stderrTail ? `  stderr:\n${summary.stderrTail}` : null,
            "  troubleshooting:",
            ...troubleshooting.map((h) => `    - ${h}`),
          ]
            .filter(Boolean)
            .join("\n"),
        );
      }
      process.exitCode = 1;
      return;
    }
  }

  const finalSummary = {
    status: "max-steps-reached",
    adapter: adapterInfo,
    stepsExecuted: history.length,
    history,
  };
  if (flags.json) {
    console.log(JSON.stringify(finalSummary, null, 2));
  } else {
    console.log(`RUNNER_STOPPED: max-steps-reached (${history.length})`);
  }
}

try {
  main();
} catch (err) {
  const { flags } = parseArgs(process.argv.slice(2));
  const payload = {
    status: "startup-error",
    error: err.message,
    configPath: getUserConfigPath(),
    troubleshooting: [
      `Verify --ledger points to an initialized PMO project and --adapter is a valid alias (${BUILTIN_ADAPTER_NAMES.join(", ")}), user config entry, or shell command.`,
      `Inspect ${getUserConfigPath()} if custom adapters or models are configured.`,
    ],
  };
  if (flags.json) {
    console.error(JSON.stringify(payload, null, 2));
  } else {
    console.error(`RUNNER_STARTUP_ERROR: ${payload.error}`);
    for (const h of payload.troubleshooting) console.error(`  - ${h}`);
  }
  process.exit(1);
}
