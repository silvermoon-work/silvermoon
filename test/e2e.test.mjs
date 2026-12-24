import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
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
  approveStage,
  cleanupTaskWorktree,
  composeDispatchPrompt,
  computeNextAction,
  configureTower,
  createTask,
  importPreset,
  initProject,
  loadLedgerState,
  normalizeTowerSpec,
  proposeStage,
  rejectStage,
  resolveAdapter,
  resolveBoundModel,
  resolveObject,
  setRoleModel,
  setStageApprovers,
  setTower,
} from "../lib/core.mjs";
import { cliEnv } from "./cli-env.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const skillRoot = resolve(__dirname, "..");
const silvermoonBin = join(skillRoot, "bin", "silvermoon.mjs");

const tmpRoot = join(
  skillRoot,
  ".test-tmp",
  `e2e-${process.pid}-${Date.now()}`,
);
mkdirSync(tmpRoot, { recursive: true });

after(() => {
  rmSync(tmpRoot, { recursive: true, force: true });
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
    json() {
      return JSON.parse(this.stdout);
    },
  };
}

function createMockAdapterScript(filePath) {
  // Deterministic mock adapter: reads DispatchPacket on stdin, uses silvermoon worker to propose or approve
  const code = `#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

let raw = "";
for await (const chunk of process.stdin) raw += chunk;
const pkt = JSON.parse(raw);

const base = [pkt.cliPath, "worker", "--as", pkt.role, "--ledger", pkt.ledgerDir];
if (pkt.action === "propose") {
  const prep = spawnSync(process.execPath, [...base, "prepare-draft", "--task", pkt.taskId, "--stage", pkt.stageId, "--json"], { encoding: "utf8" });
  if (prep.status !== 0) { console.error(prep.stderr); process.exit(prep.status || 1); }
  const draft = JSON.parse(prep.stdout);
  writeFileSync(join(draft.deliverableDir, "index.md"), \`# \${pkt.stageId} by \${pkt.role}\\n\\nModel: \${pkt.model}\\nCWD: \${process.cwd()}\\n\`, "utf8");
  const prop = spawnSync(process.execPath, [...base, "propose-stage", "--task", pkt.taskId, "--stage", pkt.stageId, "--from", draft.deliverableDir, "--summary", \`auto-\${pkt.stageId}\`, "--json"], { encoding: "utf8" });
  if (prop.status !== 0) { console.error(prop.stderr); process.exit(prop.status || 1); }
  const ctx = spawnSync(process.execPath, [...base, "commit-context", "--task", pkt.taskId, "--from", draft.draftDir, "--cleanup", "--json"], { encoding: "utf8" });
  if (ctx.status !== 0) { console.error(ctx.stderr); process.exit(ctx.status || 1); }
} else if (pkt.action === "review") {
  const app = spawnSync(process.execPath, [...base, "approve-stage", "--task", pkt.taskId, "--stage", pkt.stageId, "--proposal", String(pkt.expectedProposalId), "--comment", "-", "--json"], { encoding: "utf8", input: \`approved-by-\${pkt.role}\` });
  if (app.status !== 0) { console.error(app.stderr); process.exit(app.status || 1); }
}
process.exit(0);
`;
  writeFileSync(filePath, code, "utf8");
  return filePath;
}

it("TC-F3: imported software-dev role bundles and effective feature prompts carry the review ownership rules", async () => {
  const ledgerDir = join(tmpRoot, "review-policy");
  await initProject({ ledgerDir, slug: "review-policy", goal: "test" });
  await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
  const { id } = await createTask({
    ledgerDir,
    title: "Effective feature instructions",
  });
  await setTower({ ledgerDir, taskId: id, templateId: "feature" });
  const state = loadLedgerState(ledgerDir);
  const stages = state.tasks.get(id).tower.stages;
  for (const role of ["dev", "arch", "qa"]) {
    const frozen = await resolveObject(ledgerDir, state.roles.get(role).cid);
    const text = readFileSync(join(frozen, "index.md"), "utf8");
    assert.match(text, /worker show-task/);
    assert.match(text, /non-blocker/);
    assert.match(
      text,
      role === "dev" ? /04-implementation\/index\.md/ : /releases the stage/,
    );
    assert.doesNotMatch(
      text,
      /every reproducible unfixed defect|MUST be filed/,
    );
  }
  const contracts = [
    [
      "implementation",
      "propose",
      "dev",
      /all reviews.*fix blockers inline.*Task ID.*deferral reason/i,
    ],
    [
      "implementation",
      "review",
      "arch",
      /reject blockers.*intermediate approval.*releases this stage.*approve-stage --comment/i,
    ],
    [
      "deployment",
      "review",
      "qa",
      /PASS \/ FAIL \/ BLOCKED \/ NOT_RUN.*reject blockers.*releases the stage.*approve-stage --comment/i,
    ],
    [
      "acceptance",
      "propose",
      "pm",
      /Task IDs.*related links.*deferral reasons.*non-blocker/i,
    ],
    [
      "acceptance",
      "review",
      "user",
      /Task IDs.*related links.*reasons.*non-blocker/i,
    ],
  ];
  for (const [stageId, action, role, expected] of contracts) {
    const stage = stages.find((s) => s.stageId === stageId);
    const prompt = composeDispatchPrompt({
      ledgerDir,
      taskId: id,
      stageId,
      action,
      role,
      stageContract: stage[action],
    });
    assert.match(prompt, expected);
    assert.doesNotMatch(
      prompt,
      /file any unfixed reproducible defects|--disposition|--resolved-by/i,
    );
  }
});

describe("Phase 4.4 — End-to-End Scenarios (Software Preset, Non-Software Custom Tower, Multi-Harness)", () => {
  it("Scenario A: software-dev preset (feature & bug), git-worktree, Runner dispatchId tracking & user approval", () => {
    const homeDir = join(tmpRoot, "home-a");
    mkdirSync(homeDir, { recursive: true });
    const mockAdapterPath = createMockAdapterScript(
      join(tmpRoot, "mock-adapter.mjs"),
    );
    writeFileSync(
      join(homeDir, "config.json"),
      JSON.stringify({
        adapters: {
          "mock-harness": {
            executable: process.execPath,
            args: [mockAdapterPath],
            profiles: {
              balanced: "mock-balanced",
              reasoning: "mock-reasoning",
              coding: "mock-coding",
              multimodal: "mock-multimodal",
            },
          },
        },
      }),
      "utf8",
    );
    const env = { SILVERMOON_HOME: homeDir };

    // Create a real local git repository for git-worktree testing
    const repoDir = join(tmpRoot, "sample-repo");
    mkdirSync(repoDir, { recursive: true });
    spawnSync("git", ["init"], { cwd: repoDir });
    spawnSync("git", ["config", "user.email", "test@example.com"], {
      cwd: repoDir,
    });
    spawnSync("git", ["config", "user.name", "Test"], { cwd: repoDir });
    writeFileSync(join(repoDir, "README.md"), "# Sample Repo\n", "utf8");
    spawnSync("git", ["add", "."], { cwd: repoDir });
    spawnSync("git", ["commit", "-m", "init"], { cwd: repoDir });

    const ledgerDir = join(tmpRoot, "ledger-a");
    assert.equal(
      runCli(
        silvermoonBin,
        [
          "init-project",
          "--ledger",
          ledgerDir,
          "--slug",
          "app-a",
          "--goal",
          "-",
          "--json",
        ],
        env,
        "Build App A",
      ).status,
      0,
    );
    assert.equal(
      runCli(
        silvermoonBin,
        [
          "import-preset",
          "--ledger",
          ledgerDir,
          "--preset",
          "software-dev",
          "--json",
        ],
        env,
      ).status,
      0,
    );
    // Re-importing identical preset should reuse cleanly
    const reimport = runCli(
      silvermoonBin,
      [
        "import-preset",
        "--ledger",
        ledgerDir,
        "--preset",
        "software-dev",
        "--json",
      ],
      env,
    );
    assert.equal(reimport.status, 0);
    assert.ok(reimport.json().roleMappings.every((m) => m.action === "reused"));

    // Sync models explicitly into project ledger for mock-harness
    const sync = runCli(
      silvermoonBin,
      [
        "sync-role-models",
        "--ledger",
        ledgerDir,
        "--harness",
        "mock-harness",
        "--json",
      ],
      env,
    );
    assert.equal(sync.status, 0);
    assert.equal(sync.json().bound.length, 4);

    // Create & activate a bug task (skips tech-design & test-plan; requirements auto-consensus!)
    const bug = runCli(
      silvermoonBin,
      [
        "create-task",
        "--ledger",
        ledgerDir,
        "--title",
        "Fix crash on startup",
        "--kind",
        "bug",
        "--template",
        "bug",
        "--workspace-mode",
        "git-worktree",
        "--workspace-path",
        repoDir,
        "--activate",
        "--json",
      ],
      env,
    );
    assert.equal(bug.status, 0);
    const bugId = bug.json().id;

    // Run runner until it hits the user approval gate at acceptance
    const run1 = runCli(
      silvermoonBin,
      [
        "run",
        "--ledger",
        ledgerDir,
        "--adapter",
        "mock-harness",
        "--max-steps",
        "20",
        "--json",
      ],
      env,
    );
    assert.equal(run1.status, 0);
    const run1Json = run1.json();
    assert.equal(run1Json.stopReason, "user-approval");
    assert.deepEqual(
      run1Json.dispatches.map(({ stageId, action, role }) => [
        stageId,
        action,
        role,
      ]),
      [
        ["requirements", "propose", "pm"],
        ["implementation", "propose", "dev"],
        ["implementation", "review", "arch"],
        ["landing", "propose", "dev"],
        ["deployment", "propose", "dev"],
        ["deployment", "review", "qa"],
        ["acceptance", "propose", "pm"],
      ],
    );
    assert.ok(
      run1Json.dispatches.every(
        (d) => d.outcome === "completed" && d.matchedEvent !== null,
      ),
    );

    // Verify isolated git worktree was created for the bug task
    const wtPath = join(ledgerDir, "tasks", bugId, ".worktree");
    assert.ok(existsSync(wtPath), "git-worktree should be created for task");

    // Approve acceptance as user via silvermoon master CLI (requires explicit --proposal)
    const preSt = loadLedgerState(ledgerDir);
    const accProposalId = preSt.tasks
      .get(bugId)
      .tower.stages.find((s) => s.stageId === "acceptance").currentProposalId;
    const app = runCli(
      silvermoonBin,
      [
        "approve-stage",
        "--ledger",
        ledgerDir,
        "--task",
        bugId,
        "--stage",
        "acceptance",
        "--proposal",
        String(accProposalId),
        "--confirmation",
        "-",
        "--json",
      ],
      env,
      "User verified fix in staging",
    );
    assert.equal(app.status, 0);
    assert.equal(app.json().taskStatus, "completed");

    // Verify audit fields in state
    const st = loadLedgerState(ledgerDir);
    const accStage = st.tasks
      .get(bugId)
      .tower.stages.find((s) => s.stageId === "acceptance");
    const userReview = accStage.reviews.find((r) => r.approver === "user");
    assert.equal(userReview.actor, "silvermoon");
    assert.equal(userReview.confirmation, "User verified fix in staging");

    // Cleanup git worktree
    const cleaned = cleanupTaskWorktree(ledgerDir, st.tasks.get(bugId));
    assert.equal(cleaned.cleaned, true);
    assert.equal(existsSync(wtPath), false);

    // Export preset back out as standard IPAB bundle
    const exportDir = join(tmpRoot, "exported-preset");
    const exp = runCli(
      silvermoonBin,
      [
        "export-preset",
        "--ledger",
        ledgerDir,
        "--out",
        exportDir,
        "--id",
        "my-dev",
        "--json",
      ],
      env,
    );
    assert.equal(exp.status, 0);
    assert.ok(existsSync(join(exportDir, "pack.json")));
    assert.ok(existsSync(join(exportDir, ".bundle.yaml")));

    const roundTripDir = join(tmpRoot, "ledger-round-trip");
    const init = runCli(
      silvermoonBin,
      [
        "init-project",
        "--ledger",
        roundTripDir,
        "--slug",
        "round-trip",
        "--goal",
        "-",
      ],
      env,
      "Reimport exported contracts",
    );
    assert.equal(init.status, 0, init.stderr);
    const reloaded = runCli(
      silvermoonBin,
      ["import-preset", "--ledger", roundTripDir, "--preset", exportDir],
      env,
    );
    assert.equal(reloaded.status, 0, reloaded.stderr);
    const roundTrip = loadLedgerState(roundTripDir);
    for (const id of ["feature", "bug"]) {
      assert.deepEqual(
        roundTrip.templates.get(id).towerSpec,
        st.templates.get(id).towerSpec,
      );
    }
    for (const role of ["dev", "pm"]) {
      const frozenRole = (dir, state) =>
        readFileSync(
          join(dir, "objects", state.roles.get(role).cid, "index.md"),
          "utf8",
        );
      assert.equal(
        frozenRole(roundTripDir, roundTrip),
        frozenRole(ledgerDir, st),
      );
    }
  });

  for (const templateId of ["feature", "bug"]) {
    it(`${templateId}: reviewed implementation must land before acceptance without deployment`, async () => {
      const ledgerDir = join(tmpRoot, `landing-${templateId}`);
      await initProject({
        ledgerDir,
        slug: `landing-${templateId}`,
        goal: "Verify landing gate",
      });
      await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
      const { towerSpec } =
        loadLedgerState(ledgerDir).templates.get(templateId);
      const raw = JSON.parse(
        readFileSync(
          join(
            skillRoot,
            "presets",
            "software-dev",
            "templates",
            templateId,
            "template.json",
          ),
          "utf8",
        ),
      );
      assert.deepEqual(towerSpec, normalizeTowerSpec(raw));
      const isBug = templateId === "bug";
      assert.deepEqual(
        towerSpec.stages.map(
          ({ id, deliverable, proposer, approvers, skipped }) => [
            id,
            deliverable,
            proposer,
            approvers,
            skipped,
          ],
        ),
        [
          [
            "requirements",
            "01-requirements",
            "pm",
            isBug ? [] : ["user"],
            false,
          ],
          ["tech-design", "02-tech-design", "arch", ["user"], isBug],
          ["test-plan", "03-test-plan", "qa", ["pm"], isBug],
          ["implementation", "04-implementation", "dev", ["arch"], false],
          ["landing", "05-landing", "dev", [], false],
          ["deployment", "06-deployment", "dev", ["qa"], false],
          ["acceptance", "07-acceptance", "pm", ["user"], false],
        ],
      );
      const [, , , , landing, deployment, acceptance] = towerSpec.stages;
      assert.ok(landing.propose.inputs.includes("04-implementation/"));
      assert.ok(deployment.propose.inputs.includes("05-landing/"));
      assert.deepEqual(acceptance.propose.inputs, [
        "01-requirements/",
        "04-implementation/",
        "05-landing/",
        "06-deployment/ (if enabled)",
      ]);
      assert.equal(acceptance.waitForChildren, true);
      for (const obligation of [
        /baseRef/,
        /origin\/main/,
        /PR.*CI.*actual merge/,
        /local only; no origin; not pushed/,
        /after landing.*pinned to that SHA/,
        /Do not propose if blocked/,
      ]) {
        assert.match(landing.propose.instructions, obligation);
      }
      assert.match(
        landing.propose.output,
        /commands\/exit codes\/logs tied to the landed SHA/,
      );

      for (const role of ["pm", "arch", "qa", "dev"]) {
        await setRoleModel({
          ledgerDir,
          harness: "copilot",
          role,
          model: "test-model",
        });
      }
      const { id: taskId } = await createTask({
        ledgerDir,
        templateId,
        title: "Test reviewed landing",
        workspace: { mode: "none" },
        activate: true,
      });
      const scope = { ledgerDir, taskId };
      await configureTower({ ...scope, skip: ["deployment"] });
      if (!isBug) {
        await setStageApprovers({
          ...scope,
          stageId: "implementation",
          approvers: ["qa"],
          addOnly: true,
        });
      }
      const fromDir = join(tmpRoot, `fixture-${templateId}`);
      mkdirSync(fromDir);
      writeFileSync(
        join(fromDir, "index.md"),
        "# Mock delivery (no Git operation)\n",
      );
      const task = () => loadLedgerState(ledgerDir).tasks.get(taskId);
      const stage = (id) =>
        task().tower.stages.find(({ stageId }) => stageId === id);
      const propose = (stageId, role) =>
        proposeStage({ ...scope, stageId, role, fromDir });
      const review = (stageId, approver) => ({
        ...scope,
        stageId,
        approver,
        actor: approver === "user" ? "silvermoon" : approver,
        proposalId: stage(stageId).currentProposalId,
      });
      const expectDispatch = async (stageId, action, ...roles) => {
        const next = await computeNextAction(loadLedgerState(ledgerDir), {
          ledgerDir,
          adapter: "copilot",
          skillRoot,
        });
        assert.equal(next.kind, "dispatch");
        assert.deepEqual(
          next.parallelizable.map((packet) => [
            packet.stageId,
            packet.action,
            packet.role,
          ]),
          roles.map((role) => [stageId, action, role]),
        );
      };

      await propose("requirements", "pm");
      if (!isBug) {
        await approveStage({
          ...review("requirements", "user"),
          confirmation: "Confirmed",
        });
        await propose("tech-design", "arch");
        await approveStage({
          ...review("tech-design", "user"),
          confirmation: "Confirmed",
        });
        await propose("test-plan", "qa");
        await approveStage(review("test-plan", "pm"));
      }
      await propose("implementation", "dev");
      await expectDispatch(
        "implementation",
        "review",
        ...(isBug ? ["arch"] : ["arch", "qa"]),
      );
      await approveStage(review("implementation", "arch"));
      if (!isBug) {
        await expectDispatch("implementation", "review", "qa");
        await rejectStage({
          ...review("implementation", "qa"),
          reason: "Fix regression",
        });
        await expectDispatch("implementation", "propose", "dev");
        await propose("implementation", "dev");
        await approveStage(review("implementation", "arch"));
        await expectDispatch("implementation", "review", "qa");
        await approveStage(review("implementation", "qa"));
      }
      await expectDispatch("landing", "propose", "dev");
      assert.equal(stage("acceptance").currentProposalId, null);
      await propose("landing", "dev");
      assert.ok(
        stage("landing").currentConsensusId >
          stage("implementation").currentConsensusId,
      );
      await expectDispatch("acceptance", "propose", "pm");
    });
  }

  it("Scenario B: non-software custom tower (none workspace, custom roles, deferred binding, worker backlog & monotonic tightening)", () => {
    const homeDir = join(tmpRoot, "home-b");
    mkdirSync(homeDir, { recursive: true });
    const mockAdapterPath = createMockAdapterScript(
      join(tmpRoot, "mock-adapter-b.mjs"),
    );
    writeFileSync(
      join(homeDir, "config.json"),
      JSON.stringify({
        adapters: {
          "mock-research": {
            executable: process.execPath,
            args: [mockAdapterPath],
          },
        },
      }),
      "utf8",
    );
    const env = { SILVERMOON_HOME: homeDir };
    const ledgerDir = join(tmpRoot, "ledger-b");

    assert.equal(
      runCli(
        silvermoonBin,
        [
          "init-project",
          "--ledger",
          ledgerDir,
          "--slug",
          "research",
          "--goal",
          "-",
          "--json",
        ],
        env,
        "Deep research",
      ).status,
      0,
    );

    // Define custom roles: researcher & editor
    const rDir = join(tmpRoot, "role-researcher");
    mkdirSync(rDir, { recursive: true });
    writeFileSync(
      join(rDir, "index.md"),
      "---\nid: researcher\ntitle: Researcher\nmodelProfile: reasoning\n---\n# Researcher\n",
      "utf8",
    );
    assert.equal(
      runCli(
        silvermoonBin,
        ["define-role", "--ledger", ledgerDir, "--from", rDir, "--json"],
        env,
      ).status,
      0,
    );

    const eDir = join(tmpRoot, "role-editor");
    mkdirSync(eDir, { recursive: true });
    writeFileSync(
      join(eDir, "index.md"),
      "---\nid: editor\ntitle: Editor\nmodelProfile: writing\n---\n# Editor\n",
      "utf8",
    );
    assert.equal(
      runCli(
        silvermoonBin,
        ["define-role", "--ledger", ledgerDir, "--from", eDir, "--json"],
        env,
      ).status,
      0,
    );

    // Bind models
    assert.equal(
      runCli(
        silvermoonBin,
        [
          "set-role-model",
          "--ledger",
          ledgerDir,
          "--harness",
          "mock-research",
          "--role",
          "researcher",
          "--model",
          "opus",
          "--json",
        ],
        env,
      ).status,
      0,
    );
    assert.equal(
      runCli(
        silvermoonBin,
        [
          "set-role-model",
          "--ledger",
          ledgerDir,
          "--harness",
          "mock-research",
          "--role",
          "editor",
          "--model",
          "sonnet",
          "--json",
        ],
        env,
      ).status,
      0,
    );

    // A standalone worker must ignore the outer dispatch, even in a local test run.
    const hadDispatch = process.env.SILVERMOON_DISPATCH_ID !== undefined;
    process.env.SILVERMOON_DISPATCH_ID ??= "unrelated-test-dispatch";
    let wTask;
    try {
      wTask = runCli(
        silvermoonBin,
        [
          "worker",
          "--as",
          "researcher",
          "--ledger",
          ledgerDir,
          "create-task",
          "--title",
          "Market Analysis",
          "--kind",
          "research",
          "--json",
        ],
        env,
      );
    } finally {
      if (!hadDispatch) delete process.env.SILVERMOON_DISPATCH_ID;
    }
    assert.equal(wTask.status, 0, wTask.stderr);
    assert.equal(wTask.json().status, "backlog");
    assert.equal(wTask.json().hasTower, false);
    const taskId = wTask.json().id;

    // Atomically bind custom tower + activate in one transaction!
    const customTower = JSON.stringify({
      stages: [
        {
          id: "gather",
          label: "Gather",
          deliverable: "01-gather",
          proposer: "researcher",
          approvers: ["editor"],
        },
        {
          id: "fact-check",
          label: "Fact Check",
          deliverable: "02-fact-check",
          proposer: "editor",
          approvers: [],
          skipped: true,
        },
        {
          id: "publish",
          label: "Publish",
          deliverable: "03-publish",
          proposer: "editor",
          approvers: [],
        },
      ],
    });
    const act = runCli(
      silvermoonBin,
      [
        "activate-task",
        "--ledger",
        ledgerDir,
        "--task",
        taskId,
        "--tower",
        customTower,
        "--json",
      ],
      env,
    );
    assert.equal(act.status, 0);
    assert.equal(act.json().events.length, 2); // task.tower.set + task.activated

    // Worker monotonically tightens: re-enable skipped stage "fact-check" & add "researcher" as approver on "publish"
    assert.equal(
      runCli(
        silvermoonBin,
        [
          "worker",
          "--as",
          "editor",
          "--ledger",
          ledgerDir,
          "enable-stage",
          "--task",
          taskId,
          "--stage",
          "fact-check",
          "--json",
        ],
        env,
      ).status,
      0,
    );
    assert.equal(
      runCli(
        silvermoonBin,
        [
          "worker",
          "--as",
          "editor",
          "--ledger",
          ledgerDir,
          "add-approver",
          "--task",
          taskId,
          "--stage",
          "publish",
          "--approver",
          "researcher",
          "--json",
        ],
        env,
      ).status,
      0,
    );

    // Runner drives the entire custom non-software tower to completion!
    const run = runCli(
      silvermoonBin,
      [
        "run",
        "--ledger",
        ledgerDir,
        "--adapter",
        "mock-research",
        "--max-steps",
        "20",
        "--json",
      ],
      env,
    );
    assert.equal(run.status, 0);
    assert.equal(run.json().stopReason, "done");
    assert.equal(
      loadLedgerState(ledgerDir).tasks.get(taskId).status,
      "completed",
    );
  });

  it("Scenario C: multi-harness model isolation, no local config fallback, and strict adapter IDs (no shell fallback)", () => {
    const homeDir = join(tmpRoot, "home-c");
    mkdirSync(homeDir, { recursive: true });
    writeFileSync(
      join(homeDir, "config.json"),
      JSON.stringify({
        adapters: {
          copilot: { profiles: { balanced: "local-only-should-not-bind" } },
          claude: { profiles: { balanced: "claude-sonnet-4.6" } },
        },
      }),
      "utf8",
    );
    const env = { SILVERMOON_HOME: homeDir };
    const ledgerDir = join(tmpRoot, "ledger-c");

    assert.equal(
      runCli(
        silvermoonBin,
        [
          "init-project",
          "--ledger",
          ledgerDir,
          "--slug",
          "multi-h",
          "--goal",
          "-",
          "--json",
        ],
        env,
        "harness",
      ).status,
      0,
    );
    assert.equal(
      runCli(
        silvermoonBin,
        [
          "import-preset",
          "--ledger",
          ledgerDir,
          "--preset",
          "software-dev",
          "--json",
        ],
        env,
      ).status,
      0,
    );

    // Bind pm ONLY on copilot, NOT on claude; bind arch on BOTH
    assert.equal(
      runCli(
        silvermoonBin,
        [
          "set-role-model",
          "--ledger",
          ledgerDir,
          "--harness",
          "copilot",
          "--role",
          "pm",
          "--model",
          "gpt-5",
          "--json",
        ],
        env,
      ).status,
      0,
    );
    assert.equal(
      runCli(
        silvermoonBin,
        [
          "set-role-model",
          "--ledger",
          ledgerDir,
          "--harness",
          "claude",
          "--role",
          "arch",
          "--model",
          "claude-opus-4.6",
          "--json",
        ],
        env,
      ).status,
      0,
    );

    // Task 1 needs pm; Task 2 needs arch
    assert.equal(
      runCli(
        silvermoonBin,
        [
          "create-task",
          "--ledger",
          ledgerDir,
          "--title",
          "Needs PM",
          "--tower",
          JSON.stringify({
            stages: [
              { id: "s1", deliverable: "01-s1", proposer: "pm", approvers: [] },
            ],
          }),
          "--activate",
          "--json",
        ],
        env,
      ).status,
      0,
    );
    assert.equal(
      runCli(
        silvermoonBin,
        [
          "create-task",
          "--ledger",
          ledgerDir,
          "--title",
          "Needs Arch",
          "--tower",
          JSON.stringify({
            stages: [
              {
                id: "s1",
                deliverable: "01-s1",
                proposer: "arch",
                approvers: [],
              },
            ],
          }),
          "--activate",
          "--json",
        ],
        env,
      ).status,
      0,
    );

    const st = loadLedgerState(ledgerDir);
    // resolveBoundModel must NOT fall back to local config.json!
    assert.equal(resolveBoundModel(st, "claude", "pm").bound, false);
    assert.equal(resolveBoundModel(st, "copilot", "pm").model, "gpt-5");

    // On claude: Task 1 (pm) is blocked with missing-role-model, while Task 2 (arch) is STILL dispatchable!
    const nextClaude = runCli(
      silvermoonBin,
      ["next-action", "--ledger", ledgerDir, "--adapter", "claude", "--json"],
      env,
    ).json();
    assert.equal(nextClaude.kind, "dispatch");
    assert.equal(nextClaude.parallelizable.length, 1);
    assert.equal(nextClaude.parallelizable[0].role, "arch");
    assert.ok(
      nextClaude.needUserItems.some(
        (i) => i.reason === "missing-role-model" && i.role === "pm",
      ),
    );

    // Arbitrary shell command as --adapter MUST be rejected with ADAPTER_NOT_FOUND
    const prevHome = process.env.SILVERMOON_HOME;
    process.env.SILVERMOON_HOME = homeDir;
    try {
      assert.throws(
        () => resolveAdapter("echo pwned", { skillRoot }),
        (err) => err.code === "ADAPTER_NOT_FOUND",
      );
    } finally {
      if (prevHome === undefined) delete process.env.SILVERMOON_HOME;
      else process.env.SILVERMOON_HOME = prevHome;
    }
  });
});
