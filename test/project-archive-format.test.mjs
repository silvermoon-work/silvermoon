import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs, {
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import { gzipSync, gunzipSync } from "node:zlib";
import {
  createTask,
  initProject,
  isLedgerInitialized,
  loadLedgerState,
  prepareWikiDraft,
  restoreProject,
  updateWiki,
} from "../lib/core.mjs";
import { scanLedger } from "../src/archive-format.mjs";
import { resolveStorage } from "../src/config.mjs";
import { installFault, invoke, tempRoot } from "./storage-fixture.mjs";

async function backupFixture(t, populate = () => {}) {
  const root = tempRoot(t, "archive-format");
  const projects = join(root, "projects");
  const ledger = join(projects, "demo");
  await initProject({ ledgerDir: ledger, slug: "demo", goal: "Fixture" });
  await populate(ledger);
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
  const memberEnd = headerOffset + 512 + pad(size(tar, headerOffset));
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
    [
      "missing-member",
      gzipSync(
        Buffer.concat([tar.subarray(0, headerOffset), tar.subarray(memberEnd)]),
      ),
    ],
    [
      "extra-member",
      gzipSync(
        Buffer.concat([
          tar.subarray(0, -1024),
          tar.subarray(headerOffset, memberEnd),
          tar.subarray(-1024),
        ]),
      ),
    ],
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
    ".runner-executions.json",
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

test("rejects invalid manifest encoding, schema, ordering and member size", async (t) => {
  const f = await backupFixture(t);
  const invalidUtf8 = gunzipSync(f.bytes);
  invalidUtf8[512] = 0xff;
  const cases = [
    ["utf8", gzipSync(invalidUtf8)],
    ...Object.entries({
      format: (m) => {
        m.format = "foreign";
      },
      version: (m) => {
        m.version++;
      },
      sequence: (m) => {
        m.latestSeq = Number.MAX_SAFE_INTEGER + 1;
      },
      unordered: (m) => {
        m.entries.reverse();
      },
      duplicate: (m) => {
        m.entries.splice(1, 0, m.entries[0]);
      },
      undeclared: (m) => {
        m.entries.unshift({ path: "-parent/child", kind: "dir" });
      },
      size: (m) => {
        m.entries.find((entry) => entry.kind === "file").size++;
      },
    }).map(([name, edit]) => [name, editManifest(f.bytes, edit)]),
  ];
  for (const [name, bytes] of cases) {
    const result = f.restore(bytes, "malformed");
    assert.equal(result.exit, 1);
    assert.equal(
      result.code,
      "ARCHIVE_INVALID",
      `${name}: ${JSON.stringify(result)}`,
    );
    assert.deepEqual(readdirSync(f.projects), ["demo"]);
  }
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

test("rejects a ledger file replaced by a directory after reading from its open descriptor", async (t) => {
  const f = await backupFixture(t);
  const source = join(f.ledger, "replace-during-read");
  const parked = join(f.root, "original-file");
  const output = join(f.root, "backup.tgz");
  const contents = "preserve original bytes\n";
  writeFileSync(source, contents);
  const preload = installFault(
    f.root,
    (fs, _cp, { source, parked }) => {
      const open = fs.openSync;
      const read = fs.readSync;
      let fd;
      fs.openSync = (path, ...args) => {
        const current = open(path, ...args);
        if (path === source) fd = current;
        return current;
      };
      fs.readSync = (current, ...args) => {
        const bytes = read(current, ...args);
        if (current === fd && bytes > 0) {
          fd = undefined;
          fs.renameSync(source, parked);
          fs.mkdirSync(source);
        }
        return bytes;
      };
    },
    { source, parked },
  );
  const result = f.archive(["--out", output], { preload });
  assert.equal(result.exit, 1);
  assert.equal(result.code, "STORAGE_UNSAFE", JSON.stringify(result));
  assert.match(result.message, /changed during backup/);
  assert.equal(readFileSync(parked, "utf8"), contents);
  assert.deepEqual(readdirSync(source), []);
  assert.deepEqual(readdirSync(f.projects), ["demo"]);
  assert.equal(existsSync(output), false);
});

test("archive checks file identity, privacy and modification time across open and read", async (t) => {
  const f = await backupFixture(t);
  const source = join(f.ledger, "changing-file");
  const replacement = join(f.root, "replacement");
  const alias = join(f.root, "alias");
  const output = join(f.root, "backup.tgz");
  const contents = "original bytes";

  for (const [change, message] of [
    ["replace-on-open", /changed while opening/],
    ["symlink-on-open", /changed while opening/],
    ["link-on-open", /changed while opening/],
    ["size-during-read", /changed during backup/],
    ["mtime-during-read", /changed during backup/],
  ]) {
    writeFileSync(source, contents);
    writeFileSync(replacement, contents);
    const preload = installFault(
      f.root,
      (fs, _cp, { source, replacement, alias, change }) => {
        const open = fs.openSync;
        const read = fs.readSync;
        let opened = 0;
        let watched;
        fs.openSync = (path, ...args) => {
          // Change the file in the archive-writing pass, after the scan.
          if (path !== source || ++opened !== 2) return open(path, ...args);
          if (change === "replace-on-open") {
            fs.renameSync(replacement, source);
          } else if (change === "symlink-on-open") {
            fs.unlinkSync(source);
            fs.symlinkSync(replacement, source, "file");
          }
          const fd = open(path, ...args);
          if (change === "link-on-open") fs.linkSync(source, alias);
          watched = fd;
          return fd;
        };
        fs.readSync = (fd, ...args) => {
          const bytes = read(fd, ...args);
          if (fd === watched && bytes > 0) {
            watched = undefined;
            if (change === "size-during-read") fs.appendFileSync(source, "!");
            if (change === "mtime-during-read")
              fs.utimesSync(source, 1_000_000_000, 1_000_000_000);
          }
          return bytes;
        };
      },
      { source, replacement, alias, change },
    );
    const result = f.archive(["--keep-source", "--out", output], { preload });
    assert.equal(result.exit, 1, JSON.stringify(result));
    assert.equal(result.code, "STORAGE_UNSAFE", JSON.stringify(result));
    assert.match(result.message, message);
    assert.equal(existsSync(output), false);
    assert.equal(
      readFileSync(source, "utf8"),
      change === "size-during-read" ? `${contents}!` : contents,
    );
    if (change === "symlink-on-open") unlinkSync(source);
    if (change === "link-on-open") unlinkSync(alias);
  }
});

test(
  "Windows read-time ctime drift requires the same bytes on a stable reread",
  { skip: process.platform !== "win32" },
  async (t) => {
    const root = tempRoot(t, "archive-ctime");
    const source = join(root, "source");
    const { fstatSync, lstatSync, readSync } = fs;
    for (const replaceBytes of [false, true]) {
      writeFileSync(source, "original");
      let opened;
      let afterRead = false;
      const stamp = (stat) => {
        stat.mtimeNs = opened.mtimeNs;
        stat.ctimeNs = opened.ctimeNs + 1n;
        stat.atimeNs = opened.atimeNs + 1n;
        return stat;
      };
      t.mock.method(fs, "fstatSync", (fd, options) => {
        const stat = fstatSync(fd, options);
        opened ??= stat;
        return afterRead ? stamp(stat) : stat;
      });
      t.mock.method(fs, "lstatSync", (path, options) => {
        const stat = lstatSync(path, options);
        return afterRead && path === source ? stamp(stat) : stat;
      });
      t.mock.method(fs, "readSync", (fd, ...args) => {
        const bytes = readSync(fd, ...args);
        if (!afterRead && bytes > 0) {
          afterRead = true;
          if (replaceBytes) writeFileSync(source, "modified");
        }
        return bytes;
      });
      syncBuiltinESMExports();
      try {
        if (replaceBytes) {
          await assert.rejects(scanLedger(root), {
            code: "STORAGE_UNSAFE",
            message: "Project file changed during backup.",
          });
        } else {
          const [entry] = await scanLedger(root);
          assert.equal(
            entry.sha256,
            createHash("sha256").update("original").digest("hex"),
          );
        }
      } finally {
        t.mock.restoreAll();
        syncBuiltinESMExports();
      }
    }
  },
);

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

test("rolls back valid-digest archives with malformed event history, bad task paths or missing historical objects", async (t) => {
  const f = await backupFixture(t, async (ledgerDir) => {
    const { draftDir, baseCid } = await prepareWikiDraft({ ledgerDir });
    writeFileSync(join(draftDir, "index.md"), "# Updated wiki\n");
    await updateWiki({
      ledgerDir,
      fromDir: draftDir,
      expectedCid: baseCid,
      summary: "Replace initial wiki",
    });
    await createTask({ ledgerDir, title: "Task history" });
  });
  const editEvents = (transform) =>
    changeMember(f.bytes, "events/current.jsonl", (text) => {
      const events = text.trimEnd().split("\n").map(JSON.parse);
      return `${transform(events)
        .map((event) => JSON.stringify(event))
        .join("\n")}\n`;
    });
  for (const [slug, bytes] of [
    [
      "missing-init",
      editEvents(([, ...rest]) =>
        rest.map((event, index) => ({ ...event, seq: index + 1 })),
      ),
    ],
    [
      "duplicate-init",
      editEvents(([init, wiki, task]) => [
        init,
        { ...init, seq: wiki.seq },
        task,
      ]),
    ],
    [
      "seq-gap",
      editEvents(([init, wiki, task]) => [
        init,
        wiki,
        { ...task, seq: task.seq + 1 },
      ]),
    ],
    [
      "broken-jsonl",
      changeMember(f.bytes, "events/current.jsonl", (text) => `${text}{\n`),
    ],
    [
      "missing-old-wiki",
      editEvents(([init, wiki, task]) => [
        {
          ...init,
          payload: { ...init.payload, wikiCid: "missing-historical-cid" },
        },
        wiki,
        task,
      ]),
    ],
    [
      "invalid-task-id",
      editEvents(([init, wiki, task]) => [
        init,
        wiki,
        { ...task, payload: { ...task.payload, id: "../task-escape" } },
      ]),
    ],
    [
      "escaping-asset",
      editEvents(([init, wiki, task]) => [
        init,
        wiki,
        {
          ...task,
          payload: {
            ...task.payload,
            assetReferences: [
              { sourceCid: init.payload.wikiCid, path: "../asset-escape" },
            ],
          },
        },
      ]),
    ],
  ]) {
    const result = f.restore(bytes, slug);
    assert.equal(result.exit, 1);
    assert.equal(
      result.code,
      "LEDGER_INVALID",
      `${slug}: ${JSON.stringify(result)}`,
    );
    assert.equal(result.phase, "replay");
    assert.equal(result.residualPath, undefined);
    assert.deepEqual(readdirSync(f.projects), ["demo"]);
  }
});

test("rejects manifest byte, entry count, directory depth and path length overflows before extraction", async (t) => {
  const f = await backupFixture(t);
  const tar = gunzipSync(f.bytes);
  setOctal(tar, 124, 16 * 1024 ** 2 + 1, 11);
  checksum(tar.subarray(0, 512));
  for (const [slug, bytes] of [
    ["manifest-bytes", gzipSync(tar)],
    [
      "entry-count",
      editManifest(f.bytes, (m) => {
        m.entries = Array.from({ length: 100_001 }, (_, index) => ({
          path: String(index).padStart(6, "0"),
          kind: "dir",
        }));
      }),
    ],
    [
      "entry-depth",
      editManifest(f.bytes, (m) => {
        m.entries.unshift({ path: Array(65).fill("-").join("/"), kind: "dir" });
      }),
    ],
    [
      "path-length",
      editManifest(f.bytes, (m) => {
        m.entries.unshift({
          path: Array(17).fill("-".repeat(255)).join("/"),
          kind: "dir",
        });
      }),
    ],
  ]) {
    const result = f.restore(bytes, slug);
    assert.equal(result.exit, 1);
    assert.equal(
      result.code,
      "LIMIT_EXCEEDED",
      `${slug}: ${JSON.stringify(result)}`,
    );
    assert.equal(result.phase, "verify");
    assert.equal(result.residualPath, undefined);
    assert.deepEqual(readdirSync(f.projects), ["demo"]);
  }
  const tooDeep = join(f.ledger, ...Array(65).fill("d"));
  mkdirSync(tooDeep, { recursive: true });
  const output = join(f.root, "too-deep.tgz");
  const archive = f.archive(["--out", output]);
  assert.equal(archive.exit, 1);
  assert.equal(archive.code, "LIMIT_EXCEEDED", JSON.stringify(archive));
  assert.ok(statSync(tooDeep).isDirectory());
  assert.equal(existsSync(output), false);
});

test("an actual inflated stream over budget rolls back a claimed restore", async (t) => {
  const maxInflatedBytes = 32 * 1024;
  const f = await backupFixture(t, (ledger) =>
    writeFileSync(
      join(ledger, "zz-payload"),
      Buffer.alloc(maxInflatedBytes * 2),
    ),
  );
  const from = join(f.root, "stream.tgz");
  writeFileSync(from, f.bytes);
  assert.ok(f.bytes.length < maxInflatedBytes);
  assert.ok(gunzipSync(f.bytes).length > maxInflatedBytes);
  const storage = resolveStorage({
    cwd: f.root,
    env: { SILVERMOON_HOME: f.root },
  });
  await assert.rejects(
    restoreProject(
      { from, slug: "stream-overflow", storage },
      { maxInflatedBytes },
    ),
    (error) => {
      assert.equal(error.code, "LIMIT_EXCEEDED");
      assert.equal(error.phase, "extract");
      assert.equal(error.residualPath, undefined);
      assert.match(error.message, /uncompressed stream/);
      return true;
    },
  );
  assert.deepEqual(readdirSync(f.projects), ["demo"]);
  assert.deepEqual(readFileSync(from), f.bytes);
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
