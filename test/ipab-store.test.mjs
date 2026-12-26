import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { syncBuiltinESMExports } from "node:module";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import fs, { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import {
  archiveProject,
  computeDirectoryCid,
  computeNextAction,
  createTask,
  defineRole,
  defineTemplate,
  executeComparisons,
  exportPreset,
  importPreset,
  initProject,
  getObjectCacheRoot,
  loadLedgerState,
  migrateObjects,
  OBJECT_INDEX,
  proposeStage,
  readEvents,
  readObjectIndex,
  repairObjectViews,
  rejectStage,
  resolveDispatchBindings,
  resolveObject,
  resolveStorage,
  startDispatch,
  setRoleModel,
  updateStage,
  updateWiki,
  writeBundleManifest,
  writeSnapshot,
} from "../src/core.mjs";
import { ipabInvocation } from "../src/ipab-store.mjs";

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

test("migration retains IPAB-incompatible legacy filenames by original CID, not general fallback", async (t) => {
  const { ledgerDir, tree } = await fixture(t);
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
  const dry = await migrateObjects({ ledgerDir, dryRun: true });
  assert.equal(dry.ok, true);
  assert.equal(dry.retained[0].cid, specialCid);
  assert.deepEqual(readObjectIndex(ledgerDir), null);
  assert.equal(existsSync(join(old, plainCid)), true);
  await assert.rejects(defineRole({ ledgerDir, fromDir: plain, id: "dev" }));
  const remove = fs.rmSync;
  let interrupted;
  fs.rmSync = (path, options) => {
    if (path === join(old, plainCid))
      throw Object.assign(new Error("Injected cleanup failure"), {
        code: "EPERM",
      });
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
  assert.equal(existsSync(join(old, plainCid)), true);
  const migrated = await migrateObjects({ ledgerDir });
  assert.equal(migrated.ok, true);
  assert.deepEqual(
    migrated.retained.map(({ cid, reason }) => [cid, reason]),
    [[specialCid, "IPAB_PATH_INVALID"]],
  );
  assert.equal(await computeDirectoryCid(join(old, specialCid)), specialCid);
  assert.equal(existsSync(join(old, plainCid)), false);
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
    const storage = resolveStorage({ homeDir: join(ledgerDir, "..", "..") });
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

test("rework uses the consumed upstream consensus; re-review compares the exact rejection", async (t) => {
  const { ledgerDir, tree } = await fixture(t);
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

test("resolves historical Role and Wiki bindings after both current views have changed", async (t) => {
  const { root, ledgerDir, tree } = await fixture(t);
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
  const {
    parallelizable: [latest],
  } = await computeNextAction(state, {
    ledgerDir,
    storage,
    adapter: "copilot",
  });
  assert.equal(latest.roleCid, role2.cid);
  assert.equal(latest.wikiCid, wiki2.cid);
  const cache = getObjectCacheRoot(ledgerDir);
  assert.equal(existsSync(join(cache, role1.cid)), false);
  assert.equal(existsSync(join(cache, wiki1)), false);
  const old = await resolveDispatchBindings(
    {
      ...latest,
      dispatchId: `dsp_${randomUUID()}`,
      roleCid: role1.cid,
      wikiCid: wiki1,
    },
    state,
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
    const pkt = JSON.parse(readFileSync(0, "utf8"));
    const [skill] = discoverRoleSkills(pkt).entries;
    const prompt = composeDispatchPrompt(pkt);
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
  const command = { executable: process.execPath, args: [adapter] };
  for (const [packet, version] of [
    [old, "one"],
    [latest, "two"],
  ]) {
    const result = await startDispatch(command, packet, storage);
    assert.equal(result.status, 0, result.stderr);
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
