import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import "./fixtures/ipab-setup.mjs";
import {
  bindTaskParameters,
  describeCheckAdditions,
  effectiveChecks,
  proposalGatePlan,
  resolveCheckParameters,
} from "../src/check-contract.mjs";
import { collectObjectReferences } from "../src/archive-ledger.mjs";
import { reduceEvents, deriveStageStatus } from "../src/tower.mjs";
import { getLatestSeq, loadLedgerState, transact } from "../src/events.mjs";
import {
  activateTask,
  configureTower,
  createTask,
  importPreset,
  initProject,
  proposeStage,
  retryStage,
  setTaskDeps,
  setTower,
  setRoleModel,
  setWorkspace,
  updateStage,
} from "../src/operations.mjs";
import { stageBasis } from "../src/stage-basis.mjs";

const cid = "bafybeifbakf6zhj64jdcgz7ficc7tr4vkp6oxmfbkpvqkayeslrckhv4ue";
const resultCid = "bafybeifqrdta4bokft4qtecnftklt3mss7ufx3knmgxxuknzh5ledz3ml4";
const taskId = "1";
const stageId = "work";
const schema = {
  type: "object",
  additionalProperties: false,
  required: ["branch"],
  properties: { branch: { type: "string", minLength: 1 } },
};

test("combined parameter validation enforces cross-field constraints", () => {
  const constraints = {
    ...schema,
    properties: {
      ...schema.properties,
      release: { type: "string" },
      confirmation: { type: "boolean" },
    },
    dependentRequired: { release: ["confirmation"] },
  };
  const bind = { branch: { param: "/branch" }, release: { arg: "release" } };
  const instance = { bind, args: { release: "v1" } };
  assert.throws(
    () => resolveCheckParameters(instance, constraints, { branch: "main" }, {}),
    { code: "CHECK_PARAMS_INVALID" },
  );
  assert.deepEqual(
    resolveCheckParameters(
      {
        ...instance,
        bind: { ...bind, confirmation: { const: true } },
      },
      constraints,
      { branch: "main" },
      {},
    ),
    {
      branch: "main",
      release: "v1",
      confirmation: true,
    },
  );
});

test("live Check appends deduplicate receipts and preserve referenced slots through correction", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "sm-check-append-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const ledgerDir = join(root, "ledger");
  const home = join(root, "home");
  const adapter = join(root, "adapter.mjs");
  const evidence = join(root, "receipt.json");
  const cli = join(import.meta.dirname, "..", "bin", "silvermoon.mjs");
  await mkdir(home);
  await writeFile(
    join(home, "config.json"),
    JSON.stringify({
      adapters: {
        receipt: { executable: process.execPath, args: [adapter] },
      },
    }),
  );
  await writeFile(
    adapter,
    `
  import assert from "node:assert/strict";
  import { execFile, spawnSync } from "node:child_process";
  import { readFileSync, writeFileSync } from "node:fs";
  import { join } from "node:path";
  import { promisify } from "node:util";
  const packet = JSON.parse(readFileSync(0, "utf8"));
  const workerArgs = (...args) => [
    packet.cliPath, "worker", "--as", packet.role, "--ledger", packet.ledgerDir,
    ...args, "--task", packet.taskId, "--stage", packet.stageId, "--json",
  ];
  const worker = (...args) => spawnSync(process.execPath, workerArgs(...args), {
    encoding: "utf8", input: "Challenge the appended landing check.",
  });
  const result = (run) => {
    assert.equal(run.status, 0, run.stderr);
    return JSON.parse(run.stdout);
  };
  if (packet.stageId === "later") {
    result(worker("andon", "--check", "source:dev:worktree:check", "--reason=-"));
    process.exit(0);
  }
  if (packet.role === "arch") {
    const declaration = ${JSON.stringify(join(root, "review-checks.json"))};
    const item = { target: "later", slot: "review", key: "check", args: {} };
    writeFileSync(declaration, JSON.stringify([item, item]));
    const approval = result(worker("approve-stage", "--append-checks", declaration));
    assert.deepEqual(result(worker("approve-stage", "--append-checks", declaration)), approval);
    assert.equal(approval.proposalId, JSON.parse(readFileSync(${JSON.stringify(evidence)}, "utf8")).proposalId);
    process.exit(0);
  }
  if (packet.role === "pm") {
    result(worker("approve-stage"));
    process.exit(0);
  }
  const draft = result(worker("prepare-draft"));
  const declaration = join(draft.draftDir, "checks.json");
  writeFileSync(join(draft.deliverableDir, "index.md"), "Candidate.");
  const item = { target: "later", slot: "worktree", key: "check", args: {} };
  writeFileSync(declaration, JSON.stringify([item]));
  const args = ["propose-stage", "--from", draft.deliverableDir, "--append-checks", declaration];
  const submit = () => promisify(execFile)(process.execPath, workerArgs(...args));
  const [first, second] = await Promise.all([submit(), submit()]);
  const receipt = JSON.parse(first.stdout);
  assert.deepEqual(JSON.parse(second.stdout), receipt);
  assert.deepEqual(result(worker(...args)), receipt);
  writeFileSync(declaration, JSON.stringify([{ ...item, key: "different" }]));
  const mismatch = worker(...args);
  assert.notEqual(mismatch.status, 0);
  assert.match(mismatch.stderr, /CHECK_DISPATCH_CONSUMED/u);
  writeFileSync(${JSON.stringify(evidence)}, JSON.stringify(receipt));
  `,
  );
  await initProject({
    ledgerDir,
    slug: "append-check",
    goal: "Check receipt",
  });

  await importPreset({
    ledgerDir,
    presetRef: "software-dev",
    skillRoot: join(import.meta.dirname, ".."),
  });
  for (const role of ["dev", "arch", "pm"])
    await setRoleModel({ ledgerDir, harness: "receipt", role, model: "test" });
  const proposerSlot = {
    slot: "worktree",
    cid,
    bind: {
      remote: { const: "https://example.invalid/fixture" },
      branch: { const: "main" },
    },
  };
  const reviewSlot = {
    slot: "review",
    cid: "bafybeibh5ipjaii26n5s5p5dscwkxbarz3x47ra62ldgjmlhxoulglsspi",
    bind: {},
  };
  const staticCheck = { key: "static", cid: reviewSlot.cid, bind: {} };
  const { id } = await createTask({
    ledgerDir,
    title: "Append",
    activate: true,
    towerJson: {
      stages: [
        { id: "source", proposer: "dev", approvers: ["arch", "pm"] },
        {
          id: "later",
          proposer: "dev",
          approvers: [],
          checks: [staticCheck],
          checkSlots: [proposerSlot, reviewSlot],
        },
      ],
    },
  });
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !key.startsWith("SILVERMOON_"),
    ),
  );
  const run = () =>
    promisify(execFile)(
      process.execPath,
      [
        cli,
        "run",
        "--ledger",
        ledgerDir,
        "--adapter",
        "receipt",
        "--max-steps",
        "1",
        "--json",
      ],
      {
        env: { ...env, SILVERMOON_HOME: home },
        timeout: 60_000,
        windowsHide: true,
      },
    );
  const current = () => loadLedgerState(ledgerDir).tasks.get(id);
  const additions = (task) =>
    effectiveChecks(task, 1).filter(({ source }) => source);
  const updateSlots = (checkSlots) =>
    updateStage({
      ledgerDir,
      taskId: id,
      stageId: "later",
      patch: { checkSlots },
    });
  const assertFenced = async (checkSlots) => {
    const before = getLatestSeq(ledgerDir);
    await assert.rejects(updateSlots(checkSlots), {
      code: "CHECK_DANGLING_SLOT",
    });
    assert.equal(getLatestSeq(ledgerDir), before);
  };
  const rebound = {
    ...proposerSlot,
    bind: { ...proposerSlot.bind, branch: { const: "release" } },
  };
  await run();
  assert.equal(additions(current()).length, 0);
  await assertFenced([reviewSlot]);
  await assertFenced([rebound, reviewSlot]);
  await run();
  assert.equal(current().tower.stages[0].currentConsensusId, null);
  assert.equal(additions(current()).length, 0);
  await assertFenced([proposerSlot]);
  await run();
  const task = current();
  const [source] = task.tower.stages;
  const receipt = JSON.parse(await readFile(evidence, "utf8"));
  assert.equal(source.proposals.length, 1);
  assert.notEqual(source.currentConsensusId, receipt.proposalId);
  assert.equal(source.reviews.length, 2);
  assert.equal(source.currentConsensusId, source.reviews[1].seq);
  assert.deepEqual(
    additions(task).map(({ source }) => [
      source.role,
      source.proposalId,
      source.seq,
    ]),
    [
      ["dev", receipt.proposalId, receipt.proposalId],
      ["arch", receipt.proposalId, source.reviews[0].seq],
    ],
  );
  await run();
  const blocked = current();
  const [challenged, other] = additions(blocked);
  assert.equal(blocked.andon.kind, "challenged");
  assert.equal(blocked.andon.checkKey, challenged.key);
  const correction = {
    andonSeq: blocked.andon.seq,
    basisCid: blocked.andon.basisCid,
    gateDigest: proposalGatePlan(blocked, 1).gateDigest,
    key: challenged.key,
    sourceSeq: challenged.source.seq,
    remove: true,
    reason: "Discard the challenged landing Check.",
  };
  const correct = (checkCorrection) =>
    updateStage({
      ledgerDir,
      taskId: id,
      stageId: "later",
      patch: { checkCorrection },
    });
  const before = getLatestSeq(ledgerDir);
  for (const stale of [
    { andonSeq: correction.andonSeq - 1 },
    { gateDigest: "0".repeat(64) },
    { sourceSeq: other.source.seq },
  ]) {
    await assert.rejects(correct({ ...correction, ...stale }), {
      code: "CHECK_CORRECTION_CONFLICT",
    });
    assert.equal(getLatestSeq(ledgerDir), before);
  }
  await correct(correction);
  const corrected = current();
  const [upstream, target] = corrected.tower.stages;
  assert.equal(corrected.andon, undefined);
  assert.equal(upstream.currentConsensusId, source.currentConsensusId);
  assert.equal(
    target.contractRevision,
    blocked.tower.stages[1].contractRevision + 1,
  );
  assert.deepEqual(target.checks, [staticCheck]);
  assert.deepEqual(target.checkSlots, [proposerSlot, reviewSlot]);
  assert.deepEqual(additions(corrected), [other]);
  await retryStage({
    ledgerDir,
    taskId: id,
    stageId: "source",
    reason: "Discard source additions.",
  });
  await updateSlots([rebound]);
  assert.deepEqual(current().tower.stages[1].checkSlots, [rebound]);
});

test("preset business parameters are validated at task creation and first activation", async (t) => {
  const ledgerDir = await mkdtemp(join(tmpdir(), "sm-check-preset-"));
  t.after(() => rm(ledgerDir, { recursive: true, force: true }));
  await initProject({
    ledgerDir,
    slug: "preset-params",
    goal: "Frozen targets",
  });
  await importPreset({
    ledgerDir,
    presetRef: "software-dev",
    skillRoot: join(import.meta.dirname, ".."),
  });
  const task = (id) => loadLedgerState(ledgerDir).tasks.get(id);
  const params = {
    repo: "https://example.invalid/fixture",
    primaryBranch: "release",
  };
  const template = { ledgerDir, templateId: "gated-development" };
  const workspace = { mode: "none" };
  for (const invalid of [
    undefined,
    { repo: params.repo },
    { ...params, primaryBranch: 1 },
    { ...params, other: true },
  ])
    await assert.rejects(
      createTask({
        ...template,
        title: "Invalid development target",
        workspace,
        params: invalid,
      }),
      { code: "CHECK_PARAMS_INVALID" },
    );
  await assert.rejects(createTask({ ledgerDir, title: "Unbound", params }), {
    code: "CHECK_PARAMS_WITHOUT_TOWER",
  });
  const { id: dev } = await createTask({
    ledgerDir,
    title: "Development backlog",
  });
  await assert.rejects(activateTask({ ...template, taskId: dev, workspace }), {
    code: "CHECK_PARAMS_INVALID",
  });
  assert.equal(task(dev).status, "backlog");
  await activateTask({ ...template, taskId: dev, workspace, params });
  assert.deepEqual(task(dev).params, params);
  assert.equal(task(dev).status, "active");
  assert.equal(
    task(dev).tower.stages.find(({ stageId }) => stageId === "landing").checks
      .length,
    1,
  );

  const { id: research } = await createTask({
    ledgerDir,
    title: "Research",
    templateId: "research",
    activate: true,
  });
  assert.deepEqual(task(research).params, {});
  assert.equal(task(research).status, "active");
});

test("bound parameters survive compatible tower replacement and workspace rebind", async (t) => {
  const ledgerDir = await mkdtemp(join(tmpdir(), "sm-check-parameters-"));
  t.after(() => rm(ledgerDir, { recursive: true, force: true }));
  await initProject({
    ledgerDir,
    slug: "parameters",
    goal: "Frozen parameters",
  });
  await importPreset({
    ledgerDir,
    presetRef: "software-dev",
    skillRoot: join(import.meta.dirname, ".."),
  });
  const params = { branch: "main" };
  const towerJson = {
    parametersSchema: schema,
    stages: [{ id: "work", proposer: "dev" }],
  };
  const { id: taskId } = await createTask({
    ledgerDir,
    title: "Parameters",
    towerJson,
    params,
  });
  const id = { ledgerDir, taskId };
  const state = () => loadLedgerState(ledgerDir).tasks.get(taskId);
  const original = state();
  await assert.rejects(
    setTower({ ...id, towerJson, params: { branch: "override" } }),
    { code: "CHECK_PARAMS_FROZEN" },
  );
  await assert.rejects(
    setTower({
      ...id,
      towerJson: {
        ...towerJson,
        parametersSchema: {
          ...schema,
          properties: { branch: { type: "boolean" } },
        },
      },
    }),
    { code: "CHECK_PARAMS_INVALID" },
  );
  assert.equal(state().towerRevision, original.towerRevision);
  await setTower({
    ...id,
    towerJson: { ...towerJson, stages: [{ id: "research", proposer: "pm" }] },
  });
  await activateTask(id);
  await setWorkspace({ ...id, workspace: { mode: "dir", path: tmpdir() } });
  const updated = state();
  assert.deepEqual(updated.params, params);
  assert.equal(updated.paramsDigest, original.paramsDigest);
  assert.equal(updated.tower.stages[0].stageId, "research");
  assert.equal(updated.workspaceRevision, original.workspaceRevision + 1);
});

function ledger(approvers = []) {
  const events = [];
  function event(type, payload) {
    if (type.startsWith("stage.") && payload.basisCid === undefined) {
      payload = { ...payload, basisCid: stageBasis(state()._raw, task(), 0) };
    }
    if (type === "stage.proposed")
      payload = {
        proposer: "dev",
        contractRevision: 1,
        upstreamConsensusId: null,
        ...payload,
      };
    events.push({
      eventSchemaVersion: 2,
      type,
      payload,
      actor:
        type === "stage.proposed"
          ? "dev"
          : type === "stage.approved"
            ? payload.approver
            : "silvermoon",
      seq: events.length + 1,
      ts: "2026-01-01T00:00:00Z",
    });
    return events.at(-1).seq;
  }
  const state = () => reduceEvents(events);
  const task = () => state().tasks.get(taskId);
  event("task.created", {
    id: taskId,
    title: "gate",
    status: "active",
    params: { branch: "main" },
    towerSpec: {
      parametersSchema: schema,
      stages: [
        {
          id: stageId,
          proposer: "dev",
          deliverable: "work",
          approvers,
          checks: [{ key: "check", bind: {}, cid }],
        },
      ],
    },
  });
  const gatePlan = proposalGatePlan(task(), 0);
  const proposalId = event("stage.proposed", {
    taskId,
    stageId,
    artifactCid: cid,
    gatePlan,
  });
  const checks = {
    taskId,
    stageId,
    proposalId,
    basisCid: stageBasis(state()._raw, task(), 0),
    artifactCid: cid,
    upstreamConsensusId: null,
    contractRevision: task().tower.stages[0].contractRevision,
    approvalPolicyRevision: task().tower.stages[0].approvalPolicyRevision,
    workspaceRevision: task().workspaceRevision,
    paramsDigest: gatePlan.paramsDigest,
    gateDigest: gatePlan.gateDigest,
    attemptId: "attempt-1",
  };
  return { event, state, task, events, proposalId, checks };
}

test("formal Check replay rejects mismatched proposal and revision identities", () => {
  for (const field of [
    "artifactCid",
    "upstreamConsensusId",
    "contractRevision",
    "approvalPolicyRevision",
    "workspaceRevision",
    "paramsDigest",
  ]) {
    const fixture = ledger();
    fixture.event("check.started", {
      ...fixture.checks,
      owner: "runner",
      [field]: "wrong",
    });
    assert.throws(fixture.state, { code: "CHECK_EVENT_FENCE" });
  }
});

test("identical deliverables must pass again after reopening", () => {
  const { event, state, task, checks } = ledger();
  event("check.started", { ...checks, owner: "runner" });
  const recorded = event("check.recorded", {
    ...checks,
    key: "check",
    cid,
    ordinal: 0,
    resultCid,
    decision: "PASS",
    trustDigest: "a".repeat(64),
  });
  event("check.finished", {
    ...checks,
    decision: "PASS",
    results: [recorded],
  });
  event("stage.retried", {
    taskId,
    stageId,
    previousBasisCid: checks.basisCid,
    reason: "The environment changed.",
  });
  const next = event("stage.proposed", {
    taskId,
    stageId,
    artifactCid: cid,
    gatePlan: proposalGatePlan(task(), 0),
  });
  const stage = task().tower.stages[0];
  assert.equal(deriveStageStatus(task(), 0), "checking");
  assert.equal(stage.currentProposalId, next);
  assert.equal(stage.proposals[0].check.decision, "PASS");
  assert.equal(stage.proposals[1].check, undefined);
  event("check.started", { ...checks, owner: "runner" });
  assert.throws(state, { code: "CHECK_EVENT_FENCE" });
});

test("a correction replays only against the exact active block and gate plan", () => {
  for (const stale of [false, true]) {
    const { event, state, task, checks } = ledger();
    event("check.started", { ...checks, owner: "runner" });
    const andonSeq = event("check.finished", {
      ...checks,
      decision: "ERROR",
      reason: "CHECK_INTERRUPTED",
      results: [],
    });
    event("task.stage.updated", {
      taskId,
      stageId,
      reopen: true,
      stage: { checks: [] },
      checkCorrection: {
        key: "check",
        andonSeq: stale ? andonSeq - 1 : andonSeq,
        basisCid: checks.basisCid,
        gateDigest: checks.gateDigest,
        remove: true,
        reason: "Policy repaired.",
      },
    });
    if (stale) assert.throws(state, { code: "CHECK_CORRECTION_CONFLICT" });
    else {
      const repaired = task();
      assert.equal(repaired.andon, undefined);
      assert.equal(deriveStageStatus(repaired, 0), "pending");
      assert.equal(
        repaired.tower.stages[0].contractRevision,
        checks.contractRevision + 1,
      );
      assert.equal(
        repaired.tower.stages[0].proposals[0].check.decision,
        "ERROR",
      );
    }
  }
});

test("checked proposals cannot be approved early or auto-consense on submission", () => {
  const auto = ledger();
  assert.equal(deriveStageStatus(auto.task(), 0), "checking");
  assert.equal(auto.task().tower.stages[0].currentConsensusId, null);
  assert.deepEqual(auto.task().params, { branch: "main" });
  const review = ledger(["arch"]);
  review.event("stage.approved", {
    taskId,
    stageId,
    proposalId: review.proposalId,
    approver: "arch",
  });
  assert.throws(review.state, { code: "CHECK_GATE_PENDING" });
});

test("replacing a gated policy advances its dispatch epoch without removing the prior vote or result", () => {
  const { event, task, checks, proposalId } = ledger(["arch", "pm"]);
  event("check.started", { ...checks, owner: "runner" });
  const recorded = event("check.recorded", {
    ...checks,
    key: "check",
    cid,
    ordinal: 0,
    resultCid,
    decision: "PASS",
    trustDigest: "a".repeat(64),
  });
  event("check.finished", { ...checks, decision: "PASS", results: [recorded] });
  event("stage.approved", { taskId, stageId, proposalId, approver: "arch" });
  const before = task();
  event("task.stage.updated", {
    taskId,
    stageId,
    stage: { checks: [{ key: "replacement", cid, bind: {} }] },
  });
  const after = task();
  const [stage] = after.tower.stages;
  assert.equal(after.dispatchEpoch, before.dispatchEpoch + 1);
  assert.equal(stage.currentProposalId, null);
  assert.equal(stage.currentConsensusId, null);
  assert.equal(stage.reviews[0].proposalId, proposalId);
  assert.equal(stage.proposals[0].check.results[0].resultCid, resultCid);
});

test("only complete formal results establish gate consensus; archive records both objects", () => {
  const { event, state, task, events, checks } = ledger();
  event("check.started", { ...checks, owner: "runner" });
  const recorded = event("check.recorded", {
    ...checks,
    key: "check",
    cid,
    ordinal: 0,
    resultCid,
    decision: "PASS",
    trustDigest: "a".repeat(64),
  });
  const consensus = event("check.finished", {
    ...checks,
    decision: "PASS",
    results: [recorded],
  });
  assert.equal(task().tower.stages[0].currentConsensusId, consensus);
  assert.equal(
    state()._raw.consensusHistory.get(consensus).proposalId,
    checks.proposalId,
  );
  assert.deepEqual(
    [...collectObjectReferences(events).keys()].sort(),
    [cid, resultCid].sort(),
  );
});

test("formal auto-consensus releases whole-task chains and workspace invalidation fences milestone waiters", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "sm-check-wait-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const ledgerDir = join(root, "ledger");
  await initProject({ ledgerDir, slug: "wait", goal: "Release Check waits" });
  await importPreset({
    ledgerDir,
    presetRef: "software-dev",
    skillRoot: join(import.meta.dirname, ".."),
  });
  const draft = join(root, "evidence");
  await mkdir(draft);
  await writeFile(join(draft, "index.md"), "Candidate.");
  const deliverableCid =
    "bafybeibh5ipjaii26n5s5p5dscwkxbarz3x47ra62ldgjmlhxoulglsspi";
  const add = async (stages) =>
    (
      await createTask({
        ledgerDir,
        title: "Check milestone",
        activate: true,
        towerJson: { stages },
      })
    ).id;
  const submit = (taskId) =>
    proposeStage({ ledgerDir, taskId, stageId, role: "dev", fromDir: draft });
  const work = { id: stageId, proposer: "dev", approvers: [] };
  const producer = await add([
    {
      ...work,
      checks: [{ key: "deliverable", cid: deliverableCid, bind: {} }],
    },
  ]);
  const { proposalId } = await submit(producer);
  const dependent = async (target) => {
    const taskId = await add([work, { ...work, id: "optional" }]);
    await submit(taskId);
    await setTaskDeps({ ledgerDir, taskId, add: [target] });
    await configureTower({ ledgerDir, taskId, skip: ["optional"] });
    return taskId;
  };
  const first = await dependent(producer);
  const second = await dependent(first);
  const state = () => loadLedgerState(ledgerDir);
  for (const id of [producer, first, second])
    assert.equal(state().tasks.get(id).status, "active");
  await transact(ledgerDir, (st) => {
    const { workspaceRevision, tower } = st.tasks.get(producer);
    const stage = tower.stages[0];
    const proposal = stage.proposals[0];
    const identity = {
      taskId: producer,
      stageId,
      proposalId,
      basisCid: proposal.basisCid,
      artifactCid: proposal.artifactCid,
      upstreamConsensusId: null,
      contractRevision: stage.contractRevision,
      approvalPolicyRevision: stage.approvalPolicyRevision,
      workspaceRevision,
      paramsDigest: proposal.gatePlan.paramsDigest,
      gateDigest: proposal.gatePlan.gateDigest,
      attemptId: "fixture",
    };
    const check = (type, extra) => ({
      type,
      actor: "silvermoon",
      payload: { ...identity, ...extra },
    });
    return {
      events: [
        check("check.started", { owner: "fixture" }),
        check("check.recorded", {
          ordinal: 0,
          cid: deliverableCid,
          key: "deliverable",
          decision: "PASS",
          resultCid,
          trustDigest: "a".repeat(64),
        }),
        check("check.finished", {
          decision: "PASS",
          results: [st.latestSeq + 2],
        }),
      ],
    };
  });
  for (const id of [producer, first, second])
    assert.equal(state().tasks.get(id).status, "completed");

  const waiter = await add([work]);
  await setTaskDeps({
    ledgerDir,
    taskId: waiter,
    at: stageId,
    add: [`${producer}:${stageId}`],
  });
  const epoch = state().tasks.get(waiter).dispatchEpoch;
  await setWorkspace({
    ledgerDir,
    taskId: producer,
    workspace: { mode: "dir", path: root },
  });
  assert.equal(state().tasks.get(waiter).dispatchEpoch, epoch + 1);
  await assert.rejects(submit(waiter), { code: "DEPENDENCY_UNSATISFIED" });
});

test("a partial attempt cannot PASS and authorization loss blocks, not rejects", () => {
  const partial = ledger();
  partial.event("check.started", { ...partial.checks, owner: "runner" });
  partial.event("check.finished", {
    ...partial.checks,
    decision: "PASS",
    results: [],
  });
  assert.throws(partial.state, { code: "CHECK_EVENT_FENCE" });
  const review = ledger(["arch"]);
  review.event("check.started", { ...review.checks, owner: "runner" });
  const recorded = review.event("check.recorded", {
    ...review.checks,
    key: "check",
    cid,
    ordinal: 0,
    resultCid,
    decision: "PASS",
    trustDigest: "a".repeat(64),
  });
  const finishedSeq = review.event("check.finished", {
    ...review.checks,
    decision: "PASS",
    results: [recorded],
  });
  assert.equal(deriveStageStatus(review.task(), 0), "proposed");
  review.event("check.authorizationLost", {
    ...review.checks,
    finishedSeq,
    reason: "CHECK_TRUST_DRIFT",
  });
  assert.equal(deriveStageStatus(review.task(), 0), "blocked");
  assert.equal(review.task().andon.kind, "execution-error");
  assert.equal(review.task().tower.stages[0].currentConsensusId, null);
});

test("task parameters reject unknown or missing fields and additions follow consensus", () => {
  for (const params of [{}, { branch: 5 }, { branch: "main", stray: true }])
    assert.throws(
      () => bindTaskParameters({ parametersSchema: schema }, params),
      { code: "CHECK_PARAMS_INVALID" },
    );
  const item = {
    target: "later",
    slot: "candidate",
    key: "release",
    args: { sha: "abc" },
    cid,
  };
  const task = {
    tower: {
      stages: [
        {
          stageId: "early",
          currentProposalId: 3,
          currentConsensusId: null,
          approvers: ["arch"],
          proposals: [
            {
              proposalId: 3,
              proposer: "dev",
              seq: 3,
              appendChecks: [item, item],
            },
          ],
          reviews: [],
        },
        {
          stageId: "later",
          proposals: [],
          checkSlots: [
            { slot: "candidate", cid, bind: { sha: { arg: "sha" } } },
          ],
        },
      ],
    },
  };
  assert.deepEqual(effectiveChecks(task, 1), []);
  assert.equal(describeCheckAdditions(task, 1)[0].state, "pending");
  task.tower.stages[0].currentConsensusId = 4;
  assert.equal(effectiveChecks(task, 1).length, 1);
  assert.equal(effectiveChecks(task, 1)[0].source.consensusId, 4);
  task.tower.stages[1].proposals.push({
    proposalId: 5,
    gatePlan: { checks: effectiveChecks(task, 1) },
  });
  assert.deepEqual(describeCheckAdditions(task, 1)[0].targetProposalIds, [5]);
  assert.equal(describeCheckAdditions(task, 1)[0].state, "effective");
  task.tower.stages[0].currentConsensusId = null;
  task.tower.stages[0].currentProposalId = null;
  assert.deepEqual(effectiveChecks(task, 1), []);
  assert.equal(describeCheckAdditions(task, 1)[0].state, "historical");
});
