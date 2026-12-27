import assert from "node:assert/strict";
import { ChildProcess, spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import fs, {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { ServerResponse } from "node:http";
import { syncBuiltinESMExports } from "node:module";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import {
  closeTask,
  createTask,
  guardProjectAccess,
  importPreset,
  initProject,
  inspectRunner,
  loadLedgerState,
  pauseRunner,
  proposeStage,
  readEvents,
  resumeRunner,
  setRoleModel,
  waitForLedgerEvent,
  withExclusiveLock,
  withOsMutex,
} from "../lib/core.mjs";
import { startDispatch } from "../src/dispatch-launch.mjs";
import { inspectRunnerExecutions } from "../src/runner-status.mjs";
import { startStatusServer } from "../src/status-server.mjs";
import { cliEnv } from "./cli-env.mjs";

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
const execution = (taskId) => ({
  taskId,
  stageId: "work",
  role: "pm",
  action: "propose",
});
const sidecar = (f) => join(f.ledger, ".runner-executions.json");

function fixture(t, projects = false) {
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
  const ledger = projects
    ? join(home, "projects", "demo")
    : join(root, "ledger");
  mkdirSync(home);
  const env = cliEnv({ SILVERMOON_HOME: home });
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

function setConcurrency(f, value) {
  return output(
    cli(f, "set-runner-concurrency", "--concurrency", String(value), "--json"),
  );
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
    activeWorkers: null,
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
    activeWorkers: null,
    diagnostic: null,
  };
  assert.deepEqual(inspect(pause, alive), live);
  writeFileSync(f.lock, makeBytes({ ...record, activeWorkers: 3 }));
  assert.deepEqual(inspect(pause, alive), { ...live, activeWorkers: 3 });
  writeFileSync(f.lock, makeBytes(record));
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
      { activeWorkers: -1 },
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
    assert.equal(result.activeWorkers, null);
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

function observeExecutions(f, runner, expected, pauseState = running) {
  return until(
    () => {
      assert.equal(runner.isClosed(), false, runner.stderr());
      const observed = inspectRunnerExecutions(f.ledger, pauseState);
      return (
        observed.runner.pid === runner.child.pid &&
        isDeepStrictEqual(observed.executions, expected)
      );
    },
    `Runner to publish executions ${JSON.stringify(expected)}`,
  );
}

test("Execution observation rejects unsafe or inconsistent sidecar samples without changing Runner diagnostics", (t) => {
  const f = fixture(t);
  mkdirSync(f.ledger);
  const ref = randomUUID();
  const initial = { ...record, executionRef: ref, activeWorkers: 3 };
  const file = sidecar(f);
  const snapshot = {
    version: 1,
    ref,
    items: [
      execution("7"),
      { ...execution("52"), dispatchId: "PRIVATE" },
      execution("52"),
    ],
  };
  const observe = (options) =>
    inspectRunnerExecutions(f.ledger, pause, { now, ...options });
  const write = (meta = initial, data = makeBytes(snapshot)) => {
    writeFileSync(f.lock, makeBytes(meta));
    writeFileSync(file, data);
  };
  assert.deepEqual(observe().executions, []);
  write();
  const expected = [execution("52"), execution("52"), execution("7")];
  assert.deepEqual(observe().executions, expected);
  assert.equal(observe().runner.paused, true);
  const expires = Date.parse(initial.renewedAt) + 60_000;
  assert.deepEqual(observe({ now: expires - 100 }).executions, expected);
  assert.deepEqual(observe({ now: expires }).executions, expected);
  assert.equal(observe({ now: expires + 1 }).executions, null);
  assert.equal(
    observe({
      probePid: () => {
        throw failure("ESRCH");
      },
    }).executions,
    null,
  );
  for (const meta of [
    { executionRef: undefined },
    { adapter: undefined, concurrency: undefined },
    { executionRef: "invalid" },
    { activeWorkers: 2 },
    { renewedAt: new Date(now + 1).toISOString() },
    { leaseMs: 60_001 },
  ]) {
    write({ ...initial, ...meta });
    const observed = observe();
    assert.equal(observed.runner.status, "running");
    assert.equal(observed.executions, null);
  }
  for (const data of [
    Buffer.from([0xff]),
    "{",
    Buffer.alloc(1024 * 1024 + 1, 32),
    ...[
      { version: 2 },
      { ref: randomUUID() },
      { items: {} },
      ...[
        { taskId: 7 },
        { taskId: "0" },
        { stageId: "../stage" },
        { role: "pm\n" },
        { action: "apply" },
      ].map((fields) => ({ items: [{ ...execution("7"), ...fields }] })),
    ].map((fields) => makeBytes({ ...snapshot, ...fields })),
  ]) {
    write(initial, data);
    assert.equal(observe().runner.diagnostic, null);
    assert.equal(observe().executions, null);
  }
  write();
  const alternate = { ...initial, executionRef: randomUUID() };
  for (const changed of [
    alternate,
    { ...alternate, ownerToken: "new" },
    { ...alternate, pid: process.pid + 1 },
    { ...alternate, startedAt: record.renewedAt, createdAt: record.renewedAt },
  ]) {
    let reads = 0;
    const options = {
      probePid() {},
      readLockBytes() {
        if (++reads === 2)
          write(changed, makeBytes({ ...snapshot, ref: changed.executionRef }));
        return makeBytes(reads === 1 ? initial : changed);
      },
    };
    assert.deepEqual(observe(options).executions, expected);
    assert.equal(reads, 4);
    write();
  }
  let reads = 0;
  const racing = observe({
    readLockBytes: () => makeBytes(++reads % 2 ? initial : alternate),
  });
  assert.equal(racing.executions, null);
  assert.equal(racing.runner.diagnostic, null);
  assert.equal(reads, 4);
  rmSync(file);
  mkdirSync(file);
  assert.equal(observe().executions, null);
  rmSync(file, { recursive: true });
  if (process.platform !== "win32") {
    const other = join(f.root, "other.json");
    writeFileSync(other, makeBytes(snapshot));
    symlinkSync(other, file);
    assert.equal(observe().executions, null);
  }
});

test("Initial execution recovery and cleanup do not replace another owner", async (t) => {
  const f = fixture(t);
  const rename = fs.renameSync;
  let attempts = 0;
  const fault = t.mock.method(fs, "renameSync", (source, target) => {
    if (target === f.lock && ++attempts === 1) throw failure("EIO");
    return rename(source, target);
  });
  const warn = t.mock.method(console, "error", () => {});
  syncBuiltinESMExports();
  let foreign;
  try {
    await withExclusiveLock(
      f.lock,
      async ({ publishExecutions }) => {
        assert.equal(
          inspectRunnerExecutions(f.ledger, running).executions,
          null,
        );
        publishExecutions([execution("52")]);
        foreign = {
          ...JSON.parse(readFileSync(f.lock)),
          ownerToken: "foreign-owner",
        };
        writeFileSync(f.lock, JSON.stringify(foreign));
        await until(
          () =>
            warn.mock.calls.some(({ arguments: [line] }) =>
              line.includes("renewal"),
            ),
          "renewal checks ownership",
        );
        assert.equal(attempts, 1);
        assert.equal(existsSync(sidecar(f)), false);
      },
      {
        renewIntervalMs: 20,
        runnerInfo: { adapter: "mock", concurrency: 1, activeWorkers: 1 },
      },
    );
    assert.deepEqual(JSON.parse(readFileSync(f.lock)), foreign);
  } finally {
    fault.mock.restore();
    syncBuiltinESMExports();
  }
});

for (const replaced of [true, false]) {
  test(`Runner does not dispatch when the initial lock takeover ${replaced ? "loses ownership" : "cannot be written"}`, async (t) => {
    const f = fixture(t);
    const before = makeBytes(record);
    const foreign = makeBytes({ ...record, ownerToken: "foreign-owner" });
    mkdirSync(f.ledger);
    writeFileSync(f.lock, before);
    const rename = fs.renameSync;
    let attempts = 0;
    const fault = t.mock.method(fs, "renameSync", (source, target) => {
      if (target !== f.lock) return rename(source, target);
      if (++attempts === 1 && replaced) writeFileSync(f.lock, foreign);
      throw failure("EIO");
    });
    syncBuiltinESMExports();
    try {
      await assert.rejects(
        withExclusiveLock(
          f.lock,
          () => assert.fail("dispatched without a lease"),
          {
            runnerInfo: { adapter: "mock", concurrency: 1, activeWorkers: 0 },
          },
        ),
        { code: replaced ? "LOCK_CHANGED" : "EIO" },
      );
      assert.equal(attempts, replaced ? 1 : 2);
      assert.deepEqual(readFileSync(f.lock), replaced ? foreign : before);
      assert.equal(existsSync(sidecar(f)), false);
      await withOsMutex(f.lock, () => {});
    } finally {
      fault.mock.restore();
      syncBuiltinESMExports();
    }
  });
}

test("Execution publications withdraw failed references, recover the latest set and preserve lock limits", async (t) => {
  const f = fixture(t);
  const file = sidecar(f);
  const meta = () => JSON.parse(readFileSync(f.lock));
  const sample = () => inspectRunnerExecutions(f.ledger, running).executions;
  await withExclusiveLock(
    f.lock,
    async ({ publishExecutions, publishRunnerMetrics }) => {
      assert.deepEqual(sample(), []);
      publishExecutions([execution("52"), execution("52")]);
      assert.deepEqual(sample(), [execution("52"), execution("52")]);
      publishExecutions([execution("52")]);
      assert.deepEqual(sample(), [execution("52")]);
      const original = meta().executionRef;
      publishExecutions([execution("7")]);
      assert.notEqual(meta().executionRef, original);
      assert.deepEqual(sample(), [execution("7")]);
      rmSync(file);
      mkdirSync(file);
      publishExecutions([execution("8")]);
      assert.equal(meta().executionRef, undefined);
      assert.equal(sample(), null);
      publishRunnerMetrics({ concurrency: 2, activeWorkers: 2 });
      assert.equal(meta().executionRef, undefined);
      rmSync(file, { recursive: true });
      await until(
        () => sample()?.[0]?.taskId === "8",
        "execution retry on renewal",
      );
      const ref = meta().executionRef;
      publishRunnerMetrics({ concurrency: 1, activeWorkers: 2 });
      assert.equal(meta().executionRef, ref);
      const beforeFailure = meta();
      const rename = fs.renameSync;
      let denyLock = true;
      const injected = t.mock.method(fs, "renameSync", (source, target) => {
        if ((denyLock && target === f.lock) || target === file)
          throw failure("EIO");
        return rename(source, target);
      });
      syncBuiltinESMExports();
      try {
        publishExecutions([execution("9")]);
        assert.deepEqual(meta(), beforeFailure);
        publishRunnerMetrics({ concurrency: 3, activeWorkers: 2 });
        assert.deepEqual(meta(), beforeFailure);
        denyLock = false;
        publishRunnerMetrics({ concurrency: 4, activeWorkers: 2 });
        assert.equal(meta().executionRef, undefined);
        assert.equal(sample(), null);
      } finally {
        injected.mock.restore();
        syncBuiltinESMExports();
      }
      await until(
        () => sample()?.[0]?.taskId === "9",
        "newest set after lock write failure",
      );
      publishExecutions(Array(20_000).fill(execution("52")));
      assert.equal(meta().executionRef, undefined);
      assert.equal(sample(), null);
    },
    {
      renewIntervalMs: 20,
      runnerInfo: { adapter: "mock", concurrency: 1, activeWorkers: 2 },
    },
  );
  assert.equal(existsSync(file), false);
  assert.deepEqual(sample(), []);
  await withExclusiveLock(
    f.lock,
    () => {
      assert.equal(meta().executionRef, undefined);
      const observed = inspectRunnerExecutions(f.ledger, running);
      assert.equal(observed.runner.diagnostic, null);
      assert.equal(observed.executions, null);
    },
    {
      runnerInfo: {
        adapter: "a".repeat(16_110),
        concurrency: 1,
        activeWorkers: 0,
      },
    },
  );
});

test("Launch callbacks follow the built-in receipt and process exit, not inherited pipe close", async (t) => {
  const f = fixture(t);
  mkdirSync(f.ledger);
  const ready = join(f.root, "ready");
  const confirm = join(f.root, "confirm");
  const exit = join(f.root, "exit");
  const close = join(f.root, "close");
  const storage = { paths: { configHome: { path: f.home } } };
  const packet = () => ({
    ...execution("1"),
    dispatchId: `dsp_${randomUUID()}`,
    ledgerDir: f.ledger,
    workspace: { cwd: f.ledger },
    eventWatermark: 0,
    inputs: [],
  });
  const code = `
    import { spawn } from "node:child_process";
    import { existsSync, readFileSync, writeFileSync, writeSync } from "node:fs";
    import { setTimeout } from "node:timers/promises";
    const [ready, confirm, exit, close] = process.argv.slice(1);
    readFileSync(0);
    const wait = async (file) => {
      for (let i = 0; i < 500 && !existsSync(file); i++) await setTimeout(20);
    };
    writeFileSync(ready, "ready");
    await wait(confirm);
    writeSync(3, "started\\n");
    await wait(exit);
    spawn(process.execPath, ["-e", \`
      const fs = require("node:fs");
      const close = process.argv[1];
      const timer = setInterval(() => { if (fs.existsSync(close)) process.exit(0); }, 20);
      setTimeout(() => clearInterval(timer), 10000).unref();
    \`, close], { stdio: ["ignore", "inherit", "inherit"] }).unref();
    process.exit(17);
  `;
  const timeline = [];
  let finishWindowsClose;
  let signalled;
  const emit = ChildProcess.prototype.emit;
  t.mock.method(ChildProcess.prototype, "emit", function (type, ...args) {
    if (type === "spawn" && this.spawnargs?.includes("signal-fixture"))
      signalled = this;
    if (
      process.platform === "win32" &&
      type === "close" &&
      this.spawnargs?.includes(ready)
    ) {
      // Windows can close the adapter's pipes even when a descendant inherits stdio.
      finishWindowsClose = () => emit.call(this, type, ...args);
      return true;
    }
    const result = emit.call(this, type, ...args);
    if (type === "exit" && this.spawnargs?.includes("late-fixture"))
      this.stdio[3].emit("data", "started\n");
    return result;
  });
  const run = startDispatch(
    {
      executable: process.execPath,
      args: ["--input-type=module", "-e", code, ready, confirm, exit, close],
      source: "builtin",
    },
    packet(),
    storage,
    undefined,
    {
      onStarted: () => timeline.push("start"),
      onEnded: () => timeline.push("end"),
    },
  ).then((result) => {
    timeline.push("close");
    return result;
  });
  try {
    await until(() => existsSync(ready), "adapter before receipt");
    assert.deepEqual(timeline, []);
    writeFileSync(confirm, "");
    await until(() => timeline.length, "launch confirmation");
    assert.deepEqual(timeline, ["start"]);
    writeFileSync(exit, "");
    await until(() => timeline.includes("end"), "first exit");
    assert.deepEqual(timeline, ["start", "end"]);
  } finally {
    for (const path of [confirm, exit, close]) writeFileSync(path, "");
    if (process.platform === "win32") {
      await until(() => finishWindowsClose, "deferred Windows close");
      finishWindowsClose();
    }
  }
  assert.equal((await run).status, 17);
  assert.deepEqual(timeline, ["start", "end", "close"]);
  for (const [adapter, pkt] of [
    [{ executable: "", args: [], source: "custom" }, packet()],
    [
      { executable: join(f.root, "missing"), args: [], source: "custom" },
      packet(),
    ],
    [
      {
        executable: process.execPath,
        args: ["-e", 'require("node:fs").writeSync(3, "invalid")'],
        source: "builtin",
      },
      packet(),
    ],
    [
      {
        executable: process.execPath,
        args: [
          "-e",
          'require("node:fs").readFileSync(0); setInterval(() => {}, 50)',
        ],
        source: "custom",
      },
      { ...packet(), dispatchId: "invalid" },
    ],
  ]) {
    const result = await startDispatch(adapter, pkt, storage, undefined, {
      onStarted: () => assert.fail("Unconfirmed launch"),
      onEnded: () => assert.fail("Unconfirmed exit"),
    });
    assert.ok(result.error);
  }
  const late = await startDispatch(
    {
      executable: process.execPath,
      args: ["-e", 'require("node:fs").readFileSync(0)', "late-fixture"],
      source: "builtin",
    },
    packet(),
    storage,
    undefined,
    {
      onStarted: () => assert.fail("Late acknowledgment after exit"),
    },
  );
  assert.equal(late.status, 0);
  const events = [];
  const signalResult = startDispatch(
    {
      executable: process.execPath,
      args: [
        "-e",
        'require("node:fs").readFileSync(0); setInterval(() => {}, 50)',
        "signal-fixture",
      ],
      source: "custom",
    },
    packet(),
    storage,
    undefined,
    {
      onStarted: () => events.push("start"),
      onEnded: () => events.push("end"),
    },
  );
  try {
    await until(
      () => signalled && events.length,
      "custom adapter stdin confirmation",
    );
    assert.deepEqual(events, ["start"]);
  } finally {
    signalled?.kill("SIGTERM");
  }
  assert.equal((await signalResult).signal, "SIGTERM");
  assert.deepEqual(events, ["start", "end"]);
});

async function controlledRunner(t, projects = false) {
  const f = fixture(t, projects);
  const adapter = join(f.root, "controlled.mjs");
  const file = (id, phase) => join(f.root, `${id}-${phase}`);
  const releaseAll = join(f.root, "release-all");
  writeFileSync(
    adapter,
    `
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
const pkt = JSON.parse(readFileSync(0, "utf8"));
const file = (phase) => join(${JSON.stringify(f.root)}, pkt.taskId + "-" + phase);
const start = file(pkt.stageId + "-started");
if (existsSync(start)) throw new Error("Duplicate dispatch for the task stage");
writeFileSync(start + ".tmp", JSON.stringify({ pid: process.pid, dispatchId: pkt.dispatchId }));
renameSync(start + ".tmp", start);
const wait = async (phase) => {
  const deadline = Date.now() + 45000;
  while (!existsSync(file(phase)) && !existsSync(${JSON.stringify(releaseAll)})) {
    if (Date.now() > deadline) throw new Error("No release signal for " + phase);
    await setTimeout(15);
  }
};
await wait("submit");
if (pkt.taskTitle === "fail") process.exit(17);
const worker = (...args) => {
  const res = spawnSync(process.execPath, [pkt.cliPath, "worker", "--as", pkt.role,
    "--ledger", pkt.ledgerDir, ...args, "--json"], { encoding: "utf8" });
  if (res.status !== 0) throw new Error(res.stderr || res.stdout);
  return JSON.parse(res.stdout);
};
const identity = ["--task", pkt.taskId, "--stage", pkt.stageId];
if (pkt.taskTitle === "block") {
  const reasonFile = file("block-reason");
  writeFileSync(reasonFile, "Blocked during pause");
  worker("block-stage", ...identity, "--reason", reasonFile);
} else {
  const draft = worker("prepare-draft", ...identity);
  writeFileSync(join(draft.deliverableDir, "index.md"), "# Controlled dispatch\\n");
  worker("propose-stage", ...identity, "--from", draft.deliverableDir);
}
writeFileSync(file(pkt.stageId + "-submitted"), "submitted");
await wait("exit");
console.log(JSON.stringify({ dispatchId: pkt.dispatchId, usage: { input_tokens: Number(pkt.taskId) } }));
writeFileSync(file(pkt.stageId + "-exited"), "natural exit");
`,
  );
  writeFileSync(
    join(f.home, "config.json"),
    JSON.stringify({
      adapters: { mock: { executable: process.execPath, args: [adapter] } },
    }),
  );
  await initProject({
    ledgerDir: f.ledger,
    slug: "demo",
    goal: "Dynamic Runner",
  });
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
  const stage = (id = "work", approvers = []) => ({
    id,
    proposer: "pm",
    deliverable: id,
    approvers,
  });
  const task = async (options = {}) =>
    (
      await createTask({
        ledgerDir: f.ledger,
        title: "Controlled",
        activate: true,
        towerJson: { stages: [stage()] },
        ...options,
      })
    ).id;
  const gate = async () => {
    const id = await task({ towerJson: { stages: [stage("work", ["user"])] } });
    const draft = join(f.root, "gate");
    mkdirSync(draft, { recursive: true });
    writeFileSync(join(draft, "index.md"), "# User gate\n");
    await proposeStage({
      ledgerDir: f.ledger,
      taskId: id,
      stageId: "work",
      role: "pm",
      fromDir: draft,
    });
    return id;
  };
  const release = (id, phase) => writeFileSync(file(id, phase), "release");
  const finish = (id) => {
    release(id, "submit");
    release(id, "exit");
  };
  const start = (args = [], preload) =>
    launchCli(
      f,
      ["run", "--adapter", "mock", "--json", ...args],
      preload ? [preload] : [],
      releaseAll,
    );
  const metrics = () => {
    try {
      return JSON.parse(readFileSync(f.lock));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      return {};
    }
  };
  const observe = (runner, concurrency, activeWorkers) =>
    until(() => {
      assert.equal(runner.isClosed(), false, runner.stderr());
      const meta = metrics();
      return (
        meta.concurrency === concurrency && meta.activeWorkers === activeWorkers
      );
    }, `target ${concurrency}, active ${activeWorkers}`);
  const seen = (id, stagePhase = "work-started") =>
    existsSync(file(id, stagePhase));
  const started = async (id) => {
    await until(() => seen(id), `task ${id} start`);
    return JSON.parse(readFileSync(file(id, "work-started")));
  };
  const summary = async (runner) => {
    await until(runner.isClosed, "Runner released its lease");
    assert.equal(existsSync(f.lock), false);
    return output(await runner.exited);
  };
  return {
    f,
    task,
    stage,
    gate,
    release,
    finish,
    start,
    metrics,
    observe,
    seen,
    started,
    summary,
  };
}

test("Built CLI validates and authorizes concurrency before touching the ledger", async (t) => {
  const f = fixture(t);
  await initProject({ ledgerDir: f.ledger, slug: "demo" });
  const before = readEvents(f.ledger);
  const invalid = [
    [],
    ["--concurrency"],
    ["--concurrency="],
    ["--concurrency", ""],
    ["--concurrency", " 2 "],
    ["--concurrency", "2\n"],
    ["--concurrency", "2", "--concurrency", "3"],
    ...["0", "-1", "1.5", "1e2", "2x", "9007199254740992"].map((value) => [
      "--concurrency",
      value,
    ]),
  ];
  for (const args of invalid) {
    for (const command of [
      ["set-runner-concurrency"],
      ["run", "--dry-run"],
      ["run", "--if-not-running"],
    ]) {
      if (!args.length && command[0] === "run") continue;
      const result = cli(f, ...command, ...args, "--json");
      assert.ifError(result.error);
      assert.notEqual(result.status, 0, result.stdout);
      assert.equal(
        JSON.parse(result.stderr).code,
        "INVALID_ARGUMENT",
        result.stderr,
      );
      assert.match(result.stderr, /1\.\.9007199254740991/);
    }
  }
  const attempted = ["set-runner-concurrency", "--concurrency", "2", "--json"];
  const worker = cli(f, "worker", "--as", "dev", ...attempted);
  assert.notEqual(worker.status, 0);
  assert.match(worker.stderr, /command/i);
  for (const key of ["SILVERMOON_ROLE", "SILVERMOON_DISPATCH_ID"]) {
    const result = cli({ ...f, env: { ...f.env, [key]: "dev" } }, ...attempted);
    assert.notEqual(result.status, 0);
    assert.equal(JSON.parse(result.stderr).code, "WORKER_FORBIDDEN");
  }
  assert.deepEqual(readEvents(f.ledger), before);
  const first = setConcurrency(f, 4);
  const second = setConcurrency(f, 2);
  assert.deepEqual(first, {
    ok: true,
    concurrency: 4,
    seq: before.at(-1).seq + 1,
  });
  assert.deepEqual(second, { ok: true, concurrency: 2, seq: first.seq + 1 });
  assert.equal(existsSync(f.lock), false);
  assert.deepEqual(
    readEvents(f.ledger)
      .slice(-2)
      .map(({ type, actor, payload }) => [type, actor, payload.concurrency]),
    [
      ["runner.concurrency.set", "silvermoon", 4],
      ["runner.concurrency.set", "silvermoon", 2],
    ],
  );
});

test("Built CLI starts from ledger or a temporary override, then adopts newer setting sequences", async (t) => {
  const s = await controlledRunner(t);
  const { f } = s;
  const idle = async (target, args, check) => {
    const id = await s.gate();
    const before = readEvents(f.ledger);
    output(
      cli(
        f,
        "run",
        "--adapter",
        "mock",
        "--dry-run",
        "--concurrency",
        "6",
        "--json",
      ),
    );
    assert.equal(existsSync(f.lock), false);
    const runner = s.start(["--watch", ...args]);
    await s.observe(runner, target, 0);
    for (const command of [
      ["runner-status"],
      ["show-status", "--adapter", "mock"],
    ]) {
      const {
        runner: { concurrency, activeWorkers },
      } = output(cli(f, ...command, "--json"));
      assert.deepEqual([concurrency, activeWorkers], [target, 0]);
    }
    assert.deepEqual(readEvents(f.ledger), before);
    await check?.(runner);
    await closeTask({
      ledgerDir: f.ledger,
      taskId: id,
      resolution: "obsolete",
      reason: "Finish fixture",
    });
    assert.equal((await s.summary(runner)).stopReason, "done");
  };
  await idle(3, []);
  setConcurrency(f, 2);
  await idle(2, []);
  await idle(5, ["--concurrency", "5"], async (runner) => {
    const ordinary = await pauseRunner({
      ledgerDir: f.ledger,
      reason: "ordinary event",
    });
    assert.ok(ordinary.paused);
    await resumeRunner({ ledgerDir: f.ledger });
    assert.equal(s.metrics().concurrency, 5);
    const before = readEvents(f.ledger);
    const lock = s.metrics();
    const contender = output(
      cli(
        f,
        "run",
        "--adapter",
        "mock",
        "--concurrency",
        "6",
        "--if-not-running",
        "--json",
      ),
    );
    assert.equal(contender.outcome, "already-running");
    assert.equal(contender.runner.concurrency, 5);
    assert.deepEqual(s.metrics(), {
      ...lock,
      renewedAt: s.metrics().renewedAt,
    });
    assert.deepEqual(readEvents(f.ledger), before);
    setConcurrency(f, 2);
    await s.observe(runner, 2, 0);
    setConcurrency(f, 4);
    await s.observe(runner, 4, 0);
  });
  await idle(4, []);
  for (const [raw, value] of [
    ["1", 1],
    ["01", 1],
    ["9007199254740991", Number.MAX_SAFE_INTEGER],
  ]) {
    assert.equal(setConcurrency(f, raw).concurrency, value);
    assert.equal(
      loadLedgerState(f.ledger).runner.concurrencySetting.value,
      value,
    );
    await idle(value, []);
  }
  setConcurrency(f, 2);
  for (const [raw, value] of [
    ["1", 1],
    ["01", 1],
    ["9007199254740991", Number.MAX_SAFE_INTEGER],
  ]) {
    await idle(value, ["--concurrency", raw]);
  }
  await idle(2, []);
});

test("Built Runner hot-scales a full non-watch run and cools without replacing in-flight workers", async (t) => {
  const s = await controlledRunner(t);
  const { f } = s;
  const workspace = { mode: "dir", path: f.root };
  const a = await s.task({ tags: ["api"], workspace });
  const b = await s.task();
  const c = await s.task();
  const d = await s.task();
  const e = await s.task();
  setConcurrency(f, 1);
  const runner = s.start();
  const original = [await s.started(a)];
  await s.observe(runner, 1, 1);
  const before = readEvents(f.ledger).length;
  setConcurrency(f, 3);
  original.push(await s.started(b), await s.started(c));
  assert.deepEqual(
    readEvents(f.ledger)
      .slice(before)
      .map((event) => event.type),
    ["runner.concurrency.set"],
  );
  assert.equal(s.seen(a, "work-exited"), false);

  setConcurrency(f, 2);
  await s.observe(runner, 2, 3);
  const overview = (args) =>
    output(cli(f, "show-status", "--adapter", "mock", "--json", ...args));
  assert.equal(overview([]).tasks.length, 5);
  for (const args of [
    ["--tag", "api"],
    ["--workspace", f.root],
  ]) {
    const report = overview(args);
    assert.deepEqual(
      report.tasks.map(({ id }) => id),
      [a],
    );
    assert.deepEqual(
      [report.runner.concurrency, report.runner.activeWorkers],
      [2, 3],
    );
  }
  const observed = output(cli(f, "runner-status", "--json")).runner;
  assert.deepEqual([observed.concurrency, observed.activeWorkers], [2, 3]);
  assert.deepEqual(await Promise.all([a, b, c].map(s.started)), original);
  for (const { pid } of original)
    assert.doesNotThrow(() => process.kill(pid, 0));

  s.finish(c);
  await s.observe(runner, 2, 2);
  assert.equal(s.seen(d), false);
  s.release(b, "submit");
  await until(
    () => s.seen(b, "work-submitted"),
    "B submitted but remains alive",
  );
  await s.observe(runner, 2, 2);
  assert.equal(s.seen(d), false);
  s.release(b, "exit");
  await s.started(d);
  await s.observe(runner, 2, 2);
  assert.equal(s.seen(e), false);
  for (const id of [a, d, e]) s.finish(id);
  const result = await s.summary(runner);
  assert.equal(result.stopReason, "done");
  assert.deepEqual(
    result.dispatches.map(({ taskId, outcome, exitCode }) => [
      taskId,
      outcome,
      exitCode,
    ]),
    [a, b, c, d, e].map((id) => [id, "completed", 0]),
  );
  for (const id of [a, b, c, d, e])
    assert.equal(s.seen(id, "work-exited"), true);
  const usageDir = join(f.ledger, "telemetry", "runner", result.runnerRunId);
  const manifest = JSON.parse(readFileSync(join(usageDir, "run.json"), "utf8"));
  assert.equal(manifest.closed, true);
  assert.equal(manifest.attemptCount, 5);
  assert.equal(manifest.usageSummary.values.input_tokens, 15);
  for (const [index, dispatch] of result.dispatches.entries()) {
    const attempt = JSON.parse(
      readFileSync(join(usageDir, `${index}.json`), "utf8"),
    );
    assert.equal(attempt.dispatchId, dispatch.dispatchId);
    assert.equal(attempt.usage.input_tokens, Number(dispatch.taskId));
    assert.equal(
      existsSync(
        join(f.ledger, "tasks", dispatch.taskId, ".active-dispatch.json"),
      ),
      false,
    );
  }
});

test("Increasing the target during cooldown refills immediately, but not past max-steps", async (t) => {
  const s = await controlledRunner(t);
  const ids = [];
  for (let i = 0; i < 5; i++) ids.push(await s.task());
  const runner = s.start(["--max-steps", "4"]);
  await Promise.all(ids.slice(0, 3).map(s.started));
  setConcurrency(s.f, 2);
  await s.observe(runner, 2, 3);
  setConcurrency(s.f, 4);
  await s.started(ids[3]);
  setConcurrency(s.f, 5);
  await s.observe(runner, 5, 4);
  for (const id of ids.slice(0, 4)) s.finish(id);
  const result = await s.summary(runner);
  assert.equal(result.stopReason, "max-steps");
  assert.deepEqual(
    result.dispatches.map(({ taskId }) => taskId),
    ids.slice(0, 4),
  );
  assert.equal(s.seen(ids[4]), false);
});

test("Free slots skip conflicting Ready work and keep submitted workers occupied until exit", async (t) => {
  const s = await controlledRunner(t);
  const shared = { mode: "dir", path: s.f.root };
  const a = await s.task({
    workspace: shared,
    towerJson: { stages: [s.stage(), s.stage("next")] },
  });
  const b = await s.task({ workspace: shared });
  const dependent = await s.task({ dependsOn: [b] });
  const c = await s.task();
  const runner = s.start(["--concurrency", "1"]);
  await s.started(a);
  s.release(a, "submit");
  await until(
    () => s.seen(a, "work-submitted"),
    "A submitted but remains alive",
  );
  await s.observe(runner, 1, 1);
  setConcurrency(s.f, 4);
  await s.started(c);
  s.finish(c);
  await until(() => s.seen(c, "work-exited"), "C exited independently");
  await s.observe(runner, 4, 1);
  assert.equal(s.seen(a, "next-started"), false);
  assert.equal(s.seen(b), false);
  assert.equal(s.seen(dependent), false);
  for (const id of [a, b, dependent]) s.finish(id);
  const result = await s.summary(runner);
  assert.deepEqual(
    result.dispatches.map(({ taskId, stageId }) => [taskId, stageId]),
    [
      [a, "work"],
      [c, "work"],
      [a, "next"],
      [b, "work"],
      [dependent, "work"],
    ],
  );
});

test("A committed decrease invalidates a plan that has not acquired the ledger lock", async (t) => {
  const s = await controlledRunner(t);
  const { f } = s;
  const a = await s.task();
  const b = await s.task();
  const preload = join(f.root, "plan-barrier.mjs");
  const reached = join(f.root, "plan-ready");
  const proceed = join(f.root, "proceed");
  writeFileSync(
    preload,
    `
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
const realpath = fs.realpathSync;
let mutexes = 0;
fs.realpathSync = function (...args) {
  if (new Error().stack.includes("getOsLockKeyHash") && ++mutexes === 2) {
    fs.writeFileSync(${JSON.stringify(reached)}, "planned");
    const deadline = Date.now() + 20000;
    const signal = new Int32Array(new SharedArrayBuffer(4));
    while (!fs.existsSync(${JSON.stringify(proceed)})) {
      if (Date.now() > deadline) throw new Error("Plan barrier timed out");
      Atomics.wait(signal, 0, 0, 15);
    }
  }
  return Reflect.apply(realpath, this, args);
};
fs.realpathSync.native = realpath.native;
syncBuiltinESMExports();
`,
  );
  const runner = s.start([], preload);
  try {
    await until(() => existsSync(reached), "plan reached the ledger lock");
    setConcurrency(f, 1);
    const { runner: observed } = output(cli(f, "runner-status", "--json"));
    assert.deepEqual([observed.concurrency, observed.activeWorkers], [3, 0]);
  } finally {
    writeFileSync(proceed, "release");
  }
  await s.started(a);
  await s.observe(runner, 1, 1);
  assert.equal(s.seen(b), false);
  s.finish(a);
  await s.started(b);
  s.finish(b);
  assert.equal((await s.summary(runner)).stopReason, "done");
});

test("A resize neither retries failed dispatches by itself nor resumes paused admission", async (t) => {
  const s = await controlledRunner(t);
  const { f } = s;
  const fail = await s.task({ title: "fail" });
  const live = await s.task();
  const runner = s.start(["--watch", "--concurrency", "2"]);
  const failed = await s.started(fail);
  await s.started(live);
  s.finish(fail);
  await s.observe(runner, 2, 1);
  setConcurrency(f, 4);
  await s.observe(runner, 4, 1);
  const failures = readEvents(f.ledger).filter(
    (event) => event.type === "stage.dispatch.failed",
  );
  assert.deepEqual(
    failures.map(({ payload }) => [payload.dispatchId, payload.exitCode]),
    [[failed.dispatchId, 17]],
  );
  // A new task becomes Ready while paused. Increase capacity again without resuming.
  await pauseRunner({ ledgerDir: f.ledger, reason: "pause admission" });
  const pending = await s.task();
  setConcurrency(f, 5);
  await s.observe(runner, 5, 1);
  const paused = output(cli(f, "runner-status", "--json")).runner;
  assert.equal(paused.paused, true);
  assert.equal(s.seen(pending), false);
  s.finish(live);
  await s.observe(runner, 5, 0);
  for (const taskId of [fail, pending]) {
    await closeTask({
      ledgerDir: f.ledger,
      taskId,
      resolution: "obsolete",
      reason: "Finish fixture",
    });
  }
  await resumeRunner({ ledgerDir: f.ledger });
  const result = await s.summary(runner);
  assert.equal(result.stopReason, "done");
  assert.deepEqual(
    result.dispatches.map(({ taskId, outcome }) => [taskId, outcome]),
    [
      [fail, "failed"],
      [live, "completed"],
    ],
  );
  assert.equal(result.dispatches[0].dispatchId, failed.dispatchId);
  assert.equal(result.dispatches[0].exitCode, 17);
});

test("Non-watch pause drains existing workers without admitting new work", async (t) => {
  const s = await controlledRunner(t);
  const a = await s.task();
  const b = await s.task();
  const runner = s.start(["--concurrency", "1"]);
  await s.started(a);
  await pauseRunner({ ledgerDir: s.f.ledger, reason: "pause admission" });
  setConcurrency(s.f, 2);
  await s.observe(runner, 2, 1);
  await observeExecutions(s.f, runner, [execution(a)], pause);
  s.finish(a);
  const result = await s.summary(runner);
  assert.equal(result.stopReason, "paused");
  assert.deepEqual(
    result.dispatches.map(({ taskId, outcome }) => [taskId, outcome]),
    [[a, "completed"]],
  );
  assert.equal(s.seen(b), false);
  assert.equal(existsSync(sidecar(s.f)), false);
});

test("Built Runner crash revokes execution; a new Runner starts empty", async (t) => {
  const s = await controlledRunner(t, true);
  const a = await s.task({ title: "fail" });
  const runner = s.start(["--concurrency", "1"]);
  const { pid } = await s.started(a);
  // The adapter can write its marker before the Runner confirms and publishes launch.
  await observeExecutions(s.f, runner, [execution(a)]);
  const abort = new AbortController();
  const server = await startStatusServer({
    port: 0,
    projectsDir: join(s.f.home, "projects"),
  });
  const endpoint = `http://127.0.0.1:${server.address.port}`;
  const clock = () => performance.now();
  let sseWritten;
  let statusWritten;
  const { write, end } = ServerResponse.prototype;
  t.mock.method(ServerResponse.prototype, "write", function (chunk, ...args) {
    const result = write.call(this, chunk, ...args);
    if (
      typeof chunk === "string" &&
      chunk.startsWith("event: execution\n") &&
      chunk.includes('"known":false')
    )
      sseWritten = clock();
    return result;
  });
  t.mock.method(ServerResponse.prototype, "end", function (chunk, ...args) {
    const result = end.call(this, chunk, ...args);
    if (typeof chunk === "string" && chunk.includes('"executions":null'))
      statusWritten = clock();
    return result;
  });
  try {
    const sample = () => inspectRunnerExecutions(s.f.ledger, running);
    assert.deepEqual(sample().executions, [execution(a)]);
    process.kill(pid, 0);
    const bytes = readFileSync(join(s.f.ledger, "events", "current.jsonl"));
    const status = async () => {
      const response = await fetch(`${endpoint}/api/projects/demo/status`, {
        signal: abort.signal,
      });
      assert.equal(response.status, 200);
      return response.json();
    };
    const baseline = await status();
    assert.deepEqual(baseline.executions, [execution(a)]);
    const response = await fetch(`${endpoint}/api/events`, {
      signal: abort.signal,
    });
    assert.equal(response.status, 200);
    const stream = response.body
      .pipeThrough(new TextDecoderStream())
      .getReader();
    let frames = "";
    const readUntil = async (predicate) => {
      while (!predicate(frames)) {
        const next = await stream.read();
        assert.equal(next.done, false);
        frames += next.value;
      }
      return clock();
    };
    await readUntil((text) => text.includes(": ready\n\n"));
    const exited = once(runner.child, "exit");
    // Begin at the kill request, which precedes observable PID disappearance.
    const t0 = clock();
    runner.child.kill("SIGKILL");
    await exited;
    const timeout = setTimeout(() => abort.abort(), 5000);
    let clientReceived;
    try {
      clientReceived = await readUntil((text) =>
        text.includes('"known":false}\n\n'),
      );
    } finally {
      clearTimeout(timeout);
    }
    const snapshot = await status();
    const clientReloaded = clock();
    assert.equal(snapshot.latestSeq, baseline.latestSeq);
    assert.equal(snapshot.executions, null);
    const notice = frames
      .split("\n\n")
      .find((frame) => frame.startsWith("event: execution\n"));
    assert.deepEqual(JSON.parse(notice.split("\ndata: ")[1]), {
      slug: "demo",
      latestSeq: baseline.latestSeq,
      historyId: baseline.historyId,
      taskIds: [a],
      known: false,
    });
    assert.ok(sseWritten - t0 <= 1000);
    assert.ok(statusWritten - t0 <= 1000);
    t.diagnostic(
      `Runner crash ms: ${JSON.stringify({ sseWritten: sseWritten - t0, statusWritten: statusWritten - t0, clientReceived: clientReceived - t0, clientReloaded: clientReloaded - t0 })}`,
    );
    assert.equal(sample().runner.status, "stale");
    assert.equal(sample().executions, null);
    assert.ok(existsSync(sidecar(s.f)));
    assert.deepEqual(
      readFileSync(join(s.f.ledger, "events", "current.jsonl")),
      bytes,
    );
    s.release(a, "submit");
    await runner.exited;
    const close = (taskId) =>
      closeTask({
        ledgerDir: s.f.ledger,
        taskId,
        resolution: "obsolete",
        reason: "Finish fixture",
      });
    await close(a);
    const gate = await s.gate();
    const successor = s.start(["--watch", "--concurrency", "1"]);
    await observeExecutions(s.f, successor, []);
    assert.deepEqual((await status()).executions, []);
    const b = await s.task();
    await s.started(b);
    await observeExecutions(s.f, successor, [execution(b)]);
    assert.deepEqual((await status()).executions, [execution(b)]);
    s.finish(b);
    await close(gate);
    assert.equal((await s.summary(successor)).stopReason, "done");
    assert.equal(existsSync(sidecar(s.f)), false);
  } finally {
    s.release(a, "submit");
    abort.abort();
    await server.close();
  }
});

test("Non-watch pause reports a Worker gate recorded during drain", async (t) => {
  const s = await controlledRunner(t);
  const a = await s.task({ title: "block" });
  const b = await s.task();
  const runner = s.start(["--concurrency", "1", "--max-steps", "1"]);
  const { dispatchId } = await s.started(a);
  await pauseRunner({ ledgerDir: s.f.ledger, reason: "pause admission" });
  setConcurrency(s.f, 2);
  await s.observe(runner, 2, 1);
  s.finish(a);

  const result = await s.summary(runner);
  assert.equal(result.stopReason, "paused");
  assert.equal(result.stepsExecuted, 1);
  assert.deepEqual(
    result.dispatches.map(({ taskId, outcome, exitCode }) => [
      taskId,
      outcome,
      exitCode,
    ]),
    [[a, "blocked", 0]],
  );
  assert.equal(s.seen(b), false);
  assert.equal(s.seen(a, "work-exited"), true);
  const block = readEvents(s.f.ledger).find(
    ({ type, payload }) =>
      type === "stage.blocked" && payload.dispatchId === dispatchId,
  );
  assert.ok(block);
  assert.deepEqual(
    result.needUserItems.map(({ reason, blockSeq }) => [reason, blockSeq]),
    [["worker-blocked", block.seq]],
  );
  assert.equal(result.reportedNeedUserCount, 1);
});

test("Cancelling the ledger wait releases timers and watchers and preserves the caller's cursor", async (t) => {
  const f = fixture(t);
  await initProject({ ledgerDir: f.ledger, slug: "demo" });
  const seq = loadLedgerState(f.ledger).latestSeq;
  const controller = new AbortController();
  const options = { signal: controller.signal, timeoutMs: 120_000 };
  const pending = waitForLedgerEvent(f.ledger, seq, options);
  controller.abort();
  const expected = { changed: false, cancelled: true, latestSeq: seq };
  assert.deepEqual(await pending, expected);
  assert.deepEqual(await waitForLedgerEvent(f.ledger, seq, options), expected);
});

test("Runner renews metadata without changing ownership or configuration; ledger locks stay unchanged (A03/A14)", async (t) => {
  const f = fixture(t);
  await withExclusiveLock(
    f.lock,
    async ({ ownerToken, publishRunnerMetrics }) => {
      const initial = JSON.parse(readFileSync(f.lock));
      publishRunnerMetrics({ concurrency: 1, activeWorkers: 3 });
      const published = JSON.parse(readFileSync(f.lock));
      assert.deepEqual(
        { ...published, renewedAt: initial.renewedAt },
        { ...initial, concurrency: 1, activeWorkers: 3 },
      );
      await until(
        () => JSON.parse(readFileSync(f.lock)).renewedAt > published.renewedAt,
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
          concurrency: 1,
          activeWorkers: 3,
          executionRef: initial.executionRef,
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

async function setupRunner(f, mode) {
  const ready = join(f.root, "ready");
  const release = join(f.root, "release");
  const attempts = join(f.root, "attempts");
  const workerError = join(f.root, "worker-error");
  const dispatchLog = join(f.root, "dispatches");
  const adapter = join(f.root, "adapter.mjs");
  writeFileSync(
    adapter,
    `
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
const pkt = JSON.parse(readFileSync(0, "utf8"));
if (!pkt.taskId) throw new Error("Missing dispatch task");
appendFileSync(${JSON.stringify(dispatchLog)}, pkt.dispatchId + "\\n");
writeFileSync(${JSON.stringify(ready)}, "ready");
const deadline = Date.now() + 20000;
while (!existsSync(${JSON.stringify(release)})) {
  if (Date.now() > deadline) throw new Error("No release signal");
  await setTimeout(25);
}
const worker = (...args) => {
  const res = spawnSync(process.execPath, [pkt.cliPath, "worker", "--as", pkt.role,
    "--ledger", pkt.ledgerDir, ...args, "--json"], { encoding: "utf8" });
  if (res.status !== 0) {
    const detail = res.error?.message || res.stderr || res.stdout;
    writeFileSync(${JSON.stringify(workerError)}, detail);
    throw new Error(detail);
  }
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
      adapters: Object.fromEntries(
        ["mock", "alt"].map((id) => [
          id,
          { executable: process.execPath, args: [adapter] },
        ]),
      ),
    }),
  );
  await initProject({ ledgerDir: f.ledger, slug: "demo", goal: "One Runner" });
  await importPreset({
    ledgerDir: f.ledger,
    presetRef: "software-dev",
    skillRoot: repo,
  });
  for (const harness of ["mock", "alt"]) {
    await setRoleModel({
      ledgerDir: f.ledger,
      harness,
      role: "pm",
      model: "test-model",
    });
  }
  const { id: taskId } = await createTask({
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
let failures = 0;
fs.renameSync = (src, dest) => {
  if (dest === ${JSON.stringify(f.lock)} &&
      (${mode === "initial"} || fs.existsSync(${JSON.stringify(ready)}))) {
    fs.writeFileSync(${JSON.stringify(attempts)}, String(++failures));
    throw Object.assign(new Error("Fixture write failure"), { code: "EACCES" });
  }
  return rename(src, dest);
};
syncBuiltinESMExports();
const interval = globalThis.setInterval;
globalThis.setInterval = (fn, ms, ...args) => interval(fn, ms === 5000 ? 50 : ms, ...args);
`,
    );
  }

  const args = (adapter = "mock") => [
    "run",
    "--adapter",
    adapter,
    "--concurrency",
    "2",
    "--max-steps",
    "1",
    "--json",
  ];
  return {
    args,
    taskId,
    ready,
    release,
    attempts,
    workerError,
    dispatchLog,
    preload: mode ? preload : undefined,
  };
}

function launchCli(f, args, preloads = [], release) {
  const child = spawn(
    process.execPath,
    [
      ...preloads.flatMap((file) => ["--import", pathToFileURL(file).href]),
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
  const signal = () => {
    if (release) writeFileSync(release, "release");
  };
  // Release the adapter first even if a test assertion fails, then contain a hung Runner.
  f.cleanup.push(async () => {
    if (!closed) {
      signal();
      await Promise.race([exited, delay(2_000, null, { ref: false })]);
      if (!closed) child.kill();
      await exited;
    }
  });
  return {
    args,
    child,
    exited,
    signal,
    isClosed: () => closed,
    stderr: () => stderr,
  };
}

async function startRunner(f, mode) {
  const setup = await setupRunner(f, mode);
  const runner = launchCli(
    f,
    setup.args(),
    setup.preload ? [setup.preload] : [],
    setup.release,
  );
  await until(() => {
    assert.equal(runner.isClosed(), false, runner.stderr());
    return existsSync(setup.ready);
  }, "adapter readiness");
  return {
    ...runner,
    taskId: setup.taskId,
    attempts: setup.attempts,
    workerError: setup.workerError,
  };
}

test("Built CLI enforces one Runner then releases on a normal --max-steps 1 exit (A04/D03)", async (t) => {
  const f = fixture(t);
  const r = await startRunner(f);
  await observeExecutions(f, r, [
    { ...execution(r.taskId), stageId: "requirements" },
  ]);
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
    if (mode === "initial")
      assert.equal(inspectRunnerExecutions(f.ledger, running).executions, null);
    if (mode === "renewal") {
      await until(
        () =>
          existsSync(r.attempts) &&
          Number(readFileSync(r.attempts, "utf8")) >= 4,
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
    assert.equal(
      summary.dispatches[0].outcome,
      "completed",
      existsSync(r.workerError)
        ? readFileSync(r.workerError, "utf8")
        : result.stderr,
    );
    assert.deepEqual(inspectRunnerExecutions(f.ledger, running).executions, []);
    const warnings = result.stderr
      .split("\n")
      .filter((line) => line.includes("RUNNER_LOCK_DIAGNOSTIC"));
    assert.ok(
      warnings.some((line) =>
        line.includes(mode === "initial" ? "initial write" : "renewal"),
      ),
    );
    assert.equal(
      warnings.filter((line) => line.includes("metrics write")).length,
      mode === "renewal" ? 1 : 0,
    );
    assert.equal(
      warnings.filter((line) => line.includes("metrics withdrawal")).length,
      mode === "renewal" ? 1 : 0,
    );
    assert.equal(
      warnings.filter((line) => line.includes("renewal failed")).length,
      1,
    );
    assert.equal(
      warnings.filter((line) => line.includes("initial write")).length,
      mode === "initial" ? 1 : 0,
    );
  });
}

test("Four independently released CLI processes share one Runner dispatch across adapter IDs", async (t) => {
  const f = fixture(t);
  const setup = await setupRunner(f);
  const start = join(f.root, "start");
  const preload = join(f.root, "start.mjs");
  const arrivals = join(f.root, "arrival-");
  writeFileSync(
    preload,
    `
    import { existsSync, writeFileSync } from "node:fs";
    import { setTimeout } from "node:timers/promises";
    writeFileSync(${JSON.stringify(arrivals)} + process.pid, "ready");
    while (!existsSync(${JSON.stringify(start)})) await setTimeout(10);
    `,
  );
  const contenders = ["mock", "alt", "mock", "alt"].map((id) =>
    launchCli(
      f,
      [...setup.args(id), "--if-not-running"],
      [preload],
      setup.release,
    ),
  );
  await until(
    () => contenders.every(({ child }) => existsSync(arrivals + child.pid)),
    "all contenders at barrier",
  );
  writeFileSync(start, "go");
  await until(() => existsSync(setup.ready), "the only adapter dispatch");
  const owner = JSON.parse(readFileSync(f.lock, "utf8"));
  const winner = contenders.find(({ child }) => child.pid === owner.pid);
  assert.ok(winner);
  const losers = contenders.filter((entry) => entry !== winner);
  await until(
    () => losers.every((entry) => entry.isClosed()),
    "losers exited while winner held lock",
  );
  for (const loser of losers) {
    const result = output(await loser.exited);
    assert.equal(result.outcome, "already-running");
    assert.equal(result.stepsExecuted, 0);
    assert.deepEqual(result.dispatches, []);
    assert.equal(result.runner.adapter, owner.adapter);
    assert.equal(result.runner.pid, owner.pid);
    assert.equal(result.runner.ownerToken, undefined);
  }
  assert.equal(winner.isClosed(), false);
  const lockOwner = () => JSON.parse(readFileSync(f.lock, "utf8")).ownerToken;
  assert.equal(lockOwner(), owner.ownerToken);
  await pauseRunner({ ledgerDir: f.ledger, reason: "Maintenance" });
  expectBlocked(cli(f, ...setup.args(), "--if-not-running"), "RUNNER_PAUSED");
  assert.equal(lockOwner(), owner.ownerToken);
  winner.signal();
  await until(winner.isClosed, "winning runner exits");
  const summary = output(await winner.exited);
  assert.equal(summary.outcome, "started");
  assert.equal(summary.stepsExecuted, 1);
  assert.equal(summary.dispatches[0].outcome, "completed");
  assert.equal(existsSync(f.lock), false);
  assert.equal(
    readFileSync(setup.dispatchLog, "utf8").trim(),
    summary.dispatches[0].dispatchId,
  );
  assert.equal(loadLedgerState(f.ledger).runner.paused, true);
});

function expectBlocked(result, code) {
  assert.ifError(result.error);
  assert.equal(result.status, 1, result.stdout || result.stderr);
  assert.equal(result.stdout, "");
  const error = JSON.parse(result.stderr);
  assert.equal(error.code, code, result.stderr);
  assert.equal(error.details?.runner?.ownerToken, undefined);
  return error.details?.runner;
}

test("A live worktree-maintenance lease blocks idempotent launch without dispatch or takeover", async (t) => {
  const f = fixture(t);
  const setup = await setupRunner(f);
  const seq = loadLedgerState(f.ledger).latestSeq;
  await withExclusiveLock(
    f.lock,
    () => {
      const bytes = readFileSync(f.lock);
      const status = output(cli(f, "runner-status", "--json")).runner;
      assert.equal(status.status, "running");
      assert.equal(status.diagnostic, "legacy-config-unavailable");
      const blocked = expectBlocked(
        cli(f, ...setup.args(), "--if-not-running"),
        "RUNNER_UNKNOWN",
      );
      assert.equal(blocked.diagnostic, "runner-identity-unconfirmed");
      assert.deepEqual(readFileSync(f.lock), bytes);
      assert.equal(loadLedgerState(f.ledger).latestSeq, seq);
      assert.equal(existsSync(setup.dispatchLog), false);
    },
    { timeoutMs: 200, validate: guardProjectAccess(f.ledger).check },
  );
  assert.equal(existsSync(f.lock), false);
});

test("Idempotent launch preserves paused, stale, corrupt, expired, and contradictory records", async (t) => {
  const f = fixture(t);
  const setup = await setupRunner(f);
  const launch = () => cli(f, ...setup.args(), "--if-not-running", "--watch");
  await pauseRunner({ ledgerDir: f.ledger, reason: "Maintenance" });
  const lockedSeq = loadLedgerState(f.ledger).latestSeq;
  const dead = spawnSync(process.execPath, ["--version"]);
  assert.equal(dead.status, 0);
  const stamp = new Date().toISOString();
  const live = {
    ...record,
    startedAt: stamp,
    createdAt: stamp,
    renewedAt: stamp,
  };
  const stale = makeBytes({ ...live, pid: dead.pid });
  assert.equal(expectBlocked(launch(), "RUNNER_PAUSED").paused, true);
  writeFileSync(f.lock, stale);
  assert.equal(expectBlocked(launch(), "RUNNER_PAUSED").status, "stale");
  assert.equal(loadLedgerState(f.ledger).latestSeq, lockedSeq);
  assert.deepEqual(readFileSync(f.lock), stale);
  await resumeRunner({ ledgerDir: f.ledger });
  const seq = loadLedgerState(f.ledger).latestSeq;
  for (const [bytes, code, diagnostic] of [
    [stale, "RUNNER_STALE", "stale-lock"],
    [Buffer.from("{broken"), "RUNNER_UNKNOWN", "lock-invalid"],
    [makeBytes(record), "RUNNER_UNKNOWN", "renewal-expired"],
    [makeBytes(live), "RUNNER_UNKNOWN", "owner-mutex-mismatch"],
  ]) {
    writeFileSync(f.lock, bytes);
    assert.equal(expectBlocked(launch(), code).diagnostic, diagnostic);
    assert.deepEqual(readFileSync(f.lock), bytes);
    assert.equal(loadLedgerState(f.ledger).latestSeq, seq);
  }
  assert.equal(existsSync(setup.dispatchLog), false);
  expectBlocked(
    cli(f, ...setup.args(), "--if-not-running", "--dry-run"),
    "INVALID_ARGUMENT",
  );
  const badAdapter = cli(
    f,
    ...setup.args("not-registered"),
    "--if-not-running",
  );
  assert.equal(badAdapter.status, 3);
  assert.equal(JSON.parse(badAdapter.stderr).code, "PREFLIGHT_FAILED");
});

test("Contenders wait for publication without taking over; unpublished owners and initial write faults fail closed", async (t) => {
  const f = fixture(t);
  const setup = await setupRunner(f, "initial");
  const observed = join(f.root, "first-observation");
  const preload = join(f.root, "observe.mjs");
  writeFileSync(
    preload,
    `
    import fs from "node:fs";
    import { syncBuiltinESMExports } from "node:module";
    const lstat = fs.lstatSync;
    fs.lstatSync = (path, opts) => {
      if (path === ${JSON.stringify(f.lock)} && opts?.bigint) {
        fs.writeFileSync(${JSON.stringify(observed)}, "");
      }
      return lstat(path, opts);
    };
    syncBuiltinESMExports();
    `,
  );
  const args = [...setup.args(), "--if-not-running"];
  await withOsMutex(f.lock, async () => {
    assert.equal(
      expectBlocked(cli(f, ...args), "RUNNER_UNKNOWN").diagnostic,
      "owner-unconfirmed",
    );
    assert.equal(existsSync(f.lock), false);
    const loser = launchCli(f, args, [preload]);
    await until(
      () => existsSync(observed),
      "contender observed the unpublished owner",
    );
    const stamp = new Date().toISOString();
    const bytes = makeBytes({
      ...record,
      startedAt: stamp,
      createdAt: stamp,
      renewedAt: stamp,
    });
    writeFileSync(f.lock, bytes);
    try {
      await until(loser.isClosed, "contender observed the published owner");
      assert.equal(output(await loser.exited).outcome, "already-running");
      assert.deepEqual(readFileSync(f.lock), bytes);
    } finally {
      rmSync(f.lock);
    }
  });
  const faulty = launchCli(f, args, [setup.preload]);
  await until(
    faulty.isClosed,
    "runner exited after failed first metadata write",
  );
  expectBlocked(await faulty.exited, "EACCES");
  assert.ok(existsSync(setup.attempts));
  assert.equal(existsSync(f.lock), false);
  assert.equal(existsSync(setup.dispatchLog), false);
  await withOsMutex(f.lock, () => {});
});

test("A busy inner ledger lock remains a launch failure, not already-running", async (t) => {
  const f = fixture(t);
  const setup = await setupRunner(f);
  await withOsMutex(join(f.ledger, ".ledger.lock"), async () => {
    const runner = launchCli(f, [...setup.args(), "--if-not-running"]);
    await until(runner.isClosed, "inner lock timeout", 25_000);
    expectBlocked(await runner.exited, "LOCK_TIMEOUT");
    assert.equal(existsSync(f.lock), false);
    assert.equal(existsSync(setup.dispatchLog), false);
  });
});

test("Built CLI detects a no-event Runner stop, but ignores maintenance release and unrelated writes", async (t) => {
  const f = fixture(t);
  await initProject({ ledgerDir: f.ledger, slug: "demo" });
  const latestSeq = loadLedgerState(f.ledger).latestSeq;
  const preload = join(f.root, "watch.mjs");
  const observed = join(f.root, "watching-");
  writeFileSync(
    preload,
    `
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
const watch = fs.watch;
fs.watch = (...args) => {
  const watcher = watch(...args);
  fs.writeFileSync(${JSON.stringify(observed)} + process.pid, "ready");
  return watcher;
};
syncBuiltinESMExports();
`,
  );
  const wait = (on, timeout, ...otherEvents) =>
    launchCli(
      f,
      [
        "wait-event",
        "--task",
        "999",
        "--on",
        on,
        ...otherEvents.flatMap((event) => ["--on", event]),
        "--timeout-ms",
        String(timeout),
        "--json",
      ],
      [preload],
    );
  const observedInitialSample = (child) => existsSync(observed + child.pid);
  let stopping;
  await withExclusiveLock(
    f.lock,
    async () => {
      stopping = wait("runner-stopped", 5_000, "need-user", "task-terminal");
      await until(
        () => observedInitialSample(stopping.child),
        "waiter armed against live lock",
      );
    },
    { runnerInfo: { adapter: "mock", concurrency: 1 } },
  );
  await until(stopping.isClosed, "waiter observed the release");
  const stopped = output(await stopping.exited);
  assert.deepEqual(stopped.reasons, ["runner-stopped"]);
  assert.equal(stopped.runner.status, "stopped");
  assert.equal(stopped.latestSeq, latestSeq);
  assert.deepEqual(stopped.tasks, []);

  let maintenance;
  await withExclusiveLock(
    f.lock,
    async () => {
      maintenance = wait("runner-stopped", 1_200);
      await until(
        () => observedInitialSample(maintenance.child),
        "waiter sampled the maintenance lease",
      );
      assert.equal(maintenance.isClosed(), false);
    },
    { timeoutMs: 200, validate: guardProjectAccess(f.ledger).check },
  );
  await until(
    maintenance.isClosed,
    "waiter timed out after maintenance release",
  );
  const maintained = output(await maintenance.exited);
  assert.equal(maintained.outcome, "timeout");
  assert.deepEqual(maintained.reasons, []);
  assert.equal(maintained.latestSeq, latestSeq);
  assert.equal(maintained.runner.status, "stopped");

  const scoped = wait("task-change", 800);
  await until(
    () => observedInitialSample(scoped.child),
    "scoped waiter began polling",
  );
  const noiseStart = performance.now();
  while (!scoped.isClosed() && performance.now() - noiseStart < 3_000) {
    await createTask({ ledgerDir: f.ledger, title: "Unrelated task" });
    await delay(50);
  }
  assert.ok(scoped.isClosed(), "noise must not reset the deadline");
  const timeout = output(await scoped.exited);
  assert.equal(timeout.outcome, "timeout");
  assert.equal(timeout.changed, false);
  assert.deepEqual(timeout.reasons, []);
  assert.deepEqual(timeout.tasks, []);
  assert.deepEqual(timeout.gates, []);
  assert.ok(timeout.latestSeq > latestSeq);
});
