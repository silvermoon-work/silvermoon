import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  addDirective,
  applyEventToRawState,
  approveStage,
  commitContextFromDraft,
  composeDispatchPrompt,
  computeNextAction,
  configureTower,
  createTask,
  deactivateTask,
  deserializeRawState,
  getDirectiveDispatchState,
  getPendingDirectives,
  importPreset,
  initProject,
  insertStage,
  isStageConsensusValid,
  loadLedgerState,
  prepareDraftDir,
  proposeStage,
  readEvents,
  rejectStage,
  retireDirective,
  serializeRawState,
  setRoleModel,
  setStageApprovers,
  setWorkspace,
  updateStage,
} from "../lib/core.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const skillRoot = resolve(__dirname, "..");
const tmpRoot = join(skillRoot, ".test-tmp", `ci-${process.pid}-${Date.now()}`);
mkdirSync(tmpRoot, { recursive: true });

after(() => {
  rmSync(tmpRoot, { recursive: true, force: true });
});

function makeDraft(dir, text) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.md"), `# Deliverable\n\n${text}\n`, "utf8");
  return dir;
}

it("keeps all active directives visible across rework with per-task and per-role acknowledgments", async () => {
  const ledgerDir = join(tmpRoot, "active-directives");
  await initProject({ ledgerDir, slug: "active-directives" });
  await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
  await setRoleModel({
    ledgerDir,
    harness: "copilot",
    role: "pm",
    model: "test",
  });
  await setRoleModel({
    ledgerDir,
    harness: "copilot",
    role: "qa",
    model: "test",
  });
  const task = await createTask({
    ledgerDir,
    title: "Rework me",
    activate: true,
    towerJson: {
      stages: [
        {
          id: "draft",
          deliverable: "01-draft",
          proposer: "pm",
          approvers: ["qa"],
        },
      ],
    },
  });
  const other = await createTask({ ledgerDir, title: "Unrelated" });
  const dispatch = async () =>
    (
      await computeNextAction(loadLedgerState(ledgerDir), {
        ledgerDir,
        skillRoot,
        adapter: "copilot",
        maxRejections: 4,
      })
    ).parallelizable[0];
  const project = await addDirective({
    ledgerDir,
    scope: "project",
    text: "Shared rule\nSecond line",
  });
  const write = (from, options = {}) =>
    proposeStage({
      ledgerDir,
      role: "pm",
      taskId: task.id,
      stageId: "draft",
      fromDir: makeDraft(join(tmpRoot, from), from),
      ...options,
    });
  const p1 = await write("active-p1", {
    ackDirectiveSeq: (await dispatch()).directiveWatermarkSeq,
  });
  const scoped = await addDirective({
    ledgerDir,
    taskId: task.id,
    text: "Task rule",
  });
  const directed = await addDirective({
    ledgerDir,
    taskId: task.id,
    role: "qa",
    text: "QA rule",
  });
  await addDirective({ ledgerDir, taskId: other.id, text: "Other task rule" });
  assert.equal(
    loadLedgerState(ledgerDir).tasks.get(task.id).tower.stages[0]
      .currentProposalId,
    null,
  );
  const updated = await write("active-updated");
  const review = await dispatch();
  assert.deepEqual(
    review.activeDirectives.map(({ seq, acknowledged }) => [seq, acknowledged]),
    [
      [project.seq, false],
      [scoped.seq, false],
      [directed.seq, false],
    ],
  );
  assert.match(composeDispatchPrompt(review), /scope=task role=qa: QA rule/);
  const reject = (proposalId, options = {}) =>
    rejectStage({
      ledgerDir,
      actor: "qa",
      approver: "qa",
      taskId: task.id,
      stageId: "draft",
      proposalId,
      reason: "Revise example",
      ...options,
    });
  await assert.rejects(() => reject(p1.proposalId));
  await reject(updated.proposalId);
  const mixed = await dispatch();
  assert.deepEqual(
    mixed.activeDirectives.map(({ seq, acknowledged }) => [seq, acknowledged]),
    [
      [project.seq, true],
      [scoped.seq, false],
    ],
  );
  assert.deepEqual(
    mixed.pendingDirectives.map((d) => d.seq),
    [scoped.seq],
  );
  assert.equal("acknowledged" in mixed.pendingDirectives[0], false);
  assert.equal(mixed.directiveWatermarkSeq, scoped.seq);
  const prompt = composeDispatchPrompt(mixed);
  assert.ok(
    prompt.includes(
      `[ACTIVE] seq=${project.seq} ${project.id} scope=project: Shared rule\nSecond line`,
    ),
  );
  assert.ok(
    prompt.includes(
      `[NEW] seq=${scoped.seq} ${scoped.id} scope=task: Task rule`,
    ),
  );
  assert.doesNotMatch(prompt, /QA rule|Other task rule/);
  const state = loadLedgerState(ledgerDir);
  const crossTask = getDirectiveDispatchState(state, other.id, "pm");
  assert.deepEqual(
    crossTask.activeDirectives.map(({ text, acknowledged }) => [
      text,
      acknowledged,
    ]),
    [
      ["Shared rule\nSecond line", false],
      ["Other task rule", false],
    ],
  );
  assert.deepEqual(
    getDirectiveDispatchState(state, other.id, "qa").pendingDirectives,
    crossTask.pendingDirectives,
  );
  const p2 = await write("active-p2", {
    ackDirectiveSeq: mixed.directiveWatermarkSeq,
  });
  await reject(p2.proposalId);
  const rework = await dispatch();
  assert.ok(rework.activeDirectives.every((d) => d.acknowledged));
  assert.equal(rework.activeDirectives.length, 2);
  assert.deepEqual(rework.pendingDirectives, []);
  assert.equal(
    existsSync(join(ledgerDir, "tasks", task.id, "context", "pm.md")),
    false,
  );

  await retireDirective({ ledgerDir, id: scoped.id });
  await assert.rejects(
    () => write("active-stale", { dispatchPreconditions: rework }),
    { code: "STALE_DISPATCH" },
  );
  const p3 = await write("active-p3", {
    ackDirectiveSeq: (await dispatch()).directiveWatermarkSeq,
  });
  await reject(p3.proposalId);
  const retired = await dispatch();
  assert.deepEqual(
    retired.activeDirectives.map((d) => d.id),
    [project.id],
  );
  assert.equal(retired.directiveWatermarkSeq, scoped.seq);
  assert.match(
    composeDispatchPrompt(retired),
    new RegExp(`--ack-directives ${scoped.seq}\\b`),
  );
  await retireDirective({ ledgerDir, id: project.id });
  const empty = await dispatch();
  assert.deepEqual(empty.activeDirectives, []);
  assert.deepEqual(empty.pendingDirectives, []);
  assert.equal(empty.directiveWatermarkSeq, scoped.seq);
  assert.doesNotMatch(composeDispatchPrompt(empty), /## 3\./);
  const legacy = { ...mixed };
  delete legacy.activeDirectives;
  assert.match(composeDispatchPrompt(legacy), /Task rule/);
  assert.doesNotMatch(
    composeDispatchPrompt({ ...legacy, activeDirectives: [] }),
    /Task rule/,
  );
});

it("retirement is atomic and strictly replayed over both old snapshots and the full ledger", async () => {
  const ledgerDir = join(tmpRoot, "retirement-replay");
  await initProject({ ledgerDir, slug: "retirement-replay" });
  await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
  const original = await addDirective({
    ledgerDir,
    scope: "project",
    text: "Old rule",
  });
  const targeted = await addDirective({
    ledgerDir,
    scope: "project",
    role: "pm",
    text: "Role rule",
  });
  const old = serializeRawState(loadLedgerState(ledgerDir)._raw);
  const fromOld = () => deserializeRawState(old);
  assert.deepEqual(
    getDirectiveDispatchState(fromOld(), "1", "qa").activeDirectives.map(
      (d) => d.id,
    ),
    [original.id],
  );
  assert.equal(
    getDirectiveDispatchState(fromOld(), "1", "arch").directiveWatermarkSeq,
    original.seq,
  );
  const results = await Promise.allSettled([
    retireDirective({ ledgerDir, id: original.id }),
    retireDirective({ ledgerDir, id: original.id }),
  ]);
  assert.equal(
    results.filter((result) => result.status === "fulfilled").length,
    1,
  );
  assert.equal(
    results.find((result) => result.status === "rejected").reason.code,
    "DIRECTIVE_ALREADY_RETIRED",
  );
  const events = readEvents(ledgerDir);
  const [event] = events.filter((ev) => ev.type === "directive.retired");
  assert.equal(events.at(-1), event);
  const raw = fromOld();
  applyEventToRawState(raw, event);
  assert.deepEqual(raw.directives, loadLedgerState(ledgerDir)._raw.directives);
  assert.equal(raw.directives.get(original.id).retiredSeq, event.seq);
  assert.equal(raw.directives.get(original.id).text, "Old rule");
  assert.deepEqual(raw.directiveWatermarks, fromOld().directiveWatermarks);
  assert.deepEqual(
    getDirectiveDispatchState(raw, "1", "qa").activeDirectives,
    [],
  );
  for (const bad of [
    { ...event, actor: "pm" },
    { ...event, seq: original.seq },
    { ...event, payload: { id: "dir-999", addedSeq: 999 } },
    { ...event, payload: { ...event.payload, addedSeq: original.seq + 1 } },
    { ...event, payload: { id: targeted.id, addedSeq: targeted.seq } },
  ])
    assert.throws(() => applyEventToRawState(fromOld(), bad));
  assert.throws(
    () => applyEventToRawState(raw, { ...event, seq: event.seq + 1 }),
    { code: "DIRECTIVE_ALREADY_RETIRED" },
  );
});

describe("Phase 4.2 — Consensus Identity, Approver Policy, Stale Dispatch & Context CAS", () => {
  it("never resurrects old approvals when re-proposing the exact same CID after update-stage --reopen", async () => {
    const ledgerDir = join(tmpRoot, "ledger-reopen-cid");
    await initProject({ ledgerDir, slug: "reopen-cid", goal: "test" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });

    const t = await createTask({
      ledgerDir,
      title: "Feature A",
      towerJson: {
        stages: [
          {
            id: "s1",
            label: "S1",
            deliverable: "01-s1",
            proposer: "pm",
            approvers: ["arch"],
          },
          {
            id: "s2",
            label: "S2",
            deliverable: "02-s2",
            proposer: "dev",
            approvers: ["arch"],
          },
        ],
      },
      activate: true,
    });

    const sameDraft = makeDraft(join(tmpRoot, "same-cid"), "Identical bytes");
    const p1 = await proposeStage({
      ledgerDir,
      role: "pm",
      taskId: t.id,
      stageId: "s1",
      fromDir: sameDraft,
    });
    const a1 = await approveStage({
      ledgerDir,
      actor: "arch",
      approver: "arch",
      taskId: t.id,
      stageId: "s1",
      proposalId: p1.proposalId,
    });
    assert.ok(a1.currentConsensusId !== null);

    // Update s1 contract with --reopen
    const upd = await updateStage({
      ledgerDir,
      taskId: t.id,
      stageId: "s1",
      patch: { propose: { instructions: "Updated contract v2" } },
      reopen: true,
    });
    assert.equal(upd.contractRevision, 2);

    // Re-propose EXACT same draft (identical artifactCid)
    const p2 = await proposeStage({
      ledgerDir,
      role: "pm",
      taskId: t.id,
      stageId: "s1",
      fromDir: sameDraft,
    });
    assert.equal(p2.artifactCid, p1.artifactCid);
    assert.notEqual(p2.proposalId, p1.proposalId);
    assert.equal(
      p2.currentConsensusId,
      null,
      "Old approval MUST NOT resurrect on identical CID",
    );

    const st = loadLedgerState(ledgerDir);
    assert.equal(isStageConsensusValid(st.tasks.get(t.id), 0), false);
  });

  it("irreversibly invalidates downstream consensus on insert-stage then skip", async () => {
    const ledgerDir = join(tmpRoot, "ledger-insert-skip");
    await initProject({ ledgerDir, slug: "insert-skip", goal: "test" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });

    const t = await createTask({
      ledgerDir,
      title: "Feature B",
      towerJson: {
        stages: [
          {
            id: "s1",
            label: "S1",
            deliverable: "01-s1",
            proposer: "pm",
            approvers: [],
          },
          {
            id: "s2",
            label: "S2",
            deliverable: "02-s2",
            proposer: "dev",
            approvers: [],
          },
        ],
      },
      activate: true,
    });

    await proposeStage({
      ledgerDir,
      role: "pm",
      taskId: t.id,
      stageId: "s1",
      fromDir: makeDraft(join(tmpRoot, "is1"), "s1"),
    });
    await proposeStage({
      ledgerDir,
      role: "dev",
      taskId: t.id,
      stageId: "s2",
      fromDir: makeDraft(join(tmpRoot, "is2"), "s2"),
    });

    let st = loadLedgerState(ledgerDir);
    assert.equal(st.tasks.get(t.id).status, "completed");

    // Insert new stage between s1 and s2 with --reopen
    await insertStage({
      ledgerDir,
      taskId: t.id,
      beforeStageId: "s2",
      stageSpec: {
        id: "mid",
        label: "Mid",
        deliverable: "01b-mid",
        proposer: "arch",
        approvers: [],
      },
      reopen: true,
    });
    // Now skip "mid"
    await configureTower({ ledgerDir, taskId: t.id, skip: ["mid"] });

    st = loadLedgerState(ledgerDir);
    const task = st.tasks.get(t.id);
    const s2 = task.tower.stages.find((s) => s.stageId === "s2");
    assert.equal(
      s2.currentProposalId,
      null,
      "Downstream s2 proposal must stay cleared",
    );
    assert.equal(
      s2.currentConsensusId,
      null,
      "Downstream s2 consensus must NEVER resurrect",
    );
    assert.equal(task.status, "active");
  });

  it("never reuses old consensusId when approvers are added or reduced", async () => {
    const ledgerDir = join(tmpRoot, "ledger-approvers");
    await initProject({ ledgerDir, slug: "approvers", goal: "test" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });

    const t = await createTask({
      ledgerDir,
      title: "Approver Policy",
      towerJson: {
        stages: [
          {
            id: "s1",
            label: "S1",
            deliverable: "01-s1",
            proposer: "pm",
            approvers: ["arch", "qa"],
          },
          {
            id: "s2",
            label: "S2",
            deliverable: "02-s2",
            proposer: "dev",
            approvers: [],
          },
        ],
      },
      activate: true,
    });

    const p1 = await proposeStage({
      ledgerDir,
      role: "pm",
      taskId: t.id,
      stageId: "s1",
      fromDir: makeDraft(join(tmpRoot, "ap1"), "s1"),
    });
    await approveStage({
      ledgerDir,
      actor: "arch",
      approver: "arch",
      taskId: t.id,
      stageId: "s1",
      proposalId: p1.proposalId,
    });
    const c1 = await approveStage({
      ledgerDir,
      actor: "qa",
      approver: "qa",
      taskId: t.id,
      stageId: "s1",
      proposalId: p1.proposalId,
    });
    const oldConsensusId = c1.currentConsensusId;
    assert.ok(oldConsensusId !== null);

    // Propose s2 so s2 reaches consensus too
    await proposeStage({
      ledgerDir,
      role: "dev",
      taskId: t.id,
      stageId: "s2",
      fromDir: makeDraft(join(tmpRoot, "ap2"), "s2"),
    });
    assert.equal(
      loadLedgerState(ledgerDir).tasks.get(t.id).status,
      "completed",
    );

    // 1. Reduce approvers from ["arch", "qa"] -> ["arch"] (remaining approver already approved p1)
    const reduced = await setStageApprovers({
      ledgerDir,
      taskId: t.id,
      stageId: "s1",
      approvers: ["arch"],
      reopen: true,
    });
    assert.equal(reduced.currentConsensusId, null);

    // Downstream s2 MUST be invalidated!
    let st = loadLedgerState(ledgerDir);
    assert.equal(st.tasks.get(t.id).tower.stages[1].currentConsensusId, null);

    // 2. Add unapproved approver "dev" -> clears consensusId
    const expanded = await setStageApprovers({
      ledgerDir,
      taskId: t.id,
      stageId: "s1",
      approvers: ["arch", "dev"],
    });
    assert.equal(expanded.currentConsensusId, null);

    const p2 = await proposeStage({
      ledgerDir,
      role: "pm",
      taskId: t.id,
      stageId: "s1",
      fromDir: makeDraft(join(tmpRoot, "ap1"), "s1"),
    });
    assert.equal(p2.artifactCid, p1.artifactCid);
    assert.notEqual(p2.proposalId, p1.proposalId);
    const preliminary = await approveStage({
      ledgerDir,
      actor: "dev",
      approver: "dev",
      taskId: t.id,
      stageId: "s1",
      proposalId: p2.proposalId,
    });
    assert.equal(preliminary.currentConsensusId, null);
    const c2 = await approveStage({
      ledgerDir,
      actor: "arch",
      approver: "arch",
      taskId: t.id,
      stageId: "s1",
      proposalId: p2.proposalId,
    });
    assert.equal(c2.currentConsensusId, c2.seq);
    assert.notEqual(c2.currentConsensusId, oldConsensusId);
  });

  it("rejects stale in-flight dispatches with STALE_DISPATCH and preserves draftDir", async () => {
    const ledgerDir = join(tmpRoot, "ledger-stale");
    await initProject({ ledgerDir, slug: "stale", goal: "test" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
    await setRoleModel({
      ledgerDir,
      harness: "copilot",
      role: "pm",
      model: "m1",
    });

    const t = await createTask({
      ledgerDir,
      title: "Stale Test",
      towerJson: {
        stages: [
          {
            id: "s1",
            label: "S1",
            deliverable: "01-s1",
            proposer: "pm",
            approvers: ["arch"],
          },
        ],
      },
      activate: true,
    });

    const state1 = loadLedgerState(ledgerDir);
    const next1 = await computeNextAction(state1, {
      ledgerDir,
      adapter: "copilot",
      skillRoot,
    });
    assert.equal(next1.kind, "dispatch");
    const pkt = next1.parallelizable[0];

    const draftDir = makeDraft(join(tmpRoot, "stale-draft"), "Important draft");

    // Mutate workspace (bumps workspaceRevision)
    await setWorkspace({
      ledgerDir,
      taskId: t.id,
      workspace: { mode: "dir", path: tmpRoot },
    });

    await assert.rejects(
      () =>
        proposeStage({
          ledgerDir,
          role: "pm",
          taskId: t.id,
          stageId: "s1",
          fromDir: draftDir,
          dispatchPreconditions: pkt,
        }),
      (err) => err.code === "STALE_DISPATCH",
    );
    assert.ok(
      existsSync(join(draftDir, "index.md")),
      "Draft must be preserved on STALE_DISPATCH",
    );

    // Also test new directive arriving after dispatch
    const state2 = loadLedgerState(ledgerDir);
    const pkt2 = (
      await computeNextAction(state2, {
        ledgerDir,
        adapter: "copilot",
        skillRoot,
      })
    ).parallelizable[0];
    await addDirective({
      ledgerDir,
      scope: "task",
      taskId: t.id,
      role: "pm",
      text: "New requirement!",
    });
    await assert.rejects(
      () =>
        proposeStage({
          ledgerDir,
          role: "pm",
          taskId: t.id,
          stageId: "s1",
          fromDir: draftDir,
          dispatchPreconditions: pkt2,
        }),
      (err) => err.code === "STALE_DISPATCH",
    );

    // Also test deactivate-task bumping dispatchEpoch & preserving dependsOn
    const tDep = await createTask({
      ledgerDir,
      title: "Dependent",
      dependsOn: [t.id],
      towerJson: {
        stages: [
          {
            id: "s1",
            label: "S1",
            deliverable: "01-s1",
            proposer: "pm",
            approvers: [],
          },
        ],
      },
      activate: true,
    });
    const deact = await deactivateTask({ ledgerDir, taskId: tDep.id });
    assert.deepEqual(
      deact.dependsOn,
      [t.id],
      "deactivate-task MUST preserve dependsOn",
    );
    assert.equal(deact.dispatchEpoch, 2);
  });

  it("tracks directives independently per (taskId, role) and enforces context CAS 3-way diff", async () => {
    const ledgerDir = join(tmpRoot, "ledger-dir-ctx");
    await initProject({ ledgerDir, slug: "dir-ctx", goal: "test" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });

    const tA = await createTask({
      ledgerDir,
      title: "Task A",
      towerJson: {
        stages: [
          {
            id: "s1",
            label: "S1",
            deliverable: "01-s1",
            proposer: "pm",
            approvers: [],
          },
        ],
      },
      activate: true,
    });
    const tB = await createTask({
      ledgerDir,
      title: "Task B",
      towerJson: {
        stages: [
          {
            id: "s1",
            label: "S1",
            deliverable: "01-s1",
            proposer: "pm",
            approvers: [],
          },
        ],
      },
      activate: true,
    });

    const dProj = await addDirective({
      ledgerDir,
      scope: "project",
      text: "Global rule",
    });
    // Propose on Task A acknowledging dProj.seq
    await proposeStage({
      ledgerDir,
      role: "pm",
      taskId: tA.id,
      stageId: "s1",
      fromDir: makeDraft(join(tmpRoot, "da"), "A"),
      ackDirectiveSeq: dProj.seq,
    });

    const st = loadLedgerState(ledgerDir);
    assert.equal(getPendingDirectives(st, tA.id, "pm", "s1").length, 0);
    assert.equal(
      getPendingDirectives(st, tB.id, "pm", "s1").length,
      1,
      "Acknowledging on Task A MUST NOT swallow Task B's directive",
    );

    // Context CAS conflict + 3-way diff
    const taskA = st.tasks.get(tA.id);
    const draft1 = await prepareDraftDir({
      ledgerDir,
      task: taskA,
      role: "pm",
    });
    const draft2 = await prepareDraftDir({
      ledgerDir,
      task: taskA,
      role: "pm",
    });
    writeFileSync(
      draft1.context.draftFile,
      "# Context\n- Decision from worker 1\n",
      "utf8",
    );
    writeFileSync(
      draft2.context.draftFile,
      "# Context\n- Decision from worker 2\n",
      "utf8",
    );

    const c1 = await commitContextFromDraft({
      ledgerDir,
      taskId: tA.id,
      role: "pm",
      draftDir: draft1.draftDir,
      cleanup: true,
    });
    assert.ok(c1.cid);

    let conflictErr = null;
    try {
      await commitContextFromDraft({
        ledgerDir,
        taskId: tA.id,
        role: "pm",
        draftDir: draft2.draftDir,
      });
    } catch (err) {
      conflictErr = err;
    }
    assert.equal(conflictErr?.code, "CONFLICT");
    assert.equal(conflictErr?.details?.headCid, c1.cid);
    assert.ok(
      conflictErr?.details?.theirsVsBase.includes("Decision from worker 1"),
    );
    assert.ok(
      conflictErr?.details?.oursVsBase.includes("Decision from worker 2"),
    );

    // Retry with merged content & --expected-cid headCid
    writeFileSync(
      draft2.context.draftFile,
      "# Context\n- Merged 1 + 2\n",
      "utf8",
    );
    const c2 = await commitContextFromDraft({
      ledgerDir,
      taskId: tA.id,
      role: "pm",
      draftDir: draft2.draftDir,
      expectedCid: c1.cid,
      cleanup: true,
    });
    assert.ok(c2.cid && c2.cid !== c1.cid);
    assert.equal(readFileSync(c2.path, "utf8"), "# Context\n- Merged 1 + 2\n");
  });
});
