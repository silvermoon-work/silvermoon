import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, parse } from "node:path";
import { test } from "node:test";
import {
  createRepo,
  git,
  installFault,
  invoke,
  worktreeFixture,
} from "./storage-fixture.mjs";

const externalParent = process.env.SILVERMOON_TEST_WORKTREE_VOLUME;
const meta = (path) => JSON.parse(readFileSync(path, "utf8"));

test("TC-WT-01/03/04/05, TC-CFG-08: Runner plans and records an external worktree bound to the task repository", async (t) => {
  const f = await worktreeFixture(t, {
    adapterSource: `
import { writeFileSync } from "node:fs";
import { join } from "node:path";
let input = "";
for await (const chunk of process.stdin) input += chunk;
JSON.parse(input);
writeFileSync(join(process.cwd(), "worker-env"), JSON.stringify({
  home: process.env.SILVERMOON_HOME, ledger: process.env.SILVERMOON_LEDGER,
}));`,
  });
  const otherRepo = createRepo(join(f.root, "other-repo"));
  const otherTask = await f.addTask({ mode: "git-worktree", path: otherRepo });
  const old = join(dirname(f.meta), ".worktree");
  mkdirSync(old);
  writeFileSync(join(old, "sentinel"), "keep old layout");
  const relative = {
    cwd: f.root,
    env: { SILVERMOON_HOME: "home", SILVERMOON_LEDGER: "ledger-not-slug" },
  };
  const planned = invoke(
    f.home,
    ["run", "--adapter", "mock", "--dry-run", "--json"],
    relative,
  );
  assert.equal(planned.status, 0, planned.stderr);
  assert.equal(
    JSON.parse(planned.stdout).nextAction.parallelizable[0].workspace.cwd,
    f.target,
  );
  assert.equal(existsSync(f.worktreeDir), false);
  const collision = `silvermoon/task-${f.task.id}`;
  git(f.repo, "branch", collision);
  const occupied = f.run();
  assert.notEqual(occupied.status, 0);
  assert.match(occupied.stderr, /exists without bound metadata/);
  assert.equal(existsSync(f.target), false);
  git(f.repo, "branch", "-d", collision);
  const res = invoke(
    f.home,
    ["run", "--adapter", "mock", "--max-steps", "2", "--json"],
    relative,
  );
  assert.equal(res.status, 0, res.stderr);
  for (const [id, repo] of [
    [f.task.id, f.repo],
    [otherTask.id, otherRepo],
  ]) {
    const target = join(f.worktreeDir, f.slug, `task-${id}`);
    const record = meta(join(f.ledger, "tasks", id, ".worktree-meta.json"));
    assert.deepEqual(
      {
        ...record,
        gitDir: realpathSync(record.gitDir),
        createdAt: Boolean(Date.parse(record.createdAt)),
      },
      {
        version: 2,
        taskId: id,
        projectSlug: f.slug,
        workspaceRevision: f.state().tasks.get(id).workspaceRevision,
        ledgerRealPath: realpathSync(f.ledger),
        repoPath: realpathSync(repo),
        gitCommonDir: realpathSync(join(repo, ".git")),
        worktreeDirRealPath: realpathSync(f.worktreeDir),
        worktreePath: target,
        worktreeRealPath: realpathSync(target),
        branch: `silvermoon/task-${id}`,
        gitDir: record.gitDir,
        instanceId: record.instanceId,
        createdAt: true,
        phase: "ready",
        integrationRef: "refs/heads/main",
      },
    );
    assert.equal(
      dirname(record.gitDir),
      join(record.gitCommonDir, "worktrees"),
    );
    assert.equal(
      readFileSync(join(record.gitDir, "silvermoon-worktree-instance"), "utf8"),
      `${record.instanceId}\n`,
    );
    assert.deepEqual(meta(join(target, "worker-env")), {
      home: f.home,
      ledger: f.ledger,
    });
  }
  const before = readFileSync(f.meta);
  f.writeConfig({ worktreeDir: "../new-root" });
  const drift = f.run();
  assert.match(drift.stderr, /WORKSPACE_MISMATCH/);
  assert.equal(existsSync(join(f.root, "new-root")), false);
  f.writeConfig();
  for (const malformed of [
    "{",
    JSON.stringify({ ...meta(f.meta), version: 1 }),
    JSON.stringify({ ...meta(f.meta), workspaceRevision: 999 }),
    JSON.stringify({ ...meta(f.meta), instanceId: undefined }),
  ]) {
    writeFileSync(f.meta, malformed);
    assert.match(f.run().stderr, /WORKSPACE_MISMATCH/);
  }
  writeFileSync(f.meta, before);
  git(f.target, "switch", "--detach", "HEAD");
  assert.match(f.run().stderr, /WORKSPACE_MISMATCH/);
  assert.equal(readFileSync(join(old, "sentinel"), "utf8"), "keep old layout");
  const worker = f.cli([
    "worker",
    "--as",
    "dev",
    "prune-worktrees",
    "--task",
    f.task.id,
    "--json",
  ]);
  assert.notEqual(worker.status, 0);
  assert.ok(existsSync(f.target));
});

test("TC-DOC-05, TC-OVL-06: cold storage warning is nonblocking; overlap or redirected checkout paths stop dispatch", async (t) => {
  const f = await worktreeFixture(t);
  const cold = join(f.root, "cold");
  writeFileSync(cold, "unavailable as a directory");
  const res = f.run();
  assert.equal(res.status, 0, res.stderr);
  assert.equal(
    JSON.parse(res.stdout).storageWarnings[0].id,
    "paths.archiveDir",
  );
  f.writeConfig({ archiveDir: f.worktreeDir });
  const overlap = f.run();
  assert.equal(overlap.status, 3, overlap.stderr);
  assert.ok(
    JSON.parse(overlap.stderr).preflight.checks.some(
      ({ code }) => code === "PATH_OVERLAP",
    ),
  );
  f.writeConfig({ worktreeDir: cold });
  assert.equal(f.run().status, 3);
  f.writeConfig({ archiveDir: false });
  assert.equal(f.run().status, 3);
  f.writeConfig();
  const redirected = join(f.root, "redirected");
  renameSync(dirname(f.target), redirected);
  symlinkSync(
    redirected,
    dirname(f.target),
    process.platform === "win32" ? "junction" : "dir",
  );
  const refused = f.run();
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /redirected directory/);
  assert.ok(existsSync(join(redirected, `task-${f.task.id}`, "tracked")));
});

test("TC-WT-06: mkdir/Git denial is explicit, and a failed metadata write preserves a created checkout", async (t) => {
  const f = await worktreeFixture(t, { externalParent });
  const parent = dirname(f.target);
  if (externalParent) assert.notEqual(parse(f.root).root, parse(f.target).root);
  const ledgerBefore = readFileSync(join(f.ledger, "events", "current.jsonl"));
  for (const code of ["EACCES", "EPERM"]) {
    const preload = installFault(
      f.root,
      (fs, _cp, { parent, code }) => {
        const mkdir = fs.mkdirSync;
        fs.mkdirSync = (path, ...args) => {
          if (path === parent)
            throw Object.assign(new Error("fixture checkout mkdir denied"), {
              code,
            });
          return mkdir(path, ...args);
        };
      },
      { parent, code },
    );
    const result = f.run({ preload });
    const err = JSON.parse(result.stderr);
    assert.equal(err.code, "PATH_ACCESS", result.stderr);
    assert.equal(err.details.path, parent);
    assert.equal(err.details.causeCode, code);
    assert.equal(existsSync(f.target), false);
  }
  const gitFault = installFault(f.root, (_fs, cp) => {
    const spawn = cp.spawnSync;
    cp.spawnSync = (bin, args, options) => {
      if (bin === "git" && args.includes("worktree") && args.includes("add")) {
        return {
          error: Object.assign(
            new Error("fixture cross-volume Git add denied"),
            { code: "EXDEV" },
          ),
        };
      }
      return spawn(bin, args, options);
    };
  });
  const denied = f.run({ preload: gitFault });
  const gitError = JSON.parse(denied.stderr);
  assert.equal(gitError.code, "GIT_FAILED");
  assert.equal(gitError.details.causeCode, "EXDEV");
  assert.equal(gitError.details.path, f.target);
  assert.equal(existsSync(f.target), false);
  const metaFault = installFault(
    f.root,
    (fs, _cp, { meta }) => {
      const rename = fs.renameSync;
      fs.renameSync = (from, to) => {
        if (to === meta)
          throw Object.assign(new Error("fixture metadata write denied"), {
            code: "EPERM",
          });
        return rename(from, to);
      };
    },
    { meta: f.meta },
  );
  const retained = f.run({ preload: metaFault });
  const retainedError = JSON.parse(retained.stderr);
  assert.match(retainedError.details.operation, /created a worktree/);
  assert.equal(retainedError.details.path, f.target);
  assert.ok(existsSync(join(f.target, "tracked")));
  assert.equal(existsSync(f.meta), false);
  assert.match(f.run().stderr, /WORKSPACE_MISMATCH/);
  assert.deepEqual(
    readFileSync(join(f.ledger, "events", "current.jsonl")),
    ledgerBefore,
  );
  assert.equal(existsSync(join(f.home, "worktrees")), false);
});

test(
  "TC-WT-02 / BG-6: built CLI creates, uses, and prunes a short-path worktree on another Windows volume",
  {
    skip: !externalParent,
  },
  async (t) => {
    const f = await worktreeFixture(t, { externalParent });
    assert.notEqual(parse(f.root).root, parse(f.target).root);
    const run = f.run();
    assert.equal(run.status, 0, run.stderr);
    for (const dir of ["node_modules", "target"]) {
      mkdirSync(join(f.target, dir));
      writeFileSync(join(f.target, dir, "fixture"), "disposable");
    }
    assert.ok(
      readdirSync(f.ledger, { recursive: true }).every(
        (item) =>
          !/(^|[/\\])(?:\.worktree|node_modules|target)(?:[/\\]|$)/.test(item),
      ),
    );
    writeFileSync(join(f.target, "cross-volume"), "proof");
    git(f.target, "add", "cross-volume");
    git(f.target, "commit", "-qm", "Cross-volume work");
    const branch = `silvermoon/task-${f.task.id}`;
    git(f.repo, "merge", "--ff-only", branch);
    await f.close();
    assert.equal(f.prune(["--dry-run"]).reason, "IGNORED_PRESENT");
    for (const dir of ["node_modules", "target"])
      renameSync(join(f.target, dir), join(f.worktreeDir, dir));
    assert.equal(f.prune(["--dry-run"]).status, "eligible");
    const removed = f.prune();
    assert.equal(removed.exit, 0, removed.hint);
    assert.equal(removed.removed, true);
    assert.equal(removed.pruned, true);
    assert.equal(f.prune().status, "alreadyRemoved");
    assert.equal(existsSync(f.target), false);
    assert.equal(
      git(f.repo, "rev-parse", branch),
      git(f.repo, "rev-parse", "main"),
    );
    assert.equal(f.state().tasks.get(f.task.id).status, "closed");
    t.diagnostic(
      `Built CLI exercised ${parse(f.repo).root} -> ${parse(f.target).root}; Git registration removed, branch and ledger retained`,
    );
  },
);
