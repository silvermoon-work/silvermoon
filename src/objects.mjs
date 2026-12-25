import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { join, resolve } from "node:path";
import {
  cleanupStagingAfterError,
  renameWithRetrySync,
} from "./atomic-write.mjs";
import { computeDirectoryCid } from "./cid.mjs";

export const OBJECTS_DIRNAME = "objects";

const SAFE_CID_RE = /^[a-zA-Z0-9_-]+$/;

export function getObjectsDir(ledgerDir) {
  return join(ledgerDir, OBJECTS_DIRNAME);
}

export function assertSafeCid(cid) {
  const val = String(cid || "").trim();
  if (!val || !SAFE_CID_RE.test(val) || val === "." || val === "..") {
    throw new Error(`Invalid object CID: "${cid}"`);
  }
  return val;
}

export function copyDirSync(srcDir, destDir) {
  mkdirSync(destDir, { recursive: true });
  const entries = readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === ".git" || entry.name === ".DS_Store") continue;
    const srcPath = join(srcDir, entry.name);
    const destPath = join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirSync(srcPath, destPath);
    } else if (entry.isFile()) {
      copyFileSync(srcPath, destPath);
    }
  }
}

export function syncWorkingView(srcDir, destDir) {
  const parent = resolve(destDir, "..");
  mkdirSync(parent, { recursive: true });
  if (existsSync(destDir)) {
    rmSync(destDir, { recursive: true, force: true });
  }
  copyDirSync(srcDir, destDir);
}

/**
 * Store a directory immutably under `<ledger>/objects/<cid>/`.
 * Copies the source directory into an isolated staging directory FIRST, computes the CID
 * over the isolated copy, verifies integrity if the target CID already exists, then publishes atomically.
 * Returns `{ cid, objectDir, existed }`.
 */
export async function storeObject(ledgerDir, sourceDir) {
  const absSource = resolve(sourceDir);
  if (!existsSync(absSource) || !statSync(absSource).isDirectory()) {
    throw new Error(`Cannot store non-directory object: ${absSource}`);
  }
  const objectsDir = getObjectsDir(ledgerDir);
  mkdirSync(objectsDir, { recursive: true });

  const tmpDir = mkdtempSync(join(objectsDir, ".tmp-"));

  try {
    // 1. Copy source into isolated staging directory before hashing
    copyDirSync(absSource, tmpDir);
    // 2. Compute CID strictly from the isolated immutable copy
    const cid = await computeDirectoryCid(tmpDir);
    const targetDir = join(objectsDir, cid);

    if (existsSync(targetDir)) {
      const existingCid = await computeDirectoryCid(targetDir);
      if (existingCid !== cid) {
        const err = new Error(
          `Corrupted immutable object at ${targetDir}: expected CID ${cid}, computed ${existingCid}.`,
        );
        err.code = "OBJECT_CORRUPTED";
        throw err;
      }
      rmSync(tmpDir, { recursive: true, force: true });
      return { cid, objectDir: targetDir, existed: true };
    }

    try {
      renameWithRetrySync(tmpDir, targetDir);
      return { cid, objectDir: targetDir, existed: false };
    } catch (err) {
      // Another process may have concurrently published the exact same CID.
      if (existsSync(targetDir)) {
        const existingCid = await computeDirectoryCid(targetDir);
        if (existingCid !== cid) {
          const corruptErr = new Error(
            `Corrupted immutable object at ${targetDir}: expected CID ${cid}, computed ${existingCid}.`,
          );
          corruptErr.code = "OBJECT_CORRUPTED";
          throw corruptErr;
        }
        rmSync(tmpDir, { recursive: true, force: true });
        return { cid, objectDir: targetDir, existed: true };
      }
      throw err;
    }
  } catch (err) {
    cleanupStagingAfterError(tmpDir, err, { recursive: true });
    throw err;
  }
}

/**
 * Resolve an immutable object CID to its directory path under `<ledger>/objects/<cid>/`
 * and verify its content integrity by recomputing its UnixFS CID.
 */
export async function resolveObject(ledgerDir, cid) {
  const safeCid = assertSafeCid(cid);
  const objectDir = join(getObjectsDir(ledgerDir), safeCid);
  if (!existsSync(objectDir) || !statSync(objectDir).isDirectory()) {
    const err = new Error(
      `Immutable object not found in ledger store: ${safeCid} (${objectDir})`,
    );
    err.code = "OBJECT_NOT_FOUND";
    throw err;
  }
  const actualCid = await computeDirectoryCid(objectDir);
  if (actualCid !== safeCid) {
    const err = new Error(
      `Immutable object integrity check failed for ${safeCid}: computed ${actualCid} (${objectDir}).`,
    );
    err.code = "OBJECT_CORRUPTED";
    throw err;
  }
  return objectDir;
}
