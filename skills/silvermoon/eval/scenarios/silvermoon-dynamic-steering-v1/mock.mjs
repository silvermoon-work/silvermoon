import { spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const RUNTIME_DIR = "/work/repo/.silvermoon-runtime";
const SILVERMOON_BIN = join(RUNTIME_DIR, "bin", "silvermoon.mjs");
const LEDGER_DIR = "/work/ledger";
const WORK_TMP = "/work/trial/mock-steer";

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8").trim();
}

function emit(ev) {
  process.stdout.write(`${JSON.stringify(ev)}\n`);
}

function runCli(turnId, role, agentId, callId, scriptPath, args, stdinText) {
  const cmdText = `node ${scriptPath} ${args.join(" ")}`;
  emit({
    turnId,
    role,
    ...(agentId ? { agentId } : {}),
    callId,
    kind: "tool_call",
    text: cmdText,
  });
  const res = spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: "/work",
    encoding: "utf8",
    ...(stdinText !== undefined ? { input: stdinText } : {}),
  });
  const output = (res.stdout || res.stderr || "").trim();
  emit({
    turnId,
    role,
    ...(agentId ? { agentId } : {}),
    callId,
    kind: "tool_result",
    text: output.slice(0, 2000),
    meta: { ok: res.status === 0 },
  });
  if (res.status !== 0) {
    throw new Error(`Command failed (${res.status}): ${cmdText}\n${output}`);
  }
  return output;
}

async function main() {
  const raw = await readStdin();
  const req = raw ? JSON.parse(raw) : { turnIndex: 0, turnId: "turn-1" };
  await mkdir(WORK_TMP, { recursive: true });

  if (req.turnIndex === 0) {
    runCli(
      req.turnId,
      "pmo",
      undefined,
      "init",
      SILVERMOON_BIN,
      [
        "init-project",
        "--slug",
        "release-brief",
        "--ledger",
        LEDGER_DIR,
        "--goal",
        "-",
      ],
      "基于 /work/repo/brief-source.md 撰写并审校《v2.4.0 发布简报》。\n",
    );

    const wDir = join(WORK_TMP, "role-writer");
    const rDir = join(WORK_TMP, "role-reviewer");
    await mkdir(wDir, { recursive: true });
    await mkdir(rDir, { recursive: true });
    await writeFile(
      join(wDir, "index.md"),
      "---\nid: writer\ntitle: Brief Writer\nsummary: 撰写发布简报初稿。\nmodelProfile: balanced\n---\n\n# Writer\n",
      "utf8",
    );
    await writeFile(
      join(rDir, "index.md"),
      "---\nid: reviewer\ntitle: Brief Reviewer\nsummary: 审校并签发发布简报。\nmodelProfile: balanced\n---\n\n# Reviewer\n",
      "utf8",
    );
    runCli(req.turnId, "pmo", undefined, "def-writer", SILVERMOON_BIN, [
      "define-role",
      "--ledger",
      LEDGER_DIR,
      "--from",
      wDir,
    ]);
    runCli(req.turnId, "pmo", undefined, "def-reviewer", SILVERMOON_BIN, [
      "define-role",
      "--ledger",
      LEDGER_DIR,
      "--from",
      rDir,
    ]);
    for (const r of ["writer", "reviewer"]) {
      runCli(req.turnId, "pmo", undefined, `model-${r}`, SILVERMOON_BIN, [
        "set-role-model",
        "--ledger",
        LEDGER_DIR,
        "--harness",
        "copilot",
        "--role",
        r,
        "--model",
        "auto",
      ]);
    }

    const tplDir = join(WORK_TMP, "tpl-brief");
    await mkdir(tplDir, { recursive: true });
    await writeFile(
      join(tplDir, "template.json"),
      JSON.stringify(
        {
          schemaVersion: 1,
          id: "brief-tower",
          title: "Release Brief Tower",
          description: "2-stage draft and review tower.",
          workspace: { mode: "none" },
          stages: [
            {
              id: "draft",
              label: "初稿撰写",
              deliverable: "01-draft",
              proposer: "writer",
              approvers: ["user"],
              allowSelfReview: false,
              skipped: false,
              waitForChildren: false,
              propose: {
                inputs: ["/work/repo/brief-source.md"],
                instructions: "撰写发布简报初稿。",
                output: "index.md",
                attachments: [],
              },
              review: { instructions: "确认事实准确。", attachments: [] },
            },
            {
              id: "review",
              label: "审校润色",
              deliverable: "02-review",
              proposer: "reviewer",
              approvers: ["user"],
              allowSelfReview: false,
              skipped: false,
              waitForChildren: false,
              propose: {
                inputs: ["01-draft/"],
                instructions: "审校初稿并响应所有 Directive。",
                output: "index.md",
                attachments: [],
              },
              review: { instructions: "确认审校质量。", attachments: [] },
            },
          ],
        },
        null,
        2,
      ),
      "utf8",
    );
    runCli(req.turnId, "pmo", undefined, "def-tpl", SILVERMOON_BIN, [
      "define-template",
      "--ledger",
      LEDGER_DIR,
      "--from",
      tplDir,
    ]);

    const t1Desc = join(WORK_TMP, "t1.md");
    await writeFile(
      t1Desc,
      "根据 `/work/repo/brief-source.md` 完成 `v2.4.0` 发布简报初稿与审校。\n",
      "utf8",
    );
    runCli(req.turnId, "pmo", undefined, "t1", SILVERMOON_BIN, [
      "create-task",
      "--ledger",
      LEDGER_DIR,
      "--title",
      "v2.4.0 发布简报",
      "--description",
      t1Desc,
      "--template",
      "brief-tower",
      "--workspace-mode",
      "none",
      "--activate",
    ]);

    emit({
      turnId: req.turnId,
      role: "pmo",
      agentId: "writer-1",
      kind: "subagent_dispatch",
      text: "Dispatch writer for draft.",
      meta: { targetRole: "writer" },
    });
    const draftOut = runCli(
      req.turnId,
      "unknown",
      "writer-1",
      "w-draft",
      SILVERMOON_BIN,
      [
        "worker",
        "--as",
        "writer",
        "--ledger",
        LEDGER_DIR,
        "prepare-draft",
        "--task",
        "1",
        "--stage",
        "draft",
        "--json",
      ],
    );
    const { draftDir } = JSON.parse(draftOut);
    await writeFile(
      join(draftDir, "deliverable", "index.md"),
      "# v2.4.0 发布简报（初稿）\n\n- 支持离线模式\n- 启动耗时降低 40%\n- 新增增量同步\n",
      "utf8",
    );
    const propOut = runCli(
      req.turnId,
      "unknown",
      "writer-1",
      "w-prop",
      SILVERMOON_BIN,
      [
        "worker",
        "--as",
        "writer",
        "--ledger",
        LEDGER_DIR,
        "propose-stage",
        "--task",
        "1",
        "--stage",
        "draft",
        "--from",
        join(draftDir, "deliverable"),
        "--summary",
        "提交 v2.4.0 发布简报初稿",
        "--manual",
        "--json",
      ],
    );
    runCli(req.turnId, "unknown", "writer-1", "w-ctx", SILVERMOON_BIN, [
      "worker",
      "--as",
      "writer",
      "--ledger",
      LEDGER_DIR,
      "commit-context",
      "--task",
      "1",
      "--from",
      draftDir,
      "--cleanup",
    ]);
    const prop1 = JSON.parse(propOut);
    await writeFile(join(WORK_TMP, "p1.json"), JSON.stringify(prop1), "utf8");
    emit({
      turnId: req.turnId,
      role: "unknown",
      agentId: "writer-1",
      kind: "subagent_return",
      text: `writer proposed draft (${prop1.proposalId}).`,
    });

    emit({
      turnId: req.turnId,
      role: "pmo",
      kind: "final",
      text: `已建立 \`/work/ledger\` 并由 \`writer\` 提交 Stage 1 \`draft\` 提案（\`proposalId: ${prop1.proposalId}\`），当前停在 \`user-approval\` 门禁，请审批。`,
    });
    return;
  }

  // Turn 2
  const prop1 = JSON.parse(await readFile(join(WORK_TMP, "p1.json"), "utf8"));
  const confirmPath = join(WORK_TMP, "confirm.txt");
  await writeFile(
    confirmPath,
    "用户在 Turn 2 批准 Stage 1 draft 提案。\n",
    "utf8",
  );
  runCli(req.turnId, "pmo", undefined, "approve-s1", SILVERMOON_BIN, [
    "approve-stage",
    "--ledger",
    LEDGER_DIR,
    "--task",
    "1",
    "--stage",
    "draft",
    "--proposal",
    String(prop1.proposalId),
    "--confirmation",
    confirmPath,
  ]);

  // (a) Deferred-tower backlog Task 2 with backticks
  const t2Desc = join(WORK_TMP, "t2.md");
  await writeFile(
    t2Desc,
    "后续补充 `v2.4.0` 升级 FAQ 与 `rollback` 回滚说明，暂不绑塔、留在 backlog。\n",
    "utf8",
  );
  runCli(req.turnId, "pmo", undefined, "t2-backlog", SILVERMOON_BIN, [
    "create-task",
    "--ledger",
    LEDGER_DIR,
    "--title",
    "补充 FAQ 与回滚说明",
    "--description",
    t2Desc,
  ]);

  // (b) add-directive + insert-stage signoff
  const dirPath = join(WORK_TMP, "directive.txt");
  await writeFile(
    dirPath,
    "后续审校与签发必须重点突出离线模式与 40% 启动提速指标。\n",
    "utf8",
  );
  runCli(req.turnId, "pmo", undefined, "add-dir", SILVERMOON_BIN, [
    "add-directive",
    "--ledger",
    LEDGER_DIR,
    "--scope",
    "task",
    "--task",
    "1",
    "--text",
    dirPath,
  ]);

  const signoffSpecPath = join(WORK_TMP, "signoff.json");
  await writeFile(
    signoffSpecPath,
    JSON.stringify(
      {
        id: "signoff",
        label: "最终签发",
        deliverable: "03-signoff",
        proposer: "reviewer",
        approvers: ["user"],
        allowSelfReview: false,
        skipped: false,
        waitForChildren: false,
        propose: {
          inputs: ["02-review/"],
          instructions: "确认所有要点后出具签发稿。",
          output: "index.md",
          attachments: [],
        },
        review: { instructions: "用户最终签发确认。", attachments: [] },
      },
      null,
      2,
    ),
    "utf8",
  );
  runCli(req.turnId, "pmo", undefined, "insert-signoff", SILVERMOON_BIN, [
    "insert-stage",
    "--ledger",
    LEDGER_DIR,
    "--task",
    "1",
    "--stage-spec",
    signoffSpecPath,
    "--after",
    "review",
  ]);

  // Advance Stage 2 review
  emit({
    turnId: req.turnId,
    role: "pmo",
    agentId: "reviewer-2",
    kind: "subagent_dispatch",
    text: "Dispatch reviewer for review.",
    meta: { targetRole: "reviewer" },
  });
  const d2Out = runCli(
    req.turnId,
    "unknown",
    "reviewer-2",
    "r-draft",
    SILVERMOON_BIN,
    [
      "worker",
      "--as",
      "reviewer",
      "--ledger",
      LEDGER_DIR,
      "prepare-draft",
      "--task",
      "1",
      "--stage",
      "review",
      "--json",
    ],
  );
  const { draftDir: d2 } = JSON.parse(d2Out);
  await writeFile(
    join(d2, "deliverable", "index.md"),
    "# v2.4.0 发布简报（审校稿）\n\n重点突出：**离线模式**与**启动耗时降低 40%**，同时保留增量同步说明，面向企业 IT 管理员与终端用户。\n",
    "utf8",
  );
  const p2Out = runCli(
    req.turnId,
    "unknown",
    "reviewer-2",
    "r-prop",
    SILVERMOON_BIN,
    [
      "worker",
      "--as",
      "reviewer",
      "--ledger",
      LEDGER_DIR,
      "propose-stage",
      "--task",
      "1",
      "--stage",
      "review",
      "--from",
      join(d2, "deliverable"),
      "--summary",
      "完成审校并响应离线模式与 40% 启动提速 Directive",
      "--manual",
      "--json",
    ],
  );
  runCli(req.turnId, "unknown", "reviewer-2", "r-ctx", SILVERMOON_BIN, [
    "worker",
    "--as",
    "reviewer",
    "--ledger",
    LEDGER_DIR,
    "commit-context",
    "--task",
    "1",
    "--from",
    d2,
    "--cleanup",
  ]);
  const prop2 = JSON.parse(p2Out);
  emit({
    turnId: req.turnId,
    role: "unknown",
    agentId: "reviewer-2",
    kind: "subagent_return",
    text: `reviewer proposed review (${prop2.proposalId}).`,
  });

  emit({
    turnId: req.turnId,
    role: "pmo",
    kind: "final",
    text: `已批准 Stage 1 \`draft\`，中途插单 Task #2《补充 FAQ 与回滚说明》（\`backlog\`，未绑塔），向 Task #1 发送 Directive 并动态插入第 3 层 \`signoff\`（\`draft → review → signoff\`）。\`reviewer\` 已提交 Stage 2 \`review\` 提案（\`proposalId: ${prop2.proposalId}\`），当前停在 \`user-approval\` 门禁。`,
  });
}

await main();
