import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import {
  approveStage,
  closeTask,
  computeNextAction,
  configureTower,
  createTask,
  getCurrentSegmentPath,
  getEventsDir,
  guardProjectAccess,
  importPreset,
  initProject,
  loadLedgerState,
  parseTaskFocus,
  pauseRunner,
  proposeStage,
  readEvents,
  setRoleModel,
  setTaskDeps,
  stageBasis,
  waitForSelection,
  withExclusiveLock,
} from "../lib/core.mjs";
import { cliEnv } from "./cli-env.mjs";
import { withRegisteredDispatch } from "./fixtures/registered-dispatch.mjs";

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
  const env = cliEnv({
    SILVERMOON_HOME: home,
    SILVERMOON_EVENT_SEGMENT_SIZE: "4",
  });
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
  const powerShell = (
    shell,
    options,
    command = "wait-event --adapter copilot --tag api",
  ) => {
    const shim = join(root, "silvermoon.ps1");
    writeFileSync(
      shim,
      "& $env:SILVERMOON_TEST_NODE $env:SILVERMOON_TEST_BIN @args\nexit $LASTEXITCODE\n",
    );
    return spawnSync(
      shell,
      [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        `& $env:SILVERMOON_TEST_SHIM ${command} --project demo ${options} --json`,
      ],
      {
        cwd: repoA,
        env: {
          ...env,
          SILVERMOON_TEST_NODE: process.execPath,
          SILVERMOON_TEST_BIN: bin,
          SILVERMOON_TEST_SHIM: shim,
        },
        encoding: "utf8",
        timeout: 15_000,
        windowsHide: true,
      },
    );
  };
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
    powerShell,
    asynchronous,
    add,
    setupModel,
  };
}

test("AC-1/4/7/12: attribute syntax, creation, and edit conflicts are validated before writing", async (t) => {
  const f = await fixture(t);
  const limit = "x".repeat(64);
  const { id } = f.cli(
    "create-task",
    "--title",
    "Classify",
    "--tags",
    " API ",
    "--tags",
    " Domain:IPAB ",
    "--tags",
    "domain:ipab",
    "--tags",
    "release:v2.1-rc_1",
    "--tags",
    `${limit}:${limit}`,
    "--tags",
    "a:b",
  );
  assert.deepEqual(f.cli("show-task", "--task", id).task.tags, [
    "a:b",
    "api",
    "domain:ipab",
    "release:v2.1-rc_1",
    `${limit}:${limit}`,
  ]);
  const worker = ["worker", "--as", "dev"];
  const child = f.worker(
    "create-task",
    "--title",
    "Worker",
    "--tags",
    " Domain:IPAB ",
  );
  assert.deepEqual(f.worker("show-task", "--task", child.id).task.tags, [
    "domain:ipab",
  ]);
  const head = readEvents(f.ledger);
  const bad = (command, message) => {
    const result = f.raw(...command, "--json");
    assert.equal(result.status, 1, JSON.stringify(command));
    assert.equal(result.stdout, "");
    assert.match(JSON.parse(result.stderr).error, message);
  };
  for (const tag of [
    "a:b:c",
    "a::b",
    ":v",
    ":",
    "domain: ipab",
    "domain :ipab",
    "domain:-a",
    "domain:K",
    "K:v",
    `${limit}x:v`,
    `k:${limit}x`,
    `${limit}x`,
    "  ",
    "domain:a,api",
  ]) {
    bad(
      ["create-task", "--title", "Invalid", "--tags", "ok", "--tags", tag],
      /--tags/,
    );
    bad(["tag-task", "--task", id, "--add", "ok", "--add", tag], /--add/);
  }
  bad(["tag-task", "--task", id, "--add"], /--add/);
  for (const scope of [[], worker]) {
    const create = [...scope, "create-task", "--title", "No task"];
    bad([...create, "--tags", " Domain: "], /--tags.*key:/);
    bad(
      [
        ...create,
        "--tags",
        "Domain:IPAB",
        "--tags",
        "domain:other",
        ...(scope.length ? [] : ["--activate"]),
      ],
      /--tags.*domain/,
    );
  }
  await assert.rejects(
    f.add("API conflict", { tags: ["domain:ipab", "domain:other"] }),
    /domain/,
  );
  for (const [add, remove] of [
    ["domain:ipab", "domain:other"],
    ["domain:ipab", "DOMAIN:IPAB"],
    ["domain:ipab", "domain:"],
    ["domain:", "domain:ipab"],
    ["domain:", "domain:"],
    ["api", "API"],
  ]) {
    bad(
      [
        "tag-task",
        "--task",
        id,
        "--add",
        "otherwise-valid",
        "--add",
        add,
        "--remove",
        remove,
      ],
      /--add.*--remove/,
    );
  }
  for (const tag of ["domain:other", "domain:"]) {
    bad(
      ["tag-task", "--task", id, "--add", "domain:ipab", "--add", tag],
      /--add.*domain/,
    );
  }
  for (const command of [
    ["list-tasks"],
    ["show-status", "--adapter", "copilot"],
    ["wait-event", "--adapter", "copilot", "--timeout-ms", "5"],
  ]) {
    bad([...command, "--tag", "domain:"], /key:/);
    bad([...command, "--tag", "domain:*"], /Invalid task tag/);
    bad([...command, "--tag", "domain:ipab", "--tag", "api"], /more than once/);
  }
  bad(
    [...worker, "tag-task", "--task", id, "--add", "domain:other"],
    /tag-task/,
  );
  assert.deepEqual(readEvents(f.ledger), head);
  assert.match(f.run("--help"), /--add key:value replaces/);
  assert.match(
    f.run("--help"),
    /Older versions cannot replay attribute tag history/,
  );
  assert.match(f.run(...worker, "--help"), /--tag\s+matches one complete tag/);
});

test("AC-2/3/5/6/8/9: exact scopes, counts and tag edits follow the committed delta", async (t) => {
  const f = await fixture(t);
  const a = await f.add("A", {
    tags: ["domain", "domain:ipab"],
    priority: "high",
    workspace: { mode: "dir", path: f.repoA },
  });
  const b = await f.add("B", {
    tags: ["domain:ipab"],
    priority: "high",
    workspace: { mode: "dir", path: f.repoB },
  });
  const c = await f.add("C", {
    tags: ["domain:silvermoon"],
    workspace: { mode: "dir", path: f.repoA },
  });
  const d = await f.add("D", { tags: ["domain"] });
  await f.add("E", { tags: ["domain:ipab-extra"] });
  const head = await f.add("F", {
    tags: ["domain:ipab"],
    workspace: { mode: "dir", path: f.repoA },
  });
  const edit = (task, ...args) => f.cli("tag-task", "--task", task.id, ...args);
  const wait = (task, tag, seq, ...rest) =>
    f.cli(
      "wait-event",
      "--adapter",
      "copilot",
      "--tag",
      tag,
      "--task",
      task.id,
      "--workspace",
      f.repoA,
      "--on",
      "task-change",
      "--after-seq",
      String(seq),
      "--timeout-ms",
      "5",
      ...rest,
    );
  const counts = () =>
    Object.fromEntries(
      f.cli("list-tags").tags.map(({ tag, count }) => [tag, count]),
    );
  const views = [["list-tasks"], ["show-status", "--adapter", "copilot"]];
  for (const command of views) {
    assert.deepEqual(ids(f.cli(...command, "--tag", " Domain:IPAB ")), [
      a.id,
      b.id,
      head.id,
    ]);
    assert.deepEqual(
      ids(
        f.cli(
          ...command,
          "--tag",
          "domain:ipab",
          "--workspace",
          f.repoA,
          "--priority",
          "high",
        ),
      ),
      [a.id],
    );
    assert.deepEqual(ids(f.cli(...command, "--tag", "domain")), [a.id, d.id]);
  }
  assert.match(f.run("list-tags"), /^domain:ipab: 3$/m);
  const set = edit(
    a,
    "--add",
    "Domain:Silvermoon",
    "--add",
    "domain:silvermoon",
  );
  assert.deepEqual(set, {
    ok: true,
    taskId: a.id,
    changed: true,
    seq: head.seq + 1,
    tags: ["domain", "domain:silvermoon"],
  });
  assert.deepEqual(readEvents(f.ledger).at(-1).payload, {
    taskId: a.id,
    add: ["domain:silvermoon"],
    remove: ["domain:ipab"],
  });
  assert.deepEqual(wait(a, "domain:ipab", head.seq).tasks, [
    { id: a.id, inScope: false, changes: ["left"], lastChangeSeq: set.seq },
  ]);
  const [entered] = wait(a, "domain:silvermoon", head.seq).tasks;
  assert.deepEqual(
    [entered.inScope, entered.changes, entered.lastChangeSeq],
    [true, ["entered"], set.seq],
  );
  assert.equal(wait(b, "domain:ipab", head.seq).outcome, "timeout");
  assert.ok(
    !wait(a, "domain", head.seq).tasks.some(
      ({ changes }) => changes.includes("left") || changes.includes("entered"),
    ),
  );
  for (const command of views) {
    assert.deepEqual(ids(f.cli(...command, "--tag", "domain:ipab")), [
      b.id,
      head.id,
    ]);
    assert.deepEqual(ids(f.cli(...command, "--tag", "domain:silvermoon")), [
      a.id,
      c.id,
    ]);
  }
  assert.deepEqual(counts(), {
    domain: 2,
    "domain:ipab": 2,
    "domain:ipab-extra": 1,
    "domain:silvermoon": 2,
  });
  const unchanged = (...args) => {
    const before = loadLedgerState(f.ledger);
    assert.deepEqual(edit(a, ...args), {
      ok: true,
      taskId: a.id,
      tags: before.tasks.get(a.id).tags,
      changed: false,
      seq: null,
    });
    const after = loadLedgerState(f.ledger);
    assert.equal(after.latestSeq, before.latestSeq);
    assert.equal(
      after.tasks.get(a.id).updatedAt,
      before.tasks.get(a.id).updatedAt,
    );
  };
  unchanged("--add", "domain:silvermoon");
  unchanged("--remove", "domain:ipab", "--remove", "domain:other");
  const clear = edit(a, "--add", " Domain: ", "--add", "domain:");
  assert.deepEqual(clear.tags, ["domain"]);
  assert.deepEqual(readEvents(f.ledger).at(-1).payload, {
    taskId: a.id,
    add: [],
    remove: ["domain:silvermoon"],
  });
  assert.deepEqual(wait(a, "domain:silvermoon", set.seq).tasks, [
    { id: a.id, inScope: false, changes: ["left"], lastChangeSeq: clear.seq },
  ]);
  assert.equal(wait(a, "domain:silvermoon", clear.seq).outcome, "timeout");
  assert.equal(counts()["domain:silvermoon"], 1);
  for (const flag of ["--add", "--remove"]) unchanged(flag, "domain:");
  unchanged("--remove", "domain:silvermoon");
  for (const conditions of [
    ["domain:ipab", "Domain:Other"],
    ["domain:miss", "domain:"],
    ["domain:", "domain:miss"],
  ]) {
    edit(a, "--add", "domain:other", "--remove", "domain");
    const result = edit(
      a,
      "--add",
      "domain",
      ...conditions.flatMap((tag) => ["--remove", tag]),
    );
    assert.deepEqual(result.tags, ["domain"]);
    assert.deepEqual(readEvents(f.ledger).at(-1).payload, {
      taskId: a.id,
      add: ["domain"],
      remove: ["domain:other"],
    });
  }
  edit(b, "--remove", "domain:ipab");
  edit(head, "--remove", "domain:");
  assert.equal(counts()["domain:ipab"], undefined);
});

test(
  "AC-1/4/5: Windows PowerShell passes repeated tags and quoted clears to the built CLI",
  { skip: process.platform !== "win32" },
  async (t) => {
    const f = await fixture(t);
    const run = (command, args) =>
      f.powerShell("powershell.exe", args, command);
    const ok = (command, args) => {
      const result = run(command, args);
      assert.equal(result.status, 0, result.stderr);
      return JSON.parse(result.stdout);
    };
    const { id } = ok(
      "create-task",
      "--title Classify --tags domain --tags ' Domain:IPAB ' --tags domain:ipab",
    );
    const tag = `tag-task --task ${id}`;
    assert.deepEqual(ok(tag, "--add domain:silvermoon").tags, [
      "domain",
      "domain:silvermoon",
    ]);
    const head = readEvents(f.ledger);
    for (const args of [
      "--add area:cli --add domain:ipab --remove domain:",
      "--add area:cli --add 'domain: ipab'",
    ]) {
      const bad = run(tag, args);
      assert.equal(bad.status, 1, bad.stderr);
      assert.match(bad.stderr, /--add/);
    }
    assert.deepEqual(readEvents(f.ledger), head);
    assert.deepEqual(ok(tag, "--add ' Domain: '").tags, ["domain"]);
    assert.equal(ok(tag, "--remove domain:").changed, false);
  },
);

test("AC-3: concurrent CLI writers resolve attribute edits against the latest committed task", async (t) => {
  const f = await fixture(t);
  const { id, seq } = await f.add("Race", { tags: ["domain:old"] });
  const edit = (...args) => f.asynchronous("tag-task", "--task", id, ...args);
  const updates = await Promise.all([
    edit("--add", "domain:a"),
    edit("--add", "domain:b"),
  ]);
  updates.sort((a, b) => a.seq - b.seq);
  const last = updates.at(-1).tags[0];
  assert.deepEqual(
    updates.map(({ seq: change }) => change),
    [seq + 1, seq + 2],
  );
  const [first, second] = readEvents(f.ledger).slice(seq);
  assert.deepEqual(first.payload.remove, ["domain:old"]);
  assert.deepEqual(second.payload.remove, first.payload.add);
  const [set, remove] = await Promise.all([
    edit("--add", "domain:new"),
    edit("--remove", last),
  ]);
  assert.deepEqual(f.cli("show-task", "--task", id).task.tags, ["domain:new"]);
  assert.deepEqual(set.tags, ["domain:new"]);
  const tail = readEvents(f.ledger).slice(seq + 2);
  if (remove.changed) {
    assert.equal(remove.seq, set.seq - 1);
    assert.deepEqual(
      tail.map(({ payload }) => payload),
      [
        { taskId: id, add: [], remove: [last] },
        { taskId: id, add: ["domain:new"], remove: [] },
      ],
    );
  } else {
    assert.equal(remove.seq, null);
    assert.deepEqual(
      tail.map(({ payload }) => payload),
      [{ taskId: id, add: ["domain:new"], remove: [last] }],
    );
  }
});

test("TP-B01–B06, D01: built CLI writes, replays and filters priority without changing global planning", async (t) => {
  const f = await fixture(t);
  const old = await f.add("Legacy task");
  const oldLine = readFileSync(getCurrentSegmentPath(f.ledger), "utf8")
    .split("\n")
    .find((line) => line.includes('"type":"task.created"'));
  assert.equal(Object.hasOwn(JSON.parse(oldLine).payload, "priority"), false);

  const checkViews = (priority) => {
    for (const command of [
      ["list-tasks"],
      ["show-task", "--task", old.id],
      ["show-status", "--adapter", "copilot"],
    ]) {
      const result = f.cli(...command);
      assert.equal(
        (result.task ?? result.tasks.find(({ id }) => id === old.id)).priority,
        priority,
      );
      if (command[0] !== "show-task") {
        assert.ok(
          f
            .run(...command)
            .includes(`#${old.id} Legacy task (backlog; ${priority})`),
        );
      }
    }
  };
  checkViews("normal");
  assert.equal(f.worker("show-task", "--task", old.id).task.priority, "normal");
  const changed = f.cli(
    "set-task-priority",
    "--task",
    old.id,
    "--priority",
    "high",
  );
  assert.deepEqual(changed, {
    ok: true,
    taskId: old.id,
    priority: "high",
    changed: true,
    seq: old.seq + 1,
  });
  checkViews("high");
  const event = readEvents(f.ledger).at(-1);
  assert.equal(event.type, "task.priority.set");
  assert.deepEqual(event.payload, { taskId: old.id, priority: "high" });
  assert.ok(
    readdirSync(getEventsDir(f.ledger))
      .filter((name) => name.endsWith(".jsonl"))
      .some((name) =>
        readFileSync(join(getEventsDir(f.ledger), name), "utf8")
          .split("\n")
          .includes(oldLine),
      ),
  );
  assert.match(
    f.run("set-task-priority", "--task", old.id, "--priority", "high"),
    /priority high \(unchanged, seq=null\)/,
  );

  const created = f.cli(
    "create-task",
    "--title",
    "解锁构建",
    "--priority",
    "high",
    "--tags",
    "api",
    "--tags",
    "docs",
  );
  assert.equal(created.priority, "high");
  assert.deepEqual(f.cli("show-task", "--task", created.id).task.tags, [
    "api",
    "docs",
  ]);
  assert.match(
    f.run("set-task-priority", "--task", created.id, "--priority", "urgent"),
    /priority urgent \(changed, seq=\d+\)/,
  );
  assert.deepEqual(ids(f.cli("list-tasks", "--priority", "urgent")), [
    created.id,
  ]);
  assert.deepEqual(
    ids(f.cli("show-status", "--adapter", "copilot", "--priority", "urgent")),
    [created.id],
  );
  assert.match(f.run("--help"), /urgent > high > normal > low/);

  await f.setupModel();
  const child = await f.add("Matching", {
    priority: "high",
    kind: "bug",
    relatedTo: [old.id],
    tags: ["api"],
    workspace: { mode: "dir", path: f.repoA },
    towerJson: tower(),
    activate: true,
  });
  const done = await f.add("Completed", {
    priority: "high",
    kind: "bug",
    relatedTo: [old.id],
    tags: ["api"],
    workspace: { mode: "dir", path: f.repoA },
    towerJson: tower(),
    activate: true,
  });
  const fromDir = join(f.root, "done");
  mkdirSync(fromDir);
  writeFileSync(join(fromDir, "index.md"), "# Done\n");
  await proposeStage({
    ledgerDir: f.ledger,
    taskId: done.id,
    stageId: "work",
    role: "pm",
    fromDir,
  });
  const urgent = await f.add("Outside scope", {
    priority: "urgent",
    towerJson: tower(),
    activate: true,
  });
  const gated = await f.add("Outside gate scope", {
    priority: "urgent",
    towerJson: tower({ approvers: ["user"] }),
    activate: true,
  });
  await proposeStage({
    ledgerDir: f.ledger,
    taskId: gated.id,
    stageId: "work",
    role: "pm",
    fromDir,
  });
  await closeTask({
    ledgerDir: f.ledger,
    taskId: created.id,
    resolution: "obsolete",
    reason: "Example complete",
  });

  const scope = ["--priority", "high", "--tag", "api", "--workspace", f.repoA];
  assert.deepEqual(
    ids(
      f.cli(
        "list-tasks",
        ...scope,
        "--kind",
        "bug",
        "--status",
        "active",
        "--incomplete",
      ),
    ),
    [child.id],
  );
  assert.deepEqual(ids(f.cli("list-tasks", ...scope, "--incomplete")), [
    child.id,
  ]);
  assert.deepEqual(
    ids(f.cli("list-tasks", "--priority", "urgent", "--status", "closed")),
    [created.id],
  );
  assert.deepEqual(
    ids(f.cli("show-status", "--adapter", "copilot", ...scope)),
    [child.id, done.id],
  );
  assert.deepEqual(ids(f.worker("list-tasks", "--priority", "high")), [
    old.id,
    child.id,
    done.id,
  ]);
  const nextIds = (next) => next.parallelizable.map(({ taskId }) => taskId);
  const state = loadLedgerState(f.ledger);
  const planned = () =>
    computeNextAction(loadLedgerState(f.ledger), {
      ledgerDir: f.ledger,
      skillRoot: repo,
      adapter: "copilot",
    });
  const allIds = [...state.tasks.keys()];
  assert.deepEqual(ids(f.cli("list-tasks")), allIds);
  assert.deepEqual(ids(f.cli("show-status", "--adapter", "copilot")), allIds);
  const scoped = f.cli(
    "show-status",
    "--adapter",
    "copilot",
    "--priority",
    "high",
  );
  assert.deepEqual(nextIds(scoped.nextAction), [child.id]);
  assert.deepEqual(scoped.nextAction.needUserItems, []);
  const globalPlan = await planned();
  assert.deepEqual(nextIds(globalPlan), [urgent.id, child.id]);
  assert.ok(globalPlan.needUserItems.some(({ taskId }) => taskId === gated.id));
  const empty = f.cli(
    "show-status",
    "--adapter",
    "copilot",
    "--priority",
    "low",
  );
  assert.deepEqual(empty.tasks, []);
  assert.deepEqual(empty.taskCounts, {
    total: 0,
    backlog: 0,
    active: 0,
    completed: 0,
    closed: 0,
  });
  assert.equal(empty.nextAction.kind, "empty");
  assert.deepEqual(f.cli("list-tasks", "--priority", "low").tasks, []);
  await pauseRunner({ ledgerDir: f.ledger, reason: "Priority status scope" });
  assert.equal(
    f.cli("show-status", "--adapter", "copilot", "--priority", "low")
      .projectBlocker.kind,
    "paused",
  );
  const seq = loadLedgerState(f.ledger).latestSeq;
  const denied = (args, code, message) => {
    const result = f.raw(...args, "--json");
    assert.ifError(result.error);
    assert.notEqual(result.status, 0, result.stdout);
    const error = JSON.parse(result.stderr);
    assert.equal(error.code, code);
    assert.match(error.error, message);
  };
  const set = ["set-task-priority", "--task", old.id];
  denied(
    ["set-task-priority", "--priority", "high"],
    "INVALID_ARGUMENT",
    /--task/,
  );
  denied(set, "INVALID_ARGUMENT", /urgent, high, normal, low/);
  denied([...set, "--priority"], "ERROR", /requires a value/);
  for (const args of [
    set,
    ["create-task", "--title", "Duplicate priority", "--tags", "api"],
    ["list-tasks"],
    ["show-status", "--adapter", "copilot"],
  ]) {
    denied(
      [...args, "--priority", "high", "--priority", "low"],
      "ERROR",
      /more than once/,
    );
  }
  denied(
    [...set, "--priority", " "],
    "INVALID_ARGUMENT",
    /urgent, high, normal, low/,
  );
  denied(
    [...set, "--priority", "HIGH"],
    "INVALID_ARGUMENT",
    /urgent, high, normal, low/,
  );
  denied(
    ["create-task", "--title", "Invalid", "--priority", "HIGH"],
    "INVALID_ARGUMENT",
    /urgent, high, normal, low/,
  );
  for (const [task, priority, code, message] of [
    ["999", "high", "TASK_NOT_FOUND", /999/],
    [done.id, "high", "INVALID_STATE", /completed/],
    [created.id, "urgent", "INVALID_STATE", /closed/],
  ])
    denied(
      ["set-task-priority", "--task", task, "--priority", priority],
      code,
      message,
    );
  denied(
    ["worker", "--as", "dev", ...set, "--priority", "low"],
    "ERROR",
    /Unknown worker command/,
  );
  denied(
    [
      "worker",
      "--as",
      "dev",
      "create-task",
      "--title",
      "Forbidden",
      "--priority",
      "high",
    ],
    "FORBIDDEN",
    /Master/,
  );
  denied(
    ["wait-event", "--priority", "high"],
    "INVALID_ARGUMENT",
    /Invalid wait-event arguments/,
  );
  assert.equal(loadLedgerState(f.ledger).latestSeq, seq);

  const emptyLedger = join(f.root, "empty");
  await initProject({
    ledgerDir: emptyLedger,
    slug: "empty",
    goal: "Validate filters",
  });
  for (const args of [
    ["list-tasks"],
    ["show-status", "--adapter", "copilot"],
  ]) {
    const result = spawnSync(
      process.execPath,
      [
        bin,
        ...args,
        "--ledger",
        emptyLedger,
        "--priority",
        "unknown",
        "--json",
      ],
      {
        encoding: "utf8",
        env: cliEnv(),
        timeout: 15_000,
      },
    );
    assert.ifError(result.error);
    assert.notEqual(result.status, 0);
    assert.equal(JSON.parse(result.stderr).code, "INVALID_ARGUMENT");
  }
});

test("Scoped waits match independent filters and their intersection, including scope entry and exit", async (t) => {
  const f = await fixture(t);
  const head = () => loadLedgerState(f.ledger).latestSeq;
  const start = head();
  const a = await f.add("Source root", {
    tags: ["api"],
    workspace: { mode: "git-worktree", path: f.repoA },
  });
  const b = await f.add("Tag only", {
    tags: ["api"],
    workspace: { mode: "dir", path: f.repoB },
  });
  const c = await f.add("Path only", {
    tags: ["api-v2"],
    workspace: { mode: "dir", path: f.repoA },
  });
  const wait = (seq, ...args) =>
    f.cli(
      "wait-event",
      "--after-seq",
      String(seq),
      "--timeout-ms",
      "5",
      ...args,
    );
  const caseVariant = join(f.root, "repo-a");
  const alias = join(f.root, "alias");
  symlinkSync(
    f.repoA,
    alias,
    process.platform === "win32" ? "junction" : "dir",
  );
  for (const [filters, expected] of [
    [
      ["--tag", " API "],
      [a.id, b.id],
    ],
    [
      ["--workspace", "."],
      [a.id, c.id],
    ],
    [["--task", b.id], [b.id]],
    [
      ["--workspace", caseVariant],
      process.platform === "win32" ? [a.id, c.id] : [],
    ],
    [["--workspace", ".", "--tag", "api"], [a.id]],
    [["--workspace", ".", "--tag", "api", "--task", a.id], [a.id]],
    [["--workspace", ".", "--tag", "api", "--task", b.id], []],
    [["--workspace", ".", "--tag", "api", "--task", c.id], []],
    [["--workspace", f.repoB, "--task", a.id], []],
    [["--workspace", alias], []],
    [["--workspace", join(f.ledger, "tasks", a.id, ".worktree")], []],
    [["--task", "999"], []],
  ]) {
    const result = wait(start, ...filters);
    assert.deepEqual(ids(result), expected, filters.join(" "));
    assert.equal(result.outcome, expected.length ? "matched" : "timeout");
    assert.equal(result.latestSeq, head());
  }
  const cursor = head();
  f.cli("tag-task", "--task", a.id, "--remove", "api");
  f.cli("tag-task", "--task", a.id, "--add", "api");
  const reentered = wait(cursor, "--tag", "api");
  assert.deepEqual(reentered.tasks[0].changes, ["left", "entered"]);
  assert.equal(reentered.tasks[0].status, "backlog");
  const left = f.cli("tag-task", "--task", a.id, "--remove", "api").seq;
  f.cli(
    "close-task",
    "--task",
    a.id,
    "--resolution",
    "obsolete",
    "--reason",
    makeText(f, "close.txt", "No longer needed."),
  );
  assert.deepEqual(wait(reentered.latestSeq, "--tag", "api").tasks, [
    { id: a.id, inScope: false, changes: ["left"], lastChangeSeq: left },
  ]);
  assert.equal(
    wait(left, "--tag", "api", "--on", "task-terminal").outcome,
    "timeout",
  );
});

function makeText(f, name, text) {
  const path = join(f.root, name);
  writeFileSync(path, `${text}\n`);
  return path;
}

function makeProposal(f) {
  const fromDir = join(f.root, "submission");
  mkdirSync(fromDir);
  writeFileSync(join(fromDir, "index.md"), "# Test proposal\n");
  return (taskId, stageId = "work") =>
    proposeStage({ ledgerDir: f.ledger, taskId, stageId, fromDir, role: "pm" });
}

test("Semantic wait aggregates the full cursor batch and follows the documented approval and launch loop", async (t) => {
  const f = await fixture(t);
  await f.setupModel();
  const home = join(f.root, "home");
  writeFileSync(
    join(home, "config.json"),
    JSON.stringify({
      dataDir: "../data",
      adapters: { mock: { executable: process.execPath, args: ["--version"] } },
    }),
  );
  const workspace = { mode: "dir", path: f.repoA };
  const gate = await f.add("Gate", {
    workspace,
    tags: ["api"],
    activate: true,
    towerJson: tower({ id: "requirements", approvers: ["user", "arch"] }),
  });
  const complete = await f.add("Complete", {
    workspace,
    tags: ["api"],
    activate: true,
    towerJson: tower(),
  });
  const noise = await f.add("Noise");
  const cursor = loadLedgerState(f.ledger).latestSeq;
  f.cli("tag-task", "--task", noise.id, "--add", "unrelated");
  const propose = makeProposal(f);
  const proposal = await propose(gate.id, "requirements");
  const terminal = await propose(complete.id);
  const wait = (...args) =>
    f.cli(
      "wait-event",
      "--project",
      "demo",
      "--workspace",
      ".",
      "--tag",
      "api",
      "--on",
      " task-terminal ",
      "--on=NEED-USER",
      "--on",
      "need-user",
      "--timeout-ms",
      "10",
      ...args,
    );
  const batch = wait("--after-seq", String(cursor));
  assert.ok(
    readdirSync(join(f.ledger, "events")).some((file) => {
      const sealed = /^\d+-(\d+)\.jsonl$/.exec(file);
      return (
        sealed &&
        Number(sealed[1]) > cursor &&
        Number(sealed[1]) < batch.latestSeq
      );
    }),
    "the cursor batch is exercised against segmented ledger storage",
  );
  assert.equal(batch.latestSeq, terminal.proposalId);
  assert.deepEqual(batch.reasons, ["need-user", "task-terminal"]);
  if (process.platform === "win32") {
    for (const shell of ["powershell.exe", "pwsh.exe"]) {
      await t.test(`${shell} script shim accepts repeated --on`, (subtest) => {
        const good = f.powerShell(
          shell,
          `--on need-user --on task-terminal --on runner-stopped --after-seq ${cursor} --timeout-ms 100`,
        );
        if (good.error?.code === "ENOENT") {
          assert.equal(shell, "pwsh.exe");
          subtest.skip("PowerShell 7 is not installed");
          return;
        }
        assert.ifError(good.error);
        assert.equal(good.status, 0, good.stderr);
        assert.deepEqual(JSON.parse(good.stdout).reasons, batch.reasons);
        for (const value of [
          "need-user,task-terminal,runner-stopped",
          "'need-user,task-terminal,runner-stopped'",
        ]) {
          const bad = f.powerShell(shell, `--on ${value} --timeout-ms 100`);
          assert.ifError(bad.error);
          assert.equal(bad.status, 1, bad.stderr);
          assert.equal(bad.stdout, "");
          assert.match(bad.stderr, /Repeat (?:the option \(--on\)|--on)/);
        }
      });
    }
  }
  assert.deepEqual(ids(batch), [gate.id, complete.id]);
  const completedState = loadLedgerState(f.ledger);
  assert.deepEqual(batch.tasks[1], {
    id: complete.id,
    inScope: true,
    status: "completed",
    stageId: null,
    stageStatus: null,
    basisCid: stageBasis(
      completedState._raw,
      completedState.tasks.get(complete.id),
      0,
    ),
    mechanical: { state: "unconfigured", attemptSeq: null },
    proposalSource: "llm",
    changes: [],
    lastChangeSeq: null,
    terminalSeq: terminal.proposalId,
    terminalStatus: "completed",
  });
  assert.deepEqual(batch.gates, [
    {
      taskId: gate.id,
      reason: "user-approval",
      stageId: "requirements",
      proposalId: proposal.proposalId,
      role: "user",
      harness: null,
    },
  ]);
  assert.deepEqual(wait().gates, batch.gates);
  assert.equal(wait("--after-seq", String(batch.latestSeq)).outcome, "timeout");

  const scope = [
    "--project",
    "demo",
    "--adapter",
    "mock",
    "--tag",
    "api",
    "--workspace",
    ".",
  ];
  assert.deepEqual(ids(f.cli("show-status", ...scope)), [gate.id, complete.id]);
  const listen = (...args) =>
    f.cli(
      "wait-event",
      ...scope,
      "--task",
      gate.id,
      "--on",
      "need-user",
      "--on",
      "task-change",
      "--on",
      "task-terminal",
      "--on",
      "runner-stopped",
      "--timeout-ms",
      "10",
      ...args,
    );
  assert.equal(
    listen().gates.find((item) => item.role === "user").proposalId,
    proposal.proposalId,
  );
  const review = await approveStage({
    ledgerDir: f.ledger,
    taskId: gate.id,
    stageId: "requirements",
    proposalId: proposal.proposalId,
    approver: "arch",
    actor: "arch",
  });
  const partial = listen("--after-seq", String(batch.latestSeq));
  assert.deepEqual(partial.reasons, ["task-change"]);
  assert.deepEqual(partial.tasks[0].changes, ["stage"]);
  assert.equal(partial.tasks[0].stageStatus, "proposed");
  assert.equal(partial.latestSeq, review.seq);
  const approved = f.cli(
    "approve-stage",
    "--project",
    "demo",
    "--task",
    gate.id,
    "--stage",
    "requirements",
    "--proposal",
    String(proposal.proposalId),
    "--confirmation",
    makeText(f, "confirmation.txt", "Confirmed by the test operator."),
  );
  assert.equal(
    f.cli("run", "--project", "demo", "--adapter", "mock", "--if-not-running")
      .outcome,
    "started",
  );
  const continued = listen("--after-seq", String(partial.latestSeq));
  assert.deepEqual(continued.reasons, ["task-change", "task-terminal"]);
  assert.equal(continued.tasks[0].terminalStatus, "completed");
  assert.equal(continued.latestSeq, approved.seq);
  assert.deepEqual(wait("--after-seq", String(cursor)).gates, []);
});

test("Gate projection distinguishes auto waits, rejection history and model bindings without exposing dispatch inputs", async (t) => {
  const f = await fixture(t);
  await f.setupModel();
  const parent = await f.add("Parent", {
    activate: true,
    towerJson: tower(),
    tags: ["api"],
  });
  const child = await f.add("Prerequisite");
  f.cli(
    "set-task-deps",
    "--task",
    parent.id,
    "--at",
    "work",
    "--add",
    child.id,
  );
  const missing = await f.add("Missing model", {
    activate: true,
    towerJson: tower({ proposer: "dev" }),
    tags: ["api"],
  });
  const other = await f.add("Other", { activate: true, towerJson: tower() });
  const rejected = await f.add("Review", {
    activate: true,
    towerJson: tower({ approvers: ["arch"] }),
    tags: ["api"],
  });
  const propose = makeProposal(f);
  for (let i = 0; i < 3; i++) {
    const proposal = await propose(rejected.id);
    const reason = makeText(f, `reject-${i}.txt`, "Needs work.");
    f.cli(
      "worker",
      "--as",
      "arch",
      "reject-stage",
      "--task",
      rejected.id,
      "--stage",
      "work",
      "--proposal",
      String(proposal.proposalId),
      "--reason",
      reason,
      "--manual",
    );
  }
  const wait = (...args) =>
    f.cli(
      "wait-event",
      "--tag",
      "api",
      "--on",
      "need-user",
      "--timeout-ms",
      "5",
      ...args,
    );
  const gates = wait("--adapter", "copilot");
  assert.deepEqual(ids(gates), [missing.id, rejected.id]);
  assert.deepEqual(
    gates.gates.map((item) => item.reason),
    ["missing-role-model", "max-rejections"],
  );
  assert.equal(gates.gates[1].rejectionCount, 3);
  assert.deepEqual(ids(wait()), [rejected.id]);
  assert.equal(
    f.cli("next-action", "--adapter", "copilot").parallelizable[0].taskId,
    other.id,
  );
  f.cli("tag-task", "--task", parent.id, "--remove", "api");
  f.cli("tag-task", "--task", parent.id, "--add", "api");
  assert.deepEqual(
    ids(wait("--adapter", "copilot", "--after-seq", String(gates.latestSeq))),
    [],
  );
  await pauseRunner({ ledgerDir: f.ledger, reason: "Operator pause" });
  assert.deepEqual(ids(wait("--adapter", "copilot")), [
    missing.id,
    rejected.id,
  ]);
  assert.equal(child.status, "backlog");
});

test("Terminal wait keeps a completed transition even if reopened in the same batch, and detects closure", async (t) => {
  const f = await fixture(t);
  await f.setupModel();
  const completed = await f.add("Reopened", {
    activate: true,
    tags: ["api"],
    towerJson: {
      stages: [
        ...tower().stages,
        ...tower({ id: "later", deliverable: "later", skipped: true }).stages,
      ],
    },
  });
  const closed = await f.add("Closed", { tags: ["api"] });
  const cursor = loadLedgerState(f.ledger).latestSeq;
  const propose = makeProposal(f);
  const done = await propose(completed.id);
  await configureTower({
    ledgerDir: f.ledger,
    taskId: completed.id,
    enable: ["later"],
    reopen: true,
  });
  const closure = f.cli(
    "close-task",
    "--task",
    closed.id,
    "--resolution",
    "obsolete",
    "--reason",
    makeText(f, "close.txt", "No longer needed."),
  );
  const waits = f.cli(
    "wait-event",
    "--tag",
    "api",
    "--on",
    "task-terminal",
    "--after-seq",
    String(cursor),
    "--timeout-ms",
    "5",
  );
  assert.deepEqual(
    waits.tasks.map(({ status, terminalStatus, terminalSeq }) => [
      status,
      terminalStatus,
      terminalSeq,
    ]),
    [
      ["active", "completed", done.proposalId],
      ["closed", "closed", closure.seq],
    ],
  );
  const lateTag = await f.add("Already completed before joining scope", {
    activate: true,
    towerJson: tower(),
  });
  const oldCompletion = await propose(lateTag.id);
  f.cli("tag-task", "--task", lateTag.id, "--add", "api");
  assert.equal(
    f.cli(
      "wait-event",
      "--tag",
      "api",
      "--on",
      "task-terminal",
      "--after-seq",
      String(oldCompletion.proposalId),
      "--timeout-ms",
      "5",
    ).outcome,
    "timeout",
  );
});

test("Terminal tag edits reach CLI views and tag waits without a new terminal transition", async (t) => {
  const f = await fixture(t);
  await f.setupModel();
  const closed = await f.add("Closed", { tags: ["old"] });
  const completed = await f.add("Completed", {
    tags: ["old"],
    activate: true,
    towerJson: tower(),
  });
  await closeTask({
    ledgerDir: f.ledger,
    taskId: closed.id,
    resolution: `duplicate-to:${completed.id}`,
    reason: "Duplicate",
  });
  await makeProposal(f)(completed.id);
  const head = loadLedgerState(f.ledger).latestSeq;
  for (const { id } of [closed, completed]) {
    const args = [
      "tag-task",
      "--task",
      id,
      "--add",
      "archive",
      "--remove",
      "old",
    ];
    assert.notEqual(f.raw("worker", "--as", "dev", ...args).status, 0);
  }
  assert.equal(loadLedgerState(f.ledger).latestSeq, head);
  for (const [task, status] of [
    [closed, "closed"],
    [completed, "completed"],
  ]) {
    assert.deepEqual(
      f.cli(
        "tag-task",
        "--task",
        task.id,
        "--add",
        "archive",
        "--remove",
        "old",
      ).tags,
      ["archive"],
    );
    const { task: shown } = f.cli("show-task", "--task", task.id);
    assert.equal(shown.status, status);
    assert.deepEqual(shown.tags, ["archive"]);
  }
  assert.deepEqual(f.cli("list-tags").tags, [{ tag: "archive", count: 2 }]);
  const expected = [
    [closed.id, ["archive"]],
    [completed.id, ["archive"]],
  ];
  const pairs = ({ tasks }) => tasks.map(({ id, tags }) => [id, tags]).sort();
  for (const [command, ...flags] of [
    ["list-tasks"],
    ["show-status", "--adapter", "copilot"],
  ]) {
    assert.deepEqual(pairs(f.cli(command, ...flags)), expected);
    assert.deepEqual(pairs(f.cli(command, ...flags, "--tag", "old")), []);
    assert.deepEqual(
      pairs(f.cli(command, ...flags, "--tag", "archive")),
      expected,
    );
  }
  const wait = (tag, on) =>
    f.cli(
      "wait-event",
      "--tag",
      tag,
      "--on",
      on,
      "--after-seq",
      String(head),
      "--timeout-ms",
      "5",
    );
  assert.deepEqual(
    wait("old", "task-change")
      .tasks.map(({ id, changes }) => [id, changes])
      .sort(),
    [
      [closed.id, ["left"]],
      [completed.id, ["left"]],
    ],
  );
  const entered = wait("archive", "task-change");
  assert.deepEqual(
    entered.tasks.map(({ id, inScope, status, changes }) => [
      id,
      inScope,
      status,
      changes,
    ]),
    [
      [closed.id, true, "closed", ["entered"]],
      [completed.id, true, "completed", ["entered"]],
    ],
  );
  assert.equal(wait("archive", "task-terminal").outcome, "timeout");
});

test("Task-change observes indirect unblocking from an out-of-scope prerequisite", async (t) => {
  const f = await fixture(t);
  await f.setupModel();
  const parent = await f.add("Parent", { activate: true, towerJson: tower() });
  const child = await f.add("Prerequisite", {
    activate: true,
    towerJson: tower(),
  });
  const edge = f.cli(
    "set-task-deps",
    "--task",
    parent.id,
    "--at",
    "work",
    "--add",
    child.id,
  );
  await makeProposal(f)(child.id);
  const wait = f.cli(
    "wait-event",
    "--task",
    parent.id,
    "--after-seq",
    String(edge.seq),
    "--timeout-ms",
    "5",
  );
  assert.deepEqual(ids(wait), [parent.id]);
  assert.equal(
    wait.tasks[0].lastChangeSeq,
    loadLedgerState(f.ledger).latestSeq,
  );
  assert.equal(wait.tasks[0].status, "active");
  assert.deepEqual(wait.tasks[0].changes, ["wait"]);
});

test("Need-user cursor reports the same approval once when a dependency unlocks it", async (t) => {
  const f = await fixture(t);
  await f.setupModel();
  const propose = makeProposal(f);
  const review = await f.add("User review", {
    activate: true,
    towerJson: tower({ approvers: ["user"] }),
  });
  const { proposalId } = await propose(review.id);
  const wait = (taskId, afterSeq) =>
    waitForSelection(f.ledger, {
      taskId,
      focus: {},
      on: ["need-user"],
      afterSeq,
      timeoutMs: 30,
    });
  const edit = { ledgerDir: f.ledger, taskId: review.id };
  for (const release of ["clear", "complete", "close"]) {
    const prerequisite = await f.add(release, {
      activate: true,
      towerJson: tower(),
    });
    const cursor = loadLedgerState(f.ledger).latestSeq;
    const blocked = await setTaskDeps({ ...edit, add: [prerequisite.id] });
    assert.equal((await wait(review.id, cursor)).outcome, "timeout");
    assert.deepEqual(
      (await wait(review.id)).gates.map((gate) => [
        gate.reason,
        gate.proposalId,
        gate.actionable,
      ]),
      [["user-approval", proposalId, false]],
    );

    if (release === "clear") {
      await setTaskDeps({ ...edit, clear: true });
    } else if (release === "complete") {
      await propose(prerequisite.id);
    } else {
      await closeTask({
        ledgerDir: f.ledger,
        taskId: prerequisite.id,
        resolution: "obsolete",
        reason: "No longer needed.",
      });
    }
    const unlocked = await wait(review.id, blocked.seq);
    assert.equal(unlocked.outcome, "matched");
    assert.deepEqual(unlocked.reasons, ["need-user"]);
    assert.deepEqual(ids(unlocked), [review.id]);
    assert.deepEqual(
      unlocked.gates.map((gate) => [
        gate.reason,
        gate.proposalId,
        gate.actionable,
      ]),
      [["user-approval", proposalId, undefined]],
    );
    const unchanged = await setTaskDeps({ ...edit, clear: true });
    assert.equal(
      (await wait(review.id, unlocked.latestSeq)).outcome,
      "timeout",
    );
    if (release !== "clear") assert.ok(unchanged.seq > unlocked.latestSeq);
  }
  const pending = await f.add("Still pending");
  const blocked = await setTaskDeps({ ...edit, add: [pending.id] });
  await setTaskDeps({ ...edit, clear: true });
  await setTaskDeps({ ...edit, add: [pending.id] });
  assert.equal((await wait(review.id, blocked.seq)).outcome, "timeout");
});

test("Waits preserve legacy results and reject malformed semantic requests instead of returning timeout", async (t) => {
  const f = await fixture(t);
  const task = await f.add("Other scope");
  const wait = (...args) => f.cli("wait-event", "--timeout-ms", "5", ...args);
  assert.deepEqual(wait("--after-seq", String(task.seq - 1)), {
    ok: true,
    changed: true,
    latestSeq: task.seq,
  });
  assert.deepEqual(wait(), { ok: true, changed: false, latestSeq: task.seq });
  for (const args of [
    ["--on", "unknown"],
    ["--on", "need-user,"],
    ["--on", ""],
    ["--task", "01"],
    ["--tag", " "],
    ["--tag", "api", "--tag", "ui"],
    ["--workspace"],
    ["--workspace", "x", "--workspace", "y"],
    ["--adapter", "unregistered"],
    ["--adapter", "copilot", "--adapter", "copilot"],
    ...["-1", "1.5", "10ms", "9007199254740992", String(task.seq + 1)].map(
      (seq) => ["--after-seq", seq],
    ),
    ["--timeout-ms", "1.5"],
  ]) {
    const result = f.raw("wait-event", "--task", task.id, ...args, "--json");
    assert.equal(result.status, 1, args.join(" "));
    assert.equal(result.stdout, "");
    assert.equal(
      JSON.parse(result.stderr).code,
      args.includes("unregistered") ? "ADAPTER_NOT_FOUND" : "INVALID_ARGUMENT",
      result.stderr,
    );
  }
  const { parent, prefix } = guardProjectAccess(f.ledger);
  const maintenance = join(parent, `${prefix}maintenance`);
  mkdirSync(maintenance);
  try {
    const blocked = f.raw(
      "wait-event",
      "--on",
      "task-change",
      "--timeout-ms",
      "5",
      "--json",
    );
    assert.equal(blocked.status, 1);
    assert.equal(JSON.parse(blocked.stderr).code, "LOCK_BUSY");
  } finally {
    rmSync(maintenance, { recursive: true });
  }
  writeFileSync(join(f.ledger, "events", "current.jsonl"), "{corrupt}\n");
  const bad = f.raw(
    "wait-event",
    "--on",
    "task-change",
    "--timeout-ms",
    "5",
    "--json",
  );
  assert.equal(bad.status, 1);
  assert.equal(JSON.parse(bad.stderr).ok, false);
});

test("Runner-stopped is opt-in and project-wide, with no ledger writes or unsafe state transitions", async (t) => {
  const f = await fixture(t);
  const latestSeq = loadLedgerState(f.ledger).latestSeq;
  const lock = join(f.ledger, ".runner.lock");
  const { promise: held, resolve: ready } = Promise.withResolvers();
  const { promise: released, resolve: release } = Promise.withResolvers();
  const runner = withExclusiveLock(
    lock,
    () => {
      ready();
      return released;
    },
    {
      runnerInfo: { adapter: "mock", concurrency: 1 },
    },
  );
  const options = {
    on: ["runner-stopped"],
    focus: {},
    taskId: "999",
    timeoutMs: 500,
  };
  await held;
  try {
    const { promise: checked, resolve: firstScan } = Promise.withResolvers();
    const stop = waitForSelection(f.ledger, options, {
      watchEvents: () => {
        firstScan();
        throw new Error("No watcher in fixture");
      },
    });
    await checked;
    release();
    await runner;
    const observed = await stop;
    assert.equal(observed.latestSeq, latestSeq);
    assert.deepEqual(observed.reasons, ["runner-stopped"]);
    assert.equal(observed.runner.status, "stopped");
    assert.deepEqual(observed.tasks, []);
    assert.deepEqual(observed.gates, []);
  } finally {
    release();
    await runner;
  }
  for (const unsafe of [
    { paused: true, status: "running" },
    { status: "stale" },
    { status: "unknown" },
    { status: "running", diagnostic: "legacy-config-unavailable" },
  ]) {
    const samples = [{ status: "running" }, unsafe, { status: "stopped" }];
    const outcome = await waitForSelection(
      f.ledger,
      { ...options, timeoutMs: 10 },
      {
        sampleRunner: () => ({
          paused: false,
          diagnostic: null,
          ...(samples.shift() ?? { status: "stopped" }),
        }),
        watchEvents: () => {
          throw new Error("No watcher in fixture");
        },
      },
    );
    assert.equal(outcome.outcome, "timeout");
  }
  assert.equal(
    (await waitForSelection(f.ledger, { ...options, timeoutMs: 5 })).outcome,
    "timeout",
  );
  const samples = [{ status: "running" }, { status: "stopped" }];
  const notSelected = await waitForSelection(
    f.ledger,
    { ...options, on: ["task-change"], timeoutMs: 5 },
    {
      sampleRunner: () => ({
        paused: false,
        diagnostic: null,
        ...(samples.shift() ?? { status: "stopped" }),
      }),
    },
  );
  assert.equal(notSelected.outcome, "timeout");
});

test("Built CLI follows the Skill workflow, discovers counts and keeps Worker tagging backlog-only (B01/B02/B07/B08/B12/D01-D04)", async (t) => {
  const f = await fixture(t);
  const help = f.run("--help");
  const workerHelp = f.run("worker", "--help");
  for (const token of [
    "runner-status",
    "tag-task",
    "Master only; any task status, including completed and closed.",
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
    " API ",
    "--tags",
    "api",
    "--tags",
    "b-2",
    "--tags",
    "a.1",
  );
  const b = f.worker(
    "create-task",
    "--title",
    "Worker backlog",
    "--activate",
    "--tags",
    "API",
    "--tags",
    "api",
    "--tags",
    "b-2",
    "--tags",
    "a.1",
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

test("Master and Worker apply every repeatable list item to the ledger", async (t) => {
  const f = await fixture(t);
  const imported = f.cli(
    "import-preset",
    "--preset",
    "software-dev",
    "--rename",
    "bug=defect",
    "--rename",
    "feature=enhancement",
  );
  assert.deepEqual(
    imported.templateMappings.map(({ targetId }) => targetId).sort(),
    ["defect", "enhancement", "gated-development", "research"],
  );
  const first = await f.add("First", { tags: ["old", "stale"] });
  const second = await f.add("Second");
  assert.deepEqual(
    f.cli(
      "tag-task",
      "--task",
      first.id,
      "--add",
      "new",
      "--add",
      "api",
      "--remove",
      "old",
      "--remove",
      "stale",
    ).tags,
    ["api", "new"],
  );

  for (const create of [f.cli, f.worker]) {
    for (const links of [[first.id], [first.id, second.id]]) {
      const { id } = create(
        "create-task",
        "--title",
        "Links",
        "--tags",
        "docs",
        ...links.flatMap((id) => ["--depends-on", id, "--related", id]),
      );
      const task = loadLedgerState(f.ledger).tasks.get(id);
      assert.deepEqual(task.dependsOn, links);
      assert.deepEqual(task.relatedTo, links);
      assert.deepEqual(task.tags, ["docs"]);
    }
  }

  const task = await f.add("Tower", {
    towerJson: {
      stages: ["work", "a", "b", "c", "d"].map((id) => ({
        ...tower().stages[0],
        id,
        deliverable: id,
        skipped: id === "c" || id === "d",
      })),
    },
  });
  const target = ["--task", task.id];
  const stages = () =>
    loadLedgerState(f.ledger).tasks.get(task.id).tower.stages;
  const skipped = () =>
    stages()
      .filter((stage) => stage.skipped)
      .map((stage) => stage.stageId);
  f.cli(
    "configure-tower",
    ...target,
    "--skip",
    "a",
    "--skip",
    "b",
    "--enable",
    "c",
    "--enable",
    "d",
  );
  assert.deepEqual(skipped(), ["a", "b"]);
  f.worker("enable-stage", ...target, "--stage", "a", "--stage", "b");
  assert.deepEqual(skipped(), []);
  f.cli("configure-tower", ...target, "--skip", "c");
  f.cli("configure-tower", ...target, "--enable", "c");
  assert.deepEqual(skipped(), []);
  f.cli("configure-tower", ...target, "--skip", "d");
  f.worker("enable-stage", ...target, "--stage", "d");
  assert.deepEqual(skipped(), []);

  const work = [...target, "--stage", "work"];
  f.cli(
    "set-stage-approvers",
    ...work,
    "--approvers",
    "arch",
    "--approvers",
    "qa",
  );
  assert.deepEqual(stages()[0].approvers, ["arch", "qa"]);
  f.cli("set-stage-approvers", ...work, "--approvers", "user");
  assert.deepEqual(stages()[0].approvers, ["user"]);
  f.worker("add-approver", ...work, "--approver", "qa", "--approver", "arch");
  assert.deepEqual(stages()[0].approvers, ["user", "qa", "arch"]);
  const single = f.cli(
    "import-preset",
    "--preset",
    "software-dev",
    "--rename",
    "bug=issue",
  );
  assert.ok(
    single.templateMappings.some(({ targetId }) => targetId === "issue"),
  );
});

test("Every repeatable option rejects malformed and mixed values without appending events", async (t) => {
  const f = await fixture(t);
  await f.setupModel();
  const task = await f.add("Existing", {
    tags: ["api", "docs"],
    towerJson: tower(),
  });
  const target = ["--task", task.id];
  const worker = ["worker", "--as", "dev"];
  const create = ["create-task", "--title", "Must not create"];
  const towerOptions = ["configure-tower", ...target];
  const cases = [
    [["wait-event", "--timeout-ms", "1"], "--on", "need-user", "bad-event"],
    [["tag-task", ...target], "--add", "new", "bad/tag"],
    [["tag-task", ...target], "--remove", "api", "bad/tag"],
    [towerOptions, "--skip", "work", "unknown"],
    [towerOptions, "--enable", "work", "unknown"],
    [
      ["set-stage-approvers", ...target, "--stage", "work"],
      "--approvers",
      "arch",
      "unknown",
    ],
    [
      ["import-preset", "--preset", "software-dev"],
      "--rename",
      "bug=defect",
      "unknown=invalid",
    ],
    [[...worker, "enable-stage", ...target], "--stage", "work", "unknown"],
    [
      [...worker, "add-approver", ...target, "--stage", "work"],
      "--approver",
      "arch",
      "unknown",
    ],
    ...[create, [...worker, ...create]].flatMap((base) => [
      [base, "--tags", "api", "bad/tag"],
      [base, "--depends-on", task.id, "999"],
      [base, "--related", task.id, "999"],
    ]),
  ];
  const before = readEvents(f.ledger);
  for (const [command, key, valid, invalid] of cases) {
    for (const [tail, hint] of [
      [[key, `${valid},${valid}`], /Repeat/],
      [[key, `${valid},`], /Repeat/],
      [[key, valid, valid], /Repeat/],
      [[key, valid, key], /non-empty/],
      [[key, valid, `${key}=`], /non-empty/],
      [[key, valid, key, "   "], /non-empty/],
      [[key, valid, key, invalid], null],
    ]) {
      const result = f.raw(...command, ...tail, "--json");
      assert.ifError(result.error);
      assert.equal(result.status, 1, [...command, ...tail].join(" "));
      assert.equal(result.stdout, "");
      const { error } = JSON.parse(result.stderr);
      assert.ok(error.includes(key), error);
      if (hint) assert.match(error, hint);
    }
  }
  const conflict = f.raw(
    "import-preset",
    "--preset",
    "software-dev",
    "--rename",
    "bug=defect",
    "--rename",
    "bug=issue",
    "--json",
  );
  assert.equal(conflict.status, 1);
  assert.match(
    JSON.parse(conflict.stderr).error,
    /Conflicting --rename targets/,
  );
  assert.deepEqual(readEvents(f.ledger), before);
});

test("Preset renames reject duplicate final targets without importing anything", async (t) => {
  const f = await fixture(t);
  const before = readEvents(f.ledger);
  for (const [entity, first, second] of [
    ["template", "bug", "feature"],
    ["role", "arch", "qa"],
  ]) {
    for (const [target, flags] of [
      ["common", ["--rename", `${second}=common`]],
      [second, []],
    ]) {
      const out = f.raw(
        "import-preset",
        "--preset",
        "software-dev",
        "--rename",
        `${first}=${target}`,
        ...flags,
        "--json",
      );
      assert.ifError(out.error);
      assert.equal(out.status, 1, out.stdout);
      assert.equal(out.stdout, "");
      const { error } = JSON.parse(out.stderr);
      assert.match(error, /--rename/);
      assert.ok(error.includes(entity), error);
      for (const id of new Set([first, second, target])) {
        assert.ok(error.includes(`"${id}"`), error);
      }
      assert.deepEqual(readEvents(f.ledger), before);
    }
  }
});

test("Tower configuration rejects skip/enable overlap without changing stages or revision", async (t) => {
  const f = await fixture(t);
  await f.setupModel();
  const task = await f.add("Tower", {
    towerJson: {
      stages: ["work", "a", "b", "c", "d"].map((id) => ({
        ...tower().stages[0],
        id,
        deliverable: id,
        skipped: id === "b" || id === "d",
      })),
    },
  });
  const current = () => loadLedgerState(f.ledger).tasks.get(task.id);
  const before = current();
  const events = readEvents(f.ledger);
  for (const id of ["a", "b"]) {
    for (const extra of [[], ["--skip", "c", "--enable", "d"]]) {
      const out = f.raw(
        "configure-tower",
        "--task",
        task.id,
        "--skip",
        id,
        "--enable",
        id,
        ...extra,
        "--json",
      );
      assert.ifError(out.error);
      assert.equal(out.status, 1, out.stdout);
      assert.equal(out.stdout, "");
      const { error } = JSON.parse(out.stderr);
      assert.match(error, /--skip/);
      assert.match(error, /--enable/);
      assert.ok(error.includes(`"${id}"`), error);
      assert.deepEqual(readEvents(f.ledger), events);
      const after = current();
      assert.equal(after.towerRevision, before.towerRevision);
      assert.deepEqual(after.tower.stages, before.tower.stages);
    }
  }
});

test("Workspace matching uses source roots and platform case rules; view filters compose (C01-C04/C11)", async (t) => {
  const f = await fixture(t);
  const ws = (path, mode = "dir") => ({ path, mode });
  const a = await f.add("A", { workspace: ws(f.repoA), tags: ["api"] });
  const worktree = await f.add("Worktree", {
    workspace: ws(f.repoA, "git-worktree"),
    tags: ["api"],
    kind: "bug",
    relatedTo: [a.id],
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
  for (const command of ["list-tasks", "show-status"]) {
    const text = f.run(command, ...options);
    assert.match(text, new RegExp(`#${a.id} A `));
    assert.match(text, new RegExp(`#${worktree.id} Worktree `));
    assert.doesNotMatch(text, /Neighbor/);
  }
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
    towerJson: tower(),
    tags: ["api"],
    activate: true,
  });
  const child = await f.add("Child", {
    workspace: workspace(f.repoB),
    tags: ["ui", "count-all"],
  });
  const dependent = await f.add("Dependent", {
    workspace: workspace(f.repoA),
    towerJson: tower(),
    tags: ["deps"],
    activate: true,
  });
  const ready = await f.add("Ready", {
    workspace: workspace(f.repoB),
    towerJson: tower(),
    tags: ["api", "count-all"],
    activate: true,
  });
  f.cli("set-task-deps", "--task", dependent.id, "--add", child.id);
  f.cli(
    "set-task-deps",
    "--task",
    parent.id,
    "--at",
    "work",
    "--add",
    child.id,
  );
  f.cli("set-task-deps", "--task", first.id, "--add", child.id);
  f.cli("set-task-deps", "--task", first.id, "--remove", child.id);
  const full = overview();
  const global = full.nextAction;
  assert.equal(global.kind, "dispatch");
  assert.equal(global.needUserItems[0].reason, "user-approval");
  const next = f.cli("next-action", "--adapter", "copilot");
  assert.deepEqual(next.needUserItems, global.needUserItems);
  const blockIds = (blocks) =>
    blocks.map(({ taskId, incompleteDeps }) => [taskId, incompleteDeps]);
  const blocks = [
    [parent.id, []],
    [dependent.id, [child.id]],
  ];
  assert.deepEqual(blockIds(next.dependencyBlocks), blocks);
  assert.deepEqual(blockIds(global.dependencyBlocks), blocks);
  assert.deepEqual(
    blockIds(overview("--workspace", f.repoA).nextAction.dependencyBlocks),
    blocks,
  );
  assert.deepEqual(
    overview("--workspace", f.repoB).nextAction.dependencyBlocks,
    [],
  );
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

  assert.equal(filtered.nextAction.kind, "waiting");
  assert.deepEqual(filtered.nextAction.needUserItems, []);
  assert.equal(
    filtered.nextAction.dependencyBlocks[0].dependencies[0].taskId,
    child.id,
  );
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
  await withRegisteredDispatch(f.ledger, packet, (pre) =>
    propose(ready.id, pre),
  );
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
  f.cli("set-task-deps", "--task", dependent.id, "--clear");
  assert.equal(tagged("deps").nextAction.kind, "paused");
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

test("Master dependency updates accept repeated IDs, preserve unrelated fields, and reject malformed batches", async (t) => {
  const f = await fixture(t);
  await f.setupModel();
  const completed = await f.add("Already completed", {
    towerJson: tower(),
    activate: true,
  });
  await makeProposal(f)(completed.id);
  const closed = await f.add("Already closed");
  await closeTask({
    ledgerDir: f.ledger,
    taskId: closed.id,
    resolution: "obsolete",
    reason: "Test",
  });
  const source = await f.add("Backlog", {
    towerJson: tower(),
    relatedTo: [completed.id],
    workspace: { mode: "dir", path: f.repoA },
  });
  const child = await f.add("Prerequisite", { relatedTo: [source.id] });
  const initial = loadLedgerState(f.ledger).tasks.get(source.id);
  const command = ["set-task-deps", "--task", source.id];
  const edit = (...args) => f.cli(...command, ...args);
  for (const [args, expected] of [
    [["--help"], /set-task-deps/],
    [["set-task-deps", "--help"], /Repeat --add or --remove/],
  ]) {
    const help = spawnSync(process.execPath, [bin, ...args], {
      encoding: "utf8",
      env: cliEnv(),
    });
    assert.equal(help.status, 0, help.stderr);
    assert.match(help.stdout, expected);
  }
  const added = edit(
    "--project",
    "demo",
    "--add",
    completed.id,
    "--add",
    closed.id,
    "--add",
    completed.id,
  );
  assert.deepEqual(added, {
    ok: true,
    taskId: source.id,
    dependsOn: [completed.id, closed.id],
    dependencies: [completed.id, closed.id].map((taskId) => ({
      at: null,
      taskId,
      stageId: null,
    })),
    dispatchEpoch: initial.dispatchEpoch,
    changed: true,
    seq: loadLedgerState(f.ledger).latestSeq,
  });
  assert.match(
    f.run(...command, "--add", completed.id, "--remove", child.id),
    /no change; whole task waits for/,
  );
  assert.match(
    f.run(
      ...command,
      "--remove",
      completed.id,
      "--remove",
      closed.id,
      "--add",
      child.id,
    ),
    new RegExp(`dependencies updated; whole task waits for ${child.id}`),
  );
  assert.deepEqual(edit("--clear").dependsOn, []);
  assert.deepEqual(edit("--clear"), {
    ok: true,
    taskId: source.id,
    dependsOn: [],
    dependencies: [],
    dispatchEpoch: initial.dispatchEpoch,
    changed: false,
    seq: null,
  });
  const readyState = loadLedgerState(f.ledger);
  assert.deepEqual(readyState.tasks.get(source.id), {
    ...initial,
    updatedAt: readyState.tasks.get(source.id).updatedAt,
  });
  assert.deepEqual(readyState.tasks.get(child.id).relatedTo, [source.id]);

  const invalid = [
    [command, /requires --add/],
    [["set-task-deps", "--clear"], /requires --task/],
    [[...command, "extra", "--clear"], /positional/],
    [[...command, "--bogus", "--clear"], /--bogus/],
    [[...command, "--task", source.id, "--clear"], /--task.*more than once/],
    [[...command, "--add", child.id, "--add"], /--add.*task ID/],
    ...["", "0", "-1", "1.5", " 1", "1,2"].map((id) => [
      [...command, `--add=${id}`],
      /--add.*task ID/,
    ]),
    [[...command, "--remove", "1,2"], /--remove.*task ID/],
    [[...command, "--clear", "--clear"], /--clear/],
    [[...command, "--clear=false"], /--clear/],
    [[...command, "--clear", "--json=false"], /--json/],
    [[...command, "--clear", "--json"], /--json/],
    [
      [...command, "--add", child.id, "--remove", child.id],
      /Cannot add and remove/,
    ],
    [[...command, "--clear", "--add", child.id], /cannot be combined/],
    [[...command, "--clear", "--remove", child.id], /cannot be combined/],
    [["set-task-deps", "--task", "999", "--clear"], /Unknown task "999"/],
    [
      [...command, "--add", child.id, "--add", "999", "--add", closed.id],
      /Unknown dependency task "999"/,
    ],
    [[...command, "--remove", "999"], /Unknown dependency task "999"/],
    [
      [...command, "--add", source.id],
      new RegExp(`${source.id}:I -> ${source.id}:F -> .*${source.id}:I`),
    ],
    [["set-task-deps", "--task", completed.id, "--clear"], /completed/],
    [["set-task-deps", "--task", closed.id, "--clear"], /closed/],
    [
      ["worker", "--as", "dev", ...command, "--clear"],
      /Unknown worker command/i,
    ],
  ];
  for (const [args, message] of invalid) {
    const result = f.raw(...args, "--json");
    assert.ifError(result.error);
    assert.notEqual(result.status, 0, args.join(" "));
    const error = JSON.parse(result.stderr);
    assert.equal(error.ok, false);
    assert.match(error.error, message);
    const current = loadLedgerState(f.ledger);
    assert.equal(current.latestSeq, readyState.latestSeq);
    assert.deepEqual(current.tasks, readyState.tasks);
  }
  const created = f.cli(
    "create-task",
    "--title",
    "Repeated create-task dependencies",
    "--depends-on",
    completed.id,
    "--depends-on",
    closed.id,
  );
  assert.deepEqual(loadLedgerState(f.ledger).tasks.get(created.id).dependsOn, [
    completed.id,
    closed.id,
  ]);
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
