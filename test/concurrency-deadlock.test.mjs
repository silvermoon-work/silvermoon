import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  activateTask,
  approveStage,
  computeNextAction,
  createTask,
  importPreset,
  initProject,
  loadLedgerState,
  prepareWikiDraft,
  proposeStage,
  readEvents,
  setRoleModel,
  updateStage,
  updateWiki,
  withExclusiveLock,
} from "../lib/core.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const skillRoot = resolve(__dirname, "..");
const tmpRoot = join(skillRoot, ".test-tmp", `cd-${process.pid}-${Date.now()}`);
mkdirSync(tmpRoot, { recursive: true });

after(() => {
  rmSync(tmpRoot, { recursive: true, force: true });
});

function makeDraft(dir, text) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.md"), `# Deliverable\n\n${text}\n`, "utf8");
  return dir;
}

describe("Phase 4.3 — Multi-Process Concurrency, Wiki CAS, Deadlock & Ancestor Propagation", () => {
  it("handles 8 concurrent child processes calling transact() with zero sequence collisions", async () => {
    const ledgerDir = join(tmpRoot, "ledger-mp");
    await initProject({ ledgerDir, slug: "mp-test", goal: "concurrency" });

    const silvermoonBin = join(skillRoot, "bin", "silvermoon.mjs");
    const N = 8;
    const runs = Array.from({ length: N }, (_, idx) => {
      return new Promise((res, rej) => {
        const child = spawn(
          process.execPath,
          [
            silvermoonBin,
            "add-directive",
            "--ledger",
            ledgerDir,
            "--scope",
            "project",
            "--text",
            "-",
            "--json",
          ],
          { stdio: ["pipe", "pipe", "pipe"] },
        );
        child.stdin.end(`Concurrent directive #${idx}`);
        let out = "";
        let err = "";
        child.stdout.on("data", (c) => (out += String(c)));
        child.stderr.on("data", (c) => (err += String(c)));
        child.on("close", (code) => {
          if (code !== 0) {
            rej(new Error(`Worker ${idx} exited ${code}: ${err}`));
          } else {
            res(JSON.parse(out));
          }
        });
      });
    });

    const results = await Promise.all(runs);
    const seqs = results.map((r) => r.seq).sort((a, b) => a - b);
    // Event 1 is project.initialized; next 8 must be strictly 2..9 with no duplicates or gaps
    assert.deepEqual(seqs, [2, 3, 4, 5, 6, 7, 8, 9]);

    const allEvents = readEvents(ledgerDir);
    assert.equal(allEvents.length, 9);
  });

  it("detects Wiki CAS conflicts on stale --expected-cid", async () => {
    const ledgerDir = join(tmpRoot, "ledger-wiki");
    const init = await initProject({
      ledgerDir,
      slug: "wiki-cas",
      goal: "test",
    });

    const draft1 = await prepareWikiDraft({ ledgerDir });
    const draft2 = await prepareWikiDraft({ ledgerDir });
    writeFileSync(join(draft1.draftDir, "index.md"), "# Updated v1\n", "utf8");
    const u1 = await updateWiki({
      ledgerDir,
      actor: "silvermoon",
      fromDir: draft1.draftDir,
      expectedCid: init.wikiCid,
      summary: "v1",
    });
    assert.notEqual(u1.cid, init.wikiCid);

    // Second update using stale init.wikiCid must fail with WIKI_CAS_CONFLICT
    writeFileSync(join(draft2.draftDir, "index.md"), "# Updated v2\n", "utf8");
    await assert.rejects(
      () =>
        updateWiki({
          ledgerDir,
          actor: "silvermoon",
          fromDir: draft2.draftDir,
          expectedCid: init.wikiCid,
          summary: "stale",
        }),
      (err) => err.code === "WIKI_CAS_CONFLICT",
    );
  });

  it("rejects joint cycles across dependsOn + blocksParent and enforces waitForChildren + ancestor dispatchEpoch propagation", async () => {
    const ledgerDir = join(tmpRoot, "ledger-deadlock");
    await initProject({ ledgerDir, slug: "deadlock", goal: "test" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
    await setRoleModel({
      ledgerDir,
      harness: "copilot",
      role: "pm",
      model: "m1",
    });

    const twoStageTower = {
      stages: [
        {
          id: "work",
          label: "Work",
          deliverable: "01-work",
          proposer: "pm",
          approvers: [],
        },
        {
          id: "accept",
          label: "Accept",
          deliverable: "02-accept",
          proposer: "pm",
          approvers: ["arch"],
          waitForChildren: true,
        },
      ],
    };

    // Grandparent -> Parent -> Child
    const gp = await createTask({
      ledgerDir,
      title: "Grandparent",
      towerJson: twoStageTower,
      activate: true,
    });
    const parent = await createTask({
      ledgerDir,
      title: "Parent",
      parentId: gp.id,
      blocksParent: true,
      towerJson: twoStageTower,
      activate: true,
    });

    // Joint cycle: child blocks parent (parent -> child) AND child dependsOn grandparent (child -> gp -> parent -> child)!
    await assert.rejects(
      () =>
        createTask({
          ledgerDir,
          title: "Cyclic Child",
          parentId: parent.id,
          blocksParent: true,
          dependsOn: [gp.id],
          towerJson: {
            stages: [
              {
                id: "only",
                label: "Only",
                deliverable: "01-only",
                proposer: "pm",
                approvers: [],
              },
            ],
          },
        }),
      (err) => err.code === "DEPENDENCY_CYCLE",
    );

    // Record dispatchEpoch of GP and Parent BEFORE adding a blocking child (neither has a proposal on gate yet!)
    let st = loadLedgerState(ledgerDir);
    const gpEpoch0 = st.tasks.get(gp.id).dispatchEpoch;
    const parentEpoch0 = st.tasks.get(parent.id).dispatchEpoch;
    assert.equal(
      st.tasks.get(parent.id).tower.stages[1].currentProposalId,
      null,
    );

    // Create blocking child in BACKLOG
    const child = await createTask({
      ledgerDir,
      title: "Child in Backlog",
      parentId: parent.id,
      blocksParent: true,
      towerJson: {
        stages: [
          {
            id: "only",
            label: "Only",
            deliverable: "01-only",
            proposer: "pm",
            approvers: [],
          },
        ],
      },
      activate: false,
    });

    // Even with currentProposalId === null on gate, both Parent and Grandparent MUST have incremented dispatchEpoch!
    st = loadLedgerState(ledgerDir);
    assert.equal(st.tasks.get(parent.id).dispatchEpoch, parentEpoch0 + 1);
    assert.equal(st.tasks.get(gp.id).dispatchEpoch, gpEpoch0 + 1);

    // Complete Parent's first stage so Parent reaches waitForChildren gate "accept"
    await proposeStage({
      ledgerDir,
      role: "pm",
      taskId: parent.id,
      stageId: "work",
      fromDir: makeDraft(join(tmpRoot, "pw"), "work"),
    });

    // Attempting to propose gated stage "accept" while blocking child is incomplete MUST fail with CHILDREN_INCOMPLETE
    await assert.rejects(
      () =>
        proposeStage({
          ledgerDir,
          role: "pm",
          taskId: parent.id,
          stageId: "accept",
          fromDir: makeDraft(join(tmpRoot, "pa"), "accept"),
        }),
      (err) => err.code === "CHILDREN_INCOMPLETE",
    );

    // computeNextAction MUST report need-user with reason "child-awaiting-activation"
    st = loadLedgerState(ledgerDir);
    const next = await computeNextAction(st, {
      ledgerDir,
      adapter: "copilot",
      skillRoot,
    });
    const awaiting = next.needUserItems.find(
      (i) => i.reason === "child-awaiting-activation",
    );
    assert.ok(awaiting, "Expected child-awaiting-activation need-user item");
    assert.deepEqual(awaiting.backlogChildIds, [child.id]);

    // Activate & complete child -> must increment Parent & Grandparent dispatchEpoch again!
    await activateTask({ ledgerDir, taskId: child.id });
    const gpEpochBeforeComplete = loadLedgerState(ledgerDir).tasks.get(
      gp.id,
    ).dispatchEpoch;
    const parentEpochBeforeComplete = loadLedgerState(ledgerDir).tasks.get(
      parent.id,
    ).dispatchEpoch;

    await proposeStage({
      ledgerDir,
      role: "pm",
      taskId: child.id,
      stageId: "only",
      fromDir: makeDraft(join(tmpRoot, "c1"), "done"),
    });
    st = loadLedgerState(ledgerDir);
    assert.equal(st.tasks.get(child.id).status, "completed");
    assert.equal(
      st.tasks.get(parent.id).dispatchEpoch,
      parentEpochBeforeComplete + 1,
    );
    assert.equal(st.tasks.get(gp.id).dispatchEpoch, gpEpochBeforeComplete + 1);

    // Now Parent's gate stage can be proposed & approved -> Parent completes
    const pAcc = await proposeStage({
      ledgerDir,
      role: "pm",
      taskId: parent.id,
      stageId: "accept",
      fromDir: makeDraft(join(tmpRoot, "pa2"), "accept"),
    });
    await approveStage({
      ledgerDir,
      actor: "arch",
      approver: "arch",
      taskId: parent.id,
      stageId: "accept",
      proposalId: pAcc.proposalId,
    });
    assert.equal(
      loadLedgerState(ledgerDir).tasks.get(parent.id).status,
      "completed",
    );

    // Reopen completed blocking child -> MUST irreversibly invalidate Parent's gate, return Parent to active, AND increment both Parent & GP dispatchEpoch!
    const gpEpochBeforeReopen = loadLedgerState(ledgerDir).tasks.get(
      gp.id,
    ).dispatchEpoch;
    const parentEpochBeforeReopen = loadLedgerState(ledgerDir).tasks.get(
      parent.id,
    ).dispatchEpoch;
    await updateStage({
      ledgerDir,
      taskId: child.id,
      stageId: "only",
      patch: { propose: { instructions: "Reopened child" } },
      reopen: true,
    });
    st = loadLedgerState(ledgerDir);
    assert.equal(st.tasks.get(child.id).status, "active");
    assert.equal(st.tasks.get(parent.id).status, "active");
    assert.equal(
      st.tasks.get(parent.id).tower.stages[1].currentProposalId,
      null,
    );
    assert.equal(
      st.tasks.get(parent.id).tower.stages[1].currentConsensusId,
      null,
    );
    assert.equal(
      st.tasks.get(parent.id).dispatchEpoch,
      parentEpochBeforeReopen + 1,
    );
    assert.equal(st.tasks.get(gp.id).dispatchEpoch, gpEpochBeforeReopen + 1);
  });

  it("enforces single Runner lease (.runner.lock)", async () => {
    const ledgerDir = join(tmpRoot, "ledger-runner-lock");
    await initProject({ ledgerDir, slug: "rlock", goal: "test" });
    const lockPath = join(ledgerDir, ".runner.lock");

    await withExclusiveLock(lockPath, async () => {
      await assert.rejects(
        () => withExclusiveLock(lockPath, async () => {}, { timeoutMs: 120 }),
        (err) => err.code === "LOCK_TIMEOUT",
      );
    });
  });
});
