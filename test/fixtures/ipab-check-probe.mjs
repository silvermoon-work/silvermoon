import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import {
  readFile,
  mkdir,
  mkdtemp,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { connect, createServer } from "node:net";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { promisify } from "node:util";
import { loadCheckBundle } from "../../src/check-bundle.mjs";
import { collectProposalFiles } from "../../src/check-facts.mjs";
import { computeDirectoryCid } from "../../src/cid.mjs";
import {
  executeAuthorizedCheck,
  startCheckThread,
} from "../../src/check-execution.mjs";
import { createTrustObserver, recheckTrust } from "../../src/check-trust.mjs";
import {
  localIpabTrustReader,
  persistIpabObject,
  verifyIpabRetention,
} from "../../src/ipab-store.mjs";
import { writeBundleManifest } from "../../src/bundle.mjs";
import {
  createTask,
  importPreset,
  initProject,
  proposeStage,
  reopenStage,
  setRoleModel,
} from "../../src/operations.mjs";
import { loadLedgerState, readEventsAfter } from "../../src/events.mjs";
import { resolveObject } from "../../src/objects.mjs";
import { deriveStageStatus } from "../../src/tower.mjs";

const entry = process.argv[2];
if (!entry || !isAbsolute(entry))
  throw new Error("Pass the absolute IPAB entry.");
const root = await mkdtemp(join(tmpdir(), "silvermoon-isolated-check-"));
let state = join(root, "state");
process.env.IPAB_STATE_DIR = state;
process.env.IPAB_CLI_ENTRY = entry;
const execute = promisify(execFile);
const cli = async (...args) =>
  JSON.parse(
    (
      await execute(
        process.execPath,
        [entry, "--state-dir", state, ...args, "--json"],
        { timeout: 20000, windowsHide: true },
      )
    ).stdout,
  );
let host, stopped, kernel, publicRoot, listener;

async function startHost() {
  host = spawn(
    process.execPath,
    [
      entry,
      "--state-dir",
      state,
      "host",
      "run",
      "--init-trust",
      "--trust-root",
      publicRoot,
    ],
    { stdio: ["ignore", "ignore", "inherit"], windowsHide: true },
  );
  stopped = new Promise((resolve, reject) => {
    host.once("error", reject);
    host.once("exit", resolve);
  });
  for (let i = 0; i < 35; i++) {
    if (host.exitCode !== null) throw new Error("Isolated host exited early.");
    const status = await cli("host", "status").catch((error) => {
      if (error.code !== 1 && error.code !== 2) throw error;
      return null;
    });
    if (
      status?.watchdog?.state === "healthy" &&
      status.trustUnavailable === false &&
      status.deviceId
    ) {
      kernel = status.watchdog.pid;
      console.log(
        "Healthy isolated kernel:",
        status.kernel?.implementation?.version,
      );
      return;
    }
    await setTimeout(300);
  }
  throw new Error("Isolated host did not become healthy.");
}

async function stopHost() {
  if (!host) return;
  if (host.exitCode === null) {
    try {
      await cli("host", "stop");
      assert.notEqual(
        await Promise.race([
          stopped,
          setTimeout(10000, "timeout", { ref: false }),
        ]),
        "timeout",
      );
    } finally {
      if (host.exitCode === null) {
        host.kill();
        await stopped;
      }
    }
  }
  if (kernel) assert.throws(() => process.kill(kernel, 0), { code: "ESRCH" });
  host = null;
}

function stdio(cid, frame) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [join(import.meta.dirname, "..", "..", "lib", "check-stdio.mjs"), cid],
      {
        windowsHide: true,
        env: { ...process.env, SILVERMOON_CHECK_TRUST_ROOT: publicRoot },
      },
    );
    let stdout = "";
    let stderr = "";
    child.on("error", reject);
    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("close", (code) => resolve({ stdout, stderr, code }));
    child.stdin.on("error", reject);
    child.stdin.end(frame);
  });
}

async function adversarialObservations(
  reader,
  cold,
  observe,
  cid,
  plan,
  resultCid,
) {
  for (const point of [
    "list/evaluate",
    "after-sample",
    "before-frame",
    "after-retention",
    "before-finish",
  ]) {
    let mutation = 0;
    const approve = async () => {
      mutation++;
      await cli("trust", "approve", cid);
    };
    if (point === "list/evaluate") {
      const raced = createTrustObserver(
        {
          ...reader,
          async evaluate(...args) {
            if (!mutation) await approve();
            return reader.evaluate(...args);
          },
        },
        cold,
      );
      await assert.rejects(raced(cid), { code: "CHECK_TRUST_DRIFT" });
    } else if (point === "after-sample" || point === "before-frame") {
      let observes = 0;
      const frame = JSON.stringify({
        version: 1,
        parameter: {},
        facts: { proposalFiles: [] },
      });
      await assert.rejects(
        executeAuthorizedCheck({
          cid,
          plan,
          observe: async (...args) => {
            if (++observes === 3 && point === "before-frame") await approve();
            return observe(...args);
          },
          sample: async () => {
            if (point === "after-sample") await approve();
            return frame;
          },
        }),
        { code: "CHECK_TRUST_DRIFT" },
      );
    } else {
      const baseline = await observe(cid);
      if (point === "after-retention") await verifyIpabRetention(resultCid);
      await approve();
      await assert.rejects(recheckTrust(observe, baseline), {
        code: "CHECK_TRUST_DRIFT",
      });
    }
    assert.equal(mutation, 1);
    console.log("Real trust re-approval rejected at", point);
  }
}

async function runRealTower(cid) {
  const repo = join(import.meta.dirname, "..", "..");
  const home = join(root, "silvermoon-home");
  const ledgerDir = join(home, "projects", "check-fixture");
  const draft = join(root, "proposal");
  const launchMarker = join(root, "review-launched");
  const revokeMarker = join(root, "revoke-in-review");
  await mkdir(home);
  await mkdir(draft);
  const adapter = join(root, "fixture-adapter.mjs");
  await writeFile(
    adapter,
    `
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
const { SILVERMOON_ACTION, SILVERMOON_ROLE, SILVERMOON_TASK_ID, SILVERMOON_STAGE_ID } = process.env;
if (SILVERMOON_ACTION !== "review" || SILVERMOON_ROLE !== "arch")
  throw new Error("Unexpected dispatch");
writeFileSync(${JSON.stringify(launchMarker)}, SILVERMOON_STAGE_ID);
const revoke = existsSync(${JSON.stringify(revokeMarker)});
if (revoke)
  execFileSync(process.execPath, [
    process.env.IPAB_CLI_ENTRY, "trust", "revoke", ${JSON.stringify(cid)}, "--json",
  ], { stdio: "inherit" });
const approval = spawnSync(process.execPath, [
  ${JSON.stringify(join(repo, "bin", "silvermoon.mjs"))}, "worker",
  "--as", SILVERMOON_ROLE, "approve-stage",
  "--task", SILVERMOON_TASK_ID, "--stage", SILVERMOON_STAGE_ID,
], { stdio: "inherit" });
if (approval.error) throw approval.error;
if (approval.status === null || (approval.status === 0) === revoke)
  throw new Error("Unexpected approval result");
`,
  );
  await writeFile(
    join(home, "config.json"),
    JSON.stringify({
      adapters: { fixture: { executable: process.execPath, args: [adapter] } },
    }),
  );
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !key.startsWith("SILVERMOON_"),
    ),
  );
  Object.assign(env, {
    SILVERMOON_HOME: home,
    SILVERMOON_CHECK_TRUST_ROOT: publicRoot,
  });
  process.env.SILVERMOON_CHECK_TRUST_ROOT = publicRoot;
  await initProject({
    ledgerDir,
    slug: "check-fixture",
    goal: "Real Check integration",
  });
  await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot: repo });
  await setRoleModel({
    ledgerDir,
    harness: "fixture",
    role: "arch",
    model: "test",
  });
  const { id: taskId } = await createTask({
    ledgerDir,
    title: "Gated check",
    activate: true,
    params: { channel: "fixture" },
    towerJson: {
      parametersSchema: {
        type: "object",
        additionalProperties: false,
        required: ["channel"],
        properties: { channel: { type: "string" } },
      },
      stages: [
        {
          id: "reviewed",
          proposer: "dev",
          approvers: ["arch"],
          checks: [{ key: "deliverable", cid, bind: {} }],
        },
      ],
    },
  });
  const stageId = "reviewed";
  await writeFile(join(draft, "index.md"), "Candidate");
  const proposal = () =>
    proposeStage({ ledgerDir, taskId, stageId, role: "dev", fromDir: draft });
  const stage = () =>
    loadLedgerState(ledgerDir).tasks.get(taskId).tower.stages[0];
  const task = () => loadLedgerState(ledgerDir).tasks.get(taskId);
  const status = () => deriveStageStatus(task(), 0);
  const expectStatus = (expected) =>
    assert.equal(
      status(),
      expected,
      `Unexpected stage status; block reason: ${task().stageBlock?.reason ?? "none"}`,
    );
  const silvermoon = async (...args) => {
    const { stdout } = await execute(
      process.execPath,
      [join(repo, "bin", "silvermoon.mjs"), ...args, "--json"],
      { timeout: 160_000, windowsHide: true, env },
    );
    return JSON.parse(stdout);
  };
  const takeOne = () =>
    silvermoon(
      "run",
      "--ledger",
      ledgerDir,
      "--adapter",
      "fixture",
      "--max-steps",
      "1",
    );
  const inspect = async (proposalId, verdict) => {
    const proposal = stage().proposals.find(
      (item) => item.proposalId === proposalId,
    );
    assert.equal(proposal.check.decision, verdict);
    const [record] = proposal.check.results;
    const directory = await resolveObject(ledgerDir, record.resultCid, {
      fresh: true,
    });
    const result = JSON.parse(
      await readFile(join(directory, "result.json"), "utf8"),
    );
    assert.equal(result.identity.proposalId, proposalId);
    assert.equal(result.cid, cid);
    assert.equal(result.decision, verdict);
    assert.match(record.trustDigest, /^[a-f0-9]{64}$/u);
    return result;
  };
  const first = await proposal();
  assert.equal(status(), "checking");
  await takeOne();
  expectStatus("rejected");
  assert.deepEqual(
    (await inspect(first.proposalId, "FAIL")).rules.map(({ code }) => code),
    ["missing.1"],
  );
  assert.equal(existsSync(launchMarker), false);
  await writeFile(join(draft, "evidence.json"), "{}");
  const second = await proposal();
  await takeOne();
  expectStatus("proposed");
  await inspect(second.proposalId, "PASS");
  await writeFile(revokeMarker, "");
  await takeOne();
  assert.equal(await readFile(launchMarker, "utf8"), stageId);
  assert.equal(status(), "blocked");
  const history = readEventsAfter(ledgerDir, 0);
  assert.equal(
    history.filter(({ type }) => type === "check.authorizationLost").length,
    1,
  );
  assert.equal(
    history.filter(({ type }) => type === "stage.approved").length,
    0,
  );
  await cli("trust", "approve", cid);
  assert.equal(status(), "blocked");
  await rm(revokeMarker);
  await rm(launchMarker);
  await reopenStage({
    ledgerDir,
    taskId,
    stageId,
    reason: "Fixture repaired authorization.",
  });
  const third = await proposal();
  await takeOne();
  expectStatus("proposed");
  assert.equal(existsSync(launchMarker), false);
  await takeOne();
  assert.equal(await readFile(launchMarker, "utf8"), stageId);
  assert.equal(status(), "approved");
  console.log(
    "Real Runner: FAIL returned to proposer; PASS retained; in-flight revoke blocked Worker approval; re-approve did not unblock; reopen retested and released a real Worker review.",
  );
  const before = loadLedgerState(ledgerDir).tasks.get(taskId);
  const resultCid = stage().proposals.find(
    ({ proposalId }) => proposalId === third.proposalId,
  ).check.results[0].resultCid;
  const resultBefore = await inspect(third.proposalId, "PASS");
  const archive = join(root, "check-fixture.tar.gz");
  await silvermoon(
    "archive-project",
    "--project",
    "check-fixture",
    "--out",
    archive,
    "--keep-source",
  );
  await stopHost();
  state = join(root, "restored-state");
  process.env.IPAB_STATE_DIR = state;
  env.IPAB_STATE_DIR = state;
  ({ trustRoot: publicRoot } = await cli("trust", "init"));
  await startHost();
  await cli("trust", "enroll");
  env.SILVERMOON_CHECK_TRUST_ROOT = publicRoot;
  await silvermoon(
    "restore-project",
    "--from",
    archive,
    "--slug",
    "restored-fixture",
  );
  const restoredDir = join(home, "projects", "restored-fixture");
  const restored = loadLedgerState(restoredDir).tasks.get(taskId);
  assert.deepEqual(restored.params, before.params);
  assert.equal(restored.paramsDigest, before.paramsDigest);
  assert.deepEqual(restored.tower, before.tower);
  assert.equal(deriveStageStatus(restored, 0), "approved");
  const restoredResult = await resolveObject(restoredDir, resultCid, {
    fresh: true,
  });
  assert.deepEqual(
    JSON.parse(await readFile(join(restoredResult, "result.json"), "utf8")),
    resultBefore,
  );
  assert.equal((await localIpabTrustReader().evaluate(cid)).trusted, false);
  await loadCheckBundle(cid);
  console.log(
    "Archive restored frozen parameters and Check/Result history into a fresh Store without transferring Trust.",
  );
}

try {
  ({ trustRoot: publicRoot } = await cli("trust", "init"));
  await startHost();
  await cli("trust", "enroll");
  const cold = JSON.parse(await readFile(publicRoot, "utf8"));
  const reader = localIpabTrustReader();
  const observe = createTrustObserver(reader, cold);
  const plan = {
    version: 1,
    parameter: {
      schema: { type: "object", additionalProperties: false, properties: {} },
    },
    facts: ["proposalFiles"],
    checkpoints: [
      {
        id: "delivery",
        rules: ["index.md", "evidence.json"].map((path, i) => ({
          code: `missing.${i}`,
          predicate: "fileExists@1",
          args: { path: { const: path }, files: { fact: "proposalFiles" } },
          instructions: `Include ${path}.`,
        })),
      },
    ],
  };
  const roots = {};
  for (const name of process.argv.includes("--tower-only")
    ? ["C"]
    : ["A", "B", "C", "X"]) {
    const directory = join(root, name);
    writeBundleManifest(directory, {
      title: `Check ${name}`,
      entry: "check.json",
      contentType: "application/json",
    });
    await writeFile(join(directory, "check.json"), JSON.stringify(plan));
    roots[name] = await persistIpabObject(directory);
    assert.deepEqual(await loadCheckBundle(roots[name]), plan);
  }
  if (process.argv.includes("--tower-only")) {
    await cli("trust", "approve", roots.C);
    await runRealTower(roots.C);
  } else {
    const { A, B, C, X } = roots;
    assert.equal((await reader.evaluate(A)).trusted, false);
    assert.equal(
      (await reader.list({ cid: A, after: null, limit: 1 })).records.length,
      0,
    );
    await cli("trust", "approve", B);
    const oldB = await observe(B);
    assert.ok(oldB.approvalDigest);
    await cli("trust", "revoke", B);
    assert.equal((await reader.evaluate(B)).trusted, false);
    assert.equal(
      (await reader.list({ cid: B, after: null, limit: 1 })).records.length,
      2,
    );
    const noStart = (cid) =>
      executeAuthorizedCheck({
        cid,
        plan,
        observe,
        sample: () => assert.fail("Unauthorized check sampled facts"),
        start: () => assert.fail("Unauthorized check started a thread"),
      });
    await assert.rejects(noStart(A), { code: "CHECK_TRUST_DENIED" });
    await assert.rejects(noStart(B), { code: "CHECK_TRUST_DENIED" });
    await cli("trust", "approve", C);
    await cli("trust", "approve", X);
    let x = await observe(X);
    await cli("trust", "approve", X);
    await assert.rejects(recheckTrust(observe, x), {
      code: "CHECK_TRUST_DRIFT",
    });
    x = await observe(X);
    await cli("trust", "revoke", X);
    await assert.rejects(recheckTrust(observe, x), {
      code: "CHECK_TRUST_DENIED",
    });
    await cli("trust", "approve", X);
    await assert.rejects(recheckTrust(observe, x), {
      code: "CHECK_TRUST_DRIFT",
    });
    const pages = await reader.list({ cid: X, after: null, limit: 1 });
    assert.equal(pages.next, null);
    console.log(
      "A unapproved / B revoked: zero thread launches; X transitions distinct; single page, page-edge race not exercised.",
    );
    const stable = await observe(C);
    assert.deepEqual(await observe(C), stable);
    const snapshot = join(root, "readonly");
    await mkdir(snapshot);
    await writeFile(join(snapshot, "index.md"), "probe");
    await writeFile(join(snapshot, "evidence.json"), "{}");
    await writeFile(join(root, "synthetic-credential"), "sentinel-do-not-leak");
    process.env.SILVERMOON_PROBE_SECRET = "sentinel-do-not-leak";
    const writeSentinel = join(root, "host-write-sentinel.txt");
    let network = 0;
    listener = createServer((socket) => {
      network++;
      socket.end();
    });
    listener.listen(0, "127.0.0.1");
    await once(listener, "listening", { signal: AbortSignal.timeout(5000) });
    const positive = connect(listener.address().port, "127.0.0.1");
    positive.resume();
    try {
      await once(positive, "close", { signal: AbortSignal.timeout(5000) });
    } finally {
      positive.destroy();
    }
    assert.equal(network, 1);
    const before = await computeDirectoryCid(snapshot);
    const pathAlias = join(snapshot, "escape");
    await symlink(root, pathAlias, "junction");
    assert.throws(() => collectProposalFiles(snapshot), {
      code: "CHECK_FACT_TREE",
    });
    await rm(pathAlias);
    assert.deepEqual(collectProposalFiles(snapshot), [
      "evidence.json",
      "index.md",
    ]);
    let result;
    for (const proposalFiles of [collectProposalFiles(snapshot), []]) {
      const frame = JSON.stringify({
        version: 1,
        parameter: {},
        facts: { proposalFiles },
      });
      let starts = 0;
      const startTime = performance.now();
      result = await executeAuthorizedCheck({
        cid: C,
        plan,
        observe,
        sample: async () => frame,
        start(...args) {
          ++starts;
          return startCheckThread(...args);
        },
      });
      assert.equal(starts, 1);
      assert.deepEqual(result.trust, stable);
      if (proposalFiles.length) assert.equal(result.response, '"PASS"');
      else
        assert.deepEqual(
          JSON.parse(result.response).rules.map(({ code }) => code),
          ["missing.0", "missing.1"],
        );
      assert.deepEqual(await stdio(C, frame), {
        stdout: `${result.response}\n`,
        stderr: "",
        code: 0,
      });
      console.log(
        "Authorized port + stdio byte match:",
        proposalFiles.length ? "PASS" : "FAIL",
        `(port ${Math.round(performance.now() - startTime)} ms including stdio comparison)`,
      );
    }
    assert.equal(before, await computeDirectoryCid(snapshot));
    assert.equal(existsSync(writeSentinel), false);
    assert.equal(network, 1);
    const bad = join(root, "bad-bundle");
    writeBundleManifest(bad, {
      title: "Forbidden external entry",
      entry: "check.json",
      contentType: "application/json",
    });
    await writeFile(join(bad, "check.json"), JSON.stringify(plan));
    await writeFile(join(bad, "untrusted.js"), "not executed");
    await assert.rejects(loadCheckBundle(await persistIpabObject(bad)), {
      code: "CHECK_BUNDLE_FILES",
    });
    console.log(
      "Isolation controls: unchanged snapshot, refused junction/script, no host write/network, empty thread environment.",
    );
    assert.deepEqual(await stdio(A, "{}"), {
      stdout: "",
      stderr: "CHECK_TRUST_DENIED\n",
      code: 1,
    });
    const resultDir = join(root, "result");
    await mkdir(resultDir);
    writeBundleManifest(resultDir, {
      title: "Check Result",
      entry: "result.json",
      contentType: "application/json",
    });
    await writeFile(join(resultDir, "result.json"), JSON.stringify(result));
    const resultCid = await persistIpabObject(resultDir);
    await adversarialObservations(reader, cold, observe, X, plan, resultCid);
    await stopHost();
    await startHost();
    await verifyIpabRetention(resultCid);
    console.log("Result retained across isolated host restart:", resultCid);
    if (process.argv.includes("--tower")) await runRealTower(C);
  }
} finally {
  try {
    await stopHost();
  } finally {
    if (listener?.listening)
      await new Promise((resolve, reject) =>
        listener.close((error) => (error ? reject(error) : resolve())),
      );
    await rm(root, { recursive: true, force: true });
  }
}
