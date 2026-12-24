import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import {
  createTask,
  importPreset,
  initProject,
  isLedgerInitialized,
  loadLedgerState,
  pauseRunner,
  proposeStage,
  readEvents,
  resolveObject,
  transact,
  withOsMutex,
} from "../lib/core.mjs";
import {
  withProjectMaintenance,
  withProjectWriter,
} from "../src/project-maintenance.mjs";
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
  writeFileSync(
    join(home, "config.json"),
    JSON.stringify({
      dataDir: "../data",
      archiveDir: "../cold",
      worktreeDir: "../trees",
    }),
  );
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
  const first = await proposeStage({
    ledgerDir: f.ledger,
    taskId: task.id,
    stageId: "review",
    role: "dev",
    fromDir: deliverable,
  });
  await transact(
    f.ledger,
    () => ({ events: [{ type: "runner.paused", actor: "silvermoon" }] }),
    { segmentSize: 2 },
  );
  await pauseRunner({ ledgerDir: f.ledger, reason: "Not a live Runner" });
  const before = listFiles(join(f.ledger, "events"));
  mkdirSync(join(f.ledger, "empty"));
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
  const renamedFile = join(f.root, "arbitrary.tar.gz");
  renameSync(archived.archivePath, renamedFile);
  const bytes = readFileSync(renamedFile);
  assert.equal(f.restore(renamedFile, [], { env }).slug, "demo");
  assert.equal(existsSync(join(f.ledger, ".project-identity.json")), false);
  const renamed = f.restore(renamedFile, ["--slug", "new-name"], { env });
  assert.equal(renamed.exit, 0, JSON.stringify(renamed));
  assert.equal(renamed.sourceSlug, "demo");
  assert.deepEqual(readFileSync(renamedFile), bytes);
  assert.deepEqual(listFiles(join(renamed.ledgerDir, "events")), before);
  assert.deepEqual(readdirSync(join(renamed.ledgerDir, "snapshots")), []);
  assert.equal(loadLedgerState(renamed.ledgerDir).project.slug, "new-name");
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
  assert.equal(manifest(backup.archivePath).historySlug, "demo");
  assert.equal(f.restore(backup.archivePath).slug, "new-name");
  if (process.platform !== "win32") {
    assert.equal(lstatSync(backup.archivePath).mode & 0o777, 0o600);
    assert.equal(lstatSync(renamed.ledgerDir).mode & 0o777, 0o700);
    assert.equal(
      lstatSync(join(renamed.ledgerDir, "README.md")).mode & 0o777,
      0o600,
    );
  }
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

test("maintenance gates exclude init, restore and writes outside the ledger mutex", async (t) => {
  const f = await fixture(t);
  const backup = f.archive(["--keep-source"]);
  assert.equal(backup.exit, 0, JSON.stringify(backup));
  await withProjectWriter(f.ledger, () => {
    assert.equal(f.archive().code, "LOCK_BUSY");
  });
  await withProjectMaintenance(f.ledger, "test", async () => {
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
