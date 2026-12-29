import assert from "node:assert/strict";
import childProcess, { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  mkdir,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { delimiter, join, resolve } from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import "./fixtures/ipab-setup.mjs";
import { runMechanicalJob } from "../lib/core.mjs";
import { computeNextAction } from "../src/dual-loop.mjs";
import {
  loadLedgerState,
  readEvents,
  withExclusiveLock,
} from "../src/events.mjs";
import { persistIpabObject } from "../src/ipab-store.mjs";
import {
  createTask,
  importPreset,
  initProject,
  proposeStage,
  retryStage,
  setRoleModel,
} from "../src/operations.mjs";
import {
  createLandingExecutor,
  landingTarget,
} from "../src/proposer-landing.mjs";

const proposerCid = `bafybei${"a".repeat(52)}`;
const artifactCid = `bafybei${"b".repeat(52)}`;
const githubRepo = "https://github.com/test-org/landing-test.git";
const fixtureToken = "unpublished-test-token";
const check = { name: "test", appId: 481 };
const branch = "main";

function git(cwd, ...args) {
  return execFileSync(
    "git",
    [
      "-c",
      "core.hooksPath=/dev/null",
      "-c",
      "protocol.file.allow=always",
      ...args,
    ],
    {
      cwd,
      encoding: "utf8",
      env: {
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
        GIT_AUTHOR_NAME: "Landing fixture",
        GIT_AUTHOR_EMAIL: "landing@example.invalid",
        GIT_COMMITTER_NAME: "Landing fixture",
        GIT_COMMITTER_EMAIL: "landing@example.invalid",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  ).trim();
}

async function fixture(t, { conflict = false } = {}) {
  const root = resolve(".test-tmp", `landing-${randomUUID()}`);
  await mkdir(root, { recursive: true });
  t.after(() => rm(root, { recursive: true, force: true }));
  const workspace = join(await realpath(root), "workspace");
  const remote = join(await realpath(root), "target.git");
  const scratchRoot = join(root, "sandbox");
  await mkdir(workspace);
  git(root, "init", "--bare", "--template=", "-b", branch, remote);
  git(workspace, "init", "--template=", "-b", branch);
  const commit = async (text) => {
    await writeFile(join(workspace, "README"), text);
    git(workspace, "add", "--", "README");
    git(workspace, "commit", "-m", text);
    return git(workspace, "rev-parse", "HEAD");
  };
  await commit("earlier");
  const original = await commit("initial");
  const candidateSha = await commit("reviewed");
  git(workspace, "switch", "--detach", original);
  const initial = conflict ? await commit("conflict") : original;
  git(workspace, "push", "--", remote, `${initial}:refs/heads/${branch}`);
  const unreviewed = await commit("unreviewed");
  const candidate = {
    sha: candidateSha,
    stageId: "implementation",
    consensusId: 70,
    artifactCid,
  };
  return {
    root,
    remote,
    workspace,
    scratchRoot,
    candidate,
    unreviewed,
    initial,
  };
}

function binding(remote, mode = "git-ff", requiredChecks = []) {
  const params = { remote, branch };
  const entry = {
    ...params,
    cid: proposerCid,
    operation: "landing/v1",
    mode,
    requiredChecks,
  };
  const env = {
    SILVERMOON_PROPOSER_TARGETS: JSON.stringify([entry]),
    SILVERMOON_PROPOSER_GITHUB_TOKEN: fixtureToken,
  };
  return {
    params,
    entry,
    env,
    target: landingTarget(proposerCid, params, env),
  };
}

const tip = ({ remote }) => git(remote, "rev-parse", `refs/heads/${branch}`);
const evidence = (result) => {
  assert.equal(result.outcome, "proposed", JSON.stringify(result));
  assert.match(result.files["index.md"], /Landing evidence/u);
  return JSON.parse(result.files["evidence.json"]);
};

test("target capability is exact, immutable, and independent of Check authorization", async () => {
  const { entry, params, target } = binding(githubRepo, "github-pr", [check]);
  assert.ok(Object.isFrozen(target.requiredChecks[0]));
  const authorize = (entries) =>
    landingTarget(proposerCid, params, {
      SILVERMOON_PROPOSER_TARGETS: JSON.stringify(entries),
    });
  assert.equal(authorize([entry, entry]), null);
  assert.equal(
    authorize([entry, { ...entry, remote: githubRepo.replace(/\.git$/u, "") }]),
    null,
  );
  assert.equal(authorize([{ ...entry, branch: "main*" }]), null);
  assert.equal(authorize([{ ...entry, mode: "git-ff" }]), null);
  assert.equal(
    authorize([
      {
        ...entry,
        remote: "https://token@github.com/test-org/landing-test.git",
      },
    ]),
    null,
  );
  assert.equal(
    authorize([{ ...entry, requiredChecks: [{ name: "test", appId: -1 }] }]),
    null,
  );
  assert.equal(
    landingTarget(proposerCid, params, {
      SILVERMOON_CHECK_REMOTES: JSON.stringify([githubRepo]),
    }),
    null,
  );
  assert.deepEqual(
    await createLandingExecutor()({ params, target: { ...target } }),
    {
      outcome: "denied",
      code: "target-denied",
    },
  );
});

test("real Git fast-forwards the frozen candidate and re-observes without writing", async (t) => {
  const f = await fixture(t);
  const execute = createLandingExecutor({ scratchRoot: f.scratchRoot });
  const args = { ...f, ...binding(f.remote) };
  let writes = 0;
  const beforeWrite = () => {
    assert.equal(tip(f), f.initial);
    writes++;
  };
  assert.equal(git(f.workspace, "rev-parse", "HEAD"), f.unreviewed);
  const landed = evidence(await execute({ ...args, beforeWrite }));
  assert.equal(tip(f), f.candidate.sha);
  assert.equal(landed.method, "fast-forward");
  assert.equal(landed.initialTip, f.initial);
  assert.equal(landed.landedSha, f.candidate.sha);
  assert.deepEqual(landed.upstream, {
    stageId: "implementation",
    consensusId: 70,
    artifactCid,
  });
  for (const mode of ["execute", "observe"]) {
    const observed = evidence(await execute({ ...args, mode, beforeWrite }));
    assert.equal(observed.method, "already-present");
    assert.equal(observed.landedSha, f.candidate.sha);
  }
  assert.equal(writes, 1);
});

test("Git common-dir accepts mixed Windows separators but rejects invalid paths", async (t) => {
  const f = await fixture(t);
  const commonDir = git(
    f.workspace,
    "rev-parse",
    "--path-format=absolute",
    "--git-common-dir",
  );
  const windows = process.platform === "win32";
  assert.equal(
    commonDir,
    windows
      ? `${f.workspace.replaceAll("\\", "/")}/.git`
      : join(f.workspace, ".git"),
  );
  const { spawn } = childProcess;
  let reported = commonDir;
  const commonDirOutput = t.mock.method(
    childProcess,
    "spawn",
    (command, args, options) => {
      if (command === "git" && args.includes("--git-common-dir")) {
        return spawn(
          process.execPath,
          ["-e", "console.log(process.argv[1])", reported],
          options,
        );
      }
      return spawn(command, args, options);
    },
  );
  syncBuiltinESMExports();
  t.after(() => {
    commonDirOutput.mock.restore();
    syncBuiltinESMExports();
  });
  const execute = createLandingExecutor({ scratchRoot: f.scratchRoot });
  let writes = 0;
  const args = { ...f, ...binding(f.remote), beforeWrite: () => writes++ };
  for (const invalid of [
    ".git",
    `${commonDir}/../.git`,
    `${commonDir}${delimiter}${commonDir}`,
    `${commonDir}\tinvalid`,
  ]) {
    reported = invalid;
    assert.deepEqual(await execute(args), {
      outcome: "denied",
      code: "invalid-binding",
    });
    assert.equal(tip(f), f.initial);
  }
  assert.equal(writes, 0);
  reported = windows ? `${f.workspace}/.git` : commonDir;
  assert.equal(evidence(await execute(args)).landedSha, f.candidate.sha);
  assert.equal(tip(f), f.candidate.sha);
  assert.equal(writes, 1);
});

test("real Git detects conflict and interrupted attempts without advancing refs", async (t) => {
  const f = await fixture(t, { conflict: true });
  const execute = createLandingExecutor({ scratchRoot: f.scratchRoot });
  const args = { ...f, ...binding(f.remote), beforeWrite: () => assert.fail() };
  assert.equal((await execute(args)).diagnostic.code, "merge-conflict");
  assert.deepEqual((await execute({ ...args, mode: "observe" })).diagnostic, {
    code: "interrupted",
    step: "recovery",
    observed: {
      candidate: f.candidate.sha,
      tip: f.initial,
      writeState: "none",
    },
  });
  assert.equal(tip(f), f.initial);
});

for (const race of ["delete", "replace"]) {
  test(`real Git fast-forward cannot ${race === "delete" ? "recreate a deleted target" : "overwrite a competing target"}`, async (t) => {
    const f = await fixture(t);
    const execute = createLandingExecutor({ scratchRoot: f.scratchRoot });
    const ref = `refs/heads/${branch}`;
    // The competing commit is also an ancestor of the candidate. A plain
    // fast-forward would accept it, but it is not the tip we authorized.
    const other = git(f.remote, "rev-parse", `${f.initial}^`);
    let writes = 0;
    const result = await execute({
      ...f,
      ...binding(f.remote),
      beforeWrite: () => {
        writes++;
        if (race === "delete") git(f.remote, "update-ref", "-d", ref);
        else git(f.remote, "update-ref", ref, other);
      },
    });
    assert.equal(writes, 1);
    assert.equal(result.outcome, "fallback");
    assert.equal(result.diagnostic.code, "judgment-required");
    if (race === "delete")
      assert.throws(() => git(f.remote, "show-ref", "--verify", ref));
    else assert.equal(tip(f), other);
  });
}

test("real Git refuses local target aliases and propagates beforeWrite revocation", async (t) => {
  const f = await fixture(t);
  const execute = createLandingExecutor({ scratchRoot: f.scratchRoot });
  const revoked = new Error("test guard");
  await assert.rejects(
    execute({
      ...f,
      ...binding(f.remote),
      beforeWrite: () => {
        throw revoked;
      },
    }),
    (error) => error === revoked,
  );
  if (process.platform !== "win32") {
    const alias = join(f.root, "alias.git");
    await symlink(f.remote, alias, "dir");
    assert.equal(
      (
        await execute({
          ...f,
          ...binding(alias),
          beforeWrite: () => assert.fail(),
        })
      ).code,
      "target-denied",
    );
  }
  assert.equal(tip(f), f.initial);
});

function githubFixture(
  f,
  {
    existing = true,
    wrongSha = false,
    wrongLandedSha = false,
    wrongApp = false,
    loseMerge = false,
    beforeMergeResponse,
    mergedPrNumber = 12,
    redirected = false,
    protectionStatus = 200,
    protectionOverride,
    mergeableState = "clean",
    closed = false,
    denyMerge = false,
    truncated = false,
    ciFailure = false,
  } = {},
) {
  const calls = [];
  const writes = [];
  const { sha } = f.candidate;
  const headName = `silvermoon/landing/${sha}`;
  if (existing)
    git(f.workspace, "push", "--", f.remote, `${sha}:refs/heads/${headName}`);
  let exists = existing;
  let merged;
  const identity = { full_name: "test-org/landing-test" };
  const pull = () => ({
    number: merged ? mergedPrNumber : 12,
    state: merged || closed ? "closed" : "open",
    base: { ref: branch, sha: f.initial, repo: identity },
    head: { ref: headName, sha, repo: identity },
    draft: false,
    merged: !!merged,
    mergeable: true,
    mergeable_state: mergeableState,
    merge_commit_sha: merged ?? null,
  });
  const enabled = (value) => ({ enabled: value });
  const json = (body, status = 200, headers) =>
    Response.json(body, { status, headers });
  const fetch = async (rawUrl, options) => {
    const url = new URL(rawUrl);
    assert.equal(url.origin, "https://api.github.com");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.authorization, `Bearer ${fixtureToken}`);
    assert.ok(options.signal instanceof AbortSignal);
    assert.ok(url.pathname.startsWith("/repos/test-org/landing-test"));
    const path = url.pathname.slice("/repos/test-org/landing-test".length);
    calls.push([options.method, path, url.searchParams]);
    if (options.method === "GET") {
      if (redirected) throw new TypeError("SENSITIVE redirect response");
      if (path === "")
        return json({
          ...identity,
          allow_merge_commit: true,
          archived: false,
          disabled: false,
        });
      if (path === "/rules/branches/main") return json([]);
      if (path === "/branches/main/protection") {
        if (protectionStatus !== 200)
          return json(
            { message: "SENSITIVE untrusted error" },
            protectionStatus,
          );
        return json({
          required_status_checks: {
            strict: true,
            checks: [{ context: check.name, app_id: check.appId }],
            contexts: [check.name],
          },
          enforce_admins: enabled(true),
          allow_force_pushes: enabled(false),
          allow_deletions: enabled(false),
          required_linear_history: enabled(false),
          lock_branch: enabled(false),
          required_pull_request_reviews: {
            required_approving_review_count: 1,
            dismiss_stale_reviews: true,
          },
          ...protectionOverride,
        });
      }
      if (path === "/pulls") {
        assert.equal(url.searchParams.get("state"), "all");
        assert.equal(url.searchParams.get("head"), `test-org:${headName}`);
        return json(exists ? [pull()] : []);
      }
      if (path === `/pulls/${pull().number}`) return json(pull());
      const match = /^\/commits\/([a-f0-9]{40})\/check-runs$/u.exec(path);
      if (match) {
        if (truncated)
          return json(
            {
              total_count: 2100,
              check_runs: Array.from({ length: 100 }, () => ({})),
            },
            200,
            { link: '<https://untrusted.invalid/outside>; rel="next"' },
          );
        const revision = match[1];
        const afterLanding = revision === merged;
        const head =
          afterLanding && wrongLandedSha
            ? sha
            : !afterLanding && wrongSha
              ? f.initial
              : revision;
        return json({
          total_count: 1,
          check_runs: [
            {
              id: afterLanding ? 800 : 700,
              name: check.name,
              app: { id: wrongApp ? 552 : check.appId },
              head_sha: head,
              status: "completed",
              conclusion: ciFailure ? "failure" : "success",
            },
          ],
        });
      }
    } else {
      writes.push([options.method, path, JSON.parse(options.body)]);
      if (path === "/pulls" && options.method === "POST") {
        assert.equal(git(f.remote, "rev-parse", `refs/heads/${headName}`), sha);
        exists = true;
        return json(pull(), 201);
      }
      if (path === "/pulls/12/merge" && options.method === "PUT") {
        assert.deepEqual(JSON.parse(options.body), {
          sha,
          merge_method: "merge",
        });
        beforeMergeResponse?.(options.signal);
        if (denyMerge) return json({}, 403);
        git(f.workspace, "switch", "--detach", f.initial);
        git(f.workspace, "merge", "--no-ff", "-m", "protected merge", sha);
        merged = git(f.workspace, "rev-parse", "HEAD");
        git(
          f.workspace,
          "push",
          "--",
          f.remote,
          `${merged}:refs/heads/${branch}`,
        );
        if (loseMerge) throw new TypeError("SENSITIVE lost response");
        return json({ merged: true, sha: merged });
      }
    }
    assert.fail(`${options.method} ${path}`);
  };
  const config = binding(githubRepo, "github-pr", [check]);
  const args = { ...f, ...config };
  const execute = createLandingExecutor({
    fetch,
    githubGitRemote: f.remote,
    scratchRoot: f.scratchRoot,
    env: config.env,
    // Let a pending first poll use up the budget without waiting in wall time.
    now: () => 0,
    pause: async () => assert.fail("unexpected CI polling"),
    budgetMs: 4_999,
  });
  return { execute, args, calls, writes, headName, fetch };
}

test("GitHub creates an exact head and PR, verifies post-merge CI, and later only reads", async (t) => {
  const f = await fixture(t);
  const { execute, args, calls, writes } = githubFixture(f, {
    existing: false,
  });
  let authorized = 0;
  const beforeWrite = () => authorized++;
  const report = evidence(await execute({ ...args, beforeWrite }));
  assert.equal(authorized, 3);
  assert.deepEqual(
    writes.map(([method]) => method),
    ["POST", "PUT"],
  );
  assert.equal(report.method, "merged");
  assert.equal(report.prNumber, 12);
  assert.equal(report.landedSha, tip(f));
  assert.deepEqual(report.prChecks, [
    { ...check, sha: f.candidate.sha, runId: 700, conclusion: "success" },
  ]);
  assert.deepEqual(report.checks, [
    { ...check, sha: tip(f), runId: 800, conclusion: "success" },
  ]);
  assert.equal(
    evidence(await execute({ ...args, mode: "observe", beforeWrite })).method,
    "already-present",
  );
  assert.equal(authorized, 3);
  assert.equal(writes.length, 2);
  assert.ok(calls.length > 2);
});

async function mechanicalGitHub(t, f, { fetch, args: { entry } }) {
  const ledgerDir = join(f.root, "ledger");
  const draft = join(f.root, "implementation");
  const skillRoot = resolve(import.meta.dirname, "..");
  const { spawn } = childProcess;
  const gitTransport = t.mock.method(
    childProcess,
    "spawn",
    (command, args, options) => {
      if (command === "git" && args.includes(githubRepo)) {
        return spawn(
          command,
          [
            "-c",
            "protocol.file.allow=always",
            ...args.map((arg) => (arg === githubRepo ? f.remote : arg)),
          ],
          options,
        );
      }
      return spawn(command, args, options);
    },
  );
  syncBuiltinESMExports();
  t.after(() => {
    gitTransport.mock.restore();
    syncBuiltinESMExports();
  });
  t.mock.method(globalThis, "fetch", fetch);
  await initProject({
    ledgerDir,
    slug: "github-fence",
    goal: "Test a GitHub write",
  });
  await importPreset({ ledgerDir, skillRoot, presetRef: "software-dev" });
  const cid = await persistIpabObject(
    join(skillRoot, "presets/software-dev-mechanical/proposers/landing"),
  );
  for (const [key, value] of Object.entries({
    SILVERMOON_PROPOSER_TARGETS: JSON.stringify([{ ...entry, cid }]),
    SILVERMOON_HOME: join(f.root, "home"),
  })) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
  await setRoleModel({
    ledgerDir,
    harness: "copilot",
    role: "dev",
    model: "fixture",
  });
  const { id: taskId } = await createTask({
    ledgerDir,
    title: "Mechanical GitHub landing",
    activate: true,
    workspace: { mode: "dir", path: f.workspace },
    towerJson: {
      stages: [
        { id: "implementation", proposer: "dev", approvers: [] },
        {
          id: "landing",
          proposer: "dev",
          approvers: ["user"],
          mechanicalProposer: {
            cid,
            bind: {
              remote: { const: githubRepo },
              branch: { const: branch },
              candidate: { input: "implementation" },
            },
          },
        },
      ],
    },
  });
  await mkdir(draft);
  await writeFile(join(draft, "index.md"), "Frozen implementation candidate.");
  await writeFile(
    join(draft, "candidate.json"),
    JSON.stringify({ sha: f.candidate.sha }),
  );
  await proposeStage({
    ledgerDir,
    taskId,
    stageId: "implementation",
    role: "dev",
    fromDir: draft,
  });
  const state = () => loadLedgerState(ledgerDir);
  const next = () =>
    computeNextAction(state(), { ledgerDir, adapter: "copilot" });
  const retry = () =>
    retryStage({
      ledgerDir,
      taskId,
      stageId: "landing",
      reason: "Test fresh basis.",
    });
  const run = async (decision) => {
    const [packet] = (await next()).parallelizable;
    assert.equal(packet.action, "mechanical-propose");
    const result = await withExclusiveLock(
      join(ledgerDir, ".runner.lock"),
      ({ ownerToken }) =>
        runMechanicalJob(ledgerDir, packet, ownerToken, {
          githubToken: fixtureToken,
          runtimeForChecks: () => ({
            remotes: [],
            observe: async () => ({ cid }),
          }),
        }),
      { runnerInfo: { adapter: "copilot", concurrency: 1 } },
    );
    assert.equal(result.decision, decision);
    return packet.basisCid;
  };
  const report = async () =>
    JSON.parse(
      await readFile(
        join(ledgerDir, "tasks", taskId, "landing", "evidence.json"),
        "utf8",
      ),
    );
  const events = () =>
    readEvents(ledgerDir).filter(
      ({ payload }) =>
        payload.taskId === taskId && payload.stageId === "landing",
    );
  const stage = () => {
    const result = JSON.parse(
      execFileSync(
        process.execPath,
        [
          join(skillRoot, "bin", "silvermoon.mjs"),
          "worker",
          "--as",
          "dev",
          "--ledger",
          ledgerDir,
          "show-task",
          "--task",
          taskId,
          "--json",
        ],
        { encoding: "utf8" },
      ),
    );
    return result.task.stages.find(({ stageId }) => stageId === "landing");
  };
  return { next, retry, run, report, events, stage };
}

test("GitHub lost merge response settles the fence after exact PR proof and proposes with landed CI", async (t) => {
  const f = await fixture(t);
  const transport = githubFixture(f, { loseMerge: true });
  const { writes } = transport;
  const { run, retry, report, events, stage } = await mechanicalGitHub(
    t,
    f,
    transport,
  );
  const first = await run("proposed");
  const landedSha = tip(f);
  assert.notEqual(landedSha, f.candidate.sha);
  const firstReport = await report();
  assert.equal(firstReport.method, "merged");
  assert.equal(firstReport.prNumber, 12);
  assert.equal(firstReport.landedSha, landedSha);
  assert.equal(firstReport.checks[0].sha, landedSha);
  assert.equal(stage().proposalSource, "mechanical");
  await retry();
  assert.notEqual(await run("proposed"), first);
  assert.equal((await report()).method, "already-present");
  assert.equal((await report()).landedSha, landedSha);
  assert.equal(stage().mechanical.state, "proposed");
  assert.deepEqual(
    writes.map(([method]) => method),
    ["PUT"],
  );
  const proposals = events().filter(({ type }) => type === "stage.proposed");
  assert.deepEqual(
    proposals.map(({ payload }) => payload.source),
    ["mechanical", "mechanical"],
  );
});

test("GitHub total deadline during merge blocks Worker handoff and writes on a new basis", async (t) => {
  const f = await fixture(t);
  const deadline = new AbortController();
  const originalTimeout = AbortSignal.timeout;
  const timeout = t.mock.method(AbortSignal, "timeout", (ms) =>
    ms === 15 * 60_000 ? deadline.signal : originalTimeout(ms),
  );
  const transport = githubFixture(f, {
    beforeMergeResponse(signal) {
      deadline.abort(
        new DOMException("Fixture total deadline", "TimeoutError"),
      );
      signal.throwIfAborted();
    },
  });
  const { writes } = transport;
  const { next, run, retry, events, stage } = await mechanicalGitHub(
    t,
    f,
    transport,
  );
  const first = await run("blocked");
  assert.deepEqual((await next()).parallelizable, []);
  assert.equal(stage().mechanical.code, "write-unconfirmed");
  timeout.mock.restore();
  await retry();
  assert.notEqual(await run("blocked"), first);
  assert.deepEqual((await next()).parallelizable, []);
  assert.equal(stage().proposalSource, null);
  assert.deepEqual(
    events()
      .filter(({ type }) => type === "mechanical.finished")
      .map(({ payload }) => [payload.outcome, payload.code]),
    [
      ["blocked", "write-unconfirmed"],
      ["blocked", "write-unconfirmed"],
    ],
  );
  assert.ok(!events().some(({ type }) => type === "stage.proposed"));
  assert.deepEqual(
    writes.map(([method]) => method),
    ["PUT"],
  );
  assert.equal(tip(f), f.initial);
});

test("GitHub lost merge response does not settle against a different PR", async (t) => {
  const f = await fixture(t);
  const transport = githubFixture(f, {
    loseMerge: true,
    mergedPrNumber: 13,
  });
  const { writes } = transport;
  const { next, run, events } = await mechanicalGitHub(t, f, transport);
  await run("blocked");
  assert.deepEqual((await next()).parallelizable, []);
  const { payload } = events().find(
    ({ type }) => type === "mechanical.finished",
  );
  assert.equal(payload.code, "write-unconfirmed");
  assert.notEqual(tip(f), f.initial);
  assert.deepEqual(
    writes.map(([method]) => method),
    ["PUT"],
  );
});

test("GitHub branch-creation lease never replaces a competing head", async (t) => {
  const f = await fixture(t);
  const { execute, args, headName, writes } = githubFixture(f, {
    existing: false,
  });
  let authorized = 0;
  const result = await execute({
    ...args,
    beforeWrite() {
      authorized++;
      git(
        f.workspace,
        "push",
        "--",
        f.remote,
        `${f.initial}:refs/heads/${headName}`,
      );
    },
  });
  assert.equal(result.diagnostic.code, "judgment-required");
  assert.equal(authorized, 1);
  assert.equal(writes.length, 0);
  assert.equal(git(f.remote, "rev-parse", `refs/heads/${headName}`), f.initial);
  assert.equal(tip(f), f.initial);
});

test("GitHub read-only recovery stays read-only and bounds incomplete pagination", async (t) => {
  const f = await fixture(t);
  const { execute, args, calls, writes } = githubFixture(f, {
    truncated: true,
  });
  const beforeWrite = () => assert.fail();
  const recovered = await execute({ ...args, beforeWrite, mode: "observe" });
  assert.equal(recovered.diagnostic.code, "interrupted");
  const result = await execute({ ...args, beforeWrite });
  assert.equal(result.diagnostic.code, "evidence-incomplete");
  assert.equal(writes.length, 0);
  assert.deepEqual(
    calls
      .filter(([, path]) => path.endsWith("/check-runs"))
      .map(([, , query]) => Number(query.get("page"))),
    Array.from({ length: 20 }, (_, index) => index + 1),
  );
});

test("GitHub request deadline and explicit cancellation reach the injected transport", async (t) => {
  const f = await fixture(t);
  const { env, ...configured } = binding(githubRepo, "github-pr", [check]);
  const abort = new AbortController();
  const cancelled = new Error("cancelled");
  let seen = 0;
  const execute = createLandingExecutor({
    fetch: async (_url, { signal }) => {
      seen++;
      if (seen === 2) abort.abort(cancelled);
      await sleep(10_000, undefined, { signal });
      assert.fail("request was not cancelled");
    },
    requestMs: 200,
    githubGitRemote: f.remote,
    scratchRoot: f.scratchRoot,
    env,
  });
  const args = { ...f, ...configured, beforeWrite: () => assert.fail() };
  assert.equal((await execute(args)).diagnostic.code, "external-unavailable");
  await assert.rejects(
    execute({ ...args, signal: abort.signal }),
    (error) => error === cancelled,
  );
  assert.equal(seen, 2);
});

test("GitHub rejects wrong SHA/source, unsupported policy, closed PR and permission failures", async (t) => {
  for (const [options, outcome, code, writeCount = 0] of [
    [{ wrongSha: true }, "fallback", "ci-timeout"],
    [{ wrongApp: true }, "fallback", "ci-timeout"],
    [{ ciFailure: true }, "fallback", "ci-failed"],
    [{ closed: true }, "fallback", "judgment-required"],
    [{ mergeableState: "blocked" }, "fallback", "judgment-required"],
    [
      { protectionOverride: { enforce_admins: { enabled: false } } },
      "fallback",
      "policy-unsupported",
    ],
    [{ protectionStatus: 403 }, "denied", "permission-denied"],
    [{ redirected: true }, "fallback", "external-unavailable"],
    [{ denyMerge: true }, "denied", "permission-denied", 1],
    [{ wrongLandedSha: true }, "fallback", "ci-timeout", 1],
  ]) {
    await t.test(JSON.stringify(options), async (t) => {
      const f = await fixture(t);
      const { execute, args, writes } = githubFixture(f, options);
      let authorized = 0;
      const result = await execute({
        ...args,
        beforeWrite: () => authorized++,
      });
      assert.equal(result.outcome, outcome);
      assert.equal(result.code ?? result.diagnostic?.code, code);
      assert.equal(JSON.stringify(result).includes("SENSITIVE"), false);
      assert.equal(writes.length, writeCount);
      assert.equal(authorized, writeCount);
      if (!options.wrongLandedSha) assert.equal(tip(f), f.initial);
    });
  }
});
