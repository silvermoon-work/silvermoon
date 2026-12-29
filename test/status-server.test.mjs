import assert from "node:assert/strict";
import { execFile, spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { EventEmitter, once } from "node:events";
import fs, {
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
import { syncBuiltinESMExports } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { promisify } from "node:util";
import {
  atomicWriteSync,
  getLatestSeq,
  initProject,
  pauseRunner,
  tagTask,
} from "../lib/core.mjs";
import { EVENT_POLL_MS } from "../src/event-wakeup.mjs";
import {
  loadLedgerState,
  withExclusiveLock,
  writeSnapshot,
} from "../src/events.mjs";
import { inspectRunner } from "../src/runner-status.mjs";
import { mechanicalIdentity } from "../src/proposer-state.mjs";
import { createStatusHub } from "../src/status-hub.mjs";
import { createStatusProjects } from "../src/status-projects.mjs";
import { digestToken, startStatusServer } from "../src/status-server.mjs";
import { reduceEvents, stageBasis } from "../src/tower.mjs";
import { cliEnv } from "./cli-env.mjs";

const cli = "bin/silvermoon.mjs";
const run = promisify(execFile);
const token = "test-fixture_bearer+1=";
const auth = { Authorization: `bearer   ${token}` };
const statusPath = (slug) => `/api/projects/${encodeURIComponent(slug)}/status`;
const historyPath = (slug) =>
  `/api/projects/${encodeURIComponent(slug)}/events`;
const execution = (taskId) => ({
  taskId,
  stageId: "fixture",
  role: "dev",
  action: "propose",
});

function executionWriter(project) {
  const file = join(project.ledgerDir, ".runner-executions.json");
  const createdAt = new Date().toISOString();
  const meta = {
    ownerToken: randomUUID(),
    pid: process.pid,
    createdAt,
    startedAt: createdAt,
    leaseMs: 60_000,
    adapter: "copilot",
    concurrency: 1,
    activeWorkers: 4000,
  };
  const publishLock = () =>
    atomicWriteSync(
      project.lock,
      JSON.stringify({ ...meta, renewedAt: new Date().toISOString() }),
    );
  return {
    file,
    renew: publishLock,
    publish(items) {
      const ref = randomUUID();
      atomicWriteSync(file, JSON.stringify({ version: 1, ref, items }));
      meta.executionRef = ref;
      publishLock();
    },
  };
}

function fixture(t, dataDir) {
  const home = mkdtempSync(join(tmpdir(), "silvermoon-serve-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  if (dataDir)
    writeFileSync(join(home, "config.json"), JSON.stringify({ dataDir }));
  const projectsDir = join(home, dataDir ?? "", "projects");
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
  const deadline = performance.now() + 5000;
  while (!predicate()) {
    assert.ok(performance.now() < deadline, description);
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
  const receivedAt = [];
  let pending = "";
  res.setEncoding("utf8");
  res.on("data", (chunk) => {
    const parts = (pending + chunk).split("\n\n");
    pending = parts.pop();
    frames.push(...parts);
    const received = Number(process.hrtime.bigint()) / 1e6;
    for (let i = 0; i < parts.length; i++) receivedAt.push(received);
  });
  await until(() => frames.length > 0, "SSE ready");
  assert.equal(frames[0], ": ready");
  return {
    res,
    frames,
    receivedAt,
    get legacyFrames() {
      return frames
        .filter((frame) => !/^event: (gates|execution)\n/.test(frame))
        .map((frame) => {
          if (!frame.startsWith("event: ledger\n")) return frame;
          const { slug, seq } = JSON.parse(frame.split("\ndata: ")[1]);
          return event("ledger", { slug, seq });
        });
    },
    close: () => res.destroy(),
  };
}

function event(type, data) {
  return `event: ${type}\ndata: ${JSON.stringify(data)}`;
}

function payloads(client, type) {
  const prefix = `event: ${type}\ndata: `;
  return client.frames
    .filter((frame) => frame.startsWith(prefix))
    .map((frame) => JSON.parse(frame.slice(prefix.length)));
}

function eventRow(
  seq,
  type,
  payload = {},
  actor = "silvermoon",
  ts = "2026-12-01T10:00:00.000Z",
) {
  if (type === "stage.proposed")
    payload = {
      proposer: actor,
      contractRevision: 1,
      upstreamConsensusId: null,
      ...payload,
    };
  if (
    ["stage.proposed", "stage.approved"].includes(type) &&
    payload.basisCid === undefined
  )
    payload = { ...payload, basisCid: boardBasis(payload.taskId) };
  return `${JSON.stringify({ eventSchemaVersion: 2, seq, type, ts, actor, payload })}\n`;
}

test("v4 CLI, wait, HTTP and SSE agree on a mechanical fallback without public diagnostics", async (t) => {
  const f = fixture(t);
  const slug = "mechanical-observation";
  const { current, ledgerDir } = await f.project(slug);
  const cid = "bafybeifbakf6zhj64jdcgz7ficc7tr4vkp6oxmfbkpvqkayeslrckhv4ue";
  const task = boardTask(1);
  const stage = (id, fields = {}) => ({
    id,
    deliverable: id,
    proposer: "dev",
    approvers: [],
    ...fields,
  });
  task.towerSpec.stages = [
    stage("implementation"),
    stage("landing", {
      mechanicalProposer: {
        cid,
        bind: {
          remote: { const: "https://github.com/example/private-target.git" },
          branch: { const: "main" },
          candidate: { input: "implementation" },
        },
      },
    }),
  ];
  appendFileSync(
    current,
    eventRow(2, "mechanical.enabled", { version: 1 }) +
      eventRow(3, "task.created", task),
  );
  const before = loadLedgerState(ledgerDir);
  appendFileSync(
    current,
    eventRow(
      4,
      "stage.proposed",
      {
        taskId: "1",
        stageId: "implementation",
        source: "llm",
        basisCid: stageBasis(before._raw, before.tasks.get("1"), 0),
        artifactCid: cid,
      },
      "dev",
    ),
  );
  const state = loadLedgerState(ledgerDir);
  const identity = mechanicalIdentity(state._raw, state.tasks.get("1"), 1);
  const { address } = await localServer(t, f);
  const client = await stream(t, address);
  const status = async () => (await query(address, statusPath(slug))).body;
  assert.equal((await query(address, "/api/health")).body.protocolVersion, 4);
  assert.equal((await status()).tasks[0].stages[1].mechanical.state, "ready");
  appendFileSync(current, eventRow(5, "mechanical.started", identity));
  await until(
    () => payloads(client, "ledger").some(({ seq }) => seq === 5),
    "mechanical start streamed",
  );
  assert.equal((await status()).tasks[0].stages[1].mechanical.state, "running");
  const candidate = "6".repeat(40);
  appendFileSync(
    current,
    eventRow(6, "mechanical.finished", {
      ...identity,
      attemptSeq: 5,
      outcome: "fallback",
      code: "merge-conflict",
      diagnostic: {
        code: "merge-conflict",
        step: "prepare",
        observed: { candidate, writeState: "none" },
      },
    }),
  );
  await until(
    () => payloads(client, "ledger").some(({ seq }) => seq === 6),
    "mechanical fallback streamed",
  );
  const runJson = async (...args) =>
    JSON.parse(
      (
        await run(
          process.execPath,
          [cli, ...args, "--project", slug, "--json"],
          { env: f.env },
        )
      ).stdout,
    );
  const shown = await runJson("show-task", "--task", "1");
  const waited = await runJson(
    "wait-event",
    "--task",
    "1",
    "--on",
    "task-change",
    "--after-seq",
    "5",
    "--timeout-ms",
    "50",
  );
  const snapshot = await status();
  const history = (await query(address, `${historyPath(slug)}?afterSeq=5`))
    .body;
  const streamed = payloads(client, "ledger").find(
    ({ seq }) => seq === 6,
  ).event;
  const projection = ({ basisCid, mechanical, proposalSource }) => ({
    basisCid,
    mechanical,
    proposalSource,
  });
  assert.deepEqual(
    projection(waited.tasks[0]),
    projection(snapshot.tasks[0].stages[1]),
  );
  assert.deepEqual(
    projection(shown.task.stages[1]),
    projection(waited.tasks[0]),
  );
  assert.equal(waited.tasks[0].lastChangeSeq, 6);
  assert.deepEqual(waited.tasks[0].changes, ["mechanical"]);
  assert.equal(streamed.basisCid, identity.basisCid);
  assert.equal(streamed.attemptSeq, 5);
  assert.equal(streamed.outcome, "fallback");
  assert.deepEqual(history.events, [streamed]);
  assert.deepEqual(snapshot.recentEvents.at(-1), streamed);
  assert.equal(
    shown.task.stages[1].mechanicalHandoff.diagnostic.observed.candidate,
    candidate,
  );
  assert.doesNotMatch(
    JSON.stringify({ snapshot, history, streamed, waited }),
    /private-target|66666666|diagnostic.*candidate/u,
  );
  client.close();
  appendFileSync(
    current,
    eventRow(
      7,
      "stage.proposed",
      {
        taskId: "1",
        stageId: "landing",
        basisCid: identity.basisCid,
        upstreamConsensusId: 4,
        source: "llm",
        attemptSeq: 5,
        artifactCid: cid,
      },
      "dev",
    ),
  );
  const reconnected = await stream(t, address, { "Last-Event-ID": "5" });
  const recovered = await status();
  const backfill = (await query(address, `${historyPath(slug)}?afterSeq=6`))
    .body;
  assert.equal(recovered.latestSeq, 7);
  assert.equal(recovered.tasks[0].stages[1].proposalSource, "llm");
  assert.equal(recovered.tasks[0].stages[1].mechanical.state, "fallback");
  assert.equal(backfill.events[0].proposalSource, "llm");
  assert.equal(backfill.events[0].attemptSeq, 5);
  assert.deepEqual(payloads(reconnected, "ledger"), []);
});

const boardStage = {
  id: "design",
  deliverable: "design",
  label: "设计",
  proposer: "arch",
  approvers: ["user"],
};

function boardBasis(id) {
  const { _raw, tasks } = reduceEvents([
    JSON.parse(eventRow(1, "task.created", boardTask(id))),
  ]);
  return stageBasis(_raw, tasks.get(id), 0);
}

test("an incompatible snapshot prefix is isolated from healthy projects in HTTP and SSE", async (t) => {
  const f = fixture(t);
  const old = await f.project("legacy");
  const healthy = await f.project("healthy");
  const state = loadLedgerState(old.ledgerDir);
  writeSnapshot(old.ledgerDir, state._raw);
  const { address } = await localServer(t, f);
  const client = await stream(t, address);
  assert.equal((await query(address, statusPath("legacy"))).status, 200);
  const sentinel = "PRIVATE-LEGACY-PREFIX";
  const first = JSON.parse(readFileSync(old.current, "utf8"));
  atomicWriteSync(
    old.current,
    eventRow(1, first.type, { ...first.payload, goal: sentinel }).replace(
      '"eventSchemaVersion":2,',
      "",
    ),
  );
  await until(
    () =>
      client.frames.includes(
        event("project", { slug: "legacy", state: "unavailable" }),
      ),
    "legacy project became unavailable",
  );
  const bad = await query(address, statusPath("legacy"));
  const history = await query(address, historyPath("legacy"));
  assert.equal(bad.status, 503);
  assert.equal(history.status, 503);
  assert.match(JSON.stringify(bad.body), /PROJECT_UNAVAILABLE/);
  appendFileSync(healthy.current, eventRow(2, "task.created", boardTask("1")));
  await until(
    () =>
      payloads(client, "ledger").some(
        ({ slug, seq }) => slug === "healthy" && seq === 2,
      ),
    "healthy project still publishes",
  );
  assert.equal((await query(address, statusPath("healthy"))).status, 200);
  assert.doesNotMatch(
    JSON.stringify([bad.body, history.body, client.frames]),
    new RegExp(sentinel),
  );
});

test("HTTP and SSE report Andon and retry without disclosing the reason", async (t) => {
  const f = fixture(t);
  const project = await f.project("andon");
  appendFileSync(
    project.current,
    eventRow(2, "role.defined", { id: "arch" }) +
      eventRow(3, "task.created", boardTask("1")),
  );
  const { address } = await localServer(t, f, {
    observers: { heartbeatMs: 50 },
  });
  const client = await stream(t, address);
  const status = async () => (await query(address, statusPath("andon"))).body;
  const basisCid = (await status()).tasks[0].stages[0].basisCid;
  const secret = "PRIVATE-ANDON-SENTINEL";
  appendFileSync(
    project.current,
    eventRow(
      4,
      "stage.andon",
      {
        taskId: "1",
        stageId: "design",
        role: "arch",
        action: "propose",
        dispatchId: "dispatch-andon",
        dispatchEpoch: 1,
        proposalId: null,
        basisCid,
        kind: "reported",
        reason: secret,
      },
      "arch",
    ),
  );
  await until(
    () => payloads(client, "ledger").some(({ seq }) => seq === 4),
    "Andon notification",
  );
  const stopped = await status();
  assert.equal(stopped.tasks[0].stages[0].andonSeq, 4);
  assert.equal(stopped.recentEvents.at(-1).type, "stage.andon");
  assert.equal(stopped.needUserItems[0].reason, "andon");
  assert.equal(stopped.needUserItems[0].basisCid, basisCid);
  assert.equal(
    stopped.tasks[0].gates[0].nextStep,
    "核实停线原因，修正受影响的输入或等待环境恢复。",
  );
  assert.doesNotMatch(JSON.stringify(stopped), /retry-stage --task/);
  appendFileSync(
    project.current,
    eventRow(5, "stage.retried", {
      taskId: "1",
      stageId: "design",
      previousBasisCid: basisCid,
      reason: secret,
    }),
  );
  await until(
    () => payloads(client, "ledger").some(({ seq }) => seq === 5),
    "retry notification",
  );
  const resumed = await status();
  assert.equal(resumed.tasks[0].stages[0].andonSeq, null);
  assert.notEqual(resumed.tasks[0].stages[0].basisCid, basisCid);
  assert.deepEqual(resumed.needUserItems, []);
  assert.equal(resumed.recentEvents.at(-1).type, "stage.retried");
  assert.ok(
    !JSON.stringify([stopped, resumed, client.frames]).includes(secret),
  );
});

function boardTask(id) {
  return {
    id: String(id),
    title: "看板任务",
    kind: "feature",
    tags: ["api"],
    status: "active",
    description: "PRIVATE-TASK-BODY",
    towerSpec: { stages: [boardStage] },
    dependencies: [],
  };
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
    const {
      ok,
      latestSeq,
      runner,
      tasks,
      tags,
      needUserItems,
      recentEvents,
      historyId,
    } = (await get(statusPath(slug))).body;
    assert.deepEqual(
      { ok, latestSeq, runner },
      {
        ok: true,
        latestSeq: 1,
        runner: {
          status: "stopped",
          running: false,
          paused: false,
          diagnostic: null,
        },
      },
    );
    assert.deepEqual([tasks, tags, needUserItems], [[], [], []]);
    assert.equal(recentEvents[0].type, "project.initialized");
    assert.equal((await get(historyPath(slug))).body.historyId, historyId);
  }
  for (const path of [
    "/api/health",
    "/api/projects",
    statusPath("a-proj"),
    historyPath("a-proj"),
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
    "/api/projects/%2e%2e/events?afterSeq=0",
    "/api/projects/a%2fb/events",
    "/api/projects/a%5cb/events",
    "/api/projects/a-proj/status?afterSeq=0",
    "/api/events?token=not-a-supported-credential",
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
    historyPath("missing"),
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
    assert.deepEqual(
      {
        ok: reply.body.ok,
        slug: reply.body.slug,
        latestSeq: reply.body.latestSeq,
        runner: reply.body.runner,
      },
      {
        ok: true,
        slug: "demo",
        latestSeq: getLatestSeq(p.ledgerDir),
        runner: { status, running, paused, diagnostic },
      },
    );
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
});

test(
  "unreadable project stays listed and recovers without a discovery removal",
  {
    skip:
      process.platform === "win32" || process.getuid?.() === 0
        ? "requires an unprivileged POSIX user"
        : false,
  },
  async (t) => {
    const f = fixture(t);
    const p = await f.project("demo");
    await f.project("other");
    const { address } = await localServer(t, f, {
      observers: { discoveryMs: 40 },
    });
    const client = await stream(t, address);
    const baseline = await query(address, statusPath("demo"));
    assert.equal(baseline.status, 200);

    const unavailable = event("project", {
      slug: "demo",
      state: "unavailable",
    });
    chmodSync(p.ledgerDir, 0);
    try {
      for (const path of [statusPath("demo"), historyPath("demo")]) {
        const response = await query(address, path);
        assert.equal(response.status, 503);
        assert.deepEqual(response.body, {
          ok: false,
          error: { code: "PROJECT_UNAVAILABLE" },
        });
      }
      const listing = await query(address, "/api/projects");
      assert.equal(listing.status, 200);
      assert.deepEqual(listing.body.projects, [
        { slug: "demo" },
        { slug: "other" },
      ]);
      assert.equal((await query(address, statusPath("other"))).status, 200);
      await until(() => client.frames.includes(unavailable), "permission loss");
    } finally {
      chmodSync(p.ledgerDir, 0o700);
    }

    const recovered = event("project", { slug: "demo", state: "recovered" });
    await until(
      () => client.frames.includes(recovered),
      "permissions restored",
    );
    assert.deepEqual(
      client.frames.filter((frame) => frame.startsWith("event: project\n")),
      [unavailable, recovered],
    );
    const restored = await query(address, statusPath("demo"));
    assert.equal(restored.status, 200);
    assert.equal(restored.body.historyId, baseline.body.historyId);
    assert.equal(restored.body.latestSeq, baseline.body.latestSeq);
  },
);

test("one watcher per project: half-lines, lock-only Runner changes, surviving client, and reconnect", async (t) => {
  const f = fixture(t);
  const p = await f.project("中文");
  const startedAt = new Date(Date.now() - 1000).toISOString();
  const lock = {
    ownerToken: "first-runner",
    pid: 1,
    createdAt: startedAt,
    renewedAt: startedAt,
    leaseMs: 60_000,
    adapter: "copilot",
    concurrency: 1,
  };
  writeFileSync(p.lock, JSON.stringify(lock));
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
      sampleRunner(path, runner) {
        samples++;
        return inspectRunner(path, runner, { probePid() {} });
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
      eventSchemaVersion: 2,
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
    const seq2 = event("ledger", { slug: "中文", seq: 2 });
    const seq3 = event("ledger", { slug: "中文", seq: 3 });
    await until(() => client.legacyFrames.includes(seq3), "shared seq 3");
    assert.equal(
      client.legacyFrames.find((frame) => frame.startsWith("event:")),
      seq2,
    );
    await until(
      () => client.frames.some((frame) => frame.startsWith("event: runner")),
      "runner changed",
    );
  }
  const runnerFrames = (client) =>
    client.frames.filter((frame) => frame.startsWith("event: runner\n"));
  const pauseNotice = runnerFrames(first)[0];
  assert.deepEqual(runnerFrames(first), [pauseNotice]);
  assert.deepEqual(runnerFrames(second), [pauseNotice]);
  const head = readFileSync(p.current);
  lock.renewedAt = new Date().toISOString();
  writeFileSync(p.lock, JSON.stringify(lock));
  const beforeRenewalPoll = samples;
  await until(() => samples > beforeRenewalPoll, "polled renewed lock");
  for (const client of [first, second]) {
    const before = client.frames.length;
    await until(
      () => client.frames.slice(before).includes(": keepalive"),
      "heartbeat after renewed lock was sampled",
    );
    assert.deepEqual(runnerFrames(client), [pauseNotice]);
  }
  writeFileSync(
    p.lock,
    JSON.stringify({
      ...lock,
      ownerToken: "replacement-runner",
      pid: 2,
      createdAt: lock.renewedAt,
    }),
  );
  const replacementNotice = event("runner", {
    slug: "中文",
    latestSeq: 3,
    runner: {
      status: "running",
      running: true,
      paused: true,
      diagnostic: null,
    },
  });
  for (const client of [first, second]) {
    await until(
      () => runnerFrames(client).length >= 2,
      "lock-only Runner replacement reached both clients",
    );
    const before = client.frames.length;
    await until(
      () => client.frames.slice(before).includes(": keepalive"),
      "heartbeat after Runner replacement",
    );
    assert.deepEqual(runnerFrames(client), [pauseNotice, replacementNotice]);
  }
  assert.deepEqual(readFileSync(p.current), head);
  for (const client of [first, second]) {
    assert.deepEqual(
      client.legacyFrames.filter((frame) =>
        frame.startsWith("event: ledger\n"),
      ),
      [
        event("ledger", { slug: "中文", seq: 2 }),
        event("ledger", { slug: "中文", seq: 3 }),
      ],
    );
  }
  const firstClosed = once(first.res, "close");
  first.close();
  await firstClosed;
  await run(
    process.execPath,
    [cli, "create-task", "--project", "中文", "--title", "one client left"],
    { env: f.env },
  );
  const seq4 = event("ledger", { slug: "中文", seq: 4 });
  await until(
    () => second.legacyFrames.includes(seq4),
    "remaining client active",
  );
  assert.ok(!first.legacyFrames.includes(seq4));
  assert.equal(closes, 0);
  assert.deepEqual(runnerFrames(second), [pauseNotice, replacementNotice]);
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
    5,
  );
  watch.emit("error", new Error("watch unavailable"));
  await run(
    process.execPath,
    [cli, "create-task", "--project", "中文", "--title", "new activity"],
    { env: f.env },
  );
  await until(
    () =>
      reconnect.legacyFrames.includes(
        event("ledger", { slug: "中文", seq: 6 }),
      ),
    "polling after watch failure",
  );
  assert.deepEqual(
    reconnect.legacyFrames.filter((frame) => frame.startsWith("event:")),
    [event("ledger", { slug: "中文", seq: 6 })],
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
    () => client.legacyFrames.includes(event("ledger", { slug: "b", seq: 2 })),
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
  // Windows holds open directory handles for active fs.watch watchers,
  // preventing rename of watched project directories while SSE is subscribed.
  if (process.platform !== "win32") {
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
  }
  const c = await f.project("c");
  await until(
    () =>
      client.frames.includes(event("project", { slug: "c", state: "added" })),
    "project added",
  );
  if (process.platform !== "win32") {
    renameSync(c.ledgerDir, join(f.home, "c-removed"));
    await until(
      () =>
        client.frames.includes(
          event("project", { slug: "c", state: "removed" }),
        ),
      "project removed",
    );
  }
});

test("HTTP rejects a valid prefix rollback against the SSE head, without moving the cursor or inheriting it on replacement", async (t) => {
  const f = fixture(t);
  const p = await f.project("demo");
  const prefix = readFileSync(p.current);
  await pauseRunner({ ledgerDir: p.ledgerDir, reason: "rollback fixture" });
  const saved = readFileSync(p.current);
  const path = statusPath("demo");
  let wake;
  // Hold background polls so HTTP can read ahead before the next manual wakeup.
  const realTimeout = globalThis.setTimeout;
  t.mock.method(globalThis, "setTimeout", (fn, ms, ...args) =>
    realTimeout(fn, ms === EVENT_POLL_MS ? 60_000 : ms, ...args),
  );
  t.mock.timers.enable({ apis: ["setInterval"] });
  const { address } = await localServer(t, f, {
    observers: {
      watchEvents(_path, notify) {
        wake = notify;
        return Object.assign(new EventEmitter(), { close() {} });
      },
    },
  });
  const client = await stream(t, address);
  const get = () => query(address, path);
  const healthy = await get();
  assert.equal(healthy.status, 200);
  assert.equal(healthy.body.latestSeq, 2);
  assert.equal(healthy.body.runner.paused, true);

  writeFileSync(p.current, prefix);
  wake();
  const unavailable = event("project", { slug: "demo", state: "unavailable" });
  await until(() => client.frames.includes(unavailable), "rollback detected");
  const rolledBack = await get();
  assert.equal(rolledBack.status, 503);
  assert.deepEqual(rolledBack.body, {
    ok: false,
    error: { code: "PROJECT_UNAVAILABLE" },
  });

  writeFileSync(p.current, saved);
  const restored = await get();
  assert.equal(restored.status, 200);
  assert.deepEqual(restored.body, healthy.body);
  wake();
  const recovered = event("project", { slug: "demo", state: "recovered" });
  await until(() => client.frames.includes(recovered), "same head recovered");

  await run(
    process.execPath,
    [cli, "create-task", "--project", "demo", "--title", "after recovery"],
    { env: f.env },
  );
  assert.equal((await get()).body.latestSeq, 3);
  wake();
  const seq3 = event("ledger", { slug: "demo", seq: 3 });
  await until(
    () => client.legacyFrames.includes(seq3),
    "HTTP did not consume seq 3",
  );
  assert.deepEqual(
    client.legacyFrames.filter((frame) => frame.startsWith("event:")),
    [unavailable, recovered, seq3],
  );

  renameSync(p.ledgerDir, join(f.home, "old-demo"));
  await f.project("demo");
  const replacement = await get();
  assert.equal(replacement.status, 200);
  assert.equal(replacement.body.latestSeq, 1);
  assert.equal(replacement.body.runner.paused, false);
  t.mock.timers.tick(2000);
  const added = event("project", { slug: "demo", state: "added" });
  await until(() => client.frames.includes(added), "replacement discovered");
  assert.deepEqual(
    client.legacyFrames.filter((frame) => frame.startsWith("event:")),
    [
      unavailable,
      recovered,
      seq3,
      event("project", { slug: "demo", state: "removed" }),
      added,
    ],
  );
});

test("effective task priorities and priority event attribution agree across status, history and SSE", async (t) => {
  const f = fixture(t);
  const p = await f.project("demo");
  appendFileSync(
    p.current,
    eventRow(2, "task.created", boardTask(1)) +
      eventRow(3, "task.created", { ...boardTask(2), priority: "high" }),
  );
  let wake;
  const { address } = await localServer(t, f, {
    observers: {
      watchEvents(_dir, notify) {
        wake = notify;
        return Object.assign(new EventEmitter(), { close() {} });
      },
    },
  });
  const expectPriorities = async (seq, priorities) => {
    const { status, body } = await query(address, statusPath("demo"));
    assert.equal(status, 200);
    assert.equal(body.latestSeq, seq);
    assert.deepEqual(
      body.tasks.map(({ id, priority }) => [id, priority]),
      priorities,
    );
    return body;
  };
  await expectPriorities(3, [
    ["1", "normal"],
    ["2", "high"],
  ]);
  const client = await stream(t, address);
  appendFileSync(
    p.current,
    eventRow(4, "task.priority.set", { taskId: "2", priority: "urgent" }),
  );
  wake();
  await until(
    () => payloads(client, "ledger").length > 0,
    "priority change delivered",
  );
  const snapshot = await expectPriorities(4, [
    ["1", "normal"],
    ["2", "urgent"],
  ]);
  const history = await query(
    address,
    `${historyPath("demo")}?afterSeq=3&historyId=${snapshot.historyId}`,
  );
  assert.equal(history.status, 200);
  const summary = {
    seq: 4,
    ts: "2026-12-01T10:00:00.000Z",
    type: "task.priority.set",
    actor: "silvermoon",
    taskId: "2",
    stageId: null,
  };
  assert.deepEqual(
    {
      status: snapshot.recentEvents.at(-1),
      history: history.body.events,
      sse: payloads(client, "ledger"),
    },
    {
      status: summary,
      history: [summary],
      sse: [
        { slug: "demo", seq: 4, historyId: snapshot.historyId, event: summary },
      ],
    },
  );
});

test("v2 emits a project gate notice when another task closes the prerequisite", async (t) => {
  const f = fixture(t);
  const slug = "indirect-wait";
  const p = await f.project(slug);
  appendFileSync(
    p.current,
    eventRow(2, "task.created", boardTask(1)) +
      eventRow(3, "task.created", boardTask(2)) +
      eventRow(4, "task.created", boardTask(3)) +
      eventRow(5, "task.waits.updated", {
        taskId: "2",
        dependencies: [{ at: "design", taskId: "1", stageId: null }],
      }) +
      eventRow(6, "task.waits.updated", {
        taskId: "3",
        dependencies: [{ at: "design", taskId: "1", stageId: "design" }],
      }),
  );
  const { address } = await localServer(t, f);
  const status = async () => (await query(address, statusPath(slug))).body;
  const consumer = (snapshot) => snapshot.tasks.find(({ id }) => id === "2");
  const client = await stream(t, address);
  const before = await status();
  assert.equal(before.waitModel, 2);
  assert.equal(consumer(before).status, "active");
  assert.equal(consumer(before).blocked, true);
  assert.equal(consumer(before).blockers[0].resolution, "auto");
  assert.deepEqual(before.needUserItems, []);
  appendFileSync(
    p.current,
    eventRow(7, "task.closed", {
      taskId: "1",
      resolution: "obsolete",
      targetTaskId: null,
      reason: "PRIVATE-CLOSURE",
    }),
  );
  await until(
    () => payloads(client, "gates").some(({ latestSeq }) => latestSeq === 7),
    "dependent becomes runnable after another task closes",
  );
  assert.deepEqual(
    payloads(client, "ledger").map(({ event }) => event.taskId),
    ["1"],
  );
  const after = await status();
  assert.equal(after.latestSeq, 7);
  assert.equal(consumer(after).status, "active");
  assert.equal(consumer(after).blocked, false);
  assert.equal(consumer(after).dependencies[0].satisfied, true);
  const waitingForStage = after.tasks.find(({ id }) => id === "3");
  assert.equal(waitingForStage.blocked, true);
  assert.equal(waitingForStage.blockers[0].resolution, "action");
  assert.equal(
    waitingForStage.blockers[0].reasonCode,
    "closed-without-consensus",
  );
  assert.deepEqual(
    after.needUserItems.map(({ reason, taskId }) => [reason, taskId]),
    [["dependency", "3"]],
  );
  assert.ok(!JSON.stringify(after).includes("PRIVATE-CLOSURE"));
});

test("publishes terminal tag edits in SSE and the status snapshot", async (t) => {
  const f = fixture(t);
  const slug = "terminal-tags";
  const { ledgerDir, current } = await f.project(slug);
  appendFileSync(
    current,
    eventRow(2, "task.created", boardTask(1)) +
      eventRow(3, "task.closed", {
        taskId: "1",
        resolution: "obsolete",
        targetTaskId: null,
        reason: "Retired",
      }) +
      eventRow(4, "task.created", {
        ...boardTask(2),
        towerSpec: { stages: [{ ...boardStage, approvers: [] }] },
      }),
  );
  const { _raw, tasks } = loadLedgerState(ledgerDir);
  appendFileSync(
    current,
    eventRow(
      5,
      "stage.proposed",
      {
        taskId: "2",
        stageId: "design",
        basisCid: stageBasis(_raw, tasks.get("2"), 0),
      },
      "arch",
    ),
  );
  const { address } = await localServer(t, f);
  const client = await stream(t, address);
  const get = () => query(address, statusPath(slug));
  const before = await get();
  assert.equal(before.status, 200);
  assert.deepEqual(before.body.tags, ["api"]);
  const updates = [];
  for (const [taskId, status] of [
    ["1", "closed"],
    ["2", "completed"],
  ]) {
    assert.equal(
      before.body.tasks.find(({ id }) => id === taskId).status,
      status,
    );
    updates.push(
      await tagTask({
        ledgerDir,
        taskId,
        add: ["archive"],
        remove: ["api"],
      }),
    );
  }
  await until(
    () => payloads(client, "ledger").length === 2,
    "terminal tag updates delivered",
  );
  const after = await get();
  assert.equal(after.status, 200);
  assert.deepEqual(after.body.tags, ["archive"]);
  assert.deepEqual(
    after.body.tasks,
    before.body.tasks.map((task) => ({ ...task, tags: ["archive"] })),
  );
  const recent = after.body.recentEvents.slice(-2);
  assert.deepEqual(
    recent.map(({ seq, type, taskId }) => ({ seq, type, taskId })),
    updates.map(({ seq, taskId }) => ({
      seq,
      type: "task.tags.updated",
      taskId,
    })),
  );
  assert.deepEqual(
    payloads(client, "ledger"),
    recent.map((event) => ({
      slug,
      seq: event.seq,
      historyId: after.body.historyId,
      event,
    })),
  );
});

test("v2 readiness, same-prefix reads, lock-only gates and reconnect paging share one event projection", async (t) => {
  const f = fixture(t);
  const p = await f.project("中文");
  const slug = "中文";
  let onRunnerRead;
  let wake;
  const { address } = await localServer(t, f, {
    tokenDigest: digestToken(token),
    observers: {
      watchEvents(_dir, notify) {
        if (!wake)
          appendFileSync(p.current, eventRow(2, "task.created", boardTask(1)));
        wake = notify;
        return Object.assign(new EventEmitter(), { close() {} });
      },
      sampleRunner(path, pause) {
        onRunnerRead?.();
        return inspectRunner(path, pause);
      },
    },
  });
  const get = (path) => query(address, path, { headers: auth });
  const status = async () => (await get(statusPath(slug))).body;
  const history = (suffix = "") => get(historyPath(slug) + suffix);
  assert.deepEqual((await get("/api/health")).body, {
    ok: true,
    service: "silvermoon",
    protocolVersion: 4,
  });
  const client = await stream(t, address, auth);
  await until(
    () => payloads(client, "ledger").length === 1,
    "watch registration gap covered",
  );
  const baseline = await status();
  const { historyId } = baseline;
  assert.deepEqual(payloads(client, "ledger")[0], {
    slug,
    seq: 2,
    historyId,
    event: baseline.recentEvents.at(-1),
  });
  assert.deepEqual(baseline.tasks[0].stages, [
    {
      stageId: "design",
      label: "设计",
      status: "pending",
      skipped: false,
      proposer: "arch",
      approvers: ["user"],
      currentProposalId: null,
      basisCid: boardBasis("1"),
      mechanical: { state: "unconfigured", attemptSeq: null },
      proposalSource: null,
      andonSeq: null,
    },
  ]);
  const proposal = {
    taskId: "1",
    stageId: "design",
    summary: "PRIVATE-PROPOSAL",
  };
  onRunnerRead = () => {
    onRunnerRead = undefined;
    appendFileSync(p.current, eventRow(3, "stage.proposed", proposal, "arch"));
  };
  assert.deepEqual(await status(), baseline);
  const proposed = await status();
  assert.equal(proposed.latestSeq, 3);
  assert.deepEqual(proposed.tags, ["api"]);
  assert.equal(proposed.tasks[0].stages[0].currentProposalId, 3);
  assert.deepEqual(proposed.needUserItems, [
    {
      id: '["user-approval","1","design",3,"user",null,null]',
      reason: "user-approval",
      message: "等待用户审批",
      taskId: "1",
      stageId: "design",
      proposalId: 3,
      role: "user",
    },
  ]);
  wake();
  await until(
    () => payloads(client, "ledger").length === 2,
    "HTTP did not consume notice",
  );
  const replay = (await history(`?afterSeq=1&historyId=${historyId}`)).body;
  assert.deepEqual(
    replay.events,
    payloads(client, "ledger").map((item) => item.event),
  );
  assert.deepEqual(proposed.recentEvents.slice(1), replay.events);
  assert.ok(
    !JSON.stringify({ baseline, proposed, replay }).includes("PRIVATE-"),
  );
  assert.ok(!client.frames.join("").includes(token));

  appendFileSync(p.current, eventRow(4, "task.created", boardTask(2)));
  wake();
  await until(
    () => payloads(client, "ledger").length === 3,
    "pending task visible",
  );
  const now = new Date().toISOString();
  writeFileSync(
    p.lock,
    JSON.stringify({
      ownerToken: "PRIVATE-OWNER",
      pid: process.pid,
      createdAt: now,
      renewedAt: now,
      leaseMs: 60_000,
      adapter: "copilot",
      concurrency: 1,
      maxRejections: 5,
    }),
  );
  await until(
    () =>
      payloads(client, "runner").length === 1 &&
      payloads(client, "gates").some((notice) => notice.latestSeq === 4),
    "lock-only notices",
  );
  const running = await status();
  assert.equal(running.latestSeq, 4);
  assert.deepEqual(running.gateScope, {
    adapter: "copilot",
    modelChecks: "evaluated",
    maxRejections: 5,
    maxRejectionsSource: "runner",
  });
  assert.deepEqual(
    running.needUserItems.map((gate) => gate.reason),
    ["missing-role-model", "user-approval"],
  );
  assert.ok(!JSON.stringify(running).includes("PRIVATE-OWNER"));
  const closed = once(client.res, "close");
  client.close();
  await closed;
  appendFileSync(
    p.current,
    eventRow(5, "stage.approved", {
      ...proposal,
      proposalId: 3,
      approver: "user",
      confirmation: "PRIVATE-CONFIRMATION",
    }) + eventRow(6, "runner.paused", { reason: "PRIVATE-PAUSE" }),
  );
  unlinkSync(p.lock);
  // A new stream starts at the current baseline, not a Last-Event-ID.
  const reconnect = await stream(t, address, { ...auth, "Last-Event-ID": "4" });
  const reconnected = await status();
  assert.equal(reconnected.historyId, historyId);
  assert.deepEqual(reconnected.needUserItems, []);
  assert.equal(reconnected.tasks.at(-1).completedSeq, 5);
  const page = async (after) =>
    (await history(`?afterSeq=${after}&limit=1&historyId=${historyId}`)).body;
  assert.equal((await page(4)).hasMore, true);
  appendFileSync(p.current, eventRow(7, "runner.resumed"));
  wake();
  await until(
    () => payloads(reconnect, "ledger").length === 1,
    "live event overlaps replay",
  );
  const second = await page(5);
  const third = await page(second.nextAfterSeq);
  assert.equal(second.nextAfterSeq, 6);
  assert.deepEqual(
    third.events,
    payloads(reconnect, "ledger").map((item) => item.event),
  );
  assert.deepEqual((await page(7)).events, []);
  assert.equal(third.hasMore, false);
});

test("AC-10: built serve v3 exposes attribute snapshots and correlates SSE with history", async (t) => {
  const f = fixture(t);
  const slug = "tag-qa";
  await f.project(slug);
  const invoke = async (...args) =>
    JSON.parse(
      (
        await run(
          process.execPath,
          [cli, ...args, "--project", slug, "--json"],
          { env: f.env, timeout: 5000 },
        )
      ).stdout,
    );
  const a = await invoke(
    "create-task",
    "--title",
    "A",
    "--tags",
    "domain",
    "--tags",
    "domain:ipab",
  );
  const b = await invoke(
    "create-task",
    "--title",
    "B",
    "--tags",
    "domain:ipab",
  );
  await invoke("create-task", "--title", "C", "--tags", "domain:silvermoon");
  const held = await reservePort();
  const { port } = held.address();
  const reserved = once(held, "close");
  held.close();
  await reserved;
  const child = spawn(
    process.execPath,
    [
      cli,
      "serve",
      "--host",
      "127.0.0.1",
      "--port",
      String(port),
      "--token",
      "-",
    ],
    { env: f.env },
  );
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, "exit");
      child.kill();
      await exited;
    }
  });
  let output = "";
  child.stdout.on("data", (chunk) => {
    output += chunk;
  });
  child.stdin.end(`${token}\n`);
  await until(() => output.includes("listening"), "attribute server readiness");
  const address = { address: "127.0.0.1", port };
  const get = (path) => query(address, path, { headers: auth });
  assert.equal((await query(address, statusPath(slug))).status, 401);
  const health = (await get("/api/health")).body;
  assert.equal(health.service, "silvermoon");
  assert.equal(health.protocolVersion, 4);
  const snapshot = async () => (await get(statusPath(slug))).body;
  const baseline = await snapshot();
  assert.deepEqual(baseline.tags, [
    "domain",
    "domain:ipab",
    "domain:silvermoon",
  ]);
  const { historyId } = baseline;
  const client = await stream(t, address, auth);
  const summarize = async (after, seq, taskId) => {
    const page = (
      await get(`${historyPath(slug)}?afterSeq=${after}&historyId=${historyId}`)
    ).body;
    assert.equal(page.historyId, historyId);
    assert.equal(page.nextAfterSeq, seq);
    assert.equal(page.hasMore, false);
    assert.equal(page.events.length, 1);
    const [item] = page.events;
    assert.deepEqual(
      [item.type, item.taskId, item.seq, item.stageId],
      ["task.tags.updated", taskId, seq, null],
    );
    for (const field of ["payload", "add", "remove"])
      assert.equal(Object.hasOwn(item, field), false);
    return item;
  };
  let cursor = baseline.latestSeq;
  for (const [option, tag, tags] of [
    ["--add", "domain:silvermoon", ["domain", "domain:silvermoon"]],
    ["--remove", "domain:", ["domain"]],
  ]) {
    const { seq } = await invoke("tag-task", "--task", a.id, option, tag);
    await until(
      () => payloads(client, "ledger").some((item) => item.seq === seq),
      `SSE tag delta ${seq}`,
    );
    const item = await summarize(cursor, seq, a.id);
    assert.deepEqual(
      payloads(client, "ledger").find((notice) => notice.seq === seq),
      { slug, historyId, seq, event: item },
    );
    const view = await snapshot();
    assert.equal(view.latestSeq, seq);
    assert.deepEqual(view.tasks.find(({ id }) => id === a.id).tags, tags);
    assert.deepEqual(view.tags, baseline.tags);
    cursor = seq;
  }
  client.close();
  const { seq } = await invoke(
    "tag-task",
    "--task",
    b.id,
    "--remove",
    "domain:ipab",
  );
  const reconnect = await stream(t, address, {
    ...auth,
    "Last-Event-ID": String(cursor),
  });
  await summarize(cursor, seq, b.id);
  const after = await snapshot();
  assert.equal(after.latestSeq, seq);
  assert.deepEqual(after.tags, ["domain", "domain:silvermoon"]);
  assert.deepEqual(after.tasks.find(({ id }) => id === b.id).tags, []);
  assert.deepEqual(payloads(reconnect, "ledger"), []);
  reconnect.close();
});

test("v2 windows, validated cursors and same-directory reset", async (t) => {
  const f = fixture(t);
  const p = await f.project("demo");
  const original = readFileSync(p.current, "utf8");
  let notify;
  const { address } = await localServer(t, f, {
    observers: {
      watchEvents(_dir, wake) {
        notify = wake;
        return Object.assign(new EventEmitter(), { close() {} });
      },
    },
  });
  const get = (suffix = "") => query(address, historyPath("demo") + suffix);
  const snapshot = async () => (await query(address, statusPath("demo"))).body;
  const { historyId } = await snapshot();
  const empty = await get("?afterSeq=1");
  assert.deepEqual(empty.body, {
    ok: true,
    slug: "demo",
    historyId,
    latestSeq: 1,
    firstAvailableSeq: 1,
    events: [],
    nextAfterSeq: 1,
    hasMore: false,
  });
  for (const bad of [
    "?",
    "?limit=0",
    "?limit=101",
    "?afterSeq=01",
    "?afterSeq=-1",
    "?afterSeq=+1",
    "?afterSeq=1.0",
    "?afterSeq=9007199254740992",
    "?afterSeq=",
    "?afterSeq=%FF",
    "?afterSeq=0&%61fterSeq=1",
    "?bogus=1",
    `?historyId=${historyId}`,
    "?afterSeq=1&historyId=nope",
    "?limit=1&",
  ])
    assert.equal((await get(bad)).status, 400, bad);
  assert.equal((await get("?afterSeq=2")).body.error.code, "HISTORY_RESET");

  const bulk = Array.from({ length: 1002 }, (_, i) =>
    eventRow(i + 2, "runner.resumed"),
  ).join("");
  appendFileSync(p.current, bulk);
  const head = await snapshot();
  assert.equal(head.latestSeq, 1003);
  assert.equal(head.historyId, historyId);
  assert.equal((await get("?afterSeq=2")).body.error.code, "HISTORY_EXPIRED");
  const first = (await get("?afterSeq=3&limit=100")).body;
  assert.equal(first.firstAvailableSeq, 4);
  assert.deepEqual(
    first.events.map(({ seq }) => seq),
    Array.from({ length: 100 }, (_, i) => i + 4),
  );
  assert.equal(first.nextAfterSeq, 103);
  assert.equal(first.hasMore, true);
  assert.deepEqual((await get()).body.events, head.recentEvents);
  const replacement = await stream(t, address);
  writeFileSync(
    p.current,
    original +
      eventRow(2, "runner.paused", { reason: "different prefix" }) +
      bulk.slice(bulk.indexOf("\n") + 1),
  );
  const reset = await snapshot();
  assert.notEqual(reset.historyId, historyId);
  assert.equal(reset.latestSeq, head.latestSeq);
  assert.equal(
    (await get(`?afterSeq=1003&historyId=${historyId}`)).body.error.code,
    "HISTORY_RESET",
  );
  notify();
  await until(
    () => payloads(replacement, "project").length === 2,
    "same directory generation changed",
  );
  assert.deepEqual(
    payloads(replacement, "project").map(({ state }) => state),
    ["removed", "added"],
  );
  assert.deepEqual(payloads(replacement, "ledger"), []);
  const newBaseline = await snapshot();
  assert.equal(newBaseline.historyId, reset.historyId);
  assert.equal(
    (
      await get(
        `?afterSeq=${newBaseline.latestSeq}&historyId=${newBaseline.historyId}`,
      )
    ).body.hasMore,
    false,
  );
});

test("Hub retains every live summary after HTTP sampled beyond the bounded replay window", async (t) => {
  const f = fixture(t);
  const p = await f.project("demo");
  let wake;
  const source = createStatusProjects(f.projectsDir);
  const hub = createStatusHub(source, {
    watchEvents(_dir, notify) {
      wake = notify;
      return Object.assign(new EventEmitter(), { close() {} });
    },
  });
  t.after(() => hub.close());
  const client = {
    frames: [],
    send(frame) {
      this.frames.push(frame.trimEnd());
    },
    end() {},
  };
  hub.subscribe(client);
  appendFileSync(
    p.current,
    Array.from({ length: 1002 }, (_, i) =>
      eventRow(i + 2, "runner.resumed"),
    ).join(""),
  );
  const { entry } = source.sample(source.find("demo"));
  assert.equal(entry.history.length, 1000);
  wake();
  await until(
    () => payloads(client, "ledger").length === 1002,
    "live batch exceeds replay window",
  );
  const live = payloads(client, "ledger");
  assert.deepEqual(
    live.map((item) => item.seq),
    Array.from({ length: 1002 }, (_, i) => i + 2),
  );
  assert.deepEqual(
    live.slice(-1000).map((item) => item.event),
    entry.history,
  );
});

test("ten SSE connect/disconnect cycles release the watcher, polling, discovery and heartbeat timers", async (t) => {
  const f = fixture(t);
  await f.project("demo");
  const poll = t.mock.method(globalThis, "setTimeout").mock;
  const cancelPoll = t.mock.method(globalThis, "clearTimeout").mock;
  const intervals = t.mock.method(globalThis, "setInterval").mock;
  const cancelInterval = t.mock.method(globalThis, "clearInterval").mock;
  let watches = 0;
  let closes = 0;
  let samples = 0;
  const { address } = await localServer(t, f, {
    observers: {
      discoveryMs: 2000,
      heartbeatMs: 40,
      watchEvents() {
        watches++;
        return Object.assign(new EventEmitter(), { close: () => closes++ });
      },
      sampleRunner(...args) {
        samples++;
        return inspectRunner(...args);
      },
    },
  });
  for (let round = 1; round <= 10; round++) {
    const firstInterval = intervals.callCount();
    const before = samples;
    const client = await stream(t, address);
    await until(() => samples >= before + 2, "baseline and post-watch scan");
    await until(() => client.frames.includes(": keepalive"), "live heartbeat");
    const timers = intervals.calls
      .slice(firstInterval)
      .filter(({ arguments: [, ms] }) => ms === 40 || ms === 2000);
    assert.equal(timers.length, 2);
    const pollClears = cancelPoll.callCount();
    const intervalClears = cancelInterval.callCount();
    client.close();
    await until(() => closes === round, `watcher closed after cycle ${round}`);
    assert.equal(watches, round);
    const pendingPoll = poll.calls.findLast(
      ({ arguments: [, ms] }) => ms === EVENT_POLL_MS,
    ).result;
    assert.ok(
      cancelPoll.calls
        .slice(pollClears)
        .some(({ arguments: [handle] }) => handle === pendingPoll),
    );
    for (const { result: timer } of timers) {
      assert.ok(
        cancelInterval.calls
          .slice(intervalClears)
          .some(({ arguments: [handle] }) => handle === timer),
      );
    }
  }
  const finalSamples = samples;
  await delay(2 * EVENT_POLL_MS);
  assert.equal(samples, finalSamples);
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
  writeFileSync(
    p.current,
    Buffer.concat([valid, Buffer.from(eventRow(2, "private.unknown"))]),
  );
  assert.equal((await query(address, historyPath("ready"))).status, 503);
  unlinkSync(p.current);
  writeFileSync(
    join(p.eventsDir, "000001-000001.jsonl"),
    valid.subarray(0, -1),
  );
  assert.equal((await query(address, statusPath("ready"))).status, 503);
});

test("HTTP preserves technical text in public task titles and stage labels", async (t) => {
  const f = fixture(t);
  const { current } = await f.project("demo");
  const metadata = [
    ["检查路径：/home/demo/app/file", "日志:/var/log/demo"],
    ["查阅 https://example.com", "检查 C:\\work\\app"],
    ["处理 token:refresh 和 src/status-view.mjs", "设计 / 发布"],
    ["支持属性型标签（key:value）与同属性覆盖清除", "验证 key:value"],
  ];
  for (const [index, [title, label]] of metadata.entries()) {
    appendFileSync(
      current,
      eventRow(index + 2, "task.created", {
        ...boardTask(index + 1),
        title,
        towerSpec: { stages: [{ ...boardStage, label }] },
      }),
    );
  }
  const { address } = await localServer(t, f);
  const { status, body } = await query(address, statusPath("demo"));
  assert.equal(status, 200);
  assert.ok(!JSON.stringify(body).includes("PRIVATE-"));
  assert.deepEqual(
    body.tasks.map(({ title, stages }) => [title, stages[0].label]),
    metadata,
  );
});

test("invalid calendar records fail HTTP and SSE closed without advancing the replay cursor", async (t) => {
  const f = fixture(t);
  const { current } = await f.project("demo");
  const { address } = await localServer(t, f);
  const client = await stream(t, address);
  const status = () => query(address, statusPath("demo"));
  const baseline = (await status()).body;
  assert.equal(baseline.latestSeq, 1);
  const history = () =>
    query(
      address,
      `${historyPath("demo")}?afterSeq=1&historyId=${baseline.historyId}`,
    );
  const valid = readFileSync(current, "utf8");
  const row = (ts) =>
    eventRow(2, "task.created", boardTask(1), "silvermoon", ts);
  appendFileSync(current, row("2026-02-30T00:00:00.000Z"));
  assert.equal((await status()).status, 503);
  assert.equal((await history()).status, 503);
  const unavailable = event("project", { slug: "demo", state: "unavailable" });
  await until(
    () => client.frames.includes(unavailable),
    "invalid date rejected",
  );
  assert.deepEqual(payloads(client, "ledger"), []);

  writeFileSync(current, valid + row("2024-02-29T23:59:59-02:30"));
  await until(
    () => payloads(client, "ledger").length === 1,
    "repaired seq published",
  );
  const recovered = event("project", { slug: "demo", state: "recovered" });
  assert.deepEqual(payloads(client, "project"), [
    { slug: "demo", state: "unavailable" },
    { slug: "demo", state: "recovered" },
  ]);
  const summary = {
    seq: 2,
    ts: "2024-03-01T02:29:59.000Z",
    type: "task.created",
    actor: "silvermoon",
    taskId: "1",
    stageId: null,
  };
  const notification = {
    slug: "demo",
    seq: 2,
    historyId: baseline.historyId,
    event: summary,
  };
  assert.deepEqual(payloads(client, "ledger"), [notification]);
  assert.ok(
    client.frames.indexOf(recovered) <
      client.frames.indexOf(event("ledger", notification)),
  );
  const snapshot = await status();
  assert.equal(snapshot.status, 200);
  assert.equal(snapshot.body.latestSeq, 2);
  assert.equal(snapshot.body.historyId, baseline.historyId);
  assert.deepEqual(snapshot.body.recentEvents.at(-1), summary);
  const replay = await history();
  assert.equal(replay.status, 200);
  assert.deepEqual(replay.body.events, [summary]);
  assert.equal(replay.body.nextAfterSeq, 2);
});

async function checkInitialExecutionRecovery(t, crashed) {
  const f = fixture(t);
  const p = await f.project("live");
  for (const [index, taskId] of ["7", "52"].entries())
    appendFileSync(
      p.current,
      eventRow(index + 2, "task.created", boardTask(taskId)),
    );
  const sidecar = join(p.ledgerDir, ".runner-executions.json");
  if (crashed) {
    const child = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "--eval",
        `
          import { withExclusiveLock } from ${JSON.stringify(new URL("../src/events.mjs", import.meta.url).href)};
          await withExclusiveLock(process.argv[1], ({ publishExecutions }) => {
            publishExecutions([${JSON.stringify(execution("7"))}]);
            process.exit(27);
          }, { runnerInfo: { adapter: "copilot", concurrency: 2, activeWorkers: 1 } });
        `,
        p.lock,
      ],
      { encoding: "utf8", timeout: 5000 },
    );
    assert.ifError(child.error);
    assert.equal(child.status, 27, child.stderr);
    const oldLock = JSON.parse(readFileSync(p.lock, "utf8"));
    const oldSidecar = JSON.parse(readFileSync(sidecar, "utf8"));
    assert.equal(oldLock.executionRef, oldSidecar.ref);
    assert.deepEqual(oldSidecar.items, [execution("7")]);
  }
  const { address } = await localServer(t, f);
  const status = async () => (await query(address, statusPath("live"))).body;
  const baseline = await status();
  assert.equal(baseline.runner.status, crashed ? "stale" : "stopped");
  assert.deepEqual(baseline.executions, crashed ? null : []);
  const bytes = readFileSync(p.current);
  const client = await stream(t, address);
  const notifications = () => payloads(client, "execution");
  const expectNotice = (known, taskIds) => ({
    slug: "live",
    historyId: baseline.historyId,
    latestSeq: baseline.latestSeq,
    taskIds,
    known,
  });

  const rename = fs.renameSync;
  let lockWrites = 0;
  const fault = t.mock.method(fs, "renameSync", (source, target) => {
    if (target === p.lock && ++lockWrites === 1)
      throw Object.assign(new Error("Initial replacement failed"), {
        code: "EIO",
      });
    return rename(source, target);
  });
  syncBuiltinESMExports();
  try {
    await withExclusiveLock(
      p.lock,
      async ({ publishRunnerMetrics, publishExecutions }) => {
        publishRunnerMetrics({ concurrency: 2, activeWorkers: 1 });
        publishExecutions([execution("7")]);
        publishExecutions([execution("52")]);
        assert.equal(lockWrites, crashed ? 2 : 1);
        const unknown = await status();
        assert.equal(unknown.runner.status, "running");
        assert.equal(unknown.executions, null);
        const expected = [
          ...(crashed ? [] : [expectNotice(false, [])]),
          expectNotice(true, ["52"]),
        ];
        await until(
          () => notifications().length >= expected.length,
          "renewal SSE without HTTP or a ledger change",
        );
        assert.deepEqual(notifications(), expected);
        assert.deepEqual((await status()).executions, [execution("52")]);
      },
      {
        renewIntervalMs: 1000,
        runnerInfo: { adapter: "copilot", concurrency: 2, activeWorkers: 0 },
      },
    );
  } finally {
    fault.mock.restore();
    syncBuiltinESMExports();
  }
  await until(
    () => notifications().length === (crashed ? 2 : 3),
    "Runner exit SSE without HTTP",
  );
  assert.deepEqual(notifications().at(-1), expectNotice(true, ["52"]));
  const stopped = await status();
  assert.equal(stopped.runner.status, "stopped");
  assert.deepEqual(stopped.executions, []);
  assert.equal(stopped.latestSeq, baseline.latestSeq);
  assert.equal(readdirSync(p.ledgerDir).includes(".runner.lock"), false);
  assert.equal(
    readdirSync(p.ledgerDir).includes(".runner-executions.json"),
    false,
  );
  assert.deepEqual(readFileSync(p.current), bytes);
  assert.deepEqual(payloads(client, "ledger"), []);
}

test("Initial Runner lock write failure stays unknown until renewal restores executions at a fixed cursor", (t) =>
  checkInitialExecutionRecovery(t, false));

test("Runner recovers a crashed predecessor's lock after one initial write failure at a fixed cursor", (t) =>
  checkInitialExecutionRecovery(t, true));

test("Execution SSE invalidates a complete multiset at a fixed ledger cursor, including HTTP-observed short states", async (t) => {
  const f = fixture(t);
  const p = await f.project("live");
  const other = await f.project("other");
  for (const project of [p, other]) {
    appendFileSync(
      project.current,
      eventRow(2, "task.created", boardTask("52")),
    );
    appendFileSync(
      project.current,
      eventRow(3, "task.created", boardTask("7")),
    );
  }
  appendFileSync(p.current, eventRow(4, "task.created", boardTask("9")));
  appendFileSync(
    p.current,
    eventRow(
      5,
      "stage.proposed",
      {
        taskId: "9",
        stageId: "design",
        summary: "awaiting approval",
      },
      "arch",
    ),
  );
  const writer = executionWriter(p);
  writer.publish([]);
  const { address } = await localServer(t, f, {
    observers: { heartbeatMs: 50 },
  });
  const status = async () => (await query(address, statusPath("live"))).body;
  const old = await status();
  assert.deepEqual(old.executions, []);
  const bytes = readFileSync(p.current);
  const history = await query(address, historyPath("live"));
  const client = await stream(t, address);
  const notices = () => payloads(client, "execution");
  const a = execution("52");
  const b = execution("7");
  async function change(items, taskIds, expected = items) {
    const next = notices().length + 1;
    writer.publish(items);
    await until(() => notices().length === next, "execution scan without HTTP");
    assert.deepEqual(notices().at(-1), {
      slug: "live",
      historyId: old.historyId,
      latestSeq: old.latestSeq,
      taskIds,
      known: true,
    });
    assert.deepEqual((await status()).executions, expected);
  }
  await change(
    [{ ...a, pid: process.pid, dispatchId: "PRIVATE", command: "PRIVATE" }],
    ["52"],
    [a],
  );
  const active = await status();
  assert.equal(
    active.tasks.filter(({ status }) => status === "active").length,
    3,
  );
  assert.ok(
    active.needUserItems.some(
      ({ taskId, reason }) => taskId === "9" && reason === "user-approval",
    ),
  );
  const coldOther = (await query(address, statusPath("other"))).body;
  assert.deepEqual(coldOther.executions, []);
  assert.ok(coldOther.tasks.some(({ id }) => id === "52"));
  await change([b, a, a], ["52", "7"], [a, a, b]);
  await change([b, a], ["52"], [a, b]);
  await change([b], ["52"]);
  const count = notices().length;
  writer.renew();
  await delay(EVENT_POLL_MS * 2);
  assert.equal(notices().length, count);
  await change([b], ["7"]);
  assert.equal(
    (await status()).tasks.find(({ id }) => id === "7").currentStageId,
    "design",
  );
  const many = Array.from({ length: 1600 }, (_, i) =>
    execution(String(i + 10000)),
  );
  await change(many, null);
  await change([], null);
  writer.publish([b]);
  assert.deepEqual((await status()).executions, [b]);
  writer.publish([]);
  await until(
    () => notices().length >= count + 5,
    "short state and return to baseline",
  );
  assert.deepEqual(
    notices()
      .slice(-2)
      .map(({ taskIds }) => taskIds),
    [["7"], ["7"]],
  );
  atomicWriteSync(writer.file, "{");
  await until(
    () => notices().at(-1).known === false,
    "loss of empty known snapshot",
  );
  assert.deepEqual(notices().at(-1).taskIds, []);
  assert.equal((await status()).executions, null);
  await change([a], ["52"]);
  const leaseExpires =
    Date.parse(JSON.parse(readFileSync(p.lock)).renewedAt) + 60_000;
  let leaseClock = leaseExpires - 100;
  const clock = t.mock.method(Date, "now", () => leaseClock);
  try {
    assert.deepEqual((await status()).executions, [a]);
    leaseClock = leaseExpires + 1;
    const t0 = performance.now();
    await until(() => notices().at(-1).known === false, "expired lease scan");
    assert.ok(performance.now() - t0 <= 999);
    assert.deepEqual(notices().at(-1).taskIds, ["52"]);
    assert.equal((await status()).executions, null);
    assert.ok(performance.now() - t0 <= 999);
  } finally {
    clock.mock.restore();
  }
  assert.ok(client.frames.every((frame) => !frame.includes("\nid:")));
  assert.deepEqual(readFileSync(p.current), bytes);
  assert.deepEqual(
    (await query(address, historyPath("live"))).body,
    history.body,
  );
  assert.deepEqual((await status()).recentEvents, old.recentEvents);
});

test("A v2 execution client revokes confirmation on disconnect and heartbeat timeout until a successful new baseline", async (t) => {
  const f = fixture(t);
  const p = await f.project("reconnect");
  const writer = executionWriter(p);
  writer.publish([execution("52")]);
  const { address } = await localServer(t, f, {
    observers: {
      heartbeatMs: 10_000,
      discoveryMs: 50,
      // Polling alone allows replacing the watched directory on Windows.
      watchEvents: () => Object.assign(new EventEmitter(), { close() {} }),
    },
  });
  const status = () => query(address, statusPath("reconnect"));
  const original = (await status()).body;
  const UNKNOWN = Symbol("unknown");
  let display = UNKNOWN;
  let generation = 0;
  const invalidate = () => {
    generation++;
    display = UNKNOWN;
  };
  const reload = async () => {
    const requesting = generation;
    const result = await status();
    if (
      requesting === generation &&
      result.status === 200 &&
      Object.hasOwn(result.body, "executions")
    )
      display = result.body.executions ?? UNKNOWN;
    return result.status;
  };
  for (const [reason, next] of [
    ["disconnect", "7"],
    ["heartbeat", "9"],
  ]) {
    const client = await stream(t, address);
    client.res.once("close", invalidate);
    assert.equal(await reload(), 200);
    assert.ok(Array.isArray(display) && display.length === 1);
    if (reason === "disconnect") {
      const closed = once(client.res, "close");
      client.close();
      await closed;
    } else {
      await new Promise((resolve) =>
        setTimeout(() => {
          assert.ok(!client.frames.includes(": keepalive"));
          invalidate();
          resolve();
        }, 60),
      );
      assert.equal(client.res.destroyed, false);
      const closed = once(client.res, "close");
      client.close();
      await closed;
    }
    assert.equal(display, UNKNOWN);
    writer.publish([execution(next)]);
    assert.equal(display, UNKNOWN);
    const bytes = readFileSync(p.current);
    appendFileSync(p.current, "not json\n");
    const reconnected = await stream(t, address);
    assert.equal(await reload(), 503);
    assert.equal(display, UNKNOWN);
    await until(
      () =>
        payloads(reconnected, "project").some(
          ({ state }) => state === "unavailable",
        ),
      "project unavailable",
    );
    atomicWriteSync(p.current, bytes);
    await until(
      () =>
        payloads(reconnected, "project").some(
          ({ state }) => state === "recovered",
        ),
      "project recovered",
    );
    assert.equal(display, UNKNOWN);
    assert.equal(await reload(), 200);
    assert.deepEqual(display, [execution(next)]);
    const catchup = await query(
      address,
      `${historyPath("reconnect")}?afterSeq=${original.latestSeq}&historyId=${original.historyId}`,
    );
    assert.deepEqual(catchup.body.events, []);
    assert.deepEqual(payloads(reconnected, "execution"), []);
    reconnected.close();
  }
  const replaced = await stream(t, address);
  assert.deepEqual(display, [execution("9")]);
  const ledgerDir = join(f.home, "next-reconnect");
  await initProject({
    ledgerDir,
    slug: "reconnect",
    goal: "replacement fixture",
  });
  executionWriter({ ledgerDir, lock: join(ledgerDir, ".runner.lock") }).publish(
    [execution("52")],
  );
  renameSync(p.ledgerDir, join(f.home, "former-reconnect"));
  renameSync(ledgerDir, p.ledgerDir);
  await until(
    () =>
      payloads(replaced, "project").some(({ state }) => state === "removed") &&
      payloads(replaced, "project").some(({ state }) => state === "added"),
    "same slug replacement",
  );
  invalidate();
  assert.equal(display, UNKNOWN);
  assert.equal(await reload(), 200);
  assert.deepEqual(display, [execution("52")]);
  assert.notEqual((await status()).body.historyId, original.historyId);
  assert.deepEqual(payloads(replaced, "execution"), []);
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

test("three loopback endpoints with identical project and task IDs retain independent baselines", async (t) => {
  const nodes = await Promise.all(
    [undefined, "custom-a", "custom-b"].map(async (dataDir) => {
      const f = fixture(t, dataDir);
      const p = await f.project("shared");
      appendFileSync(p.current, eventRow(2, "task.created", boardTask(1)));
      const server = await localServer(t, f, {
        tokenDigest: dataDir ? digestToken(token) : undefined,
      });
      const headers = dataDir ? auth : undefined;
      const get = (path) => query(server.address, path, { headers });
      const client = await stream(t, server.address, headers);
      assert.deepEqual((await get("/api/projects")).body.projects, [
        { slug: "shared" },
      ]);
      const base = (await get(statusPath("shared"))).body;
      assert.equal(base.latestSeq, 2);
      assert.equal(base.tasks[0].id, "1");
      return { p, server, get, client, base };
    }),
  );
  assert.equal(
    new Set(nodes.map(({ base }) => base.historyId)).size,
    nodes.length,
  );
  const [first, second, third] = nodes;
  appendFileSync(
    first.p.current,
    eventRow(3, "stage.proposed", { taskId: "1", stageId: "design" }, "arch"),
  );
  await until(
    () => payloads(first.client, "ledger").length === 1,
    "only first endpoint updated",
  );
  assert.equal(
    (await first.get(statusPath("shared"))).body.needUserItems.length,
    1,
  );
  await second.server.close();
  await assert.rejects(second.get("/api/health"), { code: "ECONNREFUSED" });
  assert.deepEqual((await third.get(statusPath("shared"))).body, third.base);
  assert.deepEqual(payloads(third.client, "ledger"), []);
  appendFileSync(third.p.current, eventRow(3, "runner.paused"));
  await until(
    () => payloads(third.client, "ledger").length === 1,
    "surviving endpoint remained live",
  );
  assert.equal(
    (await first.get(statusPath("shared"))).body.runner.paused,
    false,
  );
});

test("bundled v2 serve passes a mutation/child-process audit and records local publication timings", async (t) => {
  const f = fixture(t, "custom-storage");
  const p = await f.project("audit");
  await f.project("readonly");
  const tokenFile = join(f.home, "audit.token");
  writeFileSync(tokenFile, token, { mode: 0o600 });
  const readonlyDir = join(f.projectsDir, "readonly");
  const windows = process.platform === "win32";
  const sid = windows
    ? (await run("whoami.exe", ["/user", "/fo", "csv", "/nh"])).stdout.match(
        /S-1-[0-9-]+/u,
      )[0]
    : null;
  if (windows) {
    await run("icacls.exe", [
      readonlyDir,
      "/deny",
      `*${sid}:(OI)(CI)(WD,AD,WEA,WA,DC)`,
    ]);
  } else {
    chmodSync(readonlyDir, 0o555);
  }
  try {
    assert.throws(
      () =>
        writeFileSync(join(readonlyDir, "permission-probe"), "", {
          flag: "wx",
        }),
      { code: windows ? /EACCES|EPERM/ : "EACCES" },
    );
    const held = await reservePort();
    const { port } = held.address();
    held.close();
    await once(held, "close");
    const child = spawn(
      process.execPath,
      [
        "--import",
        new URL("./serve-readonly-audit.mjs", import.meta.url).href,
        cli,
        "serve",
        "--port",
        String(port),
        "--token",
        tokenFile,
      ],
      { env: f.env },
    );
    t.after(() => {
      if (child.exitCode === null && child.signalCode === null) child.kill();
    });
    let output = "";
    let audit = "";
    child.stdout.on("data", (chunk) => {
      output += chunk;
    });
    child.stderr.on("data", (chunk) => {
      audit += chunk;
    });
    await until(
      () =>
        output.includes("listening") &&
        audit.includes("readonly audit enabled"),
      "audited CLI ready",
    );
    const address = { address: "127.0.0.1", port };
    const get = (path) => query(address, path, { headers: auth });
    const before = entries(f.home);
    assert.equal((await query(address, statusPath("audit"))).status, 401);
    assert.equal((await get(statusPath("readonly"))).status, 200);
    assert.equal((await get(historyPath("readonly") + "?limit=1")).status, 200);
    assert.equal(
      (await get(historyPath("readonly") + "?limit=-1")).status,
      400,
    );
    const cold = await stream(t, address, auth);
    cold.close();
    assert.deepEqual(entries(f.home), before);

    const streamClient = await stream(t, address, auth);
    const baseline = (await get(statusPath("audit"))).body;
    const measurements = { ledger: [], runner: [] };
    const expectedCurrent = [readFileSync(p.current, "utf8")];
    const clock = () => Number(process.hrtime.bigint()) / 1e6;
    async function observe(type, seq, written, expectedStatus) {
      const prefix = `event: ${type}\ndata: `;
      const frameIndex = () =>
        streamClient.frames.findLastIndex((frame) => frame.startsWith(prefix));
      const notices = () =>
        audit
          .split("\n")
          .slice(0, -1)
          .filter((line) => line.startsWith("{"))
          .map((line) => JSON.parse(line))
          .filter((item) => item.type === type);
      const count = measurements[type].length + 1;
      await until(
        () =>
          payloads(streamClient, type).length === count &&
          notices().length === count,
        `${type} published and received`,
      );
      const received = streamClient.receivedAt[frameIndex()];
      const result = (await get(statusPath("audit"))).body;
      const reread = clock();
      assert.equal(result.latestSeq, seq);
      if (type === "ledger") assert.equal(result.recentEvents.at(-1).seq, seq);
      else assert.equal(result.runner.status, expectedStatus);
      const { discovered, published } = notices().at(-1);
      assert.equal(notices().at(-1).seq, seq);
      measurements[type].push([
        discovered - written,
        received - published,
        reread - received,
      ]);
    }
    for (let i = 0; i < 5; i++) {
      const seq = i + 2;
      const row = eventRow(seq, "runner.resumed");
      expectedCurrent.push(row);
      appendFileSync(p.current, row);
      await observe("ledger", seq, clock());

      const now = new Date().toISOString();
      const running = i % 2 === 0;
      if (running) {
        writeFileSync(
          p.lock,
          JSON.stringify({
            ownerToken: "PRIVATE-OWNER",
            pid: process.pid,
            createdAt: now,
            renewedAt: now,
            leaseMs: 60_000,
            adapter: "copilot",
            concurrency: 1,
          }),
        );
      } else {
        unlinkSync(p.lock);
      }
      await observe("runner", seq, clock(), running ? "running" : "stopped");
    }
    const stableBytes = readFileSync(p.current);
    const fixedSeq = baseline.latestSeq + 5;
    const writer = executionWriter(p);
    const fixtureExecution = execution("52");
    const executionTimings = [];
    const auditEntries = (type) =>
      audit
        .split("\n")
        .slice(0, -1)
        .filter((line) => line.includes(`"type":"${type}"`))
        .map((line) => JSON.parse(line));
    for (const [label, change, expected, taskIds] of [
      [
        "start",
        () => writer.publish([fixtureExecution]),
        [fixtureExecution],
        ["52"],
      ],
      ["exit", () => writer.publish([]), [], ["52"]],
      ["invalidated", () => atomicWriteSync(writer.file, "{"), null, []],
    ]) {
      const count = payloads(streamClient, "execution").length + 1;
      const t0 = clock();
      change();
      // Wait for the background scan, not an HTTP probe that could drive the Hub.
      await until(
        () =>
          payloads(streamClient, "execution").length >= count &&
          auditEntries("execution").length >= count,
        `${label} execution publication`,
      );
      const frameIndex = streamClient.frames.findLastIndex((frame) =>
        frame.startsWith("event: execution\n"),
      );
      const notice = auditEntries("execution").at(-1);
      assert.deepEqual(payloads(streamClient, "execution").at(-1), {
        slug: "audit",
        historyId: baseline.historyId,
        latestSeq: fixedSeq,
        taskIds,
        known: expected !== null,
      });
      assert.ok(notice.published - t0 <= 1000);
      const statusCount = auditEntries("execution-status").length;
      const result = (await get(statusPath("audit"))).body;
      const reloaded = clock();
      assert.equal(result.latestSeq, fixedSeq);
      assert.deepEqual(result.executions, expected);
      await until(
        () => auditEntries("execution-status").length > statusCount,
        "new status written",
      );
      const written = auditEntries("execution-status").at(-1).published;
      assert.ok(written - t0 <= 1000);
      executionTimings.push({
        label,
        statusReadableBy: written - t0,
        sseWritten: notice.published - t0,
        clientReceived: streamClient.receivedAt[frameIndex] - t0,
        clientReloaded: reloaded - t0,
      });
    }
    t.diagnostic(
      `fixed cursor executions ms: ${JSON.stringify(executionTimings)}`,
    );
    assert.deepEqual(readFileSync(p.current), stableBytes);
    unlinkSync(writer.file);
    unlinkSync(p.lock);
    const closed = once(streamClient.res, "close");
    streamClient.close();
    await closed;
    const offline = eventRow(7, "runner.resumed");
    expectedCurrent.push(offline);
    appendFileSync(p.current, offline);
    await stream(t, address, auth);
    const retry = await get(
      `${historyPath("audit")}?afterSeq=6&historyId=${baseline.historyId}`,
    );
    assert.equal(retry.status, 200);
    assert.deepEqual(
      retry.body.events.map(({ seq }) => seq),
      [7],
    );
    const after = entries(f.home);
    const changed = after.filter(
      (entry) =>
        !before.some(
          (previous) =>
            previous[0] === entry[0] &&
            previous[1] === entry[1] &&
            previous[2] === entry[2],
        ),
    );
    const fixturePaths = new Set([
      join("custom-storage", "projects", "audit"),
      join("custom-storage", "projects", "audit", "events", "current.jsonl"),
    ]);
    assert.ok(
      changed.some(
        ([path]) =>
          path ===
          join(
            "custom-storage",
            "projects",
            "audit",
            "events",
            "current.jsonl",
          ),
      ),
    );
    assert.ok(changed.every(([path]) => fixturePaths.has(path)));
    assert.deepEqual(
      after.map(([path]) => path),
      before.map(([path]) => path),
    );
    assert.equal(readFileSync(p.current, "utf8"), expectedCurrent.join(""));

    const children = windows
      ? await run("powershell.exe", [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          `(Get-CimInstance Win32_Process -Filter 'ParentProcessId = ${child.pid}' | Measure-Object).Count`,
        ])
      : await run("ps", ["-e", "-o", "ppid="]);
    assert.equal(
      windows
        ? Number(children.stdout.trim())
        : children.stdout
            .trim()
            .split(/\s+/u)
            .filter((pid) => Number(pid) === child.pid).length,
      0,
    );
    assert.ok(!audit.includes("audit violation"));
    assert.ok(!audit.includes("PRIVATE-OWNER"));
    assert.equal(child.exitCode, null);
    t.diagnostic(
      "audit: fs mutation and child-process attempts=0; OS child count=0; only fixture file changes",
    );
    const stats = (samples) =>
      [0, 1, 2].map((column) => {
        const sorted = samples.map((row) => row[column]).sort((a, b) => a - b);
        return { median: sorted[2], max: sorted.at(-1) };
      });
    for (const [type, samples] of Object.entries(measurements)) {
      t.diagnostic(
        `${type} ms [write->publish-ready, publish->receipt, receipt->HTTP]: ${JSON.stringify({ samples, stats: stats(samples) })}`,
      );
    }
    const exit = once(child, "exit");
    child.kill();
    await exit;
  } finally {
    if (windows) await run("icacls.exe", [readonlyDir, "/remove:d", `*${sid}`]);
    else chmodSync(readonlyDir, 0o755);
  }
});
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
    assert.deepEqual(
      await exit,
      process.platform === "win32" ? [null, signal] : [0, null],
    );
    await until(() => client.res.destroyed, "signal closed SSE");
    assert.equal(errors, "");
  }
});
