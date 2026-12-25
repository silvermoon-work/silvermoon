#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runDirectivePersistence } from "./scenarios/silvermoon-directive-persistence-v1/setup.mjs";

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

  // 1. Always sync overlay first
  const syncRes = spawnSync(
    process.execPath,
    [join(evalRoot, "sync-overlay.mjs")],
    {
      stdio: "inherit",
    },
  );
  if (syncRes.status !== 0) process.exit(syncRes.status ?? 1);

  mkdirSync(outDir, { recursive: true });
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
      ],
      { cwd: evalRoot, stdio: "inherit", env: process.env },
    );

    let scoreJson = null;
    if (existsSync(join(runOut, "run.json"))) {
      spawnSync(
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
      if (existsSync(join(scoreOut, "score.json"))) {
        scoreJson = JSON.parse(
          readFileSync(join(scoreOut, "score.json"), "utf8"),
        );
      }
    }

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
    });
  }

  const summary = {
    schema: "silvermoon-eval/taskset-summary@1",
    adapter,
    generatedAt: new Date().toISOString(),
    total: results.length,
    passed: results.filter((r) => r.verdict === "PASS").length,
    results,
  };
  writeFileSync(
    join(outDir, "summary.json"),
    `${JSON.stringify(summary, null, 2)}\n`,
    "utf8",
  );

  console.log("\n=== Silvermoon Eval TaskSet Summary ===");
  console.log(
    "| Scenario | Verdict | Hard Gates | Ratings | Elapsed | Output |",
  );
  console.log("| --- | --- | --- | --- | --- | --- |");
  for (const r of results) {
    const ratingStr = Object.entries(r.ratings)
      .map(([k, v]) => `${k.split("_")[0]}=${v}`)
      .join(", ");
    console.log(
      `| ${r.scenario} | ${r.verdict} | ${r.hardGates} | ${ratingStr || "-"} | ${r.elapsedSec}s | ${r.scoreDir} |`,
    );
  }
  console.log(`\nSaved summary to ${join(outDir, "summary.json")}`);

  if (summary.passed !== summary.total) {
    process.exit(1);
  }
}

await main();
