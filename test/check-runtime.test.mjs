import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { EventEmitter, once } from "node:events";
import { PassThrough } from "node:stream";
import { Worker } from "node:worker_threads";
import { test } from "node:test";
import { canonicalJson, parseCheckJson } from "../src/check-json.mjs";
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
    ["Promise.reject(new Error('fixture crash'));", "CHECK_THREAD_CRASH"],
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
    const start = (data, transferList) =>
      new Worker(
        `
      const {workerData:{port}, threadId} = require("node:worker_threads");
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
    await assert.rejects(runCheckThread(plan, input([]), { start }), { code });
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
      evaluate: async () => ({
        trusted: true,
        epoch: "1",
        barrier: "current",
        ...verdict,
      }),
    };
    return createTrustObserver(reader, cold.key)(cid);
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
  ])
    await assert.rejects(fixture(options), { code });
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
