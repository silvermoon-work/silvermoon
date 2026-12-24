import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  closeTask,
  createTask,
  defineRole,
  loadLedgerState,
  setRoleModel,
} from "../lib/core.mjs";
import { cliEnv } from "./cli-env.mjs";

const bin = fileURLToPath(new URL("../bin/silvermoon.mjs", import.meta.url));

export function tempRoot(t, prefix, parent = null) {
  if (parent === null) {
    parent = fileURLToPath(new URL("../.test-tmp/", import.meta.url));
    mkdirSync(parent, { recursive: true });
  }
  const root = mkdtempSync(join(parent, `${prefix}-`));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

export function invoke(home, args, { env, cwd, preload, input } = {}) {
  return spawnSync(
    process.execPath,
    [
      ...(preload ? ["--import", pathToFileURL(preload).href] : []),
      bin,
      ...args,
    ],
    {
      encoding: "utf8",
      timeout: 45_000,
      env: cliEnv({ SILVERMOON_HOME: home, ...env }),
      cwd,
      input,
    },
  );
}

export function git(cwd, ...args) {
  const out = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    env: cliEnv(),
    timeout: 15_000,
  });
  assert.equal(out.status, 0, out.stderr || out.error?.message);
  return out.stdout.trim();
}

export function createRepo(path) {
  mkdirSync(path);
  git(path, "init", "-qb", "main");
  git(path, "config", "user.name", "Storage Tests");
  git(path, "config", "user.email", "storage@example.com");
  git(path, "config", "commit.gpgsign", "false");
  writeFileSync(join(path, "tracked"), "tracked\n");
  writeFileSync(join(path, ".gitignore"), ".env\nnode_modules/\ntarget/\n");
  git(path, "add", ".");
  git(path, "commit", "-qm", "Initial");
  return path;
}

export function installFault(root, install, args = {}) {
  const file = join(root, "fault.mjs");
  writeFileSync(
    file,
    `
import fs from "node:fs";
import cp from "node:child_process";
import net from "node:net";
import { syncBuiltinESMExports } from "node:module";
(${install.toString()})(fs, cp, ${JSON.stringify(args)}, net);
syncBuiltinESMExports();
`,
  );
  return file;
}

export async function worktreeFixture(
  t,
  { externalParent, baseRef, adapterSource, managed = false } = {},
) {
  const root = tempRoot(t, "lifecycle");
  const home = join(root, "home");
  const repo = createRepo(join(root, "repo"));
  const worktreeDir = externalParent
    ? tempRoot(t, "smw", externalParent)
    : join(root, "trees");
  const slug = "sample";
  const ledger = managed
    ? join(root, "data", "projects", slug)
    : join(root, "ledger-not-slug");
  const adapter = join(root, "adapter.mjs");
  mkdirSync(home);
  writeFileSync(
    adapter,
    adapterSource ?? "for await (const chunk of process.stdin) void chunk;\n",
  );
  const config = {
    dataDir: "../data",
    worktreeDir,
    archiveDir: "../cold",
    adapters: { mock: { executable: process.execPath, args: [adapter] } },
  };
  const writeConfig = (changes = {}) =>
    writeFileSync(
      join(home, "config.json"),
      JSON.stringify({ ...config, ...changes }),
    );
  writeConfig();
  const initialized = invoke(home, [
    "init-project",
    "--ledger",
    ledger,
    "--slug",
    slug,
  ]);
  assert.equal(initialized.status, 0, initialized.stderr);
  const role = join(root, "dev");
  mkdirSync(role);
  writeFileSync(join(role, "index.md"), "---\nid: dev\n---\n# dev\n");
  await defineRole({ ledgerDir: ledger, fromDir: role });
  await setRoleModel({
    ledgerDir: ledger,
    harness: "mock",
    role: "dev",
    model: "fake-model",
  });
  const addTask = (
    workspace = {
      mode: "git-worktree",
      path: repo,
      ...(baseRef && { baseRef }),
    },
  ) =>
    createTask({
      ledgerDir: ledger,
      title: "Test workspace",
      workspace,
      activate: true,
      towerJson: {
        stages: [
          {
            id: "work",
            proposer: "dev",
            approvers: [],
            deliverable: "01-work",
          },
        ],
      },
    });
  const task = await addTask();
  const target = join(worktreeDir, slug, `task-${task.id}`);
  const meta = join(ledger, "tasks", task.id, ".worktree-meta.json");
  const occupancy = join(ledger, "tasks", task.id, ".worktree-in-use.json");
  const state = () => loadLedgerState(ledger);
  const runArgs = ["run", "--adapter", "mock", "--max-steps", "1", "--json"];
  const cli = (args, options) =>
    invoke(home, [...args, "--ledger", ledger], options);
  const run = (options) => cli(runArgs, options);
  const runAsync = () =>
    spawn(process.execPath, [bin, ...runArgs, "--ledger", ledger], {
      stdio: ["ignore", "pipe", "pipe"],
      env: cliEnv({ SILVERMOON_HOME: home }),
    });
  const close = (taskId = task.id) =>
    closeTask({
      ledgerDir: ledger,
      taskId,
      resolution: "obsolete",
      reason: "Test closure",
    });
  const prune = (flags = [], options, taskId = task.id) => {
    const res = cli(
      ["prune-worktrees", "--task", taskId, ...flags, "--json"],
      options,
    );
    assert.ok(res.stdout, res.stderr || res.error?.message);
    return { exit: res.status, ...JSON.parse(res.stdout) };
  };
  return {
    root,
    repo,
    home,
    ledger,
    worktreeDir,
    slug,
    target,
    meta,
    occupancy,
    task,
    addTask,
    state,
    writeConfig,
    cli,
    run,
    runAsync,
    close,
    prune,
  };
}
