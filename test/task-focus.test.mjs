import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import {
  approveStage,
  createTask,
  importPreset,
  initProject,
  loadLedgerState,
  parseTaskFocus,
  pauseRunner,
  proposeStage,
  readEvents,
  setRoleModel,
} from "../lib/core.mjs";
import { cliEnv } from "./cli-env.mjs";

const repo = resolve(import.meta.dirname, "..");
const bin = join(repo, "bin", "silvermoon.mjs");
const exec = promisify(execFile);
const ids = ({ tasks }) => tasks.map((task) => task.id);
const tower = (options = {}) => ({
  stages: [
    {
      id: "work",
      label: "Work",
      deliverable: "work",
      proposer: "pm",
      approvers: [],
      ...options,
    },
  ],
});

async function fixture(t) {
  const tmp = join(repo, ".test-tmp");
  mkdirSync(tmp, { recursive: true });
  const root = mkdtempSync(join(tmp, "task-focus-"));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const home = join(root, "home");
  const ledger = join(root, "data", "projects", "demo");
  const repoA = join(root, "Repo-A");
  const repoB = join(root, "Repo-A-extra");
  mkdirSync(repoA);
  mkdirSync(repoB);
  mkdirSync(home);
  writeFileSync(join(home, "config.json"), '{"dataDir":"../data"}');
  await initProject({ ledgerDir: ledger, slug: "demo", goal: "Focus views" });
  const env = cliEnv({ SILVERMOON_HOME: home });
  const args = (command) => [
    bin,
    ...command,
    ...(command.includes("--project") ? [] : ["--ledger", ledger]),
  ];
  const raw = (...command) =>
    spawnSync(process.execPath, args(command), {
      cwd: repoA,
      env,
      encoding: "utf8",
      timeout: 15_000,
      windowsHide: true,
    });
  const run = (...command) => {
    const result = raw(...command);
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  };
  const cli = (...command) => JSON.parse(run(...command, "--json"));
  const worker = (...command) => cli("worker", "--as", "dev", ...command);
  const asynchronous = async (...command) =>
    JSON.parse(
      (
        await exec(process.execPath, args([...command, "--json"]), {
          cwd: repoA,
          env,
          timeout: 15_000,
          windowsHide: true,
        })
      ).stdout,
    );
  const add = (title, options) =>
    createTask({ ledgerDir: ledger, title, ...options });
  const setupModel = async () => {
    await importPreset({
      ledgerDir: ledger,
      presetRef: "software-dev",
      skillRoot: repo,
    });
    await setRoleModel({
      ledgerDir: ledger,
      harness: "copilot",
      role: "pm",
      model: "test-model",
    });
  };
  return {
    root,
    ledger,
    repoA,
    repoB,
    raw,
    run,
    cli,
    worker,
    asynchronous,
    add,
    setupModel,
  };
}

test("Built CLI follows the Skill workflow, discovers counts and keeps Worker tagging backlog-only (B01/B02/B07/B08/B12/D01-D04)", async (t) => {
  const f = await fixture(t);
  const help = f.run("--help");
  const workerHelp = f.run("worker", "--help");
  for (const token of [
    "runner-status",
    "tag-task",
    "list-tags",
    "--tags",
    "--tag ",
    "--workspace ",
  ]) {
    assert.ok(help.includes(token), token);
  }
  for (const token of ["--tags", "--tag ", "--workspace "])
    assert.ok(workerHelp.includes(token), token);
  assert.ok(!workerHelp.includes("tag-task"));
  assert.equal(
    f.cli("runner-status", "--project", "demo").runner.status,
    "stopped",
  );
  assert.deepEqual(f.cli("list-tags").tags, []);
  const a = f.cli(
    "create-task",
    "--title",
    "Tagged",
    "--workspace-mode",
    "dir",
    "--workspace-path",
    ".",
    "--tags",
    " API, api, b-2, a.1 ",
  );
  const b = f.worker(
    "create-task",
    "--title",
    "Worker backlog",
    "--activate",
    "--tags",
    "API, api, b-2, a.1",
  );
  const old = f.cli("create-task", "--title", "No tags");
  assert.equal(b.status, "backlog");
  const events = readEvents(f.ledger);
  assert.deepEqual(
    events
      .filter((event) => event.type === "task.created")
      .map((event) => [event.actor, event.payload.tags]),
    [
      ["silvermoon", ["a.1", "api", "b-2"]],
      ["dev", ["a.1", "api", "b-2"]],
      ["silvermoon", []],
    ],
  );
  assert.equal(events.at(-1).seq, old.seq);
  for (const tasks of [
    f.cli("list-tasks").tasks,
    f.worker("list-tasks").tasks,
    f.cli("show-status", "--adapter", "copilot").tasks,
  ]) {
    assert.deepEqual(
      tasks.map((task) => task.tags),
      [a.tags, b.tags, []],
    );
  }
  assert.deepEqual(f.cli("show-task", "--task", a.id).task.tags, a.tags);
  assert.deepEqual(f.worker("show-task", "--task", old.id).task.tags, []);
  const tagged = f.cli(
    "tag-task",
    "--task",
    a.id,
    "--add",
    "review",
    "--remove",
    "a.1",
  );
  assert.deepEqual(tagged.tags, ["api", "b-2", "review"]);
  const before = f.cli("list-tags").tags;
  assert.deepEqual(before, [
    { tag: "a.1", count: 1 },
    { tag: "api", count: 2 },
    { tag: "b-2", count: 2 },
    { tag: "review", count: 1 },
  ]);
  assert.match(f.run("list-tags"), /^a\.1: 1\r?\napi: 2/m);
  assert.deepEqual(
    ids(f.cli("list-tasks", "--workspace", ".", "--tag", "api")),
    [a.id],
  );
  assert.deepEqual(
    ids(
      f.cli(
        "show-status",
        "--project",
        "demo",
        "--adapter",
        "copilot",
        "--workspace",
        ".",
        "--tag",
        "api",
      ),
    ),
    [a.id],
  );
  assert.deepEqual(f.cli("list-tags").tags, before);
  assert.equal(
    f.raw("worker", "--as", "dev", "tag-task", "--task", a.id, "--add", "x")
      .status,
    1,
  );
  const concurrent = await Promise.all(
    ["alpha", "beta"].map((tag) =>
      f.asynchronous("tag-task", "--task", a.id, "--add", tag),
    ),
  );
  assert.equal(new Set(concurrent.map((entry) => entry.seq)).size, 2);
  assert.deepEqual(f.cli("show-task", "--task", a.id).task.tags, [
    "alpha",
    "api",
    "b-2",
    "beta",
    "review",
  ]);
  f.cli("tag-task", "--task", b.id, "--remove", "a.1");
  assert.equal(
    f.cli("list-tags").tags.some(({ tag }) => tag === "a.1"),
    false,
  );
  t.diagnostic(
    "Built CLI: runner-status -> create-task --tags -> tag-task -> list-tags -> focused list-tasks/show-status; Worker stayed in backlog.",
  );
});

test("Invalid tag and workspace flags fail without changing ledger state (B05/B06/C05)", async (t) => {
  const f = await fixture(t);
  const a = await f.add("Existing", { tags: ["api"] });
  const tag = ["tag-task", "--task", a.id];
  const before = readEvents(f.ledger);
  assert.throws(
    () => parseTaskFocus({ workspace: "foo\0bar" }),
    /--workspace.*NUL/,
  );
  const cases = [
    [...tag, "--add", "existing", "--remove", "EXISTING"],
    [...tag, "--add", "api", "--remove", "API"],
    ["tag-task", "--task", "999", "--add", "api"],
    ["tag-task", "--task=", "--add", "x"],
    [...tag, "--task", a.id, "--add", "api"],
    tag,
    [...tag, "--add"],
    [...tag, "--remove"],
    [...tag, "--add", "x", "--add", "y"],
    [...tag, "--add", "valid", "--remove", "bad/"],
    ["create-task", "--title", "X", "--tags"],
    ...[
      "",
      " ",
      "a,",
      ",a",
      "a,,b",
      "a b",
      "中文",
      "a/b",
      "-a",
      "@x",
      "a".repeat(65),
    ].map((value) => ["create-task", "--title", "X", `--tags=${value}`]),
    ...["list-tasks", "show-status"].flatMap((cmd) => [
      [cmd, "--workspace"],
      [cmd, "--workspace", "a", "--workspace", "b"],
      [cmd, "--workspace", "   "],
      [cmd, "--tag"],
      [cmd, "--tag", "a", "--tag", "b"],
      [cmd, "--tag", "   "],
      [cmd, "--tag", "a,b"],
      [cmd, "--tag", "a".repeat(65)],
    ]),
  ];
  for (const args of cases) {
    const out = f.raw(...args, "--json");
    assert.ifError(out.error);
    assert.equal(out.status, 1, args.join(" "));
    assert.match(
      JSON.parse(out.stderr).error,
      /tag|--task|unknown task|--workspace|--add|--remove/i,
    );
    assert.equal(out.stdout, "");
  }
  assert.deepEqual(readEvents(f.ledger), before);
});

test("Workspace matching uses source roots and platform case rules; view filters compose (C01-C04/C11)", async (t) => {
  const f = await fixture(t);
  const ws = (path, mode = "dir") => ({ path, mode });
  const a = await f.add("A", { workspace: ws(f.repoA), tags: ["api"] });
  const worktree = await f.add("Worktree", {
    workspace: ws(f.repoA, "git-worktree"),
    tags: ["api"],
    kind: "bug",
    parentId: a.id,
  });
  const prefix = await f.add("Not exact tag", {
    workspace: ws(f.repoA),
    tags: ["api-v2", "my-api"],
  });
  await f.add("Neighbor", { workspace: ws(f.repoB), tags: ["api"] });
  await f.add("Subdirectory", {
    workspace: ws(join(f.repoA, "sub")),
    tags: ["api"],
  });
  await f.add("No workspace", { tags: ["api"] });
  const options = ["--workspace", ".", "--tag", " API "];
  for (const view of [
    f.cli("list-tasks", ...options),
    f.worker("list-tasks", ...options),
    f.cli("show-status", "--adapter", "copilot", ...options),
  ]) {
    assert.deepEqual(ids(view), [a.id, worktree.id]);
  }
  for (const path of [
    f.repoA,
    `${f.repoA}${sep}${sep}.${sep}sub${sep}..`,
    `..${sep}Repo-A`,
  ]) {
    assert.deepEqual(ids(f.cli("list-tasks", "--workspace", path)), [
      a.id,
      worktree.id,
      prefix.id,
    ]);
  }
  const caseVariant = join(dirname(f.repoA), "repo-a");
  assert.deepEqual(
    ids(f.cli("list-tasks", "--workspace", caseVariant, "--tag", "api")),
    process.platform === "win32" ? [a.id, worktree.id] : [],
  );
  const absent = join(f.root, "absent");
  for (const path of [
    f.root,
    absent,
    join(f.ledger, "tasks", worktree.id, ".worktree"),
  ]) {
    assert.deepEqual(ids(f.cli("list-tasks", "--workspace", path)), []);
  }
  assert.equal(existsSync(absent), false);
  assert.deepEqual(
    ids(
      f.cli(
        "list-tasks",
        ...options,
        "--parent",
        a.id,
        "--kind",
        "bug",
        "--status",
        "backlog",
        "--incomplete",
      ),
    ),
    [worktree.id],
  );
  assert.deepEqual(
    ids(f.cli("list-tasks", ...options, "--status", "active")),
    [],
  );
  assert.deepEqual(ids(f.cli("list-tasks", "--tag", "missing")), []);
  assert.deepEqual(
    JSON.parse(f.run("list-tasks", ...options)),
    f.cli("list-tasks", ...options),
  );
  assert.deepEqual(
    JSON.parse(f.run("show-status", ...options)),
    f.cli("show-status", ...options),
  );
});

test("Focused status projects full scheduling facts and preserves cross-repo dependencies (C06-C10/C12/B03/B07/B11)", async (t) => {
  const f = await fixture(t);
  const overview = (...args) =>
    f.cli("show-status", "--adapter", "copilot", ...args);
  const tagged = (tag) => overview("--tag", tag);
  assert.equal(tagged("api").projectBlocker.reason, "no-tasks");
  const workspace = (path) => ({ mode: "dir", path });
  await f.setupModel();
  const first = await f.add("First gate", {
    workspace: workspace(f.repoB),
    towerJson: tower({ approvers: ["user"] }),
    activate: true,
  });
  const draft = join(f.root, "draft");
  mkdirSync(draft);
  writeFileSync(join(draft, "index.md"), "# Test proposal\n");
  const propose = (taskId, dispatchPreconditions) =>
    proposeStage({
      ledgerDir: f.ledger,
      role: "pm",
      taskId,
      stageId: "work",
      fromDir: draft,
      dispatchPreconditions,
    });
  const proposal = await propose(first.id);
  const parent = await f.add("Parent", {
    workspace: workspace(f.repoA),
    towerJson: tower({ waitForChildren: true }),
    tags: ["api"],
    activate: true,
  });
  const child = await f.add("Child", {
    workspace: workspace(f.repoB),
    parentId: parent.id,
    tags: ["ui", "count-all"],
  });
  const dependent = await f.add("Dependent", {
    workspace: workspace(f.repoA),
    towerJson: tower(),
    dependsOn: [child.id],
    tags: ["deps"],
    activate: true,
  });
  const ready = await f.add("Ready", {
    workspace: workspace(f.repoB),
    towerJson: tower(),
    tags: ["api", "count-all"],
    activate: true,
  });
  const full = overview();
  const global = full.nextAction;
  assert.equal(global.kind, "dispatch");
  assert.equal(global.needUserItems[0].reason, "user-approval");
  const next = f.cli("next-action", "--adapter", "copilot");
  assert.deepEqual(next.needUserItems, global.needUserItems);
  assert.deepEqual(
    next.parallelizable.map((p) => p.taskId),
    [ready.id],
  );
  const filtered = overview("--workspace", f.repoA, "--tag", "API");
  assert.deepEqual(ids(filtered), [parent.id]);
  assert.deepEqual(filtered.taskCounts, {
    total: 1,
    active: 1,
    completed: 0,
    closed: 0,
    backlog: 0,
  });
  assert.equal(filtered.nextAction.kind, "need-user");
  assert.equal(filtered.nextAction.reason, "child-awaiting-activation");
  assert.equal(filtered.nextAction.message, global.needUserItems[1].message);
  assert.deepEqual(filtered.nextAction.needUserItems, [
    global.needUserItems[1],
  ]);
  assert.deepEqual(filtered.nextAction.needUserItems[0].backlogChildIds, [
    child.id,
  ]);
  assert.deepEqual(filtered.nextAction.parallelizable, []);
  assert.equal(filtered.projectBlocker, null);
  for (const key of [
    "project",
    "roles",
    "rolesCount",
    "templatesCount",
    "wiki",
    "runner",
    "latestSeq",
  ]) {
    assert.deepEqual(filtered[key], full[key], key);
  }
  const mixed = tagged("api").nextAction;
  assert.equal(mixed.kind, "dispatch");
  assert.deepEqual(
    mixed.parallelizable.map((p) => p.taskId),
    [ready.id],
  );
  assert.deepEqual(mixed.needUserItems, filtered.nextAction.needUserItems);
  assert.deepEqual(ids(tagged("deps")), [dependent.id]);
  assert.equal(tagged("deps").nextAction.kind, "waiting");
  assert.equal(tagged("absent").nextAction.kind, "empty");

  const packet = mixed.parallelizable[0];
  f.cli("tag-task", "--task", ready.id, "--add", "new", "--remove", "api");
  await propose(ready.id, packet);
  const firstSeq = proposal.proposalId;
  await approveStage({
    ledgerDir: f.ledger,
    actor: "silvermoon",
    approver: "user",
    taskId: first.id,
    stageId: "work",
    proposalId: firstSeq,
    confirmation: "Confirmed in test fixture.",
  });
  f.cli("tag-task", "--task", first.id, "--add", "count-all");
  const done = tagged("new");
  assert.equal(done.nextAction.kind, "done");
  assert.equal(done.nextAction.completedCount, 1);
  assert.deepEqual(
    f.cli("list-tags").tags.find(({ tag }) => tag === "count-all"),
    { tag: "count-all", count: 3 },
  );
  assert.deepEqual(
    ids(f.cli("list-tasks", "--tag", "new", "--incomplete")),
    [],
  );
  const adapter = f.cli(
    "show-status",
    "--adapter",
    "missing-adapter",
    "--tag",
    "api",
  );
  assert.equal(adapter.projectBlocker.reason, "adapter-not-found");
  assert.deepEqual(adapter.nextAction.needUserItems, []);
  assert.equal(adapter.projectBlocker.items[0].taskId, null);
  await pauseRunner({ ledgerDir: f.ledger, reason: "Coordinate" });
  for (const [tag, expected] of [
    ["api", "paused"],
    ["absent", "empty"],
    ["new", "done"],
  ]) {
    const view = tagged(tag);
    assert.equal(view.nextAction.kind, expected);
    assert.equal(view.projectBlocker.kind, "paused");
    assert.equal(view.runner.paused, true);
    assert.deepEqual(view.nextAction.needUserItems, []);
  }
  assert.equal(
    loadLedgerState(f.ledger).tasks.get(first.id).status,
    "completed",
  );
});

test("Backlog project blockers retain global counts but do not leak unrelated backlog IDs (C09)", async (t) => {
  const f = await fixture(t);
  const a = await f.add("Selected", { tags: ["a"] });
  const b = await f.add("Unrelated", { tags: ["b"] });
  const full = f.cli("show-status", "--adapter", "copilot");
  const focused = f.cli("show-status", "--adapter", "copilot", "--tag", "a");
  assert.deepEqual(full.nextAction.backlogIds, [a.id, b.id]);
  assert.deepEqual(focused.nextAction.backlogIds, [a.id]);
  assert.deepEqual(focused.nextAction.needUserItems, []);
  assert.equal(focused.projectBlocker.items[0].backlogCount, 2);
  assert.equal(focused.projectBlocker.items[0].backlogIds, undefined);
  assert.deepEqual(focused.projectBlocker, full.projectBlocker);
  assert.match(f.run("show-status", "--tag", "a"), /no-active-tasks/);
});
