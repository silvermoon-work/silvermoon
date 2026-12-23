import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");

const CLI = {
  pmo: join(rootDir, "bin", "pmo.mjs"),
  pm: join(rootDir, "skills", "pm", "bin", "pm.mjs"),
  arch: join(rootDir, "skills", "arch", "bin", "arch.mjs"),
  dev: join(rootDir, "skills", "dev", "bin", "dev.mjs"),
  qa: join(rootDir, "skills", "qa", "bin", "qa.mjs"),
};

function runCli(role, args, envExtra = {}) {
  const stdout = execFileSync(
    process.execPath,
    [CLI[role], ...args, "--json"],
    {
      encoding: "utf8",
      env: { ...process.env, ...envExtra },
    },
  );
  return JSON.parse(stdout);
}

function runCliExpectFail(role, args, envExtra = {}) {
  let failed = false;
  let stderr = "";
  try {
    execFileSync(process.execPath, [CLI[role], ...args, "--json"], {
      encoding: "utf8",
      env: { ...process.env, ...envExtra },
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (err) {
    failed = true;
    stderr = String(err.stderr || "");
  }
  assert.equal(failed, true, `Expected ${role} ${args.join(" ")} to fail`);
  return stderr;
}

function draftAndPropose(
  role,
  proposeCmd,
  { ledger, workItem, stage, content, extraFiles = {}, env },
) {
  const prepArgs = [
    "prepare-draft",
    "--ledger",
    ledger,
    "--work-item",
    workItem,
  ];
  if (stage) prepArgs.push("--stage", stage);
  const draft = runCli(role, prepArgs, env);
  assert.equal(existsSync(draft.draftDir), true);
  assert.equal(
    draft.draftDir.startsWith(ledger),
    false,
    "Draft must live outside project bundle",
  );

  writeFileSync(join(draft.stageDir, "index.md"), content, "utf8");
  for (const [relPath, fileContent] of Object.entries(extraFiles)) {
    const target = join(draft.stageDir, relPath);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, fileContent, "utf8");
  }

  const res = runCli(
    role,
    [
      proposeCmd,
      "--ledger",
      ledger,
      "--work-item",
      workItem,
      "--from",
      draft.draftDir,
    ],
    env,
  );
  assert.equal(
    res.draftCleaned,
    true,
    "Managed stage draft should be cleaned up on propose",
  );
  assert.equal(
    existsSync(draft.stageDir),
    false,
    "Stage draft directory should be deleted after propose",
  );
  assert.equal(
    existsSync(draft.context.draftFile),
    true,
    "Context draft should remain intact until commit-context --cleanup or cleanup-draft",
  );
  runCli(role, ["cleanup-draft", "--from", draft.draftDir], env);
  assert.equal(existsSync(draft.draftDir), false);
  return res;
}

test("PMO full lifecycle: bundle deliverables, isolated drafts, models, Consensus Tower, cascading reset, children gate, bugs, wiki", () => {
  const tempHome = mkdtempSync(join(tmpdir(), "pmo-e2e-"));
  const env = { PMO_HOME: tempHome };

  try {
    assert.equal(
      existsSync(join(rootDir, "node_modules")),
      false,
      "Installed skill must not have node_modules",
    );

    // 1. User-level model config
    writeFileSync(
      join(tempHome, "config.json"),
      JSON.stringify({
        models: { arch: "flagship-reasoning-v1", dev: "coder-fast-v1" },
      }),
      "utf8",
    );

    // 2. Initialize project
    const init = runCli(
      "pmo",
      ["init-project", "--project", "demo-app", "--goal", "Build a demo app"],
      env,
    );
    const ledger = init.ledgerDir;
    assert.equal(ledger, join(tempHome, "projects", "demo-app"));
    assert.equal(existsSync(join(ledger, ".bundle.yaml")), true);
    assert.equal(existsSync(join(ledger, ".bundle-type.yaml")), true);
    assert.equal(existsSync(join(ledger, "events", "current.jsonl")), true);
    assert.equal(existsSync(join(ledger, "snapshots")), true);
    assert.equal(existsSync(join(ledger, "wiki", ".bundle.yaml")), true);
    assert.equal(init.roleModels.arch.model, "flagship-reasoning-v1");
    assert.equal(init.roleModels.arch.source, "user-config");
    assert.equal(init.roleModels.pm.model, null);
    assert.equal(init.roleModels.pm.source, "unset");

    // 3. Pin role models via append-only events
    runCli(
      "pmo",
      [
        "set-role-model",
        "--ledger",
        ledger,
        "--role",
        "pm",
        "--model",
        "long-ctx-pm",
        "--reason",
        "inferred",
      ],
      env,
    );
    runCli(
      "pmo",
      [
        "set-role-model",
        "--ledger",
        ledger,
        "--role",
        "arch",
        "--model",
        "flagship-reasoning-v2",
        "--reason",
        "upgrade",
      ],
      env,
    );
    const models = runCli("pmo", ["list-role-models", "--ledger", ledger], env);
    assert.equal(models.pm.model, "long-ctx-pm");
    assert.equal(models.arch.model, "flagship-reasoning-v2");
    assert.equal(models.dev.model, "coder-fast-v1");

    // 4. Create parent work item -> 1
    const wi1 = runCli(
      "pmo",
      [
        "create-work-item",
        "--ledger",
        ledger,
        "--title",
        "User Authentication",
      ],
      env,
    );
    assert.equal(wi1.id, "1");
    assert.equal(
      existsSync(join(ledger, "work-items", "1", ".bundle.yaml")),
      true,
    );

    // 5. Stage 1: requirements (proposer=pm, approver=user) with multi-file bundle!
    const req1 = draftAndPropose("pm", "propose-requirements", {
      ledger,
      workItem: "1",
      stage: "requirements",
      content: "# Req v1\nLogin via OAuth\n![flow](assets/flow.svg)",
      extraFiles: { "assets/flow.svg": "<svg><text>OAuth</text></svg>" },
      env,
    });
    assert.equal(req1.id, "1");
    assert.equal(req1.status, "proposed");
    assert.match(req1.cid, /^bafy/);
    assert.equal(
      existsSync(
        join(
          ledger,
          "work-items",
          "1",
          "01-requirements",
          "assets",
          "flow.svg",
        ),
      ),
      true,
    );

    // Cannot propose tech-design before requirements is approved
    const earlyTdDraft = runCli(
      "arch",
      ["prepare-draft", "--ledger", ledger, "--work-item", "1"],
      env,
    );
    writeFileSync(
      join(earlyTdDraft.stageDir, "index.md"),
      "# Early Design",
      "utf8",
    );
    runCliExpectFail(
      "arch",
      [
        "propose-tech-design",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--from",
        earlyTdDraft.draftDir,
      ],
      env,
    );
    rmSync(earlyTdDraft.draftDir, { recursive: true, force: true });

    // PMO approves requirements as user
    const reqApproved = runCli(
      "pmo",
      [
        "approve-stage",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--stage",
        "requirements",
      ],
      env,
    );
    assert.equal(reqApproved.status, "approved");

    // 6. Stage 2: tech-design (proposer=arch, default approvers=[] -> auto-approved!)
    const td1 = draftAndPropose("arch", "propose-tech-design", {
      ledger,
      workItem: "1",
      content: "# Tech Design v1",
      env,
    });
    assert.equal(td1.status, "approved");
    assert.equal(td1.baseCid, req1.cid);

    // 7. Stage 3: test-plan (proposer=qa, approver=pm) -> reject then revise via prepare-draft (copied from published) -> approve
    const tp1 = draftAndPropose("qa", "propose-test-plan", {
      ledger,
      workItem: "1",
      content: "# Test Plan v1",
      env,
    });
    assert.equal(tp1.status, "proposed");

    const tpRej = runCli(
      "pm",
      [
        "reject-stage",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--stage",
        "test-plan",
        "--reason",
        "Missing edge cases",
      ],
      env,
    );
    assert.equal(tpRej.status, "rejected");

    const tpDraft2 = runCli(
      "qa",
      ["prepare-draft", "--ledger", ledger, "--work-item", "1"],
      env,
    );
    assert.equal(tpDraft2.copiedFromPublished, true);
    assert.equal(
      readFileSync(join(tpDraft2.stageDir, "index.md"), "utf8"),
      "# Test Plan v1",
    );
    writeFileSync(
      join(tpDraft2.stageDir, "index.md"),
      "# Test Plan v2\nIncludes edge cases",
      "utf8",
    );
    const tp2 = runCli(
      "qa",
      [
        "propose-test-plan",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--from",
        tpDraft2.draftDir,
      ],
      env,
    );
    assert.equal(tp2.status, "proposed");
    runCli("qa", ["cleanup-draft", "--from", tpDraft2.draftDir], env);
    assert.notEqual(tp2.cid, tp1.cid);

    const tpApp = runCli(
      "pm",
      [
        "approve-stage",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--stage",
        "test-plan",
      ],
      env,
    );
    assert.equal(tpApp.status, "approved");

    // 8. Multi-approver test on implementation (override to arch,qa)
    runCli(
      "pmo",
      [
        "set-stage-approvers",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--stage",
        "implementation",
        "--approvers",
        "arch,qa",
      ],
      env,
    );
    const impl1 = draftAndPropose("dev", "propose-implementation", {
      ledger,
      workItem: "1",
      stage: "implementation",
      content: "# Impl v1",
      env,
    });
    assert.equal(impl1.status, "proposed");

    runCliExpectFail(
      "dev",
      [
        "approve-stage",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--stage",
        "implementation",
      ],
      env,
    );
    assert.equal(
      runCli(
        "arch",
        [
          "approve-stage",
          "--ledger",
          ledger,
          "--work-item",
          "1",
          "--stage",
          "implementation",
        ],
        env,
      ).status,
      "proposed",
    );
    assert.equal(
      runCli(
        "qa",
        [
          "approve-stage",
          "--ledger",
          ledger,
          "--work-item",
          "1",
          "--stage",
          "implementation",
        ],
        env,
      ).status,
      "approved",
    );

    // 9. Drafting a v2 of requirements MUST NOT invalidate consensus until propose is called!
    const reqDraft2 = runCli(
      "pm",
      [
        "prepare-draft",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--stage",
        "requirements",
      ],
      env,
    );
    assert.equal(reqDraft2.copiedFromPublished, true);
    writeFileSync(
      join(reqDraft2.stageDir, "index.md"),
      "# Req v2\nAdded MFA",
      "utf8",
    );

    // Check consensus is STILL 100% intact while editing draft!
    const whileDrafting = runCli(
      "pmo",
      ["show-work-item", "--ledger", ledger, "--work-item", "1"],
      env,
    );
    const draftStages = Object.fromEntries(
      whileDrafting.stages.map((s) => [s.id, s]),
    );
    assert.equal(draftStages["requirements"].status, "approved");
    assert.equal(draftStages["tech-design"].status, "approved");
    assert.equal(draftStages["test-plan"].status, "approved");
    assert.equal(draftStages["implementation"].status, "approved");

    // Now propose v2 -> ONLY NOW do requirements reset and upper stages cascade to invalidated!
    const req2 = runCli(
      "pm",
      [
        "propose-requirements",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--from",
        reqDraft2.draftDir,
      ],
      env,
    );
    assert.equal(req2.status, "proposed");
    runCli("pm", ["cleanup-draft", "--from", reqDraft2.draftDir], env);
    const stageById = Object.fromEntries(
      req2.workItem.stages.map((s) => [s.id, s]),
    );
    assert.equal(stageById["requirements"].status, "proposed");
    assert.equal(stageById["tech-design"].status, "invalidated");
    assert.equal(stageById["test-plan"].status, "invalidated");
    assert.equal(stageById["implementation"].status, "invalidated");

    // Re-approve requirements and fast-forward 1 through deployment (skipping tech-design & test-plan)
    runCli(
      "pmo",
      [
        "approve-stage",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--stage",
        "requirements",
      ],
      env,
    );
    runCli(
      "pmo",
      [
        "configure-tower",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--skip",
        "tech-design,test-plan",
      ],
      env,
    );
    runCli(
      "pmo",
      [
        "set-stage-approvers",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--stage",
        "implementation",
        "--approvers",
        "arch",
      ],
      env,
    );

    const impl2 = draftAndPropose("dev", "propose-implementation", {
      ledger,
      workItem: "1",
      stage: "implementation",
      content: "# Impl v2 MFA",
      env,
    });
    assert.equal(impl2.baseCid, req2.cid);
    runCli(
      "arch",
      [
        "approve-stage",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--stage",
        "implementation",
      ],
      env,
    );

    draftAndPropose("dev", "propose-deployment", {
      ledger,
      workItem: "1",
      stage: "deployment",
      content: "# Deployed staging",
      env,
    });
    runCli(
      "qa",
      [
        "approve-stage",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--stage",
        "deployment",
      ],
      env,
    );

    // 10. File a child bug 2 under 1 -> blocks parent acceptance!
    const bug = runCli(
      "qa",
      [
        "file-bug",
        "--ledger",
        ledger,
        "--parent",
        "1",
        "--title",
        "MFA token refresh race",
      ],
      env,
    );
    assert.equal(bug.id, "2");
    assert.equal(bug.workItem.kind, "bug");
    const bugStages = Object.fromEntries(
      bug.workItem.stages.map((s) => [s.id, s]),
    );
    assert.equal(bugStages["tech-design"].skipped, true);
    assert.equal(bugStages["test-plan"].skipped, true);
    assert.deepEqual(bugStages["requirements"].approvers, []);

    const accBlocked = draftAndPropose("pm", "propose-acceptance", {
      ledger,
      workItem: "1",
      stage: "acceptance",
      content: "# Acceptance Guide",
      env,
    });
    assert.equal(accBlocked.status, "blocked");
    assert.deepEqual(accBlocked.workItem.incompleteChildren, ["2"]);

    runCliExpectFail(
      "pmo",
      [
        "approve-stage",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--stage",
        "acceptance",
      ],
      env,
    );

    // Complete child bug 2
    const bugReq = draftAndPropose("pm", "propose-requirements", {
      ledger,
      workItem: "2",
      stage: "requirements",
      content: "# Bug repro",
      env,
    });
    assert.equal(bugReq.status, "approved");
    draftAndPropose("dev", "propose-implementation", {
      ledger,
      workItem: "2",
      stage: "implementation",
      content: "# Bug fix",
      env,
    });
    runCli(
      "arch",
      [
        "approve-stage",
        "--ledger",
        ledger,
        "--work-item",
        "2",
        "--stage",
        "implementation",
      ],
      env,
    );
    draftAndPropose("dev", "propose-deployment", {
      ledger,
      workItem: "2",
      stage: "deployment",
      content: "# Bug deployed",
      env,
    });
    runCli(
      "qa",
      [
        "approve-stage",
        "--ledger",
        ledger,
        "--work-item",
        "2",
        "--stage",
        "deployment",
      ],
      env,
    );
    draftAndPropose("pm", "propose-acceptance", {
      ledger,
      workItem: "2",
      stage: "acceptance",
      content: "# Bug verified",
      env,
    });
    const bugDone = runCli(
      "pmo",
      [
        "approve-stage",
        "--ledger",
        ledger,
        "--work-item",
        "2",
        "--stage",
        "acceptance",
      ],
      env,
    );
    assert.equal(bugDone.workItem.complete, true);

    // Parent 1 acceptance automatically unblocks to "proposed"!
    const wi1After = runCli(
      "pmo",
      ["show-work-item", "--ledger", ledger, "--work-item", "1"],
      env,
    );
    const accStage = wi1After.stages.find((s) => s.id === "acceptance");
    assert.equal(accStage.status, "proposed");
    assert.match(wi1After.bundleCid, /^bafy/);

    const wi1Done = runCli(
      "pmo",
      [
        "approve-stage",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--stage",
        "acceptance",
      ],
      env,
    );
    assert.equal(wi1Done.workItem.complete, true);

    // 11. Wiki bundle update
    mkdirSync(join(ledger, "wiki", "decisions"), { recursive: true });
    writeFileSync(
      join(ledger, "wiki", "decisions", "adr-001.md"),
      "# ADR 001\nUse OAuth2 + MFA",
      "utf8",
    );
    const wikiRes = runCli(
      "arch",
      ["update-wiki", "--ledger", ledger, "--summary", "Add ADR 001"],
      env,
    );
    assert.match(wikiRes.cid, /^bafy/);

    // 12. Verify events/current.jsonl is append-only with monotonic seq
    const lines = readFileSync(join(ledger, "events", "current.jsonl"), "utf8")
      .trim()
      .split(/\r?\n/);
    assert.ok(lines.length >= 20);
    lines.forEach((line, idx) => {
      const ev = JSON.parse(line);
      assert.equal(ev.seq, idx + 1);
    });
  } finally {
    rmSync(tempHome, { recursive: true, force: true });
  }
});

test("Context note CAS optimistic locking, concurrent CONFLICT with theirs/base and ours/base diffs, and semantic 3-way merge", () => {
  const tempHome = mkdtempSync(join(tmpdir(), "pmo-ctx-e2e-"));
  const env = { PMO_HOME: tempHome };
  try {
    const init = runCli(
      "pmo",
      ["init-project", "--goal", "Test context CAS", "--project", "ctx-demo"],
      env,
    );
    const ledger = init.ledgerDir;
    runCli(
      "pmo",
      ["create-work-item", "--ledger", ledger, "--title", "WI1"],
      env,
    );

    // Initially absent
    const emptyRead = runCli(
      "arch",
      ["read-context", "--ledger", ledger, "--work-item", "1"],
      env,
    );
    assert.equal(emptyRead.exists, false);
    assert.equal(emptyRead.cid, null);

    // First commit establishes base version
    const d0 = runCli(
      "arch",
      [
        "prepare-draft",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--context-only",
      ],
      env,
    );
    assert.equal(d0.stageDir, null);
    assert.equal(d0.context.baseCid, null);
    writeFileSync(
      d0.context.draftFile,
      "# Context — WI1 (arch)\n\n## Decisions\n- Use Plan X\n\n## Next\n- Check edge cases\n",
      "utf8",
    );
    const c0 = runCli(
      "arch",
      [
        "commit-context",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--from",
        d0.draftDir,
      ],
      env,
    );
    assert.equal(c0.status, "OK");
    assert.match(c0.cid, /^bafy/);
    assert.equal(
      c0.draftCleaned,
      true,
      "commit-context should auto-clean draftDir by default",
    );
    assert.equal(existsSync(d0.draftDir), false);

    // Two concurrent subagents A and B both start from baseCid = c0.cid
    const dA = runCli(
      "arch",
      [
        "prepare-draft",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--context-only",
      ],
      env,
    );
    const dB = runCli(
      "arch",
      [
        "prepare-draft",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--context-only",
      ],
      env,
    );
    assert.equal(dA.context.baseCid, c0.cid);
    assert.equal(dB.context.baseCid, c0.cid);

    // Subagent A switches decision to Plan Y and commits first
    writeFileSync(
      dA.context.draftFile,
      "# Context — WI1 (arch)\n\n## Decisions\n- Plan X -> Plan Y (User approved)\n\n## Next\n- Check edge cases\n",
      "utf8",
    );
    const cA = runCli(
      "arch",
      [
        "commit-context",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--from",
        dA.draftDir,
        "--cleanup",
      ],
      env,
    );
    assert.equal(cA.status, "OK");
    assert.notEqual(cA.cid, c0.cid);

    // Subagent B edits based on stale base -> MUST fail with CONFLICT + both diffs!
    writeFileSync(
      dB.context.draftFile,
      "# Context — WI1 (arch)\n\n## Decisions\n- Use Plan X\n\n## Next\n- Verify timeout boundary\n",
      "utf8",
    );
    const conflictOut = execFileSync(
      process.execPath,
      [
        CLI.arch,
        "commit-context",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--from",
        dB.draftDir,
        "--json",
      ],
      {
        env: { ...process.env, ...env },
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    // Note: execFileSync throws on exit code 1, so we shouldn't reach here
    assert.fail(`Expected CONFLICT exit 1, got: ${conflictOut}`);
  } catch (err) {
    if (err.status !== 1 || !err.stdout) throw err;
    const conflict = JSON.parse(err.stdout);
    assert.equal(conflict.status, "CONFLICT");
    assert.match(conflict.expectedCid, /^bafy/);
    assert.match(conflict.headCid, /^bafy/);
    assert.notEqual(conflict.expectedCid, conflict.headCid);
    assert.equal(existsSync(conflict.basePath), true);
    assert.equal(existsSync(conflict.oursPath), true);
    assert.equal(existsSync(conflict.theirsPath), true);
    assert.ok(
      conflict.theirsDiff.includes("Plan X -> Plan Y"),
      `Expected theirs/base diff to show Plan Y: ${conflict.theirsDiff}`,
    );
    assert.ok(
      conflict.oursDiff.includes("Verify timeout boundary"),
      `Expected ours/base diff to show timeout boundary: ${conflict.oursDiff}`,
    );

    // Subagent B performs semantic 3-way merge and retries with --expected-cid <headCid> --cleanup
    writeFileSync(
      conflict.oursPath,
      "# Context — WI1 (arch)\n\n## Decisions\n- Plan X -> Plan Y (User approved)\n\n## Next\n- Verify timeout boundary for Plan Y\n",
      "utf8",
    );
    const draftDirB = dirname(dirname(conflict.oursPath));
    const ledgerDir = dirname(dirname(dirname(dirname(conflict.theirsPath))));
    const merged = runCli(
      "arch",
      [
        "commit-context",
        "--ledger",
        ledgerDir,
        "--work-item",
        "1",
        "--from",
        draftDirB,
        "--expected-cid",
        conflict.headCid,
        "--cleanup",
      ],
      env,
    );
    assert.equal(merged.status, "OK");
    assert.equal(merged.draftCleaned, true);
    assert.equal(existsSync(draftDirB), false);

    const finalRead = runCli(
      "arch",
      ["read-context", "--ledger", ledgerDir, "--work-item", "1"],
      env,
    );
    assert.equal(finalRead.cid, merged.cid);
    assert.ok(finalRead.content.includes("Plan X -> Plan Y"));
    assert.ok(finalRead.content.includes("Verify timeout boundary for Plan Y"));
  } finally {
    rmSync(tempHome, { recursive: true, force: true });
  }
});

test("Dual-loop control plane: next-action, pause/resume, piggyback directives guard, wait-event select(), and deterministic runner.mjs", async () => {
  const tempHome = mkdtempSync(join(tmpdir(), "pmo-dualloop-e2e-"));
  const env = { PMO_HOME: tempHome };
  const runnerBin = join(rootDir, "bin", "runner.mjs");
  try {
    const init = runCli(
      "pmo",
      ["init-project", "--goal", "Dual-loop test", "--project", "dl-demo"],
      env,
    );
    const ledger = init.ledgerDir;
    runCli(
      "pmo",
      ["create-work-item", "--ledger", ledger, "--title", "WI1", "--activate"],
      env,
    );

    // 1. next-action starts at pm proposing requirements
    const na1 = runCli("pmo", ["next-action", "--ledger", ledger], env);
    assert.equal(na1.kind, "dispatch");
    assert.equal(na1.role, "pm");
    assert.equal(na1.stage, "requirements");
    assert.equal(na1.action, "propose");
    assert.equal(Array.isArray(na1.towerSummary), true);
    assert.equal(na1.towerSummary.length, 6);

    // 2. pause-runner & resume-runner
    runCli(
      "pmo",
      ["pause-runner", "--ledger", ledger, "--reason", "Human review"],
      env,
    );
    const naPaused = runCli("pmo", ["next-action", "--ledger", ledger], env);
    assert.equal(naPaused.kind, "paused");
    runCli("pmo", ["resume-runner", "--ledger", ledger], env);

    // Propose & approve requirements so Stage 2 (tech-design) becomes active
    draftAndPropose("pm", "propose-requirements", {
      ledger,
      workItem: "1",
      stage: "requirements",
      content: "# Req v1",
      env,
    });
    const naNeedUser = runCli("pmo", ["next-action", "--ledger", ledger], env);
    assert.equal(naNeedUser.kind, "need-user");
    assert.equal(naNeedUser.stage, "requirements");

    // 3. wait-event (OS select()) wakes immediately when stage.approved is appended concurrently
    const waitChild = spawn(
      process.execPath,
      [
        CLI.pmo,
        "wait-event",
        "--ledger",
        ledger,
        "--after-seq",
        String(naNeedUser.latestSeq),
        "--filter",
        "stage.approved",
        "--timeout",
        "10",
        "--json",
      ],
      { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] },
    );
    let waitStdout = "";
    waitChild.stdout.on("data", (chunk) => {
      waitStdout += String(chunk);
    });
    const waitExit = new Promise((res) => waitChild.on("close", res));

    await new Promise((r) => setTimeout(r, 250));
    runCli(
      "pmo",
      [
        "approve-stage",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--stage",
        "requirements",
      ],
      env,
    );
    const waitCode = await waitExit;
    assert.equal(waitCode, 0);
    const waitRes = JSON.parse(waitStdout);
    assert.equal(waitRes.matched, true);
    assert.equal(waitRes.timedOut, false);
    assert.ok(
      waitRes.reasons.some((r) => r.startsWith("event:stage.approved@")),
    );

    // 4. Piggyback directive guard: add directive for arch -> prepare-draft shows it -> propose without --ack-directives is BLOCKED!
    const dirEv = runCli(
      "pmo",
      [
        "add-directive",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--role",
        "arch",
        "--text",
        "Use pure ESM without build step",
      ],
      env,
    );
    const archDraft = runCli(
      "arch",
      [
        "prepare-draft",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--stage",
        "tech-design",
      ],
      env,
    );
    assert.equal(archDraft.pendingDirectives.length, 1);
    assert.equal(archDraft.pendingDirectives[0].seq, dirEv.seq);
    writeFileSync(
      join(archDraft.stageDir, "index.md"),
      "# Tech Design v1",
      "utf8",
    );

    let blockedErr = null;
    try {
      execFileSync(
        process.execPath,
        [
          CLI.arch,
          "propose-tech-design",
          "--ledger",
          ledger,
          "--work-item",
          "1",
          "--from",
          archDraft.draftDir,
          "--json",
        ],
        {
          env: { ...process.env, ...env },
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
    } catch (err) {
      blockedErr = err;
    }
    assert.ok(
      blockedErr && blockedErr.status === 1,
      "Expected NEW_DIRECTIVES exit 1",
    );
    const blockedJson = JSON.parse(blockedErr.stdout);
    assert.equal(blockedJson.status, "NEW_DIRECTIVES");
    assert.equal(blockedJson.latestDirectiveSeq, dirEv.seq);

    // Retry with --ack-directives <seq> -> succeeds!
    const tdOk = runCli(
      "arch",
      [
        "propose-tech-design",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--from",
        archDraft.draftDir,
        "--ack-directives",
        String(dirEv.seq),
      ],
      env,
    );
    assert.equal(tdOk.status, "approved"); // tech-design has 0 approvers -> auto-approved
    runCli("arch", ["cleanup-draft", "--from", archDraft.draftDir], env);

    // 5. Deterministic runner.mjs executes Stages 3..6 automatically with a mock adapter and stops cleanly at need-user (acceptance)
    const mockAdapterPath = join(tempHome, "mock-adapter.mjs");
    writeFileSync(
      mockAdapterPath,
      `import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
let raw = "";
for await (const c of process.stdin) raw += c;
const pkt = JSON.parse(raw);
const run = (args) => JSON.parse(execFileSync(process.execPath, [pkt.cliPath, ...args, "--ledger", pkt.ledgerDir, "--json"], { encoding: "utf8" }));
if (pkt.action === "propose") {
  const d = run(["prepare-draft", "--work-item", pkt.workItemId, "--stage", pkt.stage]);
  writeFileSync(join(d.stageDir, "index.md"), "# Auto " + pkt.stage, "utf8");
  run(["propose-" + pkt.stage, "--work-item", pkt.workItemId, "--from", d.draftDir]);
  run(["cleanup-draft", "--from", d.draftDir]);
} else if (pkt.action === "review") {
  run(["approve-stage", "--work-item", pkt.workItemId, "--stage", pkt.stage]);
}
`,
      "utf8",
    );

    const runnerOut = execFileSync(
      process.execPath,
      [
        runnerBin,
        "--ledger",
        ledger,
        "--adapter",
        `node "${mockAdapterPath}"`,
        "--json",
      ],
      { env: { ...process.env, ...env }, encoding: "utf8" },
    );
    const runnerRes = JSON.parse(runnerOut);
    assert.equal(runnerRes.status, "need-user");
    assert.equal(runnerRes.action.stage, "acceptance");
    assert.equal(runnerRes.stepsExecuted, 7); // test-plan(propose+review), impl(propose+review), deploy(propose+review), acceptance(propose)

    // 6. Verify 3-tier adapter resolution (builtin -> user-config override) & troubleshooting diagnostics on failure
    const dryBuiltin = JSON.parse(
      execFileSync(
        process.execPath,
        [
          runnerBin,
          "--ledger",
          ledger,
          "--adapter",
          "copilot",
          "--dry-run",
          "--json",
        ],
        { env: { ...process.env, ...env }, encoding: "utf8" },
      ),
    );
    assert.equal(dryBuiltin.adapter.source, "builtin");
    assert.ok(dryBuiltin.adapter.command.includes("adapter-exec.mjs"));

    // Override "copilot" in user config.json with a failing command to test Tier 1 + troubleshooting
    writeFileSync(
      join(tempHome, "config.json"),
      JSON.stringify({
        adapters: {
          copilot: `"${process.execPath}" -e "console.error('simulated-adapter-crash'); process.exit(42)"`,
        },
      }),
      "utf8",
    );
    // Create a fresh work item #2 so runner has a dispatchable step
    runCli(
      "pmo",
      ["create-work-item", "--ledger", ledger, "--title", "WI2", "--activate"],
      env,
    );
    let failErr = null;
    try {
      execFileSync(
        process.execPath,
        [runnerBin, "--ledger", ledger, "--adapter", "copilot", "--json"],
        {
          env: { ...process.env, ...env },
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
    } catch (err) {
      failErr = err;
    }
    assert.ok(
      failErr && failErr.status === 1,
      "Expected runner failure exit 1",
    );
    const diag = JSON.parse(failErr.stdout);
    assert.equal(diag.status, "escalate");
    assert.equal(diag.adapter.source, "user-config");
    assert.equal(diag.adapter.configPath, join(tempHome, "config.json"));
    assert.equal(diag.lastStep.exitCode, 42);
    assert.ok(diag.stderrTail.includes("simulated-adapter-crash"));
    assert.ok(
      diag.troubleshooting.some((h) => h.includes("adapters.copilot")),
      `Expected troubleshooting to cite config entry: ${diag.troubleshooting.join(" | ")}`,
    );
  } finally {
    rmSync(tempHome, { recursive: true, force: true });
  }
});

test("Concurrent multi-work-item runner pool (--concurrency 3) + immediate per-item wait-event need-user while others keep running", async () => {
  const tempHome = mkdtempSync(join(tmpdir(), "pmo-concurrent-e2e-"));
  const env = { PMO_HOME: tempHome };
  const runnerBin = join(rootDir, "bin", "runner.mjs");
  try {
    const init = runCli(
      "pmo",
      [
        "init-project",
        "--goal",
        "3-item concurrent test",
        "--project",
        "conc-3",
      ],
      env,
    );
    const ledger = init.ledgerDir;

    // Create 3 independent work items:
    // WI#1 hits requirements user-gate fast; WI#2 & WI#3 have requirements auto-approved (0 approvers) and take longer in tech-design/implementation
    runCli(
      "pmo",
      [
        "create-work-item",
        "--ledger",
        ledger,
        "--title",
        "WI1-FastUserGate",
        "--activate",
      ],
      env,
    );
    runCli(
      "pmo",
      [
        "create-work-item",
        "--ledger",
        ledger,
        "--title",
        "WI2-SlowBackground",
        "--skip",
        "test-plan,deployment,acceptance",
        "--activate",
      ],
      env,
    );
    runCli(
      "pmo",
      [
        "create-work-item",
        "--ledger",
        ledger,
        "--title",
        "WI3-SlowBackground",
        "--skip",
        "test-plan,deployment,acceptance",
        "--activate",
      ],
      env,
    );
    runCli(
      "pmo",
      [
        "set-stage-approvers",
        "--ledger",
        ledger,
        "--work-item",
        "2",
        "--stage",
        "requirements",
        "--none",
      ],
      env,
    );
    runCli(
      "pmo",
      [
        "set-stage-approvers",
        "--ledger",
        ledger,
        "--work-item",
        "3",
        "--stage",
        "requirements",
        "--none",
      ],
      env,
    );

    const statusBefore = runCli(
      "pmo",
      ["next-action", "--ledger", ledger],
      env,
    );
    assert.equal(statusBefore.parallelizable.length, 3);

    // Mock adapter: WI#1 finishes fast (50ms), WI#2 & WI#3 sleep 400ms per step so concurrency & early wake are provable
    const adapterPath = join(tempHome, "conc-adapter.mjs");
    writeFileSync(
      adapterPath,
      `import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
let raw = "";
for await (const c of process.stdin) raw += c;
const pkt = JSON.parse(raw);
const delay = pkt.workItemId === "1" ? 40 : 350;
await new Promise((r) => setTimeout(r, delay));
const run = (args) => JSON.parse(execFileSync(process.execPath, [pkt.cliPath, ...args, "--ledger", pkt.ledgerDir, "--json"], { encoding: "utf8" }));
if (pkt.action === "propose") {
  const d = run(["prepare-draft", "--work-item", pkt.workItemId, "--stage", pkt.stage]);
  writeFileSync(join(d.stageDir, "index.md"), "# Auto " + pkt.workItemId + "/" + pkt.stage, "utf8");
  run(["propose-" + pkt.stage, "--work-item", pkt.workItemId, "--from", d.draftDir]);
  run(["cleanup-draft", "--from", d.draftDir]);
} else if (pkt.action === "review") {
  run(["approve-stage", "--work-item", pkt.workItemId, "--stage", pkt.stage]);
}
`,
      "utf8",
    );

    // Start wait-event watching for per-item need-user BEFORE starting runner
    const waitChild = spawn(
      process.execPath,
      [
        CLI.pmo,
        "wait-event",
        "--ledger",
        ledger,
        "--after-seq",
        String(statusBefore.latestSeq),
        "--filter",
        "need-user",
        "--timeout",
        "15",
        "--json",
      ],
      { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] },
    );
    let waitOut = "";
    waitChild.stdout.on("data", (c) => {
      waitOut += String(c);
    });
    const waitDone = new Promise((r) =>
      waitChild.on("close", (code) => r({ code, at: Date.now() })),
    );

    // Start concurrent runner (--concurrency 3)
    const runnerChild = spawn(
      process.execPath,
      [
        runnerBin,
        "--ledger",
        ledger,
        "--concurrency",
        "3",
        "--adapter",
        `"${process.execPath}" "${adapterPath}"`,
        "--json",
      ],
      { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] },
    );
    let runnerOut = "";
    runnerChild.stdout.on("data", (c) => {
      runnerOut += String(c);
    });
    const runnerDone = new Promise((r) =>
      runnerChild.on("close", (code) => r({ code, at: Date.now() })),
    );

    // wait-event MUST wake up for WI#1 while runner is still executing WI#2 and WI#3!
    const waitResult = await waitDone;
    assert.equal(waitResult.code, 0);
    const waitJson = JSON.parse(waitOut);
    assert.equal(waitJson.matched, true);
    assert.ok(
      waitJson.reasons.includes("need-user:1:requirements"),
      `Expected immediate per-item wake for WI#1, got: ${waitJson.reasons.join(", ")}`,
    );

    const runnerResult = await runnerDone;
    assert.equal(runnerResult.code, 0);
    const runnerJson = JSON.parse(runnerOut);
    assert.ok(
      runnerJson.maxConcurrentObserved >= 2,
      `Expected true parallelism (>=2), observed: ${runnerJson.maxConcurrentObserved}`,
    );
    assert.equal(runnerJson.status, "need-user");
    assert.equal(runnerJson.action.workItemId, "1");
    assert.ok(
      waitResult.at <= runnerResult.at,
      "wait-event should wake before or as runner finishes background work items",
    );

    // WI#2 and WI#3 must have completed in the background while WI#1 waited for user!
    const wi2 = runCli(
      "pmo",
      ["show-work-item", "--ledger", ledger, "--work-item", "2"],
      env,
    );
    const wi3 = runCli(
      "pmo",
      ["show-work-item", "--ledger", ledger, "--work-item", "3"],
      env,
    );
    assert.equal(wi2.complete, true);
    assert.equal(wi3.complete, true);
  } finally {
    rmSync(tempHome, { recursive: true, force: true });
  }
});

test("Backlog & active DAG scheduling: default backlog, activate with dependsOn, cycle rejection, and cascading deactivate", () => {
  const tempHome = mkdtempSync(join(tmpdir(), "pmo-dag-e2e-"));
  const env = { PMO_HOME: tempHome };
  try {
    const init = runCli(
      "pmo",
      ["init-project", "--goal", "DAG test", "--project", "dag-demo"],
      env,
    );
    const ledger = init.ledgerDir;

    // 1. Newly created items default to backlog and are NOT scheduled
    runCli(
      "pmo",
      [
        "create-work-item",
        "--ledger",
        ledger,
        "--title",
        "WI1",
        "--skip",
        "tech-design,test-plan,implementation,deployment,acceptance",
      ],
      env,
    );
    runCli(
      "pmo",
      ["create-work-item", "--ledger", ledger, "--title", "WI2"],
      env,
    );
    runCli(
      "pmo",
      ["create-work-item", "--ledger", ledger, "--title", "WI3"],
      env,
    );

    const naBacklog = runCli("pmo", ["next-action", "--ledger", ledger], env);
    assert.equal(naBacklog.kind, "need-user");
    assert.equal(naBacklog.reason, "no-active-work-items");
    assert.deepEqual(naBacklog.backlogIds, ["1", "2", "3"]);

    // 2. Activating WI#2 depending on backlog WI#1 MUST fail
    runCliExpectFail(
      "pmo",
      [
        "activate-work-item",
        "--ledger",
        ledger,
        "--work-item",
        "2",
        "--depends-on",
        "1",
      ],
      env,
    );

    // 3. Activate DAG: 1 -> 2 -> 3
    runCli(
      "pmo",
      ["activate-work-item", "--ledger", ledger, "--work-item", "1"],
      env,
    );
    runCli(
      "pmo",
      [
        "activate-work-item",
        "--ledger",
        ledger,
        "--work-item",
        "2",
        "--depends-on",
        "1",
      ],
      env,
    );
    runCli(
      "pmo",
      [
        "activate-work-item",
        "--ledger",
        ledger,
        "--work-item",
        "3",
        "--depends-on",
        "2",
      ],
      env,
    );

    // Only WI#1 is dispatchable because WI#2 waits on #1 and WI#3 waits on #2
    const naDag = runCli("pmo", ["next-action", "--ledger", ledger], env);
    assert.equal(naDag.kind, "dispatch");
    assert.equal(naDag.workItemId, "1");
    assert.deepEqual(
      naDag.parallelizable.map((d) => d.workItemId),
      ["1"],
    );

    // 4. Cycle detection: activating #1 depending on #3 MUST fail
    runCliExpectFail(
      "pmo",
      [
        "activate-work-item",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--depends-on",
        "3",
      ],
      env,
    );

    // 5. Deactivating #1 cascades #1, #2, AND #3 all back to backlog!
    const deact = runCli(
      "pmo",
      [
        "deactivate-work-item",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--reason",
        "Reprioritize",
      ],
      env,
    );
    assert.deepEqual(deact.cascadedIds, ["2", "3"]);
    for (const id of ["1", "2", "3"]) {
      const wi = runCli(
        "pmo",
        ["show-work-item", "--ledger", ledger, "--work-item", id],
        env,
      );
      assert.equal(wi.scheduleState, "backlog");
      assert.deepEqual(wi.dependsOn, []);
    }

    // 6. Re-activate #1 and #2 (--depends-on 1), complete #1 -> #2 unlocks immediately!
    runCli(
      "pmo",
      [
        "set-stage-approvers",
        "--ledger",
        ledger,
        "--work-item",
        "1",
        "--stage",
        "requirements",
        "--none",
      ],
      env,
    );
    runCli(
      "pmo",
      ["activate-work-item", "--ledger", ledger, "--work-item", "1"],
      env,
    );
    runCli(
      "pmo",
      [
        "activate-work-item",
        "--ledger",
        ledger,
        "--work-item",
        "2",
        "--depends-on",
        "1",
      ],
      env,
    );
    draftAndPropose("pm", "propose-requirements", {
      ledger,
      workItem: "1",
      stage: "requirements",
      content: "# WI1 done",
      env,
    });
    const naUnlocked = runCli("pmo", ["next-action", "--ledger", ledger], env);
    assert.equal(naUnlocked.kind, "dispatch");
    assert.equal(naUnlocked.workItemId, "2");

    // 7. Monotonic tightening available to all roles: dev re-enables deployment & arch adds qa approver to implementation without removing arch
    runCli(
      "pmo",
      [
        "configure-tower",
        "--ledger",
        ledger,
        "--work-item",
        "2",
        "--skip",
        "deployment",
      ],
      env,
    );
    const reEnabled = runCli(
      "dev",
      [
        "enable-stage",
        "--ledger",
        ledger,
        "--work-item",
        "2",
        "--stage",
        "deployment",
      ],
      env,
    );
    assert.equal(
      reEnabled.workItem.stages.find((s) => s.id === "deployment").skipped,
      false,
    );
    const addedApp = runCli(
      "arch",
      [
        "add-approver",
        "--ledger",
        ledger,
        "--work-item",
        "2",
        "--stage",
        "implementation",
        "--approver",
        "qa",
      ],
      env,
    );
    assert.deepEqual(addedApp.approvers, ["arch", "qa"]);
  } finally {
    rmSync(tempHome, { recursive: true, force: true });
  }
});

test("Per-work-item --repo routing in runner.mjs and set-work-item-repo", () => {
  const tempHome = mkdtempSync(join(tmpdir(), "pmo-multirepo-e2e-"));
  const env = { PMO_HOME: tempHome };
  const runnerBin = join(rootDir, "bin", "runner.mjs");
  try {
    const repoA = join(tempHome, "repo-a");
    const repoB = join(tempHome, "repo-b");
    const repoDefault = join(tempHome, "repo-default");
    mkdirSync(repoA, { recursive: true });
    mkdirSync(repoB, { recursive: true });
    mkdirSync(repoDefault, { recursive: true });

    const init = runCli(
      "pmo",
      ["init-project", "--goal", "Multi-repo runner", "--project", "mrepo"],
      env,
    );
    const ledger = init.ledgerDir;

    // WI#1 specifies --repo at creation time
    const wi1 = runCli(
      "pmo",
      [
        "create-work-item",
        "--ledger",
        ledger,
        "--title",
        "WI1-RepoA",
        "--repo",
        repoA,
        "--skip",
        "tech-design,test-plan,implementation,deployment,acceptance",
        "--activate",
      ],
      env,
    );
    assert.equal(wi1.workItem.repo, repoA);

    // WI#2 sets repo afterwards via set-work-item-repo
    const wi2 = runCli(
      "pmo",
      [
        "create-work-item",
        "--ledger",
        ledger,
        "--title",
        "WI2-RepoB",
        "--skip",
        "tech-design,test-plan,implementation,deployment,acceptance",
        "--activate",
      ],
      env,
    );
    assert.equal(wi2.workItem.repo, null);
    const wi2Set = runCli(
      "pmo",
      [
        "set-work-item-repo",
        "--ledger",
        ledger,
        "--work-item",
        "2",
        "--repo",
        repoB,
      ],
      env,
    );
    assert.equal(wi2Set.repo, repoB);
    assert.equal(wi2Set.workItem.repo, repoB);

    // WI#3 has no repo -> falls back to runner's --repo
    runCli(
      "pmo",
      [
        "create-work-item",
        "--ledger",
        ledger,
        "--title",
        "WI3-Default",
        "--skip",
        "tech-design,test-plan,implementation,deployment,acceptance",
        "--activate",
      ],
      env,
    );

    // Auto-approve requirements for all 3 so runner completes them in one pass
    for (const id of ["1", "2", "3"]) {
      runCli(
        "pmo",
        [
          "set-stage-approvers",
          "--ledger",
          ledger,
          "--work-item",
          id,
          "--stage",
          "requirements",
          "--none",
        ],
        env,
      );
    }

    const observedLog = join(tempHome, "observed-repos.jsonl");
    const adapterPath = join(tempHome, "repo-adapter.mjs");
    writeFileSync(
      adapterPath,
      `import { execFileSync } from "node:child_process";
import { appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
let raw = "";
for await (const c of process.stdin) raw += c;
const pkt = JSON.parse(raw);
appendFileSync(${JSON.stringify(observedLog)}, JSON.stringify({
  workItemId: pkt.workItemId,
  packetRepoDir: pkt.repoDir,
  envRepo: process.env.PMO_REPO,
}) + "\\n", "utf8");
const run = (args) => JSON.parse(execFileSync(process.execPath, [pkt.cliPath, ...args, "--ledger", pkt.ledgerDir, "--json"], { encoding: "utf8" }));
const d = run(["prepare-draft", "--work-item", pkt.workItemId, "--stage", pkt.stage]);
writeFileSync(join(d.stageDir, "index.md"), "# Auto " + pkt.workItemId, "utf8");
run(["propose-" + pkt.stage, "--work-item", pkt.workItemId, "--from", d.draftDir]);
run(["cleanup-draft", "--from", d.draftDir]);
`,
      "utf8",
    );

    const runnerRes = JSON.parse(
      execFileSync(
        process.execPath,
        [
          runnerBin,
          "--ledger",
          ledger,
          "--repo",
          repoDefault,
          "--concurrency",
          "3",
          "--adapter",
          `"${process.execPath}" "${adapterPath}"`,
          "--json",
        ],
        { env: { ...process.env, ...env }, encoding: "utf8" },
      ),
    );
    assert.equal(runnerRes.status, "done");
    assert.equal(runnerRes.stepsExecuted, 3);

    const records = readFileSync(observedLog, "utf8")
      .trim()
      .split(/\r?\n/)
      .map((l) => JSON.parse(l));
    const byId = Object.fromEntries(records.map((r) => [r.workItemId, r]));
    assert.equal(byId["1"].packetRepoDir, repoA);
    assert.equal(byId["1"].envRepo, repoA);
    assert.equal(byId["2"].packetRepoDir, repoB);
    assert.equal(byId["2"].envRepo, repoB);
    assert.equal(byId["3"].packetRepoDir, repoDefault);
    assert.equal(byId["3"].envRepo, repoDefault);

    // Clearing repo resets wi.repo back to null
    const cleared = runCli(
      "pmo",
      ["set-work-item-repo", "--ledger", ledger, "--work-item", "2", "--clear"],
      env,
    );
    assert.equal(cleared.repo, null);
    assert.equal(cleared.workItem.repo, null);
  } finally {
    rmSync(tempHome, { recursive: true, force: true });
  }
});

test("Segmented event log rollover, snapshot loading, and schemaVersion mismatch fallback", () => {
  const tempHome = mkdtempSync(join(tmpdir(), "pmo-seg-e2e-"));
  const env = { PMO_HOME: tempHome, PMO_EVENT_SEGMENT_SIZE: "5" };
  try {
    const init = runCli(
      "pmo",
      ["init-project", "--goal", "Test segmented events", "--project", "seg"],
      env,
    );
    const ledger = init.ledgerDir;

    // Generate 11 more events (total 12: seq 1..12 -> 2 sealed segments of 5 + 2 in current.jsonl)
    for (let i = 1; i <= 11; i++) {
      runCli(
        "pmo",
        ["create-work-item", "--ledger", ledger, "--title", `Item ${i}`],
        env,
      );
    }

    assert.equal(
      existsSync(join(ledger, "events", "000001-000005.jsonl")),
      true,
    );
    assert.equal(
      existsSync(join(ledger, "events", "000006-000010.jsonl")),
      true,
    );
    assert.equal(existsSync(join(ledger, "snapshots", "000005.json")), true);
    assert.equal(existsSync(join(ledger, "snapshots", "000010.json")), true);

    const currentLines = readFileSync(
      join(ledger, "events", "current.jsonl"),
      "utf8",
    )
      .trim()
      .split(/\r?\n/);
    assert.equal(currentLines.length, 2);
    assert.equal(JSON.parse(currentLines[0]).seq, 11);
    assert.equal(JSON.parse(currentLines[1]).seq, 12);

    const statusBefore = runCli(
      "pmo",
      ["show-status", "--ledger", ledger],
      env,
    );
    assert.equal(statusBefore.eventCount, 12);
    assert.equal(statusBefore.workItems.length, 11);

    // Corrupt / bump schemaVersion on latest snapshot -> must fall back cleanly to earlier snapshot/full replay
    const snap10Path = join(ledger, "snapshots", "000010.json");
    const snap10 = JSON.parse(readFileSync(snap10Path, "utf8"));
    assert.equal(snap10.schemaVersion, 1);
    assert.equal(snap10.seq, 10);
    writeFileSync(
      snap10Path,
      JSON.stringify({ ...snap10, schemaVersion: 999 }, null, 2),
      "utf8",
    );

    const statusAfterMismatch = runCli(
      "pmo",
      ["show-status", "--ledger", ledger],
      env,
    );
    assert.equal(statusAfterMismatch.eventCount, 12);
    assert.equal(statusAfterMismatch.workItems.length, 11);

    // Remove all snapshots -> full replay from sealed segments + current.jsonl still matches
    rmSync(join(ledger, "snapshots"), { recursive: true, force: true });
    const statusFullReplay = runCli(
      "pmo",
      ["show-status", "--ledger", ledger],
      env,
    );
    assert.equal(statusFullReplay.eventCount, 12);
    assert.equal(statusFullReplay.workItems.length, 11);
  } finally {
    rmSync(tempHome, { recursive: true, force: true });
  }
});

test("Standalone bin/migrate-ledger.mjs converts legacy events.jsonl into segmented events/ and snapshots/", () => {
  const tempHome = mkdtempSync(join(tmpdir(), "pmo-migrate-e2e-"));
  const env = { PMO_HOME: tempHome };
  const migrateBin = join(rootDir, "bin", "migrate-ledger.mjs");
  try {
    const ledger = join(tempHome, "projects", "legacy-demo");
    mkdirSync(ledger, { recursive: true });

    const legacyEvents = [
      {
        seq: 1,
        ts: "2026-01-01T00:00:00.000Z",
        type: "project.initialized",
        actor: "pmo",
        payload: { slug: "legacy-demo", goal: "Migrate legacy ledger" },
      },
      {
        seq: 2,
        ts: "2026-01-01T00:00:01.000Z",
        type: "role.model.set",
        actor: "pmo",
        payload: { role: "dev", model: "dev-model-v1", reason: "pin" },
      },
    ];
    for (let i = 1; i <= 10; i++) {
      legacyEvents.push({
        seq: i + 2,
        ts: `2026-01-01T00:00:${String(i + 1).padStart(2, "0")}.000Z`,
        type: "work_item.created",
        actor: "pmo",
        payload: {
          id: String(i),
          title: `Legacy WI ${i}`,
          kind: "feature",
          repo: i === 1 ? "D:\\repos\\alpha" : null,
          active: i === 1,
        },
      });
    }
    writeFileSync(
      join(ledger, "events.jsonl"),
      `${legacyEvents.map((e) => JSON.stringify(e)).join("\n")}\n`,
      "utf8",
    );

    // Direct CLI access before migration must fail with a migration hint
    const failErr = runCliExpectFail(
      "pmo",
      ["show-status", "--ledger", ledger],
      env,
    );
    assert.match(failErr, /migrate-ledger\.mjs/);

    // Dry run should not create events/ or remove events.jsonl
    const dryRes = JSON.parse(
      execFileSync(
        process.execPath,
        [
          migrateBin,
          "--ledger",
          ledger,
          "--segment-size",
          "5",
          "--dry-run",
          "--json",
        ],
        { env: { ...process.env, ...env }, encoding: "utf8" },
      ),
    );
    assert.equal(dryRes.dryRun, true);
    assert.equal(dryRes.totalEvents, 12);
    assert.equal(dryRes.sealedSegments.length, 2);
    assert.equal(dryRes.currentSegmentEvents, 2);
    assert.equal(existsSync(join(ledger, "events")), false);

    // Actual migration with --keep-backup
    const migRes = JSON.parse(
      execFileSync(
        process.execPath,
        [
          migrateBin,
          "--ledger",
          ledger,
          "--segment-size",
          "5",
          "--keep-backup",
          "--json",
        ],
        { env: { ...process.env, ...env }, encoding: "utf8" },
      ),
    );
    assert.equal(migRes.verified, true);
    assert.equal(existsSync(join(ledger, "events.jsonl")), false);
    assert.equal(existsSync(join(ledger, "events.jsonl.bak")), true);
    assert.equal(
      existsSync(join(ledger, "events", "000001-000005.jsonl")),
      true,
    );
    assert.equal(
      existsSync(join(ledger, "events", "000006-000010.jsonl")),
      true,
    );
    assert.equal(existsSync(join(ledger, "events", "current.jsonl")), true);
    assert.equal(existsSync(join(ledger, "snapshots", "000005.json")), true);
    assert.equal(existsSync(join(ledger, "snapshots", "000010.json")), true);

    const status = runCli("pmo", ["show-status", "--ledger", ledger], env);
    assert.equal(status.eventCount, 12);
    assert.equal(status.workItems.length, 10);
    const wi1 = status.workItems.find((w) => w.id === "1");
    assert.equal(wi1.repo, "D:\\repos\\alpha");
    assert.equal(wi1.scheduleState, "active");

    // Verify new events can be appended seamlessly after migration
    const wi11 = runCli(
      "pmo",
      ["create-work-item", "--ledger", ledger, "--title", "Post-migration WI"],
      env,
    );
    assert.equal(wi11.workItem.id, "11");
    const statusAfter = runCli("pmo", ["show-status", "--ledger", ledger], env);
    assert.equal(statusAfter.eventCount, 13);
    assert.equal(statusAfter.workItems.length, 11);
  } finally {
    rmSync(tempHome, { recursive: true, force: true });
  }
});
