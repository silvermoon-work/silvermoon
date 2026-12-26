import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { after, describe, it } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  activateTask,
  approveStage,
  closeTask,
  computeNextAction,
  createTask,
  detectJointDependencyCycle,
  getContextFilePath,
  getLedgerLockPath,
  importPreset,
  initProject,
  loadLedgerState,
  prepareDraftDir,
  prepareWikiDraft,
  proposeStage,
  readEvents,
  retireRole,
  setRoleModel,
  setTaskDeps,
  updateStage,
  updateWiki,
  withExclusiveLock,
} from "../lib/core.mjs";
import { cliEnv } from "./cli-env.mjs";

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

const closureTower = (approvers = ["arch"], proposer = "pm") => ({
  stages: [
    {
      id: "work",
      deliverable: "work",
      proposer,
      approvers,
      waitForChildren: true,
    },
  ],
});

async function closureFixture(name) {
  const ledgerDir = join(tmpRoot, `closure-${name}`);
  const home = join(tmpRoot, `home-${name}`);
  mkdirSync(home);
  await initProject({ ledgerDir, slug: name, goal: "test" });
  await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
  for (const role of ["pm", "arch"]) {
    await setRoleModel({ ledgerDir, harness: "copilot", role, model: "test" });
  }
  const env = cliEnv({ SILVERMOON_HOME: home });
  const bin = join(skillRoot, "bin", "silvermoon.mjs");
  return {
    ledgerDir,
    home,
    bin,
    env,
    create: (title, options) => createTask({ ledgerDir, title, ...options }),
    state: () => loadLedgerState(ledgerDir),
    next: (opts) =>
      computeNextAction(loadLedgerState(ledgerDir), {
        ledgerDir,
        adapter: "copilot",
        skillRoot,
        ...opts,
      }),
    cli: (args, { input = "", dispatch, nodeArgs = [], envExtra = {} } = {}) =>
      new Promise((resolvePromise, rejectPromise) => {
        const child = spawn(
          process.execPath,
          [...nodeArgs, bin, ...args, "--ledger", ledgerDir, "--json"],
          {
            env: {
              ...env,
              ...envExtra,
              ...(dispatch
                ? {
                    SILVERMOON_DISPATCH_ID: dispatch.dispatchId,
                    SILVERMOON_DISPATCH_PRECONDITIONS: JSON.stringify(dispatch),
                  }
                : {}),
            },
            stdio: ["pipe", "pipe", "pipe"],
            timeout: 10_000,
          },
        );
        const stdout = [];
        const stderr = [];
        child.stdout.on("data", (chunk) => stdout.push(chunk));
        child.stderr.on("data", (chunk) => stderr.push(chunk));
        child.stdin.on("error", rejectPromise);
        child.stdin.end(input);
        child.on("error", rejectPromise);
        child.on("close", (status, signal) => {
          const out = Buffer.concat(stdout).toString("utf8");
          const err = Buffer.concat(stderr).toString("utf8");
          if (signal)
            rejectPromise(new Error(`CLI terminated by ${signal}: ${err}`));
          else resolvePromise({ status, out, err });
        });
      }),
  };
}

function assertCliCode(result, code) {
  assert.notEqual(result.status, 0, result.out);
  assert.equal(JSON.parse(result.err).code, code, result.err);
}

describe("dependency edit graphs and transaction races", () => {
  it("reports closed paths in wait order and only replaces explicit edges", async () => {
    const { ledgerDir, create, cli, state } =
      await closureFixture("dep-cycles");
    const a = await create("Source");
    const b = await create("Direct", { dependsOn: [a.id] });
    const c = await create("Indirect", { dependsOn: [b.id] });
    const child = await create("Blocking", { parentId: a.id });
    const nonBlocking = await create("Nonblocking", {
      parentId: a.id,
      blocksParent: false,
      relatedTo: [a.id],
    });
    const edit = (taskId, ...args) =>
      cli(["set-task-deps", "--task", taskId, ...args]);
    assert.equal((await edit(a.id, "--add", child.id)).status, 0);

    const expectCycle = async (source, args, path) => {
      const before = state();
      const result = await edit(source, ...args);
      assertCliCode(result, "DEPENDENCY_CYCLE");
      const error = JSON.parse(result.err);
      assert.deepEqual(error.details.cycle, path);
      assert.ok(error.error.includes(path.join(" -> ")));
      assert.equal(state().latestSeq, before.latestSeq);
      assert.deepEqual(state().tasks, before.tasks);
    };
    await expectCycle(a.id, ["--add", b.id], [a.id, b.id, a.id]);
    await expectCycle(
      a.id,
      ["--remove", child.id, "--add", c.id],
      [a.id, c.id, b.id, a.id],
    );
    assert.equal((await edit(a.id, "--remove", child.id)).status, 0);
    await expectCycle(child.id, ["--add", a.id], [child.id, a.id, child.id]);
    assert.equal((await edit(nonBlocking.id, "--add", a.id)).status, 0);

    const old = await create("Old dependency");
    const leaf = await create("New leaf");
    const replacement = await create("Replacement", { dependsOn: [leaf.id] });
    await setTaskDeps({ ledgerDir, taskId: a.id, add: [old.id] });
    const seq = state().latestSeq;
    const mixed = await edit(a.id, "--remove", old.id, "--add", replacement.id);
    assert.equal(mixed.status, 0, mixed.err);
    assert.deepEqual(
      readEvents(ledgerDir)
        .slice(seq)
        .map(({ type, payload }) => ({ type, payload })),
      [
        {
          type: "task.dependencies.updated",
          payload: { taskId: a.id, dependsOn: [replacement.id] },
        },
      ],
    );
  });

  it("serializes concurrent writers without closing a cycle or losing compatible additions", async () => {
    const { ledgerDir, create, cli, state, next } =
      await closureFixture("dep-races");
    const a = await create("A");
    const b = await create("B");
    const x = await create("X");
    const y = await create("Y");
    const add = (source, target) =>
      cli(["set-task-deps", "--task", source.id, "--add", target.id]);
    let seq = state().latestSeq;
    const cycle = await Promise.all([add(a, b), add(b, a)]);
    assert.equal(cycle.filter((r) => r.status === 0).length, 1);
    assertCliCode(
      cycle.find((r) => r.status !== 0),
      "DEPENDENCY_CYCLE",
    );
    assert.equal(state().latestSeq, seq + 1);
    assert.equal(
      detectJointDependencyCycle(state().tasks.values()).hasCycle,
      false,
    );

    seq = state().latestSeq;
    const compatible = await Promise.all([add(a, x), add(a, y)]);
    for (const result of compatible) assert.equal(result.status, 0, result.err);
    assert.equal(state().latestSeq, seq + 2);
    assert.deepEqual(
      state()
        .tasks.get(a.id)
        .dependsOn.filter((id) => id !== b.id)
        .sort(),
      [x.id, y.id],
    );

    for (const terminal of ["closed", "completed"]) {
      const source = await create(`Race to ${terminal}`, {
        towerJson: closureTower(),
        activate: true,
      });
      if (terminal === "completed") {
        await proposeStage({
          ledgerDir,
          taskId: source.id,
          stageId: "work",
          role: "pm",
          fromDir: makeDraft(join(tmpRoot, "dep-race-approval"), "Evidence"),
        });
      }
      const dispatch = (await next()).parallelizable.find(
        (pkt) => pkt.taskId === source.id,
      );
      const complete =
        terminal === "closed"
          ? cli(
              [
                "close-task",
                "--task",
                source.id,
                "--resolution",
                "obsolete",
                "--reason",
                "-",
              ],
              { input: "Race to close" },
            )
          : cli(
              [
                "worker",
                "--as",
                "arch",
                "approve-stage",
                "--task",
                source.id,
                "--stage",
                "work",
              ],
              { dispatch },
            );
      const [ended, updated] = await Promise.all([complete, add(source, x)]);
      if (updated.status !== 0) {
        assertCliCode(updated, "INVALID_STATE");
        assert.equal(ended.status, 0, ended.err);
        assert.equal(state().tasks.get(source.id).status, terminal);
        assert.deepEqual(state().tasks.get(source.id).dependsOn, []);
      } else {
        assert.deepEqual(state().tasks.get(source.id).dependsOn, [x.id]);
        if (terminal === "completed") {
          assertCliCode(ended, "STALE_DISPATCH");
          assert.equal(state().tasks.get(source.id).status, "active");
        } else {
          assert.equal(ended.status, 0, ended.err);
          const events = readEvents(ledgerDir);
          const update = events.find(
            (ev) => ev.seq === JSON.parse(updated.out).seq,
          );
          const closure = events.find(
            (ev) =>
              ev.type === "task.closed" && ev.payload.taskId === source.id,
          );
          assert.ok(update.seq < closure.seq);
        }
      }
    }
  });

  it("detects cycles at the end of a 2,000-task chain", () => {
    const tasks = Array.from({ length: 2000 }, (_, i) => ({
      id: String(i + 1),
      dependsOn: i === 1999 ? [] : [String(i + 2)],
    }));
    assert.equal(detectJointDependencyCycle(tasks).hasCycle, false);
    tasks.at(-1).dependsOn = ["1"];
    const { cycle } = detectJointDependencyCycle(tasks);
    assert.equal(cycle.length, 2001);
    assert.equal(cycle[0], cycle.at(-1));
  });
});

describe("closure dispatch and transaction boundaries", () => {
  it("TC-D1–D3: stale proposes, reviews, auxiliary Worker writes and context publication leave no changes", async () => {
    const { ledgerDir, create, cli, next, state } =
      await closureFixture("stale");
    const staged = closureTower();
    staged.stages.push({
      id: "optional",
      deliverable: "optional",
      proposer: "pm",
      approvers: [],
      skipped: true,
    });
    const target = await create("Separate task", { towerJson: staged });

    for (const action of ["propose", "approve", "reject"]) {
      const source = await create(`Stale ${action}`, {
        towerJson: closureTower(),
        activate: true,
      });
      const draft = await prepareDraftDir({
        ledgerDir,
        task: state().tasks.get(source.id),
        role: "pm",
        stageId: "work",
      });
      writeFileSync(join(draft.deliverableDir, "index.md"), "# Test draft\n");
      writeFileSync(
        join(draft.draftDir, "context", "draft.md"),
        "# Unpublished note\n",
      );
      if (action !== "propose") {
        await proposeStage({
          ledgerDir,
          taskId: source.id,
          stageId: "work",
          role: "pm",
          fromDir: draft.deliverableDir,
        });
      }
      const dispatch = (await next()).parallelizable.find(
        (pkt) => pkt.taskId === source.id,
      );
      assert.ok(dispatch);
      const preTask = state().tasks.get(source.id);
      const view = join(ledgerDir, "tasks", source.id, "work");
      const publishedBefore = existsSync(view)
        ? readFileSync(join(view, "index.md"), "utf8")
        : null;
      const contextPath = getContextFilePath(
        ledgerDir,
        source.id,
        dispatch.role,
      );
      writeFileSync(contextPath, "# Published note\n");
      const contextDraft =
        dispatch.role === "pm"
          ? draft
          : await prepareDraftDir({
              ledgerDir,
              task: preTask,
              role: dispatch.role,
              stageId: "work",
            });
      writeFileSync(
        join(contextDraft.draftDir, "context", "draft.md"),
        "# Must not publish\n",
      );
      const closed = await cli(
        [
          "close-task",
          "--task",
          source.id,
          "--resolution",
          "obsolete",
          "--reason",
          "-",
        ],
        { input: "No longer needed" },
      );
      assert.equal(closed.status, 0, closed.err);
      assert.equal(
        state().tasks.get(source.id).dispatchEpoch,
        preTask.dispatchEpoch + 1,
      );
      const before = readEvents(ledgerDir);
      const preconditions = state();
      const worker = ["worker", "--as", dispatch.role];
      const stage = ["--task", source.id, "--stage", "work"];
      const submission =
        action === "propose"
          ? ["--from", draft.deliverableDir]
          : [
              "--proposal",
              String(dispatch.expectedProposalId),
              ...(action === "reject" ? ["--reason", "-"] : []),
            ];
      assertCliCode(
        await cli([...worker, `${action}-stage`, ...stage, ...submission], {
          dispatch,
          input: "Old review",
        }),
        "STALE_DISPATCH",
      );
      const auxiliary = [
        ["create-task", "--title", "Must not create", "--related", target.id],
        ["enable-stage", "--task", target.id, "--stage", "optional"],
        [
          "add-approver",
          "--task",
          target.id,
          "--stage",
          "work",
          "--approver",
          "qa",
        ],
        [
          "commit-context",
          "--task",
          source.id,
          "--from",
          contextDraft.draftDir,
          "--cleanup",
        ],
      ];
      for (const args of auxiliary) {
        assertCliCode(
          await cli([...worker, ...args], { dispatch }),
          "STALE_DISPATCH",
        );
        assertCliCode(
          await cli([...worker, ...args], {
            envExtra: { SILVERMOON_DISPATCH_ID: dispatch.dispatchId },
          }),
          "INVALID_DISPATCH_ENV",
        );
      }
      assertCliCode(
        await cli([...worker, ...auxiliary[0]], {
          envExtra: { SILVERMOON_DISPATCH_PRECONDITIONS: "{}" },
        }),
        "INVALID_DISPATCH_PRECONDITIONS",
      );
      assert.deepEqual(readEvents(ledgerDir), before);
      assert.deepEqual(state().tasks, preconditions.tasks);
      assert.deepEqual(
        state().directiveWatermarks,
        preconditions.directiveWatermarks,
      );
      assert.ok(existsSync(draft.draftDir));
      assert.ok(existsSync(contextDraft.draftDir));
      assert.equal(
        existsSync(view) ? readFileSync(join(view, "index.md"), "utf8") : null,
        publishedBefore,
      );
      assert.equal(readFileSync(contextPath, "utf8"), "# Published note\n");
      assert.ok(
        !(await next()).parallelizable.some((pkt) => pkt.taskId === source.id),
      );
    }

    const live = await create("New source epoch", {
      towerJson: closureTower(),
      activate: true,
    });
    const dispatch = (await next()).parallelizable.find(
      (pkt) => pkt.taskId === live.id,
    );
    await create("Changes the source epoch", { parentId: live.id });
    assertCliCode(
      await cli(
        ["worker", "--as", "pm", "create-task", "--title", "Old epoch"],
        { dispatch },
      ),
      "STALE_DISPATCH",
    );
    for (const args of [
      ["create-task", "--title", "Manual backlog", "--related", target.id],
      ["enable-stage", "--task", target.id, "--stage", "optional"],
      [
        "add-approver",
        "--task",
        target.id,
        "--stage",
        "work",
        "--approver",
        "qa",
      ],
    ]) {
      const result = await cli(["worker", "--as", "pm", ...args]);
      assert.equal(result.status, 0, result.err);
    }
  });

  it("TC-D4: competing closes and both last-approval orders append exactly one matching event", async (t) => {
    const { ledgerDir, create, cli, next, state } =
      await closureFixture("atomic");
    const close = (id) =>
      cli(
        [
          "close-task",
          "--task",
          id,
          "--resolution",
          "obsolete",
          "--reason",
          "-",
        ],
        { input: "No longer needed" },
      );
    const race = await create("Two writers");
    const prior = readEvents(ledgerDir).length;
    let runs;
    await withExclusiveLock(getLedgerLockPath(ledgerDir), async () => {
      runs = Promise.all([close(race.id), close(race.id)]);
      await delay(150);
    });
    const results = await runs;
    assert.equal(results.filter((r) => r.status === 0).length, 1);
    assertCliCode(
      results.find((r) => r.status !== 0),
      "INVALID_STATE",
    );
    const tail = readEvents(ledgerDir).slice(prior);
    assert.deepEqual(
      tail.map((ev) => [ev.type, ev.payload.taskId]),
      [["task.closed", race.id]],
    );
    assert.equal(state().tasks.get(race.id).status, "closed");
    t.diagnostic(
      "TC-D4 double close: one success, one INVALID_STATE, one task.closed",
    );

    for (const approveFirst of [true, false]) {
      const task = await create("Concurrent final approval", {
        towerJson: closureTower(),
        activate: true,
      });
      const fromDir = makeDraft(
        join(tmpRoot, `close-last-approve-${task.id}`),
        "Evidence",
      );
      await proposeStage({
        ledgerDir,
        taskId: task.id,
        stageId: "work",
        role: "pm",
        fromDir,
      });
      const packet = (await next()).parallelizable.find(
        (pkt) => pkt.taskId === task.id,
      );
      assert.equal(packet.role, "arch");
      const approve = () =>
        cli(
          [
            "worker",
            "--as",
            "arch",
            "approve-stage",
            "--task",
            task.id,
            "--stage",
            "work",
          ],
          { dispatch: packet },
        );
      const seq0 = readEvents(ledgerDir).length;
      const first = approveFirst ? await approve() : await close(task.id);
      assert.equal(first.status, 0, first.err);
      const seq1 = readEvents(ledgerDir).length;
      assert.equal(seq1, seq0 + 1);
      const [ev] = readEvents(ledgerDir).slice(seq0);
      const current = state().tasks.get(task.id);
      if (approveFirst) {
        assert.equal(ev.type, "stage.approved");
        assert.equal(ev.payload.taskId, task.id);
        assert.equal(ev.payload.stageId, packet.stageId);
        assert.equal(ev.payload.proposalId, packet.expectedProposalId);
        assert.equal(ev.payload.dispatchId, packet.dispatchId);
        assert.equal(current.tower.stages[0].currentConsensusId, ev.seq);
        assert.equal(current.status, "completed");
        assertCliCode(await close(task.id), "INVALID_STATE");
        t.diagnostic(
          `TC-D4 order A: only stage.approved seq=${ev.seq}, consensusId=${ev.seq}, completed; close rejected`,
        );
      } else {
        assert.equal(ev.type, "task.closed");
        assert.equal(ev.payload.taskId, task.id);
        assert.equal(current.status, "closed");
        assert.equal(current.dispatchEpoch, packet.dispatchEpoch + 1);
        assert.equal(current.tower.stages[0].currentConsensusId, null);
        assertCliCode(await approve(), "STALE_DISPATCH");
        t.diagnostic(
          `TC-D4 order B: only task.closed seq=${ev.seq}, old approval rejected`,
        );
      }
      assert.equal(readEvents(ledgerDir).length, seq1);
      assert.deepEqual(state().tasks.get(task.id), current);
    }
  });

  it("TC-D5: a closure after planning causes the Runner to discard the batch before spawning", async (t) => {
    const { ledgerDir, home, bin, create, cli, state } =
      await closureFixture("launch");
    const task = await create("About to launch", {
      towerJson: closureTower(),
      activate: true,
    });
    const planned = join(home, "planned.json");
    const launched = join(home, "launched.json");
    const adapterScript = join(home, "adapter.mjs");
    writeFileSync(
      adapterScript,
      `
import { writeFileSync } from "node:fs";
let input = "";
for await (const chunk of process.stdin) input += chunk;
if (input) writeFileSync(${JSON.stringify(launched)}, input);
`,
    );
    writeFileSync(
      join(home, "config.json"),
      JSON.stringify({
        adapters: {
          fake: { executable: process.execPath, args: [adapterScript] },
        },
      }),
    );
    await setRoleModel({
      ledgerDir,
      harness: "fake",
      role: "pm",
      model: "fake-model",
    });

    // Close after planning, before the Runner takes the launch lock.
    const coreUrl = pathToFileURL(join(skillRoot, "lib", "core.mjs")).href;
    const boundary = join(home, "boundary.mjs");
    writeFileSync(
      boundary,
      `
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { computeNextAction as plan } from ${JSON.stringify(coreUrl)};
export * from ${JSON.stringify(coreUrl)};
export async function computeNextAction(...args) {
  const next = await plan(...args);
  const selected = next.parallelizable.find((pkt) => pkt.taskId === ${JSON.stringify(task.id)});
  if (selected) {
    writeFileSync(${JSON.stringify(planned)}, JSON.stringify({ taskId: selected.taskId, dispatchId: selected.dispatchId }));
    const closure = spawnSync(process.execPath, [
      ${JSON.stringify(bin)}, "close-task", "--ledger", selected.ledgerDir, "--task", selected.taskId,
      "--resolution", "obsolete", "--reason", "-", "--json",
    ], { input: "Closed at launch boundary", encoding: "utf8", timeout: 5000 });
    if (closure.status !== 0) throw new Error(closure.stderr || closure.error?.message);
  }
  return next;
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
    if (specifier === "../lib/core.mjs" && context.parentURL === ${JSON.stringify(pathToFileURL(bin).href)}) {
      return { url: ${JSON.stringify(pathToFileURL(boundary).href)}, shortCircuit: true };
    }
    return next(specifier, context);
  },
});
`,
    );
    const result = await cli(["run", "--adapter", "fake"], {
      nodeArgs: ["--import", pathToFileURL(preload).href],
    });
    assert.equal(result.status, 0, result.err);
    const old = JSON.parse(readFileSync(planned, "utf8"));
    assert.equal(old.taskId, task.id);
    assert.ok(old.dispatchId);
    assert.equal(existsSync(launched), false);
    const outcome = JSON.parse(result.out);
    assert.equal(outcome.stopReason, "done");
    assert.equal(outcome.stepsExecuted, 0);
    assert.deepEqual(outcome.dispatches, []);
    assert.equal(state().tasks.get(task.id).status, "closed");
    t.diagnostic(
      `TC-D5 old plan ${old.dispatchId}: zero launches; recomputation returned done`,
    );
  });
});

describe("closure dependency and child gates", () => {
  it("TC-E0: all four resolutions release both waits without supplying parent consensus", async (t) => {
    const { ledgerDir, create, next, state } =
      await closureFixture("four-gates");
    const delivered = await create("Delivered target", {
      towerJson: closureTower([]),
      activate: true,
    });
    const main = await create("Active duplicate target", {
      towerJson: closureTower(),
      activate: true,
    });
    const fromDir = makeDraft(
      join(tmpRoot, "close-four-gates-draft"),
      "Work evidence",
    );
    const propose = (taskId, dispatchPreconditions) =>
      proposeStage({
        ledgerDir,
        taskId,
        stageId: "work",
        role: "pm",
        fromDir,
        dispatchPreconditions,
      });
    await propose(delivered.id);
    for (const resolution of [
      `resolved-in:${delivered.id}`,
      `duplicate-to:${main.id}`,
      "wont-fix",
      "obsolete",
    ]) {
      const dep = await create("Blocking dependency");
      const dependent = await create("Dependent", {
        towerJson: closureTower(),
        dependsOn: [dep.id],
        activate: true,
      });
      const parent = await create("Wait for child", {
        towerJson: closureTower(),
        activate: true,
      });
      const child = await create("Blocking child", { parentId: parent.id });
      const targets = [dependent.id, parent.id];
      const ready = async () =>
        (await next()).parallelizable
          .filter((p) => p.action === "propose" && targets.includes(p.taskId))
          .map((p) => p.taskId);
      assert.deepEqual(await ready(), []);
      await assert.rejects(() => propose(dependent.id), {
        code: "DEPENDENCIES_INCOMPLETE",
      });
      await assert.rejects(() => propose(parent.id), {
        code: "CHILDREN_INCOMPLETE",
      });
      for (const { id } of [dep, child]) {
        await closeTask({
          ledgerDir,
          taskId: id,
          resolution,
          reason: "Release wait only",
        });
      }
      assert.deepEqual(await ready(), targets);
      for (const id of targets) {
        assert.equal(
          state().tasks.get(id).tower.stages[0].currentConsensusId,
          null,
        );
        await propose(id);
        const task = state().tasks.get(id);
        assert.equal(task.status, "active");
        assert.equal(task.tower.stages[0].currentConsensusId, null);
      }
      t.diagnostic(
        `TC-E0 ${resolution}: scheduler and both stage gates released`,
      );
    }
    assert.equal(state().tasks.get(main.id).status, "active");
  });

  it("TC-E1–E4: waits for all remaining edges, preserves consensus, stops propagation at closed ancestors and counts terminal tasks separately", async () => {
    const { ledgerDir, create, next, state } =
      await closureFixture("multi-gates");
    assert.equal((await next()).reason, "no-tasks");
    const main = await create("Duplicate target remains pending");
    assert.equal((await next()).reason, "no-active-tasks");
    const dep1 = await create("First dependency");
    const dep2 = await create("Second dependency");
    const ready = async (id) =>
      (await next()).parallelizable.some((p) => p.taskId === id);
    const close = (taskId, resolution = "obsolete") =>
      closeTask({ ledgerDir, taskId, resolution, reason: "No further work" });
    const dependent = await create("Dependent", {
      towerJson: closureTower([]),
      dependsOn: [dep1.id, dep2.id],
      activate: true,
    });
    const twoStages = closureTower();
    twoStages.stages.unshift({
      id: "prep",
      deliverable: "prep",
      proposer: "pm",
      approvers: [],
    });
    const parent = await create("Parent with multiple waits", {
      towerJson: twoStages,
      activate: true,
    });
    const c1 = await create("Blocking child one", { parentId: parent.id });
    const c2 = await create("Blocking child two", {
      parentId: parent.id,
      towerJson: closureTower(),
      activate: true,
    });
    const nonBlocking = await create("Non-blocking child", {
      parentId: parent.id,
      blocksParent: false,
    });
    const fromDir = makeDraft(
      join(tmpRoot, "close-multi-gates-draft"),
      "Work evidence",
    );
    const propose = (taskId, stageId = "work", dispatchPreconditions = null) =>
      proposeStage({
        ledgerDir,
        taskId,
        stageId,
        role: "pm",
        fromDir,
        dispatchPreconditions,
      });
    const prepDispatch = (await next()).parallelizable.find(
      (p) => p.taskId === parent.id,
    );
    const epoch = prepDispatch.dispatchEpoch;
    await close(nonBlocking.id);
    assert.equal(state().tasks.get(parent.id).dispatchEpoch, epoch);
    await close(c1.id);
    assert.equal(state().tasks.get(parent.id).dispatchEpoch, epoch + 1);
    await assert.rejects(() => propose(parent.id, "prep", prepDispatch), {
      code: "STALE_DISPATCH",
    });
    await propose(parent.id, "prep");
    const prep = state().tasks.get(parent.id).tower.stages[0];
    assert.ok(prep.currentConsensusId);
    assert.equal(await ready(parent.id), false);
    await assert.rejects(() => propose(parent.id), {
      code: "CHILDREN_INCOMPLETE",
    });
    await close(c2.id);
    assert.equal(await ready(parent.id), true);
    assert.deepEqual(state().tasks.get(parent.id).tower.stages[0], prep);
    await propose(parent.id);
    assert.equal(
      state().tasks.get(parent.id).tower.stages[1].currentConsensusId,
      null,
    );

    await close(dep1.id, `duplicate-to:${main.id}`);
    assert.equal(await ready(dependent.id), false);
    await assert.rejects(() => propose(dependent.id), {
      code: "DEPENDENCIES_INCOMPLETE",
    });
    await close(dep2.id, "wont-fix");
    assert.equal(await ready(dependent.id), true);
    await propose(dependent.id);
    assert.equal(state().tasks.get(dependent.id).status, "completed");
    assert.equal(state().tasks.get(main.id).status, "backlog");

    const ancestor = await create("Closed ancestor", {
      towerJson: closureTower(),
      activate: true,
    });
    const liveChild = await create("Still scheduled", {
      parentId: ancestor.id,
      towerJson: closureTower([]),
      activate: true,
    });
    const waiting = await create("Still backlog", { parentId: ancestor.id });
    const before = state();
    await close(ancestor.id);
    const frozen = state().tasks.get(ancestor.id);
    for (const { id } of [liveChild, waiting])
      assert.deepEqual(state().tasks.get(id), before.tasks.get(id));
    assert.equal(await ready(liveChild.id), true);
    await propose(liveChild.id);
    assert.deepEqual(state().tasks.get(ancestor.id), frozen);

    const qaOnly = await create("Last QA tower", {
      towerJson: closureTower([], "qa"),
    });
    await assert.rejects(() => retireRole({ ledgerDir, id: "qa" }));
    await close(qaOnly.id);
    await retireRole({ ledgerDir, id: "qa" });
    for (const { id } of [parent, waiting, main]) await close(id);
    const end = await next();
    assert.equal(end.kind, "done");
    assert.equal(end.completedCount, 2);
    assert.equal(end.closedCount, state().tasks.size - 2);
    assert.deepEqual(end.parallelizable, []);
  });
});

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
          { env: cliEnv(), stdio: ["pipe", "pipe", "pipe"] },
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
