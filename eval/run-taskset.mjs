#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readEvents } from "../src/events.mjs";
import { measureStageConvergence } from "../src/stage-convergence.mjs";
import {
  aggregateUsage,
  groups,
  isRecord,
  metrics,
  usageView,
} from "../src/usage.mjs";
import { runDirectivePersistence } from "./scenarios/silvermoon-directive-persistence-v1/setup.mjs";
import {
  batchUsage,
  findUsageLedger,
  masterUsage,
  readWorkerUsage,
  reconcileWorkers,
  sessionMetrics,
  usageCell,
} from "./usage-report.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const evalRoot = __dirname;
const ipabEvalRoot = process.env.IPAB_EVAL_ROOT
  ? resolve(process.env.IPAB_EVAL_ROOT)
  : resolve(evalRoot, "..", "..", "ipab-incubator", "bundles", "ipab-eval");
const ipabEvalCli = join(ipabEvalRoot, "dist", "cli.mjs");
const imageDir = join(ipabEvalRoot, "images", "copilot-base");
const overlayDir = join(evalRoot, "overlay-silvermoon");
const persistenceId = "silvermoon-directive-persistence-v1";

const ALL_SCENARIOS = [
  "silvermoon-custom-tower-v1",
  "silvermoon-software-preset-v1",
  "silvermoon-dynamic-steering-v1",
  "silvermoon-doctor-and-recovery-v1",
  "silvermoon-bootstrap-and-upgrade-v1",
  persistenceId,
];

function parseCliArgs(argv) {
  let adapter = "mock";
  let outDir = null;
  let only = null;
  let model = null;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--adapter") adapter = argv[++i] || "mock";
    else if (a === "--model") model = argv[++i] || null;
    else if (a === "--out") outDir = argv[++i] || null;
    else if (a === "--only") {
      only = (argv[++i] || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (a === "--help" || a === "-h") {
      console.log(
        "Usage: node eval/run-taskset.mjs --adapter mock|copilot --out <dir> [--only <id1,id2>] [--model <id>]",
      );
      process.exit(0);
    }
  }
  if (adapter !== "mock" && adapter !== "copilot") {
    console.error(
      `Invalid --adapter "${adapter}". Expected "mock" or "copilot".`,
    );
    process.exit(2);
  }
  if (!outDir) {
    console.error("Missing required --out <dir>.");
    process.exit(2);
  }
  return { adapter, outDir: resolve(outDir), only, model };
}

function readArtifact(path, diagnostics, label) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    diagnostics.push(
      `${label}-${error.code === "ENOENT" ? "missing" : "unreadable"}`,
    );
    return null;
  }
}

function validScoreDetails(score) {
  const hasId = (row) =>
    isRecord(row) && typeof row.id === "string" && row.id.length > 0;
  return (
    Number.isSafeInteger(score.gatePassCount) &&
    Number.isSafeInteger(score.gateTotalCount) &&
    score.gatePassCount >= 0 &&
    score.gatePassCount <= score.gateTotalCount &&
    Array.isArray(score.hardGates) &&
    score.hardGates.every(
      (gate) =>
        hasId(gate) &&
        typeof gate.passed === "boolean" &&
        typeof gate.reason === "string",
    ) &&
    Array.isArray(score.dimensions) &&
    score.dimensions.every(
      (dim) =>
        hasId(dim) &&
        ["rating", "number", "boolean"].includes(dim.type) &&
        (dim.value === null ||
          (dim.type === "rating"
            ? Number.isInteger(dim.value) && dim.value >= 1 && dim.value <= 5
            : dim.type === "number"
              ? Number.isFinite(dim.value)
              : typeof dim.value === "boolean")),
    )
  );
}

async function main() {
  const { adapter, outDir, only, model } = parseCliArgs(process.argv.slice(2));
  const selected = only
    ? ALL_SCENARIOS.filter((id) => only.includes(id))
    : ALL_SCENARIOS.filter((id) => id !== persistenceId);
  if (selected.length === 0) {
    console.error(
      `No matching scenarios. Available: ${ALL_SCENARIOS.join(", ")}`,
    );
    process.exit(2);
  }
  if (
    (selected.includes(persistenceId) &&
      (adapter !== "copilot" || !model || model === "auto")) ||
    (model && (selected.length !== 1 || selected[0] !== persistenceId))
  ) {
    console.error(
      `Select --only ${persistenceId} with --adapter copilot and a fixed --model.`,
    );
    process.exit(2);
  }

  mkdirSync(outDir, { recursive: true });
  const lockPath = join(outDir, ".silvermoon-taskset.lock");
  let lock;
  try {
    lock = openSync(lockPath, "wx");
  } catch (error) {
    if (error.code === "EEXIST")
      throw new Error(`Taskset output is locked: ${outDir}`, { cause: error });
    throw error;
  }
  try {
    return await runTaskset(adapter, outDir, selected, model);
  } finally {
    closeSync(lock);
    unlinkSync(lockPath);
  }
}

async function runTaskset(adapter, outDir, selected, model) {
  const syncRes = spawnSync(
    process.execPath,
    [join(evalRoot, "sync-overlay.mjs")],
    {
      stdio: "inherit",
    },
  );
  if (syncRes.error) throw syncRes.error;
  if (syncRes.status !== 0) return syncRes.status ?? 1;

  const results = [];

  for (const id of selected) {
    const scenarioDir = join(evalRoot, "scenarios", id);
    const graderDir = join(evalRoot, "graders", id);
    const runOut = join(outDir, `${id}-run`);
    const scoreOut = join(outDir, `${id}-score`);
    console.log(`\n=== [${adapter}] Running ${id} ===`);
    const t0 = Date.now();
    if (id === persistenceId) {
      const result = await runDirectivePersistence({
        overlayDir,
        runOut,
        scoreOut,
        model,
      });
      results.push({
        ...result,
        scenario: id,
        adapter,
        ratings: {},
        elapsedSec: Number(((Date.now() - t0) / 1000).toFixed(1)),
        runDir: runOut,
        scoreDir: scoreOut,
        usage: usageView(aggregateUsage([]), aggregateUsage([], null)),
        usageDiagnostics: ["isolated-worker-usage-unavailable"],
        usageSourceIds: { evalRunId: null, runnerRunIds: [] },
      });
      continue;
    }
    rmSync(runOut, { recursive: true, force: true });
    rmSync(scoreOut, { recursive: true, force: true });
    const runRes = spawnSync(
      process.execPath,
      [
        ipabEvalCli,
        "run",
        "--image",
        imageDir,
        "--overlay",
        overlayDir,
        "--scenario",
        scenarioDir,
        "--adapter",
        adapter,
        "--out",
        runOut,
        "--json",
      ],
      {
        cwd: evalRoot,
        stdio: ["ignore", "pipe", "inherit"],
        encoding: "utf8",
        env: process.env,
      },
    );

    const usageDiagnostics = [];
    if (runRes.error)
      usageDiagnostics.push(`run-command:${runRes.error.code ?? "failed"}`);
    const run = readArtifact(join(runOut, "run.json"), usageDiagnostics, "run");
    const attributed =
      run?.schema === "ipab-eval/run@1" &&
      run.scenario?.name === id &&
      run.adapter === adapter &&
      typeof run.runId === "string" &&
      run.runId.length > 0 &&
      run.runId.length <= 256;
    if (run && !attributed) usageDiagnostics.push("run-attribution-mismatch");

    let scoreJson = null;
    let workers = aggregateUsage([], null);
    let sourceIds = [];
    let dispatches = [];
    let convergence = null;
    if (attributed) {
      const snapshot = join(runOut, "snapshot");
      const ledger =
        id === "silvermoon-custom-tower-v1"
          ? findUsageLedger(snapshot)
          : join(snapshot, "repo", "ledger");
      const observed = readWorkerUsage(ledger, run, snapshot);
      ({ workers, sourceIds, dispatches } = observed);
      usageDiagnostics.push(...observed.diagnostics);
      try {
        convergence = measureStageConvergence(readEvents(ledger), dispatches);
      } catch {
        usageDiagnostics.push("stage-convergence-unavailable");
      }
      let receipt;
      try {
        receipt = JSON.parse(runRes.stdout);
      } catch {
        // A failed invocation can leave a snapshot without a publication receipt.
      }
      const runCid =
        receipt?.command === "run" &&
        typeof receipt.dir === "string" &&
        resolve(receipt.dir) === runOut &&
        receipt.manifest?.runId === run.runId &&
        receipt.manifest?.adapter === adapter &&
        receipt.manifest?.scenario?.name === id &&
        receipt.manifest?.scenario?.cid === run.scenario.cid &&
        typeof receipt.cid === "string" &&
        receipt.cid;
      if (runCid) {
        console.log(`Run snapshot: ${runOut} (${runCid}, ${run.status})`);
      } else {
        usageDiagnostics.push("run-cid-unavailable");
      }
      const scored = spawnSync(
        process.execPath,
        [
          ipabEvalCli,
          "score",
          runOut,
          "--grader",
          graderDir,
          "--out",
          scoreOut,
        ],
        { cwd: evalRoot, stdio: "inherit", env: process.env },
      );
      if (scored.error)
        usageDiagnostics.push(`score-command:${scored.error.code ?? "failed"}`);
      const score = readArtifact(
        join(scoreOut, "score.json"),
        usageDiagnostics,
        "score",
      );
      if (score) {
        if (
          score.schema !== "ipab-eval/score@1" ||
          score.scenario?.name !== id ||
          score.scenario?.cid !== run.scenario.cid ||
          score.run?.adapter !== adapter ||
          score.run?.runId !== run.runId ||
          !runCid ||
          score.run?.cid !== runCid
        )
          usageDiagnostics.push("score-attribution-mismatch");
        else if (
          ![0, 1].includes(scored.status) ||
          !["PASS", "FAIL"].includes(score.verdict) ||
          !validScoreDetails(score)
        )
          usageDiagnostics.push("score-invalid");
        else {
          scoreJson = score;
          if (
            sourceIds.length ||
            observed.diagnostics.includes("runner-telemetry-missing")
          ) {
            workers = reconcileWorkers(
              workers,
              score.telemetry,
              sourceIds.length > 0,
              usageDiagnostics,
            );
          }
        }
      }
    }
    const master = masterUsage(
      scoreJson?.telemetry,
      attributed ? run.runId : null,
    );
    if (scoreJson) {
      for (const metric of metrics)
        if (master.values[metric] === null)
          usageDiagnostics.push(`master-usage-unavailable:${metric}`);
    }
    const usage = usageView(master, workers);

    const elapsedSec = Number(((Date.now() - t0) / 1000).toFixed(1));
    const ratings = {};
    if (scoreJson?.dimensions) {
      for (const d of scoreJson.dimensions) {
        if (d.type === "rating") ratings[d.id] = d.value;
      }
    }

    results.push({
      scenario: id,
      adapter,
      runExitCode: runRes.status,
      verdict: scoreJson?.verdict ?? "ERROR",
      hardGates: scoreJson
        ? `${scoreJson.gatePassCount}/${scoreJson.gateTotalCount}`
        : "0/0",
      gateDetails: (scoreJson?.hardGates || []).map((g) => ({
        id: g.id,
        passed: g.passed,
        reason: g.reason,
      })),
      ratings,
      elapsedSec,
      runDir: runOut,
      scoreDir: scoreOut,
      usage,
      workerSessions: {
        ...sessionMetrics(dispatches),
        dispatches,
        convergence,
      },
      usageDiagnostics: [...new Set(usageDiagnostics)],
      usageSourceIds: {
        evalRunId: attributed ? run.runId : null,
        runnerRunIds: sourceIds,
      },
    });
  }

  const summary = {
    schema: "silvermoon-eval/taskset-summary@1",
    adapter,
    generatedAt: new Date().toISOString(),
    total: results.length,
    passed: results.filter((r) => r.verdict === "PASS").length,
    usage: batchUsage(results),
    results,
  };
  writeFileSync(
    join(outDir, "summary.json"),
    `${JSON.stringify(summary, null, 2)}\n`,
    "utf8",
  );

  console.log("\n=== Silvermoon Eval TaskSet Summary ===");
  console.log(
    "| Scenario | Verdict | Hard Gates | Ratings | Elapsed | Output | Master | Workers | Total |",
  );
  console.log("| --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  const escape = (text) =>
    String(text)
      .replaceAll("\\", "\\\\")
      .replaceAll("|", "\\|")
      .replace(/[\r\n]/g, " ");
  const cells = (usage) =>
    groups.map((group) => usageCell(usage[group])).join(" | ");
  for (const r of results) {
    const ratingStr = Object.entries(r.ratings)
      .map(([k, v]) => `${k.split("_")[0]}=${v}`)
      .join(", ");
    console.log(
      `| ${escape(r.scenario)} | ${escape(r.verdict)} | ${escape(r.hardGates)} | ${escape(ratingStr || "-")} | ${r.elapsedSec}s | ${escape(r.scoreDir)} | ${cells(r.usage)} |`,
    );
  }
  console.log(
    `| **Batch** | **${summary.passed}/${summary.total} PASS** | — | — | — | — | ${cells(summary.usage)} |`,
  );
  console.log(
    "\nUsage: I / O / Cache / BU (known/expected); — unavailable, \\* known subtotal, ≠ incomparable, ? unknown denominator.",
  );
  for (const row of [
    ...results,
    { scenario: "Batch", usage: summary.usage, usageDiagnostics: [] },
  ]) {
    const { total } = row.usage;
    const diagnostics = [
      ...new Set([...row.usageDiagnostics, ...total.diagnostics]),
    ];
    if (diagnostics.length)
      console.log(`- ${row.scenario}: ${diagnostics.join(", ")}`);
    if (total.billingParts.length)
      console.log(
        `- ${row.scenario} billing: ${total.billingParts.map(({ unit, value, sourceId }) => `${escape(sourceId)}=${value} (${escape(unit ?? "unverified")})`).join(", ")}`,
      );
  }
  console.log(`\nSaved summary to ${join(outDir, "summary.json")}`);

  return Number(summary.passed !== summary.total);
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
