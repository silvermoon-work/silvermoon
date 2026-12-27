import { AsyncLocalStorage } from "node:async_hooks";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { computeDirectoryCid } from "./cid.mjs";
import { makeError } from "./errors.mjs";
import {
  assertObjectCid,
  checkoutIpabObject,
  inspectObjectTree,
  ipabInvocation,
  isObjectCid,
  persistIpabObject,
  verifyObjectTree,
} from "./ipab-store.mjs";
import { readObjectIndex } from "./object-index.mjs";
import { withOsMutex } from "./events.mjs";

export const OBJECTS_DIRNAME = "objects";
export const OBJECT_PREVIEW_TTL_MS = 15 * 60_000;
const maxCacheObjects = 128;
const maxCacheBytes = 1024 ** 3;
const snapshots = new AsyncLocalStorage();
const SAFE_CID_RE = /^[a-zA-Z0-9_-]+$/;

export function getObjectsDir(ledgerDir) {
  return join(ledgerDir, OBJECTS_DIRNAME);
}

export function assertSafeCid(cid) {
  const val = String(cid || "").trim();
  if (!val || !SAFE_CID_RE.test(val)) {
    throw new Error(`Invalid object CID: "${cid}"`);
  }
  return val;
}

export function copyDirSync(srcDir, destDir) {
  mkdirSync(destDir, { recursive: true });
  for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === ".DS_Store") continue;
    const srcPath = join(srcDir, entry.name);
    const destPath = join(destDir, entry.name);
    if (entry.isDirectory()) copyDirSync(srcPath, destPath);
    else if (entry.isFile()) {
      copyFileSync(srcPath, destPath);
      const mode = lstatSync(destPath).mode;
      if (!(mode & 0o200)) chmodSync(destPath, mode | 0o200);
    }
  }
}

export function prepareWorkingView(srcDir, destDir) {
  const parent = dirname(destDir);
  mkdirSync(parent, { recursive: true });
  const temp = mkdtempSync(join(parent, ".silvermoon-view-"));
  const previous = join(temp, "previous");
  const next = join(temp, "next");
  try {
    copyDirSync(srcDir, next);
  } catch (error) {
    rmSync(temp, { recursive: true, force: true });
    throw error;
  }
  return {
    scratch: basename(temp),
    install() {
      if (existsSync(destDir)) renameSync(destDir, previous);
      try {
        renameSync(next, destDir);
      } catch (error) {
        if (existsSync(previous)) renameSync(previous, destDir);
        throw error;
      }
    },
    dispose() {
      rmSync(temp, { recursive: true, force: true });
    },
  };
}

export function syncWorkingView(srcDir, destDir) {
  const view = prepareWorkingView(srcDir, destDir);
  try {
    view.install();
  } finally {
    view.dispose();
  }
}

export async function withObjectSnapshots(use) {
  if (snapshots.getStore()) return use();
  const dirs = [];
  try {
    return await snapshots.run(dirs, use);
  } finally {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  }
}

export async function stageObject(sourceDir, parent = tmpdir()) {
  const dirs = snapshots.getStore();
  if (!dirs) throw new Error("Object staging requires a snapshot scope.");
  const temp = mkdtempSync(join(parent, "silvermoon-stage-"));
  dirs.push(temp);
  const objectDir = join(temp, "tree");
  if (sourceDir === null) mkdirSync(objectDir);
  else {
    const absSource = resolve(sourceDir);
    inspectObjectTree(absSource, { strict: true, source: true });
    copyDirSync(absSource, objectDir);
  }
  return objectDir;
}

export async function storeObject(
  ledgerDir,
  sourceDir,
  { bundle = true, signal } = {},
) {
  if (!readObjectIndex(ledgerDir))
    throw makeError(
      "OBJECT_MIGRATION_REQUIRED",
      "Run migrate-objects offline before publishing to this legacy ledger.",
    );
  const cid = await persistIpabObject(sourceDir, { bundle, signal });
  return { cid, objectDir: sourceDir };
}

export async function resolveLocalObject(ledgerDir, cid) {
  const safeCid = assertSafeCid(cid);
  const root = getObjectsDir(ledgerDir);
  const objectDir = join(root, safeCid);
  if (
    !lstatSync(root, { throwIfNoEntry: false })?.isDirectory() ||
    !lstatSync(objectDir, { throwIfNoEntry: false })?.isDirectory()
  )
    throw makeError(
      "OBJECT_NOT_FOUND",
      `Immutable object not found in ledger store: ${safeCid}.`,
    );
  await verifyObjectTree(objectDir, safeCid);
  return objectDir;
}

let sid;
function protectWindows(path, enable) {
  const windows = process.env.SystemRoot ?? "C:\\Windows";
  const systemTool = (exe) => join(windows, "System32", exe);
  sid ??= /\bS-1-(?:\d+-)+\d+\b/.exec(
    execFileSync(systemTool("whoami.exe"), ["/user", "/fo", "csv", "/nh"], {
      windowsHide: true,
      timeout: 5000,
      encoding: "utf8",
    }),
  )?.[0];
  if (!sid)
    throw makeError(
      "OBJECT_ACL_FAILED",
      "Cannot determine the current Windows SID.",
    );
  execFileSync(
    systemTool("icacls.exe"),
    [
      path,
      ...(enable
        ? ["/deny", `*${sid}:(OI)(CI)(WD,AD,WEA,WA,DC,DE)`]
        : ["/remove:d", `*${sid}`]),
    ],
    { windowsHide: true, timeout: 5000, stdio: "ignore" },
  );
}

function protectTree(path, enable) {
  if (process.platform === "win32") {
    protectWindows(path, enable);
    return;
  }
  function visit(dir) {
    if (!enable) chmodSync(dir, 0o700);
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = join(dir, entry.name);
      if (entry.isDirectory()) visit(file);
      else if (entry.isFile()) chmodSync(file, enable ? 0o400 : 0o600);
    }
    if (enable) chmodSync(dir, 0o500);
  }
  visit(path);
}

function ensureDirectory(dir) {
  if (!lstatSync(dir, { throwIfNoEntry: false })) {
    try {
      mkdirSync(dir, { mode: 0o700 });
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  }
  const stat = lstatSync(dir);
  if (
    !stat.isDirectory() ||
    (process.getuid && (stat.uid !== process.getuid() || stat.mode & 0o077))
  )
    throw makeError(
      "OBJECT_CACHE_UNSAFE",
      "Object cache root is not a real directory.",
    );
}

export function getObjectCacheRoot(ledgerDir) {
  const tmp = realpathSync(tmpdir());
  const owner =
    process.getuid?.() ??
    createHash("sha256")
      .update(process.env.USERPROFILE ?? tmp)
      .digest("hex")
      .slice(0, 12);
  const base = join(tmp, `silvermoon-objects-${owner}`);
  const key = createHash("sha256")
    .update(
      JSON.stringify([
        realpathSync(ledgerDir),
        process.env.IPAB_STATE_DIR ?? null,
        process.env.IPAB_CLI_ENTRY ?? null,
      ]),
    )
    .digest("hex");
  ensureDirectory(base);
  const root = join(base, key);
  ensureDirectory(root);
  return root;
}

function treeBytes(path) {
  const stat = lstatSync(path);
  if (stat.isDirectory())
    return readdirSync(path).reduce(
      (sum, name) => sum + treeBytes(join(path, name)),
      0,
    );
  return stat.isFile() ? stat.size : 0;
}

function cacheUse(root, cid) {
  const path = join(root, `.used-${cid}`);
  const existing = lstatSync(path, { throwIfNoEntry: false });
  if (existing && !existing.isFile())
    throw makeError("OBJECT_CACHE_UNSAFE", "Unsafe object cache metadata.");
  writeFileSync(path, "", { mode: 0o600 });
}

function leasedObjects(root) {
  const cids = new Set();
  for (const name of readdirSync(root).filter((entry) =>
    /^\.lease-dsp_[a-f0-9-]+$/.test(entry),
  )) {
    const path = join(root, name);
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.size > 1024 * 1024)
      throw makeError("OBJECT_CACHE_UNSAFE", "Unsafe object cache lease.");
    const { pid, objects } = JSON.parse(readFileSync(path, "utf8"));
    if (
      !Number.isSafeInteger(pid) ||
      pid <= 0 ||
      !Array.isArray(objects) ||
      !objects.every(isObjectCid)
    )
      throw makeError("OBJECT_CACHE_UNSAFE", "Invalid object cache lease.");
    try {
      process.kill(pid, 0);
    } catch (error) {
      if (error.code !== "ESRCH") throw error;
      rmSync(path, { force: true });
      continue;
    }
    for (const cid of objects) cids.add(cid);
  }
  return cids;
}

function protectionMarker(root, cid) {
  return join(root, `.protected-${cid}`);
}

function ensureCacheProtection(root, cid, path) {
  const marker = protectionMarker(root, cid);
  const existing = lstatSync(marker, { throwIfNoEntry: false });
  if (existing) {
    if (!existing.isFile())
      throw makeError("OBJECT_CACHE_UNSAFE", "Unsafe object cache metadata.");
    return;
  }
  protectTree(path, true);
  // A CID directory may survive a crash or failed rollback before this point.
  writeFileSync(marker, "", { mode: 0o600, flag: "wx" });
}

function removeCachedTree(root, cid, path) {
  rmSync(protectionMarker(root, cid), { force: true });
  protectTree(path, false);
  rmSync(path, { recursive: true });
}

function makeCacheRoom(root, tree) {
  const inUse = leasedObjects(root);
  const entries = readdirSync(root)
    .filter(isObjectCid)
    .map((cid) => {
      const path = join(root, cid);
      const used = lstatSync(join(root, `.used-${cid}`), {
        throwIfNoEntry: false,
      });
      return {
        cid,
        path,
        bytes: treeBytes(path),
        at: used?.mtimeMs ?? lstatSync(path).mtimeMs,
      };
    })
    .sort((a, b) => a.at - b.at);
  let count = entries.length + 1;
  let bytes = entries.reduce(
    (sum, entry) => sum + entry.bytes,
    treeBytes(tree),
  );
  for (const entry of entries) {
    if (count <= maxCacheObjects && bytes <= maxCacheBytes) break;
    if (inUse.has(entry.cid) || Date.now() - entry.at < OBJECT_PREVIEW_TTL_MS)
      continue;
    inspectObjectTree(entry.path);
    removeCachedTree(root, entry.cid, entry.path);
    rmSync(join(root, `.used-${entry.cid}`), { force: true });
    count--;
    bytes -= entry.bytes;
  }
  if (count > maxCacheObjects || bytes > maxCacheBytes)
    throw makeError(
      "OBJECT_CACHE_FULL",
      "IPAB checkout cache is full; close consumers or wait for previews to expire.",
    );
}

export function leaseDispatchObjects(pkt, pid) {
  if (!readObjectIndex(pkt.ledgerDir)) return () => {};
  const root = getObjectCacheRoot(pkt.ledgerDir);
  if (!/^dsp_[a-f0-9-]+$/.test(pkt.dispatchId))
    throw new Error("Invalid dispatch cache lease ID.");
  const cids = new Set();
  for (const path of [
    pkt.roleObjectPath && dirname(pkt.roleObjectPath),
    pkt.wikiPath,
    pkt.currentDeliverablePath,
    pkt.upstreamArtifact?.objectPath,
    ...(pkt.attachmentPaths ?? []).map(({ sourceCid }) =>
      join(root, sourceCid),
    ),
  ]) {
    if (!path || dirname(path) !== root) continue;
    cids.add(assertObjectCid(basename(path)));
  }
  const marker = join(root, `.lease-${pkt.dispatchId}`);
  writeFileSync(marker, JSON.stringify({ pid, objects: [...cids] }), {
    mode: 0o600,
    flag: "wx",
  });
  return () => rmSync(marker, { force: true });
}

function withCacheMutex(root, fn) {
  return withOsMutex(join(root, ".cache-lock"), fn, { timeoutMs: 15_000 });
}

async function cachedObject(
  ledgerDir,
  cid,
  materialize,
  { fresh = false } = {},
) {
  assertObjectCid(cid);
  const root = getObjectCacheRoot(ledgerDir);
  const path = join(root, cid);
  if (!fresh && lstatSync(path, { throwIfNoEntry: false })) {
    // A publisher may have renamed the tree but not yet made it read-only.
    const cached = await withCacheMutex(root, async () => {
      if (!lstatSync(path, { throwIfNoEntry: false })) return false;
      try {
        await verifyObjectTree(path, cid);
      } catch (error) {
        if (
          !["OBJECT_CORRUPTED", "OBJECT_TREE_UNSAFE"].includes(error.code) ||
          leasedObjects(root).has(cid) ||
          !lstatSync(path).isDirectory()
        )
          throw error;
        inspectObjectTree(path);
        removeCachedTree(root, cid, path);
        console.warn(
          `SILVERMOON_OBJECT_CACHE ${cid}: OBJECT_CORRUPTED; rechecking from its bound source.`,
        );
        return false;
      }
      ensureCacheProtection(root, cid, path);
      cacheUse(root, cid);
      return true;
    });
    if (cached) return path;
  }
  const scratch = mkdtempSync(join(root, ".get-"));
  const tree = join(scratch, "tree");
  try {
    await materialize(tree);
    await verifyObjectTree(tree, cid);
    await withCacheMutex(root, async () => {
      if (lstatSync(path, { throwIfNoEntry: false })) {
        await verifyObjectTree(path, cid);
        ensureCacheProtection(root, cid, path);
      } else {
        makeCacheRoom(root, tree);
        rmSync(protectionMarker(root, cid), { force: true });
        renameSync(tree, path);
        try {
          ensureCacheProtection(root, cid, path);
        } catch (error) {
          try {
            removeCachedTree(root, cid, path);
          } catch (rollbackError) {
            throw new AggregateError(
              [error, rollbackError],
              `Failed to protect or roll back object checkout ${cid}.`,
              { cause: rollbackError },
            );
          }
          throw error;
        }
      }
      cacheUse(root, cid);
    });
    return path;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export async function resolveObject(
  ledgerDir,
  cid,
  { fresh = false, signal } = {},
) {
  signal?.throwIfAborted();
  const index = readObjectIndex(ledgerDir);
  if (!index) return resolveLocalObject(ledgerDir, cid);
  if (index.retained.has(cid)) {
    const local = await resolveLocalObject(ledgerDir, cid);
    if (!inspectObjectTree(local))
      throw makeError(
        "OBJECT_INDEX_INVALID",
        `Local exception ${cid} does not contain an IPAB-incompatible path.`,
      );
    return cachedObject(ledgerDir, cid, (tree) => copyDirSync(local, tree), {
      fresh,
    });
  }
  ipabInvocation();
  return cachedObject(
    ledgerDir,
    cid,
    (tree) => checkoutIpabObject(cid, tree, { signal }),
    { fresh },
  );
}

export async function resolveBoundObject(
  ledgerDir,
  cid,
  currentPath,
  { stable = false } = {},
) {
  if (!readObjectIndex(ledgerDir) || !currentPath)
    return resolveObject(ledgerDir, cid);
  try {
    if (lstatSync(currentPath, { throwIfNoEntry: false })?.isDirectory()) {
      inspectObjectTree(currentPath);
      if ((await computeDirectoryCid(currentPath)) === cid) {
        if (!stable) return currentPath;
        return await cachedObject(ledgerDir, cid, (tree) =>
          copyDirSync(currentPath, tree),
        );
      }
    }
  } catch (error) {
    if (
      !["ENOENT", "ENOTDIR", "OBJECT_CORRUPTED", "OBJECT_TREE_UNSAFE"].includes(
        error.code,
      )
    )
      throw error;
  }
  console.warn(
    `SILVERMOON_OBJECT_VIEW ${cid}: current view unavailable or changed; checking the bound CID.`,
  );
  return resolveObject(ledgerDir, cid);
}
