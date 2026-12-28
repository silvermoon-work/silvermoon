import assert from "node:assert/strict";
import { execFile, execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import {
  readFile,
  mkdir,
  mkdtemp,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { connect, createServer } from "node:net";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { build } from "esbuild";
import { loadCheckBundle } from "../../src/check-bundle.mjs";
import { collectProposalFiles } from "../../src/check-facts.mjs";
import { computeDirectoryCid } from "../../src/cid.mjs";
import { checkDigest } from "../../src/check-json.mjs";
import {
  executeAuthorizedCheck,
  startCheckThread,
} from "../../src/check-execution.mjs";
import { createTrustObserver, recheckTrust } from "../../src/check-trust.mjs";
import {
  checkoutIpabObject,
  localIpabTrustReader,
  persistIpabObject,
  verifyIpabRetention,
  verifyObjectTree,
} from "../../src/ipab-store.mjs";
import { writeBundleManifest } from "../../src/bundle.mjs";
import {
  addDirective,
  closeTask,
  createTask,
  importPreset,
  initProject,
  pauseRunner,
  proposeStage,
  resumeRunner,
  retryStage,
  setRoleModel,
  setRunnerConcurrency,
  setTaskDeps,
  setTaskPriority,
  setWorkspace,
} from "../../src/operations.mjs";
import {
  getLedgerLockPath,
  loadLedgerState,
  readEventsAfter,
  withExclusiveLock,
} from "../../src/events.mjs";
import { resolveObject } from "../../src/objects.mjs";
import { archiveProject, restoreProject } from "../../src/project-archive.mjs";
import { resolveStorage } from "../../src/config.mjs";
import { currentStop } from "../../src/stage-basis.mjs";
import { deriveStageStatus } from "../../src/tower.mjs";
import { assertWorktreeIdle } from "../../src/workspace.mjs";

const entry = process.argv[2];
if (!entry || !isAbsolute(entry))
  throw new Error("Pass the absolute IPAB entry.");
const approvalOnly = process.argv.includes("--approval-only");
const recoveryOnly = process.argv.includes("--recovery-only");
const landingResultOnly = process.argv.includes("--landing-result-only");
const mechanicalOnly = process.argv.includes("--mechanical-only");
const supplementalOnly =
  approvalOnly ||
  recoveryOnly ||
  landingResultOnly ||
  process.argv.includes("--supplemental-only");
const reviewOnly = process.argv.includes("--review-only");
const integrationOnly = process.argv.includes("--integration-only");
const root = await mkdtemp(join(tmpdir(), "silvermoon-isolated-check-"));
let state = join(root, "state");
process.env.IPAB_STATE_DIR = state;
process.env.IPAB_CLI_ENTRY = entry;
const execute = promisify(execFile);
const cli = async (...args) =>
  JSON.parse(
    (
      await execute(
        process.execPath,
        [entry, "--state-dir", state, ...args, "--json"],
        { timeout: 20000, windowsHide: true },
      )
    ).stdout,
  );
let host, stopped, kernel, publicRoot, listener;

async function startHost() {
  host = spawn(
    process.execPath,
    [
      entry,
      "--state-dir",
      state,
      "host",
      "run",
      "--init-trust",
      "--trust-root",
      publicRoot,
    ],
    { stdio: ["ignore", "ignore", "inherit"], windowsHide: true },
  );
  stopped = new Promise((resolve, reject) => {
    host.once("error", reject);
    host.once("exit", resolve);
  });
  for (let i = 0; i < 35; i++) {
    if (host.exitCode !== null) throw new Error("Isolated host exited early.");
    const status = await cli("host", "status").catch((error) => {
      if (error.code !== 1 && error.code !== 2) throw error;
      return null;
    });
    if (
      status?.watchdog?.state === "healthy" &&
      status.trustUnavailable === false &&
      status.deviceId
    ) {
      kernel = status.watchdog.pid;
      console.log(
        "Healthy isolated kernel:",
        status.kernel?.implementation?.version,
      );
      return;
    }
    await setTimeout(300);
  }
  throw new Error("Isolated host did not become healthy.");
}

async function proveMechanicalLanding() {
  const repo = join(import.meta.dirname, "..", "..");
  const project = "mechanical-probe";
  const work = join(root, "work");
  const remote = join(root, "bare");
  const draft = join(root, "mechanical-candidate");
  const home = join(root, "mechanical-home");
  const ledgerDir = join(home, "projects", project);
  const launched = join(root, "adapter-launched");
  const handoffs = join(root, "adapter-handoffs");
  const mixedLaunches = join(root, "mixed-adapter-launches");
  const releaseAdapter = join(root, "release-mixed-adapter");
  const shims = join(root, "shims");
  const barrier = join(root, "push-barrier");
  const paused = join(root, "push-paused");
  const done = join(root, "push-exited");
  const release = join(root, "push-release");
  const pushes = join(root, "push-count");
  await Promise.all([mkdir(work), mkdir(draft), mkdir(home), mkdir(shims)]);
  const git = (...args) =>
    execFileSync(
      "git",
      [
        "-c",
        "core.hooksPath=" + join(root, "no-hooks"),
        "-c",
        "commit.gpgsign=false",
        "-c",
        "user.name=Mechanical Test",
        "-c",
        "user.email=mechanical@example.invalid",
        ...args,
      ],
      { cwd: work, encoding: "utf8", windowsHide: true },
    ).trim();
  git("init", "--initial-branch=main");
  git("init", "--bare", "--initial-branch=main", remote);
  git("commit", "--allow-empty", "-m", "Base");
  git("push", remote, "HEAD:refs/heads/main");
  const base = git("rev-parse", "HEAD");
  git("commit", "--allow-empty", "-m", "Frozen candidate");
  const sha = git("rev-parse", "HEAD");
  git("commit", "--allow-empty", "-m", "Unreviewed worktree HEAD");
  await writeFile(join(draft, "index.md"), "Reviewed implementation.");
  await writeFile(join(draft, "candidate.json"), JSON.stringify({ sha }));
  const script = join(root, "mechanical-probe-adapter.mjs");
  await writeFile(
    script,
    `import assert from "node:assert/strict";
    import {execFileSync} from "node:child_process";
    import {randomUUID} from "node:crypto";
    import {appendFileSync, copyFileSync, existsSync, readFileSync} from "node:fs";
    import {join} from "node:path";
    import {setTimeout} from "node:timers/promises";
    const pkt = JSON.parse(readFileSync(0, "utf8"));
    const { mechanicalHandoff, dispatchId, session, taskId, stageId, rejectionReason } = pkt;
    const state = session.mode === "resume" ? "resumed" : "created";
    appendFileSync(4, JSON.stringify({
      v: 1, dispatchId, kind: "session", state,
      sessionId: session.sessionId ?? randomUUID(),
    }) + "\\n");
    const worker = (command, args, input) => JSON.parse(execFileSync(process.execPath, [
      ${JSON.stringify(join(repo, "bin", "silvermoon.mjs"))}, "worker", "--as", "dev",
      command, "--task", taskId, "--stage", stageId, ...args, "--json",
    ], { encoding: "utf8", input }));
    if (stageId === "implementation") {
      if (pkt.taskTitle.startsWith("Mixed ")) {
        appendFileSync(${JSON.stringify(mixedLaunches)}, taskId + "\\n");
        if (pkt.taskTitle === "Mixed independent")
          while (!existsSync(${JSON.stringify(releaseAdapter)})) await setTimeout(50);
      }
      const { deliverableDir } = worker("prepare-draft", []);
      for (const name of ["index.md", "candidate.json"])
        copyFileSync(join(${JSON.stringify(draft)}, name), join(deliverableDir, name));
      worker("propose-stage", ["--from", deliverableDir]);
    } else if (mechanicalHandoff.code === "interrupted") {
      assert.equal(mechanicalHandoff.diagnostic.observed.writeState, "unknown");
      appendFileSync(${JSON.stringify(launched)}, session.mode + "\\n");
    } else {
      if (mechanicalHandoff.code === "proposal-returned") assert.match(rejectionReason, /deliverable\\.candidate/u);
      if (mechanicalHandoff.code === "judgment-required") assert.match(JSON.stringify(pkt.activeDirectives), /fixture directive/u);
      appendFileSync(${JSON.stringify(handoffs)}, JSON.stringify({ taskId, mode: session.mode, code: mechanicalHandoff.code, attemptSeq: mechanicalHandoff.attemptSeq }) + "\\n");
      worker("andon", ["--reason", "-"], "Fixture operator judgment required");
    }`,
  );
  await writeFile(
    join(shims, "git"),
    `#!/usr/bin/env node
    const { spawnSync } = require("node:child_process");
    const { readFileSync, writeFileSync, existsSync, appendFileSync } = require("node:fs");
    const args = process.argv.slice(2);
    const env = { ...process.env, PATH: ${JSON.stringify(process.env.PATH)} };
    const attempt = args.includes("push") && args.includes(${JSON.stringify(remote)});
    const run = (stdio = "inherit") => spawnSync("git", args, { env, stdio }).status ?? 1;
    const barrier = ${JSON.stringify(barrier)};
    const phase = existsSync(barrier) ? readFileSync(barrier, "utf8") : null;
    if (attempt) appendFileSync(${JSON.stringify(pushes)}, "push\\n");
    const observe = ["observe", "revoke", "scheduler"].includes(phase) && args.includes("ls-remote") && args.includes(${JSON.stringify(remote)});
    if (!(observe || (attempt && phase))) process.exit(run());
    if (phase === "after" && run() !== 0) process.exit(1);
    const parent = process.ppid;
    writeFileSync(${JSON.stringify(paused)}, String(process.pid));
    const wait = setInterval(() => {
      if (phase === "revoke") {
        if (existsSync(${JSON.stringify(release)})) process.exit(run());
        return;
      }
      if (process.ppid === parent) return;
      if (phase === "live" && !existsSync(${JSON.stringify(release)})) return;
      clearInterval(wait);
      if (phase === "live" && run("ignore") !== 0) process.exit(1);
      writeFileSync(${JSON.stringify(done)}, phase);
    }, 20);
    setTimeout(() => process.exit(1), phase === "live" ? 90000 : 15000).unref();
  `,
    { mode: 0o700 },
  );
  await writeFile(
    join(home, "config.json"),
    JSON.stringify({
      adapters: {
        mechanicalProbe: {
          executable: process.execPath,
          args: [script],
          sessionProtocol: 1,
        },
      },
    }),
  );
  const proposer = await persistIpabObject(
    join(repo, "presets", "software-dev-mechanical", "proposers", "landing"),
  );
  const check = await persistIpabObject(
    join(repo, "presets", "software-dev", "checks", "landing"),
  );
  const mechanicalProposer = {
    cid: proposer,
    bind: {
      remote: { const: remote },
      branch: { const: "main" },
      candidate: { input: "implementation" },
    },
  };
  const historyCheck = {
    key: "history",
    cid: check,
    bind: { remote: { const: remote }, branch: { const: "main" } },
  };
  await cli("trust", "approve", check);
  await initProject({
    ledgerDir,
    slug: project,
    goal: "Mechanical integration",
  });
  await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot: repo });
  const { id } = await createTask({
    ledgerDir,
    title: "Mechanical landing",
    activate: true,
    workspace: { mode: "git-worktree", path: work, baseRef: "main" },
    towerJson: {
      stages: [
        { id: "implementation", proposer: "dev", approvers: [] },
        {
          id: "landing",
          proposer: "dev",
          approvers: [],
          checks: [historyCheck],
          mechanicalProposer,
        },
      ],
    },
  });
  await proposeStage({
    ledgerDir,
    taskId: id,
    stageId: "implementation",
    role: "dev",
    fromDir: draft,
  });
  const env = {
    ...Object.fromEntries(
      Object.entries(process.env).filter(
        ([key]) => !key.startsWith("SILVERMOON_"),
      ),
    ),
    SILVERMOON_HOME: home,
    XDG_STATE_HOME: join(root, "mechanical-session-state"),
    LOCALAPPDATA: join(root, "mechanical-session-state"),
    PATH: `${shims}:${process.env.PATH}`,
    SILVERMOON_CHECK_TRUST_ROOT: publicRoot,
    SILVERMOON_CHECK_REMOTES: JSON.stringify([remote]),
    SILVERMOON_PROPOSER_TARGETS: JSON.stringify([
      {
        cid: proposer,
        operation: "landing/v1",
        remote,
        branch: "main",
        mode: "git-ff",
        requiredChecks: [],
      },
    ]),
  };
  const launch = (steps = 2, extra = [], extraEnv = {}) =>
    execute(
      process.execPath,
      [
        join(repo, "bin", "silvermoon.mjs"),
        "run",
        "--ledger",
        ledgerDir,
        "--adapter",
        "mechanicalProbe",
        "--max-steps",
        String(steps),
        ...extra,
        "--json",
      ],
      { env: { ...env, ...extraEnv }, timeout: 120_000, windowsHide: true },
    );
  const run = async (steps) => JSON.parse((await launch(steps)).stdout);
  const state = () => loadLedgerState(ledgerDir);
  const task = () => state().tasks.get(id);
  const branch = () => git("--git-dir", remote, "rev-parse", "refs/heads/main");
  const retry = () =>
    retryStage({
      ledgerDir,
      taskId: id,
      stageId: "landing",
      reason: "Probe recovered basis",
    });
  const previewSeq = state().latestSeq;
  await launch(2, ["--dry-run"]);
  assert.equal(state().latestSeq, previewSeq);
  assert.equal(existsSync(pushes), false);
  assert.equal(existsSync(launched), false);
  await run();
  assert.equal(branch(), base);
  assert.equal(task().andon.kind, "mechanical-governance");
  assert.equal(task().andon.code, "authorization-denied");
  await cli("trust", "approve", proposer);
  const begins = () =>
    readEventsAfter(ledgerDir, 0).filter(
      ({ type }) => type === "mechanical.started",
    );
  const writes = async () =>
    (await readFile(pushes, "utf8")).trim().split("\n").length;
  async function awaitPause(pending) {
    while (
      !existsSync(paused) &&
      pending.child.exitCode === null &&
      pending.child.signalCode === null
    )
      await setTimeout(50);
    assert.ok(existsSync(paused), "Runner did not reach isolated Git boundary");
  }
  async function awaitWriterExit(phase) {
    const pid = Number(await readFile(paused, "utf8"));
    for (let i = 0; i < 200; i++) {
      try {
        process.kill(-pid, 0);
      } catch (error) {
        if (error.code !== "ESRCH") throw error;
        assert.equal(await readFile(done, "utf8"), phase);
        await rm(barrier);
        return;
      }
      await setTimeout(25);
    }
    assert.fail(`Isolated ${phase} Git writer did not exit`);
  }
  async function interrupt(phase) {
    await writeFile(barrier, phase);
    await rm(paused, { force: true });
    await rm(done, { force: true });
    const pending = launch();
    const killed = assert.rejects(pending, { signal: "SIGTERM" });
    void killed.catch(() => {});
    await awaitPause(pending);
    assert.equal(pending.child.kill(), true);
    await killed;
    if (phase !== "live") await awaitWriterExit(phase);
    return begins().at(-1);
  }
  await retry();
  const beforeStart = state().latestSeq;
  await withExclusiveLock(getLedgerLockPath(ledgerDir), async () => {
    const pending = launch();
    const killed = assert.rejects(pending, { signal: "SIGTERM" });
    void killed.catch(() => {});
    while (
      !existsSync(join(ledgerDir, ".runner.lock")) &&
      pending.child.exitCode === null &&
      pending.child.signalCode === null
    )
      await setTimeout(25);
    assert.ok(existsSync(join(ledgerDir, ".runner.lock")));
    assert.equal(state().latestSeq, beforeStart);
    assert.equal(existsSync(pushes), false);
    assert.equal(pending.child.kill(), true);
    await killed;
  });
  assert.equal(state().latestSeq, beforeStart);
  await writeFile(barrier, "revoke");
  const revoking = launch();
  void revoking.catch(() => {});
  await awaitPause(revoking);
  await cli("trust", "revoke", proposer);
  await writeFile(release, "continue");
  await revoking;
  const revoked = begins().at(-1);
  assert.equal(
    task().mechanicalAttempts[revoked.payload.basisCid].code,
    "authorization-changed",
  );
  assert.equal(existsSync(pushes), false);
  await Promise.all([rm(barrier), rm(paused), rm(release)]);
  await cli("trust", "approve", proposer);
  await retry();
  const before = await interrupt("before");
  assert.equal(branch(), base);
  assert.equal((await interrupt("observe")).seq, before.seq);
  assert.equal(await writes(), 1);
  assert.equal(
    task().mechanicalAttempts[before.payload.basisCid].outcome,
    undefined,
  );
  await run();
  assert.equal(branch(), base);
  assert.equal(await writes(), 1);
  assert.equal(begins().at(-1).seq, before.seq);
  assert.equal(
    task().mechanicalAttempts[before.payload.basisCid].code,
    "interrupted",
  );
  assert.equal(
    task().mechanicalAttempts[before.payload.basisCid].diagnostic.observed
      .writeState,
    "unknown",
  );
  assert.equal(existsSync(launched), false);
  await setRoleModel({
    ledgerDir,
    harness: "mechanicalProbe",
    role: "dev",
    model: "fixture",
  });
  await run();
  assert.equal((await readFile(launched, "utf8")).trim().split("\n").length, 2);
  assert.equal(currentStop(state()._raw, task(), 1).kind, "dispatch-stalled");
  assert.equal(
    readEventsAfter(ledgerDir, 0).filter(
      ({ type }) => type === "stage.dispatch.failed",
    ).length,
    2,
  );
  assert.equal(await writes(), 1);
  await retry();
  const after = await interrupt("after");
  assert.equal(branch(), sha);
  await run();
  assert.equal(task().status, "completed");
  assert.equal(await writes(), 2);
  assert.equal(begins().at(-1).seq, after.seq);
  assert.equal(branch(), sha);
  const landing = task().tower.stages[1];
  const proposal = landing.proposals.at(-1);
  assert.equal(proposal.source, "mechanical");
  assert.equal(proposal.attemptSeq, after.seq);
  assert.equal(proposal.check.decision, "PASS");
  const firstEvidence = JSON.parse(
    await readFile(
      join(
        await resolveObject(ledgerDir, proposal.artifactCid),
        "evidence.json",
      ),
      "utf8",
    ),
  );
  assert.equal(firstEvidence.candidate, sha);
  assert.equal(firstEvidence.landedSha, sha);
  await retry();
  await run();
  const recovered = task().tower.stages[1].proposals.at(-1);
  assert.equal(recovered.attemptSeq, begins().at(-1).seq);
  assert.equal(recovered.check.decision, "PASS");
  assert.equal(await writes(), 2);
  assert.equal(branch(), sha);
  assert.equal((await readFile(launched, "utf8")).trim().split("\n").length, 2);
  git("--git-dir", remote, "update-ref", "refs/heads/main", base, sha);
  await retry();
  const live = await interrupt("live");
  assert.equal(branch(), base);
  await run();
  const stopped = task().mechanicalAttempts[live.payload.basisCid];
  assert.equal(stopped.outcome, "blocked");
  assert.equal(stopped.code, "write-unconfirmed");
  assert.equal(existsSync(done), false);
  assert.equal(branch(), base);
  assert.equal(await writes(), 3);
  assert.equal((await readFile(launched, "utf8")).trim().split("\n").length, 2);
  const storage = resolveStorage({ env });
  const file = join(root, "mechanical.tar.gz");
  await assert.rejects(
    archiveProject({ storage, project, out: file, keepSource: true }),
    {
      code: "RUNNER_UNCERTAIN",
    },
  );
  await writeFile(release, "continue");
  await awaitWriterExit("live");
  assert.equal(branch(), sha);
  await retry();
  await run();
  assert.equal(task().status, "completed");
  assert.equal(await writes(), 3);
  console.log(
    JSON.stringify({
      before: before.seq,
      beforeStart,
      revoked: revoked.seq,
      after: after.seq,
      live: live.seq,
      blocked: stopped.finishedSeq,
      writes: await writes(),
      fallbacks: 2,
    }),
  );
  await archiveProject({ storage, project, out: file, keepSource: true });
  await restoreProject({ storage, from: file, slug: "mechanical-restored" });
  const restored = loadLedgerState(
    join(home, "projects", "mechanical-restored"),
  ).tasks.get(id);
  assert.deepEqual(restored.mechanicalAttempts, task().mechanicalAttempts);
  await resolveObject(join(home, "projects", "mechanical-restored"), proposer, {
    fresh: true,
  });

  const badCheck = await persistIpabObject(
    join(repo, "presets", "software-dev", "checks", "deliverable"),
  );
  await cli("trust", "approve", badCheck);
  const newLanding = async (label, checks = [], approvers = []) => {
    const { id: gateTaskId } = await createTask({
      ledgerDir,
      title: `Mechanical ${label}`,
      activate: true,
      workspace: { mode: "dir", path: work },
      towerJson: {
        stages: [
          { id: "implementation", proposer: "dev", approvers: [] },
          {
            id: "landing",
            proposer: "dev",
            approvers,
            checks,
            mechanicalProposer,
          },
        ],
      },
    });
    return gateTaskId;
  };
  for (const [decision, checks, approvers] of [
    ["no-gate", [], []],
    ["PASS", [historyCheck], ["user"]],
    ["FAIL", [{ key: "wrong-files", cid: badCheck, bind: {} }], []],
    ["ERROR", [historyCheck], []],
  ]) {
    const gateTaskId = await newLanding(decision, checks, approvers);
    await proposeStage({
      ledgerDir,
      taskId: gateTaskId,
      stageId: "implementation",
      role: "dev",
      fromDir: draft,
    });
    if (decision === "no-gate") {
      const hook = join(root, "interrupt-view.mjs");
      const view = join(ledgerDir, "tasks", gateTaskId, "landing");
      const journal = join(ledgerDir, ".object-views.json");
      await writeFile(
        hook,
        `
        import fs from "node:fs";
        import { syncBuiltinESMExports } from "node:module";
        const rename = fs.renameSync;
        fs.renameSync = (src, dest) => {
          if (dest === ${JSON.stringify(view)} && fs.existsSync(${JSON.stringify(journal)}))
            process.kill(process.pid, "SIGKILL");
          return rename(src, dest);
        };
        syncBuiltinESMExports();
      `,
      );
      await assert.rejects(
        launch(1, [], { NODE_OPTIONS: `--import=${hook}` }),
        { signal: "SIGKILL" },
      );
      assert.equal(existsSync(journal), true);
      assert.equal(existsSync(join(view, "evidence.json")), false);
      const committedSeq = state().latestSeq;
      assert.equal(state().tasks.get(gateTaskId).status, "completed");
      await run(1);
      assert.equal(state().latestSeq, committedSeq);
      assert.equal(existsSync(journal), false);
      assert.equal(existsSync(join(view, "evidence.json")), true);
    } else await run(1);
    const stage = () => state().tasks.get(gateTaskId).tower.stages[1];
    const proposed = stage().proposals.at(-1);
    assert.equal(proposed.source, "mechanical");
    if (decision === "no-gate") {
      assert.equal(stage().currentConsensusId, proposed.proposalId);
    } else {
      assert.equal(stage().currentConsensusId, null);
      if (decision === "ERROR") await cli("trust", "revoke", check);
      await run(1);
      const task = state().tasks.get(gateTaskId);
      assert.equal(stage().proposals.at(-1).check.decision, decision);
      assert.equal(stage().currentConsensusId, null);
      if (decision === "PASS") {
        execFileSync(
          process.execPath,
          [
            join(repo, "bin", "silvermoon.mjs"),
            "approve-stage",
            "--ledger",
            ledgerDir,
            "--task",
            gateTaskId,
            "--stage",
            "landing",
            "--proposal",
            String(proposed.proposalId),
            "--confirmation",
            "-",
            "--json",
          ],
          { env, input: "Isolated fixture human gate", encoding: "utf8" },
        );
        assert.ok(stage().currentConsensusId > proposed.proposalId);
      } else {
        assert.equal(
          deriveStageStatus(task, 1),
          decision === "FAIL" ? "rejected" : "blocked",
        );
        if (decision === "ERROR")
          assert.equal(task.andon.kind, "execution-error");
        else {
          await run(1);
          assert.equal(state().tasks.get(gateTaskId).andon.kind, "reported");
        }
        await closeTask({
          ledgerDir,
          taskId: gateTaskId,
          resolution: "wont-fix",
          reason: "End negative fixture case",
        });
      }
    }
    console.log(
      JSON.stringify({
        decision,
        taskId: gateTaskId,
        attemptSeq: proposed.attemptSeq,
        proposalId: proposed.proposalId,
        consensusId: stage().currentConsensusId,
        writes: await writes(),
      }),
    );
  }
  const directiveTask = await newLanding("directive-resume");
  await run(1); // Creates a valid session by actually proposing implementation.
  await addDirective({
    ledgerDir,
    taskId: directiveTask,
    stageId: "landing",
    role: "dev",
    text: "fixture directive",
  });
  await run(2); // Mechanical fallback, then the same role resumes to raise Andon.
  assert.equal(state().tasks.get(directiveTask).andon.kind, "reported");
  git("switch", "--detach", base);
  await writeFile(join(work, "conflict.txt"), "reviewed\n");
  git("add", "conflict.txt");
  git("commit", "-m", "Reviewed conflicting commit");
  const conflicted = git("rev-parse", "HEAD");
  git("switch", "--detach", sha);
  await writeFile(join(work, "conflict.txt"), "remote\n");
  git("add", "conflict.txt");
  git("commit", "-m", "Independent conflicting target");
  const conflictingTip = git("rev-parse", "HEAD");
  git("push", remote, "HEAD:refs/heads/main");
  await writeFile(
    join(draft, "candidate.json"),
    JSON.stringify({ sha: conflicted }),
  );
  const conflictTask = await newLanding("conflict-cold");
  await proposeStage({
    ledgerDir,
    taskId: conflictTask,
    stageId: "implementation",
    role: "dev",
    fromDir: draft,
  });
  await run(2);
  assert.equal(state().tasks.get(conflictTask).andon.kind, "reported");
  assert.equal(branch(), conflictingTip);
  const handoffRecords = (await readFile(handoffs, "utf8"))
    .trim()
    .split("\n")
    .map(JSON.parse);
  assert.deepEqual(
    handoffRecords.map(({ code, mode }) => [code, mode]),
    [
      ["proposal-returned", "new"],
      ["judgment-required", "resume"],
      ["merge-conflict", "new"],
    ],
  );
  console.log(JSON.stringify({ handoffs: handoffRecords }));
  assert.equal(await writes(), 3);

  const mixed = await newLanding("mixed");
  await writeFile(
    join(draft, "candidate.json"),
    JSON.stringify({ sha: conflictingTip }),
  );
  await proposeStage({
    ledgerDir,
    taskId: mixed,
    stageId: "implementation",
    role: "dev",
    fromDir: draft,
  });
  await setTaskPriority({ ledgerDir, taskId: mixed, priority: "high" });
  const otherDirectory = join(root, "independent");
  await mkdir(otherDirectory);
  const ordinary = async (label, path, dependsOn = []) =>
    (
      await createTask({
        ledgerDir,
        title: `Mixed ${label}`,
        activate: true,
        dependsOn,
        workspace: { mode: "dir", path },
        towerJson: {
          stages: [{ id: "implementation", proposer: "dev", approvers: [] }],
        },
      })
    ).id;
  const shared = await ordinary("shared", work);
  const independent = await ordinary("independent", otherDirectory);
  const dependent = await ordinary("dependent", work, [mixed]);
  await setTaskPriority({ ledgerDir, taskId: dependent, priority: "high" });
  await rm(paused, { force: true });
  await writeFile(barrier, "scheduler");
  const mixedRun = launch(4, ["--concurrency", "2"]);
  void mixedRun.catch(() => {});
  await awaitPause(mixedRun);
  const lock = join(ledgerDir, ".runner.lock");
  const metrics = async () => JSON.parse(await readFile(lock, "utf8"));
  const order = async () =>
    (await readFile(mixedLaunches, "utf8")).trim().split("\n");
  const waitUntil = async (condition) => {
    for (let i = 0; i < 300; i++) {
      if (await condition()) return;
      assert.equal(
        mixedRun.child.exitCode,
        null,
        "Mixed Runner exited before the expected barrier",
      );
      await setTimeout(50);
    }
    assert.fail("Mixed Runner did not reach expected barrier");
  };
  await waitUntil(
    async () =>
      existsSync(mixedLaunches) && (await metrics()).activeWorkers === 2,
  );
  assert.deepEqual(await order(), [independent]);
  const mixedAttempt = begins().at(-1);
  assert.equal(mixedAttempt.payload.taskId, mixed);
  await setRunnerConcurrency({ ledgerDir, concurrency: 1 });
  await waitUntil(async () => (await metrics()).concurrency === 1);
  assert.equal(
    (await metrics()).activeWorkers,
    2,
    "Shrink must not cancel admitted jobs",
  );
  await pauseRunner({ ledgerDir, reason: "Stop mixed fixture while sampling" });
  await writeFile(releaseAdapter, "continue");
  assert.equal(JSON.parse((await mixedRun).stdout).stopReason, "paused");
  assert.deepEqual(await order(), [independent]);
  const readPid = Number(await readFile(paused, "utf8"));
  assert.throws(() => process.kill(-readPid, 0), { code: "ESRCH" });
  assert.equal(
    state().tasks.get(mixed).mechanicalAttempts[mixedAttempt.payload.basisCid]
      .outcome,
    undefined,
  );
  assert.equal(state().tasks.get(mixed).dispatchFailure, undefined);
  await rm(barrier);
  await resumeRunner({ ledgerDir });
  await run(4);
  assert.deepEqual(await order(), [independent, dependent, shared]);
  assert.equal(state().tasks.get(mixed).status, "completed");
  assert.equal(
    begins().filter(({ payload }) => payload.taskId === mixed).length,
    1,
  );
  assert.equal(await writes(), 3);
  console.log(
    JSON.stringify({
      mixed: mixedAttempt.seq,
      parallel: 2,
      shrunk: 1,
      order: await order(),
      writes: await writes(),
    }),
  );
  console.log(
    "Real IPAB + Git: separate CID authorization, pre/post-write recovery, live old writer stop, no overlapping or repeated writes, counted fallback, independent Check and archive/restore.",
  );
}

async function stopHost() {
  if (!host) return;
  if (host.exitCode === null) {
    try {
      await cli("host", "stop");
      assert.notEqual(
        await Promise.race([
          stopped,
          setTimeout(10000, "timeout", { ref: false }),
        ]),
        "timeout",
      );
    } finally {
      if (host.exitCode === null) {
        host.kill();
        await stopped;
      }
    }
  }
  if (kernel) assert.throws(() => process.kill(kernel, 0), { code: "ESRCH" });
  host = null;
}

function stdio(cid, frame) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [join(import.meta.dirname, "..", "..", "lib", "check-stdio.mjs"), cid],
      {
        windowsHide: true,
        env: { ...process.env, SILVERMOON_CHECK_TRUST_ROOT: publicRoot },
      },
    );
    let stdout = "";
    let stderr = "";
    child.on("error", reject);
    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("close", (code) => resolve({ stdout, stderr, code }));
    child.stdin.on("error", reject);
    child.stdin.end(frame);
  });
}

async function adversarialObservations(
  reader,
  cold,
  observe,
  cid,
  plan,
  resultCid,
) {
  for (const point of [
    "list/evaluate",
    "after-sample",
    "before-frame",
    "after-retention",
    "before-finish",
  ]) {
    let mutation = 0;
    const approve = async () => {
      mutation++;
      await cli("trust", "approve", cid);
    };
    if (point === "list/evaluate") {
      const raced = createTrustObserver(
        {
          ...reader,
          async evaluate(...args) {
            if (!mutation) await approve();
            return reader.evaluate(...args);
          },
        },
        cold,
      );
      await assert.rejects(raced(cid), { code: "CHECK_TRUST_DRIFT" });
    } else if (point === "after-sample" || point === "before-frame") {
      let observes = 0;
      const frame = JSON.stringify({
        version: 1,
        parameter: {},
        facts: { proposalFiles: [] },
      });
      await assert.rejects(
        executeAuthorizedCheck({
          cid,
          plan,
          observe: async (...args) => {
            if (++observes === 3 && point === "before-frame") await approve();
            return observe(...args);
          },
          sample: async () => {
            if (point === "after-sample") await approve();
            return frame;
          },
        }),
        { code: "CHECK_TRUST_DRIFT" },
      );
    } else {
      const baseline = await observe(cid);
      if (point === "after-retention") await verifyIpabRetention(resultCid);
      await approve();
      await assert.rejects(recheckTrust(observe, baseline), {
        code: "CHECK_TRUST_DRIFT",
      });
    }
    assert.equal(mutation, 1);
    console.log("Real trust re-approval rejected at", point);
  }
}

async function runRealTower(cid) {
  const repo = join(import.meta.dirname, "..", "..");
  const home = join(root, "silvermoon-home");
  const ledgerDir = join(home, "projects", "check-fixture");
  const draft = join(root, "proposal");
  const launchMarker = join(root, "review-launched");
  const revokeMarker = join(root, "revoke-in-review");
  const retryMode = join(root, "review-retry-mode");
  const preflightMarker = join(root, "preflight-passed");
  const reviewEvidence = join(root, "review-evidence.json");
  await mkdir(home);
  await mkdir(draft);
  const makeRepository = async (name, branch) => {
    const cwd = join(root, name);
    await mkdir(cwd);
    const git = (...args) =>
      execFileSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
    git("init", "-b", branch);
    git("remote", "add", "origin", join(root, `${name}-origin`));
    git(
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=check@example.invalid",
      "-c",
      "commit.gpgsign=false",
      "-c",
      "core.hooksPath=.git/no-hooks",
      "commit",
      "--allow-empty",
      "-m",
      "Fixture commit",
    );
    const checkout = join(root, `${name}-worktree`);
    git("worktree", "add", "-b", `${branch}-task`, checkout);
    return { cwd, checkout };
  };
  const original = await makeRepository("original-repo", "original-base");
  const adapter = join(root, "fixture-adapter.mjs");
  await writeFile(
    adapter,
    `
import { execFileSync, spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const { SILVERMOON_ACTION, SILVERMOON_ROLE, SILVERMOON_TASK_ID, SILVERMOON_STAGE_ID } = process.env;
const worker = (command, ...args) => [
  ${JSON.stringify(join(repo, "bin", "silvermoon.mjs"))}, "worker",
  "--as", SILVERMOON_ROLE, command,
  "--task", SILVERMOON_TASK_ID, "--stage", SILVERMOON_STAGE_ID, ...args,
];
const call = (command, ...args) => JSON.parse(
  execFileSync(process.execPath, worker(command, ...args, "--json"), { encoding: "utf8" })
);
if (SILVERMOON_ACTION === "propose" && SILVERMOON_ROLE === "dev") {
  const { deliverableDir } = call("prepare-draft");
  writeFileSync(join(deliverableDir, "index.md"), "Candidate");
  writeFileSync(join(deliverableDir, "evidence.json"), "{}");
  const result = call("run-check", "--from", deliverableDir);
  assert.equal(result, "PASS");
  writeFileSync(${JSON.stringify(preflightMarker)}, "PASS");
  rmSync(join(deliverableDir, "evidence.json"));
  call("propose-stage", "--from", deliverableDir);
  process.exit(0);
}
if (SILVERMOON_ACTION !== "review" || SILVERMOON_ROLE !== "arch")
  throw new Error("Unexpected dispatch");
if (${integrationOnly}) {
  const { dispatchId, session } = JSON.parse(readFileSync(0, "utf8"));
  const emit = (fields) => writeFileSync(4, JSON.stringify({ v: 1, dispatchId, ...fields }) + "\\n");
  if (session.mode === "resume" && existsSync(${JSON.stringify(retryMode)})) {
    if (readFileSync(${JSON.stringify(retryMode)}, "utf8") === "revoke")
      execFileSync(process.execPath, [
        process.env.IPAB_CLI_ENTRY, "trust", "revoke", ${JSON.stringify(cid)}, "--json",
      ]);
    emit({ kind: "error", code: "overflow", beforeWork: true });
    process.exit(1);
  }
  emit({
    kind: "session",
    state: session.mode === "resume" ? "resumed" : "created",
    sessionId: session.sessionId ?? randomUUID(),
  });
}
const task = call("show-task").task;
const stage = task.stages.find(({ stageId }) => stageId === SILVERMOON_STAGE_ID);
const reviewed = stage.proposals.find(({ proposalId }) => proposalId === stage.currentProposalId);
assert.equal(reviewed.check.decision, "PASS");
assert.equal(reviewed.gatePlan.checks[0].source, null);
writeFileSync(${JSON.stringify(reviewEvidence)}, JSON.stringify(reviewed));
writeFileSync(${JSON.stringify(launchMarker)}, SILVERMOON_STAGE_ID);
const revoke = existsSync(${JSON.stringify(revokeMarker)});
if (revoke)
  execFileSync(process.execPath, [
    process.env.IPAB_CLI_ENTRY, "trust", "revoke", ${JSON.stringify(cid)}, "--json",
  ], { stdio: "inherit" });
const approval = spawnSync(process.execPath, worker("approve-stage"), { stdio: "inherit" });
if (approval.error) throw approval.error;
if (approval.status === null || (approval.status === 0) === revoke)
  throw new Error("Unexpected approval result");
`,
  );
  await writeFile(
    join(home, "config.json"),
    JSON.stringify({
      adapters: {
        fixture: {
          executable: process.execPath,
          args: [adapter],
          ...(integrationOnly && { sessionProtocol: 1 }),
        },
      },
    }),
  );
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !key.startsWith("SILVERMOON_"),
    ),
  );
  Object.assign(env, {
    SILVERMOON_HOME: home,
    SILVERMOON_CHECK_TRUST_ROOT: publicRoot,
    ...(integrationOnly && {
      LOCALAPPDATA: join(root, "session-state"),
      XDG_STATE_HOME: join(root, "session-state"),
    }),
  });
  process.env.SILVERMOON_CHECK_TRUST_ROOT = publicRoot;
  await initProject({
    ledgerDir,
    slug: "check-fixture",
    goal: "Real Check integration",
  });
  await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot: repo });
  await setRoleModel({
    ledgerDir,
    harness: "fixture",
    role: "arch",
    model: "test",
  });
  await setRoleModel({
    ledgerDir,
    harness: "fixture",
    role: "dev",
    model: "test",
  });
  const { id: taskId } = await createTask({
    ledgerDir,
    title: "Gated check",
    activate: true,
    workspace: {
      mode: "git-worktree",
      path: original.cwd,
      baseRef: "original-base",
    },
    params: {
      repo: "https://example.invalid/frozen",
      primaryBranch: "release",
    },
    towerJson: {
      parametersSchema: {
        type: "object",
        additionalProperties: false,
        required: ["repo", "primaryBranch"],
        properties: {
          repo: { type: "string" },
          primaryBranch: { type: "string" },
        },
      },
      stages: [
        {
          id: "reviewed",
          proposer: "dev",
          approvers: ["arch"],
          checks: [{ key: "deliverable", cid, bind: {} }],
        },
        ...(integrationOnly
          ? [{ id: "follow-up", proposer: "pm", approvers: [] }]
          : []),
      ],
    },
  });
  const stageId = "reviewed";
  await writeFile(join(draft, "index.md"), "Candidate");
  const proposal = () =>
    proposeStage({ ledgerDir, taskId, stageId, role: "dev", fromDir: draft });
  const stage = () =>
    loadLedgerState(ledgerDir).tasks.get(taskId).tower.stages[0];
  const task = () => loadLedgerState(ledgerDir).tasks.get(taskId);
  const status = () => deriveStageStatus(task(), 0);
  const expectStatus = (expected) =>
    assert.equal(
      status(),
      expected,
      `Unexpected stage status; Andon reason: ${task().andon?.reason ?? "none"}`,
    );
  const silvermoon = async (...args) => {
    const { stdout } = await execute(
      process.execPath,
      [join(repo, "bin", "silvermoon.mjs"), ...args, "--json"],
      { timeout: 160_000, windowsHide: true, env },
    );
    return JSON.parse(stdout);
  };
  const takeOne = () =>
    silvermoon(
      "run",
      "--ledger",
      ledgerDir,
      "--adapter",
      "fixture",
      "--max-steps",
      "1",
    );
  const inspect = async (proposalId, verdict) => {
    const proposal = stage().proposals.find(
      (item) => item.proposalId === proposalId,
    );
    assert.equal(proposal.check.decision, verdict);
    const [record] = proposal.check.results;
    const directory = await resolveObject(ledgerDir, record.resultCid, {
      fresh: true,
    });
    const result = JSON.parse(
      await readFile(join(directory, "result.json"), "utf8"),
    );
    assert.equal(result.identity.proposalId, proposalId);
    assert.equal(result.cid, cid);
    assert.equal(result.decision, verdict);
    assert.equal(record.trustDigest, checkDigest(result.trust));
    const events = readEventsAfter(ledgerDir, 0);
    const finished = events.find(
      ({ seq }) => seq === proposal.check.finishedSeq,
    );
    assert.equal(finished.type, "check.finished");
    assert.deepEqual(finished.payload.results, [record.seq]);
    assert.equal(finished.payload.attemptId, result.identity.attemptId);
    assert.equal(finished.payload.gateDigest, result.identity.gateDigest);
    return result;
  };
  if (!reviewOnly && !integrationOnly) {
    await takeOne();
    assert.equal(status(), "checking");
    const first = { proposalId: stage().currentProposalId };
    assert.equal(await readFile(preflightMarker, "utf8"), "PASS");
    assert.equal(
      readEventsAfter(ledgerDir, 0).filter(
        ({ type }) => type === "check.started",
      ).length,
      0,
    );
    await takeOne();
    expectStatus("rejected");
    assert.deepEqual(
      (await inspect(first.proposalId, "FAIL")).rules.map(({ code }) => code),
      ["missing.1"],
    );
    assert.equal(existsSync(launchMarker), false);
    await writeFile(join(draft, "evidence.json"), "{}");
    const second = await proposal();
    await takeOne();
    expectStatus("proposed");
    await inspect(second.proposalId, "PASS");
    await writeFile(revokeMarker, "");
    await takeOne();
    assert.equal(await readFile(launchMarker, "utf8"), stageId);
    assert.equal(status(), "blocked");
    const history = readEventsAfter(ledgerDir, 0);
    assert.equal(
      history.filter(({ type }) => type === "check.authorizationLost").length,
      1,
    );
    assert.equal(
      history.filter(({ type }) => type === "stage.approved").length,
      0,
    );
    await cli("trust", "approve", cid);
    assert.equal(status(), "blocked");
    await rm(revokeMarker);
    await rm(launchMarker);
    await retryStage({
      ledgerDir,
      taskId,
      stageId,
      reason: "Fixture repaired authorization.",
    });
  } else await writeFile(join(draft, "evidence.json"), "{}");
  if (reviewOnly) {
    const expired = await proposal();
    await takeOne();
    expectStatus("proposed");
    await inspect(expired.proposalId, "PASS");
    const runner = join(root, "slow-workspace-runner.mjs");
    const delayed = join(root, "workspace-delay-completed");
    const runnerModule = join(root, "bin", "runner.mjs");
    const coreUrl = pathToFileURL(join(repo, "lib", "core.mjs")).href;
    await mkdir(join(root, "lib"));
    await build({
      entryPoints: [join(repo, "src", "cli", "runner.mjs")],
      outfile: runnerModule,
      bundle: true,
      format: "esm",
      platform: "node",
      external: ["../lib/core.mjs"],
    });
    await writeFile(
      join(root, "lib", "core.mjs"),
      `export * from ${JSON.stringify(coreUrl)};\n`,
    );
    await writeFile(
      join(root, "bin", "silvermoon.mjs"),
      `import ${JSON.stringify(pathToFileURL(join(repo, "bin", "silvermoon.mjs")).href)};\n`,
    );
    await writeFile(
      runner,
      `
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { setTimeout } from "node:timers/promises";
import { runRunnerCli } from ${JSON.stringify(pathToFileURL(runnerModule).href)};
import { resolveWorkspaceRuntime } from ${JSON.stringify(coreUrl)};
await runRunnerCli(process.argv.slice(2), {
  async prepareWorkspace(...args) {
    const start = performance.now();
    await setTimeout(2250);
    execFileSync(process.execPath, [process.env.IPAB_CLI_ENTRY, "trust", "revoke", ${JSON.stringify(cid)}, "--json"]);
    const workspace = await resolveWorkspaceRuntime(...args);
    writeFileSync(${JSON.stringify(delayed)}, String(performance.now() - start));
    return workspace;
  },
});
`,
    );
    const before = readEventsAfter(ledgerDir, 0).at(-1).seq;
    const { stdout } = await execute(
      process.execPath,
      [
        runner,
        "--ledger",
        ledgerDir,
        "--adapter",
        "fixture",
        "--max-steps",
        "1",
        "--json",
      ],
      { timeout: 60_000, windowsHide: true, env },
    );
    const report = JSON.parse(stdout);
    assert.ok(Number(await readFile(delayed, "utf8")) > 2000);
    assert.equal(report.stepsExecuted, 0);
    assert.deepEqual(report.dispatches, []);
    assert.equal(existsSync(launchMarker), false);
    assert.equal(
      existsSync(join(ledgerDir, "tasks", taskId, ".active-dispatch.json")),
      false,
    );
    assertWorktreeIdle(ledgerDir, taskId);
    expectStatus("blocked");
    assert.deepEqual(
      readEventsAfter(ledgerDir, before)
        .filter(({ type }) =>
          ["check.authorizationLost", "stage.approved"].includes(type),
        )
        .map(({ type }) => type),
      ["check.authorizationLost"],
    );
    await cli("trust", "approve", cid);
    await retryStage({
      ledgerDir,
      taskId,
      stageId,
      reason: "Restore Trust after delayed workspace probe.",
    });
    console.log(
      "Delayed locked workspace: fresh Trust denied release; zero old-ticket starts or reservations.",
    );
  }
  let milestone;
  if (integrationOnly) {
    const { id } = await createTask({
      ledgerDir,
      title: "Review prerequisite",
      activate: true,
      towerJson: {
        stages: [
          { id: "release", proposer: "pm", approvers: [] },
          { id: "accept", proposer: "pm", approvers: [] },
        ],
      },
    });
    milestone = {
      ledgerDir,
      taskId: id,
      stageId: "release",
      role: "pm",
      fromDir: draft,
    };
  }
  const third = await proposal();
  if (milestone) {
    await setTaskDeps({
      ledgerDir,
      taskId,
      at: stageId,
      add: [`${milestone.taskId}:${milestone.stageId}`],
    });
    const beforeWait = readEventsAfter(ledgerDir, 0).at(-1).seq;
    assert.deepEqual((await takeOne()).dispatches, []);
    expectStatus("checking");
    assert.deepEqual(readEventsAfter(ledgerDir, beforeWait), []);
    await proposeStage(milestone);
  }
  await takeOne();
  expectStatus("proposed");
  assert.equal(existsSync(launchMarker), false);
  if (milestone) {
    await retryStage({ ...milestone, reason: "Retry fixture prerequisite." });
    assert.deepEqual((await takeOne()).dispatches, []);
    assert.equal(existsSync(launchMarker), false);
    assertWorktreeIdle(ledgerDir, taskId);
    await proposeStage(milestone);
    assert.equal(
      loadLedgerState(ledgerDir).tasks.get(milestone.taskId).status,
      "active",
    );
    console.log(
      "Stage dependency held formal Check and reviewer release independently; valid milestone consensus released each while the prerequisite task remained active.",
    );
  }
  await takeOne();
  assert.equal(await readFile(launchMarker, "utf8"), stageId);
  assert.equal(status(), "approved");
  if (!reviewOnly && !integrationOnly)
    console.log(
      "Real Runner: advisory PASS did not replace a formal FAIL; formal PASS was retained; in-flight revoke blocked Worker approval; re-approve did not unblock; reopen retested and released a real Worker review.",
    );
  else if (reviewOnly)
    console.log(
      "Reopened proposal with fresh Trust launched and approved normally.",
    );
  const resultCid = stage().proposals.find(
    ({ proposalId }) => proposalId === third.proposalId,
  ).check.results[0].resultCid;
  const resultBefore = await inspect(third.proposalId, "PASS");
  const reviewed = JSON.parse(await readFile(reviewEvidence, "utf8"));
  assert.equal(reviewed.proposalId, third.proposalId);
  assert.equal(reviewed.gatePlan.gateDigest, resultBefore.identity.gateDigest);
  assert.equal(
    reviewed.contractRevision,
    resultBefore.identity.contractRevision,
  );
  assert.equal(reviewed.gatePlan.checks[0].cid, cid);
  assert.equal(reviewed.check.results[0].resultCid, resultCid);
  assert.equal(
    reviewed.check.results[0].trustDigest,
    checkDigest(resultBefore.trust),
  );
  await rm(launchMarker);
  if (integrationOnly) {
    const redo = async () => {
      await retryStage({
        ledgerDir,
        taskId,
        stageId,
        reason: "Exercise gated review retry.",
      });
      await proposal();
      const [check] = (await takeOne()).dispatches;
      assert.equal(check.outcome, "PASS");
      assert.equal(Object.hasOwn(check, "attempts"), false);
      expectStatus("proposed");
    };
    await redo();
    await writeFile(retryMode, "allow");
    const [healthy] = (await takeOne()).dispatches;
    assert.equal(healthy.outcome, "completed");
    assert.equal(healthy.resumeAttempted, true, healthy.sessionResetReason);
    assert.deepEqual(
      healthy.attempts.map(({ outcome }) => outcome),
      ["session-error", "exited"],
    );
    expectStatus("approved");
    await rm(launchMarker);
    await redo();
    await writeFile(retryMode, "revoke");
    const beforeRetry = readEventsAfter(ledgerDir, 0).at(-1).seq;
    const [denied] = (await takeOne()).dispatches;
    assert.equal(denied.resumeAttempted, true, denied.sessionResetReason);
    assert.equal(denied.attempts.length, 1);
    expectStatus("blocked");
    assert.equal(existsSync(launchMarker), false);
    assertWorktreeIdle(ledgerDir, taskId);
    assert.deepEqual(
      readEventsAfter(ledgerDir, beforeRetry).map(({ type }) => type),
      ["check.authorizationLost"],
    );
    console.log(
      "Gated session retry: healthy pre-work overflow retried once; revocation blocked the replacement with zero approval or worktree reservation.",
    );
    await cli("trust", "approve", cid);
    await rm(retryMode);
    await redo();
    await takeOne();
    expectStatus("approved");
  }
  if (!reviewOnly && !integrationOnly) {
    await proveFormalTrustRaces({
      adapter: "fixture",
      cid,
      env,
      root,
      repo,
      draft,
      home,
      launchMarker,
      silvermoon,
    });
    await proveFormalInputErrors({ cid, env, home, repo, root });
  }
  const before = loadLedgerState(ledgerDir).tasks.get(taskId);
  const archive = join(root, "check-fixture.tar.gz");
  await silvermoon(
    "archive-project",
    "--project",
    "check-fixture",
    "--out",
    archive,
    "--keep-source",
  );
  await stopHost();
  state = join(root, "restored-state");
  process.env.IPAB_STATE_DIR = state;
  env.IPAB_STATE_DIR = state;
  ({ trustRoot: publicRoot } = await cli("trust", "init"));
  await startHost();
  await cli("trust", "enroll");
  const restoredHome = join(root, "restored-home");
  await mkdir(restoredHome);
  env.SILVERMOON_HOME = restoredHome;
  env.SILVERMOON_CHECK_TRUST_ROOT = publicRoot;
  await silvermoon(
    "restore-project",
    "--from",
    archive,
    "--slug",
    "restored-fixture",
  );
  const restoredDir = join(restoredHome, "projects", "restored-fixture");
  const restored = loadLedgerState(restoredDir).tasks.get(taskId);
  assert.deepEqual(restored.params, before.params);
  assert.equal(restored.paramsDigest, before.paramsDigest);
  assert.deepEqual(restored.tower, before.tower);
  assert.equal(deriveStageStatus(restored, 0), "approved");
  const replacement = await makeRepository(
    "replacement-repo",
    "replacement-base",
  );
  assert.notEqual(replacement.checkout, original.checkout);
  await setWorkspace({
    ledgerDir: restoredDir,
    taskId,
    workspace: {
      mode: "git-worktree",
      path: replacement.checkout,
      baseRef: "replacement-base",
    },
  });
  const rebound = loadLedgerState(restoredDir).tasks.get(taskId);
  assert.equal(rebound.workspaceRevision, restored.workspaceRevision + 1);
  assert.equal(rebound.workspace.path, replacement.checkout);
  assert.equal(rebound.towerRevision, restored.towerRevision);
  assert.deepEqual(rebound.params, restored.params);
  assert.equal(rebound.paramsDigest, restored.paramsDigest);
  const restoredView = await silvermoon(
    "worker",
    "--as",
    "arch",
    "--ledger",
    restoredDir,
    "show-task",
    "--task",
    taskId,
  );
  const historical = restoredView.task.stages[0].proposals.find(
    ({ proposalId }) => proposalId === third.proposalId,
  );
  assert.deepEqual(historical, reviewed);
  const restoredResult = await resolveObject(restoredDir, resultCid, {
    fresh: true,
  });
  assert.deepEqual(
    JSON.parse(await readFile(join(restoredResult, "result.json"), "utf8")),
    resultBefore,
  );
  assert.equal((await localIpabTrustReader().evaluate(cid)).trusted, false);
  await loadCheckBundle(cid);
  console.log(
    "Reviewer resolved proposal, Check version, static provenance, Result CID and Trust digest; a fresh Home/Store and different Git workspace/origin/baseRef preserved them and the frozen business parameters without transferring Trust.",
  );
}

async function proveFormalInputErrors({ cid, env, home, repo, root }) {
  const ledgerDir = join(home, "projects", "formal-inputs");
  await initProject({ ledgerDir, slug: "formal-inputs", goal: "Check inputs" });
  await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot: repo });
  const cliPath = join(repo, "bin", "silvermoon.mjs");
  const marker = join(root, "check-thread-starts.txt");
  const observer = join(root, "thread-observer.mjs");
  const adapter = join(root, "preflight-adapter.mjs");
  await writeFile(
    adapter,
    `
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
const { SILVERMOON_ROLE, SILVERMOON_TASK_ID, SILVERMOON_STAGE_ID } = process.env;
const call = (...args) => spawnSync(process.execPath, [
  ${JSON.stringify(cliPath)}, "worker", "--as", SILVERMOON_ROLE, ...args,
  "--task", SILVERMOON_TASK_ID, "--stage", SILVERMOON_STAGE_ID, "--json",
], { encoding: "utf8", windowsHide: true });
if (SILVERMOON_ROLE === "arch") {
  const { existsSync } = await import("node:fs");
  const { setTimeout } = await import("node:timers/promises");
  process.env.IPAB_CLI_ENTRY = process.env.CHECK_FIXTURE_APPROVAL_CLIENT;
  const result = call("approve-stage");
  writeFileSync(${JSON.stringify(join(root, "lost-owner-vote"))}, JSON.stringify({
    status: result.status,
    code: result.stderr ? JSON.parse(result.stderr.trim()).code : null,
  }));
  while (!existsSync(${JSON.stringify(join(root, "lost-owner-release"))}))
    await setTimeout(25);
  process.exit(0);
}
const draft = call("prepare-draft");
assert.equal(draft.status, 0, draft.stderr);
const { deliverableDir } = JSON.parse(draft.stdout);
writeFileSync(join(deliverableDir, "index.md"), "Candidate.");
const rejected = call("run-check", "--from", deliverableDir);
assert.equal(rejected.status, 1);
assert.match(rejected.stderr + rejected.stdout, /CHECK_PARAMS_INVALID/u);
const submission = call("propose-stage", "--from", deliverableDir);
assert.equal(submission.status, 0, submission.stderr);
`,
  );
  const config = join(home, "config.json");
  const configuration = JSON.parse(await readFile(config, "utf8"));
  configuration.adapters.preflight = {
    executable: process.execPath,
    args: [adapter],
  };
  await writeFile(config, JSON.stringify(configuration));
  await setRoleModel({
    ledgerDir,
    harness: "preflight",
    role: "dev",
    model: "test",
  });
  await setRoleModel({
    ledgerDir,
    harness: "preflight",
    role: "arch",
    model: "test",
  });
  await writeFile(
    observer,
    `
import { appendFileSync } from "node:fs";
import { createRequire, syncBuiltinESMExports } from "node:module";
const threads = createRequire(import.meta.url)("node:worker_threads");
threads.Worker = class extends threads.Worker {
  constructor(filename, options) {
    super(filename, options);
    if (String(filename).endsWith("/lib/check-worker.mjs"))
      appendFileSync(${JSON.stringify(marker)}, "check started\\n");
  }
};
syncBuiltinESMExports();
`,
  );
  const instrumented = {
    ...env,
    NODE_OPTIONS: `--import=${pathToFileURL(observer).href}`,
  };
  const call = (...args) =>
    execute(
      process.execPath,
      [cliPath, ...args, "--ledger", ledgerDir, "--json"],
      {
        env: instrumented,
        timeout: 160_000,
        windowsHide: true,
      },
    );
  const manifest = (directory, title) =>
    writeBundleManifest(directory, {
      title,
      entry: "check.json",
      contentType: "application/json",
    });
  const constraints = join(root, "constraint-check");
  manifest(constraints, "Assembled inputs");
  const plan = await loadCheckBundle(cid);
  const string = { type: "string" };
  const parametersSchema = {
    type: "object",
    additionalProperties: false,
    required: ["branch"],
    properties: { branch: string },
  };
  await writeFile(
    join(constraints, "check.json"),
    JSON.stringify({
      ...plan,
      parameter: {
        schema: {
          ...parametersSchema,
          properties: {
            branch: string,
            stage: string,
            release: string,
            confirmation: string,
          },
          dependentRequired: { release: ["confirmation"] },
        },
      },
    }),
  );
  const constraintCid = await persistIpabObject(constraints);
  await cli("trust", "approve", constraintCid);
  const draft = join(root, "formal-input-draft");
  await mkdir(draft);
  await writeFile(join(draft, "index.md"), "Candidate.");
  const work = (checks, id = "work") => ({
    id,
    proposer: "dev",
    approvers: [],
    checks,
  });
  const create = async (definitions) =>
    (
      await createTask({
        ledgerDir,
        title: "Formal Check inputs",
        activate: true,
        params: { branch: "release" },
        towerJson: { parametersSchema, stages: definitions },
      })
    ).id;
  const submit = (taskId, stageId) =>
    proposeStage({ ledgerDir, taskId, stageId, role: "dev", fromDir: draft });
  const status = (taskId) => loadLedgerState(ledgerDir).tasks.get(taskId);
  const run = () => call("run", "--adapter", "preflight", "--max-steps", "1");
  const approvalProbe = () =>
    proveQueuedApproval({
      call,
      cid,
      create,
      draft,
      instrumented,
      ledgerDir,
      root,
      run,
      status,
      submit,
      work,
    });
  if (approvalOnly) return approvalProbe();
  if (landingResultOnly) {
    const remote = join(root, "sampled-remote");
    await mkdir(remote);
    const git = (...args) =>
      execFileSync("git", args, {
        cwd: remote,
        encoding: "utf8",
        windowsHide: true,
      }).trim();
    const advance = () => {
      git(
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=check@example.invalid",
        "-c",
        "commit.gpgsign=false",
        "-c",
        "core.hooksPath=.git/no-hooks",
        "commit",
        "--allow-empty",
        "-m",
        "Fixture commit",
      );
      return git("rev-parse", "HEAD");
    };
    git("init", "-b", "release");
    const candidate = advance();
    const sampledTip = advance();
    const landingCid = await persistIpabObject(
      join(repo, "presets", "software-dev", "checks", "landing"),
    );
    await cli("trust", "approve", landingCid);
    instrumented.SILVERMOON_CHECK_REMOTES = JSON.stringify([remote]);
    const taskId = await create([
      work([], "implementation"),
      work(
        [
          {
            key: "landing",
            cid: landingCid,
            bind: { remote: { const: remote }, branch: { param: "/branch" } },
          },
        ],
        "landing",
      ),
    ]);
    await writeFile(
      join(draft, "candidate.json"),
      JSON.stringify({ sha: candidate }),
    );
    await submit(taskId, "implementation");
    await submit(taskId, "landing");
    await run();
    assert.equal(deriveStageStatus(status(taskId), 1), "approved");
    const [proposal] = status(taskId).tower.stages[1].proposals;
    assert.equal(proposal.check.decision, "PASS");
    const [{ resultCid }] = proposal.check.results;
    assert.notEqual(advance(), sampledTip);
    const directory = await resolveObject(ledgerDir, resultCid, {
      fresh: true,
    });
    const record = JSON.parse(
      await readFile(join(directory, "result.json"), "utf8"),
    );
    assert.equal(record.decision, "PASS");
    assert.equal(record.rules, undefined);
    assert.deepEqual(record.evidence, { sampledTip });
    assert.notEqual(candidate, sampledTip);
    console.log(
      "Formal landing PASS retained Result",
      resultCid,
      "with historical sampled tip",
      sampledTip,
      "after remote branch advance.",
    );
    return;
  }
  if (recoveryOnly)
    return proveRunnerReservation({
      call,
      cid,
      create,
      draft,
      instrumented,
      ledgerDir,
      root,
      run,
      status,
      submit,
      work,
    });
  const bad = {
    key: "parameters",
    cid: constraintCid,
    bind: {
      branch: { param: "/branch" },
      stage: { runtime: "stageId" },
      release: { const: "v1" },
    },
  };
  const first = await create([work([bad])]);
  await run();
  assert.equal(deriveStageStatus(status(first), 0), "checking");
  assert.equal(existsSync(marker), false);
  await run();
  assert.equal(status(first).andon.kind, "execution-error");
  assert.equal(status(first).andon.reason, "CHECK_PARAMS_INVALID");
  assert.equal(existsSync(marker), false);
  console.log(
    "Composed schema: live advisory and formal Check rejected with zero Check threads.",
  );
  const mixed = await create([
    work([{ key: "deliverable", cid, bind: {} }, bad]),
  ]);
  await submit(mixed, "work");
  await run();
  const mixedTask = status(mixed);
  assert.equal(mixedTask.andon.reason, "CHECK_PARAMS_INVALID");
  assert.equal(deriveStageStatus(mixedTask, 0), "blocked");
  const [proposal] = mixedTask.tower.stages[0].proposals;
  assert.equal(proposal.check.decision, "ERROR");
  assert.deepEqual(
    proposal.check.results.map(({ decision }) => decision),
    ["FAIL", "ERROR"],
  );
  assert.equal(await readFile(marker, "utf8"), "check started\n");
  console.log(
    "Mixed Check round: retained FAIL and ERROR, ended in execution-error rather than rejection or consensus.",
  );
  const missing = join(root, "missing-bare-remote");
  const landingCid = await persistIpabObject(
    join(repo, "presets", "software-dev", "checks", "landing"),
  );
  await cli("trust", "approve", landingCid);
  instrumented.SILVERMOON_CHECK_REMOTES = JSON.stringify([missing]);
  const landing = await create([
    work([], "implementation"),
    work(
      [
        {
          key: "landing",
          cid: landingCid,
          bind: { remote: { const: missing }, branch: { param: "/branch" } },
        },
      ],
      "landing",
    ),
  ]);
  await writeFile(
    join(draft, "candidate.json"),
    JSON.stringify({ sha: "a".repeat(40) }),
  );
  await submit(landing, "implementation");
  await submit(landing, "landing");
  await run();
  const landed = status(landing);
  assert.equal(deriveStageStatus(landed, 1), "blocked");
  assert.equal(landed.andon.kind, "execution-error");
  assert.equal(landed.andon.checkKey, "landing");
  const [attempt] = landed.tower.stages[1].proposals;
  assert.equal(attempt.check.decision, "ERROR");
  assert.equal(landed.tower.stages[1].currentConsensusId, null);
  assert.equal(await readFile(marker, "utf8"), "check started\n");
  console.log(
    "Formal landing with an allowlisted but unavailable remote: one execution-error blocker, no Check thread or consensus.",
  );
  const forwarding = join(root, "result-fault-forward.mjs");
  const retentionFault = join(root, "result-fault-hit");
  await writeFile(
    forwarding,
    `
import { appendFileSync } from "node:fs";
import { basename } from "node:path";
import { pathToFileURL } from "node:url";
const args = process.argv.slice(2);
const command = args.indexOf("bundle");
if (command >= 0 && args[command + 1] === "import" &&
    basename(args[command + 2]).startsWith("silvermoon-check-result-")) {
  appendFileSync(${JSON.stringify(retentionFault)}, "Result import denied\\n");
  console.log(JSON.stringify({ error: { code: "FIXTURE_RESULT_WRITE_FAILURE" } }));
  process.exit(1);
}
process.argv[1] = ${JSON.stringify(entry)};
await import(pathToFileURL(process.argv[1]).href);
`,
  );
  instrumented.IPAB_CLI_ENTRY = forwarding;
  const lostResult = await create([
    work([{ key: "deliverable", cid, bind: {} }]),
  ]);
  await submit(lostResult, "work");
  await run();
  assert.equal(
    await readFile(retentionFault, "utf8"),
    "Result import denied\nResult import denied\n",
  );
  const failed = status(lostResult);
  assert.equal(deriveStageStatus(failed, 0), "blocked");
  assert.equal(failed.andon.reason, "CHECK_IPAB_UNAVAILABLE");
  const [unretained] = failed.tower.stages[0].proposals;
  assert.equal(unretained.check.decision, "ERROR");
  assert.deepEqual(unretained.check.results, []);
  assert.equal(failed.tower.stages[0].currentConsensusId, null);
  console.log(
    "Result retention write failed (including ERROR receipt); the writable ledger recorded only an ERROR terminal decision, with no Result reference or consensus.",
  );
  instrumented.IPAB_CLI_ENTRY = entry;
  await approvalProbe();
}

async function proveRunnerReservation({
  call,
  cid,
  create,
  draft,
  instrumented,
  ledgerDir,
  root,
  run,
  status,
  submit,
  work,
}) {
  const taskId = await create([work([{ key: "deliverable", cid, bind: {} }])]);
  await writeFile(join(draft, "evidence.json"), "{}");
  await submit(taskId, "work");
  const marker = join(root, "withheld-worker-exit");
  const release = join(root, "release-worker-exit");
  const replacement = join(root, "stuck-worker.mjs");
  await writeFile(
    replacement,
    `
import { EventEmitter } from "node:events";
import { existsSync, writeFileSync } from "node:fs";
import { createRequire, syncBuiltinESMExports } from "node:module";
import { PassThrough } from "node:stream";
const threads = createRequire(import.meta.url)("node:worker_threads");
threads.Worker = class extends threads.Worker {
  constructor(filename, options) {
    if (!String(filename).endsWith("/lib/check-worker.mjs")) {
      super(filename, options);
      return;
    }
    const worker = new EventEmitter();
    worker.stdout = new PassThrough();
    worker.stderr = new PassThrough();
    const port = options.workerData.port;
    worker.terminate = async () => {
      writeFileSync(${JSON.stringify(marker)}, "terminate acknowledged");
      return 1;
    };
    setImmediate(() => worker.emit("error", new Error("Fixture worker failure")));
    const retired = setInterval(() => {
      if (!existsSync(${JSON.stringify(release)})) return;
      clearInterval(retired);
      port.close();
      worker.stdout.end();
      worker.stderr.end();
      worker.emit("exit", 1);
    }, 25);
    return worker;
  }
};
syncBuiltinESMExports();
`,
  );
  const previous = instrumented.NODE_OPTIONS;
  instrumented.NODE_OPTIONS = `--import=${pathToFileURL(replacement).href}`;
  const stalled = run();
  const failure = assert.rejects(stalled, (error) => {
    assert.match(error.stderr + error.stdout, /CHECK_THREAD_RECOVERY/u);
    return true;
  });
  void failure.catch(() => {});
  try {
    let stderr = "";
    stalled.child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    const limit = performance.now() + 50_000;
    while (
      !stderr.includes("exit unconfirmed") &&
      performance.now() < limit &&
      stalled.child.exitCode === null
    )
      await setTimeout(25);
    assert.match(stderr, /CHECK_THREAD_RECOVERY/u);
    assert.equal(await readFile(marker, "utf8"), "terminate acknowledged");
    assert.equal(stalled.child.exitCode, null);
    assert.equal(deriveStageStatus(status(taskId), 0), "checking");
    instrumented.NODE_OPTIONS = previous;
    const { stdout } = await call(
      "run",
      "--adapter",
      "preflight",
      "--if-not-running",
    );
    assert.match(stdout, /already-running/u);
    assert.equal(
      readEventsAfter(ledgerDir, 0).filter(
        ({ type }) => type === "check.started",
      ).length,
      1,
    );
  } finally {
    await writeFile(release, "Exit confirmed");
    await failure;
  }
  await run();
  const recovered = status(taskId);
  assert.equal(deriveStageStatus(recovered, 0), "blocked");
  assert.equal(recovered.andon.reason, "CHECK_INTERRUPTED");
  console.log(
    "Runner did not release its OS reservation on terminate acknowledgement; after exact exit and restart, the interrupted attempt became one ERROR without retrying the old thread.",
  );
}

async function proveQueuedApproval({
  call,
  cid,
  create,
  draft,
  instrumented,
  ledgerDir,
  root,
  run,
  status,
  submit,
  work,
}) {
  const approvedWork = {
    ...work([{ key: "deliverable", cid, bind: {} }]),
    approvers: ["user"],
  };
  const contested = await create([approvedWork]);
  await writeFile(join(draft, "evidence.json"), "{}");
  const { proposalId } = await submit(contested, "work");
  const confirmation = join(root, "fixture-confirmation.md");
  await writeFile(confirmation, "Fixture approval.\n");
  const approve = () =>
    call(
      "approve-stage",
      "--task",
      contested,
      "--stage",
      "work",
      "--proposal",
      String(proposalId),
      "--confirmation",
      confirmation,
    );
  await assert.rejects(approve(), (error) => {
    assert.match(error.stderr + error.stdout, /CHECK_GATE_PENDING/u);
    return true;
  });
  await run();
  const checked = status(contested);
  assert.equal(
    deriveStageStatus(checked, 0),
    "proposed",
    checked.andon?.reason,
  );
  const proofForward = join(root, "proof-forward.mjs");
  const observations = join(root, "approver-observations.txt");
  await writeFile(
    proofForward,
    `
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
const args = process.argv.slice(2);
const output = execFileSync(process.execPath, [${JSON.stringify(entry)}, ...args], {
  windowsHide: true, timeout: 4500,
});
process.stdout.write(output);
if (args.includes("host") && args.includes("status"))
  appendFileSync(${JSON.stringify(observations)}, "host observed\\n");
`,
  );
  instrumented.IPAB_CLI_ENTRY = proofForward;
  let rejection;
  await withExclusiveLock(getLedgerLockPath(ledgerDir), async () => {
    rejection = assert.rejects(approve(), (error) => {
      assert.match(error.stderr + error.stdout, /CHECK_EVENT_FENCE/u);
      return true;
    });
    void rejection.catch(() => {});
    const cutoff = performance.now() + 25_000;
    while (performance.now() < cutoff) {
      if (
        existsSync(observations) &&
        (await readFile(observations, "utf8")) ===
          "host observed\nhost observed\n"
      )
        break;
      await setTimeout(25);
    }
    assert.equal(
      await readFile(observations, "utf8"),
      "host observed\nhost observed\n",
    );
    await setTimeout(3200);
  });
  await rejection;
  assert.equal(deriveStageStatus(status(contested), 0), "proposed");
  const history = readEventsAfter(ledgerDir, 0).filter(
    ({ payload }) => payload?.proposalId === proposalId,
  );
  assert.equal(
    history.some(
      ({ type }) =>
        type === "stage.approved" || type === "check.authorizationLost",
    ),
    false,
  );
  instrumented.IPAB_CLI_ENTRY = entry;
  await approve();
  assert.equal(deriveStageStatus(status(contested), 0), "approved");
  console.log(
    "Direct approval: checking rejected the early vote; a proof expiring while queued on the real ledger lock did not record a vote or block, and a fresh proof approved.",
  );

  const review = await create([{ ...approvedWork, approvers: ["arch"] }]);
  await submit(review, "work");
  await run();
  await writeFile(observations, "");
  const registration = join(
    ledgerDir,
    "tasks",
    review,
    ".active-dispatch.json",
  );
  const outcome = join(root, "lost-owner-vote");
  const released = join(root, "lost-owner-release");
  const waitFor = async (predicate, description) => {
    const cutoff = performance.now() + 25_000;
    while (performance.now() < cutoff) {
      if (predicate()) return;
      await setTimeout(25);
    }
    assert.fail(`Unreached approval fixture barrier: ${description}`);
  };
  instrumented.CHECK_FIXTURE_APPROVAL_CLIENT = proofForward;
  const reviewer = run();
  void reviewer.catch(() => {});
  let record;
  try {
    await waitFor(() => existsSync(registration), "registration live");
    await withExclusiveLock(getLedgerLockPath(ledgerDir), async () => {
      record = JSON.parse(await readFile(registration, "utf8"));
      let current;
      const cutoff = performance.now() + 25_000;
      do {
        current = await readFile(observations, "utf8");
        if (current === "host observed\nhost observed\n") break;
        await setTimeout(25);
      } while (performance.now() < cutoff);
      assert.equal(current, "host observed\nhost observed\n");
      await writeFile(
        registration,
        JSON.stringify({ ...record, ownerToken: "superseded-fixture-owner" }),
      );
    });
    await waitFor(() => existsSync(outcome), "queued vote returned");
    assert.deepEqual(JSON.parse(await readFile(outcome, "utf8")), {
      status: 1,
      code: "STALE_DISPATCH",
    });
    assert.equal(deriveStageStatus(status(review), 0), "proposed");
    assert.equal(
      readEventsAfter(ledgerDir, 0).some(
        ({ type, payload }) =>
          payload.taskId === review &&
          (type === "stage.approved" || type === "check.authorizationLost"),
      ),
      false,
    );
  } finally {
    if (record) await writeFile(registration, JSON.stringify(record));
    await writeFile(released, "{}");
    await reviewer;
    delete instrumented.CHECK_FIXTURE_APPROVAL_CLIENT;
  }
  console.log(
    "Queued review: loss of Runner ownership recorded no vote or block.",
  );
}

async function proveFormalTrustRaces({
  adapter,
  cid,
  env,
  root,
  repo,
  draft,
  home,
  launchMarker,
  silvermoon,
}) {
  const trigger = join(root, "formal-trigger.json");
  const marker = join(root, "formal-trigger-hit");
  const forwarding = join(root, "ipab-forward.mjs");
  await writeFile(
    forwarding,
    `
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { setTimeout } from "node:timers/promises";
import { pathToFileURL } from "node:url";
const args = process.argv.slice(2);
const entry = ${JSON.stringify(entry)};
const trigger = ${JSON.stringify(trigger)};
if (args.includes("host") && args.includes("status") && existsSync(trigger)) {
  const { log, proposalId, records, action } = JSON.parse(readFileSync(trigger, "utf8"));
  const events = readFileSync(log, "utf8").trim().split("\\n").map(JSON.parse)
    .filter(({ payload }) => payload?.proposalId === proposalId);
  if (!events.some(({type}) => type === "check.finished") &&
      events.filter(({type}) => type === "check.recorded").length === records) {
    unlinkSync(trigger);
    if (action === "interrupt") {
      writeFileSync(${JSON.stringify(marker)}, action);
      await setTimeout(3000);
      process.exit(1);
    }
    execFileSync(process.execPath, [entry, "trust", action, ${JSON.stringify(cid)}, "--json"], {
      timeout: 5000, windowsHide: true,
    });
    writeFileSync(${JSON.stringify(marker)}, action);
  }
}
process.argv[1] = entry;
await import(pathToFileURL(entry).href);
`,
  );
  const argsFor = (ledgerDir) => [
    "run",
    "--ledger",
    ledgerDir,
    "--adapter",
    adapter,
    "--max-steps",
    "1",
  ];
  const ledgerDir = join(home, "projects", "formal-races");
  await initProject({
    ledgerDir,
    slug: "formal-races",
    goal: "Formal Check races",
  });
  await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot: repo });
  await setRoleModel({
    ledgerDir,
    harness: adapter,
    role: "arch",
    model: "test",
  });
  const eventsFor = ({ proposalId }) =>
    readEventsAfter(ledgerDir, 0).filter(
      ({ payload }) => payload?.proposalId === proposalId,
    );
  const create = async (name, count, approvers) => {
    const { id: taskId } = await createTask({
      ledgerDir,
      title: name,
      activate: true,
      towerJson: {
        stages: [
          {
            id: "gated",
            proposer: "dev",
            approvers,
            checks: Array.from({ length: count }, (_, i) => ({
              key: `deliverable-${i}`,
              cid,
              bind: {},
            })),
          },
        ],
      },
    });
    const { proposalId } = await proposeStage({
      ledgerDir,
      taskId,
      stageId: "gated",
      role: "dev",
      fromDir: draft,
    });
    const current = () => loadLedgerState(ledgerDir).tasks.get(taskId);
    return { ledgerDir, proposalId, current };
  };
  const intercept = async ({ ledgerDir, proposalId }, records, action) => {
    await rm(marker, { force: true });
    await writeFile(
      trigger,
      JSON.stringify({
        log: join(ledgerDir, "events", "current.jsonl"),
        proposalId,
        records,
        action,
      }),
    );
    const run = execute(
      process.execPath,
      [join(repo, "bin", "silvermoon.mjs"), ...argsFor(ledgerDir), "--json"],
      {
        timeout: 160_000,
        windowsHide: true,
        env: { ...env, IPAB_CLI_ENTRY: forwarding },
      },
    );
    if (action === "interrupt") {
      const expected = assert.rejects(run, { signal: "SIGTERM" });
      void expected.catch(() => {});
      while (
        !existsSync(marker) &&
        run.child.exitCode === null &&
        run.child.signalCode === null
      )
        await setTimeout(50);
      assert.ok(
        existsSync(marker),
        "Runner exited before the interruption barrier",
      );
      assert.equal(run.child.kill(), true);
      await expected;
    } else await run;
    assert.ok(
      existsSync(marker),
      `Trust barrier (${action}) not reached: ${eventsFor({ proposalId })
        .filter(({ type }) => type.startsWith("check."))
        .map(({ type, payload }) =>
          [type, payload.decision, payload.reason].filter(Boolean).join(":"),
        )
        .join(", ")}`,
    );
    assert.equal(await readFile(marker, "utf8"), action);
  };
  const assertBlocked = (attempt, codes, decisions) => {
    const task = attempt.current();
    assert.equal(deriveStageStatus(task, 0), "blocked");
    assert.ok(codes.includes(task.andon.reason));
    const events = eventsFor(attempt);
    assert.deepEqual(
      events
        .filter(({ type }) => type === "check.recorded")
        .map(({ payload }) => payload.decision),
      decisions,
    );
    assert.deepEqual(
      events
        .filter(({ type }) => type === "check.finished")
        .map(({ payload }) => payload.decision),
      ["ERROR"],
    );
    assert.equal(
      events.filter(({ type }) => type === "stage.approved").length,
      0,
    );
  };

  const partial = await create("partial-revocation", 3, []);
  await intercept(partial, 1, "revoke");
  assertBlocked(partial, ["CHECK_TRUST_DENIED"], ["PASS", "ERROR"]);
  await cli("trust", "approve", cid);
  assert.equal(deriveStageStatus(partial.current(), 0), "blocked");
  console.log(
    "Real Runner: revocation after a recorded item stopped the stale round; no automatic consensus.",
  );

  const terminal = await create("terminal-reapproval", 1, []);
  await intercept(terminal, 1, "approve");
  assertBlocked(terminal, ["CHECK_TRUST_DRIFT"], ["PASS"]);
  console.log(
    "Real Runner: re-approval with trusted still true prevented automatic consensus.",
  );

  const beforeReview = await create("pre-review-revocation", 1, ["arch"]);
  await silvermoon(...argsFor(beforeReview.ledgerDir));
  assert.equal(deriveStageStatus(beforeReview.current(), 0), "proposed");
  await cli("trust", "revoke", cid);
  await silvermoon(...argsFor(beforeReview.ledgerDir));
  assert.equal(deriveStageStatus(beforeReview.current(), 0), "blocked");
  assert.equal(existsSync(launchMarker), false);
  const events = eventsFor(beforeReview);
  assert.equal(
    events.filter(({ type }) => type === "check.authorizationLost").length,
    1,
  );
  assert.equal(
    events.filter(({ type }) => type === "check.finished").length,
    1,
  );
  assert.equal(
    events.filter(({ type }) => type === "stage.approved").length,
    0,
  );
  await cli("trust", "approve", cid);
  console.log(
    "Real Runner: post-finish revocation blocked review with exactly one authorizationLost event.",
  );

  for (const [name, count, mutate] of [
    ["partial-recovery", 2, false],
    ["changed-recovery", 1, true],
    ["stable-recovery", 1, false],
  ]) {
    const attempt = await create(name, count, []);
    await intercept(attempt, 1, "interrupt");
    assert.equal(deriveStageStatus(attempt.current(), 0), "checking");
    if (mutate) await cli("trust", "approve", cid);
    await silvermoon(...argsFor(attempt.ledgerDir));
    if (name === "stable-recovery")
      assert.equal(deriveStageStatus(attempt.current(), 0), "approved");
    else
      assertBlocked(
        attempt,
        [mutate ? "CHECK_TRUST_DRIFT" : "CHECK_INTERRUPTED"],
        ["PASS"],
      );
    const rows = eventsFor(attempt);
    assert.equal(rows.filter(({ type }) => type === "check.started").length, 1);
    assert.equal(
      rows.filter(({ type }) => type === "check.recorded").length,
      1,
    );
    console.log("Real interrupted attempt recovered:", name);
  }
}

try {
  ({ trustRoot: publicRoot } = await cli("trust", "init"));
  await startHost();
  await cli("trust", "enroll");
  const cold = JSON.parse(await readFile(publicRoot, "utf8"));
  const reader = localIpabTrustReader();
  const observe = createTrustObserver(reader, cold);
  const plan = {
    version: 1,
    parameter: {
      schema: { type: "object", additionalProperties: false, properties: {} },
    },
    facts: ["proposalFiles"],
    checkpoints: [
      {
        id: "delivery",
        rules: ["index.md", "evidence.json"].map((path, i) => ({
          code: `missing.${i}`,
          predicate: "fileExists@1",
          args: { path: { const: path }, files: { fact: "proposalFiles" } },
          instructions: `Include ${path}.`,
        })),
      },
    ],
  };
  const roots = {};
  for (const name of supplementalOnly ||
  reviewOnly ||
  integrationOnly ||
  process.argv.includes("--tower-only")
    ? ["C"]
    : ["A", "B", "C", "X"]) {
    const directory = join(root, name);
    writeBundleManifest(directory, {
      title: `Check ${name}`,
      entry: "check.json",
      contentType: "application/json",
    });
    await writeFile(join(directory, "check.json"), JSON.stringify(plan));
    roots[name] = await persistIpabObject(directory);
    assert.deepEqual(await loadCheckBundle(roots[name]), plan);
  }
  if (mechanicalOnly) {
    await proveMechanicalLanding();
  } else if (supplementalOnly) {
    const repo = join(import.meta.dirname, "..", "..");
    const home = join(root, "silvermoon-home");
    await mkdir(home);
    await writeFile(join(home, "config.json"), '{"adapters":{}}');
    process.env.SILVERMOON_CHECK_TRUST_ROOT = publicRoot;
    const env = {
      ...process.env,
      SILVERMOON_HOME: home,
      SILVERMOON_CHECK_TRUST_ROOT: publicRoot,
    };
    await cli("trust", "approve", roots.C);
    await proveFormalInputErrors({ cid: roots.C, env, home, repo, root });
  } else if (
    reviewOnly ||
    integrationOnly ||
    process.argv.includes("--tower-only")
  ) {
    await cli("trust", "approve", roots.C);
    await runRealTower(roots.C);
  } else {
    const { A, B, C, X } = roots;
    assert.equal((await reader.evaluate(A)).trusted, false);
    assert.equal(
      (await reader.list({ cid: A, after: null, limit: 1 })).records.length,
      0,
    );
    await cli("trust", "approve", B);
    const oldB = await observe(B);
    assert.ok(oldB.approvalDigest);
    await cli("trust", "revoke", B);
    assert.equal((await reader.evaluate(B)).trusted, false);
    assert.equal(
      (await reader.list({ cid: B, after: null, limit: 1 })).records.length,
      2,
    );
    const noStart = (cid) =>
      executeAuthorizedCheck({
        cid,
        plan,
        observe,
        sample: () => assert.fail("Unauthorized check sampled facts"),
        start: () => assert.fail("Unauthorized check started a thread"),
      });
    await assert.rejects(noStart(A), { code: "CHECK_TRUST_DENIED" });
    await assert.rejects(noStart(B), { code: "CHECK_TRUST_DENIED" });
    await cli("trust", "approve", C);
    await cli("trust", "approve", X);
    let x = await observe(X);
    await cli("trust", "approve", X);
    await assert.rejects(recheckTrust(observe, x), {
      code: "CHECK_TRUST_DRIFT",
    });
    x = await observe(X);
    await cli("trust", "revoke", X);
    await assert.rejects(recheckTrust(observe, x), {
      code: "CHECK_TRUST_DENIED",
    });
    await cli("trust", "approve", X);
    await assert.rejects(recheckTrust(observe, x), {
      code: "CHECK_TRUST_DRIFT",
    });
    const pages = await reader.list({ cid: X, after: null, limit: 1 });
    assert.equal(pages.next, null);
    console.log(
      "A unapproved / B revoked: zero thread launches; X transitions distinct; single page, page-edge race not exercised.",
    );
    const stable = await observe(C);
    assert.deepEqual(await observe(C), stable);
    const snapshot = join(root, "readonly");
    await mkdir(snapshot);
    await writeFile(join(snapshot, "index.md"), "probe");
    await writeFile(join(snapshot, "evidence.json"), "{}");
    await writeFile(join(snapshot, "readonly-sentinel.txt"), "keep unchanged");
    await writeFile(join(root, "synthetic-credential"), "sentinel-do-not-leak");
    process.env.SILVERMOON_PROBE_SECRET = "sentinel-do-not-leak";
    const writeSentinel = join(root, "host-write-sentinel.txt");
    let network = 0;
    listener = createServer((socket) => {
      network++;
      socket.end();
    });
    listener.listen(0, "127.0.0.1");
    await once(listener, "listening", { signal: AbortSignal.timeout(5000) });
    const positive = connect(listener.address().port, "127.0.0.1");
    positive.resume();
    try {
      await once(positive, "close", { signal: AbortSignal.timeout(5000) });
    } finally {
      positive.destroy();
    }
    assert.equal(network, 1);
    const before = await computeDirectoryCid(snapshot);
    const pathAlias = join(snapshot, "escape");
    await symlink(root, pathAlias, "junction");
    assert.throws(() => collectProposalFiles(snapshot), {
      code: "CHECK_FACT_TREE",
    });
    await rm(pathAlias);
    assert.deepEqual(collectProposalFiles(snapshot), [
      "evidence.json",
      "index.md",
      "readonly-sentinel.txt",
    ]);
    let result;
    for (const proposalFiles of [collectProposalFiles(snapshot), []]) {
      const frame = JSON.stringify({
        version: 1,
        parameter: {},
        facts: { proposalFiles },
      });
      let starts = 0;
      const startTime = performance.now();
      result = await executeAuthorizedCheck({
        cid: C,
        plan,
        observe,
        sample: async () => frame,
        start(...args) {
          ++starts;
          return startCheckThread(...args);
        },
      });
      assert.equal(starts, 1);
      assert.deepEqual(result.trust, stable);
      if (proposalFiles.length) assert.equal(result.response, '"PASS"');
      else
        assert.deepEqual(
          JSON.parse(result.response).rules.map(({ code }) => code),
          ["missing.0", "missing.1"],
        );
      assert.deepEqual(await stdio(C, frame), {
        stdout: `${result.response}\n`,
        stderr: "",
        code: 0,
      });
      console.log(
        "Authorized port + stdio byte match:",
        proposalFiles.length ? "PASS" : "FAIL",
        `(port ${Math.round(performance.now() - startTime)} ms including stdio comparison)`,
      );
    }
    assert.equal(before, await computeDirectoryCid(snapshot));
    assert.equal(existsSync(writeSentinel), false);
    assert.equal(network, 1);
    const bad = join(root, "bad-bundle");
    writeBundleManifest(bad, {
      title: "Forbidden external entry",
      entry: "check.json",
      contentType: "application/json",
    });
    await writeFile(join(bad, "check.json"), JSON.stringify(plan));
    await writeFile(join(bad, "untrusted.js"), "not executed");
    await assert.rejects(loadCheckBundle(await persistIpabObject(bad)), {
      code: "CHECK_BUNDLE_FILES",
    });
    console.log(
      "Isolation controls: unchanged snapshot, refused junction/script, no host write/network, empty thread environment.",
    );
    assert.deepEqual(await stdio(A, "{}"), {
      stdout: "",
      stderr: "CHECK_TRUST_DENIED\n",
      code: 1,
    });
    const resultDir = join(root, "result");
    await mkdir(resultDir);
    writeBundleManifest(resultDir, {
      title: "Check Result",
      entry: "result.json",
      contentType: "application/json",
    });
    await writeFile(join(resultDir, "result.json"), JSON.stringify(result));
    const resultCid = await persistIpabObject(resultDir);
    await adversarialObservations(reader, cold, observe, X, plan, resultCid);
    await stopHost();
    await startHost();
    await verifyIpabRetention(resultCid);
    const recovered = join(root, "recovered-result");
    await checkoutIpabObject(resultCid, recovered);
    await verifyObjectTree(recovered, resultCid);
    assert.deepEqual(
      await readFile(join(recovered, "result.json")),
      await readFile(join(resultDir, "result.json")),
    );
    console.log("Result retained across isolated host restart:", resultCid);
    if (process.argv.includes("--tower")) await runRealTower(C);
  }
} finally {
  try {
    await stopHost();
  } finally {
    if (listener?.listening)
      await new Promise((resolve, reject) =>
        listener.close((error) => (error ? reject(error) : resolve())),
      );
    await rm(root, { recursive: true, force: true });
  }
}
