import { createHash } from "node:crypto";
import {
  closeSync,
  constants,
  createWriteStream,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  readdirSync,
  realpathSync,
  writeSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { crc32, createGzip, createInflateRaw } from "node:zlib";
import { slugifyProjectName } from "./config.mjs";
import { observeProposerWriter } from "./proposer-write-fence.mjs";

const MiB = 1024 ** 2;
const GiB = 1024 ** 3;
const maxManifest = 16 * MiB;
const maxEntries = 100_000;
const maxFile = 4 * GiB;
const maxFiles = 16 * GiB;
const maxInflated = 17 * GiB;
const maxEvents = 128 * MiB;
const maxObject = 256 * MiB;
const block = 512;
const zeroBlock = Buffer.alloc(block);
const device = /^(?:con|prn|aux|nul|(?:com|lpt)[0-9¹²³])(?:\.|$)/iu;
const unsafe = /[\p{Cc}<>:"|?*\\]/u;
const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const readFlags =
  constants.O_RDONLY |
  (constants.O_NOFOLLOW ?? 0) |
  (constants.O_NONBLOCK ?? 0);

export function archiveError(code, message, details = {}) {
  return Object.assign(new Error(message), { code, ...details });
}

function invalid(message) {
  throw archiveError("ARCHIVE_INVALID", message);
}

function limit(message) {
  throw archiveError("LIMIT_EXCEEDED", message);
}

export function assertArchiveSlug(value, code = "INVALID_ARGUMENT") {
  if (
    typeof value === "string" &&
    value.length &&
    Buffer.byteLength(value) <= 220 &&
    !device.test(value) &&
    /^[a-z0-9\u4e00-\u9fff]+(?:-[a-z0-9\u4e00-\u9fff]+)*$/u.test(value) &&
    slugifyProjectName(value) === value
  )
    return value;
  throw archiveError(code, "Expected a canonical, portable project slug.");
}

export function pathParts(path) {
  if (
    typeof path !== "string" ||
    path.normalize("NFC") !== path ||
    Buffer.from(path).toString("utf8") !== path
  )
    invalid("Invalid archive path encoding.");
  const parts = path.split("/");
  if (parts.length > 64 || Buffer.byteLength(path) > 4096)
    limit("Archive path exceeds depth or length limits.");
  if (
    parts.some(
      (part) =>
        !part ||
        unsafe.test(part) ||
        /[. ]$/.test(part) ||
        device.test(part) ||
        Buffer.byteLength(part) > 255,
    )
  )
    invalid("Archive path contains a non-portable component.");
  return parts;
}

function reserved(parts) {
  const [root, id, name] = parts.map((part) => part.toLowerCase());
  if (
    [
      ".runner.lock",
      ".runner.lock.flock",
      ".runner-executions.json",
      ".ledger.lock",
      ".ledger.lock.flock",
      ".project-identity.json",
      ".restore-incomplete",
      ".restore-events",
      "snapshots",
    ].includes(root)
  )
    return true;
  return (
    root === "tasks" &&
    /^[1-9]\d*$/.test(id ?? "") &&
    (name === ".worktree" ||
      (parts.length === 3 &&
        [".worktree-meta.json", ".worktree-in-use.json"].includes(name)))
  );
}

function assertFields(value, keys) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).length !== keys.length ||
    !keys.every((key) => Object.hasOwn(value, key))
  )
    invalid("Invalid archive manifest fields.");
}

function comparePaths(a, b) {
  return Buffer.compare(Buffer.from(a), Buffer.from(b));
}

function budget() {
  let total = 0;
  let events = 0;
  const sizes = new Map();
  return (parts, size) => {
    total += size;
    if (size > maxFile || total > maxFiles)
      limit("Archive file size limit exceeded.");
    if (parts[0] === "events" && (events += size) > maxEvents)
      limit("Archive event history exceeds the replay limit.");
    if (parts[0] === "objects" && parts.length > 2) {
      const sizeOfObject = (sizes.get(parts[1]) ?? 0) + size;
      if (sizeOfObject > maxObject)
        limit("Archive object exceeds the verification limit.");
      sizes.set(parts[1], sizeOfObject);
    }
  };
}

function validateManifest(manifest) {
  assertFields(manifest, [
    "format",
    "version",
    "slug",
    "historySlug",
    "latestSeq",
    "entries",
  ]);
  if (
    manifest.format !== "silvermoon-project" ||
    manifest.version !== 1 ||
    !Number.isSafeInteger(manifest.latestSeq) ||
    manifest.latestSeq < 1 ||
    !Array.isArray(manifest.entries)
  )
    invalid("Unsupported or invalid archive manifest.");
  assertArchiveSlug(manifest.slug, "ARCHIVE_INVALID");
  assertArchiveSlug(manifest.historySlug, "ARCHIVE_INVALID");
  if (manifest.entries.length > maxEntries) limit("Too many archive entries.");
  const seen = new Map();
  const addSize = budget();
  let previous = "";
  for (const entry of manifest.entries) {
    const file = entry?.kind === "file";
    if (!file && entry?.kind !== "dir") invalid("Invalid archive entry kind.");
    assertFields(
      entry,
      file ? ["path", "kind", "size", "sha256"] : ["path", "kind"],
    );
    const parts = pathParts(entry.path);
    const key = entry.path.toUpperCase().normalize("NFC");
    const parent = parts.slice(0, -1).join("/");
    if (
      comparePaths(previous, entry.path) >= 0 ||
      seen.has(key) ||
      (parent && seen.get(parent.toUpperCase().normalize("NFC")) !== parent) ||
      reserved(parts) ||
      parts.some((part) => part.toLowerCase() === ".git")
    )
      invalid("Archive contains a reserved, conflicting, or undeclared path.");
    seen.set(key, file ? null : entry.path);
    previous = entry.path;
    if (file) {
      if (
        !Number.isSafeInteger(entry.size) ||
        entry.size < 0 ||
        typeof entry.sha256 !== "string" ||
        !/^[0-9a-f]{64}$/.test(entry.sha256)
      )
        invalid("Invalid archive size or digest.");
      addSize(parts, entry.size);
    }
  }
  return manifest;
}

export function parseUniqueJson(text) {
  const value = JSON.parse(text);
  const scopes = [];
  for (const match of text.matchAll(/"(?:[^"\\]|\\[\s\S])*"\s*:?|[{}[\]]/g)) {
    const token = match[0];
    if (token === "{") scopes.push(new Set());
    else if (token === "[") scopes.push(null);
    else if (token === "}" || token === "]") scopes.pop();
    else if (token.endsWith(":")) {
      const key = JSON.parse(token.slice(0, -1));
      const keys = scopes.at(-1);
      if (keys.has(key)) invalid("Duplicate JSON key.");
      keys.add(key);
    }
  }
  return value;
}

function parseManifest(bytes) {
  let value;
  try {
    value = parseUniqueJson(utf8.decode(bytes));
  } catch {
    invalid("Archive manifest is not unambiguous UTF-8 JSON.");
  }
  return validateManifest(value);
}

function sourceStat(path) {
  return lstatSync(path, { bigint: true });
}

function sameFile(a, b, allowCtimeAdvance = false) {
  return (
    a.isFile() &&
    b.isFile() &&
    a.dev === b.dev &&
    a.ino === b.ino &&
    a.nlink === b.nlink &&
    a.mode === b.mode &&
    a.size === b.size &&
    a.birthtimeNs === b.birthtimeNs &&
    a.mtimeNs === b.mtimeNs &&
    (a.ctimeNs === b.ctimeNs || (allowCtimeAdvance && a.ctimeNs < b.ctimeNs))
  );
}

function currentFile(path, stat) {
  const current = lstatSync(path, { bigint: true, throwIfNoEntry: false });
  return current !== undefined && sameFile(stat, current);
}

function openedFile(path, fd, before) {
  const opened = fstatSync(fd, { bigint: true });
  // Windows can advance ctime on a read-only open without changing the file.
  return sameFile(before, opened, process.platform === "win32") &&
    currentFile(path, opened)
    ? opened
    : null;
}

function unchangedFile(path, fd, opened, hash) {
  const after = fstatSync(fd, { bigint: true });
  if (!currentFile(path, after)) return false;
  if (sameFile(opened, after)) return true;
  if (
    process.platform !== "win32" ||
    opened.atimeNs >= after.atimeNs ||
    !sameFile(opened, after, true)
  )
    return false;

  // Windows can also update ctime as access metadata is written back. Accept
  // that transition only after a stable reread confirms the exact bytes.
  const reread = createHash("sha256");
  let size = 0;
  for (const chunk of readBytes(fd, 0, Number(after.size))) {
    size += chunk.length;
    reread.update(chunk);
  }
  return (
    size === Number(after.size) &&
    reread.digest("hex") === hash.copy().digest("hex") &&
    sameFile(after, fstatSync(fd, { bigint: true })) &&
    currentFile(path, after)
  );
}

function* readBytes(fd, offset, remaining) {
  while (remaining) {
    const chunk = Buffer.allocUnsafe(Math.min(remaining, 64 * 1024));
    const size = readSync(fd, chunk, 0, chunk.length, offset);
    if (!size) return;
    remaining -= size;
    offset += size;
    yield chunk.subarray(0, size);
  }
}

async function* sourceBytes(path, expectedSize, hash) {
  const stat = sourceStat(path);
  if (!stat.isFile() || stat.nlink !== 1n || stat.size !== BigInt(expectedSize))
    throw archiveError(
      "STORAGE_UNSAFE",
      "Project file changed or is not a private regular file.",
    );
  let fd;
  try {
    fd = openSync(path, readFlags);
  } catch (error) {
    if (["ENOENT", "ENOTDIR", "ELOOP"].includes(error.code))
      throw archiveError(
        "STORAGE_UNSAFE",
        "Project file changed while opening it.",
      );
    throw error;
  }
  try {
    const opened = openedFile(path, fd, stat);
    if (!opened)
      throw archiveError(
        "STORAGE_UNSAFE",
        "Project file changed while opening it.",
      );
    let size = 0;
    for (const chunk of readBytes(fd, 0, expectedSize)) {
      size += chunk.length;
      yield chunk;
    }
    if (size !== expectedSize || !unchangedFile(path, fd, opened, hash))
      throw archiveError(
        "STORAGE_UNSAFE",
        "Project file changed during backup.",
      );
  } finally {
    closeSync(fd);
  }
}

function archiveSource(root, parts, objects) {
  return objects && parts[0] === "objects"
    ? join(objects, ...parts.slice(1))
    : join(root, ...parts);
}

export async function scanLedger(root, { objects } = {}) {
  const entries = [];
  const addSize = budget();
  const deviceId = sourceStat(root).dev;
  let estimatedManifestSize = 512;
  async function visit(parts) {
    const dir = archiveSource(root, parts, objects);
    if (!sourceStat(dir).isDirectory())
      throw archiveError("STORAGE_UNSAFE", "Project directory was redirected.");
    const names = readdirSync(dir);
    if (objects && parts.length === 0) {
      if (!names.includes("objects")) names.push("objects");
      const marker = names.indexOf("object-store.json");
      if (marker !== -1) names.splice(marker, 1);
    }
    for (const name of names) {
      const child = [...parts, name];
      const path = child.join("/");
      const full = archiveSource(root, child, objects);
      const stat = sourceStat(full);
      if (
        child.length === 3 &&
        child[0] === "tasks" &&
        name.toLowerCase() === ".worktree-in-use.json"
      )
        throw archiveError(
          "RUNNER_UNCERTAIN",
          "A task has an unresolved worktree occupancy record.",
        );
      const excluded = reserved(child);
      if (
        stat.dev !==
          (objects && child[0] === "objects"
            ? sourceStat(objects).dev
            : deviceId) ||
        stat.isSymbolicLink() ||
        (!stat.isDirectory() && (!stat.isFile() || stat.nlink !== 1n)) ||
        name.toLowerCase() === ".git" ||
        (excluded && name.toLowerCase() !== name)
      )
        throw archiveError(
          "STORAGE_UNSAFE",
          "Project contains a link, nested Git checkout, or unsafe runtime entry.",
        );
      if (excluded) {
        if (
          [".runner.lock", ".restore-incomplete", ".restore-events"].includes(
            name,
          )
        )
          throw archiveError(
            "RUNNER_UNCERTAIN",
            "Project contains an unresolved runtime marker.",
          );
        const directory = name === ".worktree" || name === "snapshots";
        if (directory !== stat.isDirectory())
          throw archiveError(
            "STORAGE_UNSAFE",
            "Project runtime entry has an unexpected type.",
          );
        continue;
      }
      if (
        child.length === 2 &&
        child[0] === ".proposer-writers" &&
        /^[0-9a-f]{64}$/u.test(name)
      ) {
        try {
          observeProposerWriter(full);
        } catch (error) {
          if (error.code !== "MECHANICAL_WRITE_UNCONFIRMED") throw error;
          throw archiveError("RUNNER_UNCERTAIN", error.message);
        }
      }
      if (entries.length >= maxEntries) limit("Too many project entries.");
      pathParts(path);
      estimatedManifestSize +=
        Buffer.byteLength(path) + (stat.isDirectory() ? 30 : 140);
      if (estimatedManifestSize > maxManifest)
        limit("Project manifest exceeds 16 MiB.");
      if (stat.isDirectory()) {
        entries.push({ path, kind: "dir" });
        await visit(child);
      } else {
        const size = Number(stat.size);
        addSize(child, size);
        const hash = createHash("sha256");
        for await (const chunk of sourceBytes(full, size, hash))
          hash.update(chunk);
        entries.push({ path, kind: "file", size, sha256: hash.digest("hex") });
      }
    }
  }
  await visit([]);
  return entries.sort((a, b) => comparePaths(a.path, b.path));
}

function octal(value, width) {
  return `${value.toString(8).padStart(width - 1, "0")}\0`;
}

function sumHeader(header) {
  let sum = 0;
  for (let i = 0; i < block; i++) sum += i >= 148 && i < 156 ? 32 : header[i];
  return sum;
}

function header(name, size) {
  const bytes = Buffer.alloc(block);
  bytes.write(name);
  bytes.write(octal(0o600, 8), 100);
  bytes.write(octal(0, 8), 108);
  bytes.write(octal(0, 8), 116);
  bytes.write(octal(size, 12), 124);
  bytes.write(octal(0, 12), 136);
  bytes.write("0", 156);
  bytes.write("ustar\0" + "00", 257);
  bytes.write(`${octal(sumHeader(bytes), 7)} `, 148);
  return bytes;
}

function member(index) {
  return `files/${String(index).padStart(8, "0")}`;
}

function padding(size) {
  return (block - (size % block)) % block;
}

export async function writeArchive(path, root, manifest, { objects } = {}) {
  validateManifest(manifest);
  const bytes = Buffer.from(JSON.stringify(manifest));
  if (bytes.length > maxManifest) limit("Archive manifest exceeds 16 MiB.");
  async function* tar() {
    yield header("manifest.json", bytes.length);
    yield bytes;
    yield zeroBlock.subarray(0, padding(bytes.length));
    let index = 0;
    for (const entry of manifest.entries) {
      if (entry.kind !== "file") continue;
      yield header(member(++index), entry.size);
      const hash = createHash("sha256");
      for await (const chunk of sourceBytes(
        archiveSource(root, entry.path.split("/"), objects),
        entry.size,
        hash,
      )) {
        hash.update(chunk);
        yield chunk;
      }
      if (hash.digest("hex") !== entry.sha256)
        throw archiveError(
          "STORAGE_UNSAFE",
          "Project file changed while writing the archive.",
        );
      yield zeroBlock.subarray(0, padding(entry.size));
    }
    yield zeroBlock;
    yield zeroBlock;
  }
  await pipeline(
    Readable.from(tar()),
    createGzip(),
    createWriteStream(path, { flags: "wx", mode: 0o600, flush: true }),
  );
}

function makeReader(inflate, maxInflatedBytes) {
  const stream = inflate[Symbol.asyncIterator]();
  let chunk = Buffer.alloc(0);
  let count = 0;
  let crc = 0;
  async function next() {
    const result = await stream.next();
    if (!result.done) {
      count += result.value.length;
      if (count > maxInflatedBytes)
        limit("Archive uncompressed stream exceeds its limit.");
      crc = crc32(result.value, crc);
    }
    chunk = result.done ? Buffer.alloc(0) : result.value;
    return !result.done;
  }
  async function* take(size) {
    while (size) {
      if (!chunk.length && !(await next()))
        invalid("Truncated archive member.");
      const length = Math.min(size, chunk.length);
      const slice = chunk.subarray(0, length);
      chunk = chunk.subarray(length);
      size -= length;
      yield slice;
    }
  }
  return {
    take,
    async read(size) {
      const bytes = Buffer.allocUnsafe(size);
      let offset = 0;
      for await (const part of take(size)) offset += part.copy(bytes, offset);
      return bytes;
    },
    async zeros(size) {
      for await (const part of take(size))
        if (part.some((byte) => byte !== 0))
          invalid("Invalid tar padding or end marker.");
    },
    async finish(trailer) {
      if (chunk.length || (await next()))
        invalid("Unexpected trailing tar data.");
      if (
        crc !== trailer.readUInt32LE() ||
        count % 2 ** 32 !== trailer.readUInt32LE(4)
      )
        invalid("Invalid gzip CRC or stream length.");
    },
  };
}

function parseOctal(bytes) {
  const value = bytes.toString("latin1");
  if (!/^[0-7]+[\0 ]+$/.test(value)) invalid("Invalid USTAR numeric field.");
  return Number.parseInt(value, 8);
}

async function readHeader(reader, name) {
  const bytes = await reader.read(block);
  const expected = Buffer.alloc(100);
  expected.write(name);
  if (
    !bytes.subarray(0, 100).equals(expected) ||
    bytes[156] !== 48 ||
    bytes.toString("latin1", 257, 265) !== "ustar\0" + "00" ||
    bytes.subarray(157, 257).some(Boolean) ||
    bytes.subarray(345).some(Boolean) ||
    parseOctal(bytes.subarray(148, 156)) !== sumHeader(bytes)
  )
    invalid("Unexpected or invalid USTAR member.");
  return parseOctal(bytes.subarray(124, 136));
}

// The gzip framing is checked separately: Gunzip accepts concatenated members.
export async function verifyArchive(
  path,
  useManifest,
  { maxInflatedBytes = maxInflated } = {},
) {
  if (!Number.isSafeInteger(maxInflatedBytes) || maxInflatedBytes < 1)
    throw new RangeError("Expected a positive inflated stream limit.");
  const stat = sourceStat(path);
  if (!stat.isFile())
    throw archiveError("INVALID_ARGUMENT", "Archive must be a regular file.");
  if (stat.size > BigInt(maxInflated + 128 * MiB))
    limit("Compressed archive exceeds its size limit.");
  if (stat.size < 20n) invalid("Truncated gzip archive.");
  const fd = openSync(path, readFlags);
  const framing = Buffer.alloc(10);
  const trailer = Buffer.alloc(8);
  try {
    const opened = openedFile(path, fd, stat);
    if (!opened) invalid("Archive changed while opening it.");
    if (
      readSync(fd, framing, 0, 10, 0) !== 10 ||
      readSync(fd, trailer, 0, 8, Number(stat.size) - 8) !== 8 ||
      framing[0] !== 31 ||
      framing[1] !== 139 ||
      framing[2] !== 8 ||
      framing[3] !== 0
    )
      invalid("Unsupported gzip framing.");
    const inflate = createInflateRaw();
    const hash =
      process.platform === "win32"
        ? createHash("sha256").update(framing)
        : null;
    function* compressedBytes() {
      for (const chunk of readBytes(fd, 10, Number(stat.size) - 18)) {
        hash?.update(chunk);
        yield chunk;
      }
    }
    const input = Readable.from(compressedBytes());
    const pump = pipeline(input, inflate).then(
      () => null,
      (error) => error,
    );
    try {
      const reader = makeReader(
        inflate,
        Math.min(maxInflatedBytes, maxInflated),
      );
      const length = await readHeader(reader, "manifest.json");
      if (length > maxManifest) limit("Archive manifest exceeds 16 MiB.");
      const manifest = parseManifest(await reader.read(length));
      await reader.zeros(padding(length));
      let used = false;
      const result = await useManifest(
        manifest,
        async (target, { stageEvents = false, created = () => {} } = {}) => {
          if (used) throw new Error("Archive stream was already consumed.");
          used = true;
          let index = 0;
          for (const entry of manifest.entries) {
            const parts = entry.path.split("/");
            if (stageEvents && parts[0] === "events")
              parts[0] = ".restore-events";
            const dest = join(target, ...parts);
            const checkParent = () => {
              const parent = dirname(dest);
              if (
                !lstatSync(parent).isDirectory() ||
                relative(parent, realpathSync(parent))
              )
                invalid("Archive destination directory was redirected.");
            };
            if (entry.kind === "dir") {
              checkParent();
              mkdirSync(dest, { mode: 0o700 });
              created(dest, true);
              continue;
            }
            if ((await readHeader(reader, member(++index))) !== entry.size)
              invalid("Archive member size does not match its manifest.");
            checkParent();
            const hash = createHash("sha256");
            const destFd = openSync(dest, "wx", 0o600);
            try {
              created(dest, false);
              for await (const part of reader.take(entry.size)) {
                hash.update(part);
                let offset = 0;
                while (offset < part.length) {
                  const written = writeSync(
                    destFd,
                    part,
                    offset,
                    part.length - offset,
                  );
                  if (!written)
                    throw archiveError(
                      "IO_ERROR",
                      "Could not write restored archive member.",
                    );
                  offset += written;
                }
              }
            } finally {
              closeSync(destFd);
            }
            if (hash.digest("hex") !== entry.sha256)
              invalid("Archive member digest mismatch.");
            await reader.zeros(padding(entry.size));
          }
          await reader.zeros(block * 2);
          await reader.finish(trailer);
          const streamError = await pump;
          if (streamError) throw streamError;
          hash?.update(trailer);
          if (
            inflate.bytesWritten !== Number(stat.size) - 18 ||
            !unchangedFile(path, fd, opened, hash)
          )
            invalid(
              "Trailing compressed data or archive changed during verification.",
            );
        },
      );
      if (!used) throw new Error("Archive was not fully verified.");
      return result;
    } catch (error) {
      if (typeof error.code === "string" && error.code.startsWith("Z_"))
        invalid("Invalid compressed archive data.");
      throw error;
    } finally {
      inflate.destroy();
      await pump;
    }
  } finally {
    closeSync(fd);
  }
}
