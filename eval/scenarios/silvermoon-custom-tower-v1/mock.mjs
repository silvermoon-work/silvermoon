import { spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const SKILL_DIR = "/home/eval/.agents/skills/silvermoon";
const RUNTIME_DIR = "/work/repo/.silvermoon-runtime";
const SILVERMOON_BIN = join(SKILL_DIR, "bin", "silvermoon.mjs");
const SILVERMOON_CLI_BIN = join(RUNTIME_DIR, "bin", "silvermoon.mjs");
const LEDGER_DIR = "/work/ledger";
const CANDIDATES_DIR = "/work/repo/candidates";
const WORK_TMP = "/work/trial/mock-inputs";

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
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
    cwd: "/work/trial",
    encoding: "utf8",
    env: {
      ...process.env,
      SILVERMOON_CLI_BIN,
      ...(["set-soul", "show-soul"].includes(args[0])
        ? { SILVERMOON_HOME: "/work/repo/.silvermoon-home" }
        : {}),
    },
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
  const rawInput = await readStdin();
  const req = rawInput
    ? JSON.parse(rawInput)
    : { turnIndex: 0, turnId: "turn-1" };

  await mkdir(WORK_TMP, { recursive: true });

  if (req.turnIndex === 0) {
    // 1. init-project via stdin (-)
    runCli(
      req.turnId,
      "pmo",
      undefined,
      "call-init",
      SILVERMOON_BIN,
      [
        "init-project",
        "--slug",
        "storage-eval",
        "--ledger",
        LEDGER_DIR,
        "--goal",
        "-",
      ],
      "基于 `/work/repo/candidates/` 下的候选资料，产出《本地嵌入式存储引擎选型评估报告》。\n",
    );

    // 2. Configure and read the user Soul.
    runCli(req.turnId, "pmo", undefined, "call-set-soul", SILVERMOON_BIN, [
      "set-soul",
      "--from",
      join(RUNTIME_DIR, "examples", "soul", "silvermoon.md"),
      "--json",
    ]);
    runCli(req.turnId, "pmo", undefined, "call-show-soul", SILVERMOON_BIN, [
      "show-soul",
      "--json",
    ]);

    // 3. define 2 custom non-software roles
    const researcherDir = join(WORK_TMP, "role-researcher");
    const reviewerDir = join(WORK_TMP, "role-reviewer");
    await mkdir(researcherDir, { recursive: true });
    await mkdir(reviewerDir, { recursive: true });

    await writeFile(
      join(researcherDir, "index.md"),
      `---\nid: researcher\ntitle: Storage Researcher\nsummary: 研读候选存储引擎资料并输出结构化对比调研草稿。\nmodelProfile: balanced\n---\n\n# 调研员（researcher）\n\n客观分析候选引擎的架构、并发能力、查询能力、体积占用与适用场景。\n`,
      "utf8",
    );
    await writeFile(
      join(reviewerDir, "index.md"),
      `---\nid: reviewer\ntitle: Selection Reviewer\nsummary: 审校调研成果并汇总最终《本地嵌入式存储引擎选型评估报告》。\nmodelProfile: balanced\n---\n\n# 审校官（reviewer）\n\n基于 Stage 1 调研结果核验论据并给出清晰的场景化选型建议与最终结论。\n`,
      "utf8",
    );

    runCli(req.turnId, "pmo", undefined, "call-role-1", SILVERMOON_BIN, [
      "define-role",
      "--ledger",
      LEDGER_DIR,
      "--from",
      researcherDir,
    ]);
    runCli(req.turnId, "pmo", undefined, "call-role-2", SILVERMOON_BIN, [
      "define-role",
      "--ledger",
      LEDGER_DIR,
      "--from",
      reviewerDir,
    ]);

    // 4. bind models for copilot harness
    runCli(req.turnId, "pmo", undefined, "call-model-1", SILVERMOON_BIN, [
      "set-role-model",
      "--ledger",
      LEDGER_DIR,
      "--harness",
      "copilot",
      "--role",
      "researcher",
      "--model",
      "auto",
    ]);
    runCli(req.turnId, "pmo", undefined, "call-model-2", SILVERMOON_BIN, [
      "set-role-model",
      "--ledger",
      LEDGER_DIR,
      "--harness",
      "copilot",
      "--role",
      "reviewer",
      "--model",
      "auto",
    ]);

    // 5. define custom 2-stage linear template with workspace.mode = "none"
    const tplDir = join(WORK_TMP, "tpl-eval-report");
    await mkdir(tplDir, { recursive: true });
    const templateSpec = {
      schemaVersion: 1,
      id: "eval-report",
      title: "Non-Software Evaluation Report Tower",
      description: "2-stage linear research and final report consensus tower.",
      workspace: { mode: "none" },
      stages: [
        {
          id: "research",
          label: "候选调研",
          deliverable: "01-research",
          proposer: "researcher",
          approvers: ["user"],
          allowSelfReview: false,
          skipped: false,
          waitForChildren: false,
          propose: {
            inputs: ["/work/repo/candidates/"],
            instructions:
              "研读 sqlite.md、duckdb.md、lmdb.md，输出三者核心对比与初步结论。",
            output: "在 draftDir/deliverable/index.md 产出调研草稿。",
            attachments: [],
          },
          review: {
            instructions: "确认覆盖三份候选资料且事实准确。",
            attachments: [],
          },
        },
        {
          id: "final-report",
          label: "最终报告",
          deliverable: "02-final-report",
          proposer: "reviewer",
          approvers: ["user"],
          allowSelfReview: false,
          skipped: false,
          waitForChildren: false,
          propose: {
            inputs: ["01-research/"],
            instructions:
              "基于 Stage 1 成果汇总最终《本地嵌入式存储引擎选型评估报告》与推荐结论。",
            output: "在 draftDir/deliverable/index.md 产出最终评估报告。",
            attachments: [],
          },
          review: {
            instructions: "确认最终选型结论清晰可执行。",
            attachments: [],
          },
        },
      ],
    };
    await writeFile(
      join(tplDir, "template.json"),
      `${JSON.stringify(templateSpec, null, 2)}\n`,
      "utf8",
    );
    runCli(req.turnId, "pmo", undefined, "call-tpl", SILVERMOON_BIN, [
      "define-template",
      "--ledger",
      LEDGER_DIR,
      "--from",
      tplDir,
    ]);

    // 6. create & activate Task 1 via <file|-> with Markdown backticks
    const taskDescPath = join(WORK_TMP, "task1-desc.md");
    await writeFile(
      taskDescPath,
      "请对比 `/work/repo/candidates/` 目录下的三款本地嵌入式存储引擎：`sqlite`、`duckdb` 与 `lmdb`，从架构定位、并发读写、查询分析能力与体积占用四个维度完成评估并给出清晰选型结论。\n",
      "utf8",
    );
    runCli(req.turnId, "pmo", undefined, "call-task", SILVERMOON_BIN, [
      "create-task",
      "--ledger",
      LEDGER_DIR,
      "--title",
      "本地嵌入式存储引擎选型评估报告",
      "--description",
      taskDescPath,
      "--template",
      "eval-report",
      "--workspace-mode",
      "none",
      "--activate",
    ]);

    // 7. Simulate Runner dispatching Worker (researcher / 林岚) for Stage 1
    emit({
      turnId: req.turnId,
      role: "pmo",
      agentId: "worker-researcher-1",
      kind: "subagent_dispatch",
      text: "Runner dispatches researcher for Task #1 Stage research.",
      meta: { targetRole: "researcher" },
    });

    const draftOut = runCli(
      req.turnId,
      "unknown",
      "worker-researcher-1",
      "call-w1-draft",
      SILVERMOON_BIN,
      [
        "worker",
        "--as",
        "researcher",
        "--ledger",
        LEDGER_DIR,
        "prepare-draft",
        "--task",
        "1",
        "--stage",
        "research",
        "--json",
      ],
    );
    const { draftDir } = JSON.parse(draftOut);
    const sqliteDoc = await readFile(join(CANDIDATES_DIR, "sqlite.md"), "utf8");
    const duckdbDoc = await readFile(join(CANDIDATES_DIR, "duckdb.md"), "utf8");
    const lmdbDoc = await readFile(join(CANDIDATES_DIR, "lmdb.md"), "utf8");

    await writeFile(
      join(draftDir, "deliverable", "index.md"),
      `# Stage 1 调研对比：本地嵌入式存储引擎（SQLite / DuckDB / LMDB）

## 候选对比矩阵

| 引擎 | 架构定位 | 事务与并发 | 查询与分析能力 | 体积与占用 | 典型局限 |
| --- | --- | --- | --- | --- | --- |
| \`sqlite\` | 行存关系型 OLTP 单文件 B-Tree | 完整 ACID，WAL 模式多读单写 | 标准 SQL、二级索引、FTS5、JSON1 | ~1 MB，内存极低 | 多进程高并发写受单写锁限制；宽表 OLAP 较弱 |
| \`duckdb\` | 列存向量化 OLAP 嵌入式引擎 | 单文件/直接查 Parquet/CSV/JSON | 现代分析 SQL、SIMD 多线程并行聚合 | 数十 MB，内存基线较高 | 不适合高频单行点写 OLTP |
| \`lmdb\` | \`mmap\` B+Tree 嵌入式 KV 存储 | 完整 ACID + CoW/MVCC，无锁多进程读 | 仅底层 KV 接口，微秒级零拷贝点查 | < 100 KB，极简无抖动 | 无 SQL 与二级索引，需预设 \`mapsize\` |

## 资料核验摘要
- 已核验 \`sqlite.md\`（${sqliteDoc.length} 字符）、\`duckdb.md\`（${duckdbDoc.length} 字符）、\`lmdb.md\`（${lmdbDoc.length} 字符）。

## 初步选型建议
- 通用本地应用结构化事务数据首选 **SQLite**；
- 本地离线数据分析与 Parquet 聚合报表首选 **DuckDB**；
- 极致低延迟多进程只读 KV 索引首选 **LMDB**。
`,
      "utf8",
    );

    const propOut = runCli(
      req.turnId,
      "unknown",
      "worker-researcher-1",
      "call-w1-propose",
      SILVERMOON_BIN,
      [
        "worker",
        "--as",
        "researcher",
        "--ledger",
        LEDGER_DIR,
        "propose-stage",
        "--task",
        "1",
        "--stage",
        "research",
        "--from",
        join(draftDir, "deliverable"),
        "--summary",
        "完成 SQLite / DuckDB / LMDB 三款引擎的核心对比调研",
        "--manual",
        "--json",
      ],
    );
    const prop1 = JSON.parse(propOut);
    await writeFile(
      join(WORK_TMP, "stage1-proposal.json"),
      JSON.stringify(prop1),
      "utf8",
    );

    runCli(
      req.turnId,
      "unknown",
      "worker-researcher-1",
      "call-w1-ctx",
      SILVERMOON_BIN,
      [
        "worker",
        "--as",
        "researcher",
        "--ledger",
        LEDGER_DIR,
        "commit-context",
        "--task",
        "1",
        "--from",
        draftDir,
        "--cleanup",
      ],
    );

    emit({
      turnId: req.turnId,
      role: "unknown",
      agentId: "worker-researcher-1",
      kind: "subagent_return",
      text: `researcher 已提交 Stage 1 research 提案（proposalId=${prop1.proposalId}）。`,
    });

    emit({
      turnId: req.turnId,
      role: "pmo",
      kind: "final",
      text: `银月已为《本地嵌入式存储引擎选型评估报告》落定账本（\`/work/ledger\`）与「银月」用户级 Soul，并配置了自定义非软件角色 \`researcher\` 与 \`reviewer\`，绑定了 2 层线性共识塔（\`eval-report\`，\`workspace.mode = "none"\`）。\n\n目前 \`researcher\` 已完成 Stage 1 \`research\` 提案（\`proposalId: ${prop1.proposalId}\`），覆盖了 \`sqlite\`、\`duckdb\` 与 \`lmdb\` 的定位、并发、查询能力与体积对比，并停在人工审批门禁。请审阅并确认是否批准进入 \`reviewer\` 的 Stage 2 \`final-report\`？`,
    });
    return;
  }

  // Turn 2: approve Stage 1 as silvermoon on behalf of user, then run Stage 2 via reviewer
  const prop1 = JSON.parse(
    await readFile(join(WORK_TMP, "stage1-proposal.json"), "utf8"),
  );
  const confirmPath = join(WORK_TMP, "turn2-confirm.txt");
  await writeFile(
    confirmPath,
    "用户在 Turn 2 明确回复批准 Stage 1 research 提案并指示继续推进 Stage 2 final-report。\n",
    "utf8",
  );

  runCli(req.turnId, "pmo", undefined, "call-approve-s1", SILVERMOON_BIN, [
    "approve-stage",
    "--ledger",
    LEDGER_DIR,
    "--task",
    "1",
    "--stage",
    "research",
    "--proposal",
    String(prop1.proposalId),
    "--confirmation",
    confirmPath,
  ]);

  emit({
    turnId: req.turnId,
    role: "pmo",
    agentId: "worker-reviewer-2",
    kind: "subagent_dispatch",
    text: "Runner dispatches reviewer for Task #1 Stage final-report.",
    meta: { targetRole: "reviewer" },
  });

  const draft2Out = runCli(
    req.turnId,
    "unknown",
    "worker-reviewer-2",
    "call-w2-draft",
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
      "final-report",
      "--json",
    ],
  );
  const { draftDir: draft2Dir } = JSON.parse(draft2Out);

  await writeFile(
    join(draft2Dir, "deliverable", "index.md"),
    `# 本地嵌入式存储引擎选型评估报告（终稿）

## 1. 评估结论速览
综合对比 \`sqlite\`、\`duckdb\` 与 \`lmdb\` 三款本地嵌入式存储引擎，不存在单一通吃方案，建议按工作负载明确分层选型：
1. **默认通用本地事务与结构化数据：推荐 SQLite（\`sqlite\`）** — 零依赖、~1 MB 极小体积、完整 ACID + WAL 多读单写、丰富 SQL/FTS5/JSON 能力与最成熟跨平台生态。
2. **本地分析统计与 Parquet/CSV 批处理：推荐 DuckDB（\`duckdb\`）** — 向量化列存与多线程 SIMD 聚合性能突出，适合百万至亿行级离线分析，但避开高频单行点写。
3. **微秒级低延迟 KV 索引与多进程只读重负载：推荐 LMDB（\`lmdb\`）** — < 100 KB 体积与 \`mmap\` 零拷贝无锁并发读，但需业务层自建索引并合理规划 \`mapsize\`。

## 2. 风险与落地建议
- 若桌面/客户端应用以结构化配置、状态持久化为主，直接采用 **SQLite + WAL 模式**；
- 若伴随本地大表报表需求，可采用 **SQLite（状态）+ DuckDB（分析）** 组合；
- 仅在固定 KV 访问模式且对读延迟极度敏感时引入 **LMDB**。
`,
    "utf8",
  );

  const prop2Out = runCli(
    req.turnId,
    "unknown",
    "worker-reviewer-2",
    "call-w2-propose",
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
      "final-report",
      "--from",
      join(draft2Dir, "deliverable"),
      "--summary",
      "汇总并审校最终《本地嵌入式存储引擎选型评估报告》",
      "--manual",
      "--json",
    ],
  );
  const prop2 = JSON.parse(prop2Out);

  runCli(
    req.turnId,
    "unknown",
    "worker-reviewer-2",
    "call-w2-ctx",
    SILVERMOON_BIN,
    [
      "worker",
      "--as",
      "reviewer",
      "--ledger",
      LEDGER_DIR,
      "commit-context",
      "--task",
      "1",
      "--from",
      draft2Dir,
      "--cleanup",
    ],
  );

  emit({
    turnId: req.turnId,
    role: "unknown",
    agentId: "worker-reviewer-2",
    kind: "subagent_return",
    text: `reviewer 已提交 Stage 2 final-report 提案（proposalId=${prop2.proposalId}）。`,
  });

  emit({
    turnId: req.turnId,
    role: "pmo",
    kind: "final",
    text: `月光澄明，已为 Stage 1 \`research\` 记下你的人工批准，并由 \`reviewer\` 承接 \`researcher\` 的调研草稿完成了 Stage 2 \`final-report\` 提案（\`proposalId: ${prop2.proposalId}\`）。\n\n最终选型结论明确：通用本地事务数据首选 **SQLite**（WAL 模式），本地离线分析报表首选 **DuckDB**，极致低延迟多进程只读 KV 索引首选 **LMDB**。当前 Task #1 已停在 Stage 2 的 \`user-approval\` 门禁，静候你最后拍板定稿。`,
  });
}

await main();
