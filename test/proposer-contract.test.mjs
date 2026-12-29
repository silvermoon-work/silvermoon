import assert from "node:assert/strict";
import {
  cp,
  link,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import "./fixtures/ipab-setup.mjs";
import { collectObjectReferences } from "../src/archive-ledger.mjs";
import { computeDirectoryCid } from "../src/cid.mjs";
import { getLatestSeq, loadLedgerState, readEvents } from "../src/events.mjs";
import {
  activateTask,
  configureTower,
  createTask,
  exportPreset,
  importPreset,
  initProject,
  insertStage,
  updateStage,
} from "../src/operations.mjs";
import {
  loadProposerBundle,
  normalizeMechanicalProposer,
  readProposerBundle,
  resolveProposerParameters,
} from "../src/proposer-contract.mjs";

const skillRoot = join(import.meta.dirname, "..");
const preset = "software-dev-mechanical";
const template = "mechanical-landing";
const bundleDir = join(skillRoot, "presets", preset, "proposers", "landing");
const cid = "bafybeig5rzpfsbjqcoy72tbgbmadzxatj5cpe5rsej7c5scnvmvxzpfejy";
const instance = {
  cid,
  bind: {
    remote: { param: "/repo" },
    branch: { const: "main" },
    candidate: { input: "implementation" },
  },
};

async function scratch(t) {
  const parent = join(skillRoot, ".test-tmp");
  await mkdir(parent, { recursive: true });
  const dir = await mkdtemp(join(parent, "proposer-contract-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test("Proposer Bundles require the exact CID, closed files and fixed data contract", async (t) => {
  const root = await scratch(t);
  const copy = join(root, "bundle");
  const file = join(copy, "proposer.json");
  await cp(bundleDir, copy, { recursive: true });
  const bundle = await readProposerBundle(copy, cid);
  const metadataPath = join(copy, ".bundle.yaml");
  const metadata = await readFile(metadataPath);

  const changed = { ...bundle, operation: "release/v1" };
  await writeFile(file, JSON.stringify(changed));
  await assert.rejects(readProposerBundle(copy, cid), {
    code: "PROPOSER_BUNDLE_CID",
  });
  await assert.rejects(
    readProposerBundle(copy, await computeDirectoryCid(copy)),
    { code: "PROPOSER_BUNDLE_CONTRACT" },
  );
  await writeFile(
    file,
    JSON.stringify(bundle).replace('"abi":', '"abi":1,"abi":'),
  );
  await assert.rejects(
    readProposerBundle(copy, await computeDirectoryCid(copy)),
    { code: "CHECK_JSON_KEY" },
  );
  await writeFile(file, Buffer.from([0xff]));
  await assert.rejects(
    readProposerBundle(copy, await computeDirectoryCid(copy)),
    { code: "CHECK_JSON_INVALID" },
  );
  await writeFile(file, JSON.stringify(bundle));
  await writeFile(
    metadataPath,
    "title: bad\nentry: check.json\ntype: .bundle-type.yaml\n",
  );
  await assert.rejects(
    readProposerBundle(copy, await computeDirectoryCid(copy)),
    { code: "PROPOSER_BUNDLE_METADATA" },
  );
  await writeFile(metadataPath, metadata);
  await link(file, join(root, "hardlink"));
  await assert.rejects(readProposerBundle(copy, cid), {
    code: "PROPOSER_BUNDLE_FILES",
  });
  await rm(join(root, "hardlink"));
  await writeFile(join(copy, "extra.js"), "");
  await assert.rejects(readProposerBundle(copy, cid), {
    code: "PROPOSER_BUNDLE_FILES",
  });
});

test("Proposer bindings use owned task parameters or constants, not runtime or argument values", async () => {
  const bundle = await readProposerBundle(bundleDir, cid);
  assert.deepEqual(normalizeMechanicalProposer(instance), instance);
  assert.deepEqual(
    resolveProposerParameters(instance, bundle, { repo: "/allowed" }),
    { remote: "/allowed", branch: "main" },
  );
  assert.throws(
    () =>
      resolveProposerParameters(
        instance,
        bundle,
        Object.create({ repo: "/inherited" }),
      ),
    { code: "CHECK_POINTER" },
  );
  assert.throws(
    () => resolveProposerParameters(instance, bundle, { repo: 4 }),
    { code: "CHECK_PARAMS_INVALID" },
  );
  for (const bad of [
    { remote: { param: "/__proto__" } },
    { remote: { runtime: "taskId" } },
    { branch: { arg: "name" } },
    { branch: { const: "main", param: "/branch" } },
    { candidate: { input: "../implementation" } },
    { candidate: { input: "implementation", path: "other.json" } },
  ])
    assert.throws(
      () =>
        normalizeMechanicalProposer({
          ...instance,
          bind: { ...instance.bind, ...bad },
        }),
      { code: "PROPOSER_BIND_INVALID" },
    );
  assert.throws(() => normalizeMechanicalProposer(null), {
    code: "PROPOSER_BIND_INVALID",
  });
});

test("mechanical landing add-on binds the nearest enabled predecessor and survives export and history", async (t) => {
  const root = await scratch(t);
  const ledgerDir = join(root, "source");
  const params = { repo: "/allowed", primaryBranch: "main" };
  await initProject({ ledgerDir, slug: "source", goal: "Mechanical contract" });
  await importPreset({ ledgerDir, presetRef: "software-dev", skillRoot });
  assert.equal(
    readEvents(ledgerDir).some(({ type }) => type === "mechanical.enabled"),
    false,
  );
  await importPreset({ ledgerDir, presetRef: preset, skillRoot });
  assert.equal((await loadProposerBundle(cid)).operation, "landing/v1");
  const { id: taskId } = await createTask({
    ledgerDir,
    title: "Opted in",
    templateId: template,
    workspace: { mode: "none" },
    params,
  });
  await activateTask({ ledgerDir, taskId });
  const getLanding = () =>
    loadLedgerState(ledgerDir)
      .tasks.get(taskId)
      .tower.stages.find(({ stageId }) => stageId === "landing");
  const initial = getLanding();
  assert.equal(initial.mechanicalProposer.cid, cid);
  const seq = getLatestSeq(ledgerDir);
  await updateStage({ ledgerDir, taskId, stageId: "landing", patch: {} });
  await assert.rejects(
    configureTower({ ledgerDir, taskId, skip: ["implementation"] }),
    { code: "PROPOSER_BIND_PREDECESSOR" },
  );
  await assert.rejects(
    insertStage({
      ledgerDir,
      taskId,
      beforeStageId: "landing",
      stageSpec: { id: "intervening", proposer: "dev" },
    }),
    { code: "PROPOSER_BIND_PREDECESSOR" },
  );
  await assert.rejects(
    updateStage({
      ledgerDir,
      taskId,
      stageId: "landing",
      patch: { mechanicalProposer: instance },
    }),
    { code: "PROPOSER_CHECK_TARGET_MISMATCH" },
  );
  assert.equal(getLatestSeq(ledgerDir), seq);
  await updateStage({
    ledgerDir,
    taskId,
    stageId: "landing",
    patch: { mechanicalProposer: null },
  });
  assert.equal(Object.hasOwn(getLanding(), "mechanicalProposer"), false);
  assert.equal(getLanding().contractRevision, initial.contractRevision + 1);
  const removedSeq = getLatestSeq(ledgerDir);
  await updateStage({
    ledgerDir,
    taskId,
    stageId: "landing",
    patch: { mechanicalProposer: null },
  });
  assert.equal(getLatestSeq(ledgerDir), removedSeq);
  assert.equal(
    collectObjectReferences(readEvents(ledgerDir)).get(cid).proposer,
    true,
  );

  const outDir = join(root, "preset");
  await exportPreset({ ledgerDir, outputDir: outDir });
  const manifest = JSON.parse(
    await readFile(join(outDir, "pack.json"), "utf8"),
  );
  assert.deepEqual(manifest.proposers, { [cid]: cid });
  assert.deepEqual(
    await readProposerBundle(join(outDir, "proposers", cid), cid),
    await loadProposerBundle(cid),
  );
  const target = join(root, "target");
  await initProject({
    ledgerDir: target,
    slug: "target",
    goal: "Imported contract",
  });
  await importPreset({ ledgerDir: target, presetRef: outDir });
  assert.equal(
    loadLedgerState(target).templates.get(template).towerSpec.stages[1]
      .mechanicalProposer.cid,
    cid,
  );
});
