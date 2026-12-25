import assert from "node:assert/strict";
import { execFile, spawn, spawnSync } from "node:child_process";
import { EventEmitter, once } from "node:events";
import {
  appendFileSync,
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { request, ServerResponse } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { promisify } from "node:util";
import { getLatestSeq, initProject, pauseRunner } from "../lib/core.mjs";
import { digestToken, startStatusServer } from "../src/status-server.mjs";
import { cliEnv } from "./cli-env.mjs";

const cli = "bin/silvermoon.mjs";
const run = promisify(execFile);
const token = "test-fixture_bearer+1=";
const auth = { Authorization: `bearer   ${token}` };
const statusPath = (slug) => `/api/projects/${encodeURIComponent(slug)}/status`;

function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), "silvermoon-serve-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const projectsDir = join(home, "projects");
  return {
    home,
    projectsDir,
    env: cliEnv({ SILVERMOON_HOME: home, SILVERMOON_LEDGER: undefined }),
    async project(slug) {
      const ledgerDir = join(projectsDir, slug);
      await initProject({ ledgerDir, slug, goal: "status server fixture" });
      return {
        ledgerDir,
        eventsDir: join(ledgerDir, "events"),
        current: join(ledgerDir, "events/current.jsonl"),
        lock: join(ledgerDir, ".runner.lock"),
      };
    },
  };
}

async function localServer(t, f, options = {}) {
  const server = await startStatusServer({
    port: 0,
    projectsDir: f.projectsDir,
    ...options,
  });
  t.after(() => server.close());
  return server;
}

function open(address, path, { method = "GET", headers, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: address.address,
        port: address.port,
        path,
        method,
        headers,
        agent: false,
      },
      resolve,
    );
    req.once("error", reject);
    req.end(body);
  });
}

async function query(address, path, options) {
  const res = await open(address, path, options);
  const chunks = [];
  for await (const chunk of res) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString();
  return {
    status: res.statusCode,
    headers: res.headers,
    body: text ? JSON.parse(text) : null,
  };
}

async function until(predicate, description) {
  const deadline = Date.now() + 5000;
  while (!predicate()) {
    assert.ok(Date.now() < deadline, description);
    await delay(15);
  }
}

async function stream(t, address, headers) {
  const res = await open(address, "/api/events", { headers });
  t.after(() => res.destroy());
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["content-type"], "text/event-stream; charset=utf-8");
  assert.equal(res.headers["cache-control"], "no-store");
  const frames = [];
  let pending = "";
  res.setEncoding("utf8");
  res.on("data", (chunk) => {
    const parts = (pending + chunk).split("\n\n");
    pending = parts.pop();
    frames.push(...parts);
  });
  await until(() => frames.length > 0, "SSE ready");
  assert.equal(frames[0], ": ready");
  return { res, frames, close: () => res.destroy() };
}

function event(type, data) {
  return `event: ${type}\ndata: ${JSON.stringify(data)}`;
}

function entries(path) {
  return readdirSync(path, { recursive: true })
    .sort()
    .map((name) => {
      const entry = join(path, name);
      const stat = lstatSync(entry);
      return [
        name,
        stat.mtimeMs,
        stat.isFile() ? readFileSync(entry).toString("base64") : null,
      ];
    });
}

test("HTTP discovery, Chinese slug round trip, auth and protocol boundaries are read-only", async (t) => {
  const f = fixture(t);
  const { address } = await localServer(t, f, {
    tokenDigest: digestToken(token),
  });
  const get = (path, headers = auth) => query(address, path, { headers });
  assert.deepEqual((await get("/api/projects")).body.projects, []);
  assert.deepEqual(readdirSync(f.home), []);
  mkdirSync(f.projectsDir);
  assert.deepEqual((await get("/api/projects")).body.projects, []);
  for (const slug of ["z-proj", "中文项目", "a-proj"]) await f.project(slug);
  mkdirSync(join(f.projectsDir, "empty"));
  mkdirSync(join(f.projectsDir, "restore/events"), { recursive: true });
  writeFileSync(join(f.projectsDir, "restore/.restore-incomplete"), "");
  const before = entries(f.home);
  const result = await get("/api/projects");
  assert.deepEqual(
    result.body.projects.map(({ slug }) => slug),
    ["a-proj", "z-proj", "中文项目"],
  );
  for (const { slug } of result.body.projects) {
    assert.deepEqual((await get(statusPath(slug))).body, {
      ok: true,
      slug,
      latestSeq: 1,
      runner: {
        status: "stopped",
        running: false,
        paused: false,
        diagnostic: null,
      },
    });
  }
  for (const path of [
    "/api/health",
    "/api/projects",
    statusPath("a-proj"),
    "/api/events",
  ]) {
    for (const headers of [
      {},
      { Authorization: "Bearer wrong" },
      { Authorization: [auth.Authorization, auth.Authorization] },
      { Cookie: `token=${token}`, "X-Authorization": auth.Authorization },
    ]) {
      const reply = await get(path, headers);
      assert.equal(reply.status, 401);
      assert.equal(reply.headers["www-authenticate"], "Bearer");
      assert.equal(reply.headers["cache-control"], "no-store");
      assert.equal(reply.headers["x-content-type-options"], "nosniff");
      assert.ok(!JSON.stringify(reply.body).includes(token));
    }
    for (const method of [
      "POST",
      "PUT",
      "DELETE",
      "PATCH",
      "HEAD",
      "OPTIONS",
    ]) {
      const reply = await query(address, path, { headers: auth, method });
      assert.equal(reply.status, 405);
      assert.equal(reply.headers.allow, "GET");
    }
  }
  assert.equal((await get(`/api/events?token=${token}`, {})).status, 401);
  for (const path of [
    "/api/projects/../status",
    "/api/projects/%2e%2e/status",
    "/api/projects/a%2fb/status",
    "/api/projects/a%5cb/status",
    "/api/projects/a%00/status",
    "/api/projects/%C0%AF/status",
    "/api/projects/%252e%252e/status",
    "/api/projects//status",
    "/api/%68ealth",
    "/api/projects/a%2/status",
    "/api/health?x=1",
    `http://${address.address}:${address.port}/api/health`,
  ])
    assert.equal((await get(path)).status, 400, path);
  for (const path of [
    "/",
    "/api",
    "/api/unknown",
    "/api/projects/a-proj/events",
    statusPath("missing"),
  ]) {
    assert.equal((await get(path)).status, 404, path);
  }
  assert.equal((await get(statusPath("restore"))).status, 503);
  for (const headers of [
    { "Content-Length": "5" },
    { "Transfer-Encoding": "chunked" },
    { Expect: "100-continue" },
  ]) {
    const reply = await get("/api/health", { ...auth, ...headers });
    assert.equal(reply.status, 400);
    assert.equal(reply.headers.connection, "close");
  }
  assert.equal(
    (await get("/api/health", { ...auth, Host: "evil.example" })).status,
    403,
  );
  assert.equal(
    (await get("/api/health", { ...auth, Origin: "http://evil.example" }))
      .status,
    403,
  );
  const same = await get("/api/health", {
    ...auth,
    Host: `localhost:${address.port}`,
    Origin: `http://localhost:${address.port}`,
  });
  assert.equal(same.status, 200);
  assert.equal(same.headers["access-control-allow-origin"], undefined);
  const sub = await stream(t, address, auth);
  sub.close();
  assert.deepEqual(entries(f.home), before);
});

test("status reuses Runner semantics and rejects unsafe ledgers, not other projects", async (t) => {
  const f = fixture(t);
  const p = await f.project("demo");
  const { address } = await localServer(t, f);
  async function check(status, diagnostic) {
    const reply = await query(address, statusPath("demo"));
    const { stdout } = await run(
      process.execPath,
      [cli, "runner-status", "--project", "demo", "--json"],
      { env: f.env },
    );
    const { runner } = JSON.parse(stdout);
    const { running, paused } = runner;
    assert.equal(reply.status, 200);
    assert.equal(runner.status, status);
    assert.equal(runner.diagnostic, diagnostic);
    assert.deepEqual(reply.body, {
      ok: true,
      slug: "demo",
      latestSeq: getLatestSeq(p.ledgerDir),
      runner: { status, running, paused, diagnostic },
    });
  }
  await check("stopped", null);
  await pauseRunner({ ledgerDir: p.ledgerDir, reason: "private reason" });
  const date = new Date().toISOString();
  const lock = {
    ownerToken: "private owner",
    pid: process.pid,
    createdAt: date,
    renewedAt: date,
    leaseMs: 60000,
  };
  writeFileSync(p.lock, JSON.stringify(lock));
  await check("running", "legacy-config-unavailable");
  writeFileSync(
    p.lock,
    JSON.stringify({ ...lock, adapter: "copilot", concurrency: 1 }),
  );
  await check("running", null);
  writeFileSync(p.lock, JSON.stringify({ ...lock, pid: 2147483647 }));
  await check("stale", "stale-lock");
  writeFileSync(
    p.lock,
    JSON.stringify({ ...lock, renewedAt: "2000-01-01T00:00:00.000Z" }),
  );
  await check("unknown", "renewal-expired");
  const outside = join(f.home, "outside.jsonl");
  writeFileSync(outside, readFileSync(p.current));
  unlinkSync(p.lock);
  symlinkSync(outside, p.lock);
  await check("unknown", "lock-unreadable");
  unlinkSync(p.lock);
  symlinkSync(p.ledgerDir, join(f.projectsDir, "redirect"), "dir");
  mkdirSync(join(f.projectsDir, "wrong"));
  symlinkSync(p.eventsDir, join(f.projectsDir, "wrong/events"), "dir");
  for (const slug of ["redirect", "wrong"])
    assert.equal((await query(address, statusPath(slug))).status, 404);
  for (const file of [
    join(p.ledgerDir, ".project-identity.json"),
    join(p.eventsDir, "000001-000001.jsonl"),
  ]) {
    symlinkSync(outside, file);
    assert.equal((await query(address, statusPath("demo"))).status, 503);
    unlinkSync(file);
  }
  const saved = `${p.current}.saved`;
  renameSync(p.current, saved);
  symlinkSync(outside, p.current);
  assert.equal((await query(address, statusPath("demo"))).status, 503);
  unlinkSync(p.current);
  renameSync(saved, p.current);
  const archive = join(f.home, "demo.tar.gz");
  await run(
    process.execPath,
    [
      cli,
      "archive-project",
      "--project",
      "demo",
      "--out",
      archive,
      "--keep-source",
    ],
    { env: f.env },
  );
  await run(
    process.execPath,
    [cli, "restore-project", "--from", archive, "--slug", "中文恢复"],
    { env: f.env },
  );
  assert.equal(
    (await query(address, statusPath("中文恢复"))).body.slug,
    "中文恢复",
  );
  if (process.getuid?.() !== 0 && process.platform !== "win32") {
    chmodSync(p.ledgerDir, 0);
    try {
      assert.equal((await query(address, statusPath("demo"))).status, 503);
      assert.deepEqual((await query(address, "/api/projects")).body.projects, [
        { slug: "中文恢复" },
      ]);
    } finally {
      chmodSync(p.ledgerDir, 0o700);
    }
  }
});

test("one watcher per project: half-lines, shared sequence, runner changes, and reconnect", async (t) => {
  const f = fixture(t);
  const p = await f.project("中文");
  let watches = 0;
  let closes = 0;
  let samples = 0;
  let watch;
  const { address } = await localServer(t, f, {
    observers: {
      heartbeatMs: 50,
      watchEvents(_path, notify) {
        watches++;
        const w = Object.assign(new EventEmitter(), {
          notify,
          close: () => closes++,
        });
        watch = w;
        return w;
      },
      sampleRunner(_path, { paused }) {
        samples++;
        return {
          status: "running",
          running: true,
          paused,
          diagnostic: null,
          pid: 1,
          startedAt: "start",
        };
      },
    },
  });
  assert.equal(watches, 0);
  const first = await stream(t, address, { "Last-Event-ID": "1" });
  const second = await stream(t, address);
  assert.equal(watches, 1);
  await until(() => first.frames.includes(": keepalive"), "heartbeat");
  const row = Buffer.from(
    JSON.stringify({
      eventSchemaVersion: 1,
      seq: 2,
      ts: new Date().toISOString(),
      type: "runner.paused",
      actor: "silvermoon",
      payload: { reason: "中文" },
    }),
  );
  const split = row.indexOf(Buffer.from("中")) + 1;
  for (const part of [
    row.subarray(0, split),
    row.subarray(split, -1),
    row.subarray(-1),
  ]) {
    appendFileSync(p.current, part);
    const prior = samples;
    watch.notify();
    await until(() => samples > prior, "shared watcher sampled half-line");
    assert.equal((await query(address, statusPath("中文"))).body.latestSeq, 1);
    assert.equal(
      first.frames.filter((frame) => frame.startsWith("event:")).length,
      0,
    );
  }
  appendFileSync(p.current, "\n");
  await run(
    process.execPath,
    [cli, "create-task", "--project", "中文", "--title", "online activity"],
    { env: f.env },
  );
  for (const client of [first, second]) {
    await until(
      () => client.frames.includes(event("ledger", { slug: "中文", seq: 3 })),
      "shared seq 3",
    );
    const frames = client.frames.filter((frame) => frame.startsWith("event:"));
    const seq2 = event("ledger", { slug: "中文", seq: 2 });
    assert.equal(frames[0], seq2);
    assert.equal(frames.filter((frame) => frame === seq2).length, 1);
    await until(
      () => client.frames.some((frame) => frame.startsWith("event: runner")),
      "runner changed",
    );
  }
  first.close();
  second.close();
  await until(() => closes === 1, "last client closed its one watcher");
  await run(
    process.execPath,
    [cli, "create-task", "--project", "中文", "--title", "offline activity"],
    { env: f.env },
  );
  const reconnect = await stream(t, address);
  assert.equal(watches, 2);
  const {
    body: { projects },
  } = await query(address, "/api/projects");
  assert.equal(
    (await query(address, statusPath(projects[0].slug))).body.latestSeq,
    4,
  );
  watch.emit("error", new Error("watch unavailable"));
  await run(
    process.execPath,
    [cli, "create-task", "--project", "中文", "--title", "new activity"],
    { env: f.env },
  );
  await until(
    () => reconnect.frames.includes(event("ledger", { slug: "中文", seq: 5 })),
    "polling after watch failure",
  );
  assert.deepEqual(
    reconnect.frames.filter((frame) => frame.startsWith("event:")),
    [event("ledger", { slug: "中文", seq: 5 })],
  );
  assert.equal(closes, 2);
});

test("SSE corruption, rotation, discovery and backpressure isolate clients and projects", async (t) => {
  const f = fixture(t);
  const a = await f.project("a");
  const b = await f.project("b");
  const { address } = await localServer(t, f, {
    observers: { discoveryMs: 40 },
  });
  const client = await stream(t, address);
  const slow = await stream(t, address, { "X-Test-Slow": "1" });
  const original = ServerResponse.prototype.write;
  t.mock.method(ServerResponse.prototype, "write", function (chunk, ...args) {
    if (this.req.headers["x-test-slow"] && chunk.startsWith("event:"))
      return false;
    return original.call(this, chunk, ...args);
  });
  const baseline = readFileSync(a.current);
  appendFileSync(a.current, "{broken}\n");
  const unavailable = event("project", { slug: "a", state: "unavailable" });
  await until(() => client.frames.includes(unavailable), "corruption edge");
  await until(() => slow.res.destroyed, "slow client disconnected");
  assert.equal((await query(address, statusPath("a"))).status, 503);
  await run(
    process.execPath,
    [cli, "create-task", "--project", "b", "--title", "rotated"],
    {
      env: { ...f.env, SILVERMOON_EVENT_SEGMENT_SIZE: "2" },
    },
  );
  await until(
    () => client.frames.includes(event("ledger", { slug: "b", seq: 2 })),
    "other project's rotation",
  );
  assert.ok(
    readdirSync(b.eventsDir).some((name) => name.endsWith("-000002.jsonl")),
  );
  writeFileSync(a.current, baseline);
  await until(
    () =>
      client.frames.includes(
        event("project", { slug: "a", state: "recovered" }),
      ),
    "recovery edge",
  );
  assert.equal(
    client.frames.filter((frame) => frame === unavailable).length,
    1,
  );
  writeFileSync(a.current, "");
  await until(
    () => client.frames.filter((frame) => frame === unavailable).length === 2,
    "head rollback edge",
  );
  writeFileSync(a.current, baseline);
  const saved = join(f.home, "saved-projects");
  renameSync(f.projectsDir, saved);
  symlinkSync(saved, f.projectsDir, "dir");
  await until(
    () => client.frames.includes(event("discovery", { available: false })),
    "discovery failure edge",
  );
  assert.equal((await query(address, "/api/projects")).status, 503);
  assert.ok(
    !client.frames.some((frame) => frame.includes('"state":"removed"')),
  );
  unlinkSync(f.projectsDir);
  renameSync(saved, f.projectsDir);
  await until(
    () => client.frames.includes(event("discovery", { available: true })),
    "discovery restored",
  );
  const c = await f.project("c");
  await until(
    () =>
      client.frames.includes(event("project", { slug: "c", state: "added" })),
    "project added",
  );
  renameSync(c.ledgerDir, join(f.home, "c-removed"));
  await until(
    () =>
      client.frames.includes(event("project", { slug: "c", state: "removed" })),
    "project removed",
  );
});

test("startup reads only complete records; gaps and incomplete sealed segments fail closed", async (t) => {
  const f = fixture(t);
  const p = await f.project("ready");
  const q = await f.project("partial");
  const valid = readFileSync(p.current);
  appendFileSync(p.current, '{"seq":2');
  writeFileSync(q.current, readFileSync(q.current).subarray(0, -1));
  const { address } = await localServer(t, f);
  assert.equal((await query(address, statusPath("ready"))).body.latestSeq, 1);
  assert.equal((await query(address, statusPath("partial"))).status, 503);
  const client = await stream(t, address);
  await until(
    () =>
      client.frames.includes(
        event("project", { slug: "partial", state: "unavailable" }),
      ),
    "initial failure after ready",
  );
  writeFileSync(p.current, Buffer.concat([valid, Buffer.from('{"seq":3}\n')]));
  assert.equal((await query(address, statusPath("ready"))).status, 503);
  unlinkSync(p.current);
  writeFileSync(
    join(p.eventsDir, "000001-000001.jsonl"),
    valid.subarray(0, -1),
  );
  assert.equal((await query(address, statusPath("ready"))).status, 503);
});

test("SSE capacity is bounded and disconnect returns a slot", async (t) => {
  const f = fixture(t);
  const { address } = await localServer(t, f);
  const clients = await Promise.all(
    Array.from({ length: 64 }, () => stream(t, address)),
  );
  const busy = await query(address, "/api/events");
  assert.equal(busy.status, 503);
  assert.equal(busy.body.error.code, "BUSY");
  const closed = once(clients[0].res, "close");
  clients[0].close();
  await closed;
  await stream(t, address);
});

async function reservePort() {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server;
}

test("bundled serve CLI: token sources, strict arguments, bind failure and signal shutdown", async (t) => {
  const f = fixture(t);
  await f.project("中文");
  const file = join(f.home, "fixture-token");
  writeFileSync(file, `${token}\r\n`, { mode: 0o600 });
  for (const flags of [
    ["--host", "localhost"],
    ["--host", "fe80::1%lo0"],
    ["--host", "[::1]"],
    ["--port", "0"],
    ["--port", "65536"],
    ["--port", "8787.0"],
    ["--port", "-1"],
    ["--port"],
    ["--port", "1", "--port", "2"],
    ["--ledger", f.home],
    ["--project", "中文"],
    ["positional"],
    ["--token", f.home],
    ["--token", `${file}-missing`],
  ]) {
    const result = spawnSync(process.execPath, [cli, "serve", ...flags], {
      env: f.env,
      encoding: "utf8",
      timeout: 5000,
    });
    assert.equal(result.status, 1, flags[0]);
    assert.equal(result.stdout, "");
    assert.ok(!result.stderr.includes(f.home));
  }
  for (const input of [
    "",
    " ",
    "\ufefftoken",
    "bad token",
    "nested\nline",
    "token\n\n",
    "a".repeat(4097),
    Buffer.from([255]),
  ]) {
    const result = spawnSync(process.execPath, [cli, "serve", "--token", "-"], {
      env: f.env,
      input,
      encoding: "utf8",
      timeout: 5000,
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /invalid or unreadable token source/);
  }
  const held = await reservePort();
  const { port } = held.address();
  const collision = spawnSync(
    process.execPath,
    [cli, "serve", "--port", String(port)],
    { env: f.env, encoding: "utf8", timeout: 5000 },
  );
  held.close();
  await once(held, "close");
  assert.equal(collision.status, 1);
  assert.match(collision.stderr, /address already in use/);
  for (const [source, signal] of [
    [file, "SIGTERM"],
    ["-", "SIGINT"],
  ]) {
    const env = { ...f.env, SILVERMOON_LEDGER: join(f.home, "not-a-project") };
    const child = spawn(
      process.execPath,
      [cli, "serve", "--port", String(port), "--token", source],
      { env },
    );
    t.after(() => {
      if (child.exitCode === null && child.signalCode === null) child.kill();
    });
    child.stdin.end(source === "-" ? `${token}\n` : undefined);
    let output = "";
    let errors = "";
    child.stdout.on("data", (chunk) => {
      output += chunk;
    });
    child.stderr.on("data", (chunk) => {
      errors += chunk;
    });
    await until(() => output.includes("listening"), "CLI readiness");
    assert.equal(
      output.trim(),
      `silvermoon serve listening on http://127.0.0.1:${port} (Bearer authentication enabled)`,
    );
    const address = { address: "127.0.0.1", port };
    assert.equal((await query(address, "/api/health")).status, 401);
    assert.deepEqual(
      (await query(address, "/api/projects", { headers: auth })).body.projects,
      [{ slug: "中文" }],
    );
    const client = await stream(t, address, auth);
    const exit = once(child, "exit");
    child.kill(signal);
    assert.deepEqual(await exit, [0, null]);
    await until(() => client.res.destroyed, "signal closed SSE");
    assert.equal(errors, "");
  }
});
