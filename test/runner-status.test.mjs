import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import {
  createTask,
  importPreset,
  initProject,
  inspectRunner,
  loadLedgerState,
  pauseRunner,
  setRoleModel,
  withExclusiveLock,
} from "../lib/core.mjs";

const repo = resolve(import.meta.dirname, "..");
const bin = join(repo, "bin", "silvermoon.mjs");
const pause = {
  paused: true,
  reason: "maintenance",
  updatedAt: "2026-01-01T00:02:05.000Z",
};
const running = { paused: false, reason: null, updatedAt: null };
const startedAt = "2026-01-01T00:00:00.000Z";
const now = Date.parse(pause.updatedAt);
const record = {
  pid: process.pid,
  ownerToken: "private-token",
  startedAt,
  createdAt: startedAt,
  renewedAt: "2026-01-01T00:02:00.000Z",
  leaseMs: 60_000,
  adapter: "mock",
  concurrency: 2,
};
const makeBytes = (meta) => Buffer.from(JSON.stringify(meta));
const failure = (code) => Object.assign(new Error(code), { code });

function fixture(t) {
  const tmp = join(repo, ".test-tmp");
  mkdirSync(tmp, { recursive: true });
  const root = mkdtempSync(join(tmp, "runner-status-"));
  const cleanup = [];
  t.after(async () => {
    try {
      for (const stop of cleanup) await stop();
    } finally {
      rmSync(root, { force: true, recursive: true });
    }
  });
  const home = join(root, "home");
  const ledger = join(root, "ledger");
  mkdirSync(home);
  const env = { ...process.env, SILVERMOON_HOME: home };
  delete env.SILVERMOON_LEDGER;
  delete env.SILVERMOON_ADAPTER;
  return {
    root,
    home,
    ledger,
    env,
    cleanup,
    lock: join(ledger, ".runner.lock"),
  };
}

function cli(f, ...args) {
  return spawnSync(process.execPath, [bin, ...args, "--ledger", f.ledger], {
    env: f.env,
    encoding: "utf8",
    timeout: 15_000,
    windowsHide: true,
  });
}

function output(res) {
  assert.ifError(res.error);
  assert.equal(res.status, 0, res.stderr);
  return JSON.parse(res.stdout);
}

test("Runner observation combines pause, liveness, timing and legacy metadata (A01/A02/A05-A08/A10/A12)", (t) => {
  const f = fixture(t);
  mkdirSync(f.ledger);
  const inspect = (state, options = {}) =>
    inspectRunner(f.ledger, state, {
      now,
      probePid: () => assert.fail("Unexpected PID probe"),
      ...options,
    });
  const stopped = {
    ...pause,
    status: "stopped",
    running: false,
    pid: null,
    startedAt: null,
    uptimeMs: null,
    adapter: null,
    concurrency: null,
    diagnostic: null,
  };
  assert.deepEqual(inspect(pause), stopped);
  writeFileSync(f.lock, makeBytes(record));
  const alive = { probePid: (pid) => assert.equal(pid, record.pid) };
  const live = {
    ...pause,
    status: "running",
    running: true,
    pid: record.pid,
    startedAt,
    uptimeMs: 125_000,
    adapter: "mock",
    concurrency: 2,
    diagnostic: null,
  };
  assert.deepEqual(inspect(pause, alive), live);
  assert.deepEqual(
    inspect(running, { ...alive, now: Date.parse(startedAt) - 1 }),
    {
      ...live,
      ...running,
      uptimeMs: 0,
    },
  );
  assert.deepEqual(
    inspect(pause, {
      probePid: () => {
        throw failure("ESRCH");
      },
    }),
    {
      ...stopped,
      status: "stale",
      pid: record.pid,
      diagnostic: "stale-lock",
    },
  );
  assert.deepEqual(readFileSync(f.lock), makeBytes(record));
  const unknown = { ...stopped, status: "unknown", running: null };
  for (const [code, diagnostic] of [
    ["EPERM", "probe-denied"],
    ["EIO", "probe-failed"],
  ]) {
    assert.deepEqual(
      inspect(pause, {
        probePid: () => {
          throw failure(code);
        },
      }),
      {
        ...unknown,
        diagnostic,
      },
    );
  }
  assert.deepEqual(inspect(pause, { ...alive, now: now + record.leaseMs }), {
    ...unknown,
    diagnostic: "renewal-expired",
  });
  const legacy = { ...record };
  for (const key of ["startedAt", "adapter", "concurrency"]) delete legacy[key];
  writeFileSync(f.lock, makeBytes(legacy));
  assert.deepEqual(inspect(pause, alive), {
    ...live,
    adapter: null,
    concurrency: null,
    diagnostic: "legacy-config-unavailable",
  });
});

test("Runner observer never probes malformed or unreadable locks and bounds owner retries (A09/A11)", (t) => {
  const f = fixture(t);
  mkdirSync(f.ledger);
  let probes = 0;
  const probePid = () => {
    probes += 1;
  };
  const inspect = (options = {}) =>
    inspectRunner(f.ledger, running, { now, probePid, ...options });
  for (const data of [
    "",
    "{",
    Buffer.from([0xff]),
    Buffer.alloc(16 * 1024 + 1, 0x20),
    ...[
      { pid: 0 },
      { pid: -1 },
      { pid: 2 ** 31 },
      { pid: 1.5 },
      { ownerToken: " " },
      { createdAt: "2026-02-30T00:00:00.000Z" },
      { renewedAt: "yesterday" },
      { leaseMs: 0 },
      { adapter: "bad/id" },
      { concurrency: 0 },
      { startedAt: record.renewedAt },
    ].map((patch) => makeBytes({ ...record, ...patch })),
  ]) {
    writeFileSync(f.lock, data);
    const result = inspect();
    assert.equal(result.diagnostic, "lock-invalid");
    assert.equal(result.running, null);
    assert.ok(!JSON.stringify(result).includes(record.ownerToken));
  }
  rmSync(f.lock);
  mkdirSync(f.lock);
  assert.equal(inspect().diagnostic, "lock-unreadable");
  rmSync(f.lock, { recursive: true });
  const target = join(f.root, "lock-target");
  if (process.platform === "win32") {
    mkdirSync(target);
    symlinkSync(target, f.lock, "junction");
  } else {
    writeFileSync(target, makeBytes(record));
    symlinkSync(target, f.lock);
  }
  assert.equal(inspect().diagnostic, "lock-unreadable");
  for (const code of ["EACCES", "EIO"]) {
    assert.equal(
      inspect({
        readLockBytes: () => {
          throw failure(code);
        },
      }).diagnostic,
      "lock-unreadable",
    );
  }
  if (process.platform === "linux") {
    rmSync(f.lock);
    const fifo = spawnSync("mkfifo", [f.lock], { encoding: "utf8" });
    assert.equal(fifo.status, 0, fifo.stderr);
    assert.equal(inspect().diagnostic, "lock-unreadable");
    if (process.getuid() !== 0) {
      rmSync(f.lock);
      writeFileSync(f.lock, makeBytes(record));
      chmodSync(f.lock, 0o000);
      assert.equal(inspect().diagnostic, "lock-unreadable");
    }
  }
  assert.equal(probes, 0);

  const other = { ...record, ownerToken: "second-owner", pid: 123 };
  for (const [reads, status, pid] of [
    [[record, other, other, other], "running", other.pid],
    [[record, null, null], "stopped", null],
    [[record, other, other, record], "unknown", null],
  ]) {
    let read = 0;
    const result = inspect({
      readLockBytes: () => {
        const meta = reads[read++];
        if (!meta) throw failure("ENOENT");
        return makeBytes(meta);
      },
    });
    assert.equal(read, reads.length);
    assert.equal(result.status, status);
    assert.equal(result.pid, pid);
    if (status === "unknown") assert.equal(result.diagnostic, "lock-changing");
  }
});

test("Status CLI is read-only, needs no adapter, and reports corruption (A04/A13/A14)", async (t) => {
  const f = fixture(t);
  assert.notEqual(cli(f, "runner-status", "--json").status, 0);
  await initProject({
    ledgerDir: f.ledger,
    slug: "demo",
    goal: "Observe runner",
  });
  for (const [command, ...args] of [
    ["runner-status"],
    ["show-status", "--adapter", "copilot"],
  ]) {
    assert.equal(
      output(cli(f, command, ...args, "--json")).runner.status,
      "stopped",
    );
  }
  await pauseRunner({ ledgerDir: f.ledger, reason: pause.reason });
  const sequence = loadLedgerState(f.ledger).latestSeq;
  const timestamp = new Date(Date.now() - 125_000).toISOString();
  const bytes = makeBytes({
    ...record,
    createdAt: timestamp,
    startedAt: timestamp,
    renewedAt: new Date().toISOString(),
  });
  writeFileSync(f.lock, bytes);
  const query = output(cli(f, "runner-status", "--json")).runner;
  const overview = output(
    cli(f, "show-status", "--adapter", "other", "--json"),
  );
  assert.deepEqual({ ...overview.runner, uptimeMs: query.uptimeMs }, query);
  assert.equal(overview.latestSeq, sequence);
  assert.equal(query.status, "running");
  assert.equal(query.paused, true);
  assert.equal(query.adapter, "mock");
  const text = cli(f, "runner-status").stdout;
  for (const expected of [
    "Runner: running",
    "Paused: yes",
    `PID: ${record.pid}`,
    timestamp,
    "Adapter: mock",
    "Concurrency: 2",
    "Diagnostic: none",
  ]) {
    assert.ok(text.includes(expected), text);
  }
  assert.match(text, /Uptime: 2m \d{2}s/);
  assert.deepEqual(readFileSync(f.lock), bytes);
  assert.equal(loadLedgerState(f.ledger).latestSeq, sequence);
  writeFileSync(join(f.ledger, "events", "current.jsonl"), "{corrupt}\n");
  const bad = cli(f, "runner-status", "--json");
  assert.notEqual(bad.status, 0);
  assert.equal(JSON.parse(bad.stderr).ok, false);
});

async function until(predicate, description, ms = 10_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (predicate()) return;
    await delay(25);
  }
  assert.fail(`Timed out waiting for ${description}`);
}

test("Runner renews metadata without changing ownership or configuration; ledger locks stay unchanged (A03/A14)", async (t) => {
  const f = fixture(t);
  await withExclusiveLock(
    f.lock,
    async ({ ownerToken }) => {
      const initial = JSON.parse(readFileSync(f.lock));
      await until(
        () => JSON.parse(readFileSync(f.lock)).renewedAt > initial.renewedAt,
        "renewal",
      );
      const renewed = JSON.parse(readFileSync(f.lock));
      assert.deepEqual(
        { ...renewed, renewedAt: initial.renewedAt },
        {
          ownerToken,
          pid: process.pid,
          createdAt: initial.createdAt,
          renewedAt: initial.renewedAt,
          startedAt: initial.createdAt,
          leaseMs: 60_000,
          adapter: "mock",
          concurrency: 2,
        },
      );
    },
    {
      renewIntervalMs: 20,
      runnerInfo: {
        adapter: "mock",
        concurrency: 2,
        pid: 0,
        ownerToken: "override",
        leaseMs: 0,
      },
    },
  );
  assert.equal(existsSync(f.lock), false);
  const ledgerLock = join(f.ledger, ".ledger.lock");
  await withExclusiveLock(ledgerLock, () => {
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(ledgerLock))).sort(), [
      "createdAt",
      "leaseMs",
      "ownerToken",
      "pid",
      "renewedAt",
    ]);
  });
});

async function startRunner(f, mode) {
  const ready = join(f.root, "ready");
  const release = join(f.root, "release");
  const attempts = join(f.root, "attempts");
  const adapter = join(f.root, "adapter.mjs");
  writeFileSync(
    adapter,
    `
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
const pkt = JSON.parse(readFileSync(0, "utf8"));
if (!pkt.taskId) throw new Error("Missing dispatch task");
writeFileSync(${JSON.stringify(ready)}, "ready");
const deadline = Date.now() + 20000;
while (!existsSync(${JSON.stringify(release)})) {
  if (Date.now() > deadline) throw new Error("No release signal");
  await setTimeout(25);
}
const worker = (...args) => {
  const res = spawnSync(process.execPath, [pkt.cliPath, "worker", "--as", pkt.role,
    "--ledger", pkt.ledgerDir, ...args, "--json"], { encoding: "utf8" });
  if (res.status !== 0) throw new Error(res.stderr || res.stdout);
  return JSON.parse(res.stdout);
};
const draft = worker("prepare-draft", "--task", pkt.taskId, "--stage", pkt.stageId);
writeFileSync(join(draft.deliverableDir, "index.md"), "# Test Runner dispatch\\n");
worker("propose-stage", "--task", pkt.taskId, "--stage", pkt.stageId, "--from", draft.deliverableDir);
`,
  );
  writeFileSync(
    join(f.home, "config.json"),
    JSON.stringify({
      adapters: { mock: { executable: process.execPath, args: [adapter] } },
    }),
  );
  await initProject({ ledgerDir: f.ledger, slug: "demo", goal: "One Runner" });
  await importPreset({
    ledgerDir: f.ledger,
    presetRef: "software-dev",
    skillRoot: repo,
  });
  await setRoleModel({
    ledgerDir: f.ledger,
    harness: "mock",
    role: "pm",
    model: "test-model",
  });
  await createTask({
    ledgerDir: f.ledger,
    title: "Work",
    templateId: "bug",
    workspace: { mode: "none" },
    activate: true,
  });

  const preload = join(f.root, "fault.mjs");
  if (mode) {
    writeFileSync(
      preload,
      `
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
const rename = fs.renameSync;
let writes = 0;
fs.renameSync = (src, dest) => {
  if (dest === ${JSON.stringify(f.lock)}) {
    fs.writeFileSync(${JSON.stringify(attempts)}, String(++writes));
    if (${mode === "initial"} || writes > 1) {
      throw Object.assign(new Error("Fixture write failure"), { code: "EACCES" });
    }
  }
  return rename(src, dest);
};
syncBuiltinESMExports();
const interval = globalThis.setInterval;
globalThis.setInterval = (fn, ms, ...args) => interval(fn, ms === 5000 ? 50 : ms, ...args);
`,
    );
  }

  const args = [
    "run",
    "--adapter",
    "mock",
    "--concurrency",
    "2",
    "--max-steps",
    "1",
    "--json",
  ];
  const child = spawn(
    process.execPath,
    [
      ...(mode ? ["--import", pathToFileURL(preload).href] : []),
      bin,
      ...args,
      "--ledger",
      f.ledger,
    ],
    {
      env: f.env,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let stdout = "";
  let stderr = "";
  let closed = false;
  child.stdout.setEncoding("utf8").on("data", (chunk) => {
    stdout += chunk;
  });
  child.stderr.setEncoding("utf8").on("data", (chunk) => {
    stderr += chunk;
  });
  let spawnError;
  child.on("error", (error) => {
    spawnError = error;
  });
  const exited = new Promise((resolveExit) =>
    child.once("close", (status) => {
      closed = true;
      resolveExit({ status, stdout, stderr, error: spawnError });
    }),
  );
  const signal = () => writeFileSync(release, "release");
  // Release the adapter first even if a test assertion fails, then contain a hung Runner.
  f.cleanup.push(async () => {
    if (!closed) {
      signal();
      await Promise.race([exited, delay(2_000, null, { ref: false })]);
      if (!closed) child.kill();
      await exited;
    }
  });
  await until(() => {
    assert.equal(closed, false, stderr);
    return existsSync(ready);
  }, "adapter readiness");
  return { args, attempts, child, exited, signal, isClosed: () => closed };
}

test("Built CLI enforces one Runner then releases on a normal --max-steps 1 exit (A04/D03)", async (t) => {
  const f = fixture(t);
  const r = await startRunner(f);
  const before = JSON.parse(readFileSync(f.lock));
  const seq = loadLedgerState(f.ledger).latestSeq;
  const other = cli(f, ...r.args);
  assert.equal(other.status, 1, other.stderr);
  assert.equal(JSON.parse(other.stderr).code, "LOCK_TIMEOUT");
  const status = output(cli(f, "runner-status", "--json"));
  const overview = output(
    cli(f, "show-status", "--adapter", "copilot", "--json"),
  );
  assert.equal(status.runner.status, "running");
  assert.equal(status.runner.pid, r.child.pid);
  assert.equal(status.runner.adapter, "mock");
  assert.equal(status.runner.concurrency, 2);
  assert.equal(status.runner.startedAt, before.startedAt);
  assert.equal(overview.runner.pid, r.child.pid);
  assert.equal(overview.runner.adapter, "mock");
  const after = JSON.parse(readFileSync(f.lock));
  assert.ok(after.renewedAt >= before.renewedAt);
  assert.deepEqual({ ...after, renewedAt: before.renewedAt }, before);
  assert.equal(loadLedgerState(f.ledger).latestSeq, seq);
  r.signal();
  await until(r.isClosed, "normal Runner exit");
  const summary = output(await r.exited);
  assert.equal(summary.stepsExecuted, 1);
  assert.equal(summary.dispatches[0].outcome, "completed");
  assert.equal(existsSync(f.lock), false);
  assert.equal(
    output(cli(f, "runner-status", "--json")).runner.status,
    "stopped",
  );
  t.diagnostic(
    "Second Runner: LOCK_TIMEOUT; first Runner: exit 0, stepsExecuted=1, lock removed, status=stopped.",
  );
});

for (const mode of ["initial", "renewal"]) {
  test(`Runner ${mode} write failure keeps mutex and warnings out of JSON (A15)`, async (t) => {
    const f = fixture(t);
    const r = await startRunner(f, mode);
    if (mode === "renewal") {
      await until(
        () => Number(readFileSync(r.attempts, "utf8")) >= 4,
        "multiple renewal failures",
      );
    }
    const other = cli(f, ...r.args);
    assert.equal(other.status, 1);
    assert.equal(JSON.parse(other.stderr).code, "LOCK_TIMEOUT");
    r.signal();
    await until(r.isClosed, "Runner exit after failed diagnostic write");
    const result = await r.exited;
    const summary = output(result);
    assert.equal(summary.stepsExecuted, 1);
    assert.equal(summary.dispatches[0].outcome, "completed");
    const warnings = result.stderr
      .split("\n")
      .filter((line) => line.includes("RUNNER_LOCK_DIAGNOSTIC"));
    assert.ok(
      warnings.some((line) =>
        line.includes(mode === "initial" ? "initial write" : "renewal"),
      ),
    );
    assert.ok(warnings.length <= (mode === "initial" ? 2 : 1), result.stderr);
  });
}
