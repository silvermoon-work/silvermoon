import {
  cpSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  rmdirSync,
} from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { collectObjectReferences } from "./archive-ledger.mjs";
import { pathParts } from "./archive-format.mjs";
import { makeError } from "./errors.mjs";
import { readEvents, withOsMutex } from "./events.mjs";
import {
  checkoutIpabObject,
  inspectIpabRetention,
  inspectObjectTree,
  isObjectCid,
  persistIpabObject,
  verifyIpabRetention,
} from "./ipab-store.mjs";
import { readObjectIndex, writeObjectIndex } from "./object-index.mjs";
import { copyDirSync, getObjectsDir, resolveLocalObject } from "./objects.mjs";
import {
  ledgerIdentity,
  withProjectMaintenance,
} from "./project-maintenance.mjs";
import { inspectRunner, RUNNER_LOCK_FILENAME } from "./runner-status.mjs";

const CLEANUP_DIR = ".silvermoon-migration-cleanup";

function listLegacy(root) {
  const dir = getObjectsDir(root);
  const stat = lstatSync(dir, { throwIfNoEntry: false });
  if (!stat) return [];
  if (!stat.isDirectory())
    throw makeError(
      "OBJECT_TREE_UNSAFE",
      "Legacy objects is not a real directory.",
    );
  return readdirSync(dir);
}

function classifyBundle(dir) {
  const path = join(dir, ".bundle.yaml");
  if (!lstatSync(path, { throwIfNoEntry: false })) return false;
  const manifest = parseYaml(readFileSync(path, "utf8"), { maxAliasCount: 0 });
  if (
    !manifest ||
    typeof manifest.entry !== "string" ||
    !lstatSync(join(dir, ...pathParts(manifest.entry)), {
      throwIfNoEntry: false,
    })?.isFile()
  )
    throw makeError(
      "OBJECT_TREE_UNSAFE",
      "Legacy bundle has an invalid entry.",
    );
  if (
    manifest.type !== undefined &&
    !lstatSync(join(dir, ...pathParts(manifest.type)), {
      throwIfNoEntry: false,
    })?.isFile()
  )
    throw makeError(
      "OBJECT_TREE_UNSAFE",
      "Legacy bundle has an invalid type reference.",
    );
  return (
    typeof manifest.title === "string" && typeof manifest.type === "string"
  );
}

async function inventory(ledger, events) {
  const refs = collectObjectReferences(events);
  const names = listLegacy(ledger);
  const index = readObjectIndex(ledger);
  const cleanup = join(getObjectsDir(ledger), CLEANUP_DIR);
  const hasCleanup = names.includes(CLEANUP_DIR);
  if (hasCleanup && (!index || !lstatSync(cleanup).isDirectory()))
    throw makeError(
      "OBJECT_MIGRATION_FAILED",
      "Unexpected migration cleanup directory.",
    );
  const ids = new Set([
    ...refs.keys(),
    ...names.filter(isObjectCid),
    ...(index?.extra ?? []),
    ...(index?.retained ?? []),
  ]);
  const folders = new Set(names.filter(isObjectCid));
  const pending = new Set(hasCleanup ? readdirSync(cleanup) : []);
  const unknown = names
    .filter((name) => name !== CLEANUP_DIR && !isObjectCid(name))
    .sort();
  const records = [];
  const problems = [];
  for (const cid of pending) {
    if (!ids.has(cid) || folders.has(cid) || index.retained.has(cid))
      problems.push({
        cid,
        code: "OBJECT_CLEANUP_INVALID",
        message: "Unrecognized or conflicting staged cleanup.",
      });
  }
  for (const cid of [...ids].sort()) {
    try {
      if (!isObjectCid(cid))
        throw makeError(
          "OBJECT_CID_INVALID",
          "Expected a canonical UnixFS directory CID.",
        );
      if (folders.has(cid)) {
        const dir = await resolveLocalObject(ledger, cid);
        let bytes = 0;
        const incompatiblePath = inspectObjectTree(dir, {
          onFile: (size) => {
            bytes += size;
          },
        });
        const bundle = classifyBundle(dir);
        for (const path of refs.get(cid)?.assets ?? []) {
          const stat = lstatSync(join(dir, ...pathParts(path)), {
            throwIfNoEntry: false,
          });
          if (!stat?.isFile() && !stat?.isDirectory())
            throw makeError(
              "OBJECT_ASSET_MISSING",
              "Referenced legacy asset is missing.",
            );
        }
        if (index?.retained.has(cid) && !incompatiblePath)
          throw makeError(
            "OBJECT_INDEX_INVALID",
            "Registered exception does not have an incompatible path.",
          );
        records.push({ cid, dir, bundle, incompatiblePath, bytes });
      } else if (index?.retained.has(cid)) {
        throw makeError(
          "OBJECT_NOT_FOUND",
          "Retained incompatible legacy object is missing.",
        );
      } else {
        const staged = pending.has(cid) ? join(cleanup, cid) : null;
        let bytes = 0;
        if (staged) {
          const incompatible = inspectObjectTree(staged, {
            onFile: (size) => {
              bytes += size;
            },
          });
          if (incompatible)
            throw makeError(
              "OBJECT_CLEANUP_INVALID",
              "Staged cleanup contains an incompatible path.",
            );
        }
        records.push({ cid, staged, bytes });
      }
    } catch (error) {
      problems.push({
        cid,
        code: error.code ?? "OBJECT_INVALID",
        message: error.message,
      });
    }
  }
  return { refs, index, records, unknown, problems, cleanup };
}

export async function migrateObjectLayout(
  ledger,
  events,
  { dryRun = false, check = () => {} } = {},
) {
  const { refs, index, records, unknown, problems, cleanup } = await inventory(
    ledger,
    events,
  );
  const retained = records
    .filter(({ incompatiblePath }) => incompatiblePath)
    .map(({ cid, incompatiblePath }) => ({
      cid,
      path: incompatiblePath,
      reason: "IPAB_PATH_INVALID",
    }));
  const result = {
    dryRun,
    migrated: 0,
    objectCount: records.length + problems.length,
    localBytes: records.reduce((sum, { bytes }) => sum + bytes, 0),
    unknown,
    retained,
    problems,
    cleanupPending: [],
  };
  if (dryRun) {
    const bindings = [];
    for (const { cid, dir, incompatiblePath, bytes } of records) {
      if (incompatiblePath) continue;
      try {
        const binding = await inspectIpabRetention(cid);
        bindings.push({ cid, bytes, ...binding });
        if (binding.status === "conflict")
          problems.push({
            cid,
            code: "IPAB_BINDING_CONFLICT",
            actualCid: binding.actualCid,
          });
        else if (binding.status === "unbound" && (!dir || index))
          problems.push({ cid, code: "IPAB_BINDING_MISSING" });
      } catch (error) {
        bindings.push({ cid, bytes, status: "unavailable" });
        problems.push({
          cid,
          code: error.code ?? "OBJECT_INVALID",
          message: error.message,
        });
      }
    }
    return { ...result, bindings, ok: !problems.length };
  }
  if (problems.length)
    throw makeError(
      "OBJECT_MIGRATION_FAILED",
      "Object inventory is invalid; no old copies were removed.",
      result,
    );
  for (const { cid, dir, bundle, incompatiblePath } of records) {
    check();
    if (incompatiblePath) continue;
    if (dir && !index)
      await persistIpabObject(dir, { expectedCid: cid, bundle });
    else await verifyIpabRetention(cid);
  }
  check();
  const extra = records.map(({ cid }) => cid).filter((cid) => !refs.has(cid));
  writeObjectIndex(ledger, { extra, retained: retained.map(({ cid }) => cid) });
  for (const { cid, dir, staged, incompatiblePath } of records) {
    if ((!dir && !staged) || incompatiblePath) continue;
    try {
      check();
      const target = staged ?? join(cleanup, cid);
      if (dir) {
        await resolveLocalObject(ledger, cid);
        mkdirSync(cleanup, { recursive: true, mode: 0o700 });
        // Only verified copies are moved here, leaving retryable partial deletes.
        renameSync(dir, target);
      }
      rmSync(target, { recursive: true });
      result.migrated++;
    } catch (error) {
      result.cleanupPending.push({ cid, code: error.code ?? "IO_ERROR" });
    }
  }
  if (
    lstatSync(cleanup, { throwIfNoEntry: false })?.isDirectory() &&
    readdirSync(cleanup).length === 0
  )
    rmdirSync(cleanup);
  return { ...result, ok: !result.cleanupPending.length };
}

function assertStopped(ledger) {
  if (
    inspectRunner(ledger, { paused: false }).status !== "stopped" ||
    lstatSync(join(ledger, RUNNER_LOCK_FILENAME), { throwIfNoEntry: false })
  )
    throw makeError(
      "RUNNER_UNCERTAIN",
      "Stop the Runner and resolve any stale lease before migrating objects.",
    );
}

export async function migrateObjects({ ledgerDir, dryRun = false }) {
  const id = ledgerIdentity(ledgerDir);
  assertStopped(ledgerDir);
  return withProjectMaintenance(ledgerDir, "migrate-objects", (ledger) =>
    withOsMutex(join(ledger, RUNNER_LOCK_FILENAME), async (verifyMutex) => {
      const check = () => {
        verifyMutex();
        assertStopped(ledger);
        if (ledgerIdentity(ledger) !== id)
          throw makeError(
            "OBJECT_MIGRATION_FAILED",
            "Ledger identity changed during migration.",
          );
      };
      check();
      const events = readEvents(ledger);
      return migrateObjectLayout(ledger, events, { dryRun, check });
    }),
  );
}

export async function exportArchiveObjects(ledger, events, destination) {
  const index = readObjectIndex(ledger);
  if (!index) return;
  const refs = collectObjectReferences(events);
  const cids = new Set([...refs.keys(), ...index.extra, ...index.retained]);
  for (const name of listLegacy(ledger)) {
    if (!isObjectCid(name) && name !== CLEANUP_DIR) {
      cpSync(join(getObjectsDir(ledger), name), join(destination, name), {
        recursive: true,
        force: false,
        errorOnExist: true,
        verbatimSymlinks: true,
      });
    }
  }
  for (const cid of cids) {
    const target = join(destination, cid);
    if (index.retained.has(cid)) {
      const path = await resolveLocalObject(ledger, cid);
      if (!inspectObjectTree(path))
        throw makeError(
          "OBJECT_INDEX_INVALID",
          "Registered exception has no incompatible path.",
        );
      copyDirSync(path, target);
    } else {
      await checkoutIpabObject(cid, target);
    }
  }
}
