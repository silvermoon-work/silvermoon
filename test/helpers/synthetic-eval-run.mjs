import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { startRunnerUsage } from "../../src/runner-usage.mjs";
import { normalizeUsage, premiumRequests } from "../../src/usage.mjs";

export const fixtureCid =
  "bafybeia2jxty3r7munlbpyt5u4egqodkshsnxycl6f2lvx5vzd4nfmsh3q";
export const masterTelemetry = {
  turns_total: 1,
  tool_calls_total: 0,
  tool_calls_failed: 0,
  wall_clock_minutes: 0.0167,
  input_tokens: 100,
  output_tokens: 20,
  cache_read_tokens: 30,
  billing_units: 1,
};
export const workerAttempts = [
  {
    input_tokens: 40,
    output_tokens: 5,
    cache_read_tokens: 10,
    billing_units: 2,
  },
  { input_tokens: 60, output_tokens: 7, billing_units: 0 },
];

export function writeAttempts(
  ledgerDir,
  runId,
  attempts,
  { close = true, reserve = attempts.length } = {},
) {
  const recorder = startRunnerUsage(ledgerDir, "copilot", runId);
  recorder.reserve(reserve);
  const records = attempts.map((values, i) =>
    recorder.record(i, {
      dispatchId: `dsp_test-${i}`,
      taskId: "1",
      stageId: "work",
      action: "propose",
      role: "dev",
      outcome: "completed",
      exitCode: 0,
      signal: null,
      ...normalizeUsage(values, {
        source: "copilot.result",
        billingUnit: premiumRequests,
      }),
    }),
  );
  return { records, ...(close && recorder.close()) };
}

export function createSyntheticEvalRunBundle(dir, options) {
  const {
    scenarioName,
    runId,
    adapter = "mock",
    telemetry = masterTelemetry,
    attempts = workerAttempts,
  } = options;
  const snapshotDir = join(dir, "snapshot");
  const ledgerDir = join(snapshotDir, "repo", "ledger");
  mkdirSync(ledgerDir, { recursive: true });
  const usage = writeAttempts(ledgerDir, runId, attempts);
  const run = {
    schema: "ipab-eval/run@1",
    runId,
    adapter,
    telemetry,
    startedAt: "2026-12-25T00:00:00.000Z",
    finishedAt: "2026-12-25T00:00:01.000Z",
    durationMs: 1000,
    status: "completed",
    exitCode: 0,
    completedTurns: 1,
    imageDigest: "fixture-image",
    digestKind: "local-image-id",
    captureComplete: true,
    cleanupVerified: true,
    redactionCount: 0,
    image: { name: "fixture", cid: fixtureCid },
    scenario: { name: scenarioName, cid: fixtureCid },
    overlays: [],
    appliedOverlays: [],
    snapshotPaths: ["/work/repo"],
  };
  writeFileSync(
    join(dir, ".bundle.yaml"),
    "title: Offline usage fixture\nentry: run.json\ntype: .bundle-type.yaml\n",
  );
  writeFileSync(
    join(dir, ".bundle-type.yaml"),
    "contentType: application/json\n",
  );
  writeFileSync(join(dir, "run.json"), JSON.stringify(run));
  writeFileSync(join(dir, "transcript.jsonl"), "");
  return { run, snapshotDir, ledgerDir, usage };
}
