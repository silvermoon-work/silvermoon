import assert from "node:assert/strict";
import childProcess, { execFile } from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
import {
  chmod,
  cp,
  mkdir,
  mkdtemp,
  stat,
  readdir,
  readFile,
  rm,
  utimes,
  writeFile,
} from "node:fs/promises";
import fs, { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test } from "node:test";
import { setTimeout } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import {
  archiveProject,
  approveStage,
  configureTower,
  composeDispatchPrompt,
  computeDirectoryCid,
  computeNextAction,
  createTask,
  defineRole,
  defineTemplate,
  executeComparisons,
  exportPreset,
  importPreset,
  insertStage,
  initProject,
  getObjectCacheRoot,
  loadLedgerState,
  migrateObjects,
  OBJECT_INDEX,
  prepareWikiDraft,
  proposeStage,
  readEvents,
  readObjectIndex,
  repairObjectViews,
  rejectStage,
  resolveObject,
  resolveStorage,
  startDispatch,
  setRoleModel,
  setStageApprovers,
  updateStage,
  updateWiki,
  writeBundleManifest,
  writeSnapshot,
} from "../src/core.mjs";
import { ipabInvocation } from "../src/ipab-store.mjs";
import { withProjectMaintenance } from "../src/project-maintenance.mjs";
import {
  leaseDispatchObjects,
  OBJECT_PREVIEW_TTL_MS,
} from "../src/objects.mjs";
import { withRegisteredDispatch } from "./fixtures/registered-dispatch.mjs";

async function observeIpab(t, root) {
  const entry = process.env.IPAB_CLI_ENTRY;
  const wrapper = join(root, "observe IPAB.mjs");
  const log = join(root, "IPAB calls.jsonl");
  const mode = join(root, "IPAB fault");
  await writeFile(log, "");
  await writeFile(mode, "");
  await writeFile(
    wrapper,
    `
    import { spawnSync } from "node:child_process";
    import { appendFileSync, readFileSync } from "node:fs";
    const args = process.argv.slice(2);
    appendFileSync(${JSON.stringify(log)}, JSON.stringify(args.slice(2)) + "\\n");
    const mode = readFileSync(${JSON.stringify(mode)}, "utf8");
    if (["bundle import", "fs set", "fs stat"].includes(mode) && args.slice(2, 4).join(" ") === mode) {
      console.log(JSON.stringify({ error: { code: "INJECTED_IPAB_FAILURE" } }));
      process.exitCode = 1;
    } else if (args[2] === "fs" && args[3] === "set" && mode.startsWith("bind-winner:")) {
      const winner = spawnSync(process.execPath, [${JSON.stringify(entry)}, ...args.slice(0, 5), mode.slice(12), "--json"], { encoding: "utf8", windowsHide: true });
      if (winner.error || winner.status !== 0) throw new Error("Could not bind racing winner", { cause: winner.error ?? winner.stderr });
      console.log(JSON.stringify({ error: { code: "INJECTED_RACING_BIND" } }));
      process.exitCode = 1;
    } else if (args[2] === "bundle" && args[3] === "import" && mode.startsWith("populate:")) {
      const { writeFileSync } = await import("node:fs");
      writeFileSync(mode.slice(9), "concurrent write");
      const result = spawnSync(process.execPath, [${JSON.stringify(entry)}, ...args], { stdio: "inherit", windowsHide: true });
      if (result.error) throw result.error;
      process.exitCode = result.status ?? 1;
    } else if (args[2] === "fs" && args[3] === "get" && mode === "missing-get") {
      console.log(JSON.stringify({ error: { code: "NOT_FOUND" } }));
      process.exitCode = 1;
    } else if (args[2] === "bundle" && args[3] === "diff" && mode) {
      if (mode === "timeout") await new Promise(resolve => setTimeout(resolve, 60000));
      if (mode === "output") process.stdout.write("x".repeat(4 * 1024 * 1024 + 1));
      if (mode === "malformed") console.log("{");
      if (mode === "unsupported") process.exitCode = 2;
      if (mode === "error") {
        console.log(JSON.stringify({ error: { code: "BUNDLE_DIFF_NOT_FOUND", message: "private-token" } }));
        process.exitCode = 1;
      }
    } else {
      const result = spawnSync(process.execPath, [${JSON.stringify(entry)}, ...args], { stdio: "inherit", windowsHide: true });
      if (result.error) throw result.error;
      process.exitCode = result.status ?? 1;
    }
  `,
  );
  process.env.IPAB_CLI_ENTRY = wrapper;
  t.after(() => (process.env.IPAB_CLI_ENTRY = entry));
  return {
    calls: async () =>
      (await readFile(log, "utf8"))
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line)),
    fault: (value) => writeFile(mode, value),
  };
}

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "silvermoon IPAB tests "));
  t.after(() => rm(root, { recursive: true, force: true }));
  const ledgerDir = join(root, "projects", "ipab-test");
  await initProject({ ledgerDir, slug: "ipab-test", goal: "Initial wiki" });
  const tree = async (dir, files) => {
    const target = join(root, dir);
    for (const [path, value] of Object.entries(files)) {
      const file = join(target, path);
      await mkdir(join(file, ".."), { recursive: true });
      await writeFile(file, value);
    }
    return target;
  };
  return { root, ledgerDir, tree };
}

const bin = join(import.meta.dirname, "..", "bin", "silvermoon.mjs");
const bundledCore = join(import.meta.dirname, "..", "lib", "core.mjs");
const runFile = promisify(execFile);
function silvermoon(...args) {
  return runFile(process.execPath, [bin, ...args], { timeout: 45000 });
}
async function ipab(...args) {
  const { command, prefix } = ipabInvocation();
  return JSON.parse(
    (await runFile(command, [...prefix, ...args, "--json"])).stdout,
  );
}
const copilotAdapter = {
  source: "builtin",
  executable: process.execPath,
  args: [join(import.meta.dirname, "..", "adapters", "copilot.mjs")],
};

async function shimCopilot(dir, script) {
  const win = process.platform === "win32";
  const shim = join(dir, win ? "copilot.cmd" : "copilot");
  await writeFile(
    shim,
    win
      ? `@"${process.execPath}" "${script}" %*\r\n`
      : `#!/bin/sh\nexec '${process.execPath}' '${script}' "$@"\n`,
  );
  if (!win) await chmod(shim, 0o700);
}

test("the IPAB fixture binds and reads a CID without loading the UnixFS importer", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "silvermoon-ipab-read-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const entry = join(dir, "ipab-cli.mjs");
  await cp(join(import.meta.dirname, "fixtures", "ipab-cli.mjs"), entry);
  const state = join(dir, "state");
  const source = join(dir, "source");
  await mkdir(source);
  await writeFile(join(source, "index.md"), "fixture data");
  const cid = await computeDirectoryCid(source);
  await cp(source, join(state, "objects", cid), { recursive: true });
  const path = `/silvermoon/objects/${cid}`;
  const call = async (...args) =>
    JSON.parse(
      (
        await runFile(
          process.execPath,
          [entry, "--state-dir", state, ...args, "--json"],
          { timeout: 12_000 },
        )
      ).stdout,
    );

  assert.deepEqual(await call("fs", "set", path, cid), { path, cid });
  assert.deepEqual(await call("fs", "stat", path), { path, cid });
  const output = join(dir, "checkout");
  assert.deepEqual(await call("fs", "get", `ipfs://${cid}`, "--out", output), {
    cid,
    kind: "directory",
  });
  assert.equal(
    await readFile(join(output, "index.md"), "utf8"),
    "fixture data",
  );
});

test("migration retains IPAB-incompatible legacy filenames by original CID, not general fallback", async (t) => {
  const { root, ledgerDir, tree } = await fixture(t);
  const { fault, calls } = await observeIpab(t, root);
  const before = await readFile(join(ledgerDir, "events", "current.jsonl"));
  const wikiCid = loadLedgerState(ledgerDir).wiki.cid;
  const special = await tree("special", {
    "index.md": "legacy",
    "issue #37.md": "hash",
    "nested/100% complete.txt": "percent",
  });
  writeBundleManifest(special, { title: "Legacy", entry: "index.md" });
  const specialCid = await computeDirectoryCid(special);
  const plain = await tree("plain", {
    ".hidden": "hidden",
    "pack.json": "{}\n",
  });
  await mkdir(join(plain, "empty"));
  const plainCid = await computeDirectoryCid(plain);
  const old = join(ledgerDir, "objects");
  await mkdir(old);
  await cp(join(ledgerDir, "wiki"), join(old, wikiCid), { recursive: true });
  await cp(special, join(old, specialCid), { recursive: true });
  await cp(plain, join(old, plainCid), { recursive: true });
  await rm(join(ledgerDir, OBJECT_INDEX));
  const residual = join(old, "migration-note.txt");
  await writeFile(residual, "Unrecognized entry");
  const storage = resolveStorage({ homeDir: join(ledgerDir, "..", "..") });
  const preMigration = await archiveProject({
    storage,
    project: "ipab-test",
    out: process.env.SM_TEST_ARCHIVE
      ? `${process.env.SM_TEST_ARCHIVE}.legacy.tar.gz`
      : join(root, "before.tar.gz"),
    keepSource: true,
  });
  assert.equal(preMigration.verified, true);
  assert.equal(
    await computeDirectoryCid(await resolveObject(ledgerDir, plainCid)),
    plainCid,
  );
  await assert.rejects(
    silvermoon(
      "worker",
      "--as",
      "dev",
      "--ledger",
      ledgerDir,
      "migrate-objects",
      "--dry-run",
      "--json",
    ),
    /migrate-objects/,
  );
  const cliMigration = () =>
    silvermoon("--ledger", ledgerDir, "migrate-objects", "--dry-run", "--json");
  await withProjectMaintenance(ledgerDir, "archive", async () => {
    await assert.rejects(cliMigration(), /maintenance/i);
  });
  const runnerLock = join(ledgerDir, ".runner.lock");
  await writeFile(runnerLock, "unknown");
  try {
    await assert.rejects(cliMigration(), /Stop the Runner/i);
  } finally {
    await rm(runnerLock);
  }
  await writeFile(join(old, plainCid, "pack.json"), "corrupt");
  const invalid = await migrateObjects({ ledgerDir, dryRun: true });
  assert.equal(invalid.ok, false);
  assert.ok(invalid.problems.some(({ cid }) => cid === plainCid));
  await assert.rejects(migrateObjects({ ledgerDir }), {
    code: "OBJECT_MIGRATION_FAILED",
  });
  await writeFile(join(old, plainCid, "pack.json"), "{}\n");
  const callCount = (await calls()).length;
  const dry = JSON.parse((await cliMigration()).stdout);
  assert.equal(dry.ok, true);
  assert.deepEqual(dry.unknown, [basename(residual)]);
  assert.deepEqual(
    (await calls()).slice(callCount).map((args) => args.slice(0, 2)),
    [
      ["fs", "stat"],
      ["fs", "stat"],
    ],
  );
  assert.ok(dry.localBytes > 0);
  assert.deepEqual(
    dry.bindings.find(({ cid }) => cid === plainCid),
    { cid: plainCid, bytes: 9, status: "unbound" },
  );
  const conflictPath = `/silvermoon/objects/${plainCid}`;
  await ipab("fs", "set", conflictPath, wikiCid);
  try {
    const conflict = await migrateObjects({ ledgerDir, dryRun: true });
    assert.equal(conflict.ok, false);
    assert.deepEqual(
      conflict.bindings.find(({ cid }) => cid === plainCid),
      { cid: plainCid, bytes: 9, status: "conflict", actualCid: wikiCid },
    );
  } finally {
    await ipab("fs", "rm", conflictPath, "--expect", wikiCid);
  }
  await fault("fs stat");
  const unavailable = await migrateObjects({ ledgerDir, dryRun: true });
  assert.equal(unavailable.ok, false);
  assert.ok(
    unavailable.bindings.every(({ status }) => status === "unavailable"),
  );
  await fault("");
  assert.equal(dry.retained[0].cid, specialCid);
  assert.deepEqual(readObjectIndex(ledgerDir), null);
  assert.equal(existsSync(join(old, plainCid)), true);
  await assert.rejects(
    defineRole({
      ledgerDir,
      fromDir: await tree("unpublished role", { "index.md": "New role" }),
      id: "dev",
    }),
    {
      code: "OBJECT_MIGRATION_REQUIRED",
    },
  );
  for (const operation of ["fs set", "bundle import"]) {
    await fault(operation);
    await assert.rejects(
      migrateObjects({ ledgerDir }),
      (error) =>
        error.code === "IPAB_OPERATION_FAILED" &&
        error.details.operation === operation &&
        error.details.reason === "INJECTED_IPAB_FAILURE",
    );
    assert.equal(readObjectIndex(ledgerDir), null);
    for (const cid of [wikiCid, plainCid, specialCid])
      assert.equal(await computeDirectoryCid(join(old, cid)), cid);
  }
  await fault("missing-get");
  try {
    await assert.rejects(migrateObjects({ ledgerDir }), {
      code: "OBJECT_NOT_FOUND",
    });
    assert.equal(readObjectIndex(ledgerDir), null);
    for (const cid of [wikiCid, plainCid, specialCid])
      assert.equal(await computeDirectoryCid(join(old, cid)), cid);
  } finally {
    await fault("");
  }
  const remove = fs.rmSync;
  const staged = join(old, ".silvermoon-migration-cleanup", plainCid);
  let interrupted;
  fs.rmSync = (path, options) => {
    if (path === staged) {
      remove(join(staged, "pack.json"));
      throw Object.assign(new Error("Injected cleanup failure"), {
        code: "EPERM",
      });
    }
    return remove(path, options);
  };
  syncBuiltinESMExports();
  try {
    interrupted = await migrateObjects({ ledgerDir });
  } finally {
    fs.rmSync = remove;
    syncBuiltinESMExports();
  }
  assert.equal(interrupted.ok, false);
  assert.deepEqual(interrupted.cleanupPending, [
    { cid: plainCid, code: "EPERM" },
  ]);
  assert.equal(existsSync(join(old, plainCid)), false);
  assert.equal(await readFile(join(staged, ".hidden"), "utf8"), "hidden");
  assert.notEqual(await computeDirectoryCid(staged), plainCid);
  await fault("missing-get");
  try {
    await assert.rejects(migrateObjects({ ledgerDir }), {
      code: "OBJECT_NOT_FOUND",
    });
    assert.equal(existsSync(staged), true);
    await assert.rejects(resolveObject(ledgerDir, plainCid, { fresh: true }), {
      code: "OBJECT_NOT_FOUND",
    });
  } finally {
    await fault("");
  }
  const migrated = await migrateObjects({ ledgerDir });
  assert.equal(migrated.ok, true);
  assert.deepEqual(
    migrated.retained.map(({ cid, reason }) => [cid, reason]),
    [[specialCid, "IPAB_PATH_INVALID"]],
  );
  assert.equal(await computeDirectoryCid(join(old, specialCid)), specialCid);
  assert.equal(existsSync(join(old, plainCid)), false);
  assert.equal(existsSync(staged), false);
  assert.equal(await readFile(residual, "utf8"), "Unrecognized entry");
  assert.equal(
    await computeDirectoryCid(
      await resolveObject(ledgerDir, plainCid, { fresh: true }),
    ),
    plainCid,
  );
  const local = await resolveObject(ledgerDir, specialCid, { fresh: true });
  assert.notEqual(local, join(old, specialCid));
  assert.equal(await readFile(join(local, "issue #37.md"), "utf8"), "hash");
  assert.equal(
    await readFile(join(local, "nested", "100% complete.txt"), "utf8"),
    "percent",
  );
  await assert.rejects(writeFile(join(local, "issue #37.md"), "changed"));
  assert.deepEqual(
    await readFile(join(ledgerDir, "events", "current.jsonl")),
    before,
  );
  if (process.env.SM_TEST_ARCHIVE) {
    const backup = await archiveProject({
      storage,
      project: "ipab-test",
      out: process.env.SM_TEST_ARCHIVE,
      keepSource: true,
    });
    assert.equal(backup.verified, true);
    await writeFile(
      `${process.env.SM_TEST_ARCHIVE}.json`,
      JSON.stringify({ wikiCid, plainCid, specialCid }),
    );
  }
  await assert.rejects(
    defineRole({ ledgerDir, fromDir: special, id: "dev" }),
    (error) =>
      error.code === "IPAB_PATH_INVALID" && /issue #37\.md/.test(error.message),
  );
  assert.deepEqual(
    await readFile(join(ledgerDir, "events", "current.jsonl")),
    before,
  );
});

test("same CID writes converge and an occupied retention path is never replaced", async (t) => {
  const { ledgerDir, tree } = await fixture(t);
  const source = await tree("shared role", { "index.md": "# Shared" });
  writeBundleManifest(source, { title: "Shared", entry: "index.md" });
  const [left, right] = await Promise.all(
    ["one", "two"].map((id) => defineRole({ ledgerDir, id, fromDir: source })),
  );
  assert.equal(left.cid, right.cid);
  const conflict = await tree("conflict role", {
    "index.md": "# Different",
  });
  writeBundleManifest(conflict, { title: "Conflict", entry: "index.md" });
  const conflictCid = await computeDirectoryCid(conflict);
  const retentionPath = `/silvermoon/objects/${conflictCid}`;
  const { command, prefix } = ipabInvocation();
  const cli = async (...args) =>
    JSON.parse(
      (await promisify(execFile)(command, [...prefix, ...args, "--json"]))
        .stdout,
    );
  await cli("fs", "set", retentionPath, left.cid);
  await assert.rejects(
    defineRole({ ledgerDir, id: "three", fromDir: conflict }),
    { code: "IPAB_BINDING_CONFLICT" },
  );
  assert.equal((await cli("fs", "stat", retentionPath)).cid, left.cid);
  assert.equal(loadLedgerState(ledgerDir).roles.has("three"), false);
});

for (const conflicting of [false, true]) {
  test(`object publication race ${conflicting ? "rejects a conflicting" : "reuses a verified"} IPAB winner`, async (t) => {
    const { ledgerDir, root, tree } = await fixture(t);
    const content = conflicting ? "conflicting candidate" : "correct";
    const source = await tree("candidate", { "index.md": content });
    writeBundleManifest(source, { title: "Candidate", entry: "index.md" });
    const cid = await computeDirectoryCid(source);
    const winnerCid = conflicting ? loadLedgerState(ledgerDir).wiki.cid : cid;
    const { fault } = await observeIpab(t, root);
    await fault(`bind-winner:${winnerCid}`);
    const publish = () => defineRole({ ledgerDir, id: "dev", fromDir: source });
    if (conflicting) {
      await assert.rejects(publish, { code: "IPAB_BINDING_CONFLICT" });
      assert.equal(loadLedgerState(ledgerDir).roles.has("dev"), false);
    } else {
      assert.equal((await publish()).cid, cid);
      const checkedOut = await resolveObject(ledgerDir, cid);
      assert.equal(
        await readFile(join(checkedOut, "index.md"), "utf8"),
        content,
      );
    }
    assert.equal(
      (await ipab("fs", "stat", `/silvermoon/objects/${cid}`)).cid,
      winnerCid,
    );
  });
}

test("preset export never removes ignored or concurrently added destination data (AC1-04)", async (t) => {
  const { root, ledgerDir, tree } = await fixture(t);
  const { calls, fault } = await observeIpab(t, root);
  const out = await tree("existing preset", {
    ".git/sentinel": "keep Git data",
    ".DS_Store": "keep metadata",
  });
  const before = (await calls()).length;
  await assert.rejects(exportPreset({ ledgerDir, outputDir: out }), {
    code: "PRESET_EXPORT_DESTINATION",
  });
  assert.equal((await calls()).length, before);
  assert.equal(
    await readFile(join(out, ".git", "sentinel"), "utf8"),
    "keep Git data",
  );
  assert.equal(await readFile(join(out, ".DS_Store"), "utf8"), "keep metadata");
  const empty = await tree("empty preset", {});
  await mkdir(empty);
  const arrival = join(empty, "arrived during import");
  await fault(`populate:${arrival}`);
  await assert.rejects(exportPreset({ ledgerDir, outputDir: empty }), {
    code: "PRESET_EXPORT_DESTINATION",
  });
  assert.deepEqual(await readdir(empty), ["arrived during import"]);
  assert.equal(await readFile(arrival, "utf8"), "concurrent write");
  await rm(arrival);
  await fault("");
  const exported = await exportPreset({ ledgerDir, outputDir: empty });
  assert.equal(await computeDirectoryCid(empty), exported.cid);
  const pack = JSON.parse(await readFile(join(empty, "pack.json"), "utf8"));
  assert.equal(pack.id, "ipab-test");
});

test("five immutable object kinds retain multiple versions while the current views advance", async (t) => {
  const { ledgerDir, root, tree } = await fixture(t);
  const stageSpec = {
    id: "work",
    proposer: "dev",
    approvers: [],
    deliverable: "work",
  };
  const versions = [];
  let taskId;
  for (const version of ["v1", "v2"]) {
    const role = await defineRole({
      ledgerDir,
      id: "dev",
      fromDir: await tree(`role ${version}`, { "index.md": `role ${version}` }),
    });
    const template = await defineTemplate({
      ledgerDir,
      id: "demo",
      fromDir: await tree(`template ${version}`, {
        "template.json": JSON.stringify({
          id: "demo",
          title: version,
          stages: [stageSpec],
        }),
      }),
    });
    if (!taskId) {
      const task = await createTask({
        ledgerDir,
        title: "Artifacts",
        templateId: "demo",
        activate: true,
      });
      taskId = task.id;
    } else {
      await updateStage({
        ledgerDir,
        taskId,
        stageId: "work",
        patch: { label: "Work v2" },
        reopen: true,
      });
    }
    const artifact = await proposeStage({
      ledgerDir,
      role: "dev",
      taskId,
      stageId: "work",
      fromDir: await tree(`stage ${version}`, {
        "index.md": `stage ${version}`,
      }),
    });
    const wiki = await updateWiki({
      ledgerDir,
      expectedCid: loadLedgerState(ledgerDir).wiki.cid,
      fromDir: await tree(`wiki ${version}`, { "index.md": `wiki ${version}` }),
    });
    const pack = await exportPreset({
      ledgerDir,
      id: "demo",
      outputDir: join(root, `export ${version}`),
    });
    const imported = await importPreset({
      ledgerDir,
      presetRef: pack.outputDir,
    });
    assert.equal(pack.cid, imported.sourceCid);
    versions.push([
      role.cid,
      template.cid,
      artifact.artifactCid,
      wiki.cid,
      pack.cid,
    ]);
  }
  assert.equal(new Set(versions.flat()).size, 10);
  if (process.env.SM_TEST_CIDS)
    await writeFile(process.env.SM_TEST_CIDS, JSON.stringify(versions.flat()));
  for (const cid of versions.flat()) {
    assert.equal(
      await computeDirectoryCid(
        await resolveObject(ledgerDir, cid, { fresh: true }),
      ),
      cid,
    );
  }
  assert.equal(existsSync(join(ledgerDir, "objects")), false);
  for (const [i, dir] of [
    ["roles", "dev"],
    ["templates", "demo"],
    ["tasks", taskId, "work"],
    ["wiki"],
  ].entries())
    assert.equal(
      await computeDirectoryCid(join(ledgerDir, ...dir)),
      versions[1][i],
    );
});

test("rework uses the consumed upstream consensus; re-review compares the exact rejection (AC3-01/02/04, AC4, AC5-01/02)", async (t) => {
  const { root, ledgerDir, tree } = await fixture(t);
  const { calls } = await observeIpab(t, root);
  const role = async (id) => {
    await defineRole({
      ledgerDir,
      id,
      fromDir: await tree(id, { "index.md": id }),
    });
    await setRoleModel({
      ledgerDir,
      role: id,
      harness: "copilot",
      model: "test",
    });
  };
  await role("dev");
  await role("qa");
  const { id: taskId } = await createTask({
    ledgerDir,
    title: "Rework",
    activate: true,
    towerJson: {
      stages: [
        { id: "up", proposer: "dev", approvers: [], deliverable: "up" },
        { id: "down", proposer: "dev", approvers: ["qa"], deliverable: "down" },
      ],
    },
  });
  const propose = async (stageId, text) =>
    proposeStage({
      ledgerDir,
      role: "dev",
      taskId,
      stageId,
      fromDir: await tree(text, { "index.md": text }),
    });
  const next = async () => {
    const action = await computeNextAction(loadLedgerState(ledgerDir), {
      ledgerDir,
      adapter: "copilot",
    });
    return action.parallelizable.find((packet) => packet.taskId === taskId);
  };
  const a = await propose("up", "upstream A");
  assert.equal((await next()).comparisons[0].status, "none");
  const old = await propose("down", "first proposal");
  await rejectStage({
    ledgerDir,
    taskId,
    stageId: "down",
    approver: "qa",
    actor: "qa",
    proposalId: old.proposalId,
    reason: "The work needs revision.",
  });
  const rejected = await next();
  assert.equal(
    rejected.comparisons.find(({ status }) => status === "pending").old.cid,
    old.artifactCid,
  );
  for (const text of ["upstream B", "upstream C"]) {
    await updateStage({
      ledgerDir,
      taskId,
      stageId: "up",
      patch: { label: text },
      reopen: true,
    });
    await propose("up", text);
    if (text.endsWith("B")) {
      const preview = await next();
      assert.equal(preview.comparisons[0].status, "preview");
      const failed = await startDispatch(
        { executable: join(root, "missing-worker"), args: [] },
        preview,
        resolveStorage({ ledgerOption: ledgerDir }),
      );
      assert.equal(failed.error.code, "ENOENT");
      const originalPath = process.env.PATH;
      process.env.PATH = root; // Isolated: no native harness and no batch shim.
      try {
        const missingHarness = await next();
        const failedHarness = await startDispatch(
          copilotAdapter,
          missingHarness,
          resolveStorage({ ledgerOption: ledgerDir }),
        );
        assert.equal(failedHarness.status, 127, failedHarness.stderr);
        assert.match(failedHarness.stderr, /Failed to launch "copilot" CLI/);
        assert.equal(
          existsSync(
            join(
              getObjectCacheRoot(ledgerDir),
              `.lease-${missingHarness.dispatchId}`,
            ),
          ),
          false,
        );
      } finally {
        process.env.PATH = originalPath;
      }
      assert.equal(existsSync(join(ledgerDir, ".dispatch-inputs")), false);
      assert.equal(
        (await calls()).some(
          ([family, op]) => family === "bundle" && op === "diff",
        ),
        false,
      );
    }
  }
  const snapshot = writeSnapshot(ledgerDir, loadLedgerState(ledgerDir)._raw);
  const checkpoint = JSON.parse(await readFile(snapshot, "utf8"));
  assert.equal(
    checkpoint.consensusHistory.some(([seq]) => seq === a.proposalId),
    true,
  );
  delete checkpoint.consensusHistory;
  await writeFile(snapshot, JSON.stringify(checkpoint));
  const packet = await next();
  const comparison = packet.comparisons.find(({ kind }) => kind === "upstream");
  assert.equal(comparison.old.cid, a.artifactCid);
  assert.equal(comparison.new.cid, packet.upstreamArtifact.artifactCid);
  assert.equal(comparison.status, "preview");
  await executeComparisons(ledgerDir, [packet]);
  assert.equal(comparison.status, "compared", comparison.diagnostic);
  assert.ok(composeDispatchPrompt(packet).includes(comparison.command));
  if (process.env.SM_TEST_CIDS) {
    const win = process.platform === "win32";
    const shell = win
      ? join(
          process.env.SystemRoot,
          "System32",
          "WindowsPowerShell",
          "v1.0",
          "powershell.exe",
        )
      : "/bin/sh";
    const args = win
      ? [
          "-NoProfile",
          "-NonInteractive",
          "-EncodedCommand",
          Buffer.from(comparison.command, "utf16le").toString("base64"),
        ]
      : ["-c", comparison.command];
    const { stdout } = await promisify(execFile)(shell, args, {
      timeout: 30000,
    });
    const replay = JSON.parse(stdout);
    assert.equal(replay.version, 1);
    assert.equal(replay.baseCid, comparison.old.cid);
    assert.equal(replay.targetCid, comparison.new.cid);
  }
  const storage = resolveStorage({ ledgerOption: ledgerDir });
  const script = join(root, "interrupted harness.mjs");
  await writeFile(
    script,
    "process.stdin.resume(); process.stdin.on('end', () => process.exit(42));",
  );
  await shimCopilot(root, script);
  const receiptDir = join(
    ledgerDir,
    ".dispatch-inputs",
    `${taskId}.down.json.launches`,
  );
  const retry = await next();
  const originalPath = process.env.PATH;
  process.env.PATH = root;
  try {
    for (const launch of [packet, retry]) {
      const result = await startDispatch(copilotAdapter, launch, storage);
      assert.equal(result.status, 42, result.stderr);
      assert.ifError(result.error);
      const receipt = JSON.parse(
        await readFile(join(receiptDir, `${launch.dispatchId}.json`), "utf8"),
      );
      assert.deepEqual(receipt.inputs, launch.inputs);
      assert.equal(receipt.status, "started");
    }
  } finally {
    process.env.PATH = originalPath;
  }
  assert.equal((await readdir(receiptDir)).length, 2);
  assert.equal((await next()).comparisons[0].old.cid, a.artifactCid);

  const harnessError = join(root, "harness-error.txt");
  await writeFile(
    script,
    `
    import assert from "node:assert/strict";
    import { readFileSync, writeFileSync } from "node:fs";
    import { join } from "node:path";
    process.on("uncaughtExceptionMonitor", (error) =>
      writeFileSync(${JSON.stringify(harnessError)}, error.stack),
    );
    const args = process.argv.slice(2);
    if (args.includes("--help")) {
      console.log('  --output-format <format>  Output format: "json"');
    } else if (args.includes("--version")) {
      console.log("copilot fixture");
    } else {
      const pre = JSON.parse(process.env.SILVERMOON_DISPATCH_PRECONDITIONS);
      const registration = JSON.parse(readFileSync(join(
        process.env.SILVERMOON_LEDGER, "tasks", pre.taskId, ".active-dispatch.json",
      ), "utf8"));
      assert.deepEqual(pre, registration.preconditions);
      assert.ok(Number.isSafeInteger(pre.dispatchStartSeq));
      assert.equal(args[args.indexOf("--output-format") + 1], "json");
      const prompt = readFileSync(0, "utf8");
      assert.ok(prompt.includes("IPAB comparison verified"));
      assert.ok(prompt.includes(${JSON.stringify(comparison.command)}));
      console.log(JSON.stringify({ type: "result", usage: { inputTokens: 40 } }));
      process.exitCode = 42;
    }
  `,
  );
  const { stdout } = await runFile(
    process.execPath,
    [
      bin,
      "run",
      "--ledger",
      ledgerDir,
      "--adapter",
      "copilot",
      "--max-steps",
      "1",
      "--json",
    ],
    {
      timeout: 45000,
      env: { ...process.env, PATH: root, SILVERMOON_HOME: join(root, "home") },
    },
  );
  const [attempt] = JSON.parse(stdout).dispatches;
  assert.equal(attempt.outcome, "failed");
  assert.equal(
    attempt.exitCode,
    42,
    existsSync(harnessError)
      ? await readFile(harnessError, "utf8")
      : "The isolated harness did not reach its expected exit.",
  );
  assert.equal(attempt.usage.input_tokens, 40);
  const receipt = JSON.parse(
    await readFile(join(receiptDir, `${attempt.dispatchId}.json`), "utf8"),
  );
  assert.deepEqual(receipt.inputs, packet.inputs);
  assert.equal(
    existsSync(join(ledgerDir, "tasks", taskId, ".active-dispatch.json")),
    false,
  );

  const newProposal = await propose("down", "second proposal");
  const review = await next();
  const pair = review.comparisons.find(({ kind }) => kind === "resubmission");
  assert.equal(pair.old.cid, old.artifactCid);
  assert.equal(pair.new.cid, newProposal.artifactCid);
  await executeComparisons(ledgerDir, [review]);
  assert.equal(pair.status, "compared", pair.diagnostic);
  await rejectStage({
    ledgerDir,
    taskId,
    stageId: "down",
    approver: "qa",
    actor: "qa",
    proposalId: newProposal.proposalId,
    reason: "The revision needs a final adjustment.",
  });
  const same = await propose("down", "second proposal");
  assert.notEqual(same.proposalId, newProposal.proposalId);
  const repeat = await next();
  const repeatedPair = repeat.comparisons.find(
    ({ kind }) => kind === "resubmission",
  );
  assert.equal(repeatedPair.old.proposalId, newProposal.proposalId);
  assert.equal(repeatedPair.new.proposalId, same.proposalId);
  assert.equal(repeatedPair.old.cid, repeatedPair.new.cid);
  await executeComparisons(ledgerDir, [repeat]);
  assert.equal(repeatedPair.status, "unchanged", repeatedPair.diagnostic);
  assert.equal(
    readEvents(ledgerDir).filter(({ type }) => type === "stage.rejected")
      .length,
    2,
  );
});

test("rebuilds multiple upstream sources and compares each ordered CID pair once (AC3-03)", async (t) => {
  const { root, ledgerDir, tree } = await fixture(t);
  const { calls } = await observeIpab(t, root);
  await defineRole({
    ledgerDir,
    id: "dev",
    fromDir: await tree("dev", { "index.md": "Dev" }),
  });
  await setRoleModel({
    ledgerDir,
    role: "dev",
    harness: "copilot",
    model: "test",
  });
  const spec = (id, approvers = []) => ({
    id,
    proposer: "dev",
    approvers,
    deliverable: id,
  });
  const { id: taskId } = await createTask({
    ledgerDir,
    title: "Multi-source",
    activate: true,
    towerJson: {
      stages: [spec("first"), spec("second", ["user"]), spec("work")],
    },
  });
  const version = async (label) => {
    const dir = await tree(label, { "index.md": label });
    writeBundleManifest(dir, {
      title: label,
      description: label,
      entry: "index.md",
    });
    return dir;
  };
  const first = await version("first version");
  const second = await version("second version");
  const propose = (stageId, fromDir) =>
    proposeStage({ ledgerDir, role: "dev", taskId, stageId, fromDir });
  const a = await propose("first", first);
  const b = await propose("second", first);
  await approveStage({
    ledgerDir,
    actor: "silvermoon",
    taskId,
    stageId: "second",
    approver: "user",
    proposalId: b.proposalId,
    confirmation: "Confirmed.",
  });
  const next = async () =>
    (
      await computeNextAction(loadLedgerState(ledgerDir), {
        ledgerDir,
        adapter: "copilot",
      })
    ).parallelizable[0];
  const consumed = await next();
  assert.deepEqual(
    consumed.inputs.map(({ stageId }) => stageId),
    ["first", "second"],
  );
  const run = await startDispatch(
    { executable: process.execPath, args: ["-e", "process.stdin.resume()"] },
    consumed,
    resolveStorage({ ledgerOption: ledgerDir }),
  );
  assert.equal(run.status, 0, run.stderr);
  await updateStage({
    ledgerDir,
    taskId,
    stageId: "first",
    patch: { label: "Updated" },
    reopen: true,
  });
  const c = await propose("first", second);
  await propose("second", second);
  await setStageApprovers({
    ledgerDir,
    taskId,
    stageId: "second",
    approvers: [],
  });
  const d = await propose("second", second);
  const nextPacket = await next();
  assert.deepEqual(
    nextPacket.comparisons.map(({ sourceStageId }) => sourceStageId),
    ["first", "second"],
  );
  assert.deepEqual(
    nextPacket.comparisons.map(({ old, new: nextInput }) => [
      old.cid,
      nextInput.cid,
    ]),
    [
      [a.artifactCid, c.artifactCid],
      [a.artifactCid, c.artifactCid],
    ],
  );
  const cursor = (await calls()).length;
  await executeComparisons(ledgerDir, [nextPacket]);
  assert.deepEqual(
    nextPacket.comparisons.map(({ status }) => status),
    ["compared", "compared"],
  );
  assert.equal(
    (await calls())
      .slice(cursor)
      .filter(([family, op]) => family === "bundle" && op === "diff").length,
    1,
  );
  const raw = loadLedgerState(ledgerDir)._raw;
  for (const [seq, proposalId, parentConsensusId] of [
    [a.proposalId, a.proposalId, null],
    [consumed.inputs[1].consensusId, b.proposalId, a.proposalId],
    [d.currentConsensusId, d.proposalId, c.proposalId],
  ]) {
    const item = raw.consensusHistory.get(seq);
    assert.equal(item.proposalId, proposalId);
    assert.equal(item.parentConsensusId, parentConsensusId);
    assert.equal(
      item.cid,
      seq === d.currentConsensusId ? c.artifactCid : a.artifactCid,
    );
  }
  const snapshot = writeSnapshot(ledgerDir, raw);
  const checkpoint = JSON.parse(await readFile(snapshot, "utf8"));
  delete checkpoint.consensusHistory;
  await writeFile(snapshot, JSON.stringify(checkpoint));
  assert.deepEqual(
    loadLedgerState(ledgerDir)._raw.consensusHistory,
    raw.consensusHistory,
  );
  await configureTower({ ledgerDir, taskId, skip: ["second"] });
  await insertStage({
    ledgerDir,
    taskId,
    beforeStageId: "work",
    stageSpec: spec("inserted"),
  });
  await propose("inserted", second);
  const structural = (await next()).comparisons;
  assert.deepEqual(
    structural.map(({ sourceStageId, old, new: right }) => [
      sourceStageId,
      Boolean(old),
      Boolean(right),
    ]),
    [
      ["first", true, true],
      ["second", true, false],
      ["inserted", false, true],
    ],
  );
});

test("diff subprocess faults safely degrade, but missing required inputs block dispatch (AC5-03/04)", async (t) => {
  const { root, ledgerDir, tree } = await fixture(t);
  const { fault } = await observeIpab(t, root);
  const publish = async (id) =>
    (
      await defineRole({
        ledgerDir,
        id,
        fromDir: await tree(id, { "index.md": id }),
      })
    ).cid;
  const left = await publish("left");
  const right = await publish("right");
  const missing = await computeDirectoryCid(
    await tree("missing", { "index.md": "Never published" }),
  );
  const plain = await tree("plain", { "pack.json": "{}" });
  const plainCid = await computeDirectoryCid(plain);
  const compare = async (oldCid, newCid) => {
    const comparison = {
      status: "preview",
      old: { cid: oldCid },
      new: { cid: newCid },
      command: "replay",
    };
    await executeComparisons(ledgerDir, [{ comparisons: [comparison] }]);
    assert.equal(comparison.status, "unavailable");
    assert.equal(comparison.old.cid, oldCid);
    assert.equal(comparison.new.cid, newCid);
    assert.equal(comparison.command, "replay");
    assert.ok(comparison.diagnostic.length < 4096);
    assert.doesNotMatch(comparison.diagnostic, /private-token/);
    return comparison.diagnostic;
  };
  assert.match(await compare(missing, missing), /^old:/);
  assert.match(await compare(left, missing), /^new:/);
  if (process.env.SM_TEST_CIDS) {
    const { command, prefix } = ipabInvocation();
    await promisify(execFile)(command, [
      ...prefix,
      "fs",
      "set",
      `/silvermoon/objects/${plainCid}`,
      plain,
      "--json",
    ]);
    assert.match(await compare(plainCid, plainCid), /^diff: BUNDLE_DIFF_/);
  }
  for (const [mode, code] of [
    ["unsupported", "EXIT_2"],
    ["malformed", "INVALID_RESPONSE"],
    ["output", "OUTPUT_LIMIT"],
    ["error", "BUNDLE_DIFF_NOT_FOUND"],
    ...(process.env.SM_TEST_CIDS ? [["timeout", "TIMEOUT"]] : []),
  ]) {
    await fault(mode);
    assert.equal(await compare(left, right), `diff: ${code}`);
  }
  await fault("");
  await setRoleModel({
    ledgerDir,
    role: "left",
    harness: "copilot",
    model: "test",
  });
  const { id: taskId } = await createTask({
    ledgerDir,
    title: "Required upstream input",
    activate: true,
    towerJson: {
      stages: ["input", "work"].map((id) => ({
        id,
        deliverable: id,
        proposer: "left",
        approvers: [],
      })),
    },
  });
  const { artifactCid } = await proposeStage({
    ledgerDir,
    role: "left",
    taskId,
    stageId: "input",
    fromDir: await tree("required input", { "index.md": "Required content" }),
  });
  await fault("missing-get");
  await assert.rejects(
    computeNextAction(loadLedgerState(ledgerDir), {
      ledgerDir,
      adapter: "copilot",
    }),
    (error) =>
      error.code === "OBJECT_NOT_FOUND" && error.message.includes(artifactCid),
  );
});

test("a running worker can first read its current Role and Wiki after both views advance (AC6-02)", async (t) => {
  const { root, ledgerDir, tree } = await fixture(t);
  const publish = async (version) =>
    defineRole({
      ledgerDir,
      id: "dev",
      fromDir: await tree(`role-${version}`, {
        "index.md": `Role ${version}`,
        [`skills/skill-${version}/SKILL.md`]: `---\nname: skill-${version}\ndescription: Check ${version}.\n---\nPRIVATE_${version}`,
        [`skills/skill-${version}/refs/note.md`]: `Reference ${version}`,
      }),
    });
  await publish("one");
  await setRoleModel({
    ledgerDir,
    role: "dev",
    harness: "copilot",
    model: "test",
  });
  const wiki = await updateWiki({
    ledgerDir,
    expectedCid: loadLedgerState(ledgerDir).wiki.cid,
    fromDir: await tree("wiki-one", { "index.md": "Wiki one" }),
  });
  await createTask({
    ledgerDir,
    title: "Late read",
    activate: true,
    towerJson: {
      stages: [
        { id: "work", deliverable: "work", proposer: "dev", approvers: [] },
      ],
    },
  });
  const homeDir = join(root, "home");
  const storage = resolveStorage({ ledgerOption: ledgerDir, homeDir });
  const next = async () =>
    (
      await computeNextAction(loadLedgerState(ledgerDir), {
        ledgerDir,
        adapter: "copilot",
        storage,
      })
    ).parallelizable[0];
  const packet = await next();
  const ready = join(root, "worker ready");
  const go = join(root, "read now");
  const script = join(root, "read after publication.mjs");
  const core = pathToFileURL(
    join(import.meta.dirname, "..", "lib", "core.mjs"),
  ).href;
  await writeFile(
    script,
    `
    import assert from "node:assert/strict";
    import { existsSync, readFileSync, writeFileSync } from "node:fs";
    import { dirname, join } from "node:path";
    import { setTimeout } from "node:timers/promises";
    import { composeDispatchPrompt, discoverRoleSkills } from ${JSON.stringify(core)};
    const pkt = JSON.parse(readFileSync(0, "utf8"));
    const version = process.argv[2];
    if (version === "one") {
      writeFileSync(${JSON.stringify(ready)}, "");
      for (let i = 0; i < 300 && !existsSync(${JSON.stringify(go)}); i++) await setTimeout(100);
      assert.ok(existsSync(${JSON.stringify(go)}));
    }
    const [skill] = discoverRoleSkills(pkt).entries;
    const prompt = composeDispatchPrompt(pkt);
    assert.equal(skill.name, "skill-" + version);
    assert.ok(prompt.includes(skill.path));
    assert.ok(!prompt.includes("PRIVATE_"));
    assert.match(readFileSync(skill.path, "utf8"), new RegExp("PRIVATE_" + version));
    assert.equal(readFileSync(join(dirname(skill.path), "refs", "note.md"), "utf8"), "Reference " + version);
    assert.equal(readFileSync(pkt.roleObjectPath, "utf8"), "Role " + version);
    assert.equal(readFileSync(join(pkt.wikiPath, "index.md"), "utf8"), "Wiki " + version);
  `,
  );
  const run = (pkt, version) =>
    startDispatch(
      { executable: process.execPath, args: [script, version] },
      pkt,
      storage,
    );
  const first = run(packet, "one");
  try {
    for (let attempt = 0; attempt < 150 && !existsSync(ready); attempt++) {
      await setTimeout(50);
    }
    assert.ok(existsSync(ready));
    await publish("two");
    await updateWiki({
      ledgerDir,
      expectedCid: wiki.cid,
      fromDir: await tree("wiki-two", { "index.md": "Wiki two" }),
    });
    const second = await run(await next(), "two");
    assert.equal(second.status, 0, second.stderr);
  } finally {
    await writeFile(go, "");
    const result = await first;
    assert.equal(result.status, 0, result.stderr);
  }
});

test("preview expiry permits LRU eviction but live leases pin the cache (AC6-04)", async (t) => {
  const { ledgerDir, tree } = await fixture(t);
  const wiki = loadLedgerState(ledgerDir).wiki.cid;
  const role = await defineRole({
    ledgerDir,
    id: "dev",
    fromDir: await tree("dev", { "index.md": "Dev" }),
  });
  await setRoleModel({
    ledgerDir,
    role: "dev",
    harness: "copilot",
    model: "test",
  });
  await createTask({
    ledgerDir,
    title: "Cache leases",
    activate: true,
    towerJson: {
      stages: [
        { id: "work", deliverable: "work", proposer: "dev", approvers: [] },
      ],
    },
  });
  const {
    parallelizable: [pkt],
  } = await computeNextAction(loadLedgerState(ledgerDir), {
    ledgerDir,
    adapter: "copilot",
  });
  assert.ok(Date.parse(pkt.objectPathsExpireAt) > Date.now());
  assert.equal(await computeDirectoryCid(pkt.wikiPath), wiki);
  const draft = await prepareWikiDraft({ ledgerDir });
  await writeFile(join(draft.draftDir, "index.md"), "Editable draft");
  assert.equal(await computeDirectoryCid(pkt.wikiPath), wiki);
  const cache = getObjectCacheRoot(ledgerDir);
  const old = new Date(Date.now() - OBJECT_PREVIEW_TTL_MS - 60_000);
  const cids = Array.from(
    { length: 126 },
    (_, i) =>
      `bafybei${"a".repeat(48)}${i
        .toString(32)
        .padStart(3, "0")
        .replace(
          /[0-9a-v]/g,
          (c) => "abcdefghijklmnopqrstuvwxyz234567"[parseInt(c, 32)],
        )}a`,
  );
  for (const [i, cid] of cids.entries()) {
    const dir = join(cache, cid);
    await mkdir(dir);
    const used = join(cache, `.used-${cid}`);
    await writeFile(used, "");
    const at = new Date(old.getTime() + i * 1000);
    await utimes(used, at, at);
  }
  const other = await defineRole({
    ledgerDir,
    id: "other",
    fromDir: await tree("other", { "index.md": "Other" }),
  });
  const release = leaseDispatchObjects(
    {
      ...pkt,
      attachmentPaths: cids.map((sourceCid) => ({ sourceCid })),
    },
    process.pid,
  );
  try {
    await assert.rejects(resolveObject(ledgerDir, other.cid), {
      code: "OBJECT_CACHE_FULL",
    });
    assert.equal(await computeDirectoryCid(join(cache, role.cid)), role.cid);
  } finally {
    release();
  }
  assert.equal(
    await computeDirectoryCid(await resolveObject(ledgerDir, other.cid)),
    other.cid,
  );
  assert.equal(existsSync(join(cache, cids[0])), false);
  assert.equal(existsSync(join(cache, cids[1])), true);
});

test("historical cache rejects writes, re-fetches tampered bytes, and converges across processes (AC6-03)", async (t) => {
  const { root, ledgerDir, tree } = await fixture(t);
  const { calls } = await observeIpab(t, root);
  const publish = async (version) =>
    defineRole({
      ledgerDir,
      id: "dev",
      fromDir: await tree(`role ${version}`, {
        "index.md": `Role ${version}`,
        "skills/check/SKILL.md": "---\nname: check\ndescription: Check.\n---\n",
      }),
    });
  const { cid } = await publish("one");
  await publish("two");
  const core = pathToFileURL(bundledCore).href;
  const script = join(root, "checkout.mjs");
  await writeFile(
    script,
    `
    import assert from "node:assert/strict";
    import { readFile } from "node:fs/promises";
    import { join } from "node:path";
    import { computeDirectoryCid, resolveObject } from ${JSON.stringify(core)};
    const [ledger, cid] = process.argv.slice(2);
    const path = await resolveObject(ledger, cid, { fresh: true });
    assert.equal(await computeDirectoryCid(path), cid);
    assert.equal(await readFile(join(path, "index.md"), "utf8"), "Role one");
    console.log(path);
  `,
  );
  const before = (await calls()).length;
  const checkout = () =>
    runFile(process.execPath, [script, ledgerDir, cid], { timeout: 45000 });
  const pair = await Promise.all([checkout(), checkout()]);
  const cached = pair[0].stdout.trim();
  assert.equal(pair[1].stdout.trim(), cached);
  assert.equal(cached, join(getObjectCacheRoot(ledgerDir), cid));
  const getCalls = async () =>
    (await calls())
      .slice(before)
      .filter(
        ([family, op, ref]) =>
          family === "fs" && op === "get" && ref === `ipfs://${cid}`,
      ).length;
  assert.equal(await getCalls(), 2);
  assert.ok(
    (await readdir(getObjectCacheRoot(ledgerDir))).every(
      (name) => !name.startsWith(".get-"),
    ),
  );
  const index = join(cached, "index.md");
  if (process.platform !== "win32") {
    const nested = join(cached, "skills", "check");
    const skill = join(nested, "SKILL.md");
    assert.equal((await stat(cached)).mode & 0o777, 0o500);
    assert.equal((await stat(nested)).mode & 0o777, 0o500);
    assert.equal((await stat(skill)).mode & 0o777, 0o400);
    await assert.rejects(writeFile(join(nested, "injected.md"), "new"), {
      code: "EACCES",
    });
    await assert.rejects(rm(skill), { code: "EACCES" });
  }
  await assert.rejects(writeFile(index, "unauthorized"));
  if (process.platform === "win32") {
    const systemTool = (exe) => join(process.env.SystemRoot, "System32", exe);
    const { stdout } = await runFile(systemTool("whoami.exe"), [
      "/user",
      "/fo",
      "csv",
      "/nh",
    ]);
    const sid = /\bS-1-(?:\d+-)+\d+\b/.exec(stdout)[0];
    await runFile(systemTool("icacls.exe"), [cached, "/remove:d", `*${sid}`]);
  } else {
    await chmod(index, 0o600);
  }
  await writeFile(index, "tampered");
  assert.equal(await resolveObject(ledgerDir, cid), cached);
  assert.equal(await getCalls(), 3);
  assert.equal(await computeDirectoryCid(cached), cid);
  assert.equal(await readFile(index, "utf8"), "Role one");
  await assert.rejects(writeFile(index, "unauthorized"));
});

test(
  "POSIX cache rolls back partial read-only protection and can retry",
  {
    skip: process.platform === "win32",
  },
  async (t) => {
    const { ledgerDir, tree } = await fixture(t);
    const { cid } = await defineRole({
      ledgerDir,
      id: "dev",
      fromDir: await tree("role", {
        "index.md": "Dev",
        "nested/reference.md": "Reference",
      }),
    });
    const root = getObjectCacheRoot(ledgerDir);
    const cached = join(root, cid);
    const chmodSync = fs.chmodSync;
    const failure = new Error("Injected cache protection failure");
    fs.chmodSync = (path, mode) => {
      if (path === cached && mode === 0o500) {
        assert.equal(fs.statSync(join(cached, "nested")).mode & 0o777, 0o500);
        throw failure;
      }
      return chmodSync(path, mode);
    };
    syncBuiltinESMExports();
    try {
      await assert.rejects(
        resolveObject(ledgerDir, cid),
        (error) => error === failure,
      );
    } finally {
      fs.chmodSync = chmodSync;
      syncBuiltinESMExports();
    }
    assert.deepEqual(await readdir(root), []);
    assert.equal(await resolveObject(ledgerDir, cid), cached);
    assert.equal((await stat(cached)).mode & 0o777, 0o500);
  },
);

test("ordinary and fresh cache hits fail closed after protection and rollback both fail (AC6-03)", async (t) => {
  const { ledgerDir, tree } = await fixture(t);
  for (const fresh of [false, true]) {
    const { cid } = await defineRole({
      ledgerDir,
      id: "dev",
      fromDir: await tree(`role ${fresh}`, { "index.md": `Dev ${fresh}` }),
    });
    const cached = join(getObjectCacheRoot(ledgerDir), cid);
    const failure = new Error("Injected cache permission failure");
    const attempts = [];
    const { execFileSync } = childProcess;
    const { chmodSync } = fs;
    if (process.platform === "win32") {
      childProcess.execFileSync = (file, args, options) => {
        if (basename(file) === "icacls.exe" && args[0] === cached) {
          attempts.push(args[1] === "/deny" ? "protect" : "rollback");
          throw failure;
        }
        return execFileSync(file, args, options);
      };
    } else {
      fs.chmodSync = (path, mode) => {
        if (path === cached && (mode === 0o500 || mode === 0o700)) {
          attempts.push(mode === 0o500 ? "protect" : "rollback");
          throw failure;
        }
        return chmodSync(path, mode);
      };
    }
    syncBuiltinESMExports();
    try {
      await assert.rejects(resolveObject(ledgerDir, cid));
      assert.deepEqual(attempts, ["protect", "rollback"]);
      assert.equal(
        await readFile(join(cached, "index.md"), "utf8"),
        `Dev ${fresh}`,
      );
      await assert.rejects(resolveObject(ledgerDir, cid, { fresh }), failure);
      assert.deepEqual(attempts, ["protect", "rollback", "protect"]);
    } finally {
      childProcess.execFileSync = execFileSync;
      fs.chmodSync = chmodSync;
      syncBuiltinESMExports();
    }
    assert.equal(await resolveObject(ledgerDir, cid, { fresh }), cached);
    await assert.rejects(writeFile(join(cached, "index.md"), "unauthorized"));
    assert.equal(await computeDirectoryCid(cached), cid);
  }
});

test("resolves historical Role and Wiki bindings after both current views have changed (AC6-01/05/06)", async (t) => {
  const { root, ledgerDir, tree } = await fixture(t);
  const { calls } = await observeIpab(t, root);
  const wiki1 = loadLedgerState(ledgerDir).wiki.cid;
  const publish = async (version) =>
    defineRole({
      ledgerDir,
      id: "dev",
      fromDir: await tree(`role ${version}`, {
        "index.md": `Role ${version}`,
        "skills/check/SKILL.md": `---\nname: check\ndescription: Check ${version}.\n---\nPRIVATE ${version}`,
        "skills/check/reference.txt": `Reference ${version}`,
      }),
    });
  const role1 = await publish("one");
  await setRoleModel({
    ledgerDir,
    role: "dev",
    harness: "copilot",
    model: "test",
  });
  const { id: taskId } = await createTask({
    ledgerDir,
    title: "Historical worker",
    activate: true,
    towerJson: {
      stages: [
        { id: "work", deliverable: "work", proposer: "dev", approvers: [] },
      ],
    },
  });
  const role2 = await publish("two");
  const wiki2 = await updateWiki({
    ledgerDir,
    expectedCid: wiki1,
    fromDir: await tree("new wiki", { "index.md": "Wiki two" }),
  });
  const state = loadLedgerState(ledgerDir);
  const storage = resolveStorage({
    ledgerOption: ledgerDir,
    homeDir: join(root, "home"),
  });
  const before = (await calls()).length;
  const {
    parallelizable: [latest],
  } = await computeNextAction(state, {
    ledgerDir,
    storage,
    adapter: "copilot",
  });
  assert.equal(latest.roleCid, role2.cid);
  assert.equal(latest.wikiCid, wiki2.cid);
  assert.equal(
    (await calls())
      .slice(before)
      .some(([family, op]) => family === "fs" && op === "get"),
    false,
  );
  const cache = getObjectCacheRoot(ledgerDir);
  assert.equal(existsSync(join(cache, role1.cid)), false);
  assert.equal(existsSync(join(cache, wiki1)), false);
  const {
    parallelizable: [old],
  } = await computeNextAction(state, {
    ledgerDir,
    storage,
    adapter: "copilot",
    bindingOverrides: {
      roleCid: role1.cid,
      wikiCid: wiki1,
    },
  });
  const fetched = (await calls())
    .slice(before)
    .filter(([family, op]) => family === "fs" && op === "get");
  for (const cid of [role1.cid, wiki1])
    assert.ok(fetched.some(([, , ref]) => ref === `ipfs://${cid}`));
  const absentRole = await computeDirectoryCid(
    await tree("never published", { "index.md": "missing" }),
  );
  await assert.rejects(
    computeNextAction(state, {
      ledgerDir,
      storage,
      adapter: "copilot",
      bindingOverrides: { roleCid: absentRole },
    }),
    /IPAB|Checkout/,
  );
  assert.equal(await readFile(latest.roleObjectPath, "utf8"), "Role two");
  assert.equal(await readFile(old.roleObjectPath, "utf8"), "Role one");
  assert.equal(
    await readFile(
      join(old.roleObjectPath, "..", "skills", "check", "reference.txt"),
      "utf8",
    ),
    "Reference one",
  );
  assert.match(
    await readFile(join(old.wikiPath, "index.md"), "utf8"),
    /Initial wiki/,
  );
  assert.equal(
    await readFile(join(latest.wikiPath, "index.md"), "utf8"),
    "Wiki two",
  );
  const adapter = join(root, "read bound worker.mjs");
  const corePath = pathToFileURL(
    join(import.meta.dirname, "..", "lib", "core.mjs"),
  ).href;
  await writeFile(
    adapter,
    `
    import assert from "node:assert/strict";
    import { spawnSync } from "node:child_process";
    import { readFileSync, writeFileSync } from "node:fs";
    import { dirname, join } from "node:path";
    import { composeDispatchPrompt, discoverRoleSkills, getObjectCacheRoot } from ${JSON.stringify(corePath)};
    const pkt = JSON.parse(process.env.SM_BOUND_PKT);
    const [skill] = discoverRoleSkills(pkt).entries;
    const prompt = readFileSync(0, "utf8");
    assert.ok(prompt.trim() === composeDispatchPrompt(pkt).trim());
    assert.ok(prompt.includes(skill.path));
    assert.ok(!prompt.includes("PRIVATE"));
    const version = skill.description.match(/Check (\\w+)\\./)[1];
    assert.equal(readFileSync(join(dirname(skill.path), "reference.txt"), "utf8"), "Reference " + version);
    assert.throws(() => writeFileSync(skill.path, "unsafe write"));
    assert.ok(readFileSync(join(pkt.wikiPath, "index.md"), "utf8").includes(version === "one" ? "Initial wiki" : "Wiki two"));
    assert.ok(readFileSync(join(getObjectCacheRoot(pkt.ledgerDir), ".lease-" + pkt.dispatchId), "utf8").includes(pkt.roleCid));
    const worker = (...args) => spawnSync(process.execPath, [pkt.cliPath, "worker", "--as", pkt.role, "--ledger", pkt.ledgerDir, ...args], { encoding: "utf8" });
    const first = worker("prepare-draft", "--task", pkt.taskId, "--stage", pkt.stageId, "--json");
    assert.equal(first.status, 0, first.stderr);
    const draft = JSON.parse(first.stdout).deliverableDir;
    writeFileSync(join(draft, "index.md"), "# Worker " + version);
    const submit = worker("propose-stage", "--task", pkt.taskId, "--stage", pkt.stageId, "--from", draft, "--json");
    console.log(JSON.stringify({ version, status: submit.status, diagnostic: submit.stderr }));
  `,
  );
  await shimCopilot(root, adapter);
  const path = process.env.PATH;
  t.after(() => {
    process.env.PATH = path;
    delete process.env.SM_BOUND_PKT;
  });
  for (const [packet, version] of [
    [old, "one"],
    [latest, "two"],
  ]) {
    process.env.SM_BOUND_PKT = JSON.stringify(packet);
    const result = await withRegisteredDispatch(
      ledgerDir,
      packet,
      async (pre) => {
        process.env.PATH = root;
        try {
          return await startDispatch(copilotAdapter, packet, storage, pre);
        } finally {
          process.env.PATH = path;
        }
      },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.ifError(result.error);
    const reply = JSON.parse(result.stdout);
    assert.equal(reply.version, version);
    assert.equal(existsSync(join(cache, `.lease-${packet.dispatchId}`)), false);
    if (version === "one") {
      assert.notEqual(reply.status, 0);
      assert.match(reply.diagnostic, /STALE_DISPATCH.*roleCid/s);
    } else {
      assert.equal(reply.status, 0, reply.diagnostic);
      assert.equal(
        loadLedgerState(ledgerDir).tasks.get(taskId).status,
        "completed",
      );
      const event = readEvents(ledgerDir).find(
        ({ type }) => type === "stage.proposed",
      );
      assert.equal(event.payload.dispatchId, packet.dispatchId);
    }
  }
});

test("a committed view rename failure is repaired from its CID without submitting twice", async (t) => {
  const { ledgerDir, tree } = await fixture(t);
  const destination = join(ledgerDir, "roles", "dev");
  await defineRole({
    ledgerDir,
    id: "dev",
    fromDir: await tree("initial", { "index.md": "First role" }),
  });

  const updated = await tree("updated", { "index.md": "Replacement role" });
  const rename = fs.renameSync;
  let committed;
  fs.renameSync = (source, target) => {
    if (basename(source) === "next" && target === destination)
      throw Object.assign(new Error("Injected projection rename failure"), {
        code: "EPERM",
      });
    return rename(source, target);
  };
  syncBuiltinESMExports();
  try {
    await assert.rejects(
      defineRole({ ledgerDir, id: "dev", fromDir: updated }),
      (error) => {
        assert.equal(error.code, "OBJECT_VIEW_PENDING");
        assert.equal(error.details.committed, true);
        committed = error.details;
        return true;
      },
    );
  } finally {
    fs.renameSync = rename;
    syncBuiltinESMExports();
  }
  const before = readEvents(ledgerDir);
  assert.equal(before.at(-1).seq, committed.seq);
  assert.equal(
    await readFile(join(destination, "index.md"), "utf8"),
    "First role",
  );
  await repairObjectViews(ledgerDir);
  assert.equal(await computeDirectoryCid(destination), committed.cids[0]);
  assert.deepEqual(readEvents(ledgerDir), before);
});

test("import, binding and readback failures leave events and views unchanged; recovery retries", async (t) => {
  const { root, ledgerDir, tree } = await fixture(t);
  const v1 = await defineRole({
    ledgerDir,
    id: "dev",
    fromDir: await tree("good", { "index.md": "good" }),
  });
  const before = await readFile(join(ledgerDir, "events", "current.jsonl"));
  const entry = process.env.IPAB_CLI_ENTRY;
  for (const [family, operation] of [
    ["bundle", "import"],
    ["fs", "set"],
    ["fs", "get"],
  ]) {
    const source = await tree(`${family} ${operation}`, {
      "index.md": `Fault: ${family} ${operation}`,
    });
    const wrapper = join(root, `fault ${family} ${operation}.mjs`);
    await writeFile(
      wrapper,
      `
      import { spawnSync } from "node:child_process";
      const args = process.argv.slice(2);
      if (args[2] === ${JSON.stringify(family)} && args[3] === ${JSON.stringify(operation)}) {
        console.log(JSON.stringify({ error: { code: "INJECTED_IPAB_FAILURE" } }));
        process.exitCode = 1;
      } else {
        const result = spawnSync(process.execPath, [${JSON.stringify(entry)}, ...args], { stdio: "inherit" });
        process.exitCode = result.status ?? 1;
      }
    `,
    );
    process.env.IPAB_CLI_ENTRY = wrapper;
    try {
      await assert.rejects(
        defineRole({ ledgerDir, id: "dev", fromDir: source }),
        (error) => error.code === "IPAB_OPERATION_FAILED",
      );
    } finally {
      process.env.IPAB_CLI_ENTRY = entry;
    }
    assert.deepEqual(
      await readFile(join(ledgerDir, "events", "current.jsonl")),
      before,
    );
    assert.equal(
      await computeDirectoryCid(join(ledgerDir, "roles", "dev")),
      v1.cid,
    );
  }
  const recovery = await defineRole({
    ledgerDir,
    id: "dev",
    fromDir: join(root, "fs get"),
  });
  assert.notEqual(recovery.cid, v1.cid);
  assert.equal(
    await computeDirectoryCid(join(ledgerDir, "roles", "dev")),
    recovery.cid,
  );
});
