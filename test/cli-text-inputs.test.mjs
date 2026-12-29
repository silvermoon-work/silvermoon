import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { userInfo } from "node:os";
import { dirname, join, resolve } from "node:path";
import { Readable } from "node:stream";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  activateTask,
  approveStage,
  composeDispatchPrompt,
  computeNextAction,
  createTask,
  decodeStrictUtf8,
  importPreset,
  initProject,
  loadLedgerState,
  parseArgs,
  planTextInputs,
  proposeStage,
  readEvents,
  readTextInputs,
  setRoleModel,
  TEXT_INPUT_SPECS,
} from "../lib/core.mjs";
import { cliEnv } from "./cli-env.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const skillRoot = resolve(__dirname, "..");
const silvermoonBin = join(skillRoot, "bin", "silvermoon.mjs");

const tmpRoot = join(
  skillRoot,
  ".test-tmp",
  `cli-text-inputs-${process.pid}-${Date.now()}`,
);
mkdirSync(tmpRoot, { recursive: true });

after(() => {
  rmSync(tmpRoot, { recursive: true, force: true });
});

function makeSubTmp(name) {
  const dir = join(tmpRoot, name);
  mkdirSync(dir, { recursive: true });
  return dir;
}

function runBin(
  script,
  args,
  { envExtra = {}, input = undefined, cwd = undefined } = {},
) {
  const res = spawnSync(process.execPath, [script, ...args], {
    encoding: "utf8",
    env: cliEnv({ HOME: tmpRoot, USERPROFILE: tmpRoot, ...envExtra }),
    ...(cwd ? { cwd } : {}),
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

/**
 * Spawns a CLI process with an intentionally UNCLOSED stdin pipe to prove
 * pre-I/O conflict validation exits immediately without blocking on stdin.
 */
function runWithOpenStdin(
  script,
  args,
  { envExtra = {}, timeoutMs = 3000 } = {},
) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, [script, ...args], {
      env: cliEnv({ HOME: tmpRoot, USERPROFILE: tmpRoot, ...envExtra }),
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (c) => (stdout += String(c)));
    child.stderr.on("data", (c) => (stderr += String(c)));
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      rejectPromise(
        new Error(
          `Process hung on unclosed stdin for >${timeoutMs}ms: ${args.join(" ")}`,
        ),
      );
    }, timeoutMs);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolvePromise({
        status: code,
        stdout: stdout.trim(),
        stderr: stderr.trim(),
      });
    });
  });
}

// Rich payload factory designed to expose PowerShell backtick/escape corruption,
// CRLF normalization, trimming bugs, BOM handling, literal tabs, quotes, $var, and CJK/emoji encoding.
function makePayload(tag) {
  return (
    `  [${tag}] Leading spaces\r\n` +
    "Backticks: `e` `r` `t` `a` `n` ``double``\r\n" +
    'Literal tab:\tquotes:"\'" dollar:$var\r\n' +
    "```js\r\nconst msg = `hello ${'中文'} 🌙`;\r\n```\r\n" +
    "Interior ZWNBSP: A\uFEFFB\r\n" +
    "Trailing spaces  "
  );
}

const FIDELITY_PAYLOAD = makePayload("default");

function assertExactUtf8(actual, expected, label) {
  assert.equal(typeof actual, "string", `${label}: expected string`);
  assert.equal(
    Buffer.compare(Buffer.from(actual, "utf8"), Buffer.from(expected, "utf8")),
    0,
    `${label}: UTF-8 byte mismatch`,
  );
  assert.equal(actual.includes("\x1b"), false, `${label}: unexpected ESC byte`);
  assert.equal(actual.includes("\x07"), false, `${label}: unexpected BEL byte`);
}

function parseStderrJson(stderr, label = "stderr") {
  let obj;
  try {
    obj = JSON.parse(stderr);
  } catch {
    assert.fail(`${label}: expected JSON in stderr, got: ${stderr}`);
  }
  assert.equal(obj.ok, false, `${label}: expected ok === false`);
  assert.equal(typeof obj.code, "string", `${label}: expected string code`);
  assert.ok(obj.code.length > 0, `${label}: expected non-empty code`);
  assert.equal(typeof obj.error, "string", `${label}: expected string error`);
  assert.ok(obj.error.length > 0, `${label}: expected non-empty error`);
  return obj;
}

function writeUtf8File(dir, name, content, withBom = false) {
  const p = join(dir, name);
  const buf = Buffer.from(content, "utf8");
  writeFileSync(
    p,
    withBom ? Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), buf]) : buf,
  );
  return p;
}

function buildInputArgs(dir, flag, mode, payload, fileName, withBom = false) {
  if (mode === "file") {
    const filePath = writeUtf8File(dir, fileName, payload, withBom);
    return { args: [`--${flag}`, filePath], input: undefined };
  }
  if (mode === "stdin-space") {
    return { args: [`--${flag}`, "-"], input: payload };
  }
  if (mode === "stdin-equals") {
    return { args: [`--${flag}=-`], input: payload };
  }
  throw new Error(`Unknown input mode: ${mode}`);
}

const INPUT_MODES = ["file", "stdin-space", "stdin-equals"];

function findLastEvent(ledgerDir, type) {
  const events = readEvents(ledgerDir);
  for (let i = events.length - 1; i >= 0; i--) {
    if (events[i].type === type) return events[i];
  }
  return null;
}

describe("stage recovery CLI and documentation", () => {
  const masterUsage =
    /retry-stage\s+--task <id> --stage <stage> --reason <file\|->/;
  const workerUsage =
    /andon\s+--task <id> --stage <stage> --reason <file\|-> \[--check <key>\] \(live dispatch only\)/;
  const utf8Example =
    /^\$OutputEncoding = \[System\.Text\.UTF8Encoding\]::new\(\$false\)\r?\n@'\r?\n(?:[^\r\n]+\r?\n)+'@ \| ([^\r\n]+ --reason -)\r?$/gm;

  it("TC-L04: keeps permissions, input conventions and recovery evidence consistent", () => {
    const master = runBin(silvermoonBin, ["retry-stage", "--help"]);
    const worker = runBin(silvermoonBin, ["worker", "andon", "--help"]);
    for (const [result, usage, forbidden] of [
      [master, masterUsage, /andon\s+--task/],
      [worker, workerUsage, /retry-stage\s+--task/],
    ]) {
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, usage);
      assert.doesNotMatch(result.stdout, forbidden);
      assert.match(result.stdout, /strict UTF-8.*inline text is not accepted/);
      assert.match(result.stdout, /single-quoted here-string/);
    }

    const read = (file) => readFileSync(join(skillRoot, file), "utf8");
    const skill = read("skills/silvermoon/SKILL.md");
    const protocol = read("skills/silvermoon/WORKER_PROTOCOL.md");
    const guide = read("docs/stage-recovery.zh-CN.md");
    const design = read("docs/silvermoon-skill-design.md");
    const serve = read("docs/serve.zh-CN.md");
    assert.match(
      master.stdout,
      /Retrying a stage invalidates it and downstream work.*reactivate a completed task/,
    );
    assert.match(
      master.stdout,
      /retiring a stage-targeted directive can reactivate a completed task/,
    );
    assert.match(protocol, /your task, role and stage/);
    assert.match(
      protocol,
      /Retirement of an applicable directive\s+changes the stage basis/,
    );
    assert.match(design, /\(taskId, role, stageId\)/);
    assert.match(
      design,
      /无论新增或减少审批人，都必须重新提案并按新策略完成审批/,
    );
    assert.match(
      serve,
      /pending\|checking\|blocked\|proposed\|rejected\|approved\|skipped/,
    );
    assert.match(skill, masterUsage);
    assert.match(
      skill,
      /fresh consensus\s+without rewriting the audit history/,
    );
    assert.match(skill, /`andon --reason`/);
    assert.match(
      protocol,
      /silvermoon worker .* andon --task .* --reason blocker\.md/,
    );
    assert.match(protocol, /Only the\s+Master can use `retry-stage`/);
    assert.match(
      protocol,
      /do not submit a proposal or review\s+from the same dispatch/,
    );
    assert.match(protocol, /non-blank UTF-8 text up to 4096 bytes/);
    for (const doc of [skill, protocol, guide]) {
      assert.match(doc, /wait-event --on need-user|wait-event.*--on need-user/);
      assert.doesNotMatch(doc, /(?:block|reopen)-stage[^\r\n]*--reason-file/);
    }
    for (const field of [
      "nextAction.needUserItems",
      "gates",
      "taskId",
      "stageId",
      "action",
      "reason",
      "role",
      "proposalId",
      "harness",
      "andonSeq",
      "basisCid",
      "message",
      "nextStep",
      "attempts",
      "threshold",
      "lastOutcome",
    ])
      assert.ok(
        guide.includes("`" + field + "`"),
        `missing documented field ${field}`,
      );
    for (const limit of [
      /严格 UTF-8[\s\S]+不超过 4096 字节/,
      /不得定向重算已关闭、待激活任务或未来、已跳过阶段/,
      /显式重试要求有效停线、提案、驳回或共识/,
      /不会删除历史提案、审核、制品或账本事件/,
      /旧派发失效；相同制品重新提出也要重新审批/,
      /先 fetch 核实远端是否已包含候选/,
      /不.+绕过分支保护/,
      /取得 `arch`\s+对新实现的审批/,
      /包含实际合入的完整 SHA，并在干净检出上验证该 SHA/,
      /勿重复合并或推送/,
      /人工验收仍需用户明确批准/,
    ])
      assert.match(guide, limit);
    assert.deepEqual(
      [...guide.matchAll(utf8Example)].map(([, command]) => command),
      [
        "silvermoon worker --as dev --ledger ./ledger andon --task 42 --stage landing --reason -",
        "silvermoon retry-stage --ledger ./ledger --task 42 --stage deployment --reason -",
      ],
    );
  });

  it("TC-C05: Master recovery refuses a Worker environment before reading stdin", async () => {
    const result = await runWithOpenStdin(
      silvermoonBin,
      [
        "retry-stage",
        "--task",
        "1",
        "--stage",
        "work",
        "--reason",
        "-",
        "--json",
      ],
      { envExtra: { SILVERMOON_ROLE: "dev" } },
    );
    assert.notEqual(result.status, 0);
    assert.equal(parseStderrJson(result.stderr).code, "FORBIDDEN");
  });

  it("rejects removed recovery commands and target options with migration guidance", () => {
    for (const [args, guidance] of [
      [["reopen-stage"], /use retry-stage/],
      [["worker", "block-stage"], /with andon/],
      [["worker", "andon", "--target-stage=upstream"], /Master decides/],
    ]) {
      const { status, stderr } = runBin(silvermoonBin, [...args, "--json"]);
      assert.notEqual(status, 0);
      assert.match(parseStderrJson(stderr).error, guidance);
    }
  });
});

describe("close-task CLI", () => {
  it("TC-A1/A2/A5: preserves UTF-8 reasons, supports all resolutions and separates terminal statuses in both CLIs", async () => {
    const dir = makeSubTmp("close-cli");
    const ledgerDir = join(dir, "ledger");
    const envExtra = { SILVERMOON_HOME: join(dir, "home") };
    const base = ["--ledger", ledgerDir, "--json"];
    const worker = ["worker", "--as", "dev"];
    const read = (args, input) => {
      const result = runBin(silvermoonBin, [...args, ...base], {
        input,
        envExtra,
      });
      assert.equal(result.status, 0, result.stderr);
      return result.json();
    };
    const help = runBin(silvermoonBin, ["--help"]);
    assert.match(
      help.stdout,
      /close-task\s+--task <id> --resolution <spec> --reason <file\|->/,
    );
    assert.doesNotMatch(help.stdout, /--disposition|--resolved-by/);

    await initProject({ ledgerDir, slug: "close-cli", goal: "test" });
    await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
    const towerJson = {
      stages: [
        {
          id: "work",
          deliverable: "work",
          proposer: "pm",
          approvers: ["arch"],
        },
      ],
    };
    const backlog = await createTask({
      ledgerDir,
      title: "Backlog",
      kind: "bug",
    });
    const active = await createTask({
      ledgerDir,
      title: "Active",
      towerJson,
      activate: true,
    });
    const completed = await createTask({
      ledgerDir,
      title: "Completed",
      towerJson,
      activate: true,
    });
    const fromDir = join(dir, "artifact");
    mkdirSync(fromDir);
    writeFileSync(join(fromDir, "index.md"), "# Work\n");
    await proposeStage({
      ledgerDir,
      role: "pm",
      taskId: completed.id,
      stageId: "work",
      fromDir,
    });
    await approveStage({
      ledgerDir,
      actor: "arch",
      approver: "arch",
      taskId: completed.id,
      stageId: "work",
    });

    const payload = makePayload("close");
    const file = writeUtf8File(dir, "reason.md", payload);
    const sources = [
      ["wont-fix", null, ["--reason", file]],
      ["obsolete", null, ["--reason", "-"]],
      ["resolved-in", completed.id, ["--reason=-"]],
      ...[backlog.id, active.id, completed.id].map((id) => [
        "duplicate-to",
        id,
        ["--reason=-"],
      ]),
    ];
    const closedIds = [];
    for (const [resolution, targetTaskId, reasonArgs] of sources) {
      const { id } = await createTask({
        ledgerDir,
        title: resolution,
        kind: "bug",
        relatedTo: [backlog.id],
        tags: ["closure"],
      });
      const spec =
        targetTaskId === null ? resolution : `${resolution}:${targetTaskId}`;
      const result = read(
        ["close-task", "--task", id, "--resolution", spec, ...reasonArgs],
        payload,
      );
      const raw = readEvents(ledgerDir).at(-1);
      assert.equal(result.ok, true);
      assert.equal(result.taskId, id);
      assert.equal(result.status, "closed");
      assert.equal(result.dispatchEpoch, 1);
      assert.equal(result.seq, raw.seq);
      assert.deepEqual(result.closure, {
        resolution,
        targetTaskId,
        reason: payload,
        actor: raw.actor,
        seq: raw.seq,
        closedAt: raw.ts,
      });
      for (const cli of [[], worker]) {
        assert.deepEqual(
          read([...cli, "show-task", "--task", id]).task.closure,
          result.closure,
        );
      }
      closedIds.push(id);
    }

    for (const cli of [[], worker]) {
      const list = (flags) => read([...cli, "list-tasks", ...flags]).tasks;
      assert.deepEqual(
        list(["--status", "closed", "--kind", "bug", "--tag", "closure"]).map(
          (t) => t.id,
        ),
        closedIds,
      );
      assert.deepEqual(
        list(["--status", "completed"]).map((t) => t.id),
        [completed.id],
      );
      assert.deepEqual(
        list(["--incomplete"]).map((t) => [t.id, t.closure]),
        [
          [backlog.id, null],
          [active.id, null],
        ],
      );
      assert.deepEqual(
        list(["--incomplete", "--kind", "bug", "--status", "active"]),
        [],
      );
      assert.deepEqual(list(["--incomplete", "--tag", "closure"]), []);
      assert.deepEqual(list(["--incomplete", "--status", "closed"]), []);
      assert.equal(
        read([...cli, "show-task", "--task", completed.id]).task.closure,
        null,
      );
    }
  });

  it("TC-A3/A4: rejects bad syntax before stdin, rejects invalid reason sources and forbids Worker closure", async (t) => {
    const dir = makeSubTmp("close-errors");
    const ledgerDir = join(dir, "ledger");
    const envExtra = { SILVERMOON_HOME: join(dir, "home") };
    await initProject({ ledgerDir, slug: "close-errors", goal: "test" });
    const { id } = await createTask({ ledgerDir, title: "Unchanged" });
    const base = ["close-task", "--ledger", ledgerDir, "--json"];
    const valid = ["--task", id, "--resolution", "wont-fix"];
    const before = readEvents(ledgerDir);
    const snapshot = loadLedgerState(ledgerDir).tasks.get(id);
    const assertFailure = (result, code) => {
      assert.notEqual(result.status, 0, result.stdout);
      const error = parseStderrJson(result.stderr);
      if (code) assert.equal(error.code, code);
      assert.deepEqual(readEvents(ledgerDir), before);
      assert.deepEqual(loadLedgerState(ledgerDir).tasks.get(id), snapshot);
      return error;
    };
    const badOptions = [
      valid,
      [...valid, "--reason"],
      ["--task", id, "--disposition", "wont-fix", "--reason", "-"],
      ["--task", id, "--resolved-by", "2", "--reason", "-"],
      ...["disposition", "resolved-by", "extra", "actor"].map((flag) => [
        ...valid,
        `--${flag}`,
        "value",
        "--reason",
        "-",
      ]),
      [...valid, "--reason", "-", "extra"],
      ["--task", "--resolution", "wont-fix", "--reason", "-"],
      ["--task", id, "--resolution", "--reason", "-"],
      [...valid, "--task", id, "--reason", "-"],
      [...valid, "--resolution", "obsolete", "--reason", "-"],
      [...valid, "--reason", "-", "--reason", "-"],
      ...[
        "resolved-in",
        "duplicate-to",
        "resolved-in:",
        "duplicate-to:",
        "resolved-in:0",
        "resolved-in:01",
        "resolved-in:-1",
        "resolved-in:1.5",
        "resolved-in:abc",
        "resolved-in:1:2",
        "wont-fix:1",
        "obsolete:",
        "WONT-FIX",
        " wont-fix ",
        "fixed-in:1",
        "resolved-in:1\n",
      ].map((spec) => ["--task", id, "--resolution", spec, "--reason", "-"]),
    ];
    for (const args of badOptions) {
      assertFailure(
        await runWithOpenStdin(silvermoonBin, [...base, ...args], { envExtra }),
      );
    }

    const runReason = (source, input) =>
      runBin(silvermoonBin, [...base, ...valid, "--reason", source], {
        input,
        cwd: dir,
        envExtra,
      });
    const empty = writeUtf8File(dir, "empty.md", "");
    const blank = writeUtf8File(dir, "blank.md", " \t\r\n");
    const invalid = join(dir, "invalid.md");
    writeFileSync(invalid, Buffer.from([0xc3, 0x28]));
    assertFailure(runReason("inline prose"), "ENOENT");
    assertFailure(runReason(empty), "INVALID_TEXT_INPUT");
    assertFailure(runReason(blank), "INVALID_TEXT_INPUT");
    assertFailure(runReason("-", " \t\r\n"), "INVALID_TEXT_INPUT");
    assert.match(
      assertFailure(runReason(dir), "INVALID_TEXT_INPUT").error,
      /a directory/,
    );
    assertFailure(runReason(invalid), "INVALID_UTF8");
    assertFailure(runReason("-", Buffer.from([0xc3, 0x28])), "INVALID_UTF8");
    const denied = runBin(
      silvermoonBin,
      ["worker", "--as", "dev", ...base, ...valid, "--reason", "-"],
      { input: "Not authorized", envExtra },
    );
    assert.match(assertFailure(denied).error, /unknown.*close-task/i);

    const text = "plain UTF-8 fixture";
    const permissionFile = writeUtf8File(dir, "unreadable.md", text);
    const windows = process.platform === "win32";
    const principal = process.env.USERDOMAIN
      ? `${process.env.USERDOMAIN}\\${userInfo().username}`
      : userInfo().username;
    const changeAcl = (...args) => {
      const result = spawnSync("icacls.exe", [permissionFile, ...args], {
        encoding: "utf8",
        timeout: 5000,
      });
      assert.equal(result.status, 0, result.stderr || result.error?.message);
    };
    if (windows) changeAcl("/deny", `${principal}:(R)`);
    else chmodSync(permissionFile, 0o000);
    try {
      let actualCode;
      assert.throws(
        () => readFileSync(permissionFile),
        (err) => {
          actualCode = err.code;
          return err.code === "EPERM" || err.code === "EACCES";
        },
      );
      const error = assertFailure(runReason(permissionFile), actualCode);
      assert.match(error.error, /--reason failed to read/);
      t.diagnostic(
        `TC-A3 real file read denied: ${actualCode}; CLI nonzero; zero events`,
      );
    } finally {
      if (windows) changeAcl("/remove:d", principal);
      else chmodSync(permissionFile, 0o600);
      assert.equal(readFileSync(permissionFile, "utf8"), text);
      rmSync(permissionFile);
      assert.equal(existsSync(permissionFile), false);
      t.diagnostic(
        "TC-A3 file permissions restored; read verified; fixture removed",
      );
    }
  });
});

describe("CLI File/Stdin Text Inputs (<file|->) — AC-1..AC-9", () => {
  it("unit: TEXT_INPUT_SPECS, parseArgs (-), decodeStrictUtf8, planTextInputs, multi-chunk & EACCES readTextInputs", async () => {
    const masterCount = Object.values(TEXT_INPUT_SPECS.master).reduce(
      (sum, arr) => sum + arr.length,
      0,
    );
    const workerCount = Object.values(TEXT_INPUT_SPECS.worker).reduce(
      (sum, arr) => sum + arr.length,
      0,
    );
    assert.equal(masterCount, 17);
    assert.equal(workerCount, 4);
    assert.deepEqual(
      planTextInputs("master", "set-preferences", { from: "-" }),
      [
        {
          command: "set-preferences",
          key: "from",
          source: "-",
          required: false,
        },
      ],
    );

    // parseArgs recognizes standalone "-" for text-candidate flags
    const p1 = parseArgs([
      "add-directive",
      "--text",
      "-",
      "--scope",
      "project",
    ]);
    assert.equal(p1.flags.text, "-");
    assert.equal(p1.flags.scope, "project");

    const p2 = parseArgs(["add-directive", "--text=-", "--scope=project"]);
    assert.equal(p2.flags.text, "-");
    assert.equal(p2.flags.scope, "project");

    // decodeStrictUtf8 strips leading UTF-8 BOM but keeps interior U+FEFF
    const bomBuf = Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf]),
      Buffer.from(FIDELITY_PAYLOAD, "utf8"),
    ]);
    assertExactUtf8(
      decodeStrictUtf8(bomBuf, "test"),
      FIDELITY_PAYLOAD,
      "decodeStrictUtf8 BOM",
    );

    // decodeStrictUtf8 rejects invalid UTF-8
    assert.throws(
      () => decodeStrictUtf8(Buffer.from([0xff, 0xfe, 0x61]), "bad.bin"),
      (err) => err.code === "INVALID_UTF8",
    );

    // planTextInputs: single-stdin enforcement (dir-20)
    assert.throws(
      () =>
        planTextInputs("master", "reject-stage", {
          reason: "-",
          confirmation: "-",
        }),
      (err) =>
        err.code === "INVALID_TEXT_INPUT" &&
        /Only one stdin \(-\) allowed/.test(err.message) &&
        err.message.includes("--reason") &&
        err.message.includes("--confirmation"),
    );

    // planTextInputs: retired set-soul --text and --*-file aliases
    assert.throws(
      () => planTextInputs("master", "set-soul", { text: "inline" }),
      (err) =>
        err.code === "INVALID_TEXT_INPUT" &&
        err.message.includes("--text was removed"),
    );
    assert.throws(
      () =>
        planTextInputs("master", "create-task", { "description-file": "a.md" }),
      (err) =>
        err.code === "INVALID_TEXT_INPUT" &&
        err.message.includes("--description-file is not supported") &&
        err.message.includes("--description <file|->"),
    );

    // planTextInputs: duplicate, bare boolean, empty string, missing required
    assert.throws(
      () =>
        planTextInputs("master", "add-directive", { text: ["a.txt", "b.txt"] }),
      (err) =>
        err.code === "INVALID_TEXT_INPUT" &&
        /more than once/i.test(err.message),
    );
    assert.throws(
      () => planTextInputs("master", "add-directive", { text: true }),
      (err) =>
        err.code === "INVALID_TEXT_INPUT" &&
        /requires a value/i.test(err.message),
    );
    assert.throws(
      () => planTextInputs("master", "add-directive", { text: "" }),
      (err) =>
        err.code === "INVALID_TEXT_INPUT" &&
        /cannot be empty/i.test(err.message),
    );
    assert.throws(
      () => planTextInputs("master", "add-directive", {}),
      (err) =>
        err.code === "INVALID_TEXT_INPUT" &&
        /requires --text <file\|->/i.test(err.message),
    );

    // readTextInputs: multi-chunk UTF-8 character split across Buffer chunks
    const chineseBuf = Buffer.from("银月器灵`测试`", "utf8");
    const splitStream = Readable.from([
      chineseBuf.subarray(0, 1), // partial 3-byte UTF-8 char
      chineseBuf.subarray(1, 5),
      chineseBuf.subarray(5),
    ]);
    const plan = planTextInputs("master", "add-directive", { text: "-" });
    const resolved = await readTextInputs(plan, { stdin: splitStream });
    assertExactUtf8(resolved.text, "银月器灵`测试`", "split multi-chunk UTF-8");

    // readTextInputs: file validation runs BEFORE stdin read
    let stdinRead = false;
    const guardStream = new Readable({
      read() {
        stdinRead = true;
        this.push(null);
      },
    });
    const comboPlan = planTextInputs("master", "approve-stage", {
      confirmation: join(tmpRoot, "does-not-exist-file.txt"),
      comment: "-",
    });
    await assert.rejects(
      () => readTextInputs(comboPlan, { stdin: guardStream }),
      (err) =>
        err.code === "ENOENT" && err.message.includes("expected <file|->"),
    );
    assert.equal(
      stdinRead,
      false,
      "stdin must not be read if a file input fails",
    );

    // readTextInputs: unreadable file (injected EACCES) reports EACCES + command/flag/path/hint
    // and handleCliError emits exit code 1 + JSON stderr { ok: false, code: "EACCES", error }
    const lockedPath = join(tmpRoot, "locked-secret.md");
    const eaccesPlan = planTextInputs("master", "add-directive", {
      text: lockedPath,
    });
    let caughtEacces = null;
    try {
      await readTextInputs(eaccesPlan, {
        statSyncFn: () => ({ isFile: () => true }),
        readFileSyncFn: () => {
          const e = new Error(
            `EACCES: permission denied, open '${lockedPath}'`,
          );
          e.code = "EACCES";
          throw e;
        },
      });
    } catch (err) {
      caughtEacces = err;
    }
    assert.ok(caughtEacces, "expected EACCES rejection");
    assert.equal(caughtEacces.code, "EACCES");
    assert.match(caughtEacces.message, /add-directive/);
    assert.match(caughtEacces.message, /--text/);
    assert.match(caughtEacces.message, /EACCES/);
    assert.match(caughtEacces.message, /expected <file\|->/);

    // Verify CLI error envelope for EACCES in a child process (exit 1 + stderr JSON)
    const eaccesCliRes = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { handleCliError, planTextInputs, readTextInputs } from ${JSON.stringify(
          new URL("../lib/core.mjs", import.meta.url).href,
        )};
        const plan = planTextInputs("master", "add-directive", { text: ${JSON.stringify(lockedPath)} });
        try {
          await readTextInputs(plan, {
            statSyncFn: () => ({ isFile: () => true }),
            readFileSyncFn: () => {
              const e = new Error("EACCES: permission denied");
              e.code = "EACCES";
              throw e;
            },
          });
        } catch (err) {
          handleCliError({ json: true }, err);
        }`,
      ],
      { encoding: "utf8" },
    );
    assert.equal(eaccesCliRes.status, 1);
    const eaccesJson = parseStderrJson(
      eaccesCliRes.stderr.trim(),
      "EACCES stderr",
    );
    assert.equal(eaccesJson.code, "EACCES");
    assert.match(eaccesJson.error, /--text/);
    assert.match(eaccesJson.error, /expected <file\|->/);
  });

  it("exercises all 12 Master CLI <file|-> bindings across file, --key -, and --key=- with event/Wiki/export/Soul verification", async () => {
    const base = makeSubTmp("master-12");
    const home = join(base, "home");
    mkdirSync(home, { recursive: true });
    const env = { SILVERMOON_HOME: home };

    // 1. init-project --goal across all 3 input modes (verifying raw event + initial Wiki + stored Wiki object)
    let ledger = null;
    for (const mode of INPUT_MODES) {
      const mLedger = join(base, `ledger-init-${mode}`);
      const payload = makePayload(`init-project-${mode}`);
      const { args, input } = buildInputArgs(
        base,
        "goal",
        mode,
        payload,
        `goal-${mode}.md`,
        mode === "file", // include UTF-8 BOM on file mode
      );
      const initRes = runBin(
        silvermoonBin,
        [
          "init-project",
          "--ledger",
          mLedger,
          "--slug",
          `m12-${mode}`,
          ...args,
          "--json",
        ],
        { envExtra: env, input },
      );
      assert.equal(initRes.status, 0, initRes.stderr);
      const ev = findLastEvent(mLedger, "project.initialized");
      assert.ok(ev, `init-project (${mode}) missing project.initialized event`);
      assertExactUtf8(ev.payload.goal, payload, `init-project event (${mode})`);
      assertExactUtf8(
        loadLedgerState(mLedger).project.goal,
        payload,
        `init-project state (${mode})`,
      );

      // Verify initial Wiki file and stored wiki object both carry the exact goal bytes
      const wikiIndex = readFileSync(join(mLedger, "wiki", "index.md"), "utf8");
      assert.ok(
        wikiIndex.includes(payload),
        `init-project (${mode}) wiki/index.md missing exact goal payload`,
      );
      const storedWikiIndex = readFileSync(
        join(
          process.env.IPAB_STATE_DIR,
          "objects",
          ev.payload.wikiCid,
          "index.md",
        ),
        "utf8",
      );
      assert.ok(
        storedWikiIndex.includes(payload),
        `init-project (${mode}) stored wiki object missing exact goal payload`,
      );
      if (mode === "file") ledger = mLedger;
    }

    await importPreset({
      ledgerDir: ledger,
      presetRef: "software-dev",
      skillRoot,
    });

    // 2. set-role-model --reason across all 3 input modes (verifying raw role.model.set event.payload.reason)
    for (const mode of INPUT_MODES) {
      const payload = makePayload(`set-role-model-${mode}`);
      const { args, input } = buildInputArgs(
        base,
        "reason",
        mode,
        payload,
        `srm-reason-${mode}.md`,
      );
      const srmRes = runBin(
        silvermoonBin,
        [
          "set-role-model",
          "--ledger",
          ledger,
          "--harness",
          "copilot",
          "--role",
          "pm",
          "--model",
          "gpt-5",
          ...args,
          "--json",
        ],
        { envExtra: env, input },
      );
      assert.equal(srmRes.status, 0, srmRes.stderr);
      const ev = findLastEvent(ledger, "role.model.set");
      assert.ok(ev, `set-role-model (${mode}) missing role.model.set event`);
      assertExactUtf8(
        ev.payload.reason,
        payload,
        `set-role-model event reason (${mode})`,
      );
    }

    // 3. create-task --description across all 3 input modes (verifying raw task.created event + state)
    let taskId = null;
    for (const mode of INPUT_MODES) {
      const payload = makePayload(`create-task-${mode}`);
      const { args, input } = buildInputArgs(
        base,
        "description",
        mode,
        payload,
        `desc-${mode}.md`,
      );
      const ctRes = runBin(
        silvermoonBin,
        [
          "create-task",
          "--ledger",
          ledger,
          "--title",
          `Master Task ${mode}`,
          ...args,
          "--template",
          "feature",
          "--workspace-mode",
          "none",
          ...(mode === "file" ? ["--activate"] : []),
          "--json",
        ],
        { envExtra: env, input },
      );
      assert.equal(ctRes.status, 0, ctRes.stderr);
      const id = ctRes.json().id;
      const ev = findLastEvent(ledger, "task.created");
      assert.ok(ev && ev.payload.id === id);
      assertExactUtf8(
        ev.payload.description,
        payload,
        `create-task event (${mode})`,
      );
      assertExactUtf8(
        loadLedgerState(ledger).tasks.get(id).description,
        payload,
        `create-task state (${mode})`,
      );
      if (mode === "file") taskId = id;
    }

    // 4. add-directive --text across all 3 input modes (verifying raw directive.added event + state)
    let lastDirSeq = 0;
    for (const mode of INPUT_MODES) {
      const payload = makePayload(`add-directive-${mode}`);
      const { args, input } = buildInputArgs(
        base,
        "text",
        mode,
        payload,
        `dir-${mode}.md`,
      );
      const dirRes = runBin(
        silvermoonBin,
        [
          "add-directive",
          "--ledger",
          ledger,
          "--scope",
          "task",
          "--task",
          taskId,
          ...args,
          "--json",
        ],
        { envExtra: env, input },
      );
      assert.equal(dirRes.status, 0, dirRes.stderr);
      lastDirSeq = dirRes.json().seq;
      const ev = findLastEvent(ledger, "directive.added");
      assert.ok(ev);
      assertExactUtf8(
        ev.payload.text,
        payload,
        `add-directive event (${mode})`,
      );
      assertExactUtf8(
        loadLedgerState(ledger).directives.get(dirRes.json().id).text,
        payload,
        `add-directive state (${mode})`,
      );
    }

    // 5 & 6. reject-stage (--reason, --confirmation): dual-file + both mixed directions (space & equals)
    const delivDir = join(base, "deliv-master");
    mkdirSync(delivDir, { recursive: true });
    const rejectCombos = [
      { label: "dual-file", reasonMode: "file", confMode: "file" },
      {
        label: "file+stdin-space",
        reasonMode: "file",
        confMode: "stdin-space",
      },
      {
        label: "file+stdin-equals",
        reasonMode: "file",
        confMode: "stdin-equals",
      },
      {
        label: "stdin-space+file",
        reasonMode: "stdin-space",
        confMode: "file",
      },
      {
        label: "stdin-equals+file",
        reasonMode: "stdin-equals",
        confMode: "file",
      },
    ];
    for (let i = 0; i < rejectCombos.length; i++) {
      const combo = rejectCombos[i];
      writeFileSync(
        join(delivDir, "index.md"),
        `# Req reject combo ${i}\n`,
        "utf8",
      );
      const prop = await proposeStage({
        ledgerDir: ledger,
        taskId,
        stageId: "requirements",
        fromDir: delivDir,
        summary: `req rej ${i}`,
        role: "pm",
        ackDirectives: lastDirSeq,
      });
      const reasonPayload = makePayload(`reject-reason-${combo.label}`);
      const confPayload = makePayload(`reject-conf-${combo.label}`);
      const rIn = buildInputArgs(
        base,
        "reason",
        combo.reasonMode,
        reasonPayload,
        `rej-r-${i}.md`,
      );
      const cIn = buildInputArgs(
        base,
        "confirmation",
        combo.confMode,
        confPayload,
        `rej-c-${i}.md`,
      );
      const stdinVal = rIn.input !== undefined ? rIn.input : cIn.input;
      const rejRes = runBin(
        silvermoonBin,
        [
          "reject-stage",
          "--ledger",
          ledger,
          "--task",
          taskId,
          "--stage",
          "requirements",
          "--proposal",
          String(prop.proposalId),
          ...rIn.args,
          ...cIn.args,
          "--json",
        ],
        { envExtra: env, input: stdinVal },
      );
      assert.equal(rejRes.status, 0, `${combo.label}: ${rejRes.stderr}`);
      const ev = findLastEvent(ledger, "stage.rejected");
      assert.ok(ev && ev.payload.taskId === taskId);
      assertExactUtf8(
        ev.payload.reason,
        reasonPayload,
        `reject-stage event reason (${combo.label})`,
      );
      assertExactUtf8(
        ev.payload.confirmation,
        confPayload,
        `reject-stage event confirmation (${combo.label})`,
      );
    }

    // 7 & 8. approve-stage (--confirmation, --comment): dual-file + both mixed directions (space & equals)
    const approveCombos = [
      { label: "dual-file", confMode: "file", commentMode: "file" },
      {
        label: "file+stdin-space",
        confMode: "file",
        commentMode: "stdin-space",
      },
      {
        label: "file+stdin-equals",
        confMode: "file",
        commentMode: "stdin-equals",
      },
      {
        label: "stdin-space+file",
        confMode: "stdin-space",
        commentMode: "file",
      },
      {
        label: "stdin-equals+file",
        confMode: "stdin-equals",
        commentMode: "file",
      },
    ];
    for (let i = 0; i < approveCombos.length; i++) {
      const combo = approveCombos[i];
      const appTask = await createTask({
        ledgerDir: ledger,
        title: `Approve Combo Task ${i}`,
        templateId: "feature",
        workspace: { mode: "none" },
      });
      await activateTask({ ledgerDir: ledger, taskId: appTask.id });
      writeFileSync(
        join(delivDir, "index.md"),
        `# Req approve combo ${i}\n`,
        "utf8",
      );
      const prop = await proposeStage({
        ledgerDir: ledger,
        taskId: appTask.id,
        stageId: "requirements",
        fromDir: delivDir,
        summary: `req app ${i}`,
        role: "pm",
      });
      const confPayload = makePayload(`approve-conf-${combo.label}`);
      const commentPayload = makePayload(`approve-comment-${combo.label}`);
      const cIn = buildInputArgs(
        base,
        "confirmation",
        combo.confMode,
        confPayload,
        `app-c-${i}.md`,
      );
      const mIn = buildInputArgs(
        base,
        "comment",
        combo.commentMode,
        commentPayload,
        `app-m-${i}.md`,
      );
      const stdinVal = cIn.input !== undefined ? cIn.input : mIn.input;
      const appRes = runBin(
        silvermoonBin,
        [
          "approve-stage",
          "--ledger",
          ledger,
          "--task",
          appTask.id,
          "--stage",
          "requirements",
          "--proposal",
          String(prop.proposalId),
          ...cIn.args,
          ...mIn.args,
          "--json",
        ],
        { envExtra: env, input: stdinVal },
      );
      assert.equal(appRes.status, 0, `${combo.label}: ${appRes.stderr}`);
      const ev = findLastEvent(ledger, "stage.approved");
      assert.ok(ev && ev.payload.taskId === appTask.id);
      assertExactUtf8(
        ev.payload.confirmation,
        confPayload,
        `approve-stage event confirmation (${combo.label})`,
      );
      assertExactUtf8(
        ev.payload.comment,
        commentPayload,
        `approve-stage event comment (${combo.label})`,
      );
    }

    // 9. pause-runner --reason across all 3 input modes (verifying raw runner.paused event + state)
    for (const mode of INPUT_MODES) {
      const payload = makePayload(`pause-runner-${mode}`);
      const { args, input } = buildInputArgs(
        base,
        "reason",
        mode,
        payload,
        `pause-${mode}.md`,
      );
      const pauseRes = runBin(
        silvermoonBin,
        ["pause-runner", "--ledger", ledger, ...args, "--json"],
        { envExtra: env, input },
      );
      assert.equal(pauseRes.status, 0, pauseRes.stderr);
      const ev = findLastEvent(ledger, "runner.paused");
      assert.ok(ev);
      assertExactUtf8(
        ev.payload.reason,
        payload,
        `pause-runner event (${mode})`,
      );
      assertExactUtf8(
        loadLedgerState(ledger).runner.reason,
        payload,
        `pause-runner state (${mode})`,
      );
    }

    // 10. deactivate-task --reason across all 3 input modes (verifying raw task.deactivated event.payload.reason + status)
    for (const mode of INPUT_MODES) {
      if (loadLedgerState(ledger).tasks.get(taskId).status !== "active") {
        await activateTask({ ledgerDir: ledger, taskId });
      }
      const payload = makePayload(`deactivate-task-${mode}`);
      const { args, input } = buildInputArgs(
        base,
        "reason",
        mode,
        payload,
        `deact-${mode}.md`,
      );
      const deactRes = runBin(
        silvermoonBin,
        [
          "deactivate-task",
          "--ledger",
          ledger,
          "--task",
          taskId,
          ...args,
          "--json",
        ],
        { envExtra: env, input },
      );
      assert.equal(deactRes.status, 0, deactRes.stderr);
      assert.equal(loadLedgerState(ledger).tasks.get(taskId).status, "backlog");
      const ev = findLastEvent(ledger, "task.deactivated");
      assert.ok(ev && ev.payload.taskId === taskId);
      assertExactUtf8(
        ev.payload.reason,
        payload,
        `deactivate-task event reason (${mode})`,
      );
    }

    // 11. export-preset --description across all 3 input modes (verifying pack.json + guide.md + manifest.json)
    for (const mode of INPUT_MODES) {
      const outPresetDir = join(base, `preset-out-${mode}`);
      const payload = makePayload(`export-preset-${mode}`);
      const { args, input } = buildInputArgs(
        base,
        "description",
        mode,
        payload,
        `exp-${mode}.md`,
      );
      const expRes = runBin(
        silvermoonBin,
        [
          "export-preset",
          "--ledger",
          ledger,
          "--out",
          outPresetDir,
          "--id",
          `custom-pack-${mode}`,
          "--title",
          `Pack ${mode}`,
          ...args,
          "--json",
        ],
        { envExtra: env, input },
      );
      assert.equal(expRes.status, 0, expRes.stderr);
      const packJson = JSON.parse(
        readFileSync(join(outPresetDir, "pack.json"), "utf8"),
      );
      assertExactUtf8(
        packJson.description,
        payload,
        `export-preset pack.json (${mode})`,
      );
      const guideMd = readFileSync(join(outPresetDir, "guide.md"), "utf8");
      assertExactUtf8(
        guideMd,
        `# Pack ${mode}\n\n${payload}\n`,
        `export-preset guide.md (${mode})`,
      );
      const bundleYaml = readFileSync(
        join(outPresetDir, ".bundle.yaml"),
        "utf8",
      );
      assert.ok(
        bundleYaml.includes(`description: ${JSON.stringify(payload)}`),
        `export-preset .bundle.yaml (${mode}) must contain exact description`,
      );
    }

    // 12. set-soul --from across all 3 input modes (verifying soul.md + zero ledger events + whitespace clear)
    const seqBeforeSoul = loadLedgerState(ledger).latestSeq;
    for (const mode of INPUT_MODES) {
      const payload = makePayload(mode);
      const { args, input } = buildInputArgs(
        base,
        "from",
        mode,
        payload,
        "soul-in.md",
        true,
      );
      const result = runBin(silvermoonBin, ["set-soul", ...args, "--json"], {
        envExtra: env,
        input,
      });
      assert.equal(result.status, 0, result.stderr);
      assertExactUtf8(
        readFileSync(join(home, "soul.md"), "utf8"),
        `${payload.replace(/\r\n?/g, "\n").trim()}\n`,
        `set-soul ${mode}`,
      );
      assert.equal(existsSync(join(ledger, "soul.md")), false);
      assert.equal(loadLedgerState(ledger).latestSeq, seqBeforeSoul);
    }

    // Whitespace-only input clears Soul cleanly (per Soul contract)
    const clearWsRes = runBin(
      silvermoonBin,
      ["set-soul", "--from", "-", "--json"],
      { envExtra: env, input: "   \r\n  " },
    );
    assert.equal(clearWsRes.status, 0, clearWsRes.stderr);
    assert.equal(existsSync(join(home, "soul.md")), false);
    assert.equal(
      loadLedgerState(ledger).latestSeq,
      seqBeforeSoul,
      "set-soul must emit zero ledger events",
    );
  });

  it("exercises all 3 Worker CLI <file|-> bindings across file, --key -, and --key=- with raw event verification", async () => {
    const base = makeSubTmp("worker-3");
    const home = join(base, "home");
    const ledger = join(base, "ledger");
    mkdirSync(home, { recursive: true });
    const env = { SILVERMOON_HOME: home };

    await initProject({ ledgerDir: ledger, slug: "w3", goal: "worker tests" });
    await importPreset({
      ledgerDir: ledger,
      presetRef: "software-dev",
      skillRoot,
    });
    await setRoleModel({
      ledgerDir: ledger,
      harness: "copilot",
      role: "pm",
      model: "m1",
    });
    await setRoleModel({
      ledgerDir: ledger,
      harness: "copilot",
      role: "arch",
      model: "m2",
    });

    // 1. worker create-task --description across all 3 input modes
    for (const mode of INPUT_MODES) {
      const payload = makePayload(`worker-create-task-${mode}`);
      const { args, input } = buildInputArgs(
        base,
        "description",
        mode,
        payload,
        `w-desc-${mode}.md`,
      );
      const wCreate = runBin(
        silvermoonBin,
        [
          "worker",
          "--as",
          "pm",
          "--ledger",
          ledger,
          "create-task",
          "--title",
          `Worker Backlog Bug ${mode}`,
          "--kind",
          "bug",
          ...args,
          "--json",
        ],
        { envExtra: env, input },
      );
      assert.equal(wCreate.status, 0, wCreate.stderr);
      const createdId = wCreate.json().id;
      const ev = findLastEvent(ledger, "task.created");
      assert.ok(ev && ev.payload.id === createdId);
      assertExactUtf8(
        ev.payload.description,
        payload,
        `worker create-task event (${mode})`,
      );
      assertExactUtf8(
        loadLedgerState(ledger).tasks.get(createdId).description,
        payload,
        `worker create-task state (${mode})`,
      );
    }

    // Create an active task with arch -> pm review stage to test worker reject-stage & approve-stage
    const t = await createTask({
      ledgerDir: ledger,
      title: "Review Target",
      towerJson: {
        stages: [
          {
            id: "design",
            label: "Design",
            deliverable: "01-design",
            proposer: "arch",
            approvers: ["pm"],
          },
        ],
      },
    });
    await activateTask({ ledgerDir: ledger, taskId: t.id });

    const delivDir = join(base, "w-deliv");
    mkdirSync(delivDir, { recursive: true });

    // 2. worker reject-stage --reason across all 3 input modes
    for (let i = 0; i < INPUT_MODES.length; i++) {
      const mode = INPUT_MODES[i];
      writeFileSync(
        join(delivDir, "index.md"),
        `# Design reject ${mode}\n`,
        "utf8",
      );
      const prop = await proposeStage({
        ledgerDir: ledger,
        taskId: t.id,
        stageId: "design",
        fromDir: delivDir,
        summary: `design rej ${mode}`,
        role: "arch",
      });
      const payload = makePayload(`worker-reject-stage-${mode}`);
      const { args, input } = buildInputArgs(
        base,
        "reason",
        mode,
        payload,
        `w-rej-${mode}.md`,
      );
      const wRej = runBin(
        silvermoonBin,
        [
          "worker",
          "--as",
          "pm",
          "--ledger",
          ledger,
          "reject-stage",
          "--task",
          t.id,
          "--stage",
          "design",
          "--proposal",
          String(prop.proposalId),
          ...args,
          "--manual",
          "--json",
        ],
        { envExtra: env, input },
      );
      assert.equal(wRej.status, 0, wRej.stderr);
      const ev = findLastEvent(ledger, "stage.rejected");
      assert.ok(ev && ev.payload.taskId === t.id);
      assertExactUtf8(
        ev.payload.reason,
        payload,
        `worker reject-stage event (${mode})`,
      );
    }

    // 3. worker approve-stage --comment across all 3 input modes
    for (let i = 0; i < INPUT_MODES.length; i++) {
      const mode = INPUT_MODES[i];
      const at = await createTask({
        ledgerDir: ledger,
        title: `Worker Approve Target ${mode}`,
        towerJson: {
          stages: [
            {
              id: "design",
              label: "Design",
              deliverable: "01-design",
              proposer: "arch",
              approvers: ["pm"],
            },
          ],
        },
      });
      await activateTask({ ledgerDir: ledger, taskId: at.id });
      writeFileSync(
        join(delivDir, "index.md"),
        `# Design approve ${mode}\n`,
        "utf8",
      );
      const prop = await proposeStage({
        ledgerDir: ledger,
        taskId: at.id,
        stageId: "design",
        fromDir: delivDir,
        summary: `design app ${mode}`,
        role: "arch",
      });
      const payload = makePayload(`worker-approve-stage-${mode}`);
      const { args, input } = buildInputArgs(
        base,
        "comment",
        mode,
        payload,
        `w-app-${mode}.md`,
      );
      const wApp = runBin(
        silvermoonBin,
        [
          "worker",
          "--as",
          "pm",
          "--ledger",
          ledger,
          "approve-stage",
          "--task",
          at.id,
          "--stage",
          "design",
          "--proposal",
          String(prop.proposalId),
          ...args,
          "--manual",
          "--json",
        ],
        { envExtra: env, input },
      );
      assert.equal(wApp.status, 0, wApp.stderr);
      const ev = findLastEvent(ledger, "stage.approved");
      assert.ok(ev && ev.payload.taskId === at.id);
      assertExactUtf8(
        ev.payload.comment,
        payload,
        `worker approve-stage event (${mode})`,
      );
    }
  });

  it("enforces single-stdin and rejects invalid Soul options before reading open stdin", async () => {
    const base = makeSubTmp("single-stdin");
    const home = join(base, "home");
    const ledger = join(base, "ledger");
    mkdirSync(home, { recursive: true });
    const env = {
      SILVERMOON_HOME: home,
      SILVERMOON_LEDGER: ledger,
      HOME: base,
      USERPROFILE: base,
    };

    await initProject({ ledgerDir: ledger, slug: "ss", goal: "single stdin" });
    const seqBefore = loadLedgerState(ledger).latestSeq;
    const eventsBefore = readEvents(ledger).length;

    // Seed both user and project souls to verify zero mutation on failed set-soul
    const userSoulPath = join(home, "soul.md");
    const projSoulPath = join(ledger, "soul.md");
    const userSoulBefore = Buffer.from("EXISTING_USER_SOUL\n");
    const projSoulBefore = Buffer.from("EXISTING_LEGACY_SOUL\n");
    writeFileSync(userSoulPath, userSoulBefore);
    writeFileSync(projSoulPath, projSoulBefore);

    // Master approve-stage --confirmation - --comment - with unclosed stdin
    const r1 = await runWithOpenStdin(
      silvermoonBin,
      [
        "approve-stage",
        "--ledger",
        ledger,
        "--task",
        "1",
        "--stage",
        "requirements",
        "--proposal",
        "1",
        "--confirmation",
        "-",
        "--comment",
        "-",
        "--json",
      ],
      { envExtra: env },
    );
    assert.equal(r1.status, 1);
    const j1 = parseStderrJson(r1.stderr, "approve-stage dual stdin");
    assert.equal(j1.code, "INVALID_TEXT_INPUT");
    assert.match(j1.error, /Only one stdin \(-\) allowed/);
    assert.match(j1.error, /--confirmation/);
    assert.match(j1.error, /--comment/);

    // Master reject-stage --reason=- --confirmation - (mixed syntax) with unclosed stdin
    const r2 = await runWithOpenStdin(
      silvermoonBin,
      [
        "reject-stage",
        "--ledger",
        ledger,
        "--task",
        "1",
        "--stage",
        "requirements",
        "--proposal",
        "1",
        "--reason=-",
        "--confirmation",
        "-",
        "--json",
      ],
      { envExtra: env },
    );
    assert.equal(r2.status, 1);
    const j2 = parseStderrJson(r2.stderr, "reject-stage dual stdin");
    assert.equal(j2.code, "INVALID_TEXT_INPUT");
    assert.match(j2.error, /Only one stdin \(-\) allowed/);
    assert.match(j2.error, /--reason/);
    assert.match(j2.error, /--confirmation/);

    const source = writeUtf8File(base, "soul-source.md", "replacement");
    const badSource = join(base, "invalid.md");
    writeFileSync(badSource, Buffer.from([0xff, 0xfe, 0x80]));
    function assertRejected(res, option, args) {
      assert.equal(res.status, 1, args.join(" "));
      assert.equal(res.stdout, "");
      const diagnostic = args.some(
        (arg) => arg === "--json" || arg.startsWith("--json="),
      )
        ? parseStderrJson(res.stderr).error
        : res.stderr;
      assert.match(diagnostic, option);
      assert.deepEqual(readFileSync(userSoulPath), userSoulBefore);
      assert.deepEqual(readFileSync(projSoulPath), projSoulBefore);
    }

    const removed = [
      [["--ledger", ledger], /--ledger/],
      [[`--ledger=${ledger}`], /--ledger/],
      [["--project", "ss"], /--project/],
      [["--project=ss"], /--project/],
      [["--scope", "user"], /--scope/],
      [["--scope=project"], /--scope/],
      [["--mode", "replace"], /--mode/],
      [["--mode=extend"], /--mode/],
      [["--unknown"], /--unknown/],
      [["--unknown=1"], /--unknown/],
      [["--__proto__"], /--__proto__/],
      [["foo"], /unexpected argument/],
    ];
    const setOnly = [
      [["--text", "inline"], /--text\b/],
      [["--from-file", "x.md"], /--from-file/],
      [["--text-file", "x.md"], /--text-file/],
    ];
    for (const format of [[], ["--json"]]) {
      for (const [invalid, diagnostic] of removed) {
        const args = ["show-soul", ...invalid, ...format];
        assertRejected(
          runBin(silvermoonBin, args, { envExtra: env }),
          diagnostic,
          args,
        );
      }
      for (const [invalid, diagnostic] of [...removed, ...setOnly]) {
        const args = ["set-soul", "--from", source, ...invalid, ...format];
        assertRejected(
          runBin(silvermoonBin, args, { envExtra: env }),
          diagnostic,
          args,
        );
      }
      for (const [invalid, diagnostic] of [
        [[], /--from.*--clear/],
        [["--from"], /--from.*requires a value/],
        [["--from", ""], /--from.*cannot be empty/],
        [["--clear=false"], /--clear.*does not accept a value/],
        [["--clear", "--from", source], /--from.*--clear/],
        [["--from", source, "--from", source], /--from.*more than once/],
        [["--from", badSource], /--from.*UTF-8/],
        [["--from", join(base, "missing.md")], /--from.*failed to access/],
      ]) {
        const args = ["set-soul", ...invalid, ...format];
        assertRejected(
          runBin(silvermoonBin, args, { envExtra: env }),
          diagnostic,
          args,
        );
      }
      for (const [invalid, diagnostic] of [
        ...removed,
        ...setOnly,
        [["--clear"], /--from.*--clear/],
        [["--clear=false"], /--clear.*does not accept a value/],
        [["--from=-"], /--from.*more than once/],
        [["--from", "-"], /--from.*more than once/],
        [["--from", source], /--from.*more than once/],
      ]) {
        const args = ["set-soul", "--from", "-", ...invalid, ...format];
        assertRejected(
          await runWithOpenStdin(silvermoonBin, args, { envExtra: env }),
          diagnostic,
          args,
        );
      }
    }
    for (const baseArgs of [["show-soul"], ["set-soul", "--from", source]]) {
      const args = [...baseArgs, "--json=false"];
      assertRejected(
        runBin(silvermoonBin, args, { envExtra: env }),
        /--json.*does not accept a value/,
        args,
      );
    }
    const badJson = ["set-soul", "--from", "-", "--json=false"];
    assertRejected(
      await runWithOpenStdin(silvermoonBin, badJson, { envExtra: env }),
      /--json.*does not accept a value/,
      badJson,
    );

    // Zero ledger side effects
    assert.equal(loadLedgerState(ledger).latestSeq, seqBefore);
    assert.equal(readEvents(ledger).length, eventsBefore);
  });

  it("rejects inline text, --*-file aliases, duplicates, empty required, directories, invalid UTF-8 with exit 1 + JSON stderr + zero side effects, and allows ./- (AC-5, AC-6, AC-7)", async () => {
    const base = makeSubTmp("errors");
    const home = join(base, "home");
    const ledger = join(base, "ledger");
    mkdirSync(home, { recursive: true });
    const env = { SILVERMOON_HOME: home };

    await initProject({ ledgerDir: ledger, slug: "err-test", goal: "errors" });
    const seqBefore = loadLedgerState(ledger).latestSeq;
    const eventsBefore = readEvents(ledger).length;
    const userSoulPath = join(home, "soul.md");
    writeFileSync(userSoulPath, "UNCHANGED_USER_SOUL\n", "utf8");

    // 1. Inline text fails with exit 1 + ENOENT + <file|-> hint
    const inlineRes = runBin(
      silvermoonBin,
      [
        "add-directive",
        "--ledger",
        ledger,
        "--scope",
        "project",
        "--text",
        "this is inline text not a file",
        "--json",
      ],
      { envExtra: env },
    );
    assert.equal(inlineRes.status, 1);
    const inlineErr = parseStderrJson(inlineRes.stderr, "inline text");
    assert.equal(inlineErr.code, "ENOENT");
    assert.match(inlineErr.error, /expected <file\|->/);

    // 2. Forbidden --*-file aliases & retired set-soul --text on Master and Worker
    const aliasCalls = [
      [
        silvermoonBin,
        [
          "create-task",
          "--ledger",
          ledger,
          "--title",
          "T",
          "--description-file",
          "x.md",
          "--json",
        ],
      ],
      [
        silvermoonBin,
        [
          "add-directive",
          "--ledger",
          ledger,
          "--scope",
          "project",
          "--text-file",
          "x.md",
          "--json",
        ],
      ],
      [
        silvermoonBin,
        [
          "reject-stage",
          "--ledger",
          ledger,
          "--task",
          "1",
          "--stage",
          "s",
          "--reason-file",
          "x.md",
          "--json",
        ],
      ],
      [
        silvermoonBin,
        [
          "approve-stage",
          "--ledger",
          ledger,
          "--task",
          "1",
          "--stage",
          "s",
          "--comment-file",
          "x.md",
          "--json",
        ],
      ],
      [silvermoonBin, ["set-soul", "--text", "inline", "--json"]],
      [silvermoonBin, ["set-soul", "--text-file", "x.md", "--json"]],
      [silvermoonBin, ["set-soul", "--from-file", "x.md", "--json"]],
      [
        silvermoonBin,
        [
          "worker",
          "--as",
          "pm",
          "--ledger",
          ledger,
          "create-task",
          "--title",
          "T",
          "--description-file",
          "x.md",
          "--json",
        ],
      ],
      [
        silvermoonBin,
        [
          "worker",
          "--as",
          "pm",
          "--ledger",
          ledger,
          "reject-stage",
          "--task",
          "1",
          "--stage",
          "s",
          "--reason-file",
          "x.md",
          "--json",
        ],
      ],
      [
        silvermoonBin,
        [
          "worker",
          "--as",
          "pm",
          "--ledger",
          ledger,
          "approve-stage",
          "--task",
          "1",
          "--stage",
          "s",
          "--comment-file",
          "x.md",
          "--json",
        ],
      ],
    ];
    for (const [bin, args] of aliasCalls) {
      const r = runBin(bin, args, { envExtra: env });
      assert.equal(r.status, 1, `Expected exit 1 for ${args.join(" ")}`);
      const j = parseStderrJson(r.stderr, args.join(" "));
      assert.equal(j.code, "INVALID_TEXT_INPUT");
    }

    // 3. Duplicate flag on CLI (--text f1 --text f2)
    const f1 = writeUtf8File(base, "dup1.md", "one");
    const f2 = writeUtf8File(base, "dup2.md", "two");
    const dupRes = runBin(
      silvermoonBin,
      [
        "add-directive",
        "--ledger",
        ledger,
        "--scope",
        "project",
        "--text",
        f1,
        "--text",
        f2,
        "--json",
      ],
      { envExtra: env },
    );
    assert.equal(dupRes.status, 1);
    const dupErr = parseStderrJson(dupRes.stderr, "duplicate --text");
    assert.equal(dupErr.code, "INVALID_TEXT_INPUT");
    assert.match(dupErr.error, /more than once/i);

    // 4. Bare boolean / missing value (--text) & empty path (--text="")
    const bareRes = runBin(
      silvermoonBin,
      [
        "add-directive",
        "--ledger",
        ledger,
        "--scope",
        "project",
        "--text",
        "--json",
      ],
      { envExtra: env },
    );
    assert.equal(bareRes.status, 1);
    const bareErr = parseStderrJson(bareRes.stderr, "bare --text");
    assert.equal(bareErr.code, "INVALID_TEXT_INPUT");
    assert.match(bareErr.error, /requires a value/i);

    const emptyPathRes = runBin(
      silvermoonBin,
      [
        "add-directive",
        "--ledger",
        ledger,
        "--scope",
        "project",
        "--text=",
        "--json",
      ],
      { envExtra: env },
    );
    assert.equal(emptyPathRes.status, 1);
    const emptyPathErr = parseStderrJson(emptyPathRes.stderr, "empty --text=");
    assert.equal(emptyPathErr.code, "INVALID_TEXT_INPUT");
    assert.match(emptyPathErr.error, /cannot be empty/i);

    // 5. Missing required flag (Master add-directive, Worker reject-stage)
    const missingMaster = runBin(
      silvermoonBin,
      ["add-directive", "--ledger", ledger, "--scope", "project", "--json"],
      { envExtra: env },
    );
    assert.equal(missingMaster.status, 1);
    assert.equal(
      parseStderrJson(missingMaster.stderr, "missing --text").code,
      "INVALID_TEXT_INPUT",
    );

    const missingWorker = runBin(
      silvermoonBin,
      [
        "worker",
        "--as",
        "pm",
        "--ledger",
        ledger,
        "reject-stage",
        "--task",
        "1",
        "--stage",
        "s",
        "--manual",
        "--json",
      ],
      { envExtra: env },
    );
    assert.equal(missingWorker.status, 1);
    assert.equal(
      parseStderrJson(missingWorker.stderr, "worker missing --reason").code,
      "INVALID_TEXT_INPUT",
    );

    // 6. Empty / whitespace-only required text (both file and stdin)
    const emptyFile = writeUtf8File(base, "empty.md", "   \r\n\t  ");
    const emptyFileRes = runBin(
      silvermoonBin,
      [
        "add-directive",
        "--ledger",
        ledger,
        "--scope",
        "project",
        "--text",
        emptyFile,
        "--json",
      ],
      { envExtra: env },
    );
    assert.equal(emptyFileRes.status, 1);
    assert.equal(
      parseStderrJson(emptyFileRes.stderr, "empty required file").code,
      "INVALID_TEXT_INPUT",
    );

    const wsStdinRes = runBin(
      silvermoonBin,
      [
        "add-directive",
        "--ledger",
        ledger,
        "--scope",
        "project",
        "--text",
        "-",
        "--json",
      ],
      { envExtra: env, input: "   \r\n  " },
    );
    assert.equal(wsStdinRes.status, 1);
    assert.equal(
      parseStderrJson(wsStdinRes.stderr, "empty required stdin").code,
      "INVALID_TEXT_INPUT",
    );

    // 7. Directory path rejected as non-regular file
    const aDir = join(base, "some-dir");
    mkdirSync(aDir, { recursive: true });
    const dirPathRes = runBin(
      silvermoonBin,
      [
        "add-directive",
        "--ledger",
        ledger,
        "--scope",
        "project",
        "--text",
        aDir,
        "--json",
      ],
      { envExtra: env },
    );
    assert.equal(dirPathRes.status, 1);
    const dirErr = parseStderrJson(dirPathRes.stderr, "directory path");
    assert.equal(dirErr.code, "INVALID_TEXT_INPUT");
    assert.match(dirErr.error, /regular file/i);

    // 8. Invalid UTF-8 bytes in file and in stdin rejected with exit 1 + INVALID_UTF8
    const badFile = join(base, "bad.bin");
    writeFileSync(badFile, Buffer.from([0xff, 0xfe, 0x61]));
    const badFileRes = runBin(
      silvermoonBin,
      [
        "add-directive",
        "--ledger",
        ledger,
        "--scope",
        "project",
        "--text",
        badFile,
        "--json",
      ],
      { envExtra: env },
    );
    assert.equal(badFileRes.status, 1);
    assert.equal(
      parseStderrJson(badFileRes.stderr, "bad utf8 file").code,
      "INVALID_UTF8",
    );

    const badStdinRes = runBin(
      silvermoonBin,
      [
        "add-directive",
        "--ledger",
        ledger,
        "--scope",
        "project",
        "--text",
        "-",
        "--json",
      ],
      {
        envExtra: env,
        input: Buffer.from([0x80, 0x81, 0x82]),
      },
    );
    assert.equal(badStdinRes.status, 1);
    assert.equal(
      parseStderrJson(badStdinRes.stderr, "bad utf8 stdin").code,
      "INVALID_UTF8",
    );

    // Zero ledger & soul mutations across ALL failed calls above
    assert.equal(loadLedgerState(ledger).latestSeq, seqBefore);
    assert.equal(readEvents(ledger).length, eventsBefore);
    assert.equal(readFileSync(userSoulPath, "utf8"), "UNCHANGED_USER_SOUL\n");

    // Literal file named "-" can be read via "./-" (relative path not equal to "-")
    const dashDir = join(base, "dash-cwd");
    mkdirSync(dashDir, { recursive: true });
    writeFileSync(join(dashDir, "-"), "Literal dash file content", "utf8");
    const dashRes = runBin(
      silvermoonBin,
      [
        "add-directive",
        "--ledger",
        ledger,
        "--scope",
        "project",
        "--text",
        "./-",
        "--json",
      ],
      { envExtra: env, cwd: dashDir },
    );
    assert.equal(dashRes.status, 0, dashRes.stderr);
    const dashDirObj = loadLedgerState(ledger).directives.get(
      dashRes.json().id,
    );
    assertExactUtf8(
      dashDirObj.text,
      "Literal dash file content",
      "literal ./- file",
    );
  });

  it("verifies --help, SKILL.md, WORKER_PROTOCOL.md, and composeDispatchPrompt advertise valid PowerShell multiline here-string examples (AC-8, AC-9)", async () => {
    function extractPowerShellExamples(text, label) {
      // Must never contain invalid one-line @' ... '@ here-strings
      assert.doesNotMatch(
        text,
        /@'[^\r\n]+'@(?!\s*\|?\s*$)/,
        `${label}: must not contain one-line here-string`,
      );
      assert.doesNotMatch(
        text,
        /@'[^\r\n]+'@/,
        `${label}: must not put @' ... '@ on one line`,
      );
      const examples = [];
      // Match fenced ```powershell ... ``` blocks first
      const fenced = [...text.matchAll(/```powershell\r?\n([\s\S]*?)```/g)];
      if (fenced.length > 0) {
        for (const m of fenced) {
          examples.push(m[1].trimEnd());
        }
      } else {
        // Plain-text --help output: extract from $OutputEncoding through closing '@ | ... line
        const plain = text.match(
          /^\$OutputEncoding = \[System\.Text\.UTF8Encoding\]::new\(\$false\)\r?\n@'\r?\n[\s\S]*?\r?\n'@ \| node [^\r\n]+/m,
        );
        assert.ok(
          plain,
          `${label}: expected multiline PowerShell here-string example`,
        );
        examples.push(plain[0]);
      }
      assert.ok(
        examples.length > 0,
        `${label}: expected at least one PowerShell example`,
      );
      for (const snippet of examples) {
        assert.match(
          snippet,
          /^\$OutputEncoding = \[System\.Text\.UTF8Encoding\]::new\(\$false\)/m,
        );
        assert.match(
          snippet,
          /^@'\r?$/m,
          `${label}: opening @' must end its line`,
        );
        assert.match(
          snippet,
          /^'@ \| node /m,
          `${label}: closing '@ must start at column 1`,
        );
      }
      return examples;
    }

    function assertPowerShellParsesCleanly(snippetsByLabel) {
      if (process.platform !== "win32") return;
      const psExe =
        spawnSync("pwsh", [
          "-NoProfile",
          "-Command",
          "$PSVersionTable.PSVersion.ToString()",
        ]).status === 0
          ? "pwsh"
          : "powershell";
      for (const [label, snippet] of snippetsByLabel) {
        const b64 = Buffer.from(snippet, "utf8").toString("base64");
        const res = spawnSync(
          psExe,
          [
            "-NoProfile",
            "-Command",
            `$code = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${b64}')); $t = $null; $e = $null; [void][System.Management.Automation.Language.Parser]::ParseInput($code, [ref]$t, [ref]$e); if ($e.Count -gt 0) { $e | ForEach-Object { [Console]::Error.WriteLine($_.ErrorId + ': ' + $_.Message) }; exit 1 }`,
          ],
          { encoding: "utf8" },
        );
        assert.equal(
          res.status,
          0,
          `${label}: PowerShell Parser::ParseInput failed:\n${res.stderr}\nSnippet:\n${snippet}`,
        );
      }
    }

    const masterHelp = runBin(silvermoonBin, ["--help"]);
    assert.equal(masterHelp.status, 0);
    assert.match(masterHelp.stdout, /<file\|->/);
    assert.match(
      masterHelp.stdout,
      /At most one option per command invocation may use "-"/,
    );
    assert.match(masterHelp.stdout, /PowerShell/);
    assert.match(
      masterHelp.stdout,
      /\$OutputEncoding = \[System\.Text\.UTF8Encoding\]::new\(\$false\)/,
    );
    const soulHelp = masterHelp.stdout
      .split(/\r?\n/)
      .filter((line) =>
        /(?:show|set)-soul|SILVERMOON_HOME\/soul\.md/.test(line),
      );
    assert.ok(
      soulHelp.some((line) => /^\s*show-soul\s+\[--json\]$/.test(line)),
    );
    assert.ok(
      soulHelp.some((line) =>
        /^\s*set-soul\s+\(--from <file\|-> \| --patch <file\|-> \| --clear\) \[--expected-cid <cid\|none>\] \[--json\]$/.test(
          line,
        ),
      ),
    );
    assert.doesNotMatch(
      soulHelp.join("\n"),
      /--(?:scope|mode|ledger|project|text)\b/,
    );
    assert.match(masterHelp.stdout, /--ledger <path> \| --project <slug>/);
    const masterExamples = extractPowerShellExamples(
      masterHelp.stdout,
      "silvermoon --help",
    );

    const workerHelp = runBin(silvermoonBin, ["worker", "--help"]);
    assert.equal(workerHelp.status, 0);
    assert.match(workerHelp.stdout, /<file\|->/);
    assert.match(
      workerHelp.stdout,
      /At most one option per command invocation may use "-"/,
    );
    assert.match(workerHelp.stdout, /PowerShell/);
    assert.match(
      workerHelp.stdout,
      /\$OutputEncoding = \[System\.Text\.UTF8Encoding\]::new\(\$false\)/,
    );
    const workerExamples = extractPowerShellExamples(
      workerHelp.stdout,
      "worker --help",
    );

    const skillMd = readFileSync(
      join(skillRoot, "skills", "silvermoon", "SKILL.md"),
      "utf8",
    );
    assert.match(skillMd, /<file\|->/);
    assert.match(skillMd, /PowerShell/);
    assert.match(
      skillMd,
      /\$OutputEncoding = \[System\.Text\.UTF8Encoding\]::new\(\$false\)/,
    );
    assert.equal(skillMd.includes("--text <text>"), false);
    const skillExamples = extractPowerShellExamples(skillMd, "SKILL.md");

    const workerProto = readFileSync(
      join(skillRoot, "skills", "silvermoon", "WORKER_PROTOCOL.md"),
      "utf8",
    );
    assert.match(workerProto, /<file\|->/);
    assert.match(workerProto, /PowerShell/);
    assert.match(
      workerProto,
      /\$OutputEncoding = \[System\.Text\.UTF8Encoding\]::new\(\$false\)/,
    );
    const protoExamples = extractPowerShellExamples(
      workerProto,
      "WORKER_PROTOCOL.md",
    );

    // composeDispatchPrompt for BOTH propose and review actions includes PowerShell backtick risk & UTF-8 pipe guidance
    const base = makeSubTmp("prompt-check");
    const ledger = join(base, "ledger");
    await initProject({ ledgerDir: ledger, slug: "pchk", goal: "prompt" });
    await importPreset({
      ledgerDir: ledger,
      presetRef: "software-dev",
      skillRoot,
    });
    await setRoleModel({
      ledgerDir: ledger,
      harness: "copilot",
      role: "arch",
      model: "m1",
    });
    await setRoleModel({
      ledgerDir: ledger,
      harness: "copilot",
      role: "pm",
      model: "m2",
    });
    const t = await createTask({
      ledgerDir: ledger,
      title: "Prompt Task",
      towerJson: {
        stages: [
          {
            id: "s1",
            label: "S1",
            deliverable: "01-s1",
            proposer: "arch",
            approvers: ["pm"],
          },
        ],
      },
    });
    await activateTask({ ledgerDir: ledger, taskId: t.id });

    // 1. propose prompt
    const nextPropose = await computeNextAction(loadLedgerState(ledger), {
      ledgerDir: ledger,
      adapter: "copilot",
      skillRoot,
    });
    assert.equal(nextPropose.kind, "dispatch");
    const proposePrompt = composeDispatchPrompt(nextPropose.parallelizable[0]);
    assert.match(proposePrompt, /Long-Text CLI Inputs \(`<file\|->`\)/);
    assert.match(proposePrompt, /PowerShell/);
    assert.match(proposePrompt, /backticks/i);
    assert.match(
      proposePrompt,
      /\$OutputEncoding = \[System\.Text\.UTF8Encoding\]::new\(\$false\)/,
    );
    const proposeExamples = extractPowerShellExamples(
      proposePrompt,
      "composeDispatchPrompt(propose)",
    );

    // 2. review prompt
    const deliv = join(base, "deliv");
    mkdirSync(deliv, { recursive: true });
    writeFileSync(join(deliv, "index.md"), "# S1\n", "utf8");
    await proposeStage({
      ledgerDir: ledger,
      taskId: t.id,
      stageId: "s1",
      fromDir: deliv,
      summary: "s1",
      role: "arch",
    });
    const nextReview = await computeNextAction(loadLedgerState(ledger), {
      ledgerDir: ledger,
      adapter: "copilot",
      skillRoot,
    });
    assert.equal(nextReview.kind, "dispatch");
    const reviewPrompt = composeDispatchPrompt(nextReview.parallelizable[0]);
    assert.match(reviewPrompt, /--comment <file\|->/);
    assert.match(reviewPrompt, /--reason <file\|->/);
    assert.match(reviewPrompt, /PowerShell/);
    assert.match(reviewPrompt, /backticks/i);
    assert.match(
      reviewPrompt,
      /\$OutputEncoding = \[System\.Text\.UTF8Encoding\]::new\(\$false\)/,
    );
    const reviewExamples = extractPowerShellExamples(
      reviewPrompt,
      "composeDispatchPrompt(review)",
    );

    // Parse every rendered PowerShell snippet with the real PowerShell Parser::ParseInput on Windows
    assertPowerShellParsesCleanly([
      ...masterExamples.map((s, i) => [`silvermoon --help #${i + 1}`, s]),
      ...workerExamples.map((s, i) => [`worker --help #${i + 1}`, s]),
      ...skillExamples.map((s, i) => [`SKILL.md #${i + 1}`, s]),
      ...protoExamples.map((s, i) => [`WORKER_PROTOCOL.md #${i + 1}`, s]),
      ...proposeExamples.map((s, i) => [
        `composeDispatchPrompt(propose) #${i + 1}`,
        s,
      ]),
      ...reviewExamples.map((s, i) => [
        `composeDispatchPrompt(review) #${i + 1}`,
        s,
      ]),
    ]);
  });
});
