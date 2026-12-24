import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  linkSync,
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
  activateTask,
  createTask,
  importPreset,
  initProject,
  loadLedgerState,
  resolvePreferences,
  setPreferences,
} from "../lib/core.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const bin = join(root, "bin", "silvermoon.mjs");
const cleanEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith("SILVERMOON_")),
);
const show = "show-preferences";
const set = "set-preferences";
const name = "preferences.md";
const header = (mode) => `<!-- silvermoon-preferences-mode: ${mode} -->`;
const hash = (file) =>
  createHash("sha256").update(readFileSync(file)).digest("hex");

async function fixture(t) {
  const tmp = join(root, ".test-tmp");
  mkdirSync(tmp, { recursive: true });
  const dir = mkdtempSync(join(tmp, "preferences-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const home = join(dir, "home");
  const ledger = join(dir, "ledger");
  const userFile = join(home, name);
  const projectFile = join(ledger, name);
  await initProject({
    ledgerDir: ledger,
    slug: "fixture",
    goal: "Synthetic fixture",
  });
  const env = { ...cleanEnv, SILVERMOON_HOME: home };
  function run(args, input, options = {}) {
    const res = spawnSync(
      process.execPath,
      [...(options.nodeArgs ?? []), bin, ...args],
      {
        input,
        env: { ...env, ...options.env },
        cwd: options.cwd,
        encoding: "utf8",
        timeout: 8000,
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
  return { dir, home, ledger, userFile, projectFile, env, run, json };
}

function assertFailure(result, expected, secrets = []) {
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, expected);
  assert.doesNotMatch(result.stderr, /(?:^\s+at |Error:)/m);
  for (const secret of secrets) {
    for (const path of [
      secret,
      secret.replaceAll("\\", "/"),
      JSON.stringify(secret).slice(1, -1),
    ]) {
      assert.ok(
        !result.stderr.includes(path),
        "private input appeared in error output",
      );
    }
  }
}

function openStdin(args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [bin, ...args], {
      env,
      stdio: "pipe",
    });
    let stdout = "",
      stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    const timeout = setTimeout(() => {
      child.kill();
      reject(new Error("command waited for open stdin"));
    }, 5000);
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

test("TC-A1-01–07: two layers, mode lifetime, normalization and project isolation", async (t) => {
  const { dir, home, ledger, userFile, projectFile, json, run } =
    await fixture(t);
  const proj = ["--ledger", ledger];
  const userSet = [set, "--scope", "user"];
  const projectSet = [set, "--scope", "project", ...proj];
  assert.deepEqual(json([show, ...proj]), {
    ok: true,
    user: { present: false },
    project: { present: false },
    mode: "extend",
    sources: [],
    active: false,
    effective: "",
  });
  const human = run([show, ...proj]);
  assert.equal(human.status, 0, human.stderr);
  assert.match(human.stdout, /Sources: \(none\)/);
  assert.equal(existsSync(home), false);
  assert.equal(existsSync(projectFile), false);

  const input = join(dir, "input.md");
  writeFileSync(input, "\uFEFF  U_ONLY\r\n\r- `detail`\r\n\t");
  assert.deepEqual(json([...userSet, "--from", input]), {
    ok: true,
    scope: "user",
    cleared: false,
    mode: null,
  });
  assert.equal(readFileSync(userFile, "utf8"), "U_ONLY\n\n- `detail`\n");
  assert.deepEqual(json([...userSet, "--from", "-"], "\uFEFF U_M1\r\n "), {
    ok: true,
    scope: "user",
    cleared: false,
    mode: null,
  });
  writeFileSync(projectFile, "P_M1\n");
  const userOnly = json([show], undefined, {
    cwd: ledger,
    env: { SILVERMOON_LEDGER: ledger },
  });
  assert.deepEqual(userOnly, {
    ok: true,
    user: { present: true },
    project: null,
    mode: "extend",
    sources: ["user"],
    active: true,
    effective: "U_M1",
  });
  const extended = {
    ...userOnly,
    project: { present: true },
    sources: ["user", "project"],
    effective: "U_M1\n\nP_M1",
  };
  assert.deepEqual(json([show, ...proj]), extended);
  const merged = run([show, ...proj]);
  assert.equal(merged.status, 0, merged.stderr);
  assert.equal(merged.stdout.match(/U_M1/g)?.length, 1);
  assert.equal(merged.stdout.match(/P_M1/g)?.length, 1);
  rmSync(projectFile);

  const other = join(home, "projects", "other");
  await initProject({ ledgerDir: other, slug: "other", goal: "Other fixture" });
  assert.deepEqual(
    json(
      [set, "--scope", "project", "--project", "other", "--from", "-"],
      "\uFEFF P_OTHER\r",
    ),
    { ok: true, scope: "project", cleared: false, mode: "extend" },
  );
  const otherFile = join(other, name);
  const otherHash = hash(otherFile);
  const otherBefore = json([show, "--project", "other"]);
  for (const mode of [[], ["--mode", "extend"]]) {
    assert.deepEqual(json([...projectSet, "--from=-", ...mode], "P_M1"), {
      ok: true,
      scope: "project",
      cleared: false,
      mode: "extend",
    });
    assert.equal(
      readFileSync(projectFile, "utf8"),
      `${header("extend")}\nP_M1\n`,
    );
    assert.deepEqual(json([show, ...proj]), extended);
  }
  assert.equal(
    json([...projectSet, "--from", "-", "--mode", "replace"], "P_ONLY").mode,
    "replace",
  );
  assert.deepEqual(json([show, ...proj]), {
    ...extended,
    mode: "replace",
    sources: ["project"],
    effective: "P_ONLY",
  });
  assert.equal(json([...projectSet, "--from", input]).mode, "replace");
  assert.ok(
    readFileSync(projectFile, "utf8").startsWith(`${header("replace")}\n`),
  );
  assert.deepEqual(json([show, ...proj]).sources, ["project"]);
  json([...projectSet, "--from", "-"], "  \r\n\t ");
  assert.equal(readFileSync(projectFile, "utf8"), `${header("replace")}\n`);
  assert.deepEqual(json([show, ...proj]), {
    ...extended,
    mode: "replace",
    sources: [],
    active: false,
    effective: "",
  });
  writeFileSync(input, "");
  json([...projectSet, "--from", input, "--mode", "extend"]);
  assert.equal(readFileSync(projectFile, "utf8"), `${header("extend")}\n`);
  const inherited = { ...userOnly, project: { present: false } };
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.deepEqual(json([...projectSet, "--clear"]), {
      ok: true,
      scope: "project",
      cleared: true,
      mode: null,
    });
    assert.deepEqual(json([show, ...proj]), inherited);
  }
  json([...projectSet, "--from", "-"], "P_M1");
  const projectHash = hash(projectFile);
  assert.deepEqual(json([show, "--project", "other"]), otherBefore);
  assert.equal(hash(otherFile), otherHash);
  json([...userSet, "--clear"]);
  assert.equal(existsSync(userFile), false);
  assert.equal(hash(projectFile), projectHash);
  assert.deepEqual(json([show, ...proj]).sources, ["project"]);
  assert.equal(existsSync(join(ledger, "wiki", name)), false);
  assert.ok(
    !readdirSync(join(ledger, "objects"), { recursive: true }).some((file) =>
      file.endsWith(name),
    ),
  );
});

test("TC-A2-01–02 and TC-A3-02: reject bad arguments, invalid ledgers and Worker identity before stdin", async (t) => {
  const { dir, home, ledger, userFile, projectFile, env, run } =
    await fixture(t);
  mkdirSync(home);
  writeFileSync(userFile, "PRIVATE_USER");
  writeFileSync(projectFile, "PRIVATE_PROJECT");
  const original = [hash(userFile), hash(projectFile)];
  const proj = ["--scope", "project", "--ledger", ledger];
  const user = ["--scope", "user"];
  for (const args of [
    [show, "--ledger"],
    [show, "--project="],
    [show, "--ledger", ledger, "--project", "fixture"],
    [show, "--json", "--json"],
    [show, "--unknown", "PRIVATE_INLINE"],
    [show, "PRIVATE_INLINE"],
    [set, ...user, "--from"],
    [set, ...user, "--text", "PRIVATE_INLINE"],
    [set, ...user, "--scope", "user", "--clear"],
    [set, ...user, "--from", "-", "--from=-"],
    [set, ...user, "--clear", "--from", "-"],
    [set, ...proj, "--clear", "--mode", "replace"],
    [set, ...proj, "--mode", "replace"],
    [set, ...user, "--ledger", ledger, "--clear"],
    [set, ...user, "--mode", "replace", "--from=-"],
    [set, "--scope", "project", "--clear"],
    [set, ...user, "--from", "PRIVATE_INLINE"],
  ]) {
    assertFailure(
      run(args),
      /(?:show|set)-preferences (?:arguments|user|project) (?:INVALID_OPTIONS|INPUT_FAILED):/,
      ["PRIVATE_INLINE"],
    );
  }
  const missing = join(dir, "missing");
  const empty = join(dir, "empty");
  const fake = join(dir, "fake");
  mkdirSync(empty);
  mkdirSync(join(fake, "events"), { recursive: true });
  for (const locator of [
    ["--ledger", missing],
    ["--ledger", empty],
    ["--ledger", fake],
    ["--project", ""],
    ["--project", "../escape"],
    ["--project", "a/b"],
  ]) {
    for (const args of [
      [show, ...locator],
      [set, "--scope", "project", ...locator, "--clear"],
      [set, "--scope", "project", ...locator, "--from", "-"],
    ]) {
      assertFailure(
        run(args, "PRIVATE_INPUT"),
        /(?:INVALID_PROJECT|INVALID_OPTIONS):/,
        [dir, "PRIVATE_INPUT"],
      );
    }
  }
  assert.equal(existsSync(missing), false);
  assert.deepEqual(readdirSync(empty), []);
  assert.deepEqual(readdirSync(fake), ["events"]);
  for (const [args, childEnv, expected] of [
    [
      [set, ...user, "--from=-", "--illegal"],
      env,
      /arguments INVALID_OPTIONS:/,
    ],
    [
      [set, "--scope", "project", "--ledger", empty, "--from=-"],
      env,
      /project INVALID_PROJECT:/,
    ],
    [[set, ...proj, "--mode", "bad", "--from=-"], env, /project INVALID_MODE:/],
    [
      [set, ...user, "--from=-"],
      { ...env, SILVERMOON_ROLE: "dev" },
      /WORKER_FORBIDDEN:/,
    ],
  ]) {
    assertFailure(await openStdin(args, childEnv), expected, [
      dir,
      "PRIVATE_USER",
      "PRIVATE_PROJECT",
    ]);
  }
  assertFailure(
    run([show], undefined, { env: { SILVERMOON_ROLE: "dev" } }),
    /WORKER_FORBIDDEN:/,
    [dir, "PRIVATE_USER"],
  );
  for (const args of [[show], [set, ...user, "--from=-"]]) {
    assertFailure(
      run(["worker", "--as", "dev", "--ledger", ledger, ...args]),
      /Unknown worker command/,
      [dir, "PRIVATE_USER"],
    );
  }
  assert.deepEqual([hash(userFile), hash(projectFile)], original);
});

test("TC-A2-03–04: strict UTF-8, reserved header and regular-file checks", async (t) => {
  const { dir, home, ledger, userFile, projectFile, run, json } =
    await fixture(t);
  const proj = ["--ledger", ledger];
  const put = [set, "--scope", "project", ...proj];
  const input = join(dir, "private-input.md");
  const privateBody = "INVALID_PRIVATE_BODY";
  const invalid = Buffer.concat([
    Buffer.from(privateBody),
    Buffer.from([0xe2, 0x82]),
  ]);
  mkdirSync(home);
  writeFileSync(userFile, "PRIVATE_USER");
  writeFileSync(projectFile, `${header("replace")}\nPRIVATE_PROJECT`);
  writeFileSync(input, invalid);
  const original = hash(projectFile);
  const secrets = [dir, privateBody, "PRIVATE_USER", "PRIVATE_PROJECT"];
  assertFailure(
    run([...put, "--from", "-", "--mode", "private-mode"], "ignored"),
    /project INVALID_MODE:/,
    [...secrets, "private-mode"],
  );
  assertFailure(
    run([...put, "--from=-"], `${header("extend")}\n${privateBody}`),
    /project INVALID_HEADER:/,
    secrets,
  );
  assertFailure(
    run([...put, "--from", input]),
    /project INVALID_UTF8:/,
    secrets,
  );
  assertFailure(
    run([...put, "--from=-"], invalid),
    /project INVALID_UTF8:/,
    secrets,
  );
  for (const path of [dir, join(dir, "not-found")]) {
    assertFailure(
      run([...put, "--from", path]),
      /project INPUT_FAILED:/,
      secrets,
    );
  }
  writeFileSync(userFile, invalid);
  assertFailure(run([show, ...proj, "--json"]), /user INVALID_UTF8:/, secrets);
  assert.equal(hash(projectFile), original);
  writeFileSync(userFile, "PRIVATE_USER");
  writeFileSync(projectFile, invalid);
  assertFailure(run([show, ...proj]), /project INVALID_UTF8:/, secrets);
  writeFileSync(projectFile, `${header("bad-private-header")}\n${privateBody}`);
  const broken = hash(projectFile);
  assertFailure(run([show, ...proj]), /project INVALID_HEADER:/, [
    ...secrets,
    "bad-private-header",
  ]);
  assertFailure(
    run([...put, "--from=-", "--mode", "replace"], "new body"),
    /project INVALID_HEADER:/,
    secrets,
  );
  assert.equal(hash(projectFile), broken);
  assert.equal(json([...put, "--clear"]).cleared, true);
  mkdirSync(projectFile);
  assertFailure(run([show, ...proj]), /project NOT_REGULAR_FILE:/, secrets);
  rmSync(projectFile, { recursive: true });
  try {
    symlinkSync(userFile, projectFile, "file");
  } catch (error) {
    if (process.platform !== "win32" || error.code !== "EPERM") throw error;
    t.diagnostic(
      "Cannot create file symlink without Windows privilege; using a directory junction.",
    );
    symlinkSync(home, projectFile, "junction");
  }
  assertFailure(run([show, ...proj]), /project NOT_REGULAR_FILE:/, secrets);
  assertFailure(run([...put, "--clear"]), /project NOT_REGULAR_FILE:/, secrets);
  assert.equal(readFileSync(userFile, "utf8"), "PRIVATE_USER");
});

function faultPreload(dir) {
  const path = join(dir, "fault.mjs");
  writeFileSync(
    path,
    `
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
const { FAULT_METHOD: method, FAULT_PATH: target } = process.env;
const original = fs[method];
fs[method] = (...args) => {
  if ((method === "renameSync" ? args[1] : args[0]) === target) {
    if (method === "lstatSync") {
      const stat = original(...args);
      stat.dev = 100n;
      stat.ino = 200n;
      return stat;
    }
    throw Object.assign(new Error("PRIVATE_STACK " + target), { code: "EIO" });
  }
  if (method === "lstatSync" && args[0] === process.env.FAULT_PEER) {
    const stat = original(...args);
    stat.dev = 100n;
    stat.ino = 200n;
    return stat;
  }
  return original(...args);
};
syncBuiltinESMExports();
`,
  );
  return (method, target, peer) => ({
    nodeArgs: ["--import", pathToFileURL(path).href],
    env: { FAULT_METHOD: method, FAULT_PATH: target, FAULT_PEER: peer },
  });
}

test("TC-A2-05: canonical directory and same-volume hard-link conflicts preserve both entries", async (t) => {
  const { dir, home, ledger, userFile, projectFile, run } = await fixture(t);
  mkdirSync(home);
  writeFileSync(projectFile, "PRIVATE_IDENTITY");
  function check(ledgerDir, options, paths) {
    const original = paths.map(hash);
    for (const args of [
      [show, "--ledger", ledgerDir],
      [set, "--scope", "project", "--ledger", ledgerDir, "--from=-"],
      [set, "--scope", "project", "--ledger", ledgerDir, "--clear"],
    ]) {
      assertFailure(run(args, "new body", options), /project FILE_CONFLICT:/, [
        dir,
        "PRIVATE_IDENTITY",
      ]);
      assert.deepEqual(paths.map(hash), original);
    }
  }
  const alias = join(dir, "alias");
  symlinkSync(ledger, alias, process.platform === "win32" ? "junction" : "dir");
  check(ledger, { env: { SILVERMOON_HOME: ledger } }, [projectFile]);
  check(ledger, { env: { SILVERMOON_HOME: alias } }, [projectFile]);
  if (process.platform === "win32")
    check(ledger, { env: { SILVERMOON_HOME: ledger.toUpperCase() } }, [
      projectFile,
    ]);
  let fault;
  try {
    linkSync(projectFile, userFile);
    t.diagnostic("Native same-volume hard link exercised.");
  } catch (error) {
    if (!["EPERM", "EXDEV", "ENOTSUP", "ENOSYS"].includes(error.code))
      throw error;
    t.diagnostic(
      `Native hard link unavailable (${error.code}); exercising equivalent BigInt dev/ino injection.`,
    );
    writeFileSync(userFile, readFileSync(projectFile));
    fault = faultPreload(dir)("lstatSync", projectFile, userFile);
  }
  check(ledger, fault, [projectFile, userFile]);
});

test("TC-A2-06: deterministic read/input/rename errors are safe and leave no partial writes", async (t) => {
  const { dir, home, userFile, run } = await fixture(t);
  const input = join(dir, "private-source.md");
  const privateBody = "PRIVATE_PAYLOAD";
  const put = [set, "--scope", "user", "--from", input];
  const fault = faultPreload(dir);
  mkdirSync(home);
  writeFileSync(input, privateBody);
  const secrets = [dir, privateBody, "PRIVATE_STACK"];
  assertFailure(
    run(put, undefined, fault("readFileSync", input)),
    /user INPUT_FAILED:/,
    secrets,
  );
  assert.equal(existsSync(userFile), false);
  writeFileSync(userFile, privateBody);
  const original = hash(userFile);
  assertFailure(
    run([show], undefined, fault("readFileSync", userFile)),
    /user READ_FAILED:/,
    secrets,
  );
  assertFailure(
    run(put, undefined, fault("readFileSync", input)),
    /user INPUT_FAILED:/,
    secrets,
  );
  assert.equal(hash(userFile), original);
  writeFileSync(input, "Different valid text");
  assertFailure(
    run(put, undefined, fault("renameSync", userFile)),
    /user WRITE_FAILED:/,
    secrets,
  );
  assert.equal(hash(userFile), original);
  assert.deepEqual(readdirSync(home), [name]);
});

test("TC-A3-03: core exports and CLI edits do not mutate a ledger or template-derived tasks", async (t) => {
  const { home, ledger, json } = await fixture(t);
  const previous = process.env.SILVERMOON_HOME;
  process.env.SILVERMOON_HOME = home;
  t.after(() => {
    if (previous === undefined) delete process.env.SILVERMOON_HOME;
    else process.env.SILVERMOON_HOME = previous;
  });
  await importPreset({
    ledgerDir: ledger,
    presetRef: "software-dev",
    skillRoot: root,
  });
  async function activate(title) {
    const task = await createTask({ ledgerDir: ledger, title });
    await activateTask({
      ledgerDir: ledger,
      taskId: task.id,
      templateId: "feature",
      workspace: { mode: "none" },
    });
    return task.id;
  }
  const first = await activate("First");
  const events = join(ledger, "events");
  const eventHashes = () =>
    Object.fromEntries(
      readdirSync(events).map((file) => [file, hash(join(events, file))]),
    );
  const initial = eventHashes();
  const before = loadLedgerState(ledger).tasks.get(first);
  const options = { scope: "project", ledgerDir: ledger };
  const disposition =
    "Only approve requirements; skip deployment; use shared workspace; concurrency: 1.";
  assert.deepEqual(setPreferences({ scope: "user", text: disposition }), {
    scope: "user",
    cleared: false,
    mode: null,
  });
  assert.deepEqual(setPreferences({ ...options, text: "", mode: "replace" }), {
    scope: "project",
    cleared: false,
    mode: "replace",
  });
  assert.equal(resolvePreferences({ ledgerDir: ledger }).effective, "");
  setPreferences({ ...options, clear: true });
  assert.equal(
    resolvePreferences({ ledgerDir: ledger }).effective,
    disposition,
  );
  json(
    [
      set,
      "--scope",
      "project",
      "--ledger",
      ledger,
      "--from=-",
      "--mode",
      "replace",
    ],
    disposition,
  );
  assert.deepEqual(eventHashes(), initial);
  assert.deepEqual(loadLedgerState(ledger).tasks.get(first), before);
  const second = await activate("Second");
  const after = loadLedgerState(ledger).tasks.get(second);
  assert.deepEqual(after.tower.stages, before.tower.stages);
  assert.equal(after.workspace.mode, before.workspace.mode);
});
