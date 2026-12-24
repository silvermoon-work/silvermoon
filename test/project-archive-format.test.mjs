import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { gzipSync, gunzipSync } from "node:zlib";
import {
  initProject,
  isLedgerInitialized,
  loadLedgerState,
} from "../lib/core.mjs";
import { installFault, invoke, tempRoot } from "./storage-fixture.mjs";

async function backupFixture(t) {
  const root = tempRoot(t, "archive-format");
  const projects = join(root, "projects");
  const ledger = join(projects, "demo");
  await initProject({ ledgerDir: ledger, slug: "demo", goal: "Fixture" });
  const call = (command, args, options) => {
    const out = invoke(root, [command, ...args, "--json"], options);
    assert.ok(out.stdout, out.stderr || out.error?.message);
    return { exit: out.status, ...JSON.parse(out.stdout) };
  };
  const archive = (args = [], options) =>
    call("archive-project", ["--project", "demo", ...args], options);
  const result = archive(["--keep-source"]);
  assert.equal(result.exit, 0, JSON.stringify(result));
  const bytes = readFileSync(result.archivePath);
  const restore = (archive, slug, options) => {
    const input = join(root, "input.tgz");
    writeFileSync(input, archive);
    return call(
      "restore-project",
      ["--from", input, ...(slug === undefined ? [] : ["--slug", slug])],
      options,
    );
  };
  return { root, projects, ledger, bytes, restore, archive };
}

const size = (tar, offset = 0) =>
  Number.parseInt(tar.toString("ascii", offset + 124, offset + 135), 8);
const pad = (length) => Math.ceil(length / 512) * 512;
const setOctal = (tar, offset, value, digits) =>
  tar.write(`${value.toString(8).padStart(digits, "0")}\0`, offset);

function checksum(header) {
  header.fill(32, 148, 156);
  return setOctal(
    header,
    148,
    header.reduce((sum, byte) => sum + byte, 0),
    6,
  );
}

function editManifest(bytes, transform) {
  const tar = gunzipSync(bytes);
  const head = Buffer.from(tar.subarray(0, 512));
  const end = 512 + pad(size(tar));
  const original = JSON.parse(tar.toString("utf8", 512, 512 + size(tar)));
  const edited = transform(original, tar.subarray(end));
  const contents = Buffer.from(
    typeof edited?.text === "string" ? edited.text : JSON.stringify(original),
  );
  setOctal(head, 124, contents.length, 11);
  checksum(head);
  return gzipSync(
    Buffer.concat([
      head,
      contents,
      Buffer.alloc(pad(contents.length) - contents.length),
      edited?.members ?? tar.subarray(end),
    ]),
  );
}

test("rejects gzip and USTAR corruption and extra members before making a usable target", async (t) => {
  const f = await backupFixture(t);
  const tar = gunzipSync(f.bytes);
  const damagedTrailer = Buffer.from(f.bytes);
  damagedTrailer[damagedTrailer.length - 8] ^= 1;
  const badHeader = Buffer.from(tar);
  badHeader[148] ^= 1;
  const badPadding = Buffer.from(tar);
  assert.notEqual(size(tar) % 512, 0);
  badPadding[512 + size(tar)] = 1;
  const headerOffset = 512 + pad(size(tar));
  const wrongNumber = Buffer.from(tar);
  wrongNumber.write("files/00000002", headerOffset);
  checksum(wrongNumber.subarray(headerOffset, headerOffset + 512));
  const rejectedTypes = [..."xgLK12346S"].map((type) => {
    const changed = Buffer.from(tar);
    changed.write(type, headerOffset + 156);
    checksum(changed.subarray(headerOffset, headerOffset + 512));
    return [`member-type-${type.toLowerCase()}`, gzipSync(changed)];
  });
  for (const [name, bytes] of [
    ["truncated", f.bytes.subarray(0, -3)],
    ["concatenated", Buffer.concat([f.bytes, f.bytes])],
    ["trailing-compressed", Buffer.concat([f.bytes, Buffer.alloc(8)])],
    ["bad-crc", damagedTrailer],
    ["bad-header", gzipSync(badHeader)],
    ["bad-padding", gzipSync(badPadding)],
    ["wrong-number", gzipSync(wrongNumber)],
    ...rejectedTypes,
    ["missing-end", gzipSync(tar.subarray(0, -512))],
    ["extra-end", gzipSync(Buffer.concat([tar, Buffer.alloc(512)]))],
  ]) {
    const failed = f.restore(bytes, name);
    assert.equal(
      failed.code,
      "ARCHIVE_INVALID",
      `${name}: ${JSON.stringify(failed)}`,
    );
    assert.equal(existsSync(join(f.projects, name)), false);
  }
});

test("rejects valid gzip and member digests with unsafe manifest slugs or member paths", async (t) => {
  const f = await backupFixture(t);
  for (const slug of ["../escape", "a/b", "con", "", "Demo", "x".repeat(256)]) {
    const bytes = editManifest(f.bytes, (m) => {
      m.slug = slug;
    });
    for (const override of [undefined, "safe"]) {
      const result = f.restore(bytes, override);
      assert.equal(result.code, "ARCHIVE_INVALID", JSON.stringify(result));
    }
  }
  for (const path of [
    "../escape",
    "/abs",
    "a\\b",
    "C:/x",
    "\\\\host\\share",
    "ads:x",
    "bad\u0001",
    "a<b",
    "nul.txt",
    "COM1",
    "last.",
    "space ",
    "e\u0301",
    ".runner.lock",
    ".ledger.lock",
    ".ledger.lock.flock",
    "snapshots",
    "tasks/1/.worktree",
    "tasks/1/.worktree-meta.json",
    ".project-identity.json",
    ".restore-incomplete",
    "file/nested",
  ]) {
    const changed = editManifest(f.bytes, (m) => {
      m.entries.push({ path, kind: "dir" });
      m.entries.sort((a, b) =>
        Buffer.compare(Buffer.from(a.path), Buffer.from(b.path)),
      );
    });
    assert.equal(
      f.restore(changed, "safe").code,
      "ARCHIVE_INVALID",
      JSON.stringify(path),
    );
  }
  const casing = editManifest(f.bytes, (m) => {
    m.entries.unshift({ path: "A", kind: "dir" }, { path: "a", kind: "dir" });
    m.entries.sort((a, b) =>
      Buffer.compare(Buffer.from(a.path), Buffer.from(b.path)),
    );
  });
  assert.equal(f.restore(casing, "safe").code, "ARCHIVE_INVALID");
  const duplicates = editManifest(f.bytes, (m) => ({
    text: JSON.stringify(m).replace(
      '"slug":"demo"',
      '"slug":"demo","sl\\u0075g":"demo"',
    ),
  }));
  assert.equal(f.restore(duplicates, "safe").code, "ARCHIVE_INVALID");
  assert.equal(existsSync(join(f.root, "escape")), false);
  assert.deepEqual(readdirSync(f.projects), ["demo"]);
});

test("rejects invalid source names, source links, hardlinks and unknown nested Git roots", async (t) => {
  const f = await backupFixture(t);
  for (const slug of ["", "Demo", "a b", "a/b", "..", "con", "x".repeat(256)]) {
    const out = invoke(f.root, [
      "archive-project",
      "--project",
      slug,
      "--json",
    ]);
    assert.notEqual(out.status, 0);
    assert.equal(JSON.parse(out.stdout).code, "INVALID_ARGUMENT");
    assert.equal(f.restore(f.bytes, slug).code, "INVALID_ARGUMENT");
  }
  const external = join(f.root, "external");
  writeFileSync(external, "external content");
  symlinkSync(external, join(f.ledger, "symlink"), "file");
  assert.equal(f.archive().code, "STORAGE_UNSAFE");
  unlinkSync(join(f.ledger, "symlink"));
  linkSync(external, join(f.ledger, "hardlink"));
  assert.equal(f.archive().code, "STORAGE_UNSAFE");
  unlinkSync(join(f.ledger, "hardlink"));
  mkdirSync(join(f.ledger, "unknown", ".git"), { recursive: true });
  assert.equal(f.archive().code, "STORAGE_UNSAFE");
  assert.equal(readFileSync(external, "utf8"), "external content");
});

test("restore requires a readable regular archive file", async (t) => {
  const f = await backupFixture(t);
  for (const from of [f.root, join(f.root, "missing.tgz")]) {
    const result = invoke(f.root, [
      "restore-project",
      "--from",
      from,
      "--json",
    ]);
    assert.equal(result.status, 1);
    assert.ok(
      ["INVALID_ARGUMENT", "IO_ERROR"].includes(JSON.parse(result.stdout).code),
      result.stdout,
    );
  }
  assert.deepEqual(readdirSync(f.projects), ["demo"]);
});

test(
  "POSIX restore ignores permissions and ownership supplied by tar headers",
  {
    skip:
      process.platform === "win32" && "requires POSIX ownership and mode bits",
  },
  async (t) => {
    const f = await backupFixture(t);
    const tar = gunzipSync(f.bytes);
    const offset = 512 + pad(size(tar));
    const header = tar.subarray(offset, offset + 512);
    setOctal(header, 100, 0o777, 7);
    setOctal(header, 108, process.getuid() + 1, 7);
    setOctal(header, 116, process.getgid() + 1, 7);
    checksum(header);
    const out = f.restore(gzipSync(tar), "permissions");
    assert.equal(out.exit, 0, JSON.stringify(out));
    const restored = join(f.projects, "permissions");
    const file = lstatSync(join(restored, ".bundle.yaml"));
    assert.equal(file.mode & 0o777, 0o600);
    assert.equal(file.uid, process.getuid());
    assert.equal(file.gid, process.getgid());
    assert.equal(lstatSync(restored).mode & 0o777, 0o700);
  },
);

function changeMember(bytes, pathSuffix, transform) {
  return editManifest(bytes, (m, members) => {
    let offset = 0;
    for (const entry of m.entries) {
      if (entry.kind !== "file") continue;
      const start = offset + 512;
      const end = start + pad(entry.size);
      if (entry.path.endsWith(pathSuffix)) {
        const data = members.subarray(start, start + entry.size);
        const changed = Buffer.from(transform(data.toString()));
        assert.notDeepEqual(changed, data);
        const header = Buffer.from(members.subarray(offset, start));
        entry.size = changed.length;
        entry.sha256 = createHash("sha256").update(changed).digest("hex");
        setOctal(header, 124, entry.size, 11);
        checksum(header);
        return {
          members: Buffer.concat([
            members.subarray(0, offset),
            header,
            changed,
            Buffer.alloc(pad(changed.length) - changed.length),
            members.subarray(end),
          ]),
        };
      }
      offset = end;
    }
    assert.fail(`Unmatched member: ${pathSuffix}`);
  });
}

test("rejects a valid-digest current event segment without a final newline before publication or restore", async (t) => {
  const f = await backupFixture(t);
  const path = join(f.ledger, "events", "current.jsonl");
  const original = readFileSync(path, "utf8");
  const unterminated = (text) => {
    assert.ok(text.endsWith("\n"));
    return text.slice(0, -1);
  };
  const bytes = changeMember(f.bytes, "events/current.jsonl", unterminated);
  writeFileSync(path, unterminated(original));
  for (const flags of [[], ["--keep-source"]]) {
    const output = join(f.root, "bad-output.tgz");
    const archived = f.archive(["--out", output, ...flags]);
    assert.equal(archived.exit, 1);
    assert.equal(archived.code, "LEDGER_INVALID", JSON.stringify(archived));
    assert.equal(archived.phase, "verify");
    assert.equal(existsSync(output), false);
    assert.equal(readFileSync(path, "utf8"), unterminated(original));
  }
  const restored = f.restore(bytes, "not-committed");
  assert.equal(restored.exit, 1);
  assert.equal(restored.code, "LEDGER_INVALID", JSON.stringify(restored));
  assert.deepEqual(readdirSync(f.projects), ["demo"]);
});

test("fails on oversize declarations, bad digests, invalid replay and corrupted referenced objects", async (t) => {
  const f = await backupFixture(t);
  const badSize = editManifest(f.bytes, (m) => {
    m.entries.find((entry) => entry.kind === "file").size = 4 * 1024 ** 3 + 1;
  });
  const badDigest = editManifest(f.bytes, (m) => {
    m.entries.find((entry) => entry.kind === "file").sha256 = "a".repeat(64);
  });
  const badSeq = editManifest(f.bytes, (m) => {
    m.latestSeq++;
  });
  const wrongHistory = editManifest(f.bytes, (m) => {
    m.historySlug = "different";
  });
  const unknownEvent = changeMember(f.bytes, "events/current.jsonl", (text) =>
    text.replace("project.initialized", "project.unsupported"),
  );
  const corruptObject = changeMember(f.bytes, "/index.md", (text) =>
    text.replace("shared architecture", "shared architecturE"),
  );
  const unsafeBundle = changeMember(f.bytes, ".bundle.yaml", (text) =>
    text.replace('"README.md"', '"../evilxx"'),
  );
  for (const [bytes, code] of [
    [badSize, "LIMIT_EXCEEDED"],
    [badDigest, "ARCHIVE_INVALID"],
    [badSeq, "LEDGER_INVALID"],
    [wrongHistory, "LEDGER_INVALID"],
    [unknownEvent, "LEDGER_INVALID"],
    [corruptObject, "LEDGER_INVALID"],
    [unsafeBundle, "LEDGER_INVALID"],
  ]) {
    const out = f.restore(bytes, "safe");
    assert.equal(out.code, code, JSON.stringify(out));
    assert.equal(existsSync(join(f.projects, "safe")), false);
  }
});

test("a failed restore with blocked cleanup leaves an unreadable target and reports the residual", async (t) => {
  const f = await backupFixture(t);
  const bytes = editManifest(f.bytes, (m) => {
    m.latestSeq++;
  });
  const target = join(f.projects, "partial");
  const preload = installFault(
    f.root,
    (fs, _cp, { target }) => {
      const original = fs.unlinkSync;
      fs.unlinkSync = (path, ...args) => {
        if (
          String(path).startsWith(target) &&
          String(path).endsWith("index.md")
        )
          throw Object.assign(new Error("denied"), { code: "EACCES" });
        return original(path, ...args);
      };
    },
    { target },
  );
  const out = f.restore(bytes, "partial", { preload });
  assert.equal(out.code, "LEDGER_INVALID", JSON.stringify(out));
  assert.equal(out.residualPath, target);
  assert.equal(isLedgerInitialized(target), false);
  assert.throws(() => loadLedgerState(target), /incomplete/);
  await assert.rejects(initProject({ ledgerDir: target, slug: "partial" }), {
    code: "LOCK_BUSY",
  });
});
