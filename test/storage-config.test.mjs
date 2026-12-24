import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { assertStorage, requireLedger, resolveStorage } from "../lib/core.mjs";
import { installFault, invoke, tempRoot } from "./storage-fixture.mjs";

function setup(t) {
  const root = tempRoot(t, "storage");
  const home = join(root, "home");
  mkdirSync(home);
  const config = join(home, "config.json");
  const write = (value) => writeFileSync(config, JSON.stringify(value));
  const snapshot = (options = {}) =>
    resolveStorage({ cwd: root, env: { SILVERMOON_HOME: home }, ...options });
  return { root, home, config, write, snapshot };
}

test("TC-CFG-01..09: storage defaults, independent roots, explicit overrides and fixed user files", (t) => {
  const { root, home, config, write, snapshot } = setup(t);
  const paths = snapshot({ projectSlug: "DEMO" }).paths;
  assert.deepEqual(paths, {
    configHome: { path: home, source: "env" },
    dataDir: { path: home, source: "default", derivedFrom: "configHome" },
    worktreeDir: {
      path: join(home, "worktrees"),
      source: "default",
      derivedFrom: "dataDir",
    },
    archiveDir: {
      path: join(home, "archives"),
      source: "default",
      derivedFrom: "dataDir",
    },
    ledger: {
      path: join(home, "projects", "demo"),
      source: "default",
      derivedFrom: "dataDir",
    },
  });
  const neutralHome = invoke(
    home,
    ["init-project", "--slug", "clean", "--json"],
    {
      env: { SILVERMOON_HOME: undefined, HOME: root, USERPROFILE: root },
    },
  );
  assert.equal(neutralHome.status, 0, neutralHome.stderr);
  assert.equal(
    JSON.parse(neutralHome.stdout).ledgerDir,
    join(root, ".silvermoon", "projects", "clean"),
  );
  write({ dataDir: "../data" });
  const derived = snapshot().paths;
  assert.equal(derived.worktreeDir.path, join(root, "data", "worktrees"));
  assert.equal(derived.archiveDir.path, join(root, "data", "archives"));
  for (const field of ["worktreeDir", "archiveDir"]) {
    write({ [field]: "explicit", profiles: { foo: "bar" }, extensions: 2 });
    const storage = snapshot();
    assert.deepEqual(storage.paths[field], {
      path: join(home, "explicit"),
      source: "config",
    });
    const other = field === "worktreeDir" ? "archiveDir" : "worktreeDir";
    assert.deepEqual(storage.paths[other], paths[other]);
    assert.deepEqual(storage.config.profiles, { foo: "bar" });
    assert.equal(storage.config.extensions, 2);
  }
  write({ dataDir: "../data", worktreeDir: "../wt", archiveDir: "../arc" });
  const expectedConfig = readFileSync(config);
  for (const name of ["soul", "preferences"]) {
    const input = `User-only ${name}\n`;
    const result = invoke(home, [`set-${name}`, "--from", "-", "--json"], {
      input,
    });
    assert.equal(result.status, 0, result.stderr);
    const shown = invoke(home, [`show-${name}`, "--json"]);
    assert.equal(shown.status, 0, shown.stderr);
    assert.equal(JSON.parse(shown.stdout).effective.trimEnd(), input.trimEnd());
    const file = `${name}.md`;
    assert.equal(readFileSync(join(home, file), "utf8"), input);
    assert.equal(existsSync(join(root, "data", file)), false);
  }
  assert.deepEqual(readFileSync(config), expectedConfig);
  const variants = [
    {
      extra: { ledgerOption: "cli" },
      envLedger: "env",
      path: join(root, "cli"),
      source: "cli",
    },
    { extra: {}, envLedger: "env", path: join(root, "env"), source: "env" },
    {
      extra: {},
      path: join(root, "data", "projects", "demo"),
      source: "config",
    },
  ];
  for (const { extra, envLedger, path, source } of variants) {
    const storage = snapshot({
      ...extra,
      projectSlug: "demo",
      env: { SILVERMOON_HOME: home, SILVERMOON_LEDGER: envLedger },
    });
    assert.equal(requireLedger(storage), path);
    assert.equal(storage.paths.ledger.source, source);
    assert.equal(storage.paths.worktreeDir.path, join(root, "wt"));
    assert.equal(storage.paths.archiveDir.path, join(root, "arc"));
  }
  for (const args of [["--ledger"], ["--ledger", ""], ["--ledger", "  "]]) {
    const result = invoke(
      home,
      ["init-project", "--slug", "bad", "--json", ...args],
      { env: { SILVERMOON_LEDGER: join(root, "env") } },
    );
    assert.notEqual(result.status, 0);
    assert.equal(JSON.parse(result.stderr).code, "INVALID_PATH");
  }
  for (const env of [{ SILVERMOON_LEDGER: " " }, { SILVERMOON_HOME: "" }]) {
    const result = invoke(home, ["init-project", "--slug", "bad", "--json"], {
      env,
    });
    assert.equal(JSON.parse(result.stderr).code, "INVALID_PATH");
  }
  assert.equal(existsSync(join(root, "env")), false);
});

test("TC-OVL-01..04: relative anchors, literal names, and Windows path syntax", (t) => {
  const { root, home, write, snapshot } = setup(t);
  write({
    dataDir: join("..", "state"),
    worktreeDir: join("~", "$VAR space"),
    archiveDir: "%VAR% \u5b58\u6863",
  });
  for (const cwd of [join(root, "one"), join(root, "two")]) {
    const storage = snapshot({
      cwd,
      ledgerOption: "cli",
      env: { SILVERMOON_HOME: home, SILVERMOON_LEDGER: "env" },
    });
    assert.equal(storage.paths.dataDir.path, join(root, "state"));
    assert.equal(storage.paths.worktreeDir.path, join(home, "~", "$VAR space"));
    assert.equal(
      storage.paths.archiveDir.path,
      join(home, "%VAR% \u5b58\u6863"),
    );
    assert.equal(storage.paths.ledger.path, join(cwd, "cli"));
    assert.equal(
      snapshot({
        cwd,
        env: { SILVERMOON_HOME: "sm", SILVERMOON_LEDGER: "env" },
      }).paths.ledger.path,
      join(cwd, "env"),
    );
    assert.equal(
      snapshot({ cwd, env: { SILVERMOON_HOME: "sm" } }).paths.configHome.path,
      join(cwd, "sm"),
    );
  }
  const invalid = ["bad\0path"];
  if (process.platform === "win32")
    invalid.push(
      "D:foo",
      "D:",
      "\\foo",
      "\\\\.\\C:\\x",
      "\\\\?\\C:\\x",
      "CON",
      "NUL.txt",
      "PRN",
      "trailing.",
      "trailing ",
      "\\\\server",
    );
  for (const path of invalid) {
    write({ archiveDir: path });
    const storage = snapshot();
    assert.equal(storage.paths.archiveDir, null);
    assert.throws(
      () => assertStorage(storage),
      (err) =>
        err.code === "INVALID_PATH" &&
        err.details.field === "archiveDir" &&
        err.details.path === path &&
        Boolean(err.details.hint),
    );
  }
  if (process.platform === "win32") {
    write({ worktreeDir: "D:\\w", archiveDir: "\\\\srv\\share\\w" });
    const { paths, issues } = snapshot();
    assert.deepEqual(issues, []);
    assert.equal(paths.worktreeDir.path, "D:\\w");
    assert.equal(paths.archiveDir.path, "\\\\srv\\share\\w");
  }
});

test("TC-OVL-05/06: rejects lexical and physical overlaps without creating a ledger", (t) => {
  const { root, home, write, snapshot } = setup(t);
  for (const [worktreeDir, archiveDir] of [
    ["../same", "../same"],
    ["../same", "../same/a"],
    ["../same/a", "../same"],
    ["projects/demo/sub", "../archive"],
    ["../wt", "."],
    ["../explicit/sub", "../archive"],
    ["../wt", "../explicit/sub"],
  ]) {
    write({ worktreeDir, archiveDir });
    assert.throws(() => requireLedger(snapshot({ ledgerOption: "explicit" })), {
      code: "PATH_OVERLAP",
    });
  }
  write({ worktreeDir: "../wt", archiveDir: "../wt2" });
  assert.equal(
    requireLedger(snapshot({ ledgerOption: "explicit" })),
    join(root, "explicit"),
  );
  const existingLedger = join(root, "existing");
  mkdirSync(existingLedger);
  writeFileSync(join(existingLedger, "sentinel"), "keep");
  const link = join(root, "alias");
  symlinkSync(
    existingLedger,
    link,
    process.platform === "win32" ? "junction" : "dir",
  );
  for (const field of ["worktreeDir", "archiveDir"]) {
    write({ [field]: "../alias/sub" });
    const res = invoke(home, [
      "init-project",
      "--slug",
      "danger",
      "--ledger",
      existingLedger,
      "--json",
    ]);
    assert.equal(JSON.parse(res.stderr).code, "PATH_OVERLAP");
    assert.deepEqual(readdirSync(existingLedger), ["sentinel"]);
    assert.equal(
      readFileSync(join(existingLedger, "sentinel"), "utf8"),
      "keep",
    );
  }
  assert.equal(existsSync(join(root, "explicit")), false);
});

test("TC-ERR-01..04: strict config, missing ancestors, file collisions and actual init write rejection", (t) => {
  const { root, home, config, write, snapshot } = setup(t);
  writeFileSync(config, Buffer.from("\uFEFF{}"));
  assert.equal(snapshot().config.exists, true);
  for (const bytes of [
    "{",
    "[]",
    "true",
    "null",
    '"string"',
    Buffer.from([0xff]),
  ]) {
    writeFileSync(config, bytes);
    assert.throws(() => assertStorage(snapshot()), { code: "INVALID_CONFIG" });
  }
  for (const value of [null, 42, false, {}, "", " \t "]) {
    write({ dataDir: value });
    assert.throws(() => assertStorage(snapshot()), { code: "INVALID_CONFIG" });
  }
  const dir = join(root, "state");
  const cold = join(root, "cold");
  mkdirSync(cold);
  writeFileSync(join(cold, "keep"), "cold data");
  write({
    dataDir: "../state",
    archiveDir: "../cold",
    worktreeDir: "../new/nested/wt",
  });
  const failing = join(dir, "projects", "failure");
  for (const code of ["EACCES", "EPERM"]) {
    const preload = installFault(
      root,
      (fs, _cp, { target, code }) => {
        const mkdir = fs.mkdirSync;
        fs.mkdirSync = (path, ...args) => {
          if (
            path === target ||
            path.startsWith(
              `${target}${process.platform === "win32" ? "\\" : "/"}`,
            )
          ) {
            throw Object.assign(new Error("fixture write denied"), { code });
          }
          return mkdir(path, ...args);
        };
      },
      { target: failing, code },
    );
    const res = invoke(home, ["init-project", "--slug", "failure", "--json"], {
      preload,
    });
    const err = JSON.parse(res.stderr);
    assert.equal(err.code, "PATH_ACCESS");
    assert.equal(err.details.operation, "Initialize");
    assert.equal(err.details.causeCode, code);
    assert.equal(err.details.path, failing);
    assert.equal(existsSync(failing), false);
    assert.equal(existsSync(join(home, "projects")), false);
    assert.equal(readFileSync(join(cold, "keep"), "utf8"), "cold data");
  }
  const preload = installFault(
    root,
    (fs, _cp, { cold }) => {
      const access = fs.accessSync;
      fs.accessSync = (path, ...args) => {
        if (path === cold)
          throw Object.assign(new Error("fixture cold volume offline"), {
            code: "EACCES",
          });
        return access(path, ...args);
      };
    },
    { cold },
  );
  const success = invoke(
    home,
    ["init-project", "--slug", "success", "--json"],
    { preload },
  );
  assert.equal(success.status, 0, success.stderr);
  assert.equal(
    JSON.parse(success.stdout).ledgerDir,
    join(dir, "projects", "success"),
  );
  assert.equal(existsSync(join(root, "new")), false);
  const file = join(root, "file");
  writeFileSync(file, "keep");
  const invalid = invoke(home, [
    "init-project",
    "--slug",
    "bad",
    "--ledger",
    join(file, "child"),
    "--json",
  ]);
  const err = JSON.parse(invalid.stderr);
  assert.equal(err.code, "PATH_ACCESS");
  assert.equal(err.details.causeCode, "ENOTDIR");
  assert.equal(readFileSync(file, "utf8"), "keep");
  write({ archiveDir: "../not-created" });
  assert.equal(invoke(home, ["init-project", "--slug", "second"]).status, 0);
  assert.equal(existsSync(join(root, "not-created")), false);
});
