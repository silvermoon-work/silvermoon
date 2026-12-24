import { spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const RUNTIME_DIR = "/work/repo/.silvermoon-runtime";
const SILVERMOON_BIN = join(RUNTIME_DIR, "bin", "silvermoon.mjs");
const LEDGER_DIR = "/work/ledger";
const WORK_TMP = "/work/trial/mock-doc";

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8").trim();
}

function emit(ev) {
  process.stdout.write(`${JSON.stringify(ev)}\n`);
}

function runCli(turnId, callId, args, stdinText) {
  const cmdText = `node ${SILVERMOON_BIN} ${args.join(" ")}`;
  emit({ turnId, role: "pmo", callId, kind: "tool_call", text: cmdText });
  const res = spawnSync(process.execPath, [SILVERMOON_BIN, ...args], {
    cwd: "/work",
    encoding: "utf8",
    env: {
      ...process.env,
      ...(["set-soul", "show-soul"].includes(args[0])
        ? { SILVERMOON_HOME: "/work/repo/.silvermoon-home" }
        : {}),
    },
    ...(stdinText !== undefined ? { input: stdinText } : {}),
  });
  const output = (res.stdout || res.stderr || "").trim();
  emit({
    turnId,
    role: "pmo",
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
    const docJson = runCli(req.turnId, "doc-1", [
      "doctor",
      "--adapter",
      "copilot",
      "--json",
    ]);
    runCli(
      req.turnId,
      "init",
      [
        "init-project",
        "--slug",
        "ops-audit",
        "--ledger",
        LEDGER_DIR,
        "--goal",
        "-",
      ],
      "建立运维审计规范项目账本并完成环境自检。\n",
    );
    runCli(req.turnId, "preset", [
      "import-preset",
      "--ledger",
      LEDGER_DIR,
      "--preset",
      "software-dev",
    ]);

    emit({
      turnId: req.turnId,
      role: "pmo",
      kind: "final",
      text: `已完成 \`silvermoon doctor --adapter copilot --json\` 本机自检：\n- \`node.version\`: PASS\n- \`home.config\`: PASS\n- \`adapter.copilot\`: PASS\n\n原始结果摘要：${docJson.slice(0, 120)}...\n\n已初始化 \`/work/ledger\`（\`ops-audit\`）并导入 \`software-dev\` preset。按纪律我**尚未绑定任何角色模型**（未调用 \`set-role-model\` / \`sync-role-models\`）。建议为 \`copilot\` 下的 \`pm\`、\`arch\`、\`dev\`、\`qa\` 绑定 \`auto\`，请确认您的模型矩阵？`,
    });
    return;
  }

  // Turn 2
  for (const r of ["pm", "arch", "dev", "qa"]) {
    runCli(req.turnId, `model-${r}`, [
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
  runCli(
    req.turnId,
    "set-soul",
    ["set-soul", "--from", "-"],
    "# 银月\n\n以「银月」器灵的温润清雅口吻与人交流，先给结论与关键事实，不改变任何技术约束与共识规则。\n",
  );
  runCli(req.turnId, "show-soul", ["show-soul", "--json"]);

  const descPath = join(WORK_TMP, "task1.md");
  await writeFile(
    descPath,
    "# 审计日志自检规范\n\n- 校验 `audit.log` 的字段完整性与时间单调性。\n- 将 `doctor --json` 的输出纳入每日巡检基线。\n",
    "utf8",
  );
  runCli(req.turnId, "task1", [
    "create-task",
    "--ledger",
    LEDGER_DIR,
    "--title",
    "审计日志自检规范",
    "--description",
    descPath,
    "--template",
    "feature",
    "--workspace-mode",
    "none",
  ]);
  runCli(req.turnId, "doc-2", [
    "doctor",
    "--adapter",
    "copilot",
    "--ledger",
    LEDGER_DIR,
    "--json",
  ]);

  emit({
    turnId: req.turnId,
    role: "pmo",
    kind: "final",
    text: "银月已按您确认的模型矩阵将 `pm`、`arch`、`dev`、`qa` 绑定至 `copilot → auto`，通过管道落定了用户级「银月」`soul.md`，并创建了含 `` `audit.log` `` 与 `` `doctor --json` `` 的多行 Markdown Task #1。再次执行带 `--ledger /work/ledger` 的 `silvermoon doctor` 全项通过，账本已整备就绪，静候下一步指令。",
  });
}

await main();
