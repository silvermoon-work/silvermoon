import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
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
    assert.equal(existsSync(join(ledger, "events.jsonl")), true);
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

    // 12. Verify events.jsonl is append-only with monotonic seq
    const lines = readFileSync(join(ledger, "events.jsonl"), "utf8")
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
        "--cleanup",
      ],
      env,
    );
    assert.equal(c0.status, "OK");
    assert.match(c0.cid, /^bafy/);
    assert.equal(c0.draftCleaned, true);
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
