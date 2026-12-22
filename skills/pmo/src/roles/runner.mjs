#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  computeNextAction,
  parseArgs,
  readEvents,
  reduceEvents,
  resolveLedgerDir,
} from "../lib/core.mjs";

function printHelp() {
  console.log(`PMO Deterministic Runner (Dual-Loop Execution Engine)

Usage:
  node bin/runner.mjs --ledger <path> --adapter "<command>" [options]

Options:
  --ledger <path>          Project ledger directory (or --project <slug> / PMO_LEDGER)
  --repo <path>            Target git repository path passed to adapter (PMO_REPO)
  --adapter <cmd>          Shell command invoked per dispatch step.
                           Receives the JSON dispatch packet on stdin and env vars:
                           PMO_LEDGER, PMO_REPO, PMO_WORK_ITEM, PMO_STAGE, PMO_ROLE,
                           PMO_ACTION, PMO_MODEL, PMO_SKILL_PATH, PMO_CLI_PATH, PMO_CONTEXT_PATH.
  --max-steps <n>          Maximum dispatch iterations before stopping (default: 50)
  --max-rejections <n>     Escalate after N rejections on a stage (default: 3)
  --dry-run                Print the next computed action without executing adapter
  --json                   Print final exit summary as JSON
  -h, --help               Show this help message
`);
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
  const adapterCmd =
    typeof flags.adapter === "string" ? flags.adapter.trim() : "";
  const dryRun = flags["dry-run"] === true;
  const maxSteps = flags["max-steps"]
    ? Number.parseInt(String(flags["max-steps"]), 10)
    : 50;
  const maxRejections = flags["max-rejections"]
    ? Number.parseInt(String(flags["max-rejections"]), 10)
    : 3;

  if (!dryRun && !adapterCmd) {
    throw new Error("Missing required --adapter <cmd> (or pass --dry-run).");
  }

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
        stepsExecuted: history.length,
        action,
        history,
      };
      if (flags.json) {
        console.log(JSON.stringify(summary, null, 2));
      } else {
        console.log(
          `RUNNER_STOPPED: kind=${action.kind} steps=${history.length} seq=${action.latestSeq}`,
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

    const run = spawnSync(adapterCmd, {
      shell: true,
      input: JSON.stringify(packet),
      encoding: "utf8",
      env: childEnv,
    });

    const eventsAfter = readEvents(ledgerDir);
    const advanced = eventsAfter.length > eventsBefore.length;
    const stepRecord = {
      step,
      workItemId: action.workItemId,
      stage: action.stage,
      role: action.role,
      action: action.action,
      exitCode: run.status,
      eventsBefore: eventsBefore.length,
      eventsAfter: eventsAfter.length,
      advanced,
    };
    history.push(stepRecord);

    if (run.status !== 0 || !advanced) {
      const summary = {
        status: "escalate",
        reason:
          run.status !== 0
            ? `Adapter exited with code ${run.status}`
            : "Adapter finished without recording any ledger transition event",
        stepsExecuted: history.length,
        lastStep: stepRecord,
        stderr: (run.stderr || "").trim().slice(0, 1000),
        history,
      };
      if (flags.json) {
        console.log(JSON.stringify(summary, null, 2));
      } else {
        console.error(`RUNNER_ESCALATE: ${summary.reason}`);
      }
      process.exitCode = 1;
      return;
    }
  }

  const finalSummary = {
    status: "max-steps-reached",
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
  console.error(`Error: ${err.message}`);
  process.exit(1);
}
