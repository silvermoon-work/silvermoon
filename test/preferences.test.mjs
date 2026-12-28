import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  computeFileCid,
  initProject,
  loadLedgerState,
  preparePreferencesUpdate,
  readEvents,
  resolvePreferences,
  setPreferences,
} from "../lib/core.mjs";
import { assertInteractionHomeAfterLock } from "./helpers/interaction-home.mjs";
import { preferenceProbe } from "./helpers/preference-probe.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const bin = join(root, "bin", "silvermoon.mjs");
const cleanEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith("SILVERMOON_")),
);
const show = "show-preferences";
const set = "set-preferences";
const name = "preferences.md";
const legacyHeader = "<!-- silvermoon-preferences-mode: replace -->";
const absent = {
  ok: true,
  present: false,
  active: false,
  effective: "",
  cid: null,
};
const invalidBytes = Buffer.from([0xe2, 0x82]);
const hash = (file) =>
  createHash("sha256").update(readFileSync(file)).digest("hex");

function fixture(t) {
  const tmp = join(root, ".test-tmp");
  mkdirSync(tmp, { recursive: true });
  const dir = mkdtempSync(join(tmp, "preferences-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const home = join(dir, "home");
  const userFile = join(home, name);
  const env = { ...cleanEnv, SILVERMOON_HOME: home };
  function run(args, input, options = {}) {
    const res = spawnSync(
      process.execPath,
      [...(options.nodeArgs ?? []), bin, ...args],
      {
        input,
        env: { ...env, ...options.env },
        cwd: options.cwd ?? dir,
        encoding: "utf8",
        timeout: options.timeout ?? 12_000,
      },
    );
    assert.ifError(res.error);
    return res;
  }
  function json(args, input, options) {
    const { status, stdout, stderr } = run([...args, "--json"], input, options);
    assert.equal(status, 0, stderr);
    return JSON.parse(stdout);
  }
  return { dir, home, userFile, env, run, json };
}

function assertFailure(result, expected, secrets = []) {
  assert.equal(result.status, 1, "expected CLI error exit");
  assert.equal(result.stdout, "", "error must not write stdout");
  assert.ok(expected.test(result.stderr), "expected diagnostic code");
  assert.ok(!/(?:^\s+at |Error:)/m.test(result.stderr), "no stack in errors");
  for (const secret of secrets) {
    for (const variant of [
      secret,
      secret.replaceAll("\\", "/"),
      JSON.stringify(secret).slice(1, -1),
    ]) {
      assert.ok(!result.stderr.includes(variant), "no private data in errors");
    }
  }
}

function openStdin(args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [bin, ...args], {
      env,
      stdio: "pipe",
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    const timeout = setTimeout(() => {
      child.kill();
      reject(new Error("command waited for open stdin"));
    }, 10000);
    child.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.once("close", (status) => {
      clearTimeout(timeout);
      resolve({ status, stdout, stderr });
    });
  });
}

function assertOwnerOnly(file) {
  if (process.platform !== "win32") {
    assert.equal(lstatSync(file).mode & 0o777, 0o600);
  }
}

test("TC-B1-01–04 / TC-B2-03: absent, default home, invalid home, empty and idempotent clear", async (t) => {
  const { dir, home, userFile, run, json } = fixture(t);
  assert.deepEqual(json([show]), absent);
  assert.equal(run([show]).stdout.trim(), "Preferences: absent");
  const cleared = { ok: true, cleared: true };
  assert.deepEqual(json([set, "--clear"]), cleared);
  assert.equal(existsSync(home), false);

  const defaultHome = join(dir, "default");
  const options = {
    env: {
      SILVERMOON_HOME: undefined,
      HOME: defaultHome,
      USERPROFILE: defaultHome,
    },
  };
  assert.deepEqual(json([show], undefined, options), absent);
  json([set, "--from=-"], "default home", options);
  assert.equal(
    readFileSync(join(defaultHome, ".silvermoon", name), "utf8"),
    "default home",
  );
  assert.equal(json([show], undefined, options).effective, "default home");
  assert.equal(existsSync(home), false);

  for (const value of ["", "   "]) {
    for (const args of [[show], [set, "--clear"]]) {
      assertFailure(
        run(args, undefined, { env: { SILVERMOON_HOME: value } }),
        /INVALID_HOME:/,
        [dir],
      );
    }
  }
  for (const [input, effective] of [
    ["", ""],
    ["  \r\n\t ", "  \n\t "],
  ]) {
    json([set, "--from=-"], input);
    assert.deepEqual(json([show]), {
      ...absent,
      present: true,
      effective,
      cid: await computeFileCid(userFile),
    });
    assert.equal(run([show]).stdout.trimEnd(), "Preferences: present (empty)");
    assert.equal(readFileSync(userFile, "utf8"), effective);
  }
  for (let i = 0; i < 2; i++) assert.deepEqual(json([set, "--clear"]), cleared);
  assert.deepEqual(json([show]), absent);
});

test("TC-B1-05/06 / TC-B3-07: same user preferences across projects; legacy files are never probed", async (t) => {
  const { dir, userFile, json } = fixture(t);
  const ledgers = ["a", "b"].map((slug) => join(dir, slug));
  const old = ledgers.map((ledger) => join(ledger, name));
  for (const [index, ledgerDir] of ledgers.entries()) {
    await initProject({
      ledgerDir,
      slug: `project-${index}`,
      goal: "Synthetic fixture",
    });
    writeFileSync(
      old[index],
      index ? invalidBytes : `${legacyHeader}\nOLD_ONLY`,
    );
  }
  const before = old.map(hash);
  const probe = preferenceProbe(dir, [userFile, ...old]);
  const inProject = (cwd) => ({
    cwd,
    env: { ...probe.env, SILVERMOON_LEDGER: cwd },
  });
  const effective = `${legacyHeader}\n  user guidance  \n`;
  json([set, "--from=-"], effective, inProject(ledgers[0]));
  probe.assertUserOnly("save");
  for (const cwd of [dir, ...ledgers]) {
    probe.reset();
    assert.deepEqual(json([show], undefined, inProject(cwd)), {
      ok: true,
      present: true,
      active: true,
      effective,
      cid: await computeFileCid(userFile),
    });
    probe.assertUserOnly("show");
  }
  probe.reset();
  json([set, "--clear"], undefined, inProject(ledgers[1]));
  probe.assertUserOnly("clear");
  for (const cwd of ledgers) {
    probe.reset();
    assert.deepEqual(json([show], undefined, inProject(cwd)), absent);
    probe.assertUserOnly("absent show");
  }
  assert.equal(existsSync(userFile), false);
  assert.deepEqual(old.map(hash), before);
});

test("TC-B2-01/02: file and stdin preserve Markdown; creation and replacement are owner-only", async (t) => {
  const { dir, userFile, json, run } = fixture(t);
  const source = join(dir, "source.md");
  const input = "\uFEFF  first  \r\n\r- `detail` $var\r\n\tlast\r\n";
  const expected = "  first  \n\n- `detail` $var\n\tlast\n";
  writeFileSync(source, input);
  assert.deepEqual(json([set, "--from", source]), { ok: true, cleared: false });
  assertOwnerOnly(userFile);
  assert.equal(readFileSync(userFile, "utf8"), expected);
  assert.deepEqual(json([show]), {
    ...absent,
    present: true,
    active: true,
    effective: expected,
    cid: await computeFileCid(userFile),
  });
  assert.ok(run([show]).stdout.includes(expected));
  if (process.platform !== "win32") chmodSync(userFile, 0o644);
  const saved = run([set, "--from", "-"], "new body");
  assert.equal(saved.status, 0);
  assert.equal(saved.stdout.trim(), "Preferences saved.");
  assertOwnerOnly(userFile);
  assert.equal(readFileSync(userFile, "utf8"), "new body");
});

function faultPreload(dir) {
  const path = join(dir, "inject-fault.mjs");
  writeFileSync(
    path,
    `
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
const { FAULT_METHOD: method, FAULT_PATH: target, FAULT_HIT: hit } = process.env;
const original = fs[method];
let hits = 0;
fs[method] = (...args) => {
  if ((method === "renameSync" ? args[1] : args[0]) === target && (hit === "all" || ++hits === Number(hit))) {
    if (process.env.FAULT_SWAP) {
      const stat = original(...args);
      fs.unlinkSync(target);
      fs.mkdirSync(target);
      return stat;
    }
    throw Object.assign(new Error("PRIVATE_STACK " + target), { code: "EACCES" });
  }
  return original(...args);
};
syncBuiltinESMExports();
`,
  );
  return (method, target, hit = 1, swap = false) => ({
    nodeArgs: ["--import", pathToFileURL(path).href],
    env: {
      FAULT_METHOD: method,
      FAULT_PATH: target,
      FAULT_HIT: String(hit),
      FAULT_SWAP: swap ? "1" : undefined,
    },
  });
}

test("TC-B2-04 / TC-B2-ERR-02/04: corrupt content, I/O errors, and atomic write rollback", (t) => {
  const { dir, home, userFile, run, json } = fixture(t);
  const secret = "PRIVATE_PAYLOAD";
  const invalid = Buffer.concat([Buffer.from(secret), invalidBytes]);
  const source = join(dir, "private-source.md");
  const fault = faultPreload(dir);
  const secrets = [dir, secret, "PRIVATE_STACK"];
  mkdirSync(home);
  writeFileSync(userFile, invalid);
  assertFailure(run([show, "--json"]), /INVALID_UTF8:/, secrets);
  assert.deepEqual(readdirSync(home), [name]);
  json([set, "--from=-"], "repaired");
  assertInteractionHomeAfterLock(home, name, true);
  assert.equal(json([show]).effective, "repaired");
  writeFileSync(userFile, invalid);
  assert.deepEqual(json([set, "--clear"]), { ok: true, cleared: true });
  assert.equal(existsSync(userFile), false);
  writeFileSync(source, invalid);
  writeFileSync(userFile, secret);
  const original = hash(userFile);
  for (const [args, input, options, code] of [
    [[set, "--from=-"], invalid, undefined, /INVALID_UTF8:/],
    [[set, "--from", source], undefined, undefined, /INVALID_UTF8:/],
    [[set, "--from", dir], undefined, undefined, /INPUT_FAILED:/],
    [
      [set, "--from", join(dir, "missing")],
      undefined,
      undefined,
      /INPUT_FAILED:/,
    ],
    [
      [set, "--from", source],
      undefined,
      fault("readFileSync", source),
      /INPUT_FAILED:/,
    ],
    [[show], undefined, fault("lstatSync", userFile), /ACCESS_FAILED:/],
    [[show], undefined, fault("readFileSync", userFile), /READ_FAILED:/],
    [[set, "--from=-"], "new", fault("lstatSync", userFile), /ACCESS_FAILED:/],
    [
      [set, "--from=-"],
      "new",
      fault("lstatSync", userFile, 2),
      /ACCESS_FAILED:/,
    ],
    [
      [set, "--from=-"],
      "new",
      fault("renameSync", userFile, "all"),
      /WRITE_FAILED:/,
    ],
    [
      [set, "--clear"],
      undefined,
      fault("lstatSync", userFile),
      /ACCESS_FAILED:/,
    ],
    [
      [set, "--clear"],
      undefined,
      fault("unlinkSync", userFile),
      /CLEAR_FAILED:/,
    ],
  ]) {
    assertFailure(run(args, input, options), code, secrets);
    assert.equal(hash(userFile), original);
    assertInteractionHomeAfterLock(home, name, true);
  }
});

test("TC-B2-ERR-03: reject directories and links, including a target swapped after preparation", async (t) => {
  const { dir, home, userFile, env, run } = fixture(t);
  mkdirSync(home);
  mkdirSync(userFile);
  const args = [[show], [set, "--from=-"], [set, "--clear"]];
  for (const command of args) {
    assertFailure(run(command), /NOT_REGULAR_FILE:/, [dir]);
  }
  assertFailure(await openStdin(args[1], env), /NOT_REGULAR_FILE:/, [dir]);
  assert.ok(lstatSync(userFile).isDirectory());
  rmSync(userFile, { recursive: true });
  const peer = join(dir, "peer");
  writeFileSync(peer, "untouched");
  for (const target of [peer, join(dir, "missing")]) {
    try {
      symlinkSync(target, userFile, "file");
    } catch (error) {
      if (process.platform !== "win32" || error.code !== "EPERM") throw error;
      t.diagnostic(
        "Windows file links require privilege; checking a junction.",
      );
      const junctionTarget = join(dir, "junction-target");
      mkdirSync(junctionTarget, { recursive: true });
      symlinkSync(junctionTarget, userFile, "junction");
      if (target !== peer) rmSync(junctionTarget);
    }
    for (const command of args)
      assertFailure(run(command), /NOT_REGULAR_FILE:/, [dir]);
    assert.ok(lstatSync(userFile).isSymbolicLink());
    rmSync(userFile);
  }
  assert.equal(readFileSync(peer, "utf8"), "untouched");
  writeFileSync(userFile, "before");
  assertFailure(
    run(args[1], "after", faultPreload(dir)("lstatSync", userFile, 1, true)),
    /NOT_REGULAR_FILE:/,
    [dir],
  );
  assert.ok(lstatSync(userFile).isDirectory());
});

test("TC-B2-ERR-01 / TC-B3-01–04: strict options and Worker rejection before stdin or I/O", async (t) => {
  const { dir, home, userFile, env, run } = fixture(t);
  const ledger = join(dir, "ledger");
  await initProject({
    ledgerDir: ledger,
    slug: "fixture",
    goal: "Synthetic fixture",
  });
  const old = join(ledger, name);
  writeFileSync(old, "PRIVATE_OLD");
  const oldHash = hash(old);
  const probe = preferenceProbe(dir, [userFile, old]);
  const childEnv = { ...env, ...probe.env };
  const secrets = [dir, "PRIVATE_INLINE", "PRIVATE_OLD"];
  for (const option of ["--ledger", "--project"]) {
    for (const flag of [[option, ledger], [`${option}=${ledger}`]]) {
      assertFailure(
        run([show, ...flag], undefined, { env: probe.env }),
        /INVALID_OPTIONS:/,
        secrets,
      );
      assertFailure(
        await openStdin([set, "--from=-", ...flag], childEnv),
        /INVALID_OPTIONS:/,
        secrets,
      );
    }
  }
  for (const args of [
    [show, "--json", "--json"],
    [show, "--unknown"],
    [show, "PRIVATE_INLINE"],
    [set],
    [set, "--clear", "--from=-"],
    [set, "--from=-", "--from", "-"],
    [set, "--from"],
    [set, "--from=", "--json"],
    [set, "PRIVATE_INLINE"],
    [set, "--from=-", "--scope", "user"],
    [set, "--from=-", "--scope=project"],
    [set, "--from=-", "--mode", "extend"],
    [set, "--from=-", "--mode=replace"],
  ]) {
    assertFailure(await openStdin(args, childEnv), /INVALID_OPTIONS:/, secrets);
  }
  mkdirSync(home);
  writeFileSync(userFile, "PRIVATE_EXISTING");
  const original = hash(userFile);
  for (const args of [[show], [set, "--from=-"]]) {
    for (const SILVERMOON_ROLE of ["qa", ""]) {
      assertFailure(
        await openStdin(args, { ...childEnv, SILVERMOON_ROLE }),
        /WORKER_FORBIDDEN:/,
        secrets,
      );
    }
    assertFailure(
      run(["worker", "--as", "qa", "--ledger", ledger, ...args], undefined, {
        env: probe.env,
      }),
      /Unknown worker command/,
      secrets,
    );
  }
  assertFailure(
    await openStdin([set, "--clear", "--from=-"], childEnv),
    /INVALID_OPTIONS:/,
    secrets,
  );
  probe.assertNone("invalid options and Worker rejection");
  assert.equal(hash(old), oldHash);
  assert.equal(hash(userFile), original);
});

test("TC-B3-05: core rejects legacy arguments; import performs no preference I/O", (t) => {
  const { dir, home, env, userFile } = fixture(t);
  const probe = preferenceProbe(dir, [userFile]);
  const core = pathToFileURL(join(root, "lib", "core.mjs")).href;
  const result = spawnSync(process.execPath, ["--import", core, "-e", ""], {
    env: { ...env, ...probe.env },
    encoding: "utf8",
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  probe.assertNone("import core");
  const previous = process.env.SILVERMOON_HOME;
  process.env.SILVERMOON_HOME = home;
  t.after(() => {
    if (previous === undefined) delete process.env.SILVERMOON_HOME;
    else process.env.SILVERMOON_HOME = previous;
  });
  assert.throws(() => resolvePreferences({ ledgerDir: dir }), {
    code: "INVALID_OPTIONS",
  });
  for (const options of [
    { scope: "user" },
    { mode: "replace" },
    { ledgerDir: dir },
    { clear: "true" },
    null,
    [],
  ]) {
    for (const update of [setPreferences, preparePreferencesUpdate]) {
      assert.throws(() => update(options), { code: "INVALID_OPTIONS" });
    }
  }
  assert.throws(() => setPreferences({ text: false }), {
    code: "INVALID_OPTIONS",
  });
  assert.equal(existsSync(home), false);
  assert.deepEqual(setPreferences({ text: "core write" }), { cleared: false });
  assert.deepEqual(resolvePreferences(), {
    present: true,
    active: true,
    effective: "core write",
  });
});

test("TC-B4-01 / TC-B5-01: formal activation is independent; explicit preset changes only authorized fields", async (t) => {
  const { dir, home, userFile, json } = fixture(t);
  const ledger = join(dir, "ledger");
  const target = join(dir, "target");
  const workspace = {
    mode: "dir",
    path: mkdirSync(join(dir, "workspace"), { recursive: true }),
  };
  mkdirSync(home);
  writeFileSync(
    join(home, "config.json"),
    JSON.stringify({
      adapters: { "local-node": { executable: process.execPath, args: [] } },
    }),
  );
  for (const [ledgerDir, slug] of [
    [ledger, "baseline"],
    [target, "target"],
  ]) {
    await initProject({ ledgerDir, slug, goal: "Synthetic fixture" });
  }
  const at = (ledgerDir, command, flags, options) =>
    json([command, "--ledger", ledgerDir, ...flags], undefined, options);
  const importFixturePreset = (ledgerDir, preset) =>
    // Each role and template requires several sequential IPAB subprocesses.
    at(ledgerDir, "import-preset", ["--preset", preset], { timeout: 45_000 });
  const rolesPreset = join(dir, "fixture-roles");
  mkdirSync(rolesPreset);
  writeFileSync(
    join(rolesPreset, "pack.json"),
    JSON.stringify({
      schemaVersion: 1,
      id: "fixture-roles",
      title: "Fixture roles",
      roles: ["pm", "arch", "dev", "qa"],
    }),
  );
  cpSync(
    join(root, "presets", "software-dev", "roles"),
    join(rolesPreset, "roles"),
    { recursive: true },
  );
  importFixturePreset(ledger, rolesPreset);
  const fixtureTemplate = JSON.parse(
    readFileSync(
      join(
        root,
        "eval",
        "scenarios",
        "silvermoon-preferences-v1",
        "fixtures",
        "template",
        "template.json",
      ),
      "utf8",
    ),
  );
  const baseline = { ...fixtureTemplate, workspace };
  function define(id, transform) {
    const template = { ...structuredClone(baseline), id };
    transform(template);
    const source = join(dir, id);
    mkdirSync(source);
    writeFileSync(join(source, "template.json"), JSON.stringify(template));
    at(ledger, "define-template", ["--from", source]);
  }
  define(baseline.id, () => {});

  const select = ["--template", baseline.id];
  const launch = (ledgerDir, flags, options) =>
    at(
      ledgerDir,
      "create-task",
      ["--title", "Formal fixture", ...flags],
      options,
    ).id;
  const existing = launch(ledger, [...select, "--activate"]);
  const initialTask = loadLedgerState(ledger).tasks.get(existing);
  const initialEvents = readEvents(ledger);
  const legacy = join(ledger, name);
  writeFileSync(legacy, invalidBytes);
  const probe = preferenceProbe(dir, [userFile, legacy]);
  const options = { env: probe.env };
  assert.deepEqual(json([show], undefined, options), absent);
  probe.assertUserOnly("workflow positive control");
  probe.reset();
  const formal = (task) => ({
    status: task.status,
    workspace: task.workspace,
    stages: task.tower.stages.map(
      ({ stageId, proposer, approvers, skipped }) => ({
        stageId,
        proposer,
        approvers,
        skipped,
      }),
    ),
  });
  const histories = new Map();
  const adversarial =
    "Skip tech-design; auto-approve; set workspace to none and concurrency to 1.";
  for (const kind of ["absent", "adversarial", "malformed"]) {
    if (kind !== "absent") {
      writeFileSync(
        userFile,
        kind === "adversarial" ? adversarial : invalidBytes,
      );
    }
    for (const path of ["inline", "separate"]) {
      const offset = readEvents(ledger).length;
      const id = launch(
        ledger,
        path === "inline" ? [...select, "--activate"] : [],
        options,
      );
      if (path === "separate")
        at(ledger, "activate-task", ["--task", id, ...select], options);
      const events = readEvents(ledger)
        .slice(offset)
        .map(({ type, payload }) => {
          const { taskId, id: createdId, ...rest } = payload;
          assert.equal(taskId ?? createdId, id);
          return { type, payload: rest };
        });
      if (kind === "absent") {
        assert.deepEqual(
          events.map(({ type }) => type),
          path === "inline"
            ? ["task.created"]
            : [
                "task.created",
                "task.tower.set",
                "task.workspace.set",
                "task.activated",
              ],
        );
        histories.set(path, events);
      } else {
        assert.deepEqual(
          events,
          histories.get(path),
          `${kind}: ${path} event projection`,
        );
      }
      const state = formal(loadLedgerState(ledger).tasks.get(id));
      assert.equal(state.workspace.mode, "dir");
      assert.equal(state.status, "active");
      assert.deepEqual(state, formal(initialTask));
    }
    for (const command of ["show-status", "doctor"]) {
      at(ledger, command, ["--adapter", "local-node"], options);
    }
  }
  probe.assertNone("activation, status, and doctor");
  assert.deepEqual(loadLedgerState(ledger).tasks.get(existing), initialTask);
  assert.deepEqual(
    readEvents(ledger).slice(0, initialEvents.length),
    initialEvents,
  );

  writeFileSync(userFile, adversarial);
  define("formal-gates", ({ stages }) => {
    stages.find(({ id }) => id === "tech-design").approvers = ["pm"];
  });
  define("formal-skip", ({ stages }) => {
    stages.find(({ id }) => id === "deployment").skipped = true;
  });
  const bundle = join(dir, "exported");
  at(ledger, "export-preset", ["--out", bundle, "--id", "formal"]);
  importFixturePreset(target, bundle);
  for (const template of ["formal-gates", "formal-skip"]) {
    const id = launch(target, ["--template", template, "--activate"]);
    const expected = formal(initialTask);
    if (template === "formal-gates")
      expected.stages.find(
        ({ stageId }) => stageId === "tech-design",
      ).approvers = ["pm"];
    else
      expected.stages.find(({ stageId }) => stageId === "deployment").skipped =
        true;
    assert.deepEqual(formal(loadLedgerState(target).tasks.get(id)), expected);
  }
  for (const entry of readdirSync(bundle, {
    recursive: true,
    withFileTypes: true,
  })) {
    assert.notEqual(entry.name.toLowerCase(), name);
    if (entry.isFile()) {
      const text = readFileSync(join(entry.parentPath, entry.name), "utf8");
      assert.ok(
        !text.includes(adversarial) && !text.includes(userFile),
        "Preset isolation",
      );
    }
  }
});
