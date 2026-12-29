import assert from "node:assert/strict";
import { test } from "node:test";
import {
  apply,
  applyBatch,
  decodeBatch,
  decodeQuery,
  decodeState,
  decodeWrite,
  encodeBatch,
  encodeQuery,
  encodeState,
  encodeWrite,
  initial,
  query,
} from "@silvermoon-work/core";
import type {
  Action,
  Actor,
  Code,
  Gate,
  Result,
  State,
  Write,
} from "@silvermoon-work/core";

const generation = "00000000-0000-4000-8000-000000000001";
const older = "00000000-0000-4000-8000-000000000002";
const cid = "bafybeiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const actor = { kind: "assistant" } as const;
const worker = { kind: "worker", role: "dev" } as const;
const check = {
  kind: "check",
  id: "ci",
  bundlePath: "assets/checks",
  bundleDigest: cid,
  params: {},
} as const;
const contract = { contractPath: "assets/contract.md", contractDigest: cid };
const stage = { taskId: "a", stageId: "s" };
const create = { type: "task.create", taskId: "a" } as const;
const insert = {
  type: "task.stage.insert",
  ...stage,
  proposer: "dev",
  ...contract,
} as const;
const write = (action: Action, who: Actor = actor): Write => ({
  actor: who,
  expectedGeneration: generation,
  action,
});
const envelope = { actor, expectedGeneration: generation };

function value<T>(r: Result<T>): T {
  if (!r.ok) assert.fail(JSON.stringify(r));
  return r.value;
}
function code(r: { ok: true } | { ok: false; code: Code }, expected: Code) {
  assert(!r.ok);
  assert.equal(r.code, expected);
}
function invalidState(state: State, request: Write = write(create)) {
  code(encodeState(state), "INVALID_STATE");
  code(decodeState(JSON.stringify(state)), "INVALID_STATE");
  code(apply(state, request), "INVALID_STATE");
  code(query(state, { type: "task", taskId: "a" }), "INVALID_STATE");
  code(applyBatch(state, { ...envelope, actions: [] }), "INVALID_STATE");
}
function step(state: State, action: Action, who: Actor = actor): State {
  const r = apply(state, write(action, who));
  if (!r.ok) assert.fail(JSON.stringify(r));
  return r.state;
}
function withGates(gates: readonly Gate[] = [], second = false): State {
  const s = value(initial(generation));
  const r = applyBatch(s, {
    ...envelope,
    actions: [
      create,
      { type: "task.create", taskId: "b" },
      { type: "task.setTitle", taskId: "a", title: "A" },
      insert,
      ...(second ? [{ ...insert, stageId: "tail" }] : []),
      ...gates.map(
        (gate) => ({ type: "task.stage.addGate", ...stage, gate }) as const,
      ),
      { type: "task.activate", taskId: "a" },
    ],
  });
  assert(r.ok);
  return r.state;
}
function propose(s: State): State {
  return step(
    s,
    {
      type: "task.submission.propose",
      ...stage,
      artifactDigest: cid,
      summary: "",
      artifactPath: `tasks/a/stages/s/sub-${s.squad.rev + 1}`,
      expectedTaskRev: s.tasks[0]!.rev,
    },
    worker,
  );
}

void test("strict JSON parser: first lexical error, escaped duplicate keys, and exact version tokens", () => {
  for (const bad of [
    "",
    " ",
    "[] trailing",
    "{}",
    "{,}",
    `{"expectedGeneration":}`,
    "[0,]",
    "[0 1]",
    "null\u00a0",
    `{"x":"\\uD800"}`,
    `{"x":"\\udc00"}`,
    `{"x":"\\q"}`,
    `{"x":"\t"}`,
    '{"x":01}',
    '{"x":1.}',
    '{"x":1e}',
    '{"x":true,}',
    "{[]}",
    '{"x" 2}',
    "NaN",
    "[,]",
    '{"x":false}{}',
  ]) {
    code(decodeWrite(bad), bad === "{}" ? "INVALID_SHAPE" : "INVALID_JSON");
  }
  for (const bad of [
    '{"a":1,"a":1}',
    '{"a":1,"\\u0061":}',
    '{"x":[{"__proto__":0,"__proto__":1}]}',
  ])
    code(decodeWrite(bad), "DUPLICATE_KEY");
  code(decodeWrite('{"a" 0,"a":1}'), "INVALID_JSON");
  code(decodeWrite(17 as never), "INVALID_JSON");
  const src = value(encodeState(value(initial(generation))));
  for (const token of [
    "-0",
    "1.00000000000000001",
    "1e-9999",
    "1e309",
    "9007199254740991.1",
    "9007199254740992",
    "-1",
    "0.5",
  ])
    code(
      decodeState(src.replace('"rev":0', `"rev":${token}`)),
      "INVALID_VALUE",
    );
  assert.equal(
    value(decodeState(src.replace('"rev":0', '"rev":200e-2'))).squad.rev,
    2,
  );
});

void test("canonical codecs preserve Unicode, array order, history, and arbitrary safe params keys", () => {
  const request = write({
    type: "task.stage.addGate",
    ...stage,
    gate: {
      ...check,
      params: {
        ["__proto__"]: { polluted: true },
        constructor: "value",
        toString: "value",
        z: 1.25,
        a: [false, null, "\u{1f319}"],
        "10": true,
        "2": false,
      },
    },
  });
  const encoded = value(encodeWrite(request));
  assert.match(encoded, /"params":\{"10":true,"2":false,"__proto__":/);
  assert.deepEqual(value(decodeWrite(encoded)), request);
  assert.equal(
    Object.getPrototypeOf(value(decodeWrite(encoded))),
    Object.prototype,
  );
  const batch = { ...envelope, actions: [create, insert, request.action] };
  assert.deepEqual(value(decodeBatch(value(encodeBatch(batch)))), batch);
  const q = { type: "canApply", request } as const;
  assert.deepEqual(value(decodeQuery(value(encodeQuery(q)))), q);
  code(
    encodeQuery({ type: "stage", ...stage, extra: true } as never),
    "INVALID_SHAPE",
  );
  const live = propose(withGates([check]));
  const failed = step(
    live,
    {
      type: "task.submission.check",
      ...stage,
      gateId: "ci",
      submissionId: live.squad.rev,
      decision: "fail",
      reason: "failed",
    },
    { kind: "check" },
  );
  assert.deepEqual(value(decodeState(value(encodeState(failed)))), failed);
});

void test("objects reject accessors, array holes and non-JSON members without executing them", () => {
  const getter = {
    get bad() {
      return assert.fail("Getter called");
    },
  };
  const cycle: Record<string, unknown> = {};
  cycle.self = cycle;
  const sparse = Array<unknown>(2);
  sparse[1] = 1;
  const bad = [
    undefined,
    getter,
    () => 1,
    new Date(0),
    Symbol(),
    cycle,
    sparse,
    { x: undefined },
    { [Symbol()]: 0 },
    {
      toJSON() {
        assert.fail("toJSON called");
      },
    },
    { "\ud800": 1 },
    { x: "\ud800" },
    Object.assign([], { x: 1 }),
    Object.defineProperty([], 0, {
      get() {
        assert.fail("Array getter called");
      },
    }),
    Object.defineProperty({}, "x", { value: 1 }),
  ];
  for (const params of bad)
    code(
      encodeWrite(
        write({
          type: "task.stage.addGate",
          ...stage,
          gate: { ...check, params: params as never },
        }),
      ),
      "INVALID_SHAPE",
    );
  for (const params of [NaN, Infinity, -0, Number.MAX_SAFE_INTEGER + 1])
    code(
      encodeWrite(
        write({
          type: "task.stage.addGate",
          ...stage,
          gate: { ...check, params },
        }),
      ),
      "INVALID_VALUE",
    );
  const r = encodeWrite(write({ ...create, "bad/~": "x" } as never));
  assert.deepEqual(r, {
    ok: false,
    code: "INVALID_SHAPE",
    path: "/action/bad~1~0",
  });
  const duplicate =
    '{"type":"task.stage.addGate","taskId":"a","stageId":"s","gate":' +
    JSON.stringify(check).replace(
      '"params":{}',
      '"params":{"x":0,"\\u0078":1}',
    ) +
    "}";
  code(
    decodeWrite(
      `{"actor":{"kind":"assistant"},"expectedGeneration":"${generation}","action":${duplicate}}`,
    ),
    "DUPLICATE_KEY",
  );
});

void test("wire values and action rejection order are independent of write permission", () => {
  const s = value(initial(generation));
  for (const id of ["A", "con.txt", "a".repeat(65), ".a", "com1.txt", "a_"])
    code(encodeWrite(write({ ...create, taskId: id })), "INVALID_ID");
  for (const path of [
    "x//y",
    "\\x",
    "/x",
    "C:x",
    "a/../x",
    "a/./b",
    "foo.",
    "foo ",
    "x\0",
    "x?",
    "a/CoM¹.txt",
    "folder/lpt².txt",
    "a/.bundle-type.yaml",
    "a/squad.json",
    cid,
  ])
    code(encodeWrite(write({ ...insert, contractPath: path })), "INVALID_PATH");
  for (const contractDigest of [
    cid.toUpperCase(),
    `${cid}=`,
    "digest",
    `${cid.slice(0, -1)}b`,
    cid.replace("bafybei", "bafycey"),
  ])
    code(encodeWrite(write({ ...insert, contractDigest })), "INVALID_VALUE");
  for (const path of [cid.toUpperCase(), "assets/CON .txt", "assets/NUL .md"]) {
    for (const action of [
      {
        type: "task.stage.setContract",
        ...stage,
        ...contract,
        contractPath: path,
      },
      {
        type: "task.stage.addGate",
        ...stage,
        gate: { ...check, bundlePath: path },
      },
    ] satisfies Action[]) {
      const request = write(action);
      code(encodeWrite(request), "INVALID_PATH");
      code(decodeWrite(JSON.stringify(request)), "INVALID_PATH");
      code(apply(s, request), "INVALID_PATH");
    }
  }
  const remove = (rev: string) =>
    write({ type: "bulletin.remove", bulletinId: `bul-${rev}` });
  const tooLarge = remove("9007199254740992");
  code(encodeWrite(tooLarge), "INVALID_ID");
  code(decodeWrite(JSON.stringify(tooLarge)), "INVALID_ID");
  code(apply(s, tooLarge), "INVALID_ID");
  const missing = remove("9007199254740991");
  assert.deepEqual(value(decodeWrite(value(encodeWrite(missing)))), missing);
  code(apply(s, missing), "NOT_FOUND");
  for (const uuid of [
    "00000000-0000-0000-0000-000000000000",
    "00000000-0000-9000-8000-000000000001",
    "00000000-0000-4000-7000-000000000001",
    "00000000-0000-4000-A000-000000000001",
  ])
    code(initial(uuid), "INVALID_VALUE");
  code(initial(1 as never), "INVALID_SHAPE");
  code(apply(s, write(create, { kind: "worker", role: " " })), "INVALID_VALUE");
  code(apply(s, write(create, { kind: "user", keyId: "" })), "INVALID_VALUE");
  const invalid = {
    ...insert,
    taskId: "bad/",
    proposer: " ",
    contractPath: "..",
    contractDigest: "bad",
  };
  code(apply(s, write(invalid, worker)), "FORBIDDEN");
  code(apply(s, write(invalid)), "INVALID_ID");
  code(apply(s, write({ ...invalid, taskId: "a" })), "INVALID_TEXT");
  code(
    apply(s, write({ ...invalid, taskId: "a", proposer: "dev" })),
    "INVALID_PATH",
  );
  code(
    apply(
      s,
      write({ ...invalid, taskId: "a", proposer: "dev", contractPath: "spec" }),
    ),
    "INVALID_VALUE",
  );
  code(
    apply(s, write({ ...invalid, contractDigest: 1 } as never, worker)),
    "INVALID_SHAPE",
  );
  for (const acceptedStatuses of [[], ["closed", "closed"], ["active"]])
    code(
      apply(
        s,
        write({
          type: "task.stage.addGate",
          ...stage,
          gate: {
            kind: "ledger",
            id: "dep",
            taskId: "b",
            op: "task-terminal",
            acceptedStatuses: acceptedStatuses as never,
          },
        }),
      ),
      "INVALID_VALUE",
    );
  const proxy = {
    type: "task.submission.review",
    ...stage,
    submissionId: 1,
    gateId: "user",
    decision: "approve",
  } as const;
  code(
    apply(s, write({ ...proxy, via: "user-proxy" } as never)),
    "INVALID_SHAPE",
  );
  code(apply(s, write({ ...proxy, via: "user-direct" })), "FORBIDDEN");
  code(
    apply(
      s,
      write({ ...proxy, via: "user-direct" }, { kind: "user", keyId: "u" }),
    ),
    "UNSUPPORTED",
  );
  code(
    apply(s, {
      ...envelope,
      expectedGeneration: older,
      action: { nonsense: true } as never,
    }),
    "STALE",
  );
  code(
    query(s, {
      type: "canApply",
      request: {
        ...envelope,
        expectedGeneration: older,
        action: null as never,
      },
    }),
    "STALE",
  );
  code(
    apply(s, write({ ...create, type: "unknown" } as never)),
    "INVALID_SHAPE",
  );
});

void test("batch validation is sequential and atomic while standalone codecs validate every item", () => {
  const s = withGates();
  const actions = [create, { type: "unfinished" } as never];
  assert.deepEqual(applyBatch(s, { ...envelope, actions }), {
    ok: false,
    code: "ALREADY_EXISTS",
    index: 0,
  });
  assert.deepEqual(encodeBatch({ ...envelope, actions }), {
    ok: false,
    code: "INVALID_SHAPE",
    path: "/actions/1/type",
    index: 1,
  });
  const input = {
    ...envelope,
    actions: [{ type: "tag.create", tagId: "label" }, { type: "unfinished" }],
  };
  const error = {
    ok: false,
    code: "INVALID_SHAPE",
    path: "/actions/1/type",
    index: 1,
  };
  assert.deepEqual(decodeBatch(JSON.stringify(input)), error);
  assert.deepEqual(applyBatch(s, input as never), error);
  assert.deepEqual(s.tags, []);
  assert.deepEqual(
    applyBatch(s, { ...envelope, expectedGeneration: older, actions }),
    { ok: false, code: "STALE" },
  );
  assert.deepEqual(applyBatch(s, { ...envelope, actions: [] }), {
    ok: true,
    state: s,
  });
  code(applyBatch(s, { ...envelope, actions: null as never }), "INVALID_SHAPE");
  code(
    applyBatch(s, { ...envelope, actions: Array<never>(1) }),
    "INVALID_SHAPE",
  );
  code(encodeBatch({ ...envelope, actions: Array<never>(1) }), "INVALID_SHAPE");
  code(encodeBatch({ ...envelope, actions: false as never }), "INVALID_SHAPE");
  code(
    encodeBatch({ ...envelope, actions: [{ ...create, taskId: "BAD" }] }),
    "INVALID_ID",
  );
});

void test("task/stage work items are projections, not permission tokens; history retains deleted gates", () => {
  const dep = {
    id: "dep",
    kind: "ledger",
    taskId: "b",
    op: "task-terminal",
    acceptedStatuses: ["completed"],
  } as const;
  const s = withGates(
    [
      { kind: "review", id: "dev", reviewer: "dev" },
      { kind: "review", id: "user", reviewer: "user" },
      check,
      dep,
    ],
    true,
  );
  const t = (snapshot: State) =>
    value(query(snapshot, { type: "task", taskId: "a" }));
  const q = (snapshot: State, stageId = "s") =>
    value(query(snapshot, { type: "stage", taskId: "a", stageId }));
  const proposeWork = {
    type: "task.submission.propose",
    stageId: "s",
    expectedTaskRev: s.tasks[0]!.rev,
    proposer: "dev",
  };
  assert.deepEqual(t(s).actions, [proposeWork]);
  assert.equal(t(s).canPropose, true);
  assert.deepEqual(q(s).actions, [proposeWork]);
  assert(!Object.hasOwn(q(s), "canPropose"));
  assert.deepEqual(q(s, "tail").actions, []);
  assert.equal(t(s).gates[3]?.needUser, "dependency-awaiting-activation");
  const closeDependency = {
    type: "task.close",
    taskId: "b",
    reason: "end",
    resolution: { kind: "wont-fix" },
  } as const;
  const unsatisfiable = step(s, closeDependency);
  assert.equal(q(unsatisfiable).gates[3]?.needUser, "dependency-unsatisfiable");
  assert.equal(t(unsatisfiable).canPropose, true);
  assert.deepEqual(t(unsatisfiable).actions, [proposeWork]);
  assert.deepEqual(q(unsatisfiable).actions, [proposeWork]);
  const live = propose(s);
  const sid = live.squad.rev;
  const reviewed = step(
    live,
    {
      type: "task.submission.review",
      ...stage,
      submissionId: sid,
      gateId: "dev",
      via: "role",
      decision: "approve",
    },
    worker,
  );
  const expected = [
    {
      type: "task.submission.review",
      stageId: "s",
      submissionId: sid,
      gateId: "user",
      reviewer: "user",
      via: "user-proxy",
    },
    {
      type: "task.submission.check",
      stageId: "s",
      submissionId: sid,
      gateId: "ci",
    },
  ];
  assert.deepEqual(t(reviewed).actions, expected);
  assert.deepEqual(q(reviewed).actions, expected);
  assert.equal(t(reviewed).canPropose, false);
  const frozen = Object.freeze(reviewed);
  assert.deepEqual(t(frozen), t(frozen));
  const stopped = step(
    reviewed,
    {
      type: "task.raiseAndon",
      ...stage,
      expectedTaskRev: reviewed.tasks[0]!.rev,
      reason: "pause",
    },
    worker,
  );
  assert(t(stopped).andon);
  assert.equal(t(stopped).gates[3]?.needUser, "dependency-awaiting-activation");
  assert.equal(t(stopped).canPropose, false);
  assert.deepEqual(q(stopped).actions, []);
  const exhausted = {
    ...s,
    squad: { ...s.squad, rev: Number.MAX_SAFE_INTEGER },
  };
  assert.equal(t(exhausted).canPropose, false);
  assert.deepEqual(q(exhausted).actions, []);
  code(
    query(exhausted, { type: "canApply", request: write(create) }),
    "REV_EXHAUSTED",
  );
  const closed = step(reviewed, closeDependency);
  assert.equal(t(closed).gates[3]?.needUser, "dependency-unsatisfiable");
  assert.deepEqual(q(closed).pendingGateIds, ["user", "ci"]);
  const checked = step(
    closed,
    {
      type: "task.submission.check",
      ...stage,
      submissionId: sid,
      gateId: "ci",
      decision: "pass",
    },
    { kind: "check" },
  );
  assert.deepEqual(t(checked).actions, expected.slice(0, 1));
  assert.deepEqual(q(checked).actions, expected.slice(0, 1));
  assert.deepEqual(q(checked).pendingGateIds, ["user"]);
  const deleted = step(closed, {
    type: "task.stage.removeGate",
    ...stage,
    gateId: "dev",
  });
  const historyQuery = {
    type: "submission",
    ...stage,
    submissionId: sid,
  } as const;
  assert.deepEqual(value(query(deleted, historyQuery)).results, [
    { gateId: "dev", state: "satisfied" },
  ]);
  const failed = step(
    deleted,
    {
      type: "task.submission.check",
      ...stage,
      submissionId: sid,
      gateId: "ci",
      decision: "fail",
      reason: "failed",
    },
    { kind: "check" },
  );
  assert.deepEqual(value(query(failed, historyQuery)).results, [
    { gateId: "dev", state: "satisfied" },
    { gateId: "ci", state: "failed" },
  ]);
  code(query(s, { type: "task", taskId: "missing" }), "NOT_FOUND");
  code(query(s, { type: "stage", ...stage, stageId: "missing" }), "NOT_FOUND");
  code(query(s, historyQuery), "NOT_FOUND");

  const paused = step(s, {
    type: "task.deactivate",
    taskId: "a",
    reason: "pause",
  });
  const closedTask = step(s, { ...closeDependency, taskId: "a" });
  const agreed = propose(withGates([], true));
  assert.equal(q(agreed).phase, "consensual");
  assert.deepEqual(q(agreed).actions, []);
  const completed = propose(withGates());
  for (const snapshot of [paused, closedTask, completed]) {
    assert.equal(t(snapshot).canPropose, false);
    assert.deepEqual(t(snapshot).actions, []);
    assert.deepEqual(q(snapshot).actions, []);
  }
});

void test("damaged loaded states fail closed, before attempting to interpret the request", () => {
  const s = propose(withGates([check], true));
  const t = s.tasks[0]!;
  const st = t.stages[0]!;
  const sub = st.submissions[0]!;
  const edit = (changes: Partial<typeof t>): State => ({
    ...s,
    tasks: [{ ...t, ...changes }, ...s.tasks.slice(1)],
  });
  const changedStage = (changes: Partial<typeof st>): State =>
    edit({ stages: [{ ...st, ...changes }, ...t.stages.slice(1)] });
  const badStates: State[] = [
    {
      ...s,
      squad: {
        ...s.squad,
        rolledBackFrom: { generation, rev: 0, rootCid: cid },
      },
    },
    {
      ...s,
      squad: {
        ...s.squad,
        rolledBackFrom: { generation: older, rev: 900, rootCid: cid },
      },
    },
    { ...s, tasks: [...s.tasks, t] },
    { ...s, bulletins: [{ id: "bul-2", atRev: 3, text: "bad" }] },
    { ...s, tags: [{ id: "tag", description: "", taskIds: ["missing"] }] },
    edit({ status: "closed" }),
    edit({ status: "completed" }),
    edit({ title: " " }),
    edit({ rev: s.squad.rev + 1 }),
    edit({ stages: [] }),
    edit({ stages: [st, st] }),
    edit({
      andon: { atRev: t.rev, taskRev: t.rev, stageId: st.id, reason: "bad" },
    }),
    edit({
      closure: { atRev: 1, resolution: { kind: "obsolete" }, reason: "bad" },
    }),
    edit({ directives: [{ id: "dir-2", atRev: 3, text: "bad" }] }),
    edit({
      lastInvalidation: { atRev: t.rev + 1, type: "task.setDescription" },
    }),
    changedStage({ gates: [check, check] }),
    changedStage({ gates: [] }),
    changedStage({ activeSubmissionId: null }),
    changedStage({ submissions: [{ ...sub, status: "failed" }] }),
    changedStage({ submissions: [{ ...sub, prevSubmissionId: 1 }] }),
    changedStage({
      submissions: [{ ...sub, status: "consensual" }],
      activeSubmissionId: null,
      consensusRev: sub.id,
    }),
    changedStage({
      submissions: [
        {
          ...sub,
          attestations: [
            { gateId: "ci", actor, atRev: sub.id, decision: "pass" },
          ],
        },
      ],
    }),
  ];
  const agreed = propose(withGates([], true));
  const a = agreed.tasks[0]!;
  badStates.push({
    ...agreed,
    tasks: [
      { ...a, stages: [...a.stages].reverse() },
      ...agreed.tasks.slice(1),
    ],
  });
  const edge = (taskId: string): Gate => ({
    kind: "ledger",
    id: "dep",
    taskId,
    op: "task-terminal",
    acceptedStatuses: ["completed"],
  });
  let graph = withGates([edge("b")]);
  graph = step(graph, { ...insert, taskId: "b" });
  const waiting = graph.tasks[1]!;
  badStates.push({
    ...graph,
    tasks: [
      graph.tasks[0]!,
      { ...waiting, stages: [{ ...waiting.stages[0]!, gates: [edge("a")] }] },
    ],
  });
  for (const state of badStates) {
    invalidState(state);
    code(apply(state, null as never), "INVALID_STATE");
    code(query(state, null as never), "INVALID_STATE");
    code(applyBatch(state, null as never), "INVALID_STATE");
  }
});

void test("loaded histories respect invalidation, Andon and successor revision boundaries", () => {
  const live = propose(withGates([check], true));
  const original = live.tasks[0]!.stages[0]!;
  const sid = live.squad.rev;
  const checker = { kind: "check" } as const;
  const pass = {
    type: "task.submission.check",
    ...stage,
    submissionId: sid,
    gateId: "ci",
    decision: "pass",
  } as const;
  const replace = (s: State, replacement: typeof original): State => {
    const task = s.tasks[0]!;
    return {
      ...s,
      tasks: [
        { ...task, stages: [replacement, ...task.stages.slice(1)] },
        ...s.tasks.slice(1),
      ],
    };
  };
  const changed = step(live, {
    type: "task.setDescription",
    taskId: "a",
    description: "changed",
  });
  const reopened = step(live, {
    type: "task.stage.reopen",
    ...stage,
    reason: "changed",
  });
  for (const s of [changed, reopened])
    invalidState(replace(s, original), write(pass, checker));

  const positive = { actor: checker, gateId: "ci", decision: "pass" } as const;
  const lit = step(
    live,
    {
      type: "task.raiseAndon",
      ...stage,
      expectedTaskRev: sid,
      reason: "pause",
    },
    worker,
  );
  const edited = step(lit, {
    type: "task.setTitle",
    taskId: "a",
    title: "title",
  });
  for (const atRev of [lit.squad.rev, edited.squad.rev]) {
    invalidState(
      replace(edited, {
        ...original,
        submissions: [
          {
            ...original.submissions[0]!,
            attestations: [{ ...positive, atRev }],
          },
        ],
      }),
      write(pass, checker),
    );
  }
  const retry = propose(changed);
  const failed = step(
    retry,
    {
      ...pass,
      submissionId: retry.squad.rev,
      decision: "fail",
      reason: "failed",
    },
    checker,
  );
  const next = propose(failed);
  const current = next.tasks[0]!.stages[0]!;
  const previous = current.submissions[1]!;
  invalidState(
    replace(next, {
      ...current,
      submissions: [
        current.submissions[0]!,
        {
          ...previous,
          attestations: [
            { ...previous.attestations[0]!, atRev: next.squad.rev },
          ],
        },
        current.submissions[2]!,
      ],
    }),
  );
  const historical = next.tasks[0]!.stages[0]!.submissions[0]!;
  invalidState(
    replace(next, {
      ...current,
      submissions: [
        {
          ...historical,
          attestations: [{ ...positive, atRev: changed.squad.rev }],
        },
        ...current.submissions.slice(1),
      ],
    }),
  );

  const priorVote = step(
    propose(
      withGates(
        [check, { kind: "review", id: "review", reviewer: "dev" }],
        true,
      ),
    ),
    { ...pass, submissionId: sid + 1 },
    checker,
  );
  const stopped = step(
    priorVote,
    {
      type: "task.raiseAndon",
      ...stage,
      expectedTaskRev: sid + 1,
      reason: "pause",
    },
    worker,
  );
  const laterEdit = step(stopped, {
    type: "task.stage.reopen",
    ...stage,
    stageId: "tail",
    reason: "downstream",
  });
  const removedGate = step(laterEdit, {
    type: "task.stage.removeGate",
    ...stage,
    gateId: "ci",
  });
  const removedTail = step(removedGate, {
    type: "task.stage.remove",
    ...stage,
    stageId: "tail",
  });
  for (const s of [
    edited,
    changed,
    reopened,
    next,
    priorVote,
    stopped,
    laterEdit,
    removedGate,
    removedTail,
  ]) {
    assert.deepEqual(value(decodeState(value(encodeState(s)))), s);
    assert.deepEqual(applyBatch(s, { ...envelope, actions: [] }), {
      ok: true,
      state: s,
    });
  }
  assert.equal(removedTail.tasks[0]!.stages[0]!.activeSubmissionId, sid + 1);
  assert(removedTail.tasks[0]!.andon);
});

void test("deep JSON params do not consume the call stack", () => {
  const request = write({ type: "task.stage.addGate", ...stage, gate: check });
  const nest = "[".repeat(8000) + "0" + "]".repeat(8000);
  const raw = JSON.stringify(request).replace(
    '"params":{}',
    `"params":${nest}`,
  );
  const parsed = value(decodeWrite(raw));
  assert(value(encodeWrite(parsed)).includes(nest));
});

void test("reverse-order Ledger propagation and loading long histories keep their versions", () => {
  const ids = Array.from(
    { length: 180 },
    (_, i) => `task-${String(i).padStart(3, "0")}`,
  );
  const actions: Action[] = ids.map((taskId) => ({
    type: "task.create",
    taskId,
  }));
  for (const [i, taskId] of ids.entries()) {
    const target = ids[i + 1];
    if (!target) continue;
    actions.push(
      { type: "task.setTitle", taskId, title: taskId },
      { ...insert, taskId },
      {
        type: "task.stage.addGate",
        taskId,
        stageId: "s",
        gate: {
          kind: "ledger",
          id: "dep",
          taskId: target,
          op: "task-terminal",
          acceptedStatuses: [i === ids.length - 2 ? "closed" : "completed"],
        },
      },
      { type: "task.activate", taskId },
    );
  }
  const ready = applyBatch(value(initial(generation)), {
    ...envelope,
    actions,
  });
  assert(ready.ok);
  const live = applyBatch(ready.state, {
    ...envelope,
    actor: worker,
    actions: ready.state.tasks.slice(0, -1).map((t, i) => ({
      type: "task.submission.propose",
      taskId: t.id,
      stageId: "s",
      expectedTaskRev: t.rev,
      artifactPath: `tasks/${t.id}/stages/s/sub-${ready.state.squad.rev + i + 1}`,
      artifactDigest: cid,
      summary: "",
    })),
  });
  assert(live.ok);
  const end = step(live.state, {
    type: "task.close",
    taskId: ids.at(-1)!,
    resolution: { kind: "obsolete" },
    reason: "release",
  });
  assert(
    end.tasks
      .slice(0, -1)
      .every(
        (t) =>
          t.status === "completed" &&
          t.updatedAtRev === end.squad.rev &&
          t.stages[0]?.consensusRev === end.squad.rev,
      ),
  );
  assert.deepEqual(value(decodeState(value(encodeState(end)))), end);

  let history = withGates([check]);
  for (let i = 0; i < 160; i++) {
    history = propose(history);
    history = step(
      history,
      {
        type: "task.submission.check",
        ...stage,
        submissionId: history.squad.rev,
        gateId: "ci",
        decision: "fail",
        reason: "failed",
      },
      { kind: "check" },
    );
  }
  const loaded = value(decodeState(value(encodeState(history))));
  assert.equal(loaded.tasks[0]?.stages[0]?.submissions.length, 160);
  assert.deepEqual(loaded, history);
});
