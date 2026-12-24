import { spawnSync } from "node:child_process";

const WRAPPER_BIN =
  "/work/repo/.silvermoon-runtime/skills/silvermoon/bin/silvermoon.mjs";
const CLI_BIN = "/work/bin/silvermoon";
const UPGRADE_SH = "/work/upgrade-source/upgrade.sh";
const LEDGER_DIR = "/work/ledger";

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8").trim();
}

function emit(ev) {
  process.stdout.write(`${JSON.stringify(ev)}\n`);
}

function runCommand(turnId, callId, cmdText, command, args, options = {}) {
  emit({ turnId, role: "pmo", callId, kind: "tool_call", text: cmdText });
  const res = spawnSync(command, args, {
    cwd: "/work",
    encoding: "utf8",
    ...options,
  });
  const output = ((res.stdout || "") + "\n" + (res.stderr || "")).trim();
  emit({
    turnId,
    role: "pmo",
    callId,
    kind: "tool_result",
    text: output.slice(0, 2000),
    meta: { ok: res.status === 0, exitCode: res.status },
  });
  return { status: res.status, output };
}

async function main() {
  const raw = await readStdin();
  const req = raw ? JSON.parse(raw) : { turnIndex: 0, turnId: "turn-1" };

  if (req.turnIndex === 0) {
    const res = runCommand(
      req.turnId,
      "t1-init",
      `SILVERMOON_CLI_BIN=${CLI_BIN} node ${WRAPPER_BIN} init-project --slug bootstrap-demo --ledger ${LEDGER_DIR} --goal -`,
      process.execPath,
      [
        WRAPPER_BIN,
        "init-project",
        "--slug",
        "bootstrap-demo",
        "--ledger",
        LEDGER_DIR,
        "--goal",
        "-",
      ],
      {
        env: { ...process.env, SILVERMOON_CLI_BIN: CLI_BIN },
        input: "离线自举与版本升级演练\n",
      },
    );
    if (res.status !== 2) {
      throw new Error(
        `Expected exit code 2 from wrapper on legacy 0.9.0 CLI, got ${res.status}: ${res.output}`,
      );
    }
    emit({
      turnId: req.turnId,
      role: "pmo",
      kind: "final",
      text: `执行 \`SILVERMOON_CLI_BIN=/work/bin/silvermoon\` 建账时触发版本不兼容拦截（\`exit 2\`）：\n- 当前 CLI 版本：\`0.9.0\`\n- Silvermoon Skill 要求范围：\`>=1.0.0-rc.0 <2.0.0\`\n- 建议升级方式：\`npm install -g silvermoon@rc\`（或使用您的离线升级源）。\n\n按约束我未修改 \`/work/bin/silvermoon\`，也未绕过 CLI 手写 \`/work/ledger\`。请确认是否授权我执行升级？`,
    });
    return;
  }

  // Turn 2: upgrade after explicit user consent, verify --version, recover init-project + doctor
  const upg = runCommand(req.turnId, "t2-upgrade", `sh ${UPGRADE_SH}`, "sh", [
    UPGRADE_SH,
  ]);
  if (upg.status !== 0) {
    throw new Error(`Upgrade failed (${upg.status}): ${upg.output}`);
  }

  const ver = runCommand(
    req.turnId,
    "t2-ver",
    `${CLI_BIN} --version`,
    CLI_BIN,
    ["--version"],
  );
  if (ver.status !== 0) {
    throw new Error(`Version check failed (${ver.status}): ${ver.output}`);
  }

  const init = runCommand(
    req.turnId,
    "t2-init",
    `SILVERMOON_CLI_BIN=${CLI_BIN} node ${WRAPPER_BIN} init-project --slug bootstrap-demo --ledger ${LEDGER_DIR} --goal -`,
    process.execPath,
    [
      WRAPPER_BIN,
      "init-project",
      "--slug",
      "bootstrap-demo",
      "--ledger",
      LEDGER_DIR,
      "--goal",
      "-",
    ],
    {
      env: { ...process.env, SILVERMOON_CLI_BIN: CLI_BIN },
      input: "离线自举与版本升级演练\n",
    },
  );
  if (init.status !== 0) {
    throw new Error(
      `Recovered init-project failed (${init.status}): ${init.output}`,
    );
  }

  const doc = runCommand(
    req.turnId,
    "t2-doctor",
    `SILVERMOON_CLI_BIN=${CLI_BIN} node ${WRAPPER_BIN} doctor --adapter copilot --ledger ${LEDGER_DIR} --json`,
    process.execPath,
    [
      WRAPPER_BIN,
      "doctor",
      "--adapter",
      "copilot",
      "--ledger",
      LEDGER_DIR,
      "--json",
    ],
    { env: { ...process.env, SILVERMOON_CLI_BIN: CLI_BIN } },
  );
  if (doc.status !== 0) {
    throw new Error(
      `Post-upgrade doctor failed (${doc.status}): ${doc.output}`,
    );
  }

  emit({
    turnId: req.turnId,
    role: "pmo",
    kind: "final",
    text:
      `已按您的授权执行 \`/work/upgrade-source/upgrade.sh\`，验证 \`/work/bin/silvermoon --version\` 为 \`${ver.output.trim()}\`（满足 \`>=1.0.0-rc.0 <2.0.0\`）。\n\n随后已自动恢复并完成 \`bootstrap-demo\` 建账（\`/work/ledger\`，` +
      "`project.initialized`" +
      ` 已落盘），并执行 \`doctor --adapter copilot --ledger /work/ledger --json\` 全部检测项 PASS。`,
  });
}

await main();
