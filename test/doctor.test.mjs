import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  createTask,
  importPreset,
  initProject,
  runDoctor,
  setRoleModel,
} from "../lib/core.mjs";
import { cliEnv } from "./cli-env.mjs";
import { invoke, tempRoot } from "./storage-fixture.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const skillRoot = resolve(__dirname, "..");
const silvermoonBin = join(skillRoot, "bin", "silvermoon.mjs");

const tmpRoot = join(
  skillRoot,
  ".test-tmp",
  `doctor-${process.pid}-${Date.now()}`,
);
mkdirSync(tmpRoot, { recursive: true });

after(() => {
  rmSync(tmpRoot, { recursive: true, force: true });
});

function runCli(script, args, envExtra = {}) {
  const res = spawnSync(process.execPath, [script, ...args], {
    encoding: "utf8",
    env: cliEnv(envExtra),
  });
  return {
    status: res.status,
    stdout: (res.stdout || "").trim(),
    stderr: (res.stderr || "").trim(),
    json() {
      return JSON.parse(this.stdout || this.stderr);
    },
  };
}

it("TC-DOC-01..04: reports storage provenance in both formats without mutating paths", async (t) => {
  const root = tempRoot(t, "doctor-storage");
  const home = join(root, "home");
  const fakeRun = () => ({ ok: true, stdout: "mock", stderr: "" });
  const missing = runDoctor({ homeDir: home, runCommand: fakeRun });
  assert.equal(missing.ok, true);
  assert.equal(missing.paths.ledger, null);
  assert.equal(existsSync(home), false);
  mkdirSync(home);
  const configPath = join(home, "config.json");
  const adapters = { fake: { executable: process.execPath } };
  const write = (value) =>
    writeFileSync(configPath, JSON.stringify({ adapters, ...value }));
  const locations = [
    {
      source: "cli",
      ledger: join(root, "explicit"),
      args: ["--ledger", join(root, "explicit")],
      vars: { SILVERMOON_LEDGER: join(root, "not-selected") },
    },
    {
      source: "env",
      ledger: join(root, "env"),
      args: [],
      vars: { SILVERMOON_LEDGER: join(root, "env") },
    },
    {
      source: "config",
      ledger: join(root, "data", "projects", "demo"),
      args: ["--project", "demo"],
    },
    {
      source: "default",
      ledger: join(home, "projects", "demo"),
      args: ["--project", "demo"],
    },
  ];
  write({ dataDir: "../data", worktreeDir: "../short", archiveDir: "../cold" });
  const snapshot = () => readdirSync(root, { recursive: true }).sort();
  const before = snapshot();
  const device = invoke(home, ["doctor", "--adapter", "fake", "--json"]);
  assert.equal(device.status, 0, device.stderr);
  assert.equal(JSON.parse(device.stdout).paths.ledger, null);
  assert.deepEqual(snapshot(), before);
  for (const { source, ledger, args, vars } of locations) {
    await initProject({ ledgerDir: ledger, slug: "demo", goal: "test" });
    write({
      ...(source !== "default" && { dataDir: "../data" }),
      worktreeDir: "../short",
      archiveDir: "../cold",
    });
    const snapshotBefore = snapshot();
    const res = invoke(
      home,
      ["doctor", "--adapter", "fake", ...args, "--json"],
      { env: vars },
    );
    const data = JSON.parse(res.stdout);
    assert.equal(res.status, 0, res.stdout);
    assert.deepEqual(data.paths.ledger, {
      path: ledger,
      source,
      ...(["default", "config"].includes(source) && { derivedFrom: "dataDir" }),
    });
    assert.equal(
      data.checks.find(({ id }) => id === "ledger.state")?.status,
      "pass",
    );
    const text = invoke(home, ["doctor", "--adapter", "fake", ...args], {
      env: vars,
    });
    assert.equal(text.status, 0, text.stderr);
    for (const [field, info] of Object.entries(data.paths)) {
      assert.ok(
        text.stdout.includes(
          `${field}: ${info.path} [${info.source}${info.derivedFrom ? ` ← ${info.derivedFrom}` : ""}]`,
        ),
        text.stdout,
      );
    }
    assert.deepEqual(snapshot(), snapshotBefore);
  }
  const file = join(root, "file");
  writeFileSync(file, "keep");
  for (const { archiveDir, code, path } of [
    { archiveDir: "\0", code: "INVALID_PATH", path: null },
    { archiveDir: "../file", code: "PATH_ACCESS", path: file },
    { archiveDir: "../short", code: "PATH_OVERLAP", path: join(root, "short") },
  ]) {
    write({ worktreeDir: "../short", archiveDir });
    const json = invoke(home, ["doctor", "--adapter", "fake", "--json"]);
    assert.equal(json.status, 3, json.stderr);
    const report = JSON.parse(json.stdout);
    assert.equal(report.paths.archiveDir?.path ?? null, path);
    assert.ok(
      report.checks.some(
        (check) => check.id.startsWith("paths.") && check.code === code,
      ),
    );
    const human = invoke(home, ["doctor", "--adapter", "fake"]);
    assert.equal(human.status, 3);
    assert.match(human.stdout, /archiveDir/);
  }
  const missingValue = invoke(home, ["doctor", "--json", "--ledger"]);
  assert.equal(missingValue.status, 3);
  assert.equal(
    JSON.parse(missingValue.stdout).checks.find(
      ({ id }) => id === "paths.ledger",
    ).code,
    "INVALID_PATH",
  );
});

describe("Silvermoon Doctor & Runner Preflight", () => {
  it("runs pure device-level doctor without --ledger, stays read-only, and returns structured JSON", () => {
    const missingHome = join(tmpRoot, "uncreated-home");
    const fakeRun = (bin, args) => {
      if (bin === "copilot" && args[0] === "--version") {
        return {
          ok: true,
          status: 0,
          stdout: "copilot 1.2.3",
          stderr: "",
          error: null,
        };
      }
      return {
        ok: false,
        status: 127,
        stdout: "",
        stderr: "not found",
        error: "ENOENT",
      };
    };

    const report = runDoctor({ homeDir: missingHome, runCommand: fakeRun });
    assert.equal(report.ok, true);
    assert.equal(report.exitCode, 0);
    assert.equal(
      existsSync(missingHome),
      false,
      "doctor MUST be strictly read-only and never create homeDir",
    );
    assert.equal(
      report.checks.find((c) => c.id === "node.version")?.status,
      "pass",
    );
    assert.equal(
      report.checks.find((c) => c.id === "home.config")?.status,
      "pass",
    );
    assert.equal(
      report.checks.find((c) => c.id === "adapter.copilot")?.status,
      "pass",
    );
    assert.equal(
      report.checks.find((c) => c.id === "adapter.codex")?.status,
      "warn",
    );
    assert.equal(
      report.checks.find((c) => c.id === "ledger.state"),
      undefined,
    );

    // Also test CLI invocation without --ledger using a custom registered adapter pointing to node
    const cliHome = join(tmpRoot, "cli-home-ok");
    mkdirSync(cliHome, { recursive: true });
    writeFileSync(
      join(cliHome, "config.json"),
      JSON.stringify({
        adapters: {
          "mock-ok": { executable: process.execPath, args: ["noop.mjs"] },
        },
      }),
      "utf8",
    );
    const cliRes = runCli(
      silvermoonBin,
      ["doctor", "--adapter", "mock-ok", "--json"],
      { SILVERMOON_HOME: cliHome },
    );
    assert.equal(cliRes.status, 0);
    const parsed = cliRes.json();
    assert.equal(parsed.ok, true);
    assert.equal(parsed.exitCode, 0);
    assert.equal(
      parsed.checks.find((c) => c.id === "adapter.mock-ok")?.status,
      "pass",
    );
  });

  it("fails with exitCode 3 when config.json is corrupted and warns on non-UTF-8 soul.md", () => {
    const badHome = join(tmpRoot, "bad-config-home");
    mkdirSync(badHome, { recursive: true });
    writeFileSync(join(badHome, "config.json"), "{broken json", "utf8");

    const cliRes = runCli(silvermoonBin, ["doctor", "--json"], {
      SILVERMOON_HOME: badHome,
    });
    assert.equal(cliRes.status, 3);
    const parsed = cliRes.json();
    assert.equal(parsed.ok, false);
    assert.equal(parsed.exitCode, 3);
    const homeCheck = parsed.checks.find((c) => c.id === "home.config");
    assert.equal(homeCheck?.status, "fail");
    assert.equal(homeCheck?.blocking, true);

    // Non-UTF-8 soul.md should produce non-blocking warn (not fail)
    const warnHome = join(tmpRoot, "warn-soul-home");
    mkdirSync(warnHome, { recursive: true });
    writeFileSync(join(warnHome, "soul.md"), Buffer.from([0xff, 0xfe, 0x80]));
    const warnReport = runDoctor({
      homeDir: warnHome,
      adapter: "copilot",
      runCommand: () => ({
        ok: true,
        status: 0,
        stdout: "copilot 1.0",
        stderr: "",
        error: null,
      }),
    });
    assert.equal(warnReport.ok, true);
    assert.equal(
      warnReport.checks.find((c) => c.id === "home.config")?.status,
      "warn",
    );
  });

  it("fails on unknown --adapter or non-executable adapter", () => {
    const home = join(tmpRoot, "adapter-fail-home");
    mkdirSync(home, { recursive: true });

    const unknownReport = runDoctor({
      homeDir: home,
      adapter: "nonexistent-harness",
      runCommand: () => ({
        ok: true,
        status: 0,
        stdout: "ok",
        stderr: "",
        error: null,
      }),
    });
    assert.equal(unknownReport.ok, false);
    assert.equal(unknownReport.exitCode, 3);
    assert.equal(
      unknownReport.checks.find((c) => c.id === "adapter.nonexistent-harness")
        ?.status,
      "fail",
    );

    const unrunnableReport = runDoctor({
      homeDir: home,
      adapter: "codex",
      runCommand: () => ({
        ok: false,
        status: 127,
        stdout: "",
        stderr: "not found",
        error: "ENOENT",
      }),
    });
    assert.equal(unrunnableReport.ok, false);
    assert.equal(unrunnableReport.exitCode, 3);
    const codexCheck = unrunnableReport.checks.find(
      (c) => c.id === "adapter.codex",
    );
    assert.equal(codexCheck?.status, "fail");
    assert.equal(codexCheck?.blocking, true);
    assert.ok(codexCheck?.hint);
  });

  it("requires git only when ledger has active git-worktree tasks, not for workspace.mode=none", async () => {
    const home = join(tmpRoot, "ledger-git-home");
    mkdirSync(home, { recursive: true });

    // Ledger with workspace.mode = "none" active task
    const ledgerNone = join(tmpRoot, "ledger-none");
    await initProject({
      ledgerDir: ledgerNone,
      slug: "none-proj",
      goal: "test",
    });
    await importPreset({
      ledgerDir: ledgerNone,
      presetRef: "software-dev",
      skillRoot,
    });
    await createTask({
      ledgerDir: ledgerNone,
      title: "Research Task",
      towerJson: {
        stages: [
          { id: "s1", deliverable: "01-s1", proposer: "pm", approvers: [] },
        ],
      },
      workspace: { mode: "none" },
      activate: true,
    });

    const noGitRun = (bin) => {
      if (bin === "copilot") {
        return {
          ok: true,
          status: 0,
          stdout: "copilot 1.0",
          stderr: "",
          error: null,
        };
      }
      return {
        ok: false,
        status: 127,
        stdout: "",
        stderr: "git not found",
        error: "ENOENT",
      };
    };

    const reportNone = runDoctor({
      homeDir: home,
      adapter: "copilot",
      ledgerDir: ledgerNone,
      runCommand: noGitRun,
    });
    assert.equal(
      reportNone.ok,
      true,
      "workspace.mode=none MUST NOT require git",
    );
    assert.equal(
      reportNone.checks.find((c) => c.id === "workspace.git")?.status,
      "pass",
    );

    // Ledger with active git-worktree task
    const ledgerGit = join(tmpRoot, "ledger-git");
    await initProject({ ledgerDir: ledgerGit, slug: "git-proj", goal: "test" });
    await importPreset({
      ledgerDir: ledgerGit,
      presetRef: "software-dev",
      skillRoot,
    });
    await createTask({
      ledgerDir: ledgerGit,
      title: "Code Task",
      templateId: "feature",
      workspace: { mode: "git-worktree", path: join(tmpRoot, "fake-repo") },
      activate: true,
    });

    const reportGitFail = runDoctor({
      homeDir: home,
      adapter: "copilot",
      ledgerDir: ledgerGit,
      runCommand: noGitRun,
    });
    assert.equal(
      reportGitFail.ok,
      false,
      "active git-worktree task MUST fail when git is missing",
    );
    assert.equal(reportGitFail.exitCode, 3);
    assert.equal(
      reportGitFail.checks.find((c) => c.id === "workspace.git")?.status,
      "fail",
    );
  });

  it("silvermoon run preflight fails fast with exitCode 3 when configured adapter executable is missing", async () => {
    const home = join(tmpRoot, "runner-preflight-home");
    mkdirSync(home, { recursive: true });
    writeFileSync(
      join(home, "config.json"),
      JSON.stringify({
        adapters: {
          "broken-adapter": {
            executable: join(tmpRoot, "does-not-exist-bin.exe"),
            args: [],
          },
        },
      }),
      "utf8",
    );

    const ledger = join(tmpRoot, "runner-preflight-ledger");
    await initProject({ ledgerDir: ledger, slug: "pf-proj", goal: "test" });
    await importPreset({
      ledgerDir: ledger,
      presetRef: "software-dev",
      skillRoot,
    });
    await setRoleModel({
      ledgerDir: ledger,
      harness: "broken-adapter",
      role: "pm",
      model: "auto",
    });
    await createTask({
      ledgerDir: ledger,
      title: "Blocked by broken adapter",
      towerJson: {
        stages: [
          { id: "s1", deliverable: "01-s1", proposer: "pm", approvers: [] },
        ],
      },
      activate: true,
    });

    const res = runCli(
      silvermoonBin,
      ["run", "--ledger", ledger, "--adapter", "broken-adapter", "--json"],
      { SILVERMOON_HOME: home },
    );
    assert.equal(res.status, 3);
    const errJson = JSON.parse(res.stderr);
    assert.equal(errJson.ok, false);
    assert.equal(errJson.code, "PREFLIGHT_FAILED");
    assert.equal(errJson.exitCode, 3);
  });
});
