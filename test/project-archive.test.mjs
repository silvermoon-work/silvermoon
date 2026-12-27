import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmdirSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import {
  addDirective,
  createTask,
  closeTask,
  getCurrentSegmentPath,
  importPreset,
  initProject,
  isLedgerInitialized,
  loadLedgerState,
  pauseRunner,
  proposeStage,
  readEvents,
  resolveObject,
  retireDirective,
  setTaskDeps,
  transact,
  withOsMutex,
} from "../lib/core.mjs";
import { withProjectMaintenance } from "../src/project-maintenance.mjs";
import { cliEnv } from "./cli-env.mjs";
import {
  git,
  installFault,
  invoke,
  tempRoot,
  worktreeFixture,
} from "./storage-fixture.mjs";

const bin = fileURLToPath(new URL("../bin/silvermoon.mjs", import.meta.url));
const lockName = ".runner.lock";
const json = (call, args, options) => {
  const out = call([...args, "--json"], options);
  assert.ok(out.stdout, out.stderr || out.error?.message);
  return { exit: out.status, ...JSON.parse(out.stdout) };
};

async function fixture(t) {
  const root = tempRoot(t, "project-archive");
  const home = join(root, "home");
  const projects = join(root, "data", "projects");
  const ledger = join(projects, "demo");
  mkdirSync(home);
  const writeConfig = (changes = {}) =>
    writeFileSync(
      join(home, "config.json"),
      JSON.stringify({
        dataDir: "../data",
        archiveDir: "../cold",
        worktreeDir: "../trees",
        ...changes,
      }),
    );
  writeConfig();
  await initProject({
    ledgerDir: ledger,
    slug: "demo",
    goal: "Archive fixtures",
  });
  const call = (args, options) => invoke(home, args, { cwd: root, ...options });
  const archive = (args = [], options) =>
    json(call, ["archive-project", "--project", "demo", ...args], options);
  const restore = (path, args = [], options) =>
    json(call, ["restore-project", "--from", path, ...args], options);
  return {
    root,
    home,
    projects,
    ledger,
    writeConfig,
    call,
    archive,
    restore,
    cold: join(root, "cold"),
  };
}

function listFiles(dir) {
  return Object.fromEntries(
    readdirSync(dir)
      .sort()
      .map((name) => [name, readFileSync(join(dir, name)).toString("base64")]),
  );
}

function manifest(path) {
  const tar = gunzipSync(readFileSync(path));
  const size = Number.parseInt(tar.toString("ascii", 124, 135), 8);
  return JSON.parse(tar.toString("utf8", 512, 512 + size));
}

test("archive --keep-source and restore preserve dependency update events and their task references", async (t) => {
  const f = await fixture(t);
  const source = await createTask({ ledgerDir: f.ledger, title: "Source" });
  const dependency = await createTask({
    ledgerDir: f.ledger,
    title: "Dependency",
  });
  await setTaskDeps({
    ledgerDir: f.ledger,
    taskId: source.id,
    add: [dependency.id],
  });
  const before = readEvents(f.ledger);
  const archived = f.archive(["--keep-source"]);
  assert.equal(archived.exit, 0, JSON.stringify(archived));
  assert.equal(archived.sourceRemoved, false);
  assert.deepEqual(readEvents(f.ledger), before);
  const restored = f.restore(archived.archivePath, [
    "--slug",
    "dependency-restored",
  ]);
  assert.equal(restored.exit, 0, JSON.stringify(restored));
  assert.deepEqual(readEvents(restored.ledgerDir), before);
  assert.deepEqual(
    loadLedgerState(restored.ledgerDir).tasks.get(source.id).dependsOn,
    [dependency.id],
  );
});

test("legacy waits and accepted objects survive a restore, explicit cutover and second restore", async (t) => {
  const f = await fixture(t);
  await importPreset({
    ledgerDir: f.ledger,
    presetRef: fileURLToPath(
      new URL("../presets/software-dev", import.meta.url),
    ),
  });
  const stage = (id) => ({ id, proposer: "pm", approvers: [] });
  const parent = await createTask({
    ledgerDir: f.ledger,
    title: "Legacy acceptance",
    activate: true,
    towerJson: { stages: [stage("work"), stage("accept")] },
  });
  const child = await createTask({
    ledgerDir: f.ledger,
    title: "Blocking prerequisite",
  });
  const related = await createTask({
    ledgerDir: f.ledger,
    title: "Display-only relationship",
  });
  const fromDir = join(f.root, "evidence");
  mkdirSync(fromDir);
  writeFileSync(join(fromDir, "index.md"), "# Accepted evidence\n");
  const proposal = await proposeStage({
    ledgerDir: f.ledger,
    taskId: parent.id,
    stageId: "work",
    role: "pm",
    fromDir,
  });
  const prefix = readEvents(f.ledger);
  delete prefix[0].payload.waitModel;
  for (const { type, payload } of prefix) {
    if (type !== "task.created") continue;
    payload.dependsOn = [];
    delete payload.dependencies;
    if (payload.id === parent.id)
      payload.towerSpec.stages[1].waitForChildren = true;
    else {
      payload.parentId = parent.id;
      payload.blocksParent = payload.id === child.id;
    }
  }
  const bytes = prefix.map((event) => `${JSON.stringify(event)}\n`).join("");
  writeFileSync(getCurrentSegmentPath(f.ledger), bytes);
  const archived = f.archive(["--keep-source"]);
  assert.equal(archived.exit, 0, JSON.stringify(archived));
  const replica = f.restore(archived.archivePath, ["--slug", "cutover-copy"]);
  assert.equal(replica.exit, 0, JSON.stringify(replica));
  assert.equal(
    readFileSync(getCurrentSegmentPath(replica.ledgerDir), "utf8"),
    bytes,
  );
  assert.equal(loadLedgerState(replica.ledgerDir).waitModel, 1);

  const migrate = (...args) =>
    json(f.call, [
      "migrate-dependencies",
      "--project",
      "cutover-copy",
      ...args,
    ]);
  const dry = migrate("--dry-run");
  assert.equal(dry.exit, 0, JSON.stringify(dry));
  assert.equal(dry.latestSeq, prefix.length);
  const switched = migrate("--expected-seq", String(dry.latestSeq));
  assert.equal(switched.exit, 0, JSON.stringify(switched));
  assert.equal(switched.waitModel, 2);
  assert.equal(switched.latestSeq, prefix.length + 1);
  assert.equal(readFileSync(getCurrentSegmentPath(f.ledger), "utf8"), bytes);
  const migratedArchive = json(f.call, [
    "archive-project",
    "--project",
    "cutover-copy",
    "--keep-source",
  ]);
  assert.equal(migratedArchive.exit, 0, JSON.stringify(migratedArchive));
  const restored = f.restore(migratedArchive.archivePath, [
    "--slug",
    "cutover-verified",
  ]);
  assert.equal(restored.exit, 0, JSON.stringify(restored));
  const events = readEvents(restored.ledgerDir);
  assert.deepEqual(events.slice(0, -1), prefix);
  assert.equal(events.at(-1).type, "project.waits.migrated");
  const state = loadLedgerState(restored.ledgerDir);
  const task = state.tasks.get(parent.id);
  assert.equal(state.waitModel, 2);
  assert.deepEqual(task.dependencies, [
    { at: "accept", taskId: child.id, stageId: null },
  ]);
  assert.equal(task.tower.stages[0].currentConsensusId, proposal.proposalId);
  assert.ok(!state.tasks.get(related.id).parentId);
  assert.equal(
    readFileSync(
      join(
        await resolveObject(restored.ledgerDir, proposal.artifactCid),
        "index.md",
      ),
      "utf8",
    ),
    "# Accepted evidence\n",
  );
});

test("verified archive preserves multisegment history, pending work, old objects and empty folders across renamed restores", async (t) => {
  const f = await fixture(t);
  await importPreset({
    ledgerDir: f.ledger,
    presetRef: fileURLToPath(
      new URL("../presets/software-dev", import.meta.url),
    ),
  });
  const task = await createTask({
    ledgerDir: f.ledger,
    title: "Review me",
    activate: true,
    towerJson: {
      stages: [
        {
          id: "review",
          deliverable: "01-review",
          proposer: "dev",
          approvers: ["user"],
        },
      ],
    },
  });
  const deliverable = join(f.root, "deliverable");
  mkdirSync(deliverable);
  writeFileSync(join(deliverable, "index.md"), "Historical draft\n");
  const directive = await addDirective({
    ledgerDir: f.ledger,
    taskId: task.id,
    text: "Historical guidance",
  });
  const first = await proposeStage({
    ledgerDir: f.ledger,
    taskId: task.id,
    stageId: "review",
    role: "dev",
    fromDir: deliverable,
    ackDirectiveSeq: directive.seq,
  });
  const retirement = await retireDirective({
    ledgerDir: f.ledger,
    id: directive.id,
  });
  const beforeRetired = loadLedgerState(f.ledger);
  await transact(
    f.ledger,
    () => ({ events: [{ type: "runner.paused", actor: "silvermoon" }] }),
    { segmentSize: 2 },
  );
  await pauseRunner({ ledgerDir: f.ledger, reason: "Not a live Runner" });
  const before = listFiles(join(f.ledger, "events"));
  mkdirSync(join(f.ledger, "empty"));
  writeFileSync(join(f.ledger, ".runner-executions.json"), "crash residue");
  writeFileSync(join(f.ledger, ".runner.lock.flock"), "");
  writeFileSync(join(f.ledger, ".ledger.lock.flock"), "");
  writeFileSync(join(f.ledger, "snapshots", "000002.json"), "obsolete cache");
  const env = { SILVERMOON_LEDGER: join(f.root, "unrelated") };
  const archived = f.archive([], { env });
  assert.equal(archived.exit, 0, JSON.stringify(archived));
  assert.equal(archived.verified, true);
  assert.equal(archived.sourceRemoved, true);
  assert.equal(archived.cleanup.status, "complete");
  assert.equal(existsSync(f.ledger), false);
  assert.match(
    basename(archived.archivePath),
    /^demo-\d{4}-\d\d-\d\d\.tar\.gz$/,
  );
  assert.equal(
    archived.archivePath,
    join(f.cold, basename(archived.archivePath)),
  );
  const entryPaths = manifest(archived.archivePath).entries.map(
    (entry) => entry.path,
  );
  assert.ok(entryPaths.includes("empty"));
  assert.ok(entryPaths.some((path) => path.startsWith("objects/")));
  assert.ok(entryPaths.every((path) => !/\.flock$|^snapshots\//.test(path)));
  assert.ok(!entryPaths.includes(".runner-executions.json"));
  const renamedFile = join(f.root, "arbitrary.tar.gz");
  renameSync(archived.archivePath, renamedFile);
  const bytes = readFileSync(renamedFile);
  assert.equal(f.restore(renamedFile, [], { env }).slug, "demo");
  assert.equal(existsSync(join(f.ledger, ".runner-executions.json")), false);
  assert.equal(existsSync(join(f.ledger, ".project-identity.json")), false);
  const renamed = f.restore(renamedFile, ["--slug", "new-name"], { env });
  assert.equal(renamed.exit, 0, JSON.stringify(renamed));
  assert.equal(renamed.sourceSlug, "demo");
  assert.deepEqual(readFileSync(renamedFile), bytes);
  assert.deepEqual(listFiles(join(renamed.ledgerDir, "events")), before);
  assert.deepEqual(readdirSync(join(renamed.ledgerDir, "snapshots")), []);
  assert.equal(loadLedgerState(renamed.ledgerDir).project.slug, "new-name");
  const replayed = loadLedgerState(renamed.ledgerDir);
  assert.deepEqual(replayed.directives, beforeRetired.directives);
  assert.deepEqual(
    replayed.directiveWatermarks,
    beforeRetired.directiveWatermarks,
  );
  assert.equal(
    replayed.directives.get(directive.id).retiredSeq,
    retirement.retiredSeq,
  );
  assert.equal(
    (await transact(renamed.ledgerDir, () => ({}))).state.project.slug,
    "new-name",
  );
  const historicalCid = readEvents(renamed.ledgerDir).find(
    (event) => event.seq === first.proposalId,
  ).payload.artifactCid;
  assert.equal(
    readFileSync(
      join(await resolveObject(renamed.ledgerDir, historicalCid), "index.md"),
      "utf8",
    ),
    "Historical draft\n",
  );
  const backup = json(f.call, [
    "archive-project",
    "--project",
    "new-name",
    "--out",
    "again.tar.gz",
  ]);
  assert.equal(backup.exit, 0, JSON.stringify(backup));
  const again = manifest(backup.archivePath);
  assert.equal(again.historySlug, "demo");
  assert.equal(again.slug, "new-name");
  const roundTrip = f.restore(backup.archivePath);
  assert.equal(roundTrip.exit, 0, JSON.stringify(roundTrip));
  assert.equal(roundTrip.slug, "new-name");
  assert.equal(roundTrip.latestSeq, archived.latestSeq);
  assert.deepEqual(listFiles(join(roundTrip.ledgerDir, "events")), before);
  assert.deepEqual(
    loadLedgerState(roundTrip.ledgerDir).tasks,
    loadLedgerState(f.ledger).tasks,
  );
  if (process.platform !== "win32") {
    assert.equal(lstatSync(backup.archivePath).mode & 0o777, 0o600);
    assert.equal(lstatSync(renamed.ledgerDir).mode & 0o777, 0o700);
    assert.equal(
      lstatSync(join(renamed.ledgerDir, "README.md")).mode & 0o777,
      0o600,
    );
  }
});

test("renamed restore is used by doctor, status, dispatch, Runner workspace and prune", async (t) => {
  const f = await worktreeFixture(t, {
    managed: true,
    adapterSource: `
    import { writeFileSync } from "node:fs";
    import { join } from "node:path";
    for await (const part of process.stdin) void part;
    writeFileSync(join(import.meta.dirname, "adapter-cwd"), process.cwd());
  `,
  });
  const call = (args) => json((argv) => invoke(f.home, argv), args);
  const before = listFiles(join(f.ledger, "events"));
  const backup = call([
    "archive-project",
    "--project",
    f.slug,
    "--keep-source",
  ]);
  assert.equal(backup.exit, 0, JSON.stringify(backup));
  const slug = "renamed-proj";
  const restored = call([
    "restore-project",
    "--from",
    backup.archivePath,
    "--slug",
    slug,
  ]);
  assert.equal(restored.exit, 0, JSON.stringify(restored));
  const { ledgerDir } = restored;
  assert.deepEqual(
    JSON.parse(readFileSync(join(ledgerDir, ".project-identity.json"), "utf8")),
    { version: 1, historySlug: f.slug, slug },
  );
  assert.deepEqual(listFiles(join(ledgerDir, "events")), before);
  const project = ["--project", slug];
  const adapter = ["--adapter", "mock"];
  const target = join(f.worktreeDir, slug, `task-${f.task.id}`);
  assert.equal(existsSync(target), false);
  const doctor = call(["doctor", ...project, ...adapter]);
  assert.equal(doctor.exit, 0, JSON.stringify(doctor));
  assert.equal(doctor.paths.ledger.path, ledgerDir);
  assert.match(
    doctor.checks.find(({ id }) => id === "ledger.state").detail,
    /Ledger "renamed-proj" loaded cleanly/,
  );
  const status = call(["show-status", ...project, ...adapter]);
  assert.equal(status.exit, 0, JSON.stringify(status));
  assert.equal(status.project.slug, slug);
  const next = call(["next-action", ...project, ...adapter]);
  assert.equal(next.exit, 0, JSON.stringify(next));
  assert.equal(next.kind, "dispatch");
  assert.equal(next.parallelizable[0].taskId, f.task.id);
  assert.equal(next.parallelizable[0].ledgerDir, ledgerDir);
  assert.equal(next.parallelizable[0].workspace.worktreePath, target);
  const run = call(["run", ...project, ...adapter, "--max-steps", "1"]);
  assert.equal(run.exit, 0, JSON.stringify(run));
  assert.equal(run.dispatches[0].taskId, f.task.id);
  assert.equal(run.dispatches[0].exitCode, 0, JSON.stringify(run));
  assert.equal(readFileSync(join(f.root, "adapter-cwd"), "utf8"), target);
  assert.ok(existsSync(target));
  assert.equal(existsSync(f.target), false);
  await closeTask({
    ledgerDir,
    taskId: f.task.id,
    resolution: "obsolete",
    reason: "Can append and replay after restore",
  });
  const state = loadLedgerState(ledgerDir);
  assert.equal(state.project.slug, slug);
  assert.equal(state.tasks.get(f.task.id).status, "closed");
  assert.ok(state.latestSeq > restored.latestSeq);
  const pruned = call(["prune-worktrees", ...project, "--task", f.task.id]);
  assert.equal(pruned.exit, 0, JSON.stringify(pruned));
  assert.equal(pruned.worktreePath, target);
  assert.equal(pruned.removed, true);
  assert.equal(existsSync(target), false);
  assert.deepEqual(listFiles(join(f.ledger, "events")), before);
});

test("does not overwrite archive outputs or occupied restore targets, including empty directories and dangling links", async (t) => {
  const f = await fixture(t);
  const day = new Date().toISOString().slice(0, 10);
  mkdirSync(f.cold);
  const today = join(f.cold, `demo-${day}.tar.gz`);
  writeFileSync(today, "untouched");
  const fallback = f.archive(["--keep-source"]);
  assert.equal(fallback.exit, 0, JSON.stringify(fallback));
  assert.match(basename(fallback.archivePath), /-\d{6}\.tar\.gz$/);
  const output = f.archive(["--out", "new/path.tar.gz", "--keep-source"]);
  assert.equal(output.archivePath, join(f.root, "new", "path.tar.gz"));
  assert.equal(f.archive(["--out", today]).code, "OUTPUT_EXISTS");
  assert.equal(readFileSync(today, "utf8"), "untouched");
  const absolute = join(f.root, "absolute", "archive");
  f.writeConfig({ archiveDir: absolute });
  const configured = f.archive(["--keep-source"]);
  assert.equal(configured.exit, 0, JSON.stringify(configured));
  assert.equal(dirname(configured.archivePath), absolute);
  assert.match(
    basename(configured.archivePath),
    /^demo-\d{4}-\d\d-\d\d\.tar\.gz$/,
  );
  assert.equal(configured.verified, true);
  assert.ok(existsSync(configured.archivePath));
  mkdirSync(join(f.projects, "empty"));
  writeFileSync(join(f.projects, "file"), "untouched");
  symlinkSync(
    join(f.projects, "missing"),
    join(f.projects, "dangling"),
    "file",
  );
  for (const slug of ["demo", "empty", "file", "dangling"]) {
    const blocked = f.restore(output.archivePath, ["--slug", slug]);
    assert.equal(blocked.exit, 1);
    assert.equal(blocked.code, "TARGET_EXISTS");
  }
  assert.equal(readFileSync(join(f.projects, "file"), "utf8"), "untouched");
  assert.deepEqual(readdirSync(join(f.projects, "empty")), []);
});

test("rejects dangerous output paths and physical aliases before creating any output", async (t) => {
  const f = await fixture(t);
  const alias = join(f.root, "alias");
  symlinkSync(
    f.ledger,
    alias,
    process.platform === "win32" ? "junction" : "dir",
  );
  for (const output of [
    join(f.projects, "out.tar.gz"),
    join(alias, "not-created", "out.tar.gz"),
    join(f.root, "trees", "out.tar.gz"),
  ]) {
    const result = f.archive(["--out", output]);
    assert.equal(result.code, "STORAGE_UNSAFE", JSON.stringify(result));
    assert.equal(existsSync(output), false);
  }
  assert.equal(f.archive([], { cwd: f.ledger }).code, "STORAGE_UNSAFE");
  assert.equal(existsSync(join(f.ledger, "not-created")), false);
  const archived = f.archive(["--keep-source"]);
  assert.equal(archived.exit, 0, JSON.stringify(archived));
  symlinkSync(
    f.projects,
    join(f.root, "parent-alias"),
    process.platform === "win32" ? "junction" : "dir",
  );
  writeFileSync(
    join(f.home, "config.json"),
    JSON.stringify({ dataDir: "../parent-alias" }),
  );
  assert.equal(
    f.restore(archived.archivePath, ["--slug", "outside"]).code,
    "STORAGE_UNSAFE",
  );
  assert.equal(existsSync(join(f.projects, "projects")), false);
});

test("configured archiveDir cannot publish through an external alias to the ledger or checkout", async (t) => {
  const f = await worktreeFixture(t, { managed: true });
  const run = f.run();
  assert.equal(run.status, 0, run.stderr);
  await f.close();
  const before = listFiles(join(f.ledger, "events"));
  const metadata = readFileSync(f.meta);
  const tracked = readFileSync(join(f.target, "tracked"));
  const registrations = git(f.repo, "worktree", "list", "--porcelain");
  for (const [name, target] of [
    ["ledger", f.ledger],
    ["checkout", f.target],
  ]) {
    const alias = join(f.root, `external-${name}`);
    symlinkSync(
      target,
      alias,
      process.platform === "win32" ? "junction" : "dir",
    );
    const archiveDir = join(alias, "not-created");
    f.writeConfig({ archiveDir });
    const result = json(
      (args) => invoke(f.home, args),
      ["archive-project", "--project", f.slug],
    );
    assert.equal(result.exit, 1);
    assert.equal(result.code, "STORAGE_UNSAFE", JSON.stringify(result));
    assert.equal(existsSync(archiveDir), false);
    assert.equal(existsSync(join(target, "not-created")), false);
    assert.deepEqual(listFiles(join(f.ledger, "events")), before);
    assert.deepEqual(readFileSync(f.meta), metadata);
    assert.equal(git(f.repo, "worktree", "list", "--porcelain"), registrations);
    assert.deepEqual(readFileSync(join(f.target, "tracked")), tracked);
  }
});

test("rejects stale, malformed, unreadable or silently held locks and unresolved occupancy", async (t) => {
  const f = await fixture(t);
  const lock = join(f.ledger, lockName);
  const tryArchive = () => f.archive(["--keep-source"]);
  await withOsMutex(lock, () => assert.equal(tryArchive().code, "LOCK_BUSY"));
  writeFileSync(lock, "not JSON");
  assert.equal(tryArchive().code, "RUNNER_UNCERTAIN");
  const old = new Date(0).toISOString();
  writeFileSync(
    lock,
    JSON.stringify({
      ownerToken: "stale",
      pid: process.pid,
      createdAt: old,
      renewedAt: old,
      leaseMs: 1,
    }),
  );
  assert.equal(tryArchive().code, "RUNNER_UNCERTAIN");
  const preload = installFault(
    f.root,
    (fs, _cp, { lock }) => {
      const original = fs.openSync;
      fs.openSync = (path, ...args) => {
        if (path === lock)
          throw Object.assign(new Error("denied"), { code: "EACCES" });
        return original(path, ...args);
      };
    },
    { lock },
  );
  assert.equal(f.archive([], { preload }).code, "RUNNER_UNCERTAIN");
  renameSync(lock, join(f.root, "diagnostic"));
  mkdirSync(join(f.ledger, "tasks", "1"));
  writeFileSync(join(f.ledger, "tasks", "1", ".worktree-in-use.json"), "{}");
  assert.equal(tryArchive().code, "RUNNER_UNCERTAIN");
  assert.equal(existsSync(f.cold), false);
});

test("maintenance gates exclude archive, restore, init and new writers, including residual gates", async (t) => {
  const f = await fixture(t);
  const backup = f.archive(["--keep-source"]);
  assert.equal(backup.exit, 0, JSON.stringify(backup));
  let gate;
  await withProjectMaintenance(f.ledger, "test", async () => {
    gate = join(
      f.projects,
      readdirSync(f.projects).find((name) => name.endsWith("-maintenance")),
    );
    assert.equal(f.archive().code, "LOCK_BUSY");
    assert.equal(f.restore(backup.archivePath).code, "LOCK_BUSY");
    await assert.rejects(initProject({ ledgerDir: f.ledger, slug: "demo" }), {
      code: "LOCK_BUSY",
    });
    await assert.rejects(
      createTask({ ledgerDir: f.ledger, title: "Not written" }),
      { code: "LOCK_BUSY" },
    );
  });
  mkdirSync(gate);
  assert.equal(f.archive().code, "LOCK_BUSY");
  assert.ok(existsSync(gate));
  rmdirSync(gate);
  assert.deepEqual(readdirSync(f.projects), ["demo"]);
});

test("archive excludes real writers before an object transaction and after a task transaction", async (t) => {
  const f = await fixture(t);
  const role = join(f.root, "dev");
  mkdirSync(role);
  writeFileSync(join(role, "index.md"), "---\nid: dev\n---\n# Dev\n");
  let lastMarker;
  for (const [window, args] of [
    ["object", ["define-role", "--from", role]],
    ["scaffold", ["create-task", "--title", "Scaffold after commit"]],
  ]) {
    const ready = join(f.root, `${window}-ready`);
    const release = join(f.root, `${window}-release`);
    const view = join(f.ledger, ".object-views.json");
    const context = join(f.ledger, "tasks", "1", "context");
    const preload = installFault(
      f.root,
      (fs, _cp, { window, view, context, ready, release }) => {
        function barrier() {
          fs.writeFileSync(ready, "");
          const cell = new Int32Array(new SharedArrayBuffer(4));
          const end = Date.now() + 25_000;
          while (!fs.existsSync(release) && Date.now() < end)
            Atomics.wait(cell, 0, 0, 25);
          if (!fs.existsSync(release))
            throw new Error("Writer barrier timed out");
        }
        const rename = fs.renameSync;
        fs.renameSync = (from, to) => {
          if (window === "object" && to === view) barrier();
          return rename(from, to);
        };
        const mkdir = fs.mkdirSync;
        fs.mkdirSync = (path, options) => {
          if (window === "scaffold" && path === context) barrier();
          return mkdir(path, options);
        };
      },
      { window, view, context, ready, release },
    );
    const writer = start(
      f.home,
      [...args, "--project", "demo", "--json"],
      preload,
    );
    try {
      await waitFor(ready, writer.child);
      const marker = readdirSync(f.projects).find((name) =>
        name.includes("-writer-"),
      );
      assert.ok(marker, "Writer must be registered outside the ledger");
      lastMarker = join(f.projects, marker);
      const state = loadLedgerState(f.ledger);
      if (window === "object") assert.equal(state.roles.has("dev"), false);
      else {
        assert.equal(state.tasks.get("1").title, "Scaffold after commit");
        assert.equal(existsSync(context), false);
      }
      const blocked = f.archive();
      assert.equal(blocked.exit, 1);
      assert.equal(blocked.code, "LOCK_BUSY", JSON.stringify(blocked));
      assert.equal(existsSync(f.cold), false);
      assert.ok(isLedgerInitialized(f.ledger));
    } finally {
      writeFileSync(release, "");
      const outcome = await writer.done;
      assert.equal(outcome.exit, 0, outcome.output || outcome.stderr);
    }
    assert.equal(existsSync(lastMarker), false);
  }
  writeFileSync(lastMarker, "0\n");
  assert.equal(f.archive().code, "LOCK_BUSY");
  assert.equal(readFileSync(lastMarker, "utf8"), "0\n");
  assert.equal(existsSync(f.cold), false);
  unlinkSync(lastMarker);
  assert.equal(f.archive(["--keep-source"]).exit, 0);
});

test("writer rechecks the maintenance gate after registering but before modifying the ledger", async (t) => {
  const f = await fixture(t);
  const sidecar = join(f.root, "gate-path");
  const preload = installFault(
    f.root,
    (fs, _cp, { sidecar }) => {
      const write = fs.writeFileSync;
      fs.writeFileSync = (path, ...args) => {
        const result = write(path, ...args);
        if (typeof path === "string" && path.includes("-writer-")) {
          const gate = path.replace(/-writer-[^\\/]+$/, "-maintenance");
          fs.mkdirSync(gate);
          write(sidecar, gate);
        }
        return result;
      };
    },
    { sidecar },
  );
  const before = listFiles(join(f.ledger, "events"));
  const result = f.call(
    ["create-task", "--title", "Must not write", "--project", "demo", "--json"],
    { preload },
  );
  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stderr).code, "LOCK_BUSY");
  assert.deepEqual(listFiles(join(f.ledger, "events")), before);
  const gate = readFileSync(sidecar, "utf8");
  assert.equal(dirname(gate), f.projects);
  rmdirSync(gate);
  assert.deepEqual(readdirSync(f.projects), ["demo"]);
});

test("concurrent restores do not replace each other", async (t) => {
  const f = await fixture(t);
  const backup = f.archive(["--keep-source"]);
  assert.equal(backup.exit, 0, JSON.stringify(backup));
  const args = [
    "restore-project",
    "--from",
    backup.archivePath,
    "--slug",
    "competing",
    "--json",
  ];
  const results = await Promise.all([
    start(f.home, args).done,
    start(f.home, args).done,
  ]);
  const successful = results.filter(({ exit }) => exit === 0);
  assert.equal(successful.length, 1, JSON.stringify(results));
  const failed = JSON.parse(results.find(({ exit }) => exit !== 0).output);
  assert.ok(["LOCK_BUSY", "TARGET_EXISTS"].includes(failed.code));
  assert.equal(
    loadLedgerState(join(f.projects, "competing")).project.slug,
    "competing",
  );
});

function start(home, args, preload) {
  const child = spawn(
    process.execPath,
    [
      ...(preload ? ["--import", pathToFileURL(preload).href] : []),
      bin,
      ...args,
    ],
    {
      env: cliEnv({ SILVERMOON_HOME: home }),
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let output = "";
  let stderr = "";
  child.stdout.setEncoding("utf8").on("data", (chunk) => {
    output += chunk;
  });
  child.stderr.setEncoding("utf8").on("data", (chunk) => {
    stderr += chunk;
  });
  const done = new Promise((resolve) =>
    child.once("close", (exit) => resolve({ exit, output, stderr })),
  );
  return { child, done };
}

async function waitFor(path, child) {
  const end = Date.now() + 20_000;
  while (!existsSync(path) && child.exitCode === null && Date.now() < end)
    await delay(25);
  assert.ok(existsSync(path), `Process did not reach barrier: ${path}`);
}

test("a running Runner, including during pause, blocks both archive modes", async (t) => {
  const f = await worktreeFixture(t, {
    managed: true,
    adapterSource: `
    import { existsSync, writeFileSync } from "node:fs";
    import { join } from "node:path";
    import { setTimeout as delay } from "node:timers/promises";
    for await (const part of process.stdin) void part;
    const root = join(import.meta.dirname);
    writeFileSync(join(root, "adapter-ready"), "");
    for (let i = 0; i < 600 && !existsSync(join(root, "adapter-release")); i++) await delay(25);
  `,
  });
  const runner = start(f.home, [
    "run",
    "--project",
    f.slug,
    "--adapter",
    "mock",
    "--max-steps",
    "1",
    "--json",
  ]);
  const release = join(f.root, "adapter-release");
  try {
    await waitFor(join(f.root, "adapter-ready"), runner.child);
    const call = (args) => invoke(f.home, args);
    const archive = (...flags) =>
      json(call, ["archive-project", "--project", f.slug, ...flags]);
    assert.equal(archive().code, "RUNNER_BUSY");
    await pauseRunner({ ledgerDir: f.ledger, reason: "Runner still present" });
    assert.equal(archive("--keep-source").code, "RUNNER_BUSY");
    assert.equal(existsSync(join(f.root, "cold")), false);
  } finally {
    writeFileSync(release, "");
    await runner.done;
  }
});

test("keeps the active ledger and Git changes after a dirty checkout blocks cleanup; backup alone succeeds", async (t) => {
  const f = await worktreeFixture(t, { managed: true });
  const run = f.run();
  assert.equal(run.status, 0, run.stderr);
  await f.close();
  const call = (args, options) => invoke(f.home, args, options);
  const archive = (...args) =>
    json(call, ["archive-project", "--project", f.slug, ...args]);
  for (const [name, reason] of [
    ["tracked", "DIRTY"],
    ["local", "DIRTY"],
    [".env", "IGNORED_PRESENT"],
  ]) {
    writeFileSync(join(f.target, name), "private change\n");
    const out = archive("--out", join(f.root, `${reason}-${name}.tgz`));
    assert.equal(out.code, "CLEANUP_BLOCKED", JSON.stringify(out));
    assert.equal(out.verified, true);
    assert.equal(out.sourceRemoved, false);
    assert.deepEqual(out.cleanup.blocked, [
      { taskId: f.task.id, code: reason },
    ]);
    assert.equal(
      readFileSync(join(f.target, name), "utf8"),
      "private change\n",
    );
    if (name === "tracked") git(f.target, "restore", "tracked");
    else renameSync(join(f.target, name), join(f.root, name));
  }
  writeFileSync(join(f.target, "untracked"), "unchanged");
  const backup = archive("--keep-source");
  assert.equal(backup.exit, 0, JSON.stringify(backup));
  assert.equal(backup.sourceRemoved, false);
  assert.equal(backup.cleanup.status, "skipped");
  assert.equal(readFileSync(join(f.target, "untracked"), "utf8"), "unchanged");
  assert.ok(isLedgerInitialized(f.ledger));
  assert.ok(
    !manifest(backup.archivePath).entries.some(({ path }) =>
      path.includes(".worktree-meta.json"),
    ),
  );
});

test("refuses legacy, unknown or mismatched worktrees and unrelated Git prune candidates", async (t) => {
  const f = await worktreeFixture(t, { managed: true });
  assert.equal(f.run().status, 0);
  await f.close();
  const archive = (name, ...flags) =>
    json(
      (args) => invoke(f.home, args),
      [
        "archive-project",
        "--project",
        f.slug,
        "--out",
        join(f.root, `${name}.tgz`),
        ...flags,
      ],
    );
  const blocked = (name, code) => {
    const result = archive(name);
    assert.equal(result.exit, 1);
    assert.equal(result.code, "CLEANUP_BLOCKED", JSON.stringify(result));
    assert.equal(result.verified, true);
    assert.equal(result.sourceRemoved, false);
    assert.ok(
      result.cleanup.blocked.some((item) => item.code === code),
      JSON.stringify(result),
    );
    assert.ok(existsSync(f.target) && isLedgerInitialized(f.ledger));
  };
  const legacy = join(dirname(f.meta), ".worktree");
  mkdirSync(legacy);
  blocked("legacy", "LEGACY_WORKTREE");
  const kept = archive("legacy-backup", "--keep-source");
  assert.equal(kept.exit, 0, JSON.stringify(kept));
  assert.ok(
    !manifest(kept.archivePath).entries.some(({ path }) =>
      path.endsWith("/.worktree"),
    ),
  );
  rmdirSync(legacy);
  const unknown = join(dirname(f.target), "unknown");
  mkdirSync(unknown);
  blocked("unknown", "UNKNOWN_WORKTREE");
  rmdirSync(unknown);
  const meta = readFileSync(f.meta);
  writeFileSync(
    f.meta,
    JSON.stringify({
      ...JSON.parse(meta.toString()),
      branch: "not-the-task-branch",
    }),
  );
  blocked("mismatch", "WORKSPACE_MISMATCH");
  writeFileSync(f.meta, meta);
  const unrelated = join(f.root, "unrelated");
  git(f.repo, "worktree", "add", "-qb", "unrelated", unrelated);
  const admin = git(unrelated, "rev-parse", "--absolute-git-dir");
  unlinkSync(join(admin, "gitdir"));
  blocked("unrelated", "OTHER_PRUNE_CANDIDATES");
  assert.ok(existsSync(admin));
  assert.ok(existsSync(unrelated));
});

test("keeps the actual Runner mutex through verified publication and Git cleanup", async (t) => {
  const f = await worktreeFixture(t, { managed: true });
  const run = f.run();
  assert.equal(run.status, 0, run.stderr);
  await f.close();
  const unrelated = join(f.root, "unrelated-tree");
  git(f.repo, "worktree", "add", "-qb", "unrelated", unrelated);
  const ready = join(f.root, "cleanup-ready");
  const release = join(f.root, "cleanup-release");
  const archivePath = join(f.root, "validated.tar.gz");
  const preload = installFault(
    f.root,
    (fs, cp, { ready, release }) => {
      const original = cp.spawnSync;
      cp.spawnSync = (command, args, options) => {
        if (
          command === "git" &&
          args.includes("worktree") &&
          args.includes("remove")
        ) {
          fs.writeFileSync(ready, "");
          const end = Date.now() + 25_000;
          const cell = new Int32Array(new SharedArrayBuffer(4));
          while (!fs.existsSync(release) && Date.now() < end)
            Atomics.wait(cell, 0, 0, 25);
        }
        return original(command, args, options);
      };
    },
    { ready, release },
  );
  const archive = start(
    f.home,
    ["archive-project", "--project", f.slug, "--out", archivePath, "--json"],
    preload,
  );
  try {
    await waitFor(ready, archive.child);
    assert.ok(existsSync(archivePath));
    assert.ok(isLedgerInitialized(f.ledger));
    const before = listFiles(join(f.ledger, "events"));
    await assert.rejects(
      withOsMutex(join(f.ledger, lockName), () =>
        assert.fail("Runner mutex released early"),
      ),
      { code: "LOCK_TIMEOUT" },
    );
    const runner = invoke(f.home, [
      "run",
      "--project",
      f.slug,
      "--adapter",
      "mock",
      "--json",
    ]);
    assert.notEqual(runner.status, 0);
    assert.match(runner.stderr, /LOCK_BUSY|maintenance/i);
    assert.deepEqual(listFiles(join(f.ledger, "events")), before);
  } finally {
    writeFileSync(release, "");
    const outcome = await archive.done;
    assert.equal(outcome.exit, 0, outcome.output || outcome.stderr);
    assert.deepEqual(JSON.parse(outcome.output).cleanup.removedTaskIds, [
      f.task.id,
    ]);
  }
  assert.equal(existsSync(f.ledger), false);
  assert.equal(existsSync(f.target), false);
  assert.ok(existsSync(unrelated));
  assert.match(git(f.repo, "branch", "--list"), /silvermoon\/task-1/);
});

test(
  "a Runner queued before retirement cannot reopen or recreate the retired ledger",
  {
    skip:
      !["win32", "linux"].includes(process.platform) &&
      "requires the socket-backed Runner mutex",
  },
  async (t) => {
    const f = await worktreeFixture(t, { managed: true });
    const ready = join(f.root, "runner-queued");
    const release = join(f.root, "runner-release");
    const preload = installFault(
      f.root,
      (fs, _cp, { ready, release }, { Server }) => {
        const original = Server.prototype.listen;
        Server.prototype.listen = function (...args) {
          if (!String(args[0]?.path).includes("silvermoon-lock-"))
            return original.apply(this, args);
          fs.writeFileSync(ready, "");
          const end = Date.now() + 25_000;
          const cell = new Int32Array(new SharedArrayBuffer(4));
          while (!fs.existsSync(release) && Date.now() < end)
            Atomics.wait(cell, 0, 0, 25);
          return original.apply(this, args);
        };
      },
      { ready, release },
    );
    const runner = start(
      f.home,
      ["run", "--project", f.slug, "--adapter", "mock", "--json"],
      preload,
    );
    try {
      await waitFor(ready, runner.child);
      const archived = json(
        (args) => invoke(f.home, args),
        ["archive-project", "--project", f.slug],
      );
      assert.equal(archived.exit, 0, JSON.stringify(archived));
      assert.equal(archived.sourceRemoved, true);
    } finally {
      writeFileSync(release, "");
      const outcome = await runner.done;
      assert.notEqual(outcome.exit, 0, outcome.output);
    }
    assert.equal(existsSync(f.ledger), false);
  },
);

test(
  "a writer before registration and a prune queued on the Runner mutex reject a missing or replaced ledger",
  {
    skip:
      !["win32", "linux"].includes(process.platform) &&
      "requires the socket-backed Runner mutex for the prune retry barrier",
  },
  async (t) => {
    for (const actor of ["writer", "prune"]) {
      for (const replace of [false, true]) {
        await t.test(
          `${actor}: ${replace ? "replaced" : "missing"}`,
          async (t) => {
            const f = await worktreeFixture(t, { managed: true });
            const run = f.run();
            assert.equal(run.status, 0, run.stderr);
            await f.close();
            const ready = join(f.root, "queued");
            const release = join(f.root, "continue");
            const retired = join(f.root, "retired");
            const preload = installFault(
              f.root,
              (fs, _cp, { actor, ready, release }, { Server }) => {
                const write = fs.writeFileSync;
                function barrier() {
                  write(ready, "");
                  const end = Date.now() + 25_000;
                  const cell = new Int32Array(new SharedArrayBuffer(4));
                  while (!fs.existsSync(release)) {
                    if (Date.now() >= end) throw new Error("Barrier timed out");
                    Atomics.wait(cell, 0, 0, 25);
                  }
                }
                if (actor === "writer") {
                  fs.writeFileSync = (path, ...args) => {
                    if (String(path).includes("-writer-")) barrier();
                    return write(path, ...args);
                  };
                } else {
                  const listen = Server.prototype.listen;
                  let attempts = 0;
                  Server.prototype.listen = function (...args) {
                    if (
                      String(args[0]?.path).includes("silvermoon-lock-") &&
                      ++attempts === 2
                    )
                      barrier();
                    return listen.apply(this, args);
                  };
                }
              },
              { actor, ready, release },
            );
            const before = listFiles(join(f.ledger, "events"));
            const metadata = readFileSync(f.meta);
            const tracked = readFileSync(join(f.target, "tracked"));
            const registrations = git(
              f.repo,
              "worktree",
              "list",
              "--porcelain",
            );
            const args =
              actor === "writer"
                ? ["create-task", "--title", "Must not write"]
                : ["prune-worktrees", "--task", f.task.id];
            let queued;
            let outcome;
            const retireWhileQueued = async () => {
              queued = start(
                f.home,
                [...args, "--project", f.slug, "--json"],
                preload,
              );
              await waitFor(ready, queued.child);
              renameSync(f.ledger, retired);
              if (replace) cpSync(retired, f.ledger, { recursive: true });
            };
            try {
              if (actor === "prune")
                await withOsMutex(join(f.ledger, lockName), retireWhileQueued);
              else await retireWhileQueued();
            } finally {
              writeFileSync(release, "");
              if (queued) outcome = await queued.done;
            }
            assert.equal(outcome.exit, 1, outcome.output || outcome.stderr);
            if (actor === "writer")
              assert.equal(JSON.parse(outcome.stderr).code, "LOCK_BUSY");
            else {
              const result = JSON.parse(outcome.output);
              assert.equal(result.reason, "LOCK_BUSY");
              assert.equal(result.removed, false);
            }
            assert.deepEqual(
              readdirSync(dirname(f.ledger)),
              replace ? [f.slug] : [],
            );
            for (const ledger of replace ? [retired, f.ledger] : [retired]) {
              assert.deepEqual(listFiles(join(ledger, "events")), before);
              assert.deepEqual(
                readFileSync(
                  join(ledger, "tasks", f.task.id, basename(f.meta)),
                ),
                metadata,
              );
              assert.equal(existsSync(join(ledger, lockName)), false);
              assert.equal(existsSync(join(ledger, ".ledger.lock")), false);
            }
            assert.equal(
              git(f.repo, "worktree", "list", "--porcelain"),
              registrations,
            );
            assert.deepEqual(readFileSync(join(f.target, "tracked")), tracked);
          },
        );
      }
    }
  },
);

test("stops at the first Git removal failure and reports what was already removed", async (t) => {
  const f = await worktreeFixture(t, { managed: true });
  assert.equal(f.run().status, 0);
  await f.close();
  const second = await f.addTask();
  assert.equal(f.run().status, 0);
  const secondPath = join(f.worktreeDir, f.slug, `task-${second.id}`);
  const archive = (args = [], options) =>
    json(
      (cliArgs, opts) => invoke(f.home, cliArgs, opts),
      ["archive-project", "--project", f.slug, ...args],
      options,
    );
  const nonterminal = archive(["--out", join(f.root, "nonterminal.tgz")]);
  assert.equal(nonterminal.code, "CLEANUP_BLOCKED");
  assert.deepEqual(nonterminal.cleanup.blocked, [
    { taskId: second.id, code: "NOT_TERMINAL" },
  ]);
  assert.ok(existsSync(f.target) && existsSync(secondPath));
  await f.close(second.id);
  const preload = installFault(
    f.root,
    (_fs, cp, { secondPath }) => {
      const original = cp.spawnSync;
      cp.spawnSync = (command, args, options) => {
        if (
          command === "git" &&
          args.includes("remove") &&
          args.includes(secondPath)
        )
          return {
            status: 128,
            stdout: Buffer.alloc(0),
            stderr: Buffer.from("injected removal failure"),
          };
        return original(command, args, options);
      };
    },
    { secondPath },
  );
  const out = archive([], { preload });
  assert.equal(out.code, "CLEANUP_BLOCKED", JSON.stringify(out));
  assert.equal(out.cleanup.status, "partial");
  assert.deepEqual(out.cleanup.removedTaskIds, [f.task.id]);
  assert.equal(out.cleanup.blocked[0].taskId, second.id);
  assert.equal(out.sourceRemoved, false);
  assert.equal(existsSync(f.target), false);
  assert.ok(existsSync(secondPath) && isLedgerInitialized(f.ledger));
});

test("handles write failure, publication failure, and quarantine disposal failure without false success", async (t) => {
  const f = await fixture(t);
  const output = join(f.root, "backup.tgz");
  const writeFault = installFault(f.root, (fs) => {
    const original = fs.createWriteStream;
    fs.createWriteStream = (path, options) => {
      if (String(path).endsWith("bundle.tar.gz"))
        throw Object.assign(new Error("fault"), { code: "ENOSPC" });
      return original(path, options);
    };
  });
  for (const args of [[], ["--keep-source"]]) {
    const failed = f.archive(["--out", output, ...args], {
      preload: writeFault,
    });
    assert.equal(failed.code, "IO_ERROR");
    assert.equal(failed.verified, undefined);
    assert.equal(existsSync(output), false);
    assert.ok(isLedgerInitialized(f.ledger));
  }
  const readFault = installFault(f.root, (fs) => {
    const original = fs.openSync;
    fs.openSync = (path, ...args) => {
      if (String(path).endsWith("bundle.tar.gz"))
        throw Object.assign(new Error("readback failure"), { code: "EACCES" });
      return original(path, ...args);
    };
  });
  for (const args of [[], ["--keep-source"]]) {
    const failed = f.archive(["--out", output, ...args], {
      preload: readFault,
    });
    assert.equal(failed.phase, "verify", JSON.stringify(failed));
    assert.equal(failed.verified, undefined);
    assert.equal(existsSync(output), false);
    assert.ok(isLedgerInitialized(f.ledger));
  }
  const linkFault = installFault(f.root, (fs) => {
    fs.linkSync = () => {
      throw Object.assign(new Error("fault"), { code: "EPERM" });
    };
  });
  assert.equal(
    f.archive(["--out", output], { preload: linkFault }).phase,
    "publish",
  );
  assert.equal(existsSync(output), false);
  const moveFault = installFault(f.root, (fs) => {
    const original = fs.renameSync;
    fs.renameSync = (from, to) => {
      if (String(to).includes(".silvermoon-retired-"))
        throw Object.assign(new Error("move failure"), { code: "EACCES" });
      return original(from, to);
    };
  });
  const move = f.archive(["--out", "move.tgz"], { preload: moveFault });
  assert.equal(move.code, "CLEANUP_FAILED");
  assert.equal(move.sourceRemoved, false);
  assert.equal(move.verified, true);
  assert.ok(isLedgerInitialized(f.ledger));
  const removeFault = installFault(f.root, (fs) => {
    const rm = fs.rmSync;
    fs.rmSync = (path, options) => {
      if (String(path).includes(".silvermoon-retired-"))
        throw Object.assign(new Error("fault"), { code: "EACCES" });
      return rm(path, options);
    };
  });
  const failed = f.archive(["--out", output], { preload: removeFault });
  assert.equal(failed.code, "CLEANUP_FAILED");
  assert.equal(failed.verified, true);
  assert.equal(failed.sourceRemoved, true);
  assert.equal(existsSync(f.ledger), false);
  assert.ok(existsSync(failed.residualPath));
  assert.ok(existsSync(output));
});

test("final cleanup revalidation retains the live ledger and verified archive after source or worktree changes", async (t) => {
  for (const change of ["ledger", "worktree"]) {
    await t.test(change, async (t) => {
      const f = await worktreeFixture(t, { managed: true });
      assert.equal(f.run().status, 0);
      await f.close();
      const output = join(f.root, "verified.tgz");
      const note = join(f.ledger, "late-note.md");
      const addedTree = join(f.worktreeDir, f.slug, "late-checkout");
      const preload = installFault(
        f.root,
        (fs, cp, { change, output, note, addedTree, target, repo }) => {
          const spawn = cp.spawnSync;
          cp.spawnSync = (command, args, options) => {
            const result = spawn(command, args, options);
            if (
              command === "git" &&
              args.includes("worktree") &&
              args.includes("remove") &&
              args.includes(target) &&
              result.status === 0
            ) {
              if (!fs.existsSync(output))
                throw new Error("Archive not published");
              if (change === "ledger") fs.writeFileSync(note, "late edit");
              else {
                const added = spawn(
                  "git",
                  ["worktree", "add", "-qb", "late-checkout", addedTree],
                  { ...options, cwd: repo },
                );
                if (added.status !== 0)
                  throw new Error(
                    `Cannot set up late checkout: ${added.stderr}`,
                  );
              }
            }
            return result;
          };
        },
        { change, output, note, addedTree, target: f.target, repo: f.repo },
      );
      const call = (args, options) =>
        json((argv, opts) => invoke(f.home, argv, opts), args, options);
      const before = listFiles(join(f.ledger, "events"));
      const archived = call(
        ["archive-project", "--project", f.slug, "--out", output],
        { preload },
      );
      assert.equal(archived.exit, 1);
      assert.equal(
        archived.code,
        change === "ledger" ? "CLEANUP_FAILED" : "CLEANUP_BLOCKED",
        JSON.stringify(archived),
      );
      assert.equal(archived.verified, true);
      assert.equal(archived.archivePath, output);
      assert.equal(archived.sourceRemoved, false);
      assert.equal(archived.cleanup.status, "partial");
      assert.deepEqual(archived.cleanup.removedTaskIds, [f.task.id]);
      assert.deepEqual(listFiles(join(f.ledger, "events")), before);
      if (change === "ledger")
        assert.equal(readFileSync(note, "utf8"), "late edit");
      else
        assert.equal(
          git(addedTree, "branch", "--show-current"),
          "late-checkout",
        );
      const restored = call([
        "restore-project",
        "--from",
        output,
        "--slug",
        "backup",
      ]);
      assert.equal(restored.exit, 0, JSON.stringify(restored));
      assert.deepEqual(listFiles(join(restored.ledgerDir, "events")), before);
      assert.equal(existsSync(join(restored.ledgerDir, basename(note))), false);
    });
  }
});

test("CLI help, strict JSON arguments and Worker namespace isolation", async (t) => {
  const f = await fixture(t);
  const help = f.call(["--help"]);
  assert.match(help.stdout, /archive-project.*--keep-source/);
  assert.match(help.stdout, /restore-project.*--from/);
  assert.match(
    f.call(["archive-project", "--help"]).stdout,
    /Stop the Runner.*archiveDir/,
  );
  assert.match(
    f.call(["restore-project", "--help"]).stdout,
    /never overwritten/,
  );
  for (const flags of [
    ["--ledger", f.ledger],
    ["--project", "again"],
    ["--out"],
    ["--keep-source=false"],
    ["--keep-source", "false"],
    ["--json"],
  ]) {
    assert.equal(f.archive(flags).code, "INVALID_ARGUMENT");
  }
  for (const name of ["archive-project", "restore-project"]) {
    const worker = f.call([
      "worker",
      "--as",
      "dev",
      "--ledger",
      f.ledger,
      name,
    ]);
    assert.notEqual(worker.status, 0);
    assert.match(worker.stderr, /unknown/i);
  }
});
