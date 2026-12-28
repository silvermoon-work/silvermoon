import assert from "node:assert/strict";
import { appendFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import "./fixtures/ipab-setup.mjs";
import { computeNextAction } from "../src/dual-loop.mjs";
import { startDispatch } from "../src/dispatch-launch.mjs";
import {
  getCurrentSegmentPath,
  loadLedgerState,
  readEvents,
  transact,
  writeSnapshot,
} from "../src/events.mjs";
import { initProject } from "../src/operations.mjs";
import {
  mechanicalHandoff,
  mechanicalIdentity,
  mechanicalMode,
} from "../src/proposer-state.mjs";
import { stageBasis } from "../src/stage-basis.mjs";
import {
  projectStatusGates,
  projectStatusTasks,
  replayStatusEvents,
} from "../src/status-view.mjs";
import { reduceEvents } from "../src/tower.mjs";
import { waitForSelection } from "../src/wait-event.mjs";

const cid = "bafybeifbakf6zhj64jdcgz7ficc7tr4vkp6oxmfbkpvqkayeslrckhv4ue";
const taskId = "1";
const stageId = "landing";
const mechanicalProposer = {
  cid,
  bind: {
    branch: { const: "main" },
    candidate: { input: "implementation" },
    remote: { const: "https://github.com/example/project.git" },
  },
};

const event = (type, payload, actor = "silvermoon") => ({
  type,
  actor,
  payload,
});
const diagnostic = {
  code: "merge-conflict",
  step: "prepare",
  observed: { candidate: "6".repeat(40), conflictCount: 2, writeState: "none" },
};

test("fallback adapters do not inherit mechanical target capabilities or credentials", async (t) => {
  const { ledger, refresh } = await setup(t);
  const { id } = refresh();
  const keys = [
    "SILVERMOON_PROPOSER_GITHUB_TOKEN",
    "SILVERMOON_PROPOSER_TARGETS",
  ];
  const original = keys.map((key) => process.env[key]);
  for (const key of keys) process.env[key] = "fixture-only";
  try {
    const result = await startDispatch(
      {
        executable: process.execPath,
        source: "custom",
        args: [
          "-e",
          `
        require("node:fs").readFileSync(0);
        const keys = ${JSON.stringify(keys)};
        process.exit(keys.some((key) => Object.hasOwn(process.env, key)) ? 1 : 0);
      `,
        ],
      },
      {
        ...id,
        taskId,
        stageId,
        ledgerDir: ledger,
        action: "propose",
        role: "dev",
        dispatchId: "dsp_27caa41a-ff08-448f-88b2-bcbbfea59724",
        eventWatermark: 1,
        inputs: [],
      },
      { paths: { configHome: { path: ledger } } },
    );
    assert.equal(result.error, null);
    assert.equal(result.status, 0);
  } finally {
    for (const [index, key] of keys.entries()) {
      if (original[index] === undefined) delete process.env[key];
      else process.env[key] = original[index];
    }
  }
});

async function setup(t, approvers = []) {
  const root = await mkdtemp(join(tmpdir(), "sm-proposer-state-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const ledger = join(root, "ledger");
  await initProject({
    ledgerDir: ledger,
    slug: "mechanical-tests",
    goal: "Mechanical tests",
  });
  const send = (...events) => transact(ledger, () => ({ events }));
  await send(
    event("task.created", {
      id: taskId,
      title: "Mechanical fixture",
      status: "active",
      dependencies: [],
      towerSpec: {
        stages: [
          {
            id: "implementation",
            deliverable: "implementation",
            proposer: "dev",
            approvers: [],
          },
          {
            id: stageId,
            deliverable: stageId,
            proposer: "dev",
            approvers,
            mechanicalProposer,
          },
        ],
      },
    }),
  );
  const read = () => loadLedgerState(ledger);
  const refresh = () => {
    const state = read();
    const task = state.tasks.get(taskId);
    return {
      task,
      stage: task.tower.stages[1],
      state,
      id: mechanicalIdentity(state._raw, task, 1),
    };
  };
  const implementation = refresh();
  await send(
    event(
      "stage.proposed",
      {
        taskId,
        stageId: "implementation",
        source: "llm",
        proposer: "dev",
        basisCid: stageBasis(implementation.state._raw, implementation.task, 0),
        contractRevision: 1,
        upstreamConsensusId: null,
        artifactCid: cid,
      },
      "dev",
    ),
  );
  return { ledger, send, refresh };
}

test("first mechanical attempt is model-free, fenced against concurrent writers and atomically proposed", async (t) => {
  const { ledger, send, refresh } = await setup(t, ["user"]);
  const start = refresh();
  const { parallelizable } = await computeNextAction(start.state, {
    ledgerDir: ledger,
    adapter: "copilot",
  });
  assert.equal(parallelizable[0].action, "mechanical-propose");
  assert.equal(parallelizable[0].mode, "execute");
  assert.equal(parallelizable[0].model, undefined);
  const attempts = await Promise.allSettled([
    send(event("mechanical.started", start.id)),
    send(event("mechanical.started", start.id)),
  ]);
  assert.equal(
    attempts.filter(({ status }) => status === "fulfilled").length,
    1,
  );
  assert.equal(
    attempts.find(({ status }) => status === "rejected").reason.code,
    "MECHANICAL_EVENT",
  );
  const begin = attempts.find(({ status }) => status === "fulfilled").value
    .events[0];
  assert.equal(
    mechanicalMode(refresh().task, refresh().stage, start.id.basisCid),
    "observe",
  );
  const wait = (afterSeq) =>
    waitForSelection(ledger, {
      adapter: "copilot",
      afterSeq,
      focus: {},
      on: ["task-change", "need-user"],
      timeoutMs: 100,
    });
  const running = (await wait(begin.seq - 1)).tasks[0];
  assert.deepEqual(running.changes, ["mechanical"]);
  assert.equal(running.basisCid, start.id.basisCid);
  assert.deepEqual(running.mechanical, {
    state: "running",
    attemptSeq: begin.seq,
  });
  assert.equal(running.proposalSource, null);
  const proposal = { ...start.id, artifactCid: cid, proposer: "dev" };
  await assert.rejects(
    send(event("stage.proposed", { ...proposal, source: "llm" }, "dev")),
    {
      code: "MECHANICAL_EVENT",
    },
  );
  const mechanical = {
    ...proposal,
    source: "mechanical",
    summary: "Verified landing",
    attemptSeq: begin.seq,
    authorizationDigest: "7".repeat(64),
  };
  await assert.rejects(send(event("stage.proposed", mechanical, "dev")), {
    code: "MECHANICAL_EVENT",
  });
  const result = await send(event("stage.proposed", mechanical));
  assert.equal(refresh().stage.currentConsensusId, null);
  assert.equal(
    refresh().task.mechanicalAttempts[start.id.basisCid].proposalId,
    result.events[0].seq,
  );
  const rejection = await send(
    event("stage.rejected", {
      taskId,
      stageId,
      basisCid: start.id.basisCid,
      proposalId: result.events[0].seq,
      approver: "user",
      reason: "Rework with judgment",
    }),
  );
  assert.deepEqual(
    mechanicalHandoff(refresh().task, refresh().stage, start.id.basisCid),
    {
      attemptSeq: begin.seq,
      code: "proposal-returned",
      proposalId: result.events[0].seq,
    },
  );
  assert.equal(
    mechanicalMode(refresh().task, refresh().stage, start.id.basisCid),
    null,
  );
  const batch = await wait(begin.seq);
  assert.ok(
    batch.gates.every(({ reason }) => reason !== "user-approval"),
    "approval gate was cleared in the same scan",
  );
  assert.equal(batch.tasks[0].mechanical.state, "fallback");
  assert.equal(batch.tasks[0].proposalSource, "mechanical");
  const llm = await send(
    event(
      "stage.proposed",
      {
        taskId,
        stageId,
        basisCid: start.id.basisCid,
        contractRevision: start.id.contractRevision,
        upstreamConsensusId: start.id.upstreamConsensusId,
        proposer: "dev",
        artifactCid: cid,
        source: "llm",
        attemptSeq: begin.seq,
      },
      "dev",
    ),
  );
  const pending = await wait(rejection.events[0].seq);
  assert.equal(pending.tasks[0].mechanical.state, "fallback");
  assert.equal(pending.tasks[0].proposalSource, "llm");
  await send(
    event("stage.approved", {
      taskId,
      stageId,
      basisCid: start.id.basisCid,
      proposalId: llm.events[0].seq,
      approver: "user",
      confirmation: "Confirmed",
    }),
  );
  const approved = await wait(llm.events[0].seq);
  assert.equal(approved.tasks[0].mechanical.state, "fallback");
  assert.equal(approved.tasks[0].proposalSource, "llm");
  assert.deepEqual(
    refresh().stage.proposals.map(({ source }) => source),
    ["mechanical", "llm"],
  );
  const rawEvents = readEvents(ledger);
  assert.equal(
    rawEvents.findIndex(({ type }) => type === "mechanical.enabled") + 1,
    rawEvents.findIndex(({ type }) => type === "task.created"),
  );
  assert.throws(
    () =>
      reduceEvents(
        rawEvents.filter(({ type }) => type !== "mechanical.enabled"),
      ),
    {
      code: "MECHANICAL_FORMAT",
    },
  );
  writeSnapshot(ledger, refresh().state._raw);
  assert.deepEqual(
    loadLedgerState(ledger).tasks,
    loadLedgerState(ledger, { useSnapshot: false }).tasks,
  );
});

for (const mutation of ["update", "insert", "skip"]) {
  test(`invalid mechanical predecessor via ${mutation} fails trial and full/incremental replay`, async (t) => {
    const { ledger, send } = await setup(t);
    const inserted = {
      taskId,
      index: 1,
      stage: {
        id: "intermediate",
        deliverable: "intermediate",
        proposer: "dev",
        approvers: [],
      },
    };
    if (mutation === "update") {
      await send(
        event("task.stage.updated", {
          taskId,
          stageId,
          stage: { mechanicalProposer: null },
        }),
      );
      await send(event("task.stage.inserted", inserted));
    }
    const bad =
      mutation === "update"
        ? event("task.stage.updated", {
            taskId,
            stageId,
            stage: { mechanicalProposer },
          })
        : mutation === "insert"
          ? event("task.stage.inserted", inserted)
          : event("task.tower.configured", {
              taskId,
              skip: ["implementation"],
            });
    const state = loadLedgerState(ledger);
    const events = readEvents(ledger);
    writeSnapshot(ledger, state._raw);
    const code = { code: "PROPOSER_BIND_PREDECESSOR" };
    await assert.rejects(send(bad), code);
    assert.deepEqual(readEvents(ledger), events);
    const corrupt = { ...events.at(-1), ...bad, seq: state.latestSeq + 1 };
    assert.throws(() => reduceEvents([...events, corrupt]), code);
    await appendFile(
      getCurrentSegmentPath(ledger),
      `${JSON.stringify(corrupt)}\n`,
    );
    assert.throws(() => loadLedgerState(ledger), code);
    assert.throws(() => loadLedgerState(ledger, { useSnapshot: false }), code);
  });
}

test("fallback diagnostics are bounded; A→B→A revalidates without reviving the handoff", async (t) => {
  const { ledger, send, refresh } = await setup(t);
  const a = refresh().id;
  const started = (await send(event("mechanical.started", a))).events[0];
  const finished = {
    ...a,
    attemptSeq: started.seq,
    outcome: "fallback",
    code: diagnostic.code,
    diagnostic,
  };
  await assert.rejects(
    send(
      event("mechanical.finished", {
        ...finished,
        diagnostic: { ...diagnostic, observed: { stderr: "PRIVATE-SENTINEL" } },
      }),
    ),
    { code: "MECHANICAL_EVENT" },
  );
  await send(event("mechanical.finished", finished));
  await assert.rejects(send(event("mechanical.finished", finished)), {
    code: "MECHANICAL_EVENT",
  });
  assert.deepEqual(
    mechanicalHandoff(refresh().task, refresh().stage, a.basisCid)?.diagnostic,
    diagnostic,
  );
  assert.equal(refresh().task.dispatchFailure, undefined);
  const directive = (
    await send(
      event("directive.added", {
        scope: "task",
        taskId,
        text: "PRIVATE-SENTINEL",
      }),
    )
  ).events[0].seq;
  const b = refresh().id;
  assert.notEqual(b.basisCid, a.basisCid);
  assert.equal(
    mechanicalMode(refresh().task, refresh().stage, b.basisCid),
    "execute",
  );
  await send(
    event("directive.retired", { id: `dir-${directive}`, addedSeq: directive }),
  );
  const again = refresh();
  assert.equal(again.id.basisCid, a.basisCid);
  assert.equal(
    mechanicalMode(again.task, again.stage, a.basisCid),
    "revalidate",
  );
  assert.equal(mechanicalHandoff(again.task, again.stage, a.basisCid), null);
  await send(
    event("mechanical.revalidated", {
      ...again.id,
      attemptSeq: started.seq,
      outcome: "blocked",
      code: "authorization-denied",
    }),
  );
  const replay = replayStatusEvents(readEvents(ledger));
  const projection = {
    ...projectStatusTasks(replay.raw, replay.completed),
    ...projectStatusGates(replay.raw, "copilot"),
    history: replay.summaries,
  };
  assert.equal(projection.needUserItems[0].kind, "mechanical-governance");
  assert.equal(projection.tasks[0].stages[1].mechanical.state, "blocked");
  assert.doesNotMatch(
    JSON.stringify(projection),
    /PRIVATE-SENTINEL|conflictCount|66666666/,
  );
  await send(
    event("stage.retried", {
      taskId,
      stageId,
      previousBasisCid: a.basisCid,
      reason: "Fixed external policy",
    }),
  );
  const after = refresh();
  assert.notEqual(after.id.basisCid, a.basisCid);
  assert.equal(
    mechanicalMode(after.task, after.stage, after.id.basisCid),
    "execute",
  );
  assert.equal(after.task.andon, undefined);
});

test("new upstream consensus with the same artifact rejects a late result and grants a fresh first attempt", async (t) => {
  const { send, refresh } = await setup(t);
  const old = refresh();
  const started = (await send(event("mechanical.started", old.id))).events[0];
  const upstreamBasis = stageBasis(old.state._raw, old.task, 0);
  await send(
    event("stage.retried", {
      taskId,
      stageId: "implementation",
      previousBasisCid: upstreamBasis,
      reason: "Reconfirm the same candidate",
    }),
  );
  const next = refresh();
  await send(
    event(
      "stage.proposed",
      {
        taskId,
        stageId: "implementation",
        source: "llm",
        proposer: "dev",
        basisCid: stageBasis(next.state._raw, next.task, 0),
        contractRevision: 1,
        upstreamConsensusId: null,
        artifactCid: cid,
      },
      "dev",
    ),
  );
  const current = refresh();
  assert.notEqual(current.id.upstreamConsensusId, old.id.upstreamConsensusId);
  assert.notEqual(current.id.basisCid, old.id.basisCid);
  assert.deepEqual(
    current.task.tower.stages[0].proposals.map(
      ({ artifactCid }) => artifactCid,
    ),
    [cid, cid],
  );
  await send(event("mechanical.started", current.id));
  await assert.rejects(
    send(
      event("mechanical.finished", {
        ...old.id,
        attemptSeq: started.seq,
        outcome: "fallback",
        code: diagnostic.code,
        diagnostic,
      }),
    ),
    { code: "MECHANICAL_STALE" },
  );
  assert.equal(
    mechanicalMode(refresh().task, refresh().stage, current.id.basisCid),
    "observe",
  );
  assert.equal(
    mechanicalHandoff(refresh().task, refresh().stage, current.id.basisCid),
    null,
  );
});
