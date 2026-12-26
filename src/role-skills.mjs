import fs from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { isMap, isScalar, parseDocument, visit } from "yaml";
import {
  assertSafeCid,
  getObjectCacheRoot,
  getObjectsDir,
} from "./objects.mjs";
import { readObjectIndex } from "./object-index.mjs";

const MAX_SKILLS = 16;
const MAX_FILES = 128;
const MAX_FILE_BYTES = 256 * 1024;
const MAX_TREE_BYTES = 1024 * 1024;
const MAX_HEADER_BYTES = 16 * 1024;
const ENTRY = "SKILL.md";
const UTF8 = new TextDecoder("utf-8", { fatal: true });

const unsafePath = /[\p{Cc}\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/u;

export function validateRoleSkillTree(roleDir) {
  const root = join(roleDir, "skills");
  const rootStat = fs.lstatSync(root, { throwIfNoEntry: false });
  if (!rootStat) return;

  const fail = (path, rule) => {
    throw new Error(
      `Invalid role skill content at ${JSON.stringify(relative(roleDir, path))}: ${rule}. Publish a lightweight role bundle.`,
    );
  };
  if (!rootStat.isDirectory())
    fail(root, "expected a real directory, not a link or file");

  let skills = 0;
  let files = 0;
  let bytes = 0;
  const pending = [root];
  while (pending.length) {
    const dir = pending.pop();
    for (const name of fs.readdirSync(dir)) {
      const path = join(dir, name);
      if (name.toLowerCase() === "node_modules")
        fail(path, "node_modules is not allowed");
      const stat = fs.lstatSync(path);
      if (stat.isDirectory()) {
        if (dir === root && ++skills > MAX_SKILLS)
          fail(path, `at most ${MAX_SKILLS} skill directories`);
        pending.push(path);
      } else if (stat.isFile()) {
        if (++files > MAX_FILES) fail(path, `at most ${MAX_FILES} files`);
        if (stat.size > MAX_FILE_BYTES)
          fail(path, `file exceeds ${MAX_FILE_BYTES} bytes`);
        bytes += stat.size;
        if (bytes > MAX_TREE_BYTES)
          fail(path, `skills tree exceeds ${MAX_TREE_BYTES} bytes`);
        const content = fs.readFileSync(path);
        if (content.includes(0)) fail(path, "NUL bytes are not allowed");
        try {
          UTF8.decode(content);
        } catch (error) {
          if (error.code !== "ERR_ENCODING_INVALID_ENCODED_DATA") throw error;
          fail(path, "expected strict UTF-8 text");
        }
      } else {
        fail(path, "links and special files are not allowed");
      }
    }
  }
}

function readSkillHeader(path) {
  const fd = fs.openSync(path, "r");
  try {
    const buffer = Buffer.alloc(MAX_HEADER_BYTES);
    const eof = fs.fstatSync(fd).size;
    let length = 0;
    let lineStart = 0;
    let headerStart = 0;
    while (length < Math.min(eof, MAX_HEADER_BYTES)) {
      const count = fs.readSync(
        fd,
        buffer,
        length,
        Math.min(4096, buffer.length - length),
        null,
      );
      if (!count) break;
      const end = length + count;
      for (let i = length; i < end; i++) {
        const newline = buffer[i] === 10;
        if (!newline && i + 1 !== eof) continue;
        let lineEnd = newline ? i : i + 1;
        if (newline && buffer[lineEnd - 1] === 13) lineEnd--;
        const start =
          lineStart === 0 &&
          buffer[0] === 0xef &&
          buffer[1] === 0xbb &&
          buffer[2] === 0xbf
            ? 3
            : lineStart;
        const delimiter =
          lineEnd - start === 3 &&
          buffer[start] === 45 &&
          buffer[start + 1] === 45 &&
          buffer[start + 2] === 45;
        if (lineStart === 0) {
          if (!delimiter || !newline) return null;
          headerStart = i + 1;
        } else if (delimiter) {
          try {
            return UTF8.decode(buffer.subarray(headerStart, lineStart));
          } catch (error) {
            if (error.code !== "ERR_ENCODING_INVALID_ENCODED_DATA") throw error;
            return null;
          }
        }
        lineStart = i + 1;
      }
      length = end;
    }
    return null;
  } finally {
    fs.closeSync(fd);
  }
}

function readMetadata(header) {
  const doc = parseDocument(header, {
    version: "1.2",
    schema: "core",
    strict: true,
    uniqueKeys: true,
    merge: false,
  });
  if (
    doc.errors.length ||
    doc.warnings.length ||
    doc.directives.yaml.version !== "1.2" ||
    !isMap(doc.contents)
  )
    return { code: "BAD_METADATA" };

  let unsupported = false;
  visit(doc, {
    Alias() {
      unsupported = true;
      return visit.BREAK;
    },
    Pair(_, pair) {
      if (
        isScalar(pair.key) &&
        pair.key.type === "PLAIN" &&
        pair.key.value === "<<"
      ) {
        unsupported = true;
        return visit.BREAK;
      }
    },
  });
  if (unsupported) return { code: "BAD_METADATA" };

  const text = (key) => {
    const node = doc.contents.get(key, true);
    if (
      !isScalar(node) ||
      typeof node.value !== "string" ||
      unsafePath.test(node.value.replace(/[\t\r\n]/g, ""))
    )
      return "";
    return node.value.trim().replace(/\s+/gu, " ");
  };
  const name = text("name");
  const description = text("description");
  if (!name || !description) return { code: "BAD_METADATA" };
  if ([...name].length > 64 || [...description].length > 240)
    return { code: "LIMIT" };
  return { name, description };
}

const fsErrors = new Set([
  "EACCES",
  "EBUSY",
  "EIO",
  "EISDIR",
  "ELOOP",
  "EMFILE",
  "ENAMETOOLONG",
  "ENFILE",
  "ENOENT",
  "ENOTDIR",
  "EPERM",
  "ESTALE",
]);

export function discoverRoleSkills(pkt) {
  const entries = [];
  const issues = [];
  const result = { entries, issues };
  if (!pkt.roleCid || !pkt.roleObjectPath || !pkt.ledgerDir) return result;

  const issue = (path, code) => issues.push({ path, code });
  const read = (path, operation) => {
    try {
      return operation(path);
    } catch (error) {
      if (!fsErrors.has(error.code)) throw error;
      issue(path, "READ_FAILED");
      return null;
    }
  };
  const directory = (path, optional = false) => {
    const stat = read(path, (dir) =>
      fs.lstatSync(dir, { throwIfNoEntry: !optional }),
    );
    if (!stat) return false;
    if (stat.isDirectory()) return true;
    issue(path, "UNSAFE_PATH");
    return false;
  };

  let cid;
  try {
    cid = assertSafeCid(pkt.roleCid);
  } catch {
    issue(pkt.roleObjectPath, "UNSAFE_PATH");
    return result;
  }
  const ledger = resolve(pkt.ledgerDir);
  const objects = readObjectIndex(ledger)
    ? getObjectCacheRoot(ledger)
    : getObjectsDir(ledger);
  const object = join(objects, cid);
  const index = join(object, "index.md");
  if (
    cid !== pkt.roleCid ||
    pkt.roleObjectPath !== index ||
    unsafePath.test(index)
  ) {
    issue(index, "UNSAFE_PATH");
    return result;
  }

  const root = join(object, "skills");
  if (!directory(objects) || !directory(object) || !directory(root, true))
    return result;
  const children = read(root, (path) =>
    fs.readdirSync(path, { withFileTypes: true }),
  );
  if (!children) return result;
  const candidates = children.filter((dir) => dir.isDirectory());
  candidates.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const child of children) {
    if (child.isSymbolicLink()) issue(join(root, child.name), "UNSAFE_PATH");
  }
  if (candidates.length > MAX_SKILLS) issue(root, "LIMIT");
  for (const child of candidates.slice(0, MAX_SKILLS)) {
    const dir = join(root, child.name);
    const path = join(dir, ENTRY);
    if (unsafePath.test(path)) {
      issue(path, "UNSAFE_PATH");
      continue;
    }
    if (!directory(dir)) continue;
    const names = read(dir, fs.readdirSync);
    if (!names) continue;
    if (!names.includes(ENTRY)) {
      issue(path, "MISSING_ENTRY");
      continue;
    }
    const stat = read(path, fs.lstatSync);
    if (!stat) continue;
    if (!stat.isFile()) {
      issue(path, "UNSAFE_PATH");
      continue;
    }
    const header = read(path, (entry) => {
      const value = readSkillHeader(entry);
      if (value === null) issue(entry, "BAD_HEADER");
      return value;
    });
    if (header === null) continue;
    const metadata = readMetadata(header);
    if (metadata.code) issue(path, metadata.code);
    else entries.push({ ...metadata, path });
  }
  return result;
}

export const ROLE_SKILL_DIAGNOSTIC_PREFIX = "SILVERMOON_ROLE_SKILL ";
const issueCodes = new Set([
  "UNSAFE_PATH",
  "MISSING_ENTRY",
  "READ_FAILED",
  "BAD_HEADER",
  "BAD_METADATA",
  "LIMIT",
]);

export function formatRoleSkillIssue({ path, code }) {
  const json = JSON.stringify({ path, code }).replace(
    /[\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/gu,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
  return `${ROLE_SKILL_DIAGNOSTIC_PREFIX}${json}`;
}

export function parseRoleSkillIssue(line) {
  if (!line.startsWith(ROLE_SKILL_DIAGNOSTIC_PREFIX)) return null;
  let value;
  try {
    value = JSON.parse(line.slice(ROLE_SKILL_DIAGNOSTIC_PREFIX.length));
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return null;
  }
  if (
    !value ||
    Object.keys(value).length !== 2 ||
    typeof value.path !== "string" ||
    !isAbsolute(value.path) ||
    !issueCodes.has(value.code)
  )
    return null;
  return value;
}
