import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { EventEmitter, once } from "node:events";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { setTimeout } from "node:timers/promises";
import { Worker } from "node:worker_threads";
import { test } from "node:test";
import { canonicalJson, parseCheckJson } from "../src/check-json.mjs";
import { loadCheckBundle } from "../src/check-bundle.mjs";
import { runCheckThread } from "../src/check-execution.mjs";
import { createTrustObserver, readTrustPages } from "../src/check-trust.mjs";

const schema = {
  type: "object",
  additionalProperties: false,
  properties: {},
};
const plan = {
  version: 1,
  parameter: { schema },
  facts: ["proposalFiles"],
  checkpoints: [
    {
      id: "delivery",
      rules: ["index.md", "evidence.json", "manifest.json"].map((path, i) => ({
        code: `missing.${i}`,
        predicate: "fileExists@1",
        args: { path: { const: path }, files: { fact: "proposalFiles" } },
        instructions: `Include ${path}.`,
      })),
    },
  ],
};
const input = (proposalFiles) =>
  JSON.stringify({ version: 1, parameter: {}, facts: { proposalFiles } });

test("strict JSON rejects duplicate escaped and unsafe keys", () => {
  assert.deepEqual(parseCheckJson('{"a":[{"b":5}]}', 100), { a: [{ b: 5 }] });
  for (const text of [
    '{"a":1,"\\u0061":2}',
    '{"nested":{"__proto__":{}}}',
    '{"n":9007199254740993}',
  ])
    assert.throws(() => parseCheckJson(text, 100), { code: /^CHECK_JSON_/ });
});

test("real independent worker yields only failed rules in declaration order", async () => {
  assert.equal(
    await runCheckThread(
      plan,
      input(["index.md", "evidence.json", "manifest.json"]),
    ),
    '"PASS"',
  );
  const failed = JSON.parse(
    await runCheckThread(plan, input(["evidence.json"])),
  );
  assert.deepEqual(
    failed.rules.map(({ code, evidence, instructions }) => [
      code,
      evidence.path,
      instructions,
    ]),
    [
      ["missing.0", "index.md", "Include index.md."],
      ["missing.2", "manifest.json", "Include manifest.json."],
    ],
  );
  await assert.rejects(runCheckThread(plan, input(["../credential"])), {
    code: "CHECK_THREAD_EXIT",
  });
});

for (const order of ["exit before response", "response before online"]) {
  test(`private-port frames retain the Worker identity: ${order}`, async () => {
    const threadId = 1;
    const start = ({ port }) => {
      const worker = new EventEmitter();
      worker.threadId = threadId;
      worker.stdout = new PassThrough();
      worker.stderr = new PassThrough();
      worker.terminate = async () => 0;
      const exit = () => {
        worker.stdout.end();
        worker.stderr.end();
        worker.threadId = -1;
        worker.emit("exit", 0);
      };
      const send = () => {
        port.postMessage({
          json: '"PASS"',
          pid: process.pid,
          threadId,
          isolated: true,
        });
        port.close();
      };
      port.once("message", () => {
        if (order === "exit before response") {
          worker.emit("online");
          exit();
          setImmediate(send);
        } else {
          send();
          exit();
        }
      });
      return worker;
    };
    assert.equal(
      await runCheckThread(plan, input([]), {
        start,
        signal: AbortSignal.timeout(3000),
      }),
      '"PASS"',
    );
  });
}

test("worker faults cannot turn a frame into a verdict", async () => {
  const failure = {
    code: "missing.0",
    reason: "Required file is missing.",
    evidence: { path: "index.md" },
    instructions: "Include index.md.",
  };
  for (const [payload, code] of [
    ['send("not JSON");', "CHECK_JSON_INVALID"],
    ['send(\'"PASS"\'); console.log("unexpected");', "CHECK_THREAD_OUTPUT"],
    ['console.error("unexpected");', "CHECK_THREAD_OUTPUT"],
    ["", "CHECK_THREAD_EXIT"],
    ["send('\"PASS\"'); send('\"PASS\"');", "CHECK_THREAD_FRAME"],
    ["parentPort.postMessage({ json: '\"PASS\"' });", "CHECK_THREAD_FRAME"],
    [
      "port.postMessage({ json: '\"PASS\"', pid: process.pid, threadId: threadId + 1, isolated: true });",
      "CHECK_THREAD_FRAME",
    ],
    ["Promise.reject(new Error('fixture crash'));", "CHECK_THREAD_CRASH"],
    [
      "send('\"PASS\"'); throw new Error('fixture crash');",
      "CHECK_THREAD_CRASH",
    ],
    ["process.exitCode = 7;", "CHECK_THREAD_EXIT"],
    ["send('\"PASS\"'); process.exitCode = 7;", "CHECK_THREAD_EXIT"],
    ['send("x".repeat(257 * 1024));', "CHECK_THREAD_FRAME"],
    ...[
      [],
      [failure, failure],
      [{ ...failure, code: "unexpected" }],
      [{ ...failure, reason: "Bearer synthetic-probe-token" }],
      [{ ...failure, reason: "-----BEGIN PRIVATE KEY-----" }],
      [{ ...failure, evidence: { path: "/synthetic/private" } }],
    ].map((rules) => [
      `send(${JSON.stringify(JSON.stringify({ rules }))});`,
      "CHECK_RESPONSE_INVALID",
    ]),
  ]) {
    let worker;
    const start = (data, transferList) => {
      worker = new Worker(
        `
      const {workerData:{port}, parentPort, threadId} = require("node:worker_threads");
      port.on("message", () => {
        function send(json) { port.postMessage({ json, pid: process.pid, threadId, isolated: true }); }
        ${payload}
        port.close();
      });
    `,
        {
          workerData: data,
          transferList,
          eval: true,
          stdout: true,
          stderr: true,
        },
      );
      return worker;
    };
    await assert.rejects(runCheckThread(plan, input([]), { start }), { code });
    assert.equal(
      worker.threadId,
      -1,
      `Thread exit not observed for ${payload}`,
    );
  }
});

test("oversized frames and unsupported interpreter or registry versions never start a thread", async () => {
  const start = () => assert.fail("Invalid input started a worker");
  await assert.rejects(
    runCheckThread(plan, "x".repeat(1088 * 1024 + 1), { start }),
    { code: "CHECK_INPUT_INVALID" },
  );
  const missingVersion = { ...plan };
  delete missingVersion.version;
  await assert.rejects(runCheckThread(missingVersion, input([]), { start }), {
    code: "CHECK_PLAN_INVALID",
  });
  const unsupported = structuredClone(plan);
  unsupported.checkpoints[0].rules[0].predicate = "fileExists@2";
  await assert.rejects(runCheckThread(unsupported, input([]), { start }), {
    code: "CHECK_RULE_INVALID",
  });
});

test("Check Bundle deadlines cancel and reap stalled IPAB lookup and checkout", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "sm-check-bundle-deadline-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const cid = "bafybeifbakf6zhj64jdcgz7ficc7tr4vkp6oxmfbkpvqkayeslrckhv4ue";
  for (const operation of ["stat", "get"]) {
    const marker = join(root, `${operation}.pid`);
    const cli = join(root, `${operation}.mjs`);
    await writeFile(
      cli,
      `
import { writeFileSync } from "node:fs";
const [command, operation, path] = process.argv.slice(process.argv.indexOf("fs", 2));
if (command !== "fs") throw new Error("Unexpected IPAB request");
if (operation === ${JSON.stringify(operation)}) {
  writeFileSync(${JSON.stringify(marker)}, String(process.pid));
  setInterval(() => {}, 1000);
} else if (operation === "stat") {
  console.log(JSON.stringify({ path, cid: ${JSON.stringify(cid)} }));
} else throw new Error("Unexpected IPAB operation");
`,
    );
    const original = process.env.IPAB_CLI_ENTRY;
    process.env.IPAB_CLI_ENTRY = cli;
    try {
      const deadline = new AbortController();
      const bounded = AbortSignal.timeout(5000);
      const signal = AbortSignal.any([deadline.signal, bounded]);
      const pending = assert.rejects(loadCheckBundle(cid, { signal }), {
        message: `Fixture ${operation} deadline`,
        name: "TimeoutError",
      });
      void pending.catch(() => {});
      while (!existsSync(marker) && !bounded.aborted) await setTimeout(10);
      const pid = Number(await readFile(marker, "utf8"));
      assert.ok(Number.isSafeInteger(pid) && pid > 0);
      deadline.abort(
        new DOMException(`Fixture ${operation} deadline`, "TimeoutError"),
      );
      await pending;
      assert.throws(() => process.kill(pid, 0), { code: "ESRCH" });
    } finally {
      if (original === undefined) delete process.env.IPAB_CLI_ENTRY;
      else process.env.IPAB_CLI_ENTRY = original;
    }
  }
});

test("materialized Check Bundles reject oversized files before generic CID hashing", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "sm-check-bundle-limit-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const cid = "bafybeifbakf6zhj64jdcgz7ficc7tr4vkp6oxmfbkpvqkayeslrckhv4ue";
  const cli = join(root, "fixture.mjs");
  await writeFile(
    cli,
    `
import { mkdirSync, truncateSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const args = process.argv.slice(process.argv.indexOf("fs", 2));
const cid = ${JSON.stringify(cid)};
if (args[1] === "stat") console.log(JSON.stringify({ path: args[2], cid }));
else {
  const directory = args[args.indexOf("-o") + 1];
  mkdirSync(directory);
  for (const file of [".bundle-type.yaml", ".bundle.yaml", "check.json"])
    writeFileSync(join(directory, file), "");
  truncateSync(join(directory, "check.json"), 1024 * 1024 + 1);
  console.log(JSON.stringify({ cid, kind: "bundle" }));
}
`,
  );
  const original = process.env.IPAB_CLI_ENTRY;
  process.env.IPAB_CLI_ENTRY = cli;
  try {
    await assert.rejects(loadCheckBundle(cid), /File is too large/u);
  } finally {
    if (original === undefined) delete process.env.IPAB_CLI_ENTRY;
    else process.env.IPAB_CLI_ENTRY = original;
  }
});

test("cancellation waits for termination instead of accepting late PASS", async () => {
  const abort = new AbortController();
  let worker;
  let sent;
  const didSend = new Promise((resolve) => {
    sent = resolve;
  });
  const start = (data, transferList) => {
    worker = new Worker(
      `
      const {workerData:{port}, threadId} = require("node:worker_threads");
      port.on("message", () => {
        setTimeout(() => { port.postMessage({json: '"PASS"', pid: process.pid, threadId, isolated: true}); port.close(); }, 3000);
      });
    `,
      {
        workerData: data,
        transferList,
        eval: true,
        stdout: true,
        stderr: true,
      },
    );
    return worker;
  };
  const running = runCheckThread(plan, input([]), {
    start,
    signal: AbortSignal.any([abort.signal, AbortSignal.timeout(5000)]),
    async beforeSend() {
      await once(worker, "online");
      sent();
    },
  });
  const rejection = assert.rejects(running, /probe timeout/);
  await Promise.race([
    didSend,
    rejection.then(() =>
      assert.fail("Worker aborted before the frame was sent"),
    ),
  ]);
  await new Promise((resolve) => setImmediate(resolve));
  const startTime = performance.now();
  abort.abort(new Error("probe timeout"));
  await rejection;
  assert.equal(worker.threadId, -1);
  assert.ok(performance.now() - startTime < 5000);
});

test("a thread crash cancels and drains the in-flight trust recheck before returning", async () => {
  let worker;
  let recheckDrained = false;
  const start = (data, transferList) => {
    worker = new Worker(
      `
      const {workerData:{port}} = require("node:worker_threads");
      port.on("message", () => { throw new Error("Fixture crash"); });
      `,
      {
        workerData: data,
        transferList,
        eval: true,
        stdout: true,
        stderr: true,
      },
    );
    return worker;
  };
  await assert.rejects(
    runCheckThread(plan, input([]), {
      start,
      async beforeSend(signal) {
        await once(worker, "online", { signal });
        // The injected failure happens while the pre-send observation is outstanding.
        worker.emit("error", new Error("Fixture crash"));
        try {
          await setTimeout(1000, null, { signal });
          assert.fail("Trust recheck was not canceled");
        } catch (error) {
          if (error.name !== "AbortError") throw error;
          await setTimeout(15);
          recheckDrained = true;
          signal.throwIfAborted();
        }
      },
    }),
    { code: "CHECK_THREAD_CRASH" },
  );
  assert.equal(recheckDrained, true);
  assert.equal(worker.threadId, -1);
});

test("an isolated worker exceeding its heap budget yields no verdict", async () => {
  let worker;
  const start = (data, transferList) => {
    worker = new Worker(
      `
      const {workerData:{port}} = require("node:worker_threads");
      port.on("message", () => {
        const retained = [];
        while (true) retained.push(new Array(250_000).fill(retained));
      });
      `,
      {
        workerData: data,
        transferList,
        eval: true,
        stdout: true,
        stderr: true,
        resourceLimits: { maxOldGenerationSizeMb: 16 },
      },
    );
    return worker;
  };
  await assert.rejects(
    runCheckThread(plan, input([]), {
      start,
      signal: AbortSignal.timeout(5000),
    }),
    { code: "CHECK_THREAD_CRASH" },
  );
  assert.equal(worker.threadId, -1);
});

test("a termination acknowledgment without thread exit cannot release the Check reservation", async () => {
  const abort = new AbortController();
  const worker = new EventEmitter();
  worker.stdout = new PassThrough();
  worker.stderr = new PassThrough();
  worker.terminate = async () => 1;
  let observedExit = false;
  let confirmedExit;
  try {
    await assert.rejects(
      runCheckThread(plan, input([]), {
        start: ({ port }) => {
          port.close();
          abort.abort(new Error("fixture cancellation"));
          return worker;
        },
        signal: abort.signal,
      }),
      (error) => {
        assert.equal(error.code, "CHECK_THREAD_RECOVERY");
        confirmedExit = error.whenThreadExits.then(() => {
          observedExit = true;
        });
        return true;
      },
    );
    assert.equal(observedExit, false);
  } finally {
    worker.stdout.end();
    worker.stderr.end();
    worker.emit("exit", 1);
  }
  await confirmedExit;
  assert.equal(observedExit, true);
});

test("page boundary keeps exact request subject and rejects revision/epoch drift after continuation", async () => {
  for (const drift of [null, "revision", "epoch"]) {
    let calls = 0;
    const read = readTrustPages(async (request) => {
      const continued = ++calls === 2;
      assert.deepEqual(request, {
        cid: "subject",
        scope: null,
        limit: 1,
        after: continued ? "k1" : null,
      });
      if (continued)
        return {
          epoch: drift === "epoch" ? "2" : "1",
          revision: drift === "revision" ? "5" : "4",
          next: null,
          records: ["second"],
        };
      return { epoch: "1", revision: "4", next: "k1", records: ["first"] };
    }, "subject");
    if (drift) await assert.rejects(read, { code: "CHECK_TRUST_PAGE_DRIFT" });
    else
      assert.deepEqual(await read, {
        epoch: "1",
        revision: "4",
        records: ["first", "second"],
      });
    assert.equal(calls, 2);
  }
});

test("the Trust observer rejects signed decisions outside the exact authority and subject", async () => {
  const signer = () => {
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    const key = publicKey.export({ format: "jwk" });
    const kid = createHash("sha256")
      .update(canonicalJson(key))
      .digest("base64url");
    const encode = (value) =>
      Buffer.from(canonicalJson(value)).toString("base64url");
    return {
      key,
      kid,
      token(typ, payload) {
        const body = `${encode({ alg: "EdDSA", typ, kid })}.${encode(payload)}`;
        return `${body}.${sign(null, Buffer.from(body), privateKey).toString("base64url")}`;
      },
    };
  };
  const cid = "bafybeifbakf6zhj64jdcgz7ficc7tr4vkp6oxmfbkpvqkayeslrckhv4ue";
  const cold = signer();
  const hot = signer();
  const other = signer();
  const host = { root: cold.kid, epoch: "1", generation: "1" };
  const members = [{ deviceId: "fixture-device", key: hot.key }];
  const decision = {
    root: cold.kid,
    epoch: "1",
    appCid: cid,
    deviceId: null,
    action: "approve",
    counter: "9007199254740993",
    barrier: "current",
  };
  const fixture = ({
    status,
    authority,
    roster,
    vote,
    author,
    verdict,
    list,
    evaluate,
    signal,
  } = {}) => {
    const reader = {
      status: async () => ({
        trustUnavailable: false,
        watchdog: { state: "healthy" },
        deviceId: "fixture-device",
        ...status,
      }),
      inspect: async () => ({
        ...host,
        roster: cold.token("ipab-roster-v1+jws", {
          ...host,
          members,
          ...roster,
        }),
        ...authority,
      }),
      list:
        list ??
        (async () => ({
          epoch: "1",
          revision: "1",
          next: null,
          records: [
            (author ?? hot).token("ipab-decision-v1+jws", {
              ...decision,
              ...vote,
            }),
          ],
        })),
      evaluate:
        evaluate ??
        (async () => ({
          trusted: true,
          epoch: "1",
          barrier: "current",
          ...verdict,
        })),
    };
    return createTrustObserver(reader, cold.key)(cid, signal);
  };
  assert.equal((await fixture()).approvalCounter, decision.counter);
  for (const [options, code] of [
    [{ authority: { root: other.kid } }, "CHECK_TRUST_ROOT"],
    [{ status: { deviceId: "elsewhere" } }, "CHECK_TRUST_ROSTER"],
    [
      {
        roster: {
          members: [...members, { deviceId: "other", key: other.key }],
        },
      },
      "CHECK_TRUST_ROSTER",
    ],
    [{ author: other }, "CHECK_TRUST_SIGNATURE"],
    [{ vote: { appCid: `${cid}x` } }, "CHECK_TRUST_DECISION"],
    [{ vote: { deviceId: "fixture-device" } }, "CHECK_TRUST_DECISION"],
    [{ vote: { epoch: "2" } }, "CHECK_TRUST_DECISION"],
    [{ vote: { barrier: "expired" } }, "CHECK_TRUST_EVIDENCE"],
    [{ verdict: { epoch: "2" } }, "CHECK_TRUST_DRIFT"],
    [{ verdict: { requestId: "unrelated-operation" } }, "CHECK_TRUST_VERDICT"],
  ])
    await assert.rejects(fixture(options), { code });
  let evaluationStarted = false;
  const controller = new AbortController();
  await assert.rejects(
    fixture({
      signal: controller.signal,
      async evaluate(_cid, signal) {
        evaluationStarted = true;
        const deadline = setTimeout(10).then(() =>
          controller.abort(
            new DOMException("Fixture deadline", "TimeoutError"),
          ),
        );
        try {
          await setTimeout(1000, null, { signal });
          assert.fail("Expired trust request returned");
        } catch (error) {
          if (error.name !== "AbortError") throw error;
          signal.throwIfAborted();
        } finally {
          await deadline;
        }
      },
    }),
    { name: "TimeoutError" },
  );
  assert.equal(evaluationStarted, true);
});

test("Trust pagination fails closed on truncation, cursor loop, and resource limits", async () => {
  const page = { epoch: "1", revision: "1" };
  for (const [get, code] of [
    [
      ({ after }) => ({ ...page, next: "k1", records: [after ?? "initial"] }),
      "CHECK_TRUST_CURSOR",
    ],
    [
      ({ after }) => ({
        ...page,
        next: after ? null : "k1",
        records: after ? [] : ["first"],
      }),
      "CHECK_TRUST_PAGE",
    ],
    [
      () => ({ ...page, next: null, records: ["x".repeat(1024 * 1024)] }),
      "CHECK_TRUST_PAGE_LIMIT",
    ],
    [
      ({ after }) => {
        const next = String(after === null ? 1 : Number(after) + 1).padStart(
          3,
          "0",
        );
        return { ...page, next, records: [next] };
      },
      "CHECK_TRUST_PAGE_LIMIT",
    ],
  ])
    await assert.rejects(readTrustPages(get, "subject"), { code });
});
