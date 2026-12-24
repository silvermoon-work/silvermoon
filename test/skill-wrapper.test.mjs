import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { cliEnv } from "./cli-env.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, "..");
const wrapperBin = join(
  repoRoot,
  "skills",
  "silvermoon",
  "bin",
  "silvermoon.mjs",
);
const realCliBin = join(repoRoot, "bin", "silvermoon.mjs");

mkdirSync(join(repoRoot, ".test-tmp"), { recursive: true });
const tmpDir = mkdtempSync(join(repoRoot, ".test-tmp", "wrapper-"));

after(() => {
  rmSync(tmpDir, { recursive: true, force: true });
});

function runWrapper(args, { env = {}, input } = {}) {
  return spawnSync(process.execPath, [wrapperBin, ...args], {
    cwd: repoRoot,
    encoding: "utf8",
    shell: false,
    env: cliEnv({ SILVERMOON_HOME: join(tmpDir, "home"), ...env }),
    ...(input !== undefined ? { input } : {}),
  });
}

describe("skills/silvermoon/bin/silvermoon.mjs wrapper", () => {
  it("exits 127 with installation guidance when target CLI is missing", () => {
    const res = runWrapper(["--version"], {
      env: { SILVERMOON_CLI_BIN: join(tmpDir, "does-not-exist.mjs") },
    });
    assert.equal(res.status, 127);
    assert.match(res.stderr, /not found/i);
    assert.match(res.stderr, /npm install -g silvermoon@rc/);
  });

  it("exits 127 when PATH has no silvermoon binary and SILVERMOON_CLI_BIN is unset", () => {
    const res = runWrapper(["--version"], {
      env: { SILVERMOON_CLI_BIN: "", PATH: tmpDir },
    });
    assert.equal(res.status, 127);
    assert.match(res.stderr, /npm install -g silvermoon@rc/);
  });

  it("exits 2 with upgrade hint when target CLI version is too old (0.9.0)", () => {
    const fakeOld = join(tmpDir, "fake-old.mjs");
    writeFileSync(fakeOld, 'console.log("0.9.0");\n', "utf8");

    const res = runWrapper(["doctor"], {
      env: { SILVERMOON_CLI_BIN: fakeOld },
    });
    assert.equal(res.status, 2);
    assert.match(res.stderr, /0\.9\.0/);
    assert.match(res.stderr, /1\.0\.0-rc\.0/);
    assert.match(res.stderr, /npm install -g silvermoon@rc/);
  });

  it("exits 2 when target CLI major version mismatches (2.0.0)", () => {
    const fakeMajor = join(tmpDir, "fake-major.mjs");
    writeFileSync(fakeMajor, 'console.log("2.0.0");\n', "utf8");

    const res = runWrapper(["doctor"], {
      env: { SILVERMOON_CLI_BIN: fakeMajor },
    });
    assert.equal(res.status, 2);
    assert.match(res.stderr, /2\.0\.0/);
    assert.match(res.stderr, /npm install -g silvermoon@rc/);
  });

  it("forwards arguments, stdin (<file|->), and exit codes to a compatible real CLI", () => {
    // 1. Forward doctor --adapter <custom-node> --json (self-contained, independent of host CLIs)
    const homeDir = join(tmpDir, "home-custom-adapter");
    mkdirSync(homeDir, { recursive: true });
    writeFileSync(
      join(homeDir, "config.json"),
      JSON.stringify({
        adapters: {
          "local-node": { executable: process.execPath, args: [] },
        },
      }),
      "utf8",
    );
    const docRes = runWrapper(["doctor", "--adapter", "local-node", "--json"], {
      env: { SILVERMOON_CLI_BIN: realCliBin, SILVERMOON_HOME: homeDir },
    });
    assert.equal(docRes.status, 0, `doctor stderr: ${docRes.stderr}`);
    const parsed = JSON.parse(docRes.stdout);
    assert.equal(parsed.ok, true);
    assert.ok(
      Array.isArray(parsed.checks) &&
        parsed.checks.some((c) => c.id === "adapter.local-node"),
    );

    // 2. Forward stdin via <file|-> (init-project --goal -)
    const ledgerDir = join(tmpDir, "ledger-stdin");
    const goalText =
      "Preserve `backticks` and multiline\nMarkdown via wrapper.\n";
    const initRes = runWrapper(
      [
        "init-project",
        "--ledger",
        ledgerDir,
        "--slug",
        "wrapper-test",
        "--goal",
        "-",
        "--json",
      ],
      {
        env: { SILVERMOON_CLI_BIN: realCliBin },
        input: goalText,
      },
    );
    assert.equal(initRes.status, 0, `init stderr: ${initRes.stderr}`);
    const initParsed = JSON.parse(initRes.stdout);
    assert.equal(initParsed.ok, true);
    assert.equal(initParsed.goal, goalText);

    // 3. Preserve non-zero exit code from target CLI
    const failRes = runWrapper(
      ["show-task", "--ledger", ledgerDir, "--task", "999"],
      {
        env: { SILVERMOON_CLI_BIN: realCliBin },
      },
    );
    assert.notEqual(failRes.status, 0);
    assert.notEqual(failRes.status, 2);
    assert.notEqual(failRes.status, 127);
  });
});
