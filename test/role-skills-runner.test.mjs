import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, relative, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import {
  composeDispatchPrompt,
  computeNextAction,
  createTask,
  defineRole,
  getObjectCacheRoot,
  initProject,
  loadLedgerState,
  resolveWorkspaceRuntime,
  resolveStorage,
  setRoleModel,
} from "../src/core.mjs";

const repo = resolve(import.meta.dirname, "..");
const bin = join(repo, "bin", "silvermoon.mjs");
const coreUrl = pathToFileURL(join(repo, "lib", "core.mjs")).href;
const win = process.platform === "win32";
const skill = (name) =>
  `---\nname: ${name}\ndescription: Check ${name}.\n---\nPRIVATE_BODY`;

function run(command, args, options = {}) {
  const res = spawnSync(command, args, {
    encoding: "utf8",
    timeout: 30000,
    ...options,
  });
  assert.ifError(res.error);
  return res;
}

function success(res) {
  assert.equal(res.status, 0, res.stderr || res.stdout);
  return res.stdout;
}

async function setup(
  t,
  {
    harness = "copilot",
    worktree = false,
    invalid = false,
    unique = false,
  } = {},
) {
  const root = mkdtempSync(join(tmpdir(), "sm-skills-run-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const ledgerDir = join(root, "Ledger \u7a7a\u95f4");
  await initProject({ ledgerDir, slug: "skills-run", goal: "Test dispatch" });
  const source = join(root, "source");
  for (const [name, contents] of [
    ["one", skill("one")],
    ["two", skill("two")],
    ...(invalid ? [["bad", "PRIVATE_BAD_HEADER"]] : []),
  ]) {
    const dir = join(source, "skills", name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "SKILL.md"), contents);
  }
  writeFileSync(
    join(source, "index.md"),
    `---\nid: dev\n---\n# dev\n${unique ? root : ""}`,
  );
  const { cid } = await defineRole({ ledgerDir, fromDir: source });
  await setRoleModel({ ledgerDir, role: "dev", harness, model: "test-model" });
  let workspace;
  if (worktree) {
    const path = join(root, "worktree-source");
    mkdirSync(path);
    success(run("git", ["init", "-q"], { cwd: path }));
    writeFileSync(join(path, "tracked.txt"), "keep");
    success(run("git", ["add", "tracked.txt"], { cwd: path }));
    success(
      run(
        "git",
        [
          "-c",
          "user.name=Test",
          "-c",
          "user.email=test@example.com",
          "commit",
          "-qm",
          "Initial",
        ],
        { cwd: path },
      ),
    );
    workspace = { mode: "git-worktree", path };
  }
  const task = await createTask({
    ledgerDir,
    title: "Test Runner",
    towerJson: {
      stages: [
        { id: "work", proposer: "dev", approvers: [], deliverable: "01-work" },
      ],
    },
    workspace,
    activate: true,
  });
  return { root, ledgerDir, task, cid };
}

function makeShims(shims) {
  const names = ["copilot", "codex", "claude"];
  mkdirSync(shims);
  if (win) {
    // A native entrypoint observes the actual Windows argument boundaries.
    const source = join(shims, "Capture.cs");
    const exe = join(shims, "copilot.exe");
    writeFileSync(
      source,
      `
using System;
using System.IO;
using System.Text;
public class Capture {
  public static void Main(string[] args) {
    Console.WriteLine(Convert.ToBase64String(Encoding.UTF8.GetBytes(Environment.CurrentDirectory)));
    using (var buffer = new MemoryStream()) {
      if (Array.IndexOf(args, "--no-ask-user") >= 0) Console.OpenStandardInput().CopyTo(buffer);
      Console.WriteLine(Convert.ToBase64String(buffer.ToArray()));
    }
    foreach (string arg in args) Console.WriteLine(Convert.ToBase64String(Encoding.UTF8.GetBytes(arg)));
  }
}`,
    );
    success(
      run(
        join(
          process.env.SystemRoot,
          "System32",
          "WindowsPowerShell",
          "v1.0",
          "powershell.exe",
        ),
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          "Add-Type -Path $env:SM_CAPTURE_SOURCE -OutputAssembly $env:SM_CAPTURE_EXE -OutputType ConsoleApplication -ErrorAction Stop",
        ],
        {
          env: {
            ...process.env,
            SM_CAPTURE_SOURCE: source,
            SM_CAPTURE_EXE: exe,
          },
        },
      ),
    );
    for (const name of names.slice(1))
      copyFileSync(exe, join(shims, `${name}.exe`));
    return (out) => {
      const [cwd, stdin, ...args] = out
        .replace(/\r?\n$/, "")
        .split(/\r?\n/)
        .map((value) => Buffer.from(value, "base64").toString("utf8"));
      return { cwd, stdin, args };
    };
  }
  const script = `#!/usr/bin/env node
import { readFileSync } from "node:fs";
const args = process.argv.slice(2);
const stdin = args.includes("--no-ask-user") ? readFileSync(0, "utf8") : "";
console.log(JSON.stringify({ cwd: process.cwd(), stdin, args }));
`;
  for (const name of names)
    writeFileSync(join(shims, name), script, { mode: 0o755 });
  return JSON.parse;
}

function shimEnv(shims) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !/^(?:path|node_options)$/i.test(key),
    ),
  );
  return { ...env, PATH: [shims, dirname(process.execPath)].join(delimiter) };
}

function worktreeState(cwd) {
  return {
    paths: readdirSync(cwd, { recursive: true }).sort(),
    git: success(run("git", ["status", "--porcelain"], { cwd })),
  };
}

test("the three real adapters transport the same full prompt to isolated local harnesses", async (t) => {
  const { root, ledgerDir, task } = await setup(t, { worktree: true });
  const storage = resolveStorage({
    homeDir: join(root, "home"),
    ledgerOption: ledgerDir,
  });
  const state = loadLedgerState(ledgerDir);
  const next = await computeNextAction(state, {
    ledgerDir,
    storage,
    adapter: "copilot",
  });
  const [pkt] = next.parallelizable;
  pkt.workspace = await resolveWorkspaceRuntime(
    ledgerDir,
    state.tasks.get(task.id),
    {
      ensure: true,
      storage,
    },
  );
  assert.equal(pkt.workspace.mode, "git-worktree");
  const cwd = pkt.workspace.cwd;
  const before = worktreeState(cwd);
  const prompt = composeDispatchPrompt(pkt);
  const shims = join(root, "shims");
  const decode = makeShims(shims);
  const env = shimEnv(shims);
  for (const name of ["copilot", "codex", "claude"]) {
    const result = run(
      process.execPath,
      [join(repo, "adapters", `${name}.mjs`)],
      { env, input: JSON.stringify(pkt) },
    );
    const captured = decode(success(result));
    assert.equal(relative(cwd, captured.cwd), "");
    if (name === "copilot") {
      assert.equal(captured.stdin, prompt);
      assert.deepEqual(captured.args, [
        "--allow-all-tools",
        "--allow-all-paths",
        "--no-ask-user",
        "--model",
        pkt.model,
      ]);
    } else {
      assert.deepEqual(
        captured.args,
        name === "codex"
          ? ["exec", "--model", pkt.model, prompt]
          : ["-p", prompt, "--model", pkt.model],
      );
    }
    for (const name of ["one", "two"]) {
      const path = join(
        getObjectCacheRoot(ledgerDir),
        pkt.roleCid,
        "skills",
        name,
        "SKILL.md",
      );
      assert.ok(prompt.includes(`\`${path}\``) && existsSync(path));
    }
  }
  assert.deepEqual(worktreeState(cwd), before);
});

test(
  "Windows batch shims receive multibyte prompts over stdin",
  { skip: !win },
  async (t) => {
    const { root, ledgerDir } = await setup(t);
    const {
      parallelizable: [pkt],
    } = await computeNextAction(loadLedgerState(ledgerDir), {
      ledgerDir,
      adapter: "copilot",
    });
    const shims = join(root, "batch");
    mkdirSync(shims);
    writeFileSync(
      join(shims, "capture.mjs"),
      `import { readFileSync } from "node:fs"; console.log(JSON.stringify({ args: process.argv.slice(2), stdin: readFileSync(0, "utf8") }));`,
    );
    for (const [name, args] of [
      ["codex", ["exec", "-"]],
      ["claude", ["-p"]],
    ]) {
      writeFileSync(
        join(shims, `${name}.cmd`),
        '@echo off\r\nnode "%~dp0capture.mjs" %*\r\n',
      );
      const res = run(
        process.execPath,
        [join(repo, "adapters", `${name}.mjs`)],
        { env: shimEnv(shims), input: JSON.stringify(pkt) },
      );
      assert.deepEqual(JSON.parse(success(res)), {
        args: [...args, "--model", pkt.model],
        stdin: composeDispatchPrompt(pkt),
      });
    }
  },
);

function runnerEnv(root, script) {
  const home = join(root, "home");
  const adapter = join(root, "adapter.mjs");
  mkdirSync(home);
  writeFileSync(adapter, script);
  writeFileSync(
    join(home, "config.json"),
    JSON.stringify({
      adapters: { mock: { executable: process.execPath, args: [adapter] } },
    }),
  );
  return { ...process.env, SILVERMOON_HOME: home };
}

test("Runner forwards only schema-valid skill diagnostics after a successful dispatch", async (t) => {
  const { root, ledgerDir, cid } = await setup(t, {
    harness: "mock",
    invalid: true,
  });
  const path = join(
    getObjectCacheRoot(ledgerDir),
    cid,
    "skills",
    "bad",
    "SKILL.md",
  );
  const env = runnerEnv(
    root,
    `
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { composeDispatchPrompt } from ${JSON.stringify(coreUrl)};
const pkt = JSON.parse(readFileSync(0, "utf8"));
composeDispatchPrompt(pkt);
const path = ${JSON.stringify(path)};
console.error("PRIVATE_NOISE");
console.error("SILVERMOON_ROLE_SKILL {not-json");
for (const value of [
  { path, code: "UNKNOWN_CODE" },
  { path, code: "BAD_HEADER", extra: "PRIVATE_FIELD" },
  { path },
  { code: "BAD_HEADER" },
  { path: 42, code: "BAD_HEADER" },
  { path, code: 42 },
  { path: "relative", code: "BAD_HEADER" },
  null,
]) console.error("SILVERMOON_ROLE_SKILL " + JSON.stringify(value));
const worker = (...args) => {
  const res = spawnSync(process.execPath, [pkt.cliPath, "worker", "--as", pkt.role, "--ledger", pkt.ledgerDir, ...args], { encoding: "utf8" });
  if (res.status !== 0) throw new Error(res.stderr || res.stdout);
  return JSON.parse(res.stdout);
};
const draft = worker("prepare-draft", "--task", pkt.taskId, "--stage", pkt.stageId, "--json");
writeFileSync(join(draft.deliverableDir, "index.md"), "# Test");
worker("propose-stage", "--task", pkt.taskId, "--stage", pkt.stageId, "--from", draft.deliverableDir, "--summary", "done", "--json");
`,
  );
  const res = run(
    process.execPath,
    [bin, "run", "--ledger", ledgerDir, "--adapter", "mock", "--json"],
    { env },
  );
  const output = JSON.parse(success(res));
  assert.match(JSON.stringify(output), /"outcome":"completed"/);
  assert.equal(
    res.stderr.trim(),
    `SILVERMOON_ROLE_SKILL ${JSON.stringify({ path, code: "BAD_HEADER" })}`,
  );
});

test("missing and corrupted role objects block dispatch before an adapter starts", async (t) => {
  for (const code of ["OBJECT_NOT_FOUND", "OBJECT_CORRUPTED"]) {
    await t.test(code, async (t) => {
      const { root, ledgerDir, cid } = await setup(t, {
        harness: "mock",
        unique: true,
      });
      const marker = join(root, "adapter-started");
      const env = runnerEnv(
        root,
        `import { writeFileSync } from "node:fs"; writeFileSync(${JSON.stringify(marker)}, "started");`,
      );
      const dir = join(process.env.IPAB_STATE_DIR, "objects", cid);
      rmSync(join(ledgerDir, "roles", "dev"), { recursive: true });
      if (code === "OBJECT_NOT_FOUND") rmSync(dir, { recursive: true });
      else writeFileSync(join(dir, "skills", "one", "SKILL.md"), skill("ONE"));

      const previousHome = process.env.SILVERMOON_HOME;
      process.env.SILVERMOON_HOME = env.SILVERMOON_HOME;
      try {
        await assert.rejects(
          computeNextAction(loadLedgerState(ledgerDir), {
            ledgerDir,
            adapter: "mock",
          }),
          { code },
        );
      } finally {
        if (previousHome === undefined) delete process.env.SILVERMOON_HOME;
        else process.env.SILVERMOON_HOME = previousHome;
      }
      const res = run(
        process.execPath,
        [bin, "run", "--ledger", ledgerDir, "--adapter", "mock", "--json"],
        { env },
      );
      assert.notEqual(res.status, 0);
      assert.match(res.stderr + res.stdout, new RegExp(code));
      assert.equal(existsSync(marker), false);
    });
  }
});
