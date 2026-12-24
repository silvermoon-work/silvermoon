import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  activateTask,
  composeDispatchPrompt,
  computeNextAction,
  createTask,
  getSilvermoonHome,
  importPreset,
  initProject,
  loadLedgerState,
  resolveSoul,
  setRoleModel,
  setSoul,
  setStageApprovers,
} from "../lib/core.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const skillRoot = resolve(__dirname, "..");
const silvermoonBin = join(skillRoot, "bin", "silvermoon.mjs");
const silvermoonTemplate = join(skillRoot, "examples", "soul", "silvermoon.md");

const tmpRoot = join(
  skillRoot,
  ".test-tmp",
  `soul-${process.pid}-${Date.now()}`,
);
mkdirSync(tmpRoot, { recursive: true });

after(() => {
  rmSync(tmpRoot, { recursive: true, force: true });
});

function runBin(script, args, envExtra = {}, input = undefined) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (!k.startsWith("SILVERMOON_")) env[k] = v;
  }
  for (const [k, v] of Object.entries(envExtra)) {
    if (v === undefined) delete env[k];
    else env[k] = v;
  }
  const res = spawnSync(process.execPath, [script, ...args], {
    encoding: "utf8",
    env,
    ...(input !== undefined ? { input } : {}),
  });
  return {
    status: res.status,
    stdout: (res.stdout || "").trim(),
    stderr: (res.stderr || "").trim(),
    json() {
      return JSON.parse(this.stdout);
    },
  };
}

function runCli(args, envExtra = {}, input = undefined) {
  return runBin(silvermoonBin, args, envExtra, input);
}

function snapshotEventsDir(ledgerDir) {
  const eventsDir = join(ledgerDir, "events");
  const files = readdirSync(eventsDir).sort();
  const content = {};
  let totalEvents = 0;
  for (const f of files) {
    const raw = readFileSync(join(eventsDir, f));
    content[f] = raw.toString("hex");
    const lines = raw
      .toString("utf8")
      .split("\n")
      .filter((l) => l.trim().length > 0);
    totalEvents += lines.length;
  }
  return { files, content, totalEvents };
}

function makeSubTmp(name) {
  const dir = join(tmpRoot, name);
  mkdirSync(dir, { recursive: true });
  return dir;
}

describe("Soul Prompt (two-layer persona & isolation)", () => {
  it("resolves unset, user-only, project-only, extend, and replace layers", async () => {
    const base = makeSubTmp("layers");
    const home = join(base, "home");
    const ledger = join(base, "ledger");
    mkdirSync(home, { recursive: true });
    await initProject({ ledgerDir: ledger, slug: "soul-proj", goal: "test" });

    // 1. Default unset (even though example template exists in repo)
    assert.ok(existsSync(silvermoonTemplate));
    const unsetHuman = runCli(["show-soul", "--ledger", ledger], {
      SILVERMOON_HOME: home,
    });
    assert.equal(unsetHuman.status, 0, unsetHuman.stderr);
    assert.match(unsetHuman.stdout, /未启用/);

    const unsetRes = runCli(["show-soul", "--ledger", ledger, "--json"], {
      SILVERMOON_HOME: home,
    });
    assert.equal(unsetRes.status, 0, unsetRes.stderr);
    const unset = unsetRes.json();
    assert.equal(unset.effective, "");
    assert.deepEqual(unset.sources, []);
    assert.equal(unset.active, false);
    assert.equal(unset.mode, "extend");
    assert.equal(unset.user.present, false);
    assert.equal(unset.user.active, false);
    assert.equal(unset.project.present, false);
    assert.equal(unset.project.active, false);

    // 2. User-only via --from examples/soul/silvermoon.md
    const setUser = runCli(
      ["set-soul", "--scope", "user", "--from", silvermoonTemplate, "--json"],
      { SILVERMOON_HOME: home },
    );
    assert.equal(setUser.status, 0, setUser.stderr);
    assert.equal(setUser.json().cleared, false);
    assert.equal(setUser.json().mode, null);

    const userOnly = runCli(["show-soul", "--ledger", ledger, "--json"], {
      SILVERMOON_HOME: home,
    }).json();
    assert.deepEqual(userOnly.sources, ["user"]);
    assert.equal(userOnly.active, true);
    assert.equal(userOnly.mode, "extend");
    assert.equal(userOnly.user.present, true);
    assert.equal(userOnly.user.active, true);
    assert.equal(userOnly.project.present, false);
    assert.match(userOnly.effective, /银月/);

    // 3. Project extend (default mode)
    const setProjExtend = runCli(
      [
        "set-soul",
        "--scope",
        "project",
        "--ledger",
        ledger,
        "--from",
        "-",
        "--json",
      ],
      { SILVERMOON_HOME: home },
      "本项目额外保持极简清单风格。",
    );
    assert.equal(setProjExtend.status, 0, setProjExtend.stderr);
    assert.equal(setProjExtend.json().mode, "extend");
    assert.equal(setProjExtend.json().cleared, false);

    const extended = runCli(["show-soul", "--ledger", ledger, "--json"], {
      SILVERMOON_HOME: home,
    }).json();
    assert.deepEqual(extended.sources, ["user", "project"]);
    assert.equal(extended.mode, "extend");
    assert.equal(
      extended.effective,
      `${userOnly.effective}\n\n本项目额外保持极简清单风格。`,
    );

    // 4. Switch project mode only (--mode replace) without rewriting body
    const switchReplace = runCli(
      [
        "set-soul",
        "--scope",
        "project",
        "--ledger",
        ledger,
        "--mode",
        "replace",
        "--json",
      ],
      { SILVERMOON_HOME: home },
    );
    assert.equal(switchReplace.status, 0, switchReplace.stderr);
    assert.equal(switchReplace.json().mode, "replace");

    const replaced = runCli(["show-soul", "--ledger", ledger, "--json"], {
      SILVERMOON_HOME: home,
    }).json();
    assert.deepEqual(replaced.sources, ["project"]);
    assert.equal(replaced.mode, "replace");
    assert.equal(replaced.user.present, true);
    // Per tech-design: user.active reflects non-empty user body; sources reflects actual contribution
    assert.equal(replaced.user.active, true);
    assert.equal(replaced.project.active, true);
    assert.equal(replaced.effective, "本项目额外保持极简清单风格。");
    assert.doesNotMatch(replaced.effective, /银月/);

    // Human-readable output in replace mode must NOT print the overridden user body
    const replacedHuman = runCli(["show-soul", "--ledger", ledger], {
      SILVERMOON_HOME: home,
    });
    assert.equal(replacedHuman.status, 0, replacedHuman.stderr);
    assert.match(replacedHuman.stdout, /replace/);
    assert.match(replacedHuman.stdout, /本项目额外保持极简清单风格。/);
    assert.doesNotMatch(replacedHuman.stdout, /银月/);

    // 5. Clear user soul -> project still active
    const clearUser = runCli(
      ["set-soul", "--scope", "user", "--clear", "--json"],
      { SILVERMOON_HOME: home },
    );
    assert.equal(clearUser.status, 0, clearUser.stderr);
    assert.equal(clearUser.json().cleared, true);

    // Clearing again is idempotent
    const clearUserAgain = runCli(
      ["set-soul", "--scope", "user", "--clear", "--json"],
      { SILVERMOON_HOME: home },
    );
    assert.equal(clearUserAgain.status, 0, clearUserAgain.stderr);
    assert.equal(clearUserAgain.json().cleared, true);

    const projOnly = runCli(["show-soul", "--ledger", ledger, "--json"], {
      SILVERMOON_HOME: home,
    }).json();
    assert.deepEqual(projOnly.sources, ["project"]);
    assert.equal(projOnly.user.present, false);
    assert.equal(projOnly.user.active, false);
    assert.equal(projOnly.effective, "本项目额外保持极简清单风格。");

    // 6. Clear project soul -> back to none
    const clearProj = runCli(
      [
        "set-soul",
        "--scope",
        "project",
        "--ledger",
        ledger,
        "--clear",
        "--json",
      ],
      { SILVERMOON_HOME: home },
    );
    assert.equal(clearProj.status, 0, clearProj.stderr);
    const afterClear = runCli(["show-soul", "--ledger", ledger, "--json"], {
      SILVERMOON_HOME: home,
    }).json();
    assert.deepEqual(afterClear.sources, []);
    assert.equal(afterClear.active, false);
    assert.equal(afterClear.effective, "");
  });

  it("strictly respects SILVERMOON_HOME and ignores SILVERMOON_LEDGER even with --project", async () => {
    const base = makeSubTmp("env-strict");
    const fakeProfile = join(base, "fake-profile");
    const fakeDotSilvermoon = join(fakeProfile, ".silvermoon");
    const home = join(base, "home");
    const ledgerA = join(home, "projects", "proj-a");
    const ledgerB = join(base, "ledger-b");
    mkdirSync(fakeDotSilvermoon, { recursive: true });
    mkdirSync(home, { recursive: true });
    writeFileSync(
      join(fakeDotSilvermoon, "soul.md"),
      "OUT_OF_BOUNDS_HOME_SENTINEL",
      "utf8",
    );
    await initProject({ ledgerDir: ledgerA, slug: "proj-a", goal: "test A" });
    await initProject({ ledgerDir: ledgerB, slug: "proj-b", goal: "test B" });

    // Empty/whitespace SILVERMOON_HOME fails explicitly instead of falling back
    const emptyHomeRes = runCli(["show-soul", "--json"], {
      SILVERMOON_HOME: "   ",
      HOME: fakeProfile,
      USERPROFILE: fakeProfile,
    });
    assert.notEqual(emptyHomeRes.status, 0);
    assert.match(emptyHomeRes.stderr, /SILVERMOON_HOME/);

    const origHome = process.env.SILVERMOON_HOME;
    try {
      process.env.SILVERMOON_HOME = "";
      assert.throws(() => getSilvermoonHome(), /SILVERMOON_HOME/);
    } finally {
      if (origHome === undefined) delete process.env.SILVERMOON_HOME;
      else process.env.SILVERMOON_HOME = origHome;
    }

    // Fake HOME/.silvermoon/soul.md must never leak when SILVERMOON_HOME is set
    const isoHomeShow = runCli(["show-soul", "--json"], {
      SILVERMOON_HOME: home,
      HOME: fakeProfile,
      USERPROFILE: fakeProfile,
    });
    assert.equal(isoHomeShow.status, 0, isoHomeShow.stderr);
    assert.equal(isoHomeShow.json().effective, "");
    assert.equal(isoHomeShow.json().user.present, false);

    // Seed ledgerB with its own soul text
    const seedB = runCli(
      [
        "set-soul",
        "--scope",
        "project",
        "--ledger",
        ledgerB,
        "--from",
        "-",
        "--json",
      ],
      { SILVERMOON_HOME: home },
      "SOUL_FOR_B",
    );
    assert.equal(seedB.status, 0, seedB.stderr);

    // show-soul WITHOUT --ledger/--project MUST ignore SILVERMOON_LEDGER=ledgerB
    const noLedgerShow = runCli(["show-soul", "--json"], {
      SILVERMOON_HOME: home,
      SILVERMOON_LEDGER: ledgerB,
    });
    assert.equal(noLedgerShow.status, 0, noLedgerShow.stderr);
    assert.equal(noLedgerShow.json().project, null);
    assert.equal(noLedgerShow.json().effective, "");
    assert.equal(noLedgerShow.json().active, false);

    // set-soul --scope project without --ledger/--project refuses to fall back to SILVERMOON_LEDGER
    const noLedgerSet = runCli(
      ["set-soul", "--scope", "project", "--from", "-"],
      { SILVERMOON_HOME: home, SILVERMOON_LEDGER: ledgerB },
      "X",
    );
    assert.notEqual(noLedgerSet.status, 0);

    // Regression for blocking #1: SILVERMOON_LEDGER=ledgerB with --project proj-a
    // must target ledgerA (and NEVER ledgerB) for set, show, and clear!
    const setProjA = runCli(
      [
        "set-soul",
        "--scope",
        "project",
        "--project",
        "proj-a",
        "--from",
        "-",
        "--json",
      ],
      { SILVERMOON_HOME: home, SILVERMOON_LEDGER: ledgerB },
      "SOUL_FOR_A",
    );
    assert.equal(setProjA.status, 0, setProjA.stderr);
    assert.equal(setProjA.json().path, join(ledgerA, "soul.md"));
    assert.equal(existsSync(join(ledgerA, "soul.md")), true);
    assert.match(readFileSync(join(ledgerA, "soul.md"), "utf8"), /SOUL_FOR_A/);
    assert.match(readFileSync(join(ledgerB, "soul.md"), "utf8"), /SOUL_FOR_B/);

    const showProjA = runCli(["show-soul", "--project", "proj-a", "--json"], {
      SILVERMOON_HOME: home,
      SILVERMOON_LEDGER: ledgerB,
    });
    assert.equal(showProjA.status, 0, showProjA.stderr);
    assert.equal(showProjA.json().project.path, join(ledgerA, "soul.md"));
    assert.equal(showProjA.json().effective, "SOUL_FOR_A");

    const clearProjA = runCli(
      [
        "set-soul",
        "--scope",
        "project",
        "--project",
        "proj-a",
        "--clear",
        "--json",
      ],
      { SILVERMOON_HOME: home, SILVERMOON_LEDGER: ledgerB },
    );
    assert.equal(clearProjA.status, 0, clearProjA.stderr);
    assert.equal(existsSync(join(ledgerA, "soul.md")), false);
    assert.equal(existsSync(join(ledgerB, "soul.md")), true);
    assert.match(readFileSync(join(ledgerB, "soul.md"), "utf8"), /SOUL_FOR_B/);
  });

  it("validates headers, invalid flags, uninitialized ledgers, and same-file collisions", async () => {
    const base = makeSubTmp("validation");
    const home = join(base, "home");
    const ledger = join(base, "ledger");
    const uninitLedger = join(base, "uninit-ledger");
    mkdirSync(home, { recursive: true });
    mkdirSync(uninitLedger, { recursive: true });
    await initProject({ ledgerDir: ledger, slug: "val-proj", goal: "test" });

    // Uninitialized ledger refused for project set-soul
    const uninitRes = runCli(
      [
        "set-soul",
        "--scope",
        "project",
        "--ledger",
        uninitLedger,
        "--from",
        "-",
      ],
      { SILVERMOON_HOME: home },
      "Hi",
    );
    assert.notEqual(uninitRes.status, 0);
    assert.match(uninitRes.stderr, /not initialized/i);

    // Conflicting, removed, & missing flags
    const badCalls = [
      ["set-soul", "--scope", "user", "--mode", "replace", "--from", "-"],
      ["set-soul", "--scope", "user", "--ledger", ledger, "--from", "-"],
      [
        "set-soul",
        "--scope",
        "project",
        "--ledger",
        ledger,
        "--project",
        "val-proj",
        "--from",
        "-",
      ],
      ["set-soul", "--scope", "user", "--text", "a"],
      [
        "set-soul",
        "--scope",
        "user",
        "--text",
        "a",
        "--from",
        silvermoonTemplate,
      ],
      ["set-soul", "--scope", "user", "--clear", "--from", "-"],
      ["set-soul", "--scope", "user"],
      ["set-soul", "--scope", "user", "--from"],
      ["set-soul", "--scope", "project", "--ledger", ledger, "--mode", "merge"],
      [
        "set-soul",
        "--scope",
        "project",
        "--ledger",
        ledger,
        "--mode",
        "replace",
      ], // no existing project soul
      ["show-soul", "--ledger", ledger, "--project", "val-proj"],
    ];
    for (const args of badCalls) {
      const r = runCli(args, { SILVERMOON_HOME: home }, "x");
      assert.notEqual(
        r.status,
        0,
        `Expected failure for args: ${args.join(" ")}`,
      );
    }

    // Whitespace-only --from - clears that layer cleanly
    const seedUser = runCli(
      ["set-soul", "--scope", "user", "--from", "-"],
      { SILVERMOON_HOME: home },
      "Temp soul",
    );
    assert.equal(seedUser.status, 0, seedUser.stderr);
    const wsClear = runCli(
      ["set-soul", "--scope", "user", "--from", "-"],
      { SILVERMOON_HOME: home },
      "   ",
    );
    assert.equal(wsClear.status, 0, wsClear.stderr);
    assert.equal(wsClear.json().cleared, true);
    assert.equal(existsSync(join(home, "soul.md")), false);

    // Invalid project header
    writeFileSync(
      join(ledger, "soul.md"),
      "<!-- silvermoon-soul-mode: invalid -->\nBody\n",
      "utf8",
    );
    const badProjHeader = runCli(["show-soul", "--ledger", ledger], {
      SILVERMOON_HOME: home,
    });
    assert.notEqual(badProjHeader.status, 0);
    assert.match(badProjHeader.stderr, /Invalid soul mode header/i);

    // --clear can recover by deleting a corrupted project soul.md
    const clearCorrupt = runCli(
      ["set-soul", "--scope", "project", "--ledger", ledger, "--clear"],
      { SILVERMOON_HOME: home },
    );
    assert.equal(clearCorrupt.status, 0, clearCorrupt.stderr);
    assert.equal(existsSync(join(ledger, "soul.md")), false);

    // Strict UTF-8 validation: --from with invalid UTF-8 bytes (FF FE 61) fails non-zero
    // and leaves pre-existing soul.md byte-for-byte unchanged
    const goodSeed = runCli(
      ["set-soul", "--scope", "user", "--from", "-", "--json"],
      { SILVERMOON_HOME: home },
      "VALID_EXISTING_SOUL",
    );
    assert.equal(goodSeed.status, 0, goodSeed.stderr);
    const userSoulPath = join(home, "soul.md");
    const beforeBadImport = readFileSync(userSoulPath);
    const badUtf8File = join(base, "bad-utf8.bin");
    writeFileSync(badUtf8File, Buffer.from([0xff, 0xfe, 0x61]));

    const badImportRes = runCli(
      ["set-soul", "--scope", "user", "--from", badUtf8File],
      { SILVERMOON_HOME: home },
    );
    assert.notEqual(badImportRes.status, 0);
    assert.match(badImportRes.stderr, /UTF-8/i);
    assert.deepEqual(readFileSync(userSoulPath), beforeBadImport);

    // Corrupted non-UTF-8 project soul.md on disk fails show-soul and mode-only set-soul
    // without modifying the file, and --clear recovers cleanly
    const projSoulPath = join(ledger, "soul.md");
    const corruptBytes = Buffer.from([0xff, 0xfe, 0x61]);
    writeFileSync(projSoulPath, corruptBytes);
    const showCorrupt = runCli(["show-soul", "--ledger", ledger, "--json"], {
      SILVERMOON_HOME: home,
    });
    assert.notEqual(showCorrupt.status, 0);
    assert.match(showCorrupt.stderr, /UTF-8/i);
    assert.deepEqual(readFileSync(projSoulPath), corruptBytes);

    const modeCorrupt = runCli(
      [
        "set-soul",
        "--scope",
        "project",
        "--ledger",
        ledger,
        "--mode",
        "replace",
      ],
      { SILVERMOON_HOME: home },
    );
    assert.notEqual(modeCorrupt.status, 0);
    assert.match(modeCorrupt.stderr, /UTF-8/i);
    assert.deepEqual(readFileSync(projSoulPath), corruptBytes);

    const clearCorruptUtf8 = runCli(
      ["set-soul", "--scope", "project", "--ledger", ledger, "--clear"],
      { SILVERMOON_HOME: home },
    );
    assert.equal(clearCorruptUtf8.status, 0, clearCorruptUtf8.stderr);
    assert.equal(existsSync(projSoulPath), false);

    // Clear seeded user soul before same-file check
    runCli(["set-soul", "--scope", "user", "--clear"], {
      SILVERMOON_HOME: home,
    });

    // Same-file collision (SILVERMOON_HOME === ledgerDir)
    const origHome = process.env.SILVERMOON_HOME;
    try {
      process.env.SILVERMOON_HOME = ledger;
      assert.throws(() => resolveSoul({ ledgerDir: ledger }), /same file/i);
      assert.throws(
        () => setSoul({ scope: "project", ledgerDir: ledger, text: "hello" }),
        /same file/i,
      );
    } finally {
      if (origHome === undefined) delete process.env.SILVERMOON_HOME;
      else process.env.SILVERMOON_HOME = origHome;
    }
  });

  it("never mutates any event segment/consensus and never leaks into any role propose/review dispatch or prompt (AC-2/AC-3)", async () => {
    const base = makeSubTmp("isolation");
    const home = join(base, "home");
    const ledger = join(base, "ledger");
    const workDir = join(base, "workspace");
    mkdirSync(home, { recursive: true });
    mkdirSync(workDir, { recursive: true });

    // Force small event segments so both sealed segments and current.jsonl exist
    const origSegSize = process.env.SILVERMOON_EVENT_SEGMENT_SIZE;
    process.env.SILVERMOON_EVENT_SEGMENT_SIZE = "3";
    try {
      await initProject({ ledgerDir: ledger, slug: "iso-proj", goal: "test" });
      await importPreset({
        ledgerDir: ledger,
        presetRef: "software-dev",
        skillRoot,
      });
      for (const role of ["pm", "arch", "dev", "qa"]) {
        await setRoleModel({
          ledgerDir: ledger,
          harness: "copilot",
          role,
          model: `model-${role}`,
        });
      }
      const created = await createTask({
        ledgerDir: ledger,
        title: "Full 4-role isolation check",
        templateId: "feature",
        workspace: { mode: "dir", path: workDir },
      });
      // Make dev the approver of tech-design so all 4 roles (pm, arch, dev, qa)
      // execute BOTH propose AND review in this task!
      await setStageApprovers({
        ledgerDir: ledger,
        taskId: created.id,
        stageId: "tech-design",
        approvers: ["dev"],
      });
      await activateTask({ ledgerDir: ledger, taskId: created.id });

      const userSentinel = "USER_SOUL_SENTINEL_YINYUE_7788";
      const projSentinel = "PROJECT_SOUL_SENTINEL_9900";

      // Advance requirements stage to approved consensus first so we have
      // an existing approved consensus AND multiple sealed event segments
      const envForRun = {
        SILVERMOON_HOME: home,
        SILVERMOON_EVENT_SEGMENT_SIZE: "3",
      };

      const assertNoLeak = (next, expectedRole, expectedAction) => {
        assert.equal(next.kind, "dispatch");
        const pkt = next.parallelizable[0];
        assert.equal(pkt.role, expectedRole);
        assert.equal(pkt.action, expectedAction);
        const prompt = composeDispatchPrompt(pkt);
        assert.equal(prompt.includes(userSentinel), false);
        assert.equal(prompt.includes(projSentinel), false);
        const rawPkt = JSON.stringify(next);
        assert.equal(rawPkt.includes(userSentinel), false);
        assert.equal(rawPkt.includes(projSentinel), false);
        return pkt;
      };

      const buildDispatchEnv = (pkt) => ({
        ...envForRun,
        SILVERMOON_DISPATCH_ID: pkt.dispatchId,
        SILVERMOON_DISPATCH_PRECONDITIONS: JSON.stringify({
          dispatchId: pkt.dispatchId,
          taskId: pkt.taskId,
          stageId: pkt.stageId,
          action: pkt.action,
          role: pkt.role,
          roleCid: pkt.roleCid,
          dispatchEpoch: pkt.dispatchEpoch,
          towerRevision: pkt.towerRevision,
          contractRevision: pkt.contractRevision,
          approvalPolicyRevision: pkt.approvalPolicyRevision,
          workspaceRevision: pkt.workspaceRevision,
          expectedUpstreamConsensusId: pkt.expectedUpstreamConsensusId,
          expectedProposalId: pkt.expectedProposalId,
          directiveWatermarkSeq: pkt.directiveWatermarkSeq,
        }),
      });

      const runWorkerPropose = (pkt, summary) => {
        const wEnv = buildDispatchEnv(pkt);
        const prep = runBin(
          silvermoonBin,
          [
            "worker",
            "--as",
            pkt.role,
            "--ledger",
            ledger,
            "prepare-draft",
            "--task",
            String(pkt.taskId),
            "--stage",
            pkt.stageId,
          ],
          wEnv,
        );
        assert.equal(prep.status, 0, prep.stderr);
        const delivDir = join(prep.json().draftDir, "deliverable");
        writeFileSync(
          join(delivDir, "index.md"),
          `# ${pkt.stageId}\n\nDeliverable by ${pkt.role}.\n`,
          "utf8",
        );
        const prop = runBin(
          silvermoonBin,
          [
            "worker",
            "--as",
            pkt.role,
            "--ledger",
            ledger,
            "propose-stage",
            "--task",
            String(pkt.taskId),
            "--stage",
            pkt.stageId,
            "--from",
            delivDir,
            "--summary",
            summary,
          ],
          wEnv,
        );
        assert.equal(prop.status, 0, prop.stderr);
        return prop.json();
      };

      const runWorkerApprove = (pkt) => {
        const wEnv = buildDispatchEnv(pkt);
        const app = runBin(
          silvermoonBin,
          [
            "worker",
            "--as",
            pkt.role,
            "--ledger",
            ledger,
            "approve-stage",
            "--task",
            String(pkt.taskId),
            "--stage",
            pkt.stageId,
            "--comment",
            "-",
          ],
          wEnv,
          `Approved by ${pkt.role}`,
        );
        assert.equal(app.status, 0, app.stderr);
      };

      // Enable both Soul layers before stepping through all 4 roles
      assert.equal(
        runCli(
          ["set-soul", "--scope", "user", "--from", "-"],
          envForRun,
          userSentinel,
        ).status,
        0,
      );
      assert.equal(
        runCli(
          ["set-soul", "--scope", "project", "--ledger", ledger, "--from", "-"],
          envForRun,
          projSentinel,
        ).status,
        0,
      );

      const seen = new Set();

      // 1. pm propose (requirements) -> user approve
      let next = await computeNextAction(loadLedgerState(ledger), {
        ledgerDir: ledger,
        adapter: "copilot",
        skillRoot,
      });
      let pkt = assertNoLeak(next, "pm", "propose");
      seen.add("pm:propose");
      const reqProp = runWorkerPropose(pkt, "req v1");
      const reqConfFile = join(base, "req-conf.txt");
      writeFileSync(reqConfFile, "user confirmed requirements in test", "utf8");
      const userApp = runCli(
        [
          "approve-stage",
          "--ledger",
          ledger,
          "--task",
          "1",
          "--stage",
          "requirements",
          "--role",
          "user",
          "--proposal",
          String(reqProp.proposalId),
          "--confirmation",
          reqConfFile,
          "--comment",
          "-",
        ],
        envForRun,
        "ok",
      );
      assert.equal(userApp.status, 0, userApp.stderr);

      // Snapshot ALL event segments (sealed + current.jsonl), latestSeq, and existing consensus
      const beforeSnap = snapshotEventsDir(ledger);
      assert.ok(
        beforeSnap.files.length >= 2,
        `Expected sealed segment + current.jsonl, got: ${beforeSnap.files.join(", ")}`,
      );
      const beforeState = loadLedgerState(ledger);
      const beforeSeq = beforeState.latestSeq;
      const beforeReqStage = beforeState.tasks
        .get(created.id)
        .tower.stages.find((s) => s.stageId === "requirements");
      assert.ok(
        beforeReqStage?.currentConsensusId,
        "requirements must have approved consensus",
      );
      const beforeReqConsensus = JSON.stringify(beforeReqStage);

      // Run full Soul mutation sequence: set user, set project, switch replace, switch extend, clear project, clear user
      const soulOps = [
        {
          args: ["set-soul", "--scope", "user", "--from", "-"],
          input: `${userSentinel}_V2`,
        },
        {
          args: [
            "set-soul",
            "--scope",
            "project",
            "--ledger",
            ledger,
            "--from",
            "-",
          ],
          input: `${projSentinel}_V2`,
        },
        {
          args: [
            "set-soul",
            "--scope",
            "project",
            "--ledger",
            ledger,
            "--mode",
            "replace",
          ],
        },
        {
          args: [
            "set-soul",
            "--scope",
            "project",
            "--ledger",
            ledger,
            "--mode",
            "extend",
          ],
        },
        {
          args: [
            "set-soul",
            "--scope",
            "project",
            "--ledger",
            ledger,
            "--clear",
          ],
        },
        { args: ["set-soul", "--scope", "user", "--clear"] },
      ];
      for (const op of soulOps) {
        const res = runCli(op.args, envForRun, op.input);
        assert.equal(
          res.status,
          0,
          `${op.args.join(" ")} failed: ${res.stderr}`,
        );
        const afterSnap = snapshotEventsDir(ledger);
        assert.deepEqual(
          afterSnap,
          beforeSnap,
          `Events mutated by: ${op.args.join(" ")}`,
        );
        const afterState = loadLedgerState(ledger);
        assert.equal(afterState.latestSeq, beforeSeq);
        assert.equal(
          JSON.stringify(
            afterState.tasks
              .get(created.id)
              .tower.stages.find((s) => s.stageId === "requirements"),
          ),
          beforeReqConsensus,
        );
      }

      // Re-enable both sentinels for remaining 4-role propose + review sweep
      assert.equal(
        runCli(
          ["set-soul", "--scope", "user", "--from", "-"],
          envForRun,
          userSentinel,
        ).status,
        0,
      );
      assert.equal(
        runCli(
          ["set-soul", "--scope", "project", "--ledger", ledger, "--from", "-"],
          envForRun,
          projSentinel,
        ).status,
        0,
      );

      // 2. arch propose (tech-design) -> dev review
      next = await computeNextAction(loadLedgerState(ledger), {
        ledgerDir: ledger,
        adapter: "copilot",
        skillRoot,
      });
      pkt = assertNoLeak(next, "arch", "propose");
      seen.add("arch:propose");
      runWorkerPropose(pkt, "design v1");

      next = await computeNextAction(loadLedgerState(ledger), {
        ledgerDir: ledger,
        adapter: "copilot",
        skillRoot,
      });
      pkt = assertNoLeak(next, "dev", "review");
      seen.add("dev:review");
      runWorkerApprove(pkt);

      // 3. qa propose (test-plan) -> pm review
      next = await computeNextAction(loadLedgerState(ledger), {
        ledgerDir: ledger,
        adapter: "copilot",
        skillRoot,
      });
      pkt = assertNoLeak(next, "qa", "propose");
      seen.add("qa:propose");
      runWorkerPropose(pkt, "test-plan v1");

      next = await computeNextAction(loadLedgerState(ledger), {
        ledgerDir: ledger,
        adapter: "copilot",
        skillRoot,
      });
      pkt = assertNoLeak(next, "pm", "review");
      seen.add("pm:review");
      runWorkerApprove(pkt);

      // 4. dev propose (implementation) -> arch review
      next = await computeNextAction(loadLedgerState(ledger), {
        ledgerDir: ledger,
        adapter: "copilot",
        skillRoot,
      });
      pkt = assertNoLeak(next, "dev", "propose");
      seen.add("dev:propose");
      runWorkerPropose(pkt, "impl v1");

      next = await computeNextAction(loadLedgerState(ledger), {
        ledgerDir: ledger,
        adapter: "copilot",
        skillRoot,
      });
      pkt = assertNoLeak(next, "arch", "review");
      seen.add("arch:review");
      runWorkerApprove(pkt);

      // 5. dev propose (landing) -> automatic consensus
      next = await computeNextAction(loadLedgerState(ledger), {
        ledgerDir: ledger,
        adapter: "copilot",
        skillRoot,
      });
      pkt = assertNoLeak(next, "dev", "propose");
      assert.equal(pkt.stageId, "landing");
      runWorkerPropose(pkt, "landing v1");

      // 6. dev propose (deployment) -> qa review
      next = await computeNextAction(loadLedgerState(ledger), {
        ledgerDir: ledger,
        adapter: "copilot",
        skillRoot,
      });
      pkt = assertNoLeak(next, "dev", "propose");
      assert.equal(pkt.stageId, "deployment");
      runWorkerPropose(pkt, "deploy v1");

      next = await computeNextAction(loadLedgerState(ledger), {
        ledgerDir: ledger,
        adapter: "copilot",
        skillRoot,
      });
      pkt = assertNoLeak(next, "qa", "review");
      seen.add("qa:review");
      runWorkerApprove(pkt);

      // Confirm every one of the 4 roles was checked for BOTH propose AND review
      for (const role of ["pm", "arch", "dev", "qa"]) {
        assert.ok(seen.has(`${role}:propose`), `Missing ${role}:propose`);
        assert.ok(seen.has(`${role}:review`), `Missing ${role}:review`);
      }

      // Confirm no event segment anywhere contains either sentinel
      const finalSnap = snapshotEventsDir(ledger);
      for (const f of finalSnap.files) {
        const text = readFileSync(join(ledger, "events", f), "utf8");
        assert.equal(text.includes(userSentinel), false);
        assert.equal(text.includes(projSentinel), false);
      }
    } finally {
      if (origSegSize === undefined) {
        delete process.env.SILVERMOON_EVENT_SEGMENT_SIZE;
      } else {
        process.env.SILVERMOON_EVENT_SEGMENT_SIZE = origSegSize;
      }
    }
  });
});
