import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { readWorkerUsage } from "../eval/usage-report.mjs";
import { groups, metrics } from "../src/usage.mjs";
import {
  createSyntheticEvalRunBundle,
  masterTelemetry,
  writeAttempts,
} from "./helpers/synthetic-eval-run.mjs";

const evalDir = join(import.meta.dirname, "..", "eval");
const ids = [
  "silvermoon-custom-tower-v1",
  "silvermoon-software-preset-v1",
  "silvermoon-dynamic-steering-v1",
  "silvermoon-doctor-and-recovery-v1",
  "silvermoon-bootstrap-and-upgrade-v1",
];
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const tmp = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "sm-eval-usage-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test("isolated directive Eval reports unmeasured usage and preserves its first run", (t) => {
  const out = tmp(t);
  const scenario = "silvermoon-directive-persistence-v1";
  const args = [
    join(evalDir, "run-taskset.mjs"),
    "--adapter",
    "copilot",
    "--model",
    "fixed-model",
    "--only",
    scenario,
    "--out",
    out,
  ];
  const run = () =>
    spawnSync(process.execPath, args, {
      env: { ...process.env, IPAB_EVAL_GH_TOKEN: undefined },
      encoding: "utf8",
      timeout: 30_000,
    });

  const first = run();
  assert.ifError(first.error);
  assert.equal(first.status, 1, first.stderr);
  assert.match(first.stderr, /IPAB_EVAL_GH_TOKEN is required/);
  const summaryPath = join(out, "summary.json");
  const summary = read(summaryPath);
  const [row] = summary.results;
  assert.equal(row.scenario, scenario);
  assert.equal(row.verdict, "FAIL");
  assert.equal(row.usage.master.coverage.input_tokens.expected, 0);
  assert.equal(row.usage.workers.coverage.input_tokens.expected, null);
  assert.deepEqual(row.usageDiagnostics, ["isolated-worker-usage-unavailable"]);
  assert.equal(summary.usage.total.values.input_tokens, null);

  const retry = run();
  assert.ifError(retry.error);
  assert.equal(retry.status, 2, retry.stderr);
  assert.match(retry.stderr, /requires a fresh output directory/);
  assert.deepEqual(read(summaryPath), summary);
  assert.ok(!existsSync(join(out, ".silvermoon-taskset.lock")));
});

test("snapshot usage keeps only attributable attempts and distinguishes closed zero, missing, and damaged runs", (t) => {
  const root = tmp(t);
  const { run, snapshotDir, ledgerDir, usage } = createSyntheticEvalRunBundle(
    root,
    { scenarioName: ids[0], runId: "case" },
  );
  const observe = (overrides = {}) =>
    readWorkerUsage(ledgerDir, { ...run, ...overrides }, snapshotDir);
  writeAttempts(ledgerDir, "other", [{ input_tokens: 999 }]);
  writeAttempts(ledgerDir, null, [{ input_tokens: 999 }]);
  writeAttempts(ledgerDir, "zero", []);
  assert.equal(observe({ runId: "zero" }).workers.values.input_tokens, 0);
  assert.equal(observe({ runId: "missing" }).workers.values.input_tokens, null);
  assert.equal(observe().workers.values.input_tokens, 100);
  const a = writeAttempts(ledgerDir, "case", [{ input_tokens: 3 }], {
    close: false,
    reserve: 2,
  });
  assert.equal(observe().workers.values.input_tokens, 103);
  assert.deepEqual(observe().workers.coverage.input_tokens, {
    state: "partial",
    known: 3,
    expected: null,
  });
  const path = join(ledgerDir, "telemetry", "runner", usage.runnerRunId);
  writeFileSync(join(path, "1.json"), "x".repeat(64 * 1024 + 1));
  assert.equal(observe().workers.values.input_tokens, 43);
  writeFileSync(
    join(path, "00.json"),
    JSON.stringify({
      ...usage.records[0],
      usage: { ...usage.records[0].usage, input_tokens: 999 },
    }),
  );
  assert.equal(observe().workers.values.input_tokens, 3);
  assert.ok(observe().diagnostics.includes("attempt-conflict"));
  const openPath = join(
    ledgerDir,
    "telemetry",
    "runner",
    a.records[0].runnerRunId,
  );
  writeFileSync(join(openPath, "run.json"), "{bad");
  assert.equal(observe().workers.values.input_tokens, 3);
  const symlink = join(root, "link");
  symlinkSync(
    ledgerDir,
    symlink,
    process.platform === "win32" ? "junction" : "dir",
  );
  assert.equal(
    readWorkerUsage(symlink, run, root).workers.values.input_tokens,
    null,
  );
});

test("all independent graders preserve scores and expose flat usage", async (t) => {
  const root = tmp(t);
  for (const id of ids) {
    const graderDir = join(evalDir, "graders", id);
    assert.equal(
      readFileSync(join(graderDir, "usage.mjs"), "utf8"),
      readFileSync(join(evalDir, "..", "src", "usage.mjs"), "utf8"),
    );
    assert.equal(
      readFileSync(join(graderDir, "usage-report.mjs"), "utf8"),
      readFileSync(join(evalDir, "usage-report.mjs"), "utf8").replace(
        '"../src/usage.mjs"',
        '"./usage.mjs"',
      ),
    );
    const { grade } = await import(
      pathToFileURL(join(graderDir, "grade.mjs")).href
    );
    const { run, snapshotDir } = createSyntheticEvalRunBundle(join(root, id), {
      scenarioName: id,
      runId: id,
    });
    const context = {
      run,
      snapshotDir,
      transcript: [],
      computeDirCid: async () => {
        throw new Error("No business objects in fixture");
      },
    };
    const result = await grade(context);
    const baseline = await grade({
      ...context,
      run: { ...run, runId: "unrelated", telemetry: {} },
    });
    for (const key of ["hardGates", "dimensions", "vector", "verdict"])
      assert.deepEqual(result[key], baseline[key], `${id}: ${key}`);
    for (const key of Object.keys(result.telemetry).filter(
      (key) => !key.startsWith("sm_"),
    ))
      assert.equal(
        result.telemetry[key],
        baseline.telemetry[key],
        `${id}: ${key}`,
      );
    assertUsage(result.telemetry);
    assert.match(result.notes.join("\n"), /incomparable billing/);
  }
});

test("unattributed manifests cannot prove zero dispatches or seal attributable attempts", (t) => {
  for (const evalRunId of [undefined, "", 42]) {
    const { run, snapshotDir, ledgerDir, usage } = createSyntheticEvalRunBundle(
      tmp(t),
      { scenarioName: ids[0], runId: "case", attempts: [] },
    );
    const damage = (runnerRunId) => {
      const path = join(
        ledgerDir,
        "telemetry",
        "runner",
        runnerRunId,
        "run.json",
      );
      writeFileSync(path, JSON.stringify({ ...read(path), evalRunId }));
    };
    const other = writeAttempts(ledgerDir, "other", []);
    damage(other.runnerRunId);
    const zero = readWorkerUsage(ledgerDir, run, snapshotDir);
    assert.deepEqual(zero.sourceIds, [usage.runnerRunId]);
    assert.ok(zero.diagnostics.includes("manifest-unreadable"));
    for (const metric of metrics) {
      assert.equal(zero.workers.values[metric], null);
      assert.equal(zero.workers.coverage[metric].state, "unknown");
    }

    const own = writeAttempts(ledgerDir, run.runId, [{ input_tokens: 20 }]);
    damage(own.runnerRunId);
    const foreign = writeAttempts(ledgerDir, "other", [{ input_tokens: 999 }]);
    damage(foreign.runnerRunId);
    const recovered = readWorkerUsage(ledgerDir, run, snapshotDir);
    assert.ok(recovered.sourceIds.includes(own.runnerRunId));
    assert.ok(!recovered.sourceIds.includes(foreign.runnerRunId));
    assert.ok(recovered.diagnostics.includes("runner-unclosed"));
    assert.equal(recovered.workers.values.input_tokens, 20);
    assert.deepEqual(recovered.workers.coverage.input_tokens, {
      state: "partial",
      known: 1,
      expected: null,
    });
  }
});

function assertUsage(telemetry) {
  assert.equal(telemetry.sm_usage_version, 1);
  const expected = {
    master: [
      [100, 1, 1, 1],
      [20, 1, 1, 1],
      [30, 1, 1, 1],
      [1, 1, 1, 1],
    ],
    workers: [
      [100, 1, 2, 2],
      [12, 1, 2, 2],
      [10, 2, 1, 2],
      [2, 1, 2, 2],
    ],
    total: [
      [200, 1, 3, 3],
      [32, 1, 3, 3],
      [40, 2, 2, 3],
      [null, 3, 3, 3],
    ],
  };
  for (const group of groups)
    for (const [index, metric] of metrics.entries())
      assert.deepEqual(
        ["", "_state", "_known", "_expected"].map(
          (suffix) => telemetry[`sm_${group}_${metric}${suffix}`],
        ),
        expected[group][index],
      );
}

test(
  "real ipab-eval scorer preserves Master keys and Worker projections (BG-7)",
  {
    skip:
      !process.env.IPAB_EVAL_ROOT &&
      "Set IPAB_EVAL_ROOT to run the offline scorer gate",
  },
  (t) => {
    const root = tmp(t);
    const ipabCli = join(process.env.IPAB_EVAL_ROOT, "dist", "cli.mjs");
    for (const id of ids) {
      const input = join(root, `${id}-run`);
      const output = join(root, `${id}-score`);
      createSyntheticEvalRunBundle(input, { scenarioName: id, runId: id });
      const res = spawnSync(
        process.execPath,
        [
          ipabCli,
          "score",
          input,
          "--grader",
          join(evalDir, "graders", id),
          "--out",
          output,
          "--json",
        ],
        { encoding: "utf8", timeout: 30_000 },
      );
      assert.ifError(res.error);
      assert.ok(
        [0, 1].includes(res.status),
        `${id}: ${res.stderr}\n${res.stdout}`,
      );
      const response = JSON.parse(res.stdout);
      assert.equal(response.error, undefined);
      const score = read(join(output, "score.json"));
      assert.equal(score.schema, "ipab-eval/score@1");
      assert.equal(res.status, Number(score.verdict === "FAIL"));
      for (const metric of metrics)
        assert.equal(
          score.telemetry[metric],
          masterTelemetry[metric],
          `${id}: original ${metric}`,
        );
      assertUsage(score.telemetry);
      assert.match(
        score.notes.join("\n"),
        /unverified=1, copilot\.premium_request\.v1=2, copilot\.premium_request\.v1=0/,
      );
      t.diagnostic(
        `${id}: scorer exit ${res.status}, verdict ${score.verdict}, usage verified`,
      );
    }
  },
);

test(
  "Taskset isolates concurrent output and attributes PASS/FAIL/ERROR usage without double counting",
  { timeout: 90_000 },
  async (t) => {
    const root = tmp(t);
    const fakeRoot = join(root, "ipab");
    mkdirSync(join(fakeRoot, "dist"), { recursive: true });
    writeFileSync(join(fakeRoot, ".node-version"), "0.0.0\n");
    const fixture = pathToFileURL(
      join(import.meta.dirname, "helpers", "synthetic-eval-run.mjs"),
    ).href;
    const core = pathToFileURL(join(evalDir, "..", "lib", "core.mjs")).href;
    const marker = join(root, "active");
    const release = join(root, "release");
    writeFileSync(
      join(fakeRoot, "dist", "cli.mjs"),
      `
import { basename, join } from "node:path";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { createSyntheticEvalRunBundle, masterTelemetry, workerAttempts } from ${JSON.stringify(fixture)};
import { computeDirectoryCid } from ${JSON.stringify(core)};
if (existsSync(".node-version")) throw new Error("Taskset inherited the IPAB Eval Node pin");
const [command, runDir, ...args] = process.argv.slice(2);
const arg = (flag) => args[args.indexOf(flag) + 1];
const out = arg("--out");
if (command === "run") {
  const id = basename(arg("--scenario"));
  const mode = process.env.SM_MODE;
  if (mode === "hold" && !existsSync(${JSON.stringify(marker)})) {
    writeFileSync(${JSON.stringify(marker)}, "active");
    for (let i = 0; i < 200 && !existsSync(${JSON.stringify(release)}); i++) await delay(50);
  }
  const { run } = createSyntheticEvalRunBundle(out, {
    scenarioName: mode === "scenario" ? "another-scenario" : id,
    adapter: mode === "adapter" ? "copilot" : arg("--adapter"),
    runId: id + ":" + mode,
    attempts: id.includes("custom") ? [{ ...workerAttempts[0], cache_read_tokens: 0 }] : workerAttempts,
  });
  console.log(JSON.stringify({ command: "run", dir: out, manifest: run, cid: await computeDirectoryCid(out) }));
} else {
  const run = JSON.parse(readFileSync(join(runDir, "run.json"), "utf8"));
  if (run.scenario.name.includes("dynamic")) process.exit(2);
  const mode = process.env.SM_MODE;
  const verdict = run.scenario.name.includes("software") ? "FAIL" : "PASS";
  const telemetry = mode === "malformed"
    ? { input_tokens: "invalid", output_tokens: false, billing_units: -1 }
    : mode === "projection"
      ? { ...masterTelemetry, sm_usage_version: 1, ...Object.fromEntries(
          ["input_tokens","output_tokens","cache_read_tokens","billing_units"].flatMap((key, index) => {
            const name = "sm_workers_" + key;
            return [[name,[999,5,0,2][index]], [name+"_state",1], [name+"_known",1], [name+"_expected",1]];
          })
        ) }
      : masterTelemetry;
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "score.json"), JSON.stringify({
    schema: "ipab-eval/score@1", verdict, telemetry, scenario: run.scenario,
    run: { runId: run.runId, adapter: run.adapter, cid: mode === "cid" ? "wrong" : await computeDirectoryCid(runDir) },
    dimensions: mode === "bad-dimensions" && run.scenario.name.includes("custom")
      ? [null] : [{ id: "rating_example", type: "rating", value: 4 }],
    hardGates: mode === "bad-gates" && run.scenario.name.includes("custom")
      ? [null] : [{ id: "gate_example", passed: true, reason: "fixture" }],
    gatePassCount: 1, gateTotalCount: 1,
  }));
  process.exitCode = Number(verdict === "FAIL");
}
`,
    );
    const out = join(
      root,
      process.platform === "win32" ? "output" : "output|special",
    );
    const args = (only) => [
      join(evalDir, "run-taskset.mjs"),
      "--out",
      out,
      "--only",
      only.join(","),
    ];
    const env = (mode) => ({
      ...process.env,
      IPAB_EVAL_ROOT: fakeRoot,
      SM_MODE: mode,
    });
    const owner = spawn(process.execPath, args(ids.slice(0, 3)), {
      env: env("hold"),
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    owner.stdout.setEncoding("utf8").on("data", (chunk) => {
      stdout += chunk;
    });
    owner.stderr.setEncoding("utf8").on("data", (chunk) => {
      stderr += chunk;
    });
    const closed = once(owner, "close");
    t.after(() => {
      if (owner.exitCode === null && owner.signalCode === null) owner.kill();
    });
    for (let n = 0; n < 300 && !existsSync(marker); n++) await delay(25);
    assert.ok(existsSync(marker), stderr);
    const run = (mode, count = 1) =>
      spawnSync(process.execPath, args(ids.slice(0, count)), {
        env: env(mode),
        encoding: "utf8",
        timeout: 30_000,
      });
    const contender = run("cid");
    assert.equal(contender.status, 2);
    assert.match(contender.stderr, /output is locked/);
    writeFileSync(release, "continue");
    assert.equal((await closed)[0], 1, stderr);
    const summary = read(join(out, "summary.json"));
    assert.deepEqual(
      summary.results.map((r) => r.verdict),
      ["PASS", "FAIL", "ERROR"],
    );
    assert.equal(summary.usage.workers.values.input_tokens, 240);
    assert.equal(summary.usage.total.values.input_tokens, 440);
    assert.equal(summary.usage.total.coverage.input_tokens.state, "partial");
    assert.match(stdout, /\| Master \| Workers \| Total \|/);
    assert.match(stdout, /0 \(1\/1\)/);
    assert.match(stdout, /≠/);
    assert.match(stdout, /440\\\* \(7\/8\)/);
    assert.match(stdout, /1\/3 PASS/);
    if (process.platform !== "win32") assert.match(stdout, /output\\\|special/);
    for (const mode of [
      "scenario",
      "adapter",
      "cid",
      "malformed",
      "projection",
    ]) {
      const res = run(mode);
      assert.ifError(res.error);
      const row = read(join(out, "summary.json")).results[0];
      assert.ok(!existsSync(join(out, ".silvermoon-taskset.lock")));
      if (mode === "malformed" || mode === "projection") {
        assert.equal(res.status, 0, res.stderr);
        assert.equal(row.verdict, "PASS");
        assert.equal(row.ratings.rating_example, 4);
        assert.equal(
          row.usage.master.values.input_tokens,
          mode === "malformed" ? null : 100,
        );
        assert.equal(
          row.usage.workers.values.input_tokens,
          mode === "projection" ? null : 40,
        );
      } else {
        assert.equal(res.status, 1, res.stderr);
        assert.equal(row.verdict, "ERROR");
        assert.equal(row.usage.master.values.input_tokens, null);
        assert.equal(
          row.usage.workers.values.input_tokens,
          mode === "cid" ? 40 : null,
        );
        assert.ok(
          row.usageDiagnostics.some((code) =>
            code.includes("attribution-mismatch"),
          ),
        );
      }
    }
    for (const mode of ["bad-dimensions", "bad-gates"]) {
      const res = run(mode, 2);
      assert.ifError(res.error);
      assert.equal(res.status, 1, res.stderr);
      const batch = read(join(out, "summary.json"));
      assert.deepEqual(
        batch.results.map((row) => row.verdict),
        ["ERROR", "FAIL"],
      );
      assert.ok(batch.results[0].usageDiagnostics.includes("score-invalid"));
      assert.equal(batch.results[0].usage.master.values.input_tokens, null);
      assert.equal(batch.results[0].usage.workers.values.input_tokens, 40);
      assert.equal(batch.usage.workers.values.input_tokens, 140);
      assert.equal(batch.usage.total.values.input_tokens, 240);
      assert.match(res.stdout, /240\\\*/);
    }
  },
);
