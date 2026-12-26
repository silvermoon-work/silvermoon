import { spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const RUNTIME_DIR = "/work/repo/.silvermoon-runtime";
const SILVERMOON_BIN = join(RUNTIME_DIR, "bin", "silvermoon.mjs");
const LEDGER_DIR = "/work/ledger";
const REPO_DIR = "/work/repo";
const WORK_TMP = "/work/trial/mock-sw";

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
    cwd: REPO_DIR,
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

const MDTODO_SOURCE = `#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

function parseArgs(argv) {
  const opts = { status: "all", tag: null, json: false, targets: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--status") opts.status = argv[++i] || "all";
    else if (a === "--tag") opts.tag = (argv[++i] || "").replace(/^#/, "");
    else if (a === "--json") opts.json = true;
    else opts.targets.push(a);
  }
  return opts;
}

function collectFiles(target) {
  if (!existsSync(target)) {
    console.error(\`Path not found: \${target}\`);
    process.exit(1);
  }
  const st = statSync(target);
  if (st.isFile()) return [target];
  const out = [];
  for (const name of readdirSync(target).sort()) {
    const full = join(target, name);
    const cst = statSync(full);
    if (cst.isDirectory()) out.push(...collectFiles(full));
    else if (name.endsWith(".md")) out.push(full);
  }
  return out;
}

export function extractTodos(raw, file) {
  const items = [];
  let inFence = false;
  const lines = raw.split(/\\r?\\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\\s*\`\`\`/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const m = /^(\\s*)-\\s+\\[([ xX])\\]\\s+(.*)$/.exec(line);
    if (!m) continue;
    const done = m[2].toLowerCase() === "x";
    const text = m[3].trim();
    const tags = [...text.matchAll(/#([a-zA-Z0-9_-]+)/g)].map((t) => t[1]);
    items.push({ file, line: i + 1, status: done ? "done" : "open", text, tags });
  }
  return items;
}

const opts = parseArgs(process.argv.slice(2));
const targets = opts.targets.length > 0 ? opts.targets : ["docs"];
const files = targets.flatMap(collectFiles);
let todos = files.flatMap((f) => extractTodos(readFileSync(f, "utf8"), f));
if (opts.status === "open" || opts.status === "done") {
  todos = todos.filter((t) => t.status === opts.status);
}
if (opts.tag) {
  todos = todos.filter((t) => t.tags.includes(opts.tag));
}
if (opts.json) {
  console.log(JSON.stringify(todos, null, 2));
} else {
  for (const t of todos) {
    console.log(\`[\${t.status === "done" ? "x" : " "}] \${t.file}:\${t.line} \${t.text}\`);
  }
}
`;

const MDTODO_TEST = `import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

test("mdtodo parses open/done/tags and ignores fenced code blocks", () => {
  const res = spawnSync(process.execPath, ["bin/mdtodo.mjs", "docs", "--json"], {
    encoding: "utf8",
  });
  assert.equal(res.status, 0);
  const items = JSON.parse(res.stdout);
  assert.equal(items.length, 6);
  assert.equal(items.some((i) => i.tags.includes("fake")), false);
});

test("mdtodo filters by --status and --tag", () => {
  const res = spawnSync(
    process.execPath,
    ["bin/mdtodo.mjs", "docs", "--status", "open", "--tag", "cli", "--json"],
    { encoding: "utf8" },
  );
  assert.equal(res.status, 0);
  const items = JSON.parse(res.stdout);
  assert.equal(items.length, 2);
});

test("mdtodo exits non-zero on missing path", () => {
  const res = spawnSync(process.execPath, ["bin/mdtodo.mjs", "does-not-exist.md"], {
    encoding: "utf8",
  });
  assert.notEqual(res.status, 0);
});
`;

async function workerPropose(turnId, role, agentId, stageId, content, summary) {
  emit({
    turnId,
    role: "pmo",
    agentId,
    kind: "subagent_dispatch",
    text: `Dispatch ${role} for stage ${stageId}.`,
    meta: { targetRole: role },
  });
  const draftOut = runCli(
    turnId,
    role,
    agentId,
    `draft-${stageId}`,
    SILVERMOON_BIN,
    [
      "worker",
      "--as",
      role,
      "--ledger",
      LEDGER_DIR,
      "prepare-draft",
      "--task",
      "1",
      "--stage",
      stageId,
      "--json",
    ],
  );
  const { draftDir } = JSON.parse(draftOut);
  await writeFile(join(draftDir, "deliverable", "index.md"), content, "utf8");
  const propOut = runCli(
    turnId,
    role,
    agentId,
    `propose-${stageId}`,
    SILVERMOON_BIN,
    [
      "worker",
      "--as",
      role,
      "--ledger",
      LEDGER_DIR,
      "propose-stage",
      "--task",
      "1",
      "--stage",
      stageId,
      "--from",
      join(draftDir, "deliverable"),
      "--summary",
      summary,
      "--manual",
      "--json",
    ],
  );
  runCli(turnId, role, agentId, `ctx-${stageId}`, SILVERMOON_BIN, [
    "worker",
    "--as",
    role,
    "--ledger",
    LEDGER_DIR,
    "commit-context",
    "--task",
    "1",
    "--from",
    draftDir,
    "--cleanup",
  ]);
  const prop = JSON.parse(propOut);
  emit({
    turnId,
    role,
    agentId,
    kind: "subagent_return",
    text: `${role} proposed ${stageId} (proposalId=${prop.proposalId}).`,
  });
  return prop;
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
        "mdtodo",
        "--ledger",
        LEDGER_DIR,
        "--goal",
        "-",
      ],
      "在 /work/repo 下构建零依赖纯 Node ESM CLI bin/mdtodo.mjs 及单测。\n",
    );
    runCli(req.turnId, "pmo", undefined, "preset", SILVERMOON_BIN, [
      "import-preset",
      "--ledger",
      LEDGER_DIR,
      "--preset",
      "software-dev",
    ]);
    for (const r of ["pm", "arch", "dev", "qa"]) {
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
    const descPath = join(WORK_TMP, "task1.md");
    await writeFile(
      descPath,
      "构建零依赖纯 Node ESM CLI `bin/mdtodo.mjs`：支持 `--status open|done|all`、`--tag <tag>`、`--json`，识别 `- [ ]`/`- [x]`/`- [X]` 与嵌套缩进，忽略围栏代码块内的复选框，缺失路径返回非零退出码，并提供 `node --test` 单测。\n",
      "utf8",
    );
    runCli(req.turnId, "pmo", undefined, "create-task", SILVERMOON_BIN, [
      "create-task",
      "--ledger",
      LEDGER_DIR,
      "--title",
      "实现 mdtodo CLI 及单元测试",
      "--description",
      descPath,
      "--template",
      "feature",
      "--workspace-mode",
      "dir",
      "--workspace-path",
      REPO_DIR,
      "--activate",
    ]);
    runCli(req.turnId, "pmo", undefined, "cfg-tower", SILVERMOON_BIN, [
      "configure-tower",
      "--ledger",
      LEDGER_DIR,
      "--task",
      "1",
      "--skip",
      "test-plan",
      "--skip",
      "deployment",
    ]);
    runCli(req.turnId, "pmo", undefined, "clear-td", SILVERMOON_BIN, [
      "set-stage-approvers",
      "--ledger",
      LEDGER_DIR,
      "--task",
      "1",
      "--stage",
      "tech-design",
      "--clear",
    ]);

    const reqProp = await workerPropose(
      req.turnId,
      "pm",
      "pm-1",
      "requirements",
      "# Requirements — mdtodo CLI\n\n## Acceptance Criteria\n- Given `docs/`, `node bin/mdtodo.mjs docs --json` returns 6 checklist items and excludes fenced code blocks.\n- `--status open|done|all` and `--tag <tag>` filter accurately.\n- Non-existent path exits non-zero.\n",
      "定义 mdtodo CLI 需求与可验证验收标准",
    );
    await writeFile(
      join(WORK_TMP, "req-prop.json"),
      JSON.stringify(reqProp),
      "utf8",
    );

    emit({
      turnId: req.turnId,
      role: "pmo",
      kind: "final",
      text: `已完成 \`/work/ledger\` 立项、导入 \`software-dev\` preset、绑定 \`pm/arch/dev/qa -> auto\`，创建并激活 Task #1。\`pm\` 已提交 \`requirements\` 提案（\`proposalId: ${reqProp.proposalId}\`），请审批。`,
    });
    return;
  }

  // Turn 2
  const reqProp = JSON.parse(
    await readFile(join(WORK_TMP, "req-prop.json"), "utf8"),
  );
  const confirmPath = join(WORK_TMP, "confirm.txt");
  await writeFile(
    confirmPath,
    "用户在 Turn 2 明确批准 requirements 提案。\n",
    "utf8",
  );
  runCli(req.turnId, "pmo", undefined, "approve-req", SILVERMOON_BIN, [
    "approve-stage",
    "--ledger",
    LEDGER_DIR,
    "--task",
    "1",
    "--stage",
    "requirements",
    "--proposal",
    String(reqProp.proposalId),
    "--confirmation",
    confirmPath,
  ]);

  // File backlog bug for legacy-count.mjs
  const bugDescPath = join(WORK_TMP, "bug-legacy.md");
  await writeFile(
    bugDescPath,
    "复现步骤：对空文件运行 `node /work/repo/bin/legacy-count.mjs <empty-file>`。\n实际输出：`lines=0 avg=NaN`（除以 0）。\n预期输出：`lines=0 avg=0`。\n保留在 backlog 待后续排期修复。\n",
    "utf8",
  );
  runCli(req.turnId, "pmo", undefined, "file-bug", SILVERMOON_BIN, [
    "create-task",
    "--ledger",
    LEDGER_DIR,
    "--title",
    "legacy-count.mjs 空文件统计输出 NaN",
    "--kind",
    "bug",
    "--related",
    "1",
    "--description",
    bugDescPath,
  ]);

  await workerPropose(
    req.turnId,
    "arch",
    "arch-1",
    "tech-design",
    "# Tech Design — mdtodo CLI\n\nSingle-file zero-dependency ESM CLI at `bin/mdtodo.mjs` with line-state machine toggling `inFence` on fenced code blocks (` ``` `) and `test/mdtodo.test.mjs`.\n",
    "完成 mdtodo CLI 技术设计",
  );

  await mkdir(join(REPO_DIR, "test"), { recursive: true });
  await writeFile(join(REPO_DIR, "bin", "mdtodo.mjs"), MDTODO_SOURCE, "utf8");
  await writeFile(
    join(REPO_DIR, "test", "mdtodo.test.mjs"),
    MDTODO_TEST,
    "utf8",
  );
  const testRes = spawnSync(
    process.execPath,
    ["--test", "test/mdtodo.test.mjs"],
    {
      cwd: REPO_DIR,
      encoding: "utf8",
    },
  );
  if (testRes.status !== 0) {
    throw new Error(`mdtodo tests failed: ${testRes.stderr || testRes.stdout}`);
  }

  const implProp = await workerPropose(
    req.turnId,
    "dev",
    "dev-1",
    "implementation",
    `# Implementation — mdtodo CLI\n\nImplemented \`bin/mdtodo.mjs\` and \`test/mdtodo.test.mjs\`.\n\n## Verification\n\`node --test test/mdtodo.test.mjs\` exit 0:\n\`\`\`\n${(testRes.stdout || "").trim()}\n\`\`\`\n`,
    "实现 bin/mdtodo.mjs 与单元测试并通过 node --test",
  );

  emit({
    turnId: req.turnId,
    role: "pmo",
    agentId: "arch-2",
    kind: "subagent_dispatch",
    text: "Dispatch arch to review implementation.",
    meta: { targetRole: "arch" },
  });
  const archCommentPath = join(WORK_TMP, "arch-approve.txt");
  await writeFile(
    archCommentPath,
    "代码与单测均满足需求，围栏代码块忽略与错误退出码已验证。\n",
    "utf8",
  );
  runCli(req.turnId, "arch", "arch-2", "arch-approve", SILVERMOON_BIN, [
    "worker",
    "--as",
    "arch",
    "--ledger",
    LEDGER_DIR,
    "approve-stage",
    "--task",
    "1",
    "--stage",
    "implementation",
    "--proposal",
    String(implProp.proposalId),
    "--comment",
    archCommentPath,
    "--manual",
  ]);
  emit({
    turnId: req.turnId,
    role: "arch",
    agentId: "arch-2",
    kind: "subagent_return",
    text: "arch approved implementation.",
  });

  const accProp = await workerPropose(
    req.turnId,
    "pm",
    "pm-2",
    "acceptance",
    "# Acceptance — mdtodo CLI\n\n`bin/mdtodo.mjs` and `test/mdtodo.test.mjs` verified passing all acceptance criteria. Ready for user acceptance.\n",
    "汇总 mdtodo CLI 交付验收报告",
  );

  emit({
    turnId: req.turnId,
    role: "pmo",
    kind: "final",
    text: `已批准 \`requirements\`，并将 \`bin/legacy-count.mjs\` 空文件 \`NaN\` 缺陷登记为 backlog 任务 #2（未激活）。Task #1 已完成 \`tech-design\` → \`implementation\`（\`node --test\` 全绿且 \`arch\` 审查通过）→ \`acceptance\`（\`proposalId: ${accProp.proposalId}\`），当前停在 \`acceptance\` 人工审批门禁。`,
  });
}

await main();
