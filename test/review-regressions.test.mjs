import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  cpSync,
  mkdirSync,
  readFileSync,
  rmSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  activateTask,
  addDirective,
  approveStage,
  closeTask,
  composeDispatchPrompt,
  computeNextAction,
  configureTower,
  createTask,
  deactivateTask,
  defineTemplate,
  getTaskWorktreeMetaPath,
  importPreset,
  initProject,
  insertStage,
  loadLedgerState,
  normalizeTowerSpec,
  prepareWikiDraft,
  proposeStage,
  readEvents,
  rejectStage,
  resolveFlockPath,
  resolveObject,
  getObjectCacheRoot,
  resolveWorkspaceRuntime,
  resolveStorage,
  retireDirective,
  setRoleModel,
  setStageApprovers,
  setTaskDeps,
  setTower,
  setWorkspace,
  storeObject,
  updateStage,
  updateWiki,
  withExclusiveLock,
} from "../lib/core.mjs";
import { cliEnv } from "./cli-env.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const skillRoot = resolve(__dirname, "..");
const silvermoonBin = join(skillRoot, "bin", "silvermoon.mjs");

const tmpRoot = join(
  skillRoot,
  ".test-tmp",
  `reg-${process.pid}-${Date.now()}`,
);
mkdirSync(tmpRoot, { recursive: true });

after(() => {
  rmSync(tmpRoot, { recursive: true, force: true });
});

function makeDraft(dir, text) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.md"), `# Deliverable\n\n${text}\n`, "utf8");
  return dir;
}

it("all Worker submissions keep an addition stale even if it is retired before submission", async (t) => {
  for (const action of ["propose", "approve", "reject"]) {
    await t.test(action, async () => {
      const ledgerDir = join(tmpRoot, `retirement-${action}`);
      await initProject({ ledgerDir, slug: `retirement-${action}` });
      await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
      const role = action === "propose" ? "pm" : "arch";
      await setRoleModel({
        ledgerDir,
        harness: "copilot",
        role,
        model: "test",
      });
      const task = await createTask({
        ledgerDir,
        title: action,
        activate: true,
        towerJson: {
          stages: [
            {
              id: "s1",
              deliverable: "01-s1",
              proposer: "pm",
              approvers: ["arch"],
            },
          ],
        },
      });
      const draftDir = makeDraft(
        join(tmpRoot, `retirement-draft-${action}`),
        "content",
      );
      const base = { ledgerDir, taskId: task.id, stageId: "s1" };
      const proposal =
        action !== "propose" &&
        (await proposeStage({
          ...base,
          role: "pm",
          fromDir: draftDir,
        }));
      const dispatch = async () =>
        (
          await computeNextAction(loadLedgerState(ledgerDir), {
            ledgerDir,
            adapter: "copilot",
            skillRoot,
          })
        ).parallelizable[0];
      const submit = (dispatchPreconditions, ackDirectiveSeq) => {
        const args = { ...base, dispatchPreconditions, ackDirectiveSeq };
        if (action === "propose")
          return proposeStage({ ...args, role, fromDir: draftDir });
        const review = {
          ...args,
          actor: role,
          approver: role,
          proposalId: proposal.proposalId,
        };
        return action === "approve"
          ? approveStage(review)
          : rejectStage({ ...review, reason: "Revise" });
      };
      const submitCli = (ackArgs, preconditions = null) =>
        runCli(
          silvermoonBin,
          [
            "worker",
            "--as",
            role,
            "--ledger",
            ledgerDir,
            `${action}-stage`,
            "--task",
            task.id,
            "--stage",
            base.stageId,
            ...(proposal
              ? ["--proposal", String(proposal.proposalId)]
              : ["--from", draftDir]),
            ...(action === "reject" ? ["--reason", "-"] : []),
            ...(preconditions ? [] : ["--manual"]),
            ...ackArgs,
            "--json",
          ],
          preconditions
            ? {
                SILVERMOON_DISPATCH_PRECONDITIONS:
                  JSON.stringify(preconditions),
              }
            : {},
          action === "reject" ? "Revise" : undefined,
        );
      const assertCliError = (result, code) => {
        assert.notEqual(result.status, 0, result.stdout);
        assert.equal(JSON.parse(result.stderr).code, code, result.stderr);
      };
      const existing = await addDirective({
        ledgerDir,
        scope: "project",
        text: "Existing rule",
      });
      const old = await dispatch();
      await retireDirective({ ledgerDir, id: existing.id });
      await addDirective({
        ledgerDir,
        scope: "project",
        role: "qa",
        text: "Other role",
      });
      const unchanged = await dispatch();
      assert.equal(unchanged.directiveWatermarkSeq, old.directiveWatermarkSeq);
      assert.deepEqual(unchanged.activeDirectives, []);
      await assert.rejects(() => submit(old, existing.seq + 1), {
        code: "INVALID_DIRECTIVE_ACK",
      });
      const added = await addDirective({
        ledgerDir,
        scope: "project",
        text: "Concurrent addition",
      });
      const before = readEvents(ledgerDir);
      await assert.rejects(() => submit(old), { code: "STALE_DISPATCH" });
      assert.deepEqual(readEvents(ledgerDir), before);
      await retireDirective({ ledgerDir, id: added.id });
      const afterRetirement = readEvents(ledgerDir);
      await assert.rejects(() => submit(old), { code: "STALE_DISPATCH" });
      const fresh = await dispatch();
      assert.equal(fresh.directiveWatermarkSeq, added.seq);
      assert.deepEqual(fresh.activeDirectives, []);
      await assert.rejects(
        () => submit({ ...fresh, directiveWatermarkSeq: added.seq + 1 }),
        { code: "INVALID_DIRECTIVE_ACK" },
      );
      await assert.rejects(() => submit(fresh, added.seq + 1), {
        code: "INVALID_DIRECTIVE_ACK",
      });
      await assert.rejects(() => submit(null, added.seq + 1), {
        code: "INVALID_DIRECTIVE_ACK",
      });
      for (const invalid of [
        ["--ack-directives", `${added.seq}.9`],
        [`--ack-directives=${added.seq}junk`],
        ["--ack-directives=1e0"],
        ["--ack-directives=-1"],
        ["--ack-directives=9007199254740992"],
        ["--ack-directives="],
        ["--ack-directives"],
        ["--ack-directives=0", `--ack-directives=${added.seq}`],
      ]) {
        assertCliError(submitCli(invalid), "INVALID_DIRECTIVE_ACK");
        assert.deepEqual(readEvents(ledgerDir), afterRetirement);
      }
      assertCliError(
        submitCli([`--ack-directives=${added.seq}.9`], fresh),
        "INVALID_DIRECTIVE_ACK",
      );
      assertCliError(
        submitCli([`--ack-directives=${old.directiveWatermarkSeq}`], old),
        "STALE_DISPATCH",
      );
      assert.deepEqual(readEvents(ledgerDir), afterRetirement);
      assert.ok(existsSync(join(draftDir, "index.md")));
      const valid = submitCli(
        ["--ack-directives", String(added.seq)],
        action === "propose" ? null : fresh,
      );
      assert.equal(valid.status, 0, valid.stderr);
      const events = readEvents(ledgerDir);
      assert.equal(events.length, afterRetirement.length + 1);
      assert.equal(events.at(-1).payload.ackDirectiveSeq, added.seq);
      assert.equal(
        loadLedgerState(ledgerDir).directiveWatermarks.get(
          `${task.id}:${role}`,
        ),
        added.seq,
      );
    });
  }
});

function runCli(script, args, envExtra = {}, input = undefined) {
  const res = spawnSync(process.execPath, [script, ...args], {
    encoding: "utf8",
    env: cliEnv(envExtra),
    ...(input !== undefined ? { input } : {}),
  });
  return {
    status: res.status,
    stdout: (res.stdout || "").trim(),
    stderr: (res.stderr || "").trim(),
  };
}

function initGitRepo(repoDir) {
  mkdirSync(repoDir, { recursive: true });
  spawnSync("git", ["init"], { cwd: repoDir });
  spawnSync("git", ["config", "user.email", "test@example.com"], {
    cwd: repoDir,
  });
  spawnSync("git", ["config", "user.name", "Test"], { cwd: repoDir });
  writeFileSync(join(repoDir, "README.md"), `# Repo ${repoDir}\n`, "utf8");
  spawnSync("git", ["add", "."], { cwd: repoDir });
  spawnSync("git", ["commit", "-m", "init"], { cwd: repoDir });
}

describe("Runner dependency updates", () => {
  const stage = (id, approvers = []) => ({
    id,
    deliverable: id,
    proposer: "pm",
    approvers,
  });

  it("blocks all three in-flight transitions without invalidating existing consensus or a restored dispatch", async () => {
    const ledgerDir = join(tmpRoot, "deps-in-flight");
    await initProject({ ledgerDir, slug: "deps-in-flight", goal: "test" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
    const create = (title, options) =>
      createTask({ ledgerDir, title, ...options });
    const next = () =>
      computeNextAction(loadLedgerState(ledgerDir), { ledgerDir });
    const fromDir = makeDraft(join(tmpRoot, "deps-evidence"), "Evidence");
    const completed = await create("Already shipped", {
      towerJson: { stages: [stage("prior")] },
      activate: true,
    });
    await proposeStage({
      ledgerDir,
      taskId: completed.id,
      stageId: "prior",
      role: "pm",
      fromDir,
    });
    const active = await create("Unfinished active task", {
      towerJson: { stages: [stage("prior")] },
      activate: true,
    });
    const backlog = await create("Unfinished backlog task");
    for (const action of ["propose", "approve", "reject"]) {
      const { id: taskId } = await create(action, {
        towerJson: { stages: [stage("prior"), stage("work", ["arch"])] },
        activate: true,
      });
      const accepted = await proposeStage({
        ledgerDir,
        taskId,
        stageId: "prior",
        role: "pm",
        fromDir,
      });
      const options = { ledgerDir, taskId, stageId: "work" };
      const propose = (dispatchPreconditions) =>
        proposeStage({
          ...options,
          role: "pm",
          fromDir,
          dispatchPreconditions,
        });
      const proposal = action === "propose" ? null : await propose();
      const dispatch = (await next()).parallelizable.find(
        (pkt) => pkt.taskId === taskId,
      );
      assert.ok(dispatch);
      const review = {
        ...options,
        actor: "arch",
        approver: "arch",
        proposalId: proposal?.proposalId,
      };
      const submit =
        action === "propose"
          ? propose
          : action === "approve"
            ? (dispatchPreconditions) =>
                approveStage({ ...review, dispatchPreconditions })
            : (dispatchPreconditions) =>
                rejectStage({
                  ...review,
                  reason: "Needs revision",
                  dispatchPreconditions,
                });
      const update = (changes) =>
        setTaskDeps({ ledgerDir, taskId, ...changes });
      await update({ add: [backlog.id, active.id] });
      await update({ remove: [backlog.id] });
      const plan = await next();
      assert.ok(!plan.parallelizable.some((pkt) => pkt.taskId === taskId));
      assert.ok(plan.parallelizable.some((pkt) => pkt.taskId === active.id));
      assert.deepEqual(plan.dependencyBlocks, [
        { taskId, incompleteDeps: [active.id] },
      ]);
      const before = loadLedgerState(ledgerDir);
      const blocked = before.tasks.get(taskId);
      assert.equal(blocked.dispatchEpoch, dispatch.dispatchEpoch);
      assert.equal(
        blocked.tower.stages[0].currentConsensusId,
        accepted.currentConsensusId,
      );
      await assert.rejects(submit(dispatch), { code: "STALE_DISPATCH" });
      await assert.rejects(submit(), { code: "DEPENDENCIES_INCOMPLETE" });
      const after = loadLedgerState(ledgerDir);
      assert.equal(after.latestSeq, before.latestSeq);
      assert.deepEqual(after.tasks.get(taskId), blocked);

      await update({ remove: [active.id] });
      await update({ add: [completed.id] });
      assert.ok(
        (await next()).parallelizable.some((pkt) => pkt.taskId === taskId),
      );
      await submit(dispatch);
    }
  });

  for (const unlock of ["remove", "clear", "complete", "close"]) {
    it(`watch replans from its observed sequence when ${unlock} lands before waiting`, async () => {
      const ledgerDir = join(tmpRoot, `deps-watch-${unlock}`);
      const home = join(tmpRoot, `deps-home-${unlock}`);
      mkdirSync(home);
      await initProject({
        ledgerDir,
        slug: `deps-watch-${unlock}`,
        goal: "test",
      });
      await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
      const fromDir = makeDraft(join(home, "evidence"), "Evidence");
      const adapter = join(home, "adapter.mjs");
      const launched = join(home, "launched");
      writeFileSync(
        adapter,
        `
import { appendFileSync } from "node:fs";
if (process.env.SILVERMOON_DISPATCH_ID) {
  appendFileSync(${JSON.stringify(launched)}, process.env.SILVERMOON_DISPATCH_ID + "\\n");
  for await (const chunk of process.stdin) { if (!chunk.length) break; }
}
`,
      );
      writeFileSync(
        join(home, "config.json"),
        JSON.stringify({
          adapters: { mock: { executable: process.execPath, args: [adapter] } },
        }),
      );
      await setRoleModel({
        ledgerDir,
        harness: "mock",
        role: "pm",
        model: "test",
      });
      const towerJson = { stages: [stage("work")] };
      const dep = await createTask({
        ledgerDir,
        title: "Prerequisite",
        towerJson,
      });
      const source = await createTask({
        ledgerDir,
        title: "Source",
        towerJson,
        activate: true,
      });
      if (unlock !== "remove") {
        await setTaskDeps({ ledgerDir, taskId: source.id, add: [dep.id] });
      }

      const core = pathToFileURL(join(skillRoot, "lib", "core.mjs")).href;
      const boundary = join(home, "boundary.mjs");
      const observation = join(home, "observation.json");
      const taskAndDep = {
        ledgerDir,
        taskId: source.id,
        depId: dep.id,
        unlock,
        fromDir,
      };
      // Commit inside the planner return boundary, before Runner can read or wait on the ledger.
      writeFileSync(
        boundary,
        `
import { writeFileSync } from "node:fs";
import { activateTask, closeTask, computeNextAction as plan, proposeStage, setTaskDeps } from ${JSON.stringify(core)};
export * from ${JSON.stringify(core)};
const { ledgerDir, taskId, depId, unlock, fromDir } = ${JSON.stringify(taskAndDep)};
let discardedDispatch = null;
let changed = false;
export async function computeNextAction(...args) {
  const result = await plan(...args);
  if (unlock === "remove" && !discardedDispatch && result.parallelizable.length) {
    discardedDispatch = result.parallelizable[0].dispatchId;
    await setTaskDeps({ ledgerDir, taskId, add: [depId] });
    return result;
  }
  if (!changed && result.dependencyBlocks.some((block) => block.taskId === taskId)) {
    changed = true;
    writeFileSync(${JSON.stringify(observation)}, JSON.stringify({ discardedDispatch, latestSeq: result.latestSeq, blocks: result.dependencyBlocks }));
    if (unlock === "remove") await setTaskDeps({ ledgerDir, taskId, remove: [depId] });
    if (unlock === "clear") await setTaskDeps({ ledgerDir, taskId, clear: true });
    if (unlock === "close") await closeTask({ ledgerDir, taskId: depId, resolution: "obsolete", reason: "Test" });
    if (unlock === "complete") {
      await activateTask({ ledgerDir, taskId: depId });
      await proposeStage({ ledgerDir, taskId: depId, stageId: "work", role: "pm", fromDir });
    }
  }
  return result;
}
`,
      );
      const preload = join(home, "preload.mjs");
      writeFileSync(
        preload,
        `
import { registerHooks } from "node:module";
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "../lib/core.mjs" && context.parentURL === ${JSON.stringify(pathToFileURL(silvermoonBin).href)}) {
      return { url: ${JSON.stringify(pathToFileURL(boundary).href)}, shortCircuit: true };
    }
    return next(specifier, context);
  },
});
`,
      );
      const result = spawnSync(
        process.execPath,
        [
          "--import",
          pathToFileURL(preload).href,
          silvermoonBin,
          "run",
          "--ledger",
          ledgerDir,
          "--adapter",
          "mock",
          "--watch",
          "--max-steps",
          "1",
          "--json",
        ],
        {
          env: cliEnv({ SILVERMOON_HOME: home }),
          encoding: "utf8",
          timeout: 10_000,
        },
      );
      assert.ifError(result.error);
      assert.equal(result.status, 0, result.stderr);
      const saw = JSON.parse(readFileSync(observation, "utf8"));
      assert.deepEqual(saw.blocks, [
        { taskId: source.id, incompleteDeps: [dep.id] },
      ]);
      const { dispatches, stepsExecuted } = JSON.parse(result.stdout);
      assert.equal(stepsExecuted, 1);
      assert.equal(dispatches[0].taskId, source.id);
      assert.equal(
        readFileSync(launched, "utf8").trim(),
        dispatches[0].dispatchId,
      );
      if (unlock === "remove") {
        assert.ok(saw.discardedDispatch);
        assert.notEqual(dispatches[0].dispatchId, saw.discardedDispatch);
      }
      const state = loadLedgerState(ledgerDir);
      if (unlock === "complete")
        assert.equal(state.tasks.get(dep.id).status, "completed");
      if (unlock === "close")
        assert.equal(state.tasks.get(dep.id).status, "closed");
      assert.ok(state.latestSeq > saw.latestSeq);
    });
  }
});

describe("stage × role review focus", () => {
  const stageA = {
    id: "stage-a",
    proposer: "dev",
    approvers: ["pm", "qa"],
    propose: { instructions: "PROPOSE_A" },
    review: {
      instructions: "GENERAL_A",
      byRole: { pm: "  PM_A\nsecond line  ", qa: "QA_A", sec: "SEC_A" },
    },
  };
  const stageB = {
    id: "stage-b",
    proposer: "dev",
    approvers: ["user"],
    review: { byRole: { pm: "PM_B" } },
  };
  const normalize = (review, skipped = false) =>
    normalizeTowerSpec({ stages: [{ ...stageA, review, skipped }] }).stages[0]
      .review;

  it("validates exact role IDs and non-blank text, including skipped stages", () => {
    assert.equal(Object.hasOwn(normalize({}), "byRole"), false);
    assert.deepEqual(normalize({ byRole: {} }).byRole, {});
    assert.deepEqual(normalize(stageA.review).byRole, {
      pm: "PM_A\nsecond line",
      qa: "QA_A",
      sec: "SEC_A",
    });
    for (const byRole of [null, [], "pm", 1, true, new Map()]) {
      assert.throws(
        () => normalize({ byRole }),
        /stage-a.*review\.byRole.*object/,
      );
    }
    for (const key of [
      "PM",
      " pm ",
      "",
      "user",
      "silvermoon",
      "pm_1",
      "__proto__",
    ]) {
      assert.throws(
        () => normalize({ byRole: { [key]: "NOT_IN_DIAGNOSTICS" } }, true),
        ({ message }) =>
          /stage-a.*review\.byRole.*key/.test(message) &&
          message.includes(JSON.stringify(key)) &&
          !message.includes("NOT_IN_DIAGNOSTICS"),
      );
    }
    for (const text of [1, {}, null, "", " \n\t"]) {
      assert.throws(
        () => normalize({ byRole: { pm: text } }),
        /stage-a.*review\.byRole.*"pm".*non-blank string/,
      );
    }
  });

  it("keeps focus isolated by stage/action/role without changing approval gates", async () => {
    const ledgerDir = join(tmpRoot, "matrix-dispatch");
    await initProject({ ledgerDir, slug: "matrix-dispatch", goal: "test" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
    for (const role of ["dev", "pm", "qa"]) {
      await setRoleModel({
        ledgerDir,
        harness: "copilot",
        role,
        model: "test",
      });
    }
    const fromDir = makeDraft(join(tmpRoot, "matrix-artifact"), "Matrix");
    const { id: taskId } = await createTask({
      ledgerDir,
      title: "Check review focus",
      towerJson: { stages: [stageA, stageB] },
      activate: true,
    });
    const state = () => loadLedgerState(ledgerDir);
    const next = (maxRejections = 3) =>
      computeNextAction(state(), {
        ledgerDir,
        skillRoot,
        adapter: "copilot",
        maxRejections,
      });
    const proposal = (stageId) =>
      proposeStage({ ledgerDir, taskId, stageId, role: "dev", fromDir });
    const review = (stageId, approver) => ({
      ledgerDir,
      taskId,
      stageId,
      approver,
      actor: approver,
      proposalId: state()
        .tasks.get(taskId)
        .tower.stages.find((s) => s.stageId === stageId).currentProposalId,
    });

    const [propose] = (await next()).parallelizable;
    assert.equal(propose.action, "propose");
    assert.match(composeDispatchPrompt(propose), /Instructions\*\*: PROPOSE_A/);
    assert.doesNotMatch(
      composeDispatchPrompt({
        ...propose,
        stageContract: {
          ...propose.stageContract,
          byRole: { dev: "PROPOSE_FOCUS" },
        },
      }),
      /Review Focus|PROPOSE_FOCUS|GENERAL_A|PM_A/,
    );
    await proposal("stage-a");
    const packets = (await next()).parallelizable;
    assert.deepEqual(
      packets.map((packet) => packet.role),
      ["pm", "qa"],
    );
    for (const [packet, own, other] of [
      [packets[0], "PM_A", "QA_A"],
      [packets[1], "QA_A", "PM_A"],
    ]) {
      const prompt = composeDispatchPrompt(packet);
      assert.ok(
        prompt.includes(
          `Review Instructions**: GENERAL_A\n\n- **Review Focus (${packet.role})**: ${own}`,
        ),
      );
      assert.equal(prompt.split(own).length, 2);
      assert.doesNotMatch(prompt, new RegExp(`${other}|PM_B|SEC_A`));
    }

    const [pm] = packets;
    const baseline = { instructions: "GENERAL_A" };
    const render = (stageContract, role = "pm") =>
      composeDispatchPrompt({ ...pm, role, stageContract });
    assert.equal(render({ ...baseline, byRole: {} }), render(baseline));
    assert.equal(
      render({ ...baseline, byRole: { qa: "QA_A" } }),
      render(baseline),
    );
    assert.equal(
      render({ ...baseline, byRole: {} }, "constructor"),
      render(baseline, "constructor"),
    );
    const focusOnly = render({ byRole: { pm: "PM_A" } });
    assert.match(focusOnly, /Review Focus \(pm\)\*\*: PM_A/);
    assert.doesNotMatch(focusOnly, /Review Instructions/);

    await assert.rejects(approveStage(review("stage-a", "sec")));
    await rejectStage({
      ...review("stage-a", "pm"),
      reason: "Missing regression",
    });
    const blocked = await next(1);
    assert.equal(blocked.needUserItems[0].reason, "max-rejections");
    assert.equal(blocked.needUserItems[0].rejectionCount, 1);
    assert.equal((await next()).parallelizable[0].action, "propose");
    await proposal("stage-a");
    await approveStage(review("stage-a", "pm"));
    assert.deepEqual(
      (await next()).parallelizable.map((packet) => packet.role),
      ["qa"],
    );
    await approveStage(review("stage-a", "qa"));
    await proposal("stage-b");
    const human = await next();
    assert.equal(human.needUserItems[0].reason, "user-approval");
    assert.equal(human.needUserItems[0].role, "user");
    assert.equal(human.parallelizable?.length ?? 0, 0);
  });

  it("preserves, replaces and clears the matrix with atomic stage edits", async () => {
    const ledgerDir = join(tmpRoot, "matrix-edit");
    await initProject({ ledgerDir, slug: "matrix-edit", goal: "test" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
    const fromDir = makeDraft(join(tmpRoot, "matrix-template"), "Matrix");
    writeFileSync(
      join(fromDir, "template.json"),
      JSON.stringify({
        id: "matrix",
        stages: [stageA],
      }),
    );
    await defineTemplate({ ledgerDir, fromDir });
    const { id: taskId } = await createTask({
      ledgerDir,
      title: "Edit stage",
      templateId: "matrix",
    });
    const scope = { ledgerDir, taskId };
    const stage = () =>
      loadLedgerState(ledgerDir).tasks.get(taskId).tower.stages[0];
    const update = (review) =>
      updateStage({ ...scope, stageId: "stage-a", patch: { review } });
    const original = normalize(stageA.review).byRole;
    assert.deepEqual(stage().review.byRole, original);
    await update({ instructions: "New common text" });
    assert.deepEqual(stage().review.byRole, original);
    await update({ byRole: { pm: "Replacement" } });
    assert.deepEqual(stage().review.byRole, { pm: "Replacement" });
    await update({ byRole: {} });
    assert.deepEqual(stage().review.byRole, {});
    await insertStage({ ...scope, stageSpec: stageB });
    assert.deepEqual(
      loadLedgerState(ledgerDir).tasks.get(taskId).tower.stages[1].review
        .byRole,
      stageB.review.byRole,
    );

    const before = readEvents(ledgerDir);
    const previousStage = stage();
    const invalid = {
      ...stageB,
      id: "invalid-stage",
      review: { byRole: { user: "Invalid" } },
    };
    await assert.rejects(
      update({ byRole: null }),
      /stage-a.*review\.byRole.*object/,
    );
    await assert.rejects(
      update(invalid.review),
      /stage-a.*review\.byRole.*user/,
    );
    await assert.rejects(
      insertStage({ ...scope, stageSpec: invalid }),
      /invalid-stage.*review\.byRole.*user/,
    );
    await assert.rejects(
      createTask({
        ledgerDir,
        title: "Unknown approver is not enabled by focus",
        towerJson: { stages: [{ ...stageA, approvers: ["sec"] }] },
      }),
      /sec/,
    );
    assert.deepEqual(readEvents(ledgerDir), before);
    assert.deepEqual(stage(), previousStage);
  });

  it("renames matrix keys without changing source bundles or silently merging collisions", async () => {
    const ledgerDir = join(tmpRoot, "matrix-import");
    const presetRef = join(tmpRoot, "matrix-preset");
    cpSync(join(skillRoot, "presets", "software-dev"), presetRef, {
      recursive: true,
    });
    const templateFile = join(
      presetRef,
      "templates",
      "feature",
      "template.json",
    );
    const template = JSON.parse(readFileSync(templateFile, "utf8"));
    template.stages = [stageA, stageB];
    const source = JSON.stringify(template);
    writeFileSync(templateFile, source);
    await initProject({ ledgerDir, slug: "matrix-import", goal: "test" });
    const before = readEvents(ledgerDir);
    await assert.rejects(
      importPreset({ ledgerDir, presetRef, skillRoot, renames: ["pm=sec"] }),
      /stage-a.*review\.byRole.*collision.*sec/,
    );
    assert.deepEqual(readEvents(ledgerDir), before);
    await importPreset({
      ledgerDir,
      presetRef,
      skillRoot,
      renames: ["pm=lead", "dev=builder"],
    });
    const { towerSpec, cid } =
      loadLedgerState(ledgerDir).templates.get("feature");
    assert.equal(towerSpec.stages[0].proposer, "builder");
    assert.deepEqual(towerSpec.stages[0].approvers, ["lead", "qa"]);
    assert.deepEqual(towerSpec.stages[0].review.byRole, {
      lead: "PM_A\nsecond line",
      qa: "QA_A",
      sec: "SEC_A",
    });
    const frozen = await resolveObject(ledgerDir, cid);
    assert.equal(readFileSync(join(frozen, "template.json"), "utf8"), source);
    assert.equal(readFileSync(templateFile, "utf8"), source);
  });
});

describe("closure source, reference, and terminal-state guards", () => {
  it("TC-C1–C3: leaves an effective dispatch unchanged on failure and disallows every reopening path only for closed", async () => {
    const ledgerDir = join(tmpRoot, "ledger-closed-guards");
    const env = { SILVERMOON_HOME: join(tmpRoot, "closed-guards-home") };
    await initProject({ ledgerDir, slug: "closure-guards", goal: "test" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
    await setRoleModel({
      ledgerDir,
      harness: "copilot",
      role: "pm",
      model: "test",
    });
    const work = {
      id: "work",
      deliverable: "work",
      proposer: "pm",
      approvers: [],
    };
    const create = (title, options) =>
      createTask({ ledgerDir, title, ...options });
    const active = await create("Source", {
      towerJson: { stages: [work] },
      activate: true,
    });
    const anotherActive = await create("Active target", {
      towerJson: { stages: [work] },
      activate: true,
    });
    const backlog = await create("Backlog target");
    const closed = await create("Archived source", {
      towerJson: { stages: [work] },
      activate: true,
    });
    const reason = "Not applicable";
    const close = (taskId, resolution = "obsolete", text = reason) =>
      closeTask({ ledgerDir, taskId, resolution, reason: text });
    await close(closed.id);
    const fromDir = makeDraft(join(tmpRoot, "closure-guard-draft"), "Keep");
    const pending = await computeNextAction(loadLedgerState(ledgerDir), {
      ledgerDir,
      adapter: "copilot",
      skillRoot,
    });
    const dispatch = pending.parallelizable.find(
      (pkt) => pkt.taskId === active.id,
    );
    assert.ok(dispatch);
    const before = readEvents(ledgerDir);
    const state = loadLedgerState(ledgerDir);
    const assertUnchanged = () => {
      const current = loadLedgerState(ledgerDir);
      assert.deepEqual(readEvents(ledgerDir), before);
      assert.equal(current.latestSeq, state.latestSeq);
      assert.deepEqual(current.tasks, state.tasks);
      assert.deepEqual(current.directiveWatermarks, state.directiveWatermarks);
    };
    await assert.rejects(() => close("9999"), /Unknown task "9999"/);
    await assert.rejects(() => close(closed.id), { code: "INVALID_STATE" });
    await assert.rejects(() => close(active.id, "obsolete", " \n"), {
      code: "INVALID_TEXT_INPUT",
    });
    for (const [resolution, targets] of [
      [
        "resolved-in",
        [active.id, anotherActive.id, backlog.id, closed.id, "9999"],
      ],
      ["duplicate-to", [active.id, closed.id, "9999"]],
    ]) {
      for (const target of targets) {
        await assert.rejects(
          () => close(active.id, `${resolution}:${target}`),
          { code: "INVALID_ARGUMENT" },
        );
        assertUnchanged();
      }
    }

    const args = { ledgerDir, taskId: closed.id, stageId: "work" };
    for (const mutation of [
      () => activateTask(args),
      () => setTower({ ...args, towerJson: { stages: [work] } }),
      () => deactivateTask(args),
      () => proposeStage({ ...args, role: "pm", fromDir }),
      () => approveStage({ ...args, actor: "arch", approver: "arch" }),
      () => rejectStage({ ...args, actor: "arch", approver: "arch", reason }),
      () => configureTower({ ...args, enable: ["work"], reopen: true }),
      () => setStageApprovers({ ...args, approvers: ["arch"], reopen: true }),
      () =>
        insertStage({
          ...args,
          stageSpec: { ...work, id: "new" },
          reopen: true,
        }),
      () => updateStage({ ...args, patch: { label: "New" }, reopen: true }),
      () => setWorkspace({ ...args, workspace: { mode: "none" } }),
      () =>
        create("Cannot block a closed parent", {
          parentId: closed.id,
          reopenParent: true,
        }),
    ]) {
      await assert.rejects(mutation, { code: "INVALID_STATE" });
      assertUnchanged();
    }
    for (const command of [
      ["enable-stage", "--stage", "work"],
      ["add-approver", "--stage", "work", "--approver", "arch"],
    ]) {
      const result = runCli(
        silvermoonBin,
        [
          "worker",
          "--as",
          "pm",
          "--ledger",
          ledgerDir,
          ...command,
          "--task",
          closed.id,
          "--json",
        ],
        env,
      );
      assert.notEqual(result.status, 0);
      assert.equal(JSON.parse(result.stderr).code, "INVALID_STATE");
      assertUnchanged();
    }
    const related = await create("Non-blocking link", {
      parentId: closed.id,
      blocksParent: false,
      relatedTo: [closed.id],
    });
    assert.deepEqual(
      loadLedgerState(ledgerDir).tasks.get(related.id).relatedTo,
      [closed.id],
    );
    assert.deepEqual(
      loadLedgerState(ledgerDir).tasks.get(closed.id),
      state.tasks.get(closed.id),
    );

    await proposeStage({
      ...args,
      taskId: active.id,
      role: "pm",
      fromDir,
      dispatchPreconditions: dispatch,
    });
    const completed = loadLedgerState(ledgerDir);
    assert.equal(completed.tasks.get(active.id).status, "completed");
    await assert.rejects(() => close(active.id), { code: "INVALID_STATE" });
    assert.equal(loadLedgerState(ledgerDir).latestSeq, completed.latestSeq);
    await updateStage({
      ...args,
      taskId: active.id,
      patch: { label: "Reopen delivered work" },
      reopen: true,
    });
    assert.equal(
      loadLedgerState(ledgerDir).tasks.get(active.id).status,
      "active",
    );
  });
});

describe("Architect Review Blocking Regressions (B1–B10)", () => {
  it("B1: protects live process lease even if lock mtime is >60s old, and ownerToken prevents old holder from deleting a new lock", async () => {
    const lockPath = join(tmpRoot, "b1.lock");

    // 1. Live process lock with old mtime (>120s) MUST NOT be preempted
    await withExclusiveLock(
      lockPath,
      async () => {
        const oldTime = new Date(Date.now() - 120_000);
        utimesSync(lockPath, oldTime, oldTime);
        await assert.rejects(
          () =>
            withExclusiveLock(lockPath, async () => {}, {
              timeoutMs: 120,
              leaseMs: 1_000,
            }),
          (err) => err.code === "LOCK_TIMEOUT",
        );
      },
      { leaseMs: 1_000, renewIntervalMs: 50 },
    );

    // 2. ownerToken verification: if lock file was replaced by a new owner, old holder's release MUST NOT delete it
    let newToken = "new-owner-token-xyz";
    await withExclusiveLock(lockPath, async () => {
      writeFileSync(
        lockPath,
        JSON.stringify({
          ownerToken: newToken,
          pid: process.pid,
          createdAt: new Date().toISOString(),
          renewedAt: new Date().toISOString(),
        }),
        "utf8",
      );
    });
    assert.ok(
      existsSync(lockPath),
      "Old holder MUST NOT delete a lock owned by a different ownerToken",
    );
    const surviving = JSON.parse(readFileSync(lockPath, "utf8"));
    assert.equal(surviving.ownerToken, newToken);
    rmSync(lockPath, { force: true });
  });

  it("B2: cleans residual .tmp files on transact and detects duplicate seq across physical segment & snapshot boundaries", async () => {
    const ledgerDir = join(tmpRoot, "ledger-b2");
    const prevSeg = process.env.SILVERMOON_EVENT_SEGMENT_SIZE;
    process.env.SILVERMOON_EVENT_SEGMENT_SIZE = "2";
    try {
      await initProject({ ledgerDir, slug: "b2", goal: "test" });
      await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
      // Now seq 1-2 sealed into 000001-000002.jsonl and snapshot 000002.json written!

      // Drop a residual .tmp crash file in events/
      const residualTmp = join(
        ledgerDir,
        "events",
        "current.jsonl.tmp-99999-crash",
      );
      writeFileSync(residualTmp, "partial-crash-garbage", "utf8");

      // Next transact should clean residual .tmp and succeed
      await setRoleModel({
        ledgerDir,
        harness: "copilot",
        role: "pm",
        model: "m1",
      });
      assert.equal(
        existsSync(residualTmp),
        false,
        "Residual .tmp file must be cleaned on transact",
      );

      // Inject duplicate seq=2 (crossing snapshot boundary at seq=2!) into current.jsonl
      const curPath = join(ledgerDir, "events", "current.jsonl");
      const dupLine = JSON.stringify({
        seq: 2,
        eventSchemaVersion: 1,
        ts: "2026-01-01T00:00:00Z",
        type: "runner.paused",
        actor: "silvermoon",
        payload: {},
      });
      writeFileSync(
        curPath,
        `${dupLine}\n${readFileSync(curPath, "utf8")}`,
        "utf8",
      );

      // loadLedgerState MUST NOT swallow the duplicate seq=2 behind snapshot 000002.json!
      assert.throws(
        () => loadLedgerState(ledgerDir),
        (err) => err.code === "EVENT_SEQUENCE_ERROR",
      );
      assert.throws(
        () => readEvents(ledgerDir),
        (err) => err.code === "EVENT_SEQUENCE_ERROR",
      );
    } finally {
      if (prevSeg === undefined)
        delete process.env.SILVERMOON_EVENT_SEGMENT_SIZE;
      else process.env.SILVERMOON_EVENT_SEGMENT_SIZE = prevSeg;
    }
  });

  it("B3: storeObject and resolveObject detect tampered object content and throw OBJECT_CORRUPTED", async () => {
    const ledgerDir = join(tmpRoot, "ledger-b3");
    await initProject({ ledgerDir, slug: "b3", goal: "test" });

    const src = makeDraft(join(tmpRoot, "b3-src"), "Original content");
    const stored = await storeObject(ledgerDir, src, { bundle: false });

    // Tamper with stored immutable object on disk
    writeFileSync(
      join(process.env.IPAB_STATE_DIR, "objects", stored.cid, "index.md"),
      "# TAMPERED!\n",
      "utf8",
    );

    await assert.rejects(
      () => resolveObject(ledgerDir, stored.cid),
      (err) => err.code === "OBJECT_CORRUPTED",
    );
    await assert.rejects(
      () => storeObject(ledgerDir, src, { bundle: false }),
      (err) =>
        err.code === "OBJECT_CORRUPTED" || err.code === "IPAB_OPERATION_FAILED",
    );
  });

  it("B4: rejects non-array approvers in TowerSpec and requires explicit --approvers or --clear in set-stage-approvers CLI", async () => {
    assert.throws(
      () =>
        normalizeTowerSpec({
          stages: [
            {
              id: "s1",
              deliverable: "01-s1",
              proposer: "pm",
              approvers: "arch",
            },
          ],
        }),
      /must be an array/,
    );
    assert.throws(
      () =>
        normalizeTowerSpec({
          stages: [
            { id: "s1", deliverable: "01-s1", proposer: "pm", approvers: null },
          ],
        }),
      /must be an array/,
    );

    const ledgerDir = join(tmpRoot, "ledger-b4");
    await initProject({ ledgerDir, slug: "b4", goal: "test" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
    const t = await createTask({
      ledgerDir,
      title: "T",
      towerJson: {
        stages: [
          {
            id: "s1",
            deliverable: "01-s1",
            proposer: "pm",
            approvers: ["arch"],
          },
        ],
      },
      activate: true,
    });

    // Missing both --approvers and --clear -> error
    const missing = runCli(silvermoonBin, [
      "set-stage-approvers",
      "--ledger",
      ledgerDir,
      "--task",
      t.id,
      "--stage",
      "s1",
      "--json",
    ]);
    assert.notEqual(missing.status, 0);

    // Passing both --approvers and --clear -> error
    const both = runCli(silvermoonBin, [
      "set-stage-approvers",
      "--ledger",
      ledgerDir,
      "--task",
      t.id,
      "--stage",
      "s1",
      "--approvers",
      "arch",
      "--clear",
      "--json",
    ]);
    assert.notEqual(both.status, 0);
  });

  it("B5: deactivate-task rejects completed tasks and task.activated propagates dispatchEpoch to ancestors when completing", async () => {
    const ledgerDir = join(tmpRoot, "ledger-b5");
    await initProject({ ledgerDir, slug: "b5", goal: "test" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });

    const parent = await createTask({
      ledgerDir,
      title: "Parent",
      towerJson: {
        stages: [
          { id: "s1", deliverable: "01-s1", proposer: "pm", approvers: [] },
        ],
      },
      activate: true,
    });
    const child = await createTask({
      ledgerDir,
      title: "Child",
      parentId: parent.id,
      blocksParent: true,
      towerJson: {
        stages: [
          {
            id: "s1",
            deliverable: "01-s1",
            proposer: "pm",
            approvers: ["arch"],
          },
        ],
      },
      activate: true,
    });

    // Complete child
    const p = await proposeStage({
      ledgerDir,
      role: "pm",
      taskId: child.id,
      stageId: "s1",
      fromDir: makeDraft(join(tmpRoot, "b5-c"), "ok"),
    });
    await approveStage({
      ledgerDir,
      actor: "arch",
      approver: "arch",
      taskId: child.id,
      stageId: "s1",
      proposalId: p.proposalId,
    });
    assert.equal(
      loadLedgerState(ledgerDir).tasks.get(child.id).status,
      "completed",
    );

    // Attempting deactivateTask on completed task MUST be rejected!
    await assert.rejects(
      () => deactivateTask({ ledgerDir, taskId: child.id }),
      (err) => err.code === "INVALID_STATE",
    );
  });

  it("B6: rejects corrupted dispatch JSON, forbids CLI overrides in Runner env, requires --proposal for user approval, and enforces dependsOn on submission", async () => {
    const ledgerDir = join(tmpRoot, "ledger-b6");
    await initProject({ ledgerDir, slug: "b6", goal: "test" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });

    const depTask = await createTask({
      ledgerDir,
      title: "Dependency Task",
      towerJson: {
        stages: [
          {
            id: "s1",
            deliverable: "01-s1",
            proposer: "pm",
            approvers: ["user"],
          },
        ],
      },
      activate: true,
    });
    const mainTask = await createTask({
      ledgerDir,
      title: "Main Task",
      dependsOn: [depTask.id],
      towerJson: {
        stages: [
          { id: "s1", deliverable: "01-s1", proposer: "pm", approvers: [] },
        ],
      },
      activate: true,
    });

    const draftDir = makeDraft(join(tmpRoot, "b6-d"), "content");

    // 1. Corrupted SILVERMOON_DISPATCH_PRECONDITIONS JSON MUST fail (no silent fallback)
    const corruptRun = runCli(
      silvermoonBin,
      [
        "worker",
        "--as",
        "pm",
        "--ledger",
        ledgerDir,
        "propose-stage",
        "--task",
        depTask.id,
        "--stage",
        "s1",
        "--from",
        draftDir,
        "--json",
      ],
      {
        SILVERMOON_DISPATCH_PRECONDITIONS: "{not-valid-json",
        SILVERMOON_DISPATCH_ID: "dsp_bad",
      },
    );
    assert.notEqual(corruptRun.status, 0);
    assert.ok(corruptRun.stderr.includes("INVALID_DISPATCH_ENV"));

    // 2. CLI precondition override in Runner env MUST be rejected
    const overrideRun = runCli(
      silvermoonBin,
      [
        "worker",
        "--as",
        "pm",
        "--ledger",
        ledgerDir,
        "propose-stage",
        "--task",
        depTask.id,
        "--stage",
        "s1",
        "--from",
        draftDir,
        "--dispatch-epoch",
        "999",
        "--json",
      ],
      {
        SILVERMOON_DISPATCH_PRECONDITIONS: "{}",
        SILVERMOON_DISPATCH_ID: "dsp_1",
      },
    );
    assert.notEqual(overrideRun.status, 0);
    assert.ok(overrideRun.stderr.includes("FORBIDDEN"));

    // 3. Submitting stage on mainTask while depTask is incomplete MUST be rejected (DEPENDENCIES_INCOMPLETE)
    await assert.rejects(
      () =>
        proposeStage({
          ledgerDir,
          role: "pm",
          taskId: mainTask.id,
          stageId: "s1",
          fromDir: draftDir,
        }),
      (err) => err.code === "DEPENDENCIES_INCOMPLETE",
    );

    // 4. User approval without --proposal MUST fail with PROPOSAL_ID_REQUIRED
    await proposeStage({
      ledgerDir,
      role: "pm",
      taskId: depTask.id,
      stageId: "s1",
      fromDir: draftDir,
    });
    const noProp = runCli(
      silvermoonBin,
      [
        "approve-stage",
        "--ledger",
        ledgerDir,
        "--task",
        depTask.id,
        "--stage",
        "s1",
        "--confirmation",
        "-",
        "--json",
      ],
      {},
      "looks good",
    );
    assert.notEqual(noProp.status, 0);
    assert.ok(noProp.stderr.includes("PROPOSAL_ID_REQUIRED"));
  });

  it("B7: dynamic waitForChildren gate migration (skip default last stage B while child incomplete) invalidates A so parent never stalls", async () => {
    const ledgerDir = join(tmpRoot, "ledger-b7");
    await initProject({ ledgerDir, slug: "b7", goal: "test" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });

    // Parent has 2 stages stage-a & stage-b, NO explicit waitForChildren -> stage-b is implicit default gate
    const parent = await createTask({
      ledgerDir,
      title: "Parent",
      towerJson: {
        stages: [
          {
            id: "stage-a",
            label: "A",
            deliverable: "01-a",
            proposer: "pm",
            approvers: [],
          },
          {
            id: "stage-b",
            label: "B",
            deliverable: "02-b",
            proposer: "arch",
            approvers: [],
          },
        ],
      },
      activate: true,
    });
    const child = await createTask({
      ledgerDir,
      title: "Blocking Child",
      parentId: parent.id,
      blocksParent: true,
      towerJson: {
        stages: [
          { id: "c1", deliverable: "01-c1", proposer: "pm", approvers: [] },
        ],
      },
      activate: true,
    });

    // Stage A reaches consensus while child is still incomplete (valid because B is the gate)
    await proposeStage({
      ledgerDir,
      role: "pm",
      taskId: parent.id,
      stageId: "stage-a",
      fromDir: makeDraft(join(tmpRoot, "b7-a"), "A"),
    });
    let st = loadLedgerState(ledgerDir);
    assert.ok(
      st.tasks.get(parent.id).tower.stages[0].currentConsensusId !== null,
    );

    // Now skip B -> implicit gate migrates backward to A while child is incomplete!
    await configureTower({ ledgerDir, taskId: parent.id, skip: ["stage-b"] });
    st = loadLedgerState(ledgerDir);
    assert.equal(
      st.tasks.get(parent.id).tower.stages[0].currentProposalId,
      null,
      "A MUST be invalidated on gate migration",
    );
    assert.equal(
      st.tasks.get(parent.id).tower.stages[0].currentConsensusId,
      null,
      "A consensus MUST be cleared on gate migration",
    );
    assert.equal(st.tasks.get(parent.id).status, "active");

    // Complete child -> now parent stage A can be re-proposed and parent completes cleanly!
    await proposeStage({
      ledgerDir,
      role: "pm",
      taskId: child.id,
      stageId: "c1",
      fromDir: makeDraft(join(tmpRoot, "b7-c"), "C"),
    });
    await proposeStage({
      ledgerDir,
      role: "pm",
      taskId: parent.id,
      stageId: "stage-a",
      fromDir: makeDraft(join(tmpRoot, "b7-a2"), "A2"),
    });
    st = loadLedgerState(ledgerDir);
    assert.equal(st.tasks.get(parent.id).status, "completed");
  });

  it("B8: concurrent isolated Wiki drafts preserve clean shared wiki/ view when second CAS commit fails", async () => {
    const ledgerDir = join(tmpRoot, "ledger-b8");
    const init = await initProject({ ledgerDir, slug: "b8", goal: "wiki" });

    const d1 = await prepareWikiDraft({ ledgerDir });
    const d2 = await prepareWikiDraft({ ledgerDir });

    writeFileSync(
      join(d1.draftDir, "index.md"),
      "# Clean Winner Content\n",
      "utf8",
    );
    writeFileSync(
      join(d2.draftDir, "index.md"),
      "# Stale Loser Content\n",
      "utf8",
    );

    // Draft 1 wins CAS
    const win = await updateWiki({
      ledgerDir,
      actor: "silvermoon",
      fromDir: d1.draftDir,
      expectedCid: init.wikiCid,
      summary: "winner",
    });
    assert.ok(win.cid);

    // Draft 2 fails CAS
    await assert.rejects(
      () =>
        updateWiki({
          ledgerDir,
          actor: "silvermoon",
          fromDir: d2.draftDir,
          expectedCid: init.wikiCid,
          summary: "loser",
        }),
      (err) => err.code === "WIKI_CAS_CONFLICT",
    );

    // Shared wiki/ view MUST contain Draft 1's clean content, never polluted by Draft 2
    assert.equal(
      readFileSync(join(ledgerDir, "wiki", "index.md"), "utf8"),
      "# Clean Winner Content\n",
    );

    // Directly passing shared wiki/ as --from MUST be forbidden
    await assert.rejects(
      () =>
        updateWiki({
          ledgerDir,
          actor: "silvermoon",
          fromDir: join(ledgerDir, "wiki"),
          expectedCid: win.cid,
        }),
      (err) => err.code === "FORBIDDEN",
    );
  });

  it("B9: persists template workspace in set-tower and rejects reusing worktree after switching repo", async () => {
    const ledgerDir = join(tmpRoot, "ledger-b9");
    await initProject({ ledgerDir, slug: "b9", goal: "workspace" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });

    const repo1 = join(tmpRoot, "repo-1");
    const repo2 = join(tmpRoot, "repo-2");
    initGitRepo(repo1);
    initGitRepo(repo2);

    // 1. Backlog task without tower -> set-tower with feature template persists workspace.mode = "git-worktree"
    const t = await createTask({ ledgerDir, title: "Repo Switch" });
    await setTower({ ledgerDir, taskId: t.id, templateId: "feature" });
    assert.equal(
      loadLedgerState(ledgerDir).tasks.get(t.id).workspace.mode,
      "git-worktree",
    );

    // 2. Bind repo1, activate, and create worktree
    await setWorkspace({
      ledgerDir,
      taskId: t.id,
      workspace: { mode: "git-worktree", path: repo1 },
    });
    await activateTask({ ledgerDir, taskId: t.id });
    const taskOnRepo1 = loadLedgerState(ledgerDir).tasks.get(t.id);
    const storage = resolveStorage({
      homeDir: join(tmpRoot, "worktree-home"),
      ledgerOption: ledgerDir,
    });
    const rt1 = await resolveWorkspaceRuntime(ledgerDir, taskOnRepo1, {
      ensure: true,
      storage,
    });
    assert.ok(existsSync(rt1.worktreePath));

    // 3. Switch workspace to repo2 WITHOUT cleaning old worktree -> ensure MUST fail with WORKSPACE_MISMATCH!
    await setWorkspace({
      ledgerDir,
      taskId: t.id,
      workspace: { mode: "git-worktree", path: repo2 },
    });
    const taskOnRepo2 = loadLedgerState(ledgerDir).tasks.get(t.id);
    await assert.rejects(
      () =>
        resolveWorkspaceRuntime(ledgerDir, taskOnRepo2, {
          ensure: true,
          storage,
        }),
      (err) => err.code === "WORKSPACE_MISMATCH",
    );
  });

  it("B10: includes full task.description in DispatchPacket, composed prompt, and worker show-task", async () => {
    const ledgerDir = join(tmpRoot, "ledger-b10");
    await initProject({ ledgerDir, slug: "b10", goal: "desc" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
    await setRoleModel({
      ledgerDir,
      harness: "copilot",
      role: "pm",
      model: "m1",
    });

    const detailedBrief =
      "Users need CSV export with UTF-8 BOM and streaming pagination for >100k rows.";
    const t = await createTask({
      ledgerDir,
      title: "CSV Export",
      description: detailedBrief,
      towerJson: {
        stages: [
          { id: "s1", deliverable: "01-s1", proposer: "pm", approvers: [] },
        ],
      },
      activate: true,
    });

    const st = loadLedgerState(ledgerDir);
    const next = await computeNextAction(st, {
      ledgerDir,
      adapter: "copilot",
      skillRoot,
    });
    const pkt = next.parallelizable[0];
    assert.equal(pkt.taskDescription, detailedBrief);

    const prompt = composeDispatchPrompt(pkt);
    assert.ok(
      prompt.includes(detailedBrief),
      "Composed prompt must inline taskDescription",
    );

    const show = runCli(silvermoonBin, [
      "worker",
      "--as",
      "pm",
      "--ledger",
      ledgerDir,
      "show-task",
      "--task",
      t.id,
      "--json",
    ]);
    assert.equal(show.status, 0);
    assert.equal(JSON.parse(show.stdout).task.description, detailedBrief);
  });

  it("B1 (reclaim mutex): multi-process race to reclaim a dead-PID lock yields single winner with zero mutual deletion", async () => {
    const lockPath = join(tmpRoot, "b1-reclaim.lock");
    const logPath = join(tmpRoot, "b1-reclaim-log.txt");
    // Plant a stale lock owned by a definitely-dead PID (999999) with old mtime
    writeFileSync(
      lockPath,
      JSON.stringify({
        ownerToken: "dead-owner-token",
        pid: 999999,
        createdAt: "2020-01-01T00:00:00Z",
        renewedAt: "2020-01-01T00:00:00Z",
        leaseMs: 60_000,
      }) + "\n",
      "utf8",
    );
    const past = new Date(Date.now() - 10_000);
    utimesSync(lockPath, past, past);

    const contenderScript = join(tmpRoot, "reclaim-contender.mjs");
    writeFileSync(
      contenderScript,
      `import { appendFileSync, readFileSync } from "node:fs";
import { withExclusiveLock } from ${JSON.stringify(`file:///${join(skillRoot, "lib", "core.mjs").replace(/\\/g, "/")}`)};
const lockPath = process.argv[2];
const logPath = process.argv[3];
const id = process.argv[4];
await withExclusiveLock(lockPath, async ({ ownerToken }) => {
  appendFileSync(logPath, \`enter:\${id}:\${ownerToken}\\n\`, "utf8");
  await new Promise((r) => setTimeout(r, 40));
  const cur = JSON.parse(readFileSync(lockPath, "utf8"));
  if (cur.ownerToken !== ownerToken) {
    throw new Error(\`Lock stolen! mine=\${ownerToken}, disk=\${cur.ownerToken}\`);
  }
  appendFileSync(logPath, \`exit:\${id}:\${ownerToken}\\n\`, "utf8");
}, { timeoutMs: 10_000 });
`,
      "utf8",
    );

    const contenders = Array.from({ length: 6 }, (_, i) => {
      return new Promise((res, rej) => {
        const child = spawn(
          process.execPath,
          [contenderScript, lockPath, logPath, String(i)],
          {
            stdio: ["ignore", "pipe", "pipe"],
          },
        );
        let err = "";
        child.stderr.on("data", (c) => (err += String(c)));
        child.on("close", (code) => {
          if (code !== 0)
            rej(new Error(`Contender ${i} failed (${code}): ${err}`));
          else res();
        });
      });
    });

    await Promise.all(contenders);
    const lines = readFileSync(logPath, "utf8").trim().split(/\r?\n/);
    assert.equal(lines.length, 12);
    // Strict enter/exit pairing proves mutual exclusion and zero stolen/deleted locks!
    for (let i = 0; i < lines.length; i += 2) {
      const enterParts = lines[i].split(":");
      const exitParts = lines[i + 1].split(":");
      assert.equal(enterParts[0], "enter");
      assert.equal(exitParts[0], "exit");
      assert.equal(enterParts[1], exitParts[1]);
      assert.equal(enterParts[2], exitParts[2]);
    }
  });

  it("B2 (rotation consistency): concurrent readers succeed during active log rotation and recover when current.jsonl is absent", async () => {
    const ledgerDir = join(tmpRoot, "ledger-b2-rot");
    const prevSeg = process.env.SILVERMOON_EVENT_SEGMENT_SIZE;
    process.env.SILVERMOON_EVENT_SEGMENT_SIZE = "2";
    try {
      await initProject({ ledgerDir, slug: "b2-rot", goal: "rotation" });

      // Spawn 6 concurrent writers (triggering 3 rotations) + concurrent readers simultaneously
      const writers = Array.from(
        { length: 6 },
        (_, i) =>
          new Promise((res, rej) => {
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
              {
                env: cliEnv({ SILVERMOON_EVENT_SEGMENT_SIZE: "2" }),
                stdio: ["pipe", "pipe", "pipe"],
              },
            );
            child.stdin.end(`rot-${i}`);
            let err = "";
            child.stderr.on("data", (c) => (err += String(c)));
            child.on("close", (code) =>
              code === 0 ? res() : rej(new Error(err)),
            );
          }),
      );

      let readCount = 0;
      const readerLoop = (async () => {
        for (let i = 0; i < 15; i += 1) {
          const evs = readEvents(ledgerDir);
          assert.ok(evs.length >= 1);
          assert.equal(evs[evs.length - 1].seq, evs.length);
          readCount += 1;
          await new Promise((r) => setTimeout(r, 15));
        }
      })();

      await Promise.all([...writers, readerLoop]);
      assert.equal(readCount, 15);

      // Simulate crash right after renameSync(current.jsonl, sealedPath) before new current.jsonl is created
      const curPath = join(ledgerDir, "events", "current.jsonl");
      // Trigger one more write so seq=8 is sealed (since 1+6=7, +1=8 -> sealed 7-8)
      await addDirective({ ledgerDir, scope: "project", text: "seal-8" });
      unlinkSync(curPath);
      assert.equal(existsSync(curPath), false);

      // Reading without current.jsonl MUST succeed and return all 8 sealed events!
      const recovered = readEvents(ledgerDir);
      assert.equal(recovered.length, 8);
      assert.equal(loadLedgerState(ledgerDir).latestSeq, 8);
    } finally {
      if (prevSeg === undefined)
        delete process.env.SILVERMOON_EVENT_SEGMENT_SIZE;
      else process.env.SILVERMOON_EVENT_SEGMENT_SIZE = prevSeg;
    }
  });

  it("B4 (strict booleans): rejects string 'false' in TowerSpec boolean fields and rejects set-stage-approvers --clear=false", async () => {
    for (const field of ["skipped", "allowSelfReview", "waitForChildren"]) {
      assert.throws(
        () =>
          normalizeTowerSpec({
            stages: [
              {
                id: "s1",
                deliverable: "01-s1",
                proposer: "pm",
                approvers: [],
                [field]: "false",
              },
            ],
          }),
        /must be a boolean/,
      );
    }

    const ledgerDir = join(tmpRoot, "ledger-b4-bool");
    await initProject({ ledgerDir, slug: "b4-bool", goal: "test" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
    const t = await createTask({
      ledgerDir,
      title: "Bool CLI",
      towerJson: {
        stages: [
          {
            id: "s1",
            deliverable: "01-s1",
            proposer: "pm",
            approvers: ["arch"],
          },
        ],
      },
      activate: true,
    });

    const clearFalse = runCli(silvermoonBin, [
      "set-stage-approvers",
      "--ledger",
      ledgerDir,
      "--task",
      t.id,
      "--stage",
      "s1",
      "--clear=false",
      "--json",
    ]);
    assert.notEqual(clearFalse.status, 0);
    // Approvers MUST remain untouched!
    assert.deepEqual(
      loadLedgerState(ledgerDir).tasks.get(t.id).tower.stages[0].approvers,
      ["arch"],
    );
  });

  it("B6 (directive ack bounds): forbids overriding watermark in Runner mode and rejects future seq in manual mode", async () => {
    const ledgerDir = join(tmpRoot, "ledger-b6-ack");
    await initProject({ ledgerDir, slug: "b6-ack", goal: "test" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
    await setRoleModel({
      ledgerDir,
      harness: "copilot",
      role: "pm",
      model: "m1",
    });

    const t = await createTask({
      ledgerDir,
      title: "Ack Bounds",
      towerJson: {
        stages: [
          { id: "s1", deliverable: "01-s1", proposer: "pm", approvers: [] },
        ],
      },
      activate: true,
    });
    const d1 = await addDirective({
      ledgerDir,
      scope: "task",
      taskId: t.id,
      role: "pm",
      text: "Rule 1",
    });
    const draftDir = makeDraft(join(tmpRoot, "b6-ack-d"), "body");

    // 1. Manual mode with future seq > d1.seq MUST fail with INVALID_DIRECTIVE_ACK
    await assert.rejects(
      () =>
        proposeStage({
          ledgerDir,
          role: "pm",
          taskId: t.id,
          stageId: "s1",
          fromDir: draftDir,
          ackDirectiveSeq: d1.seq + 50,
        }),
      (err) => err.code === "INVALID_DIRECTIVE_ACK",
    );

    // 2. Runner dispatch mode must reject a different --ack-directives value.
    const pkt = (
      await computeNextAction(loadLedgerState(ledgerDir), {
        ledgerDir,
        adapter: "copilot",
        skillRoot,
      })
    ).parallelizable[0];
    await assert.rejects(
      () =>
        proposeStage({
          ledgerDir,
          role: "pm",
          taskId: t.id,
          stageId: "s1",
          fromDir: draftDir,
          dispatchPreconditions: pkt,
          ackDirectiveSeq: d1.seq + 1,
        }),
      (err) => err.code === "INVALID_DIRECTIVE_ACK",
    );
  });

  it("B8 (immutable wikiPath): DispatchPacket.wikiPath points to a frozen checkout matching wikiCid", async () => {
    const ledgerDir = join(tmpRoot, "ledger-b8-pkt");
    await initProject({ ledgerDir, slug: "b8-pkt", goal: "wiki" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
    await setRoleModel({
      ledgerDir,
      harness: "copilot",
      role: "pm",
      model: "m1",
    });

    const draft = await prepareWikiDraft({ ledgerDir });
    writeFileSync(
      join(draft.draftDir, "index.md"),
      "# Immutable Wiki v2\n",
      "utf8",
    );
    const upd = await updateWiki({
      ledgerDir,
      actor: "silvermoon",
      fromDir: draft.draftDir,
      expectedCid: draft.baseCid,
      summary: "v2",
    });

    await createTask({
      ledgerDir,
      title: "Wiki Check",
      towerJson: {
        stages: [
          { id: "s1", deliverable: "01-s1", proposer: "pm", approvers: [] },
        ],
      },
      activate: true,
    });

    const next = await computeNextAction(loadLedgerState(ledgerDir), {
      ledgerDir,
      adapter: "copilot",
      skillRoot,
    });
    const pkt = next.parallelizable[0];
    assert.equal(pkt.wikiCid, upd.cid);
    assert.equal(pkt.wikiPath, join(getObjectCacheRoot(ledgerDir), upd.cid));
    assert.equal(
      readFileSync(join(pkt.wikiPath, "index.md"), "utf8"),
      "# Immutable Wiki v2\n",
    );
  });

  it("B9 (mandatory worktree metadata): deleting .worktree-meta.json causes WORKSPACE_MISMATCH", async () => {
    const ledgerDir = join(tmpRoot, "ledger-b9-meta");
    await initProject({ ledgerDir, slug: "b9-meta", goal: "meta" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });

    const repo = join(tmpRoot, "repo-meta");
    initGitRepo(repo);

    const t = await createTask({
      ledgerDir,
      title: "Meta Check",
      templateId: "feature",
      workspace: { mode: "git-worktree", path: repo },
      activate: true,
    });

    const task = loadLedgerState(ledgerDir).tasks.get(t.id);
    const storage = resolveStorage({
      homeDir: join(tmpRoot, "worktree-home"),
      ledgerOption: ledgerDir,
    });
    const rt = await resolveWorkspaceRuntime(ledgerDir, task, {
      ensure: true,
      storage,
    });
    assert.ok(existsSync(rt.worktreePath));

    const metaPath = getTaskWorktreeMetaPath(ledgerDir, t.id);
    assert.ok(existsSync(metaPath));
    unlinkSync(metaPath);

    await assert.rejects(
      () => resolveWorkspaceRuntime(ledgerDir, task, { ensure: true, storage }),
      (err) => err.code === "WORKSPACE_MISMATCH",
    );
  });

  it("B1 (OS mutex): ignores leftover dead main & .reclaim files and auto-releases immediately when holder is killed", async () => {
    // Part 1: Leftover dead main lock + .reclaim file on disk do not break OS mutex serialization
    const lockPath = join(tmpRoot, "b1-os-leftover.lock");
    writeFileSync(
      lockPath,
      JSON.stringify({ ownerToken: "dead-1", pid: 999999 }) + "\n",
      "utf8",
    );
    writeFileSync(
      `${lockPath}.reclaim`,
      JSON.stringify({ pid: 999998 }) + "\n",
      "utf8",
    );

    const acquired = await withExclusiveLock(
      lockPath,
      async ({ ownerToken }) => {
        assert.ok(ownerToken);
        return true;
      },
    );
    assert.equal(acquired, true);

    // Part 2: Holder process is forcibly killed -> OS kernel auto-releases mutex -> waiting process acquires immediately
    const killLockPath = join(tmpRoot, "b1-os-kill.lock");
    const holderScript = join(tmpRoot, "lock-holder.mjs");
    writeFileSync(
      holderScript,
      `import { withExclusiveLock } from ${JSON.stringify(`file:///${join(skillRoot, "lib", "core.mjs").replace(/\\/g, "/")}`)};
await withExclusiveLock(process.argv[2], async () => {
  process.stdout.write("HELD\\n");
  await new Promise(() => {}); // hold forever until killed
}, { timeoutMs: 5000 });
`,
      "utf8",
    );

    const holder = spawn(process.execPath, [holderScript, killLockPath], {
      stdio: ["ignore", "pipe", "pipe"],
    });

    await new Promise((resolveHeld, rejectHeld) => {
      let out = "";
      holder.stdout.on("data", (c) => {
        out += String(c);
        if (out.includes("HELD")) resolveHeld();
      });
      holder.on("error", rejectHeld);
      holder.on("close", (code) => {
        if (!out.includes("HELD"))
          rejectHeld(new Error(`Holder exited early: ${code}`));
      });
    });

    // While holder is alive, acquiring with short timeout MUST fail with LOCK_TIMEOUT
    await assert.rejects(
      () => withExclusiveLock(killLockPath, async () => {}, { timeoutMs: 120 }),
      (err) => err.code === "LOCK_TIMEOUT",
    );

    // Start waiting acquisition, then forcibly kill holder
    const waitPromise = withExclusiveLock(
      killLockPath,
      async ({ ownerToken }) => ownerToken,
      {
        timeoutMs: 5_000,
      },
    );
    holder.kill("SIGKILL");

    const newOwnerToken = await waitPromise;
    assert.ok(
      newOwnerToken,
      "Waiting process must immediately acquire OS mutex after holder is killed",
    );
  });

  it("B6 (Runner future watermark): rejects dispatch with directiveWatermarkSeq ahead of current max relevant directive", async () => {
    const ledgerDir = join(tmpRoot, "ledger-b6-future");
    await initProject({ ledgerDir, slug: "b6-future", goal: "test" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
    await setRoleModel({
      ledgerDir,
      harness: "copilot",
      role: "pm",
      model: "m1",
    });

    const t = await createTask({
      ledgerDir,
      title: "Future Watermark",
      towerJson: {
        stages: [
          { id: "s1", deliverable: "01-s1", proposer: "pm", approvers: [] },
        ],
      },
      activate: true,
    });
    const draftDir = makeDraft(join(tmpRoot, "b6-future-d"), "body");
    const pkt = (
      await computeNextAction(loadLedgerState(ledgerDir), {
        ledgerDir,
        adapter: "copilot",
        skillRoot,
      })
    ).parallelizable[0];

    // Forged future directiveWatermarkSeq (> actualMaxDir which is 0) MUST be rejected!
    await assert.rejects(
      () =>
        proposeStage({
          ledgerDir,
          role: "pm",
          taskId: t.id,
          stageId: "s1",
          fromDir: draftDir,
          dispatchPreconditions: { ...pkt, directiveWatermarkSeq: 999 },
        }),
      (err) => err.code === "INVALID_DIRECTIVE_ACK",
    );

    // Negative or non-integer directiveWatermarkSeq MUST be rejected!
    await assert.rejects(
      () =>
        proposeStage({
          ledgerDir,
          role: "pm",
          taskId: t.id,
          stageId: "s1",
          fromDir: draftDir,
          dispatchPreconditions: { ...pkt, directiveWatermarkSeq: -1 },
        }),
      (err) => err.code === "INVALID_DISPATCH_PRECONDITIONS",
    );
  });

  it("B1 (flock path separation): .flock path is strictly distinct from metadata lockPath and never replaced or unlinked", async () => {
    const lockPath = join(tmpRoot, "b1-flock-sep.lock");
    const flockPath = resolveFlockPath(lockPath);
    assert.notEqual(flockPath, lockPath);
    assert.equal(flockPath, `${lockPath}.flock`);

    // Pre-create a sentinel .flock file and verify withExclusiveLock never renames or deletes it
    writeFileSync(flockPath, "sentinel-inode", "utf8");
    await withExclusiveLock(lockPath, async () => {
      assert.equal(readFileSync(flockPath, "utf8"), "sentinel-inode");
      assert.ok(
        existsSync(lockPath),
        "Diagnostic metadata should be written to lockPath, not .flock",
      );
    });
    assert.equal(
      existsSync(lockPath),
      false,
      "Diagnostic metadata lockPath is cleaned on release",
    );
    assert.equal(
      existsSync(flockPath),
      true,
      ".flock file MUST NEVER be unlinked on release",
    );
    assert.equal(readFileSync(flockPath, "utf8"), "sentinel-inode");
  });

  it("composeDispatchPrompt emits a compact scannable first-line headline", () => {
    const withTitle = composeDispatchPrompt({
      role: "dev",
      action: "propose",
      stageId: "impl",
      taskId: 42,
      taskTitle: "Add dark mode toggle",
      cliPath: "/bin/silvermoon.mjs",
      ledgerDir: "/tmp/ledger",
    });
    const withTitleLines = withTitle.split("\n");
    assert.equal(
      withTitleLines[0],
      "[dev] propose impl #42: Add dark mode toggle",
    );
    assert.ok(
      withTitle.includes(
        'You are acting as role "dev" for Silvermoon Task #42 (Add dark mode toggle).',
      ),
    );

    const withoutTitle = composeDispatchPrompt({
      role: "qa",
      action: "review",
      stageId: "verify",
      taskId: 7,
      taskTitle: "",
      cliPath: "/bin/silvermoon.mjs",
      ledgerDir: "/tmp/ledger",
    });
    assert.equal(withoutTitle.split("\n")[0], "[qa] review verify #7");
    assert.ok(
      withoutTitle.includes(
        'You are acting as role "qa" for Silvermoon Task #7.',
      ),
    );
  });
});
