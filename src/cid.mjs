import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { importer } from "ipfs-unixfs-importer";
import { fixedSize } from "ipfs-unixfs-importer/chunker";
import { balanced } from "ipfs-unixfs-importer/layout";

const IPAB_UNIXFS_BASE_OPTIONS = {
  cidVersion: 1,
  rawLeaves: true,
  reduceSingleLeafToSelf: false,
  shardSplitThresholdBytes: 262_144,
  shardSplitStrategy: "block-bytes",
  shardFanoutBits: 8,
  fileImportConcurrency: 1,
  blockWriteConcurrency: 1,
  chunker: fixedSize({ chunkSize: 262_144 }),
  layout: balanced({ maxChildrenPerNode: 174 }),
};

function createMemoryBlockstore() {
  const blocks = new Map();
  return {
    async put(cid, value) {
      const chunks = [];
      let total = 0;
      const iterable = value instanceof Uint8Array ? [value] : value;
      for await (const part of iterable) {
        chunks.push(part);
        total += part.length;
      }
      const bytes = new Uint8Array(total);
      let offset = 0;
      for (const part of chunks) {
        bytes.set(part, offset);
        offset += part.length;
      }
      blocks.set(cid.toV1().toString(), bytes);
      return cid;
    },
    async get(cid) {
      const bytes = blocks.get(cid.toV1().toString());
      if (!bytes) {
        throw new Error(`Missing block ${cid.toString()}`);
      }
      return bytes;
    },
  };
}

export async function computeBytesCid(bytes) {
  const blockstore = createMemoryBlockstore();
  let root;
  for await (const entry of importer([{ content: bytes }], blockstore, {
    ...IPAB_UNIXFS_BASE_OPTIONS,
    wrapWithDirectory: false,
  })) {
    root = entry.cid;
  }
  if (!root) {
    throw new Error("Failed to compute UnixFS CID for content.");
  }
  return root.toV1().toString();
}

export async function computeFileCid(filePath) {
  const bytes = await readFile(filePath);
  return computeBytesCid(bytes);
}

async function collectDirectoryEntries(rootDir, relDir, out) {
  const fullDir = relDir ? join(rootDir, relDir) : rootDir;
  const entries = await readdir(fullDir, { withFileTypes: true });
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    if (entry.name === ".git" || entry.name === ".DS_Store") continue;
    const relPath = relDir ? `${relDir}/${entry.name}` : entry.name;
    const fullPath = join(fullDir, entry.name);
    if (entry.isDirectory()) {
      out.push({ path: relPath });
      await collectDirectoryEntries(rootDir, relPath, out);
    } else if (entry.isFile()) {
      out.push({
        path: relPath,
        content: (async function* () {
          yield await readFile(fullPath);
        })(),
      });
    }
  }
}

export async function computeDirectoryCid(dirPath) {
  const candidates = [];
  await collectDirectoryEntries(dirPath, "", candidates);
  if (candidates.length === 0) {
    throw new Error(
      `Cannot compute UnixFS CID for empty directory: ${dirPath}`,
    );
  }
  return computeDirectoryEntriesCid(candidates);
}

export async function computeDirectoryEntriesCid(entries) {
  const candidates = [...entries].sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
  );
  const blockstore = createMemoryBlockstore();
  let root;
  for await (const entry of importer(candidates, blockstore, {
    ...IPAB_UNIXFS_BASE_OPTIONS,
    wrapWithDirectory: true,
  })) {
    root = entry.cid;
  }
  if (!root) {
    throw new Error("Failed to compute UnixFS CID for directory entries.");
  }
  return root.toV1().toString();
}
