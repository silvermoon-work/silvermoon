import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { once } from "node:events";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { test } from "node:test";
import * as core from "../lib/core.mjs";
import {
  git,
  installFault,
  invoke,
  worktreeFixture,
} from "./storage-fixture.mjs";

const record = (f) => JSON.parse(readFileSync(f.meta, "utf8"));
const phase = (f) => record(f).phase;

function run(f) {
  const res = f.run();
  assert.equal(res.status, 0, res.stderr);
  assert.equal(JSON.parse(res.stdout).stepsExecuted, 1);
}

function assertRetained(f, reason, options = {}) {
  const res = f.prune(options.flags, options);
  assert.equal(res.exit, 1, JSON.stringify(res));
  assert.equal(res.reason, reason, res.hint);
  assert.equal(res.removed, false);
  assert.equal(res.pruned, false);
  assert.ok(existsSync(f.target));
  return res;
}

test("TC-PRN-01/02/03/12: completed and closed worktrees, preview, scoped removal and idempotence", async (t) => {
  const f = await worktreeFixture(t);
  assert.equal("cleanupTaskWorktree" in core, false);
  run(f);
  assertRetained(f, "NOT_TERMINAL");
  const neutral = await f.addTask({ mode: "none" });
  await f.close(neutral.id);
  assert.equal(f.prune([], {}, neutral.id).reason, "NOT_GIT_WORKTREE");
  const other = await f.addTask();
  const planned = core.resolveStorage({
    homeDir: f.home,
    ledgerOption: f.ledger,
  });
  const { worktreePath: otherPath } = await core.resolveWorkspaceRuntime(
    f.ledger,
    f.state().tasks.get(other.id),
    {
      ensure: true,
      storage: planned,
      projectSlug: f.slug,
    },
  );
  const from = join(f.root, "deliverable");
  mkdirSync(from);
  writeFileSync(join(from, "index.md"), "# Test\n");
  await core.proposeStage({
    ledgerDir: f.ledger,
    role: "dev",
    taskId: f.task.id,
    stageId: "work",
    fromDir: from,
  });
  assert.equal(f.state().tasks.get(f.task.id).status, "completed");
  const seq = f.state().latestSeq;
  const before = readFileSync(f.meta);
  const preview = f.prune(["--dry-run"]);
  assert.equal(preview.exit, 0, preview.hint);
  assert.equal(preview.status, "eligible");
  assert.equal(preview.removed, false);
  assert.equal(preview.pruned, false);
  assert.deepEqual(readFileSync(f.meta), before);
  const done = f.prune();
  assert.equal(done.exit, 0, done.hint);
  assert.deepEqual(
    [done.status, done.removed, done.pruned],
    ["removed", true, true],
  );
  assert.equal(f.prune().status, "alreadyRemoved");
  assert.equal(phase(f), "removed");
  assert.equal(f.state().latestSeq, seq);
  assert.equal(existsSync(f.target), false);
  assert.ok(existsSync(otherPath));
  assert.match(
    git(f.repo, "worktree", "list"),
    new RegExp(`task-${other.id}\\b`),
  );
  assert.equal(
    git(f.repo, "rev-parse", `silvermoon/task-${f.task.id}`),
    git(f.repo, "rev-parse", "main"),
  );
  await f.close(other.id);
  assert.equal(f.prune([], {}, other.id).status, "removed");
  assert.equal(f.prune([], {}, other.id).status, "alreadyRemoved");
});

test("TC-PRN-04/05: closure is not integration proof, and a tracking ref must match origin", async (t) => {
  const f = await worktreeFixture(t);
  const origin = join(f.root, "origin.git");
  git(f.root, "clone", "-q", "--bare", f.repo, origin);
  git(f.repo, "remote", "add", "origin", origin);
  git(f.repo, "fetch", "-q", "origin");
  run(f);
  assert.equal(record(f).integrationRef, "refs/remotes/origin/main");
  writeFileSync(join(f.target, "extra"), "unmerged");
  git(f.target, "add", "extra");
  git(f.target, "commit", "-qm", "Task commit");
  await f.close();
  assertRetained(f, "NOT_MERGED");
  git(f.repo, "merge", "--ff-only", `silvermoon/task-${f.task.id}`);
  assertRetained(f, "NOT_MERGED");
  git(f.repo, "push", "-q", "origin", "main");
  const merged = git(f.repo, "rev-parse", "main");
  const previous = git(f.repo, "rev-parse", "main^");
  git(f.repo, "update-ref", "refs/remotes/origin/main", previous);
  assertRetained(f, "UNVERIFIABLE");
  git(f.repo, "update-ref", "refs/remotes/origin/main", merged);
  git(f.repo, "remote", "set-url", "origin", join(f.root, "offline.git"));
  assertRetained(f, "UNVERIFIABLE");
  git(f.repo, "remote", "set-url", "origin", origin);
  assert.equal(f.prune().status, "removed");

  const uncertain = await worktreeFixture(t, { baseRef: "HEAD" });
  run(uncertain);
  await uncertain.close();
  assert.equal(record(uncertain).integrationRef, null);
  assertRetained(uncertain, "UNVERIFIABLE");
});

test("TC-PRN-06/07: refuses staged, unstaged, untracked, ignored, or uninspectable changes", async (t) => {
  const f = await worktreeFixture(t);
  run(f);
  await f.close();
  const file = join(f.target, "tracked");
  writeFileSync(file, "changed");
  assertRetained(f, "DIRTY");
  git(f.target, "add", "tracked");
  assertRetained(f, "DIRTY");
  git(
    f.target,
    "restore",
    "--source=HEAD",
    "--staged",
    "--worktree",
    "tracked",
  );
  const unknown = join(f.target, "untracked");
  writeFileSync(unknown, "keep");
  assertRetained(f, "DIRTY");
  unlinkSync(unknown);
  const secret = join(f.target, ".env");
  writeFileSync(secret, "private fixture");
  const ignored = assertRetained(f, "IGNORED_PRESENT");
  assert.match(ignored.hint, /"\.env"/);
  assert.equal(readFileSync(secret, "utf8"), "private fixture");
  renameSync(secret, join(f.root, "keep.env"));
  const cwd = f.target;
  for (const kind of ["assume-unchanged", "skip-worktree"]) {
    git(cwd, "update-index", `--${kind}`, "tracked");
    assertRetained(f, "UNVERIFIABLE");
    git(cwd, "update-index", `--no-${kind}`, "tracked");
  }
  const head = git(cwd, "rev-parse", "HEAD");
  git(
    cwd,
    "update-index",
    "--add",
    "--cacheinfo",
    `160000,${head},submodule-fixture`,
  );
  assertRetained(f, "UNVERIFIABLE");
  git(cwd, "update-index", "--force-remove", "submodule-fixture");
  const gitDir = record(f).gitDir;
  for (const operation of ["MERGE_HEAD", "CHERRY_PICK_HEAD", "rebase-merge"]) {
    const path = join(gitDir, operation);
    writeFileSync(path, head);
    assertRetained(f, "UNVERIFIABLE");
    unlinkSync(path);
  }
  git(f.repo, "switch", "-c", "conflict");
  writeFileSync(join(f.repo, "tracked"), "source edit\n");
  git(f.repo, "commit", "-qam", "Source edit");
  git(f.repo, "switch", "main");
  writeFileSync(file, "task edit\n");
  git(cwd, "commit", "-qam", "Task edit");
  const conflict = spawnSync("git", ["merge", "--no-edit", "conflict"], {
    cwd,
    encoding: "utf8",
  });
  assert.equal(conflict.status, 1, conflict.stderr);
  assert.match(git(cwd, "ls-files", "-u"), /tracked/);
  assertRetained(f, "UNVERIFIABLE");
  git(cwd, "merge", "--abort");
  git(f.repo, "merge", "--ff-only", `silvermoon/task-${f.task.id}`);
  git(cwd, "switch", "--detach", "HEAD");
  assertRetained(f, "WORKSPACE_MISMATCH");
  git(cwd, "switch", `silvermoon/task-${f.task.id}`);
  assert.equal(f.prune().status, "removed");
});

test("TC-PRN-08/09/10: preserves occupied, moved and unrelated registered worktrees", async (t) => {
  const f = await worktreeFixture(t);
  run(f);
  await f.close();
  assertRetained(f, "IN_USE", { cwd: f.target });
  writeFileSync(f.occupancy, '{"dispatchId":"orphan","workspaceRevision":1}\n');
  assertRetained(f, "IN_USE");
  assert.ok(existsSync(f.occupancy));
  unlinkSync(f.occupancy);
  git(f.repo, "worktree", "lock", f.target);
  assertRetained(f, "IN_USE");
  git(f.repo, "worktree", "unlock", f.target);
  const old = join(dirname(f.meta), ".worktree");
  mkdirSync(old);
  writeFileSync(join(old, "sentinel"), "old checkout");
  f.writeConfig({ worktreeDir: "../new-root" });
  assertRetained(f, "WORKSPACE_MISMATCH");
  f.writeConfig();
  const displaced = join(f.root, "displaced");
  renameSync(f.target, displaced);
  assert.equal(f.prune().reason, "WORKSPACE_MISMATCH");
  mkdirSync(f.target);
  writeFileSync(join(f.target, "replacement"), "keep");
  assert.notEqual(f.prune().exit, 0);
  assert.equal(readFileSync(join(f.target, "replacement"), "utf8"), "keep");
  renameSync(f.target, join(f.root, "replacement"));
  renameSync(displaced, f.target);
  const unrelated = join(f.root, "unrelated");
  git(f.repo, "worktree", "add", "-qb", "unrelated", unrelated);
  const unrelatedGitDir = git(unrelated, "rev-parse", "--absolute-git-dir");
  unlinkSync(join(unrelatedGitDir, "gitdir"));
  assertRetained(f, "OTHER_PRUNE_CANDIDATES");
  assert.ok(existsSync(unrelatedGitDir));
  assert.equal(readFileSync(join(old, "sentinel"), "utf8"), "old checkout");
});

test("TC-PRN-09: refuses to adopt or remove a rebuilt Git worktree with identical paths and branch", async (t) => {
  const f = await worktreeFixture(t, { baseRef: "main" });
  run(f);
  const before = readFileSync(f.meta);
  const { branch, gitDir } = record(f);
  git(f.repo, "worktree", "remove", f.target);
  git(f.repo, "worktree", "add", "--", f.target, branch);
  assert.equal(
    realpathSync(git(f.target, "rev-parse", "--absolute-git-dir")),
    gitDir,
  );
  assert.equal(
    git(f.target, "rev-parse", "HEAD"),
    git(f.repo, "rev-parse", "main"),
  );
  assert.equal(git(f.target, "status", "--porcelain"), "");
  const registration = git(f.repo, "worktree", "list", "--porcelain");
  const reuse = f.run();
  assert.notEqual(reuse.status, 0, reuse.stdout);
  assert.match(reuse.stderr, /WORKSPACE_MISMATCH.*instance marker/s);
  await f.close();
  for (const flags of [["--dry-run"], []]) {
    const result = assertRetained(f, "WORKSPACE_MISMATCH", { flags });
    assert.match(result.hint, /instance marker/);
    assert.deepEqual(readFileSync(f.meta), before);
    assert.equal(git(f.repo, "worktree", "list", "--porcelain"), registration);
    assert.equal(
      readFileSync(join(f.target, "tracked"), "utf8").trim(),
      "tracked",
    );
  }
  writeFileSync(
    join(gitDir, "silvermoon-worktree-instance"),
    "00000000-0000-4000-8000-000000000000\n",
  );
  assert.match(assertRetained(f, "WORKSPACE_MISMATCH").hint, /does not match/);
  assert.deepEqual(readFileSync(f.meta), before);
  assert.equal(git(f.repo, "worktree", "list", "--porcelain"), registration);
});

test("TC-PRN-06: successful Git status with a scan warning blocks preview and removal", async (t) => {
  const f = await worktreeFixture(t);
  run(f);
  await f.close();
  const before = readFileSync(f.meta);
  const removeCalls = join(f.root, "remove-calls");
  const warning =
    "warning: could not open directory 'private/': Permission denied";
  const preload = installFault(
    f.root,
    (fs, cp, { removeCalls, warning }) => {
      const spawn = cp.spawnSync;
      cp.spawnSync = (bin, args, options) => {
        if (
          bin === "git" &&
          args.includes("status") &&
          args.includes("--porcelain=v1")
        ) {
          return {
            status: 0,
            stdout: Buffer.alloc(0),
            stderr: Buffer.from(`${warning}\n`),
          };
        }
        if (
          bin === "git" &&
          args.includes("worktree") &&
          args.includes("remove")
        )
          fs.appendFileSync(removeCalls, "remove\n");
        return spawn(bin, args, options);
      };
    },
    { removeCalls, warning },
  );
  for (const flags of [["--dry-run"], []]) {
    const result = assertRetained(f, "UNVERIFIABLE", { flags, preload });
    assert.match(result.hint, /cannot verify a complete Git status scan/i);
    assert.ok(result.hint.includes(warning), result.hint);
    assert.ok(result.hint.includes(f.target), result.hint);
    assert.deepEqual(readFileSync(f.meta), before);
    assert.equal(phase(f), "ready");
    assert.equal(existsSync(removeCalls), false);
  }
});

test("TC-PRN-11/14/15: final check, Git failures, and durable recovery do not repeat removal", async (t) => {
  const f = await worktreeFixture(t, {
    externalParent: process.platform === "win32" ? tmpdir() : undefined,
  });
  run(f);
  await f.close();
  const removeCalls = join(f.root, "remove-calls");
  const lateChange = installFault(
    f.root,
    (fs, cp, { late, removeCalls }) => {
      const spawn = cp.spawnSync;
      let injected = false;
      cp.spawnSync = (bin, args, options) => {
        if (
          bin === "git" &&
          args.includes("remove") &&
          args.includes("worktree")
        )
          fs.appendFileSync(removeCalls, "remove\n");
        const result = spawn(bin, args, options);
        if (
          !injected &&
          bin === "git" &&
          args.includes("prune") &&
          args.includes("--dry-run")
        ) {
          injected = true;
          fs.writeFileSync(late, "late untracked change");
        }
        return result;
      };
    },
    { late: join(f.target, "late"), removeCalls },
  );
  const stopped = assertRetained(f, "DIRTY", { preload: lateChange });
  assert.equal(stopped.status, "skipped");
  assert.equal(existsSync(removeCalls), false);
  assert.equal(phase(f), "ready");
  unlinkSync(join(f.target, "late"));

  function fault({ writePhase, gitOperation }) {
    return installFault(
      f.root,
      (fs, cp, { meta, removeCalls, writePhase, gitOperation }) => {
        const spawn = cp.spawnSync;
        const rename = fs.renameSync;
        fs.renameSync = (from, to) => {
          if (
            to === meta &&
            JSON.parse(fs.readFileSync(from, "utf8")).phase === writePhase
          ) {
            throw Object.assign(
              new Error(`fixture blocked metadata phase ${writePhase}`),
              { code: "EACCES" },
            );
          }
          return rename(from, to);
        };
        cp.spawnSync = (bin, args, options) => {
          if (
            bin === "git" &&
            args.includes("worktree") &&
            !args.includes("--dry-run")
          ) {
            if (args.includes("remove"))
              fs.appendFileSync(removeCalls, "remove\n");
            if (gitOperation && args.includes(gitOperation)) {
              return {
                status: 91,
                stderr: Buffer.from(`fixture blocked ${gitOperation}`),
              };
            }
          }
          return spawn(bin, args, options);
        };
      },
      { meta: f.meta, removeCalls, writePhase, gitOperation },
    );
  }

  const before = assertRetained(f, "PATH_ACCESS", {
    preload: fault({ writePhase: "removing" }),
  });
  assert.equal(before.status, "failed");
  assert.equal(existsSync(removeCalls), false);
  assert.equal(phase(f), "ready");
  const failedRemove = assertRetained(f, "GIT_FAILED", {
    preload: fault({ gitOperation: "remove" }),
  });
  assert.equal(failedRemove.status, "failed");
  assert.equal(phase(f), "removing");
  const legacyCheckout = realpathSync(f.target);
  if (legacyCheckout !== record(f).worktreeRealPath) {
    writeFileSync(
      f.meta,
      JSON.stringify({
        ...record(f),
        worktreeRealPath: legacyCheckout,
      }),
    );
  }
  const interrupted = f.prune([], {
    preload: fault({ writePhase: "prunePending" }),
  });
  assert.deepEqual(
    [
      interrupted.status,
      interrupted.reason,
      interrupted.removed,
      interrupted.pruned,
    ],
    ["failed", "PATH_ACCESS", true, false],
  );
  assert.equal(existsSync(f.target), false);
  assert.equal(phase(f), "removing");
  const failedPrune = f.prune([], {
    preload: fault({ gitOperation: "prune" }),
  });
  assert.deepEqual(
    [
      failedPrune.status,
      failedPrune.reason,
      failedPrune.removed,
      failedPrune.pruned,
    ],
    ["failed", "GIT_FAILED", true, false],
  );
  assert.equal(phase(f), "prunePending");
  const after = f.prune([], { preload: fault({ writePhase: "removed" }) });
  assert.deepEqual(
    [after.status, after.reason, after.removed, after.pruned],
    ["failed", "PATH_ACCESS", true, true],
  );
  assert.equal(phase(f), "prunePending");
  const recovery = f.prune([], { preload: fault({}) });
  assert.deepEqual(
    [recovery.status, recovery.removed, recovery.pruned],
    ["removed", true, true],
  );
  assert.equal(readFileSync(removeCalls, "utf8"), "remove\nremove\n");
  assert.equal(phase(f), "removed");
  assert.equal(f.state().tasks.get(f.task.id).status, "closed");
});

test("TC-PRN-13: closing a running task retains occupancy until the worker exits", async (t) => {
  const f = await worktreeFixture(t, {
    adapterSource: `
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
for await (const chunk of process.stdin) void chunk;
const home = process.env.SILVERMOON_HOME;
writeFileSync(join(home, "started"), "worker started");
const deadline = Date.now() + 20000;
while (!existsSync(join(home, "exit")) && Date.now() < deadline) await setTimeout(30);
`,
  });
  const child = f.runAsync();
  let errors = "";
  child.stderr.setEncoding("utf8").on("data", (chunk) => {
    errors += chunk;
  });
  child.stdout.resume();
  const exited = once(child, "close");
  try {
    for (
      let i = 0;
      i < 250 &&
      !existsSync(join(f.home, "started")) &&
      child.exitCode === null;
      i++
    )
      await sleep(30);
    assert.ok(existsSync(join(f.home, "started")), errors);
    const before = readFileSync(f.occupancy);
    await f.close();
    assert.equal(f.state().tasks.get(f.task.id).status, "closed");
    assertRetained(f, "IN_USE", { flags: ["--dry-run"] });
    assertRetained(f, "IN_USE");
    const alias = join(f.root, "ledger-alias");
    symlinkSync(
      f.ledger,
      alias,
      process.platform === "win32" ? "junction" : "dir",
    );
    const throughAlias = invoke(f.home, [
      "prune-worktrees",
      "--ledger",
      alias,
      "--task",
      f.task.id,
      "--json",
    ]);
    assert.equal(throughAlias.status, 1, throughAlias.stderr);
    assert.match(JSON.parse(throughAlias.stdout).hint, /OS mutex/);
    assert.deepEqual(readFileSync(f.occupancy), before);
  } finally {
    writeFileSync(join(f.home, "exit"), "release worker");
    assert.equal((await exited)[0], 0, errors);
  }
  assert.equal(existsSync(f.occupancy), false);
  assert.equal(f.prune().status, "removed");
});
