import assert from "node:assert/strict";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test } from "node:test";
import { atomicWriteSync } from "../src/atomic-write.mjs";
import { copyDirSync, storeObject } from "../src/objects.mjs";

function fixture(t) {
  const dir = fs.mkdtempSync(join(tmpdir(), "silvermoon-atomic-"));
  const target = join(dir, "current.jsonl");
  const platform = Object.getOwnPropertyDescriptor(process, "platform");
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
    Object.defineProperty(process, "platform", platform);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return {
    dir,
    target,
    platform: (value) => Object.defineProperty(process, "platform", { value }),
    mock(method, implementation) {
      const stub = t.mock.method(fs, method, implementation);
      syncBuiltinESMExports();
      return stub;
    },
  };
}

function renameError(code, path, dest) {
  return Object.assign(new Error(`${code}: rename '${path}' -> '${dest}'`), {
    code,
    path,
    dest,
    syscall: "rename",
  });
}

for (const code of ["EPERM", "EACCES", "EBUSY"]) {
  test(`Windows ${code}: retries the same staged bytes and commits once`, (t) => {
    const f = fixture(t);
    f.platform("win32");
    const before = Buffer.from([0x00, 0x80, 0xff]);
    fs.writeFileSync(f.target, before);
    const rename = fs.renameSync;
    let staging;
    let attempts = 0;
    const write = f.mock("writeFileSync");
    const sync = f.mock("fsyncSync");
    f.mock("renameSync", (from, to) => {
      staging ??= from;
      assert.equal(from, staging);
      assert.equal(to, f.target);
      assert.deepEqual(fs.readFileSync(to), before);
      assert.equal(fs.readFileSync(from, "utf8"), "new\n");
      if (++attempts <= 3) throw renameError(code, from, to);
      rename(from, to);
    });

    atomicWriteSync(f.target, "new\n");
    assert.equal(attempts, 4);
    assert.equal(write.mock.callCount(), 1);
    assert.equal(sync.mock.callCount(), 1);
    assert.equal(fs.readFileSync(f.target, "utf8"), "new\n");
    assert.deepEqual(fs.readdirSync(f.dir), ["current.jsonl"]);
  });
}

for (const [platform, code, exists, count] of [
  ["win32", "EACCES", true, 8],
  ["win32", "EBUSY", false, 8],
  ["win32", "ENOENT", true, 1],
  ["linux", "EPERM", true, 1],
  ["linux", "EACCES", true, 1],
  ["linux", "EBUSY", true, 1],
]) {
  test(`${platform} ${code}: ${count} rename attempt(s), then original error and no staging leak`, (t) => {
    const f = fixture(t);
    f.platform(platform);
    const otherTemp = `${f.target}.tmp-other`;
    fs.writeFileSync(otherTemp, "someone else");
    const before = Buffer.from([0x00, 0x80, 0xff]);
    if (exists) fs.writeFileSync(f.target, before);
    let failure;
    const rename = f.mock("renameSync", (from, to) => {
      failure = renameError(code, from, to);
      throw failure;
    });
    assert.throws(
      () => atomicWriteSync(f.target, "new"),
      (error) => {
        assert.equal(error, failure);
        assert.equal(error.code, code);
        assert.equal(error.dest, f.target);
        assert.ok(error.path.startsWith(`${f.target}.tmp-`));
        assert.equal(fs.existsSync(error.path), false);
        return true;
      },
    );
    assert.equal(rename.mock.callCount(), count);
    assert.equal(fs.readFileSync(otherTemp, "utf8"), "someone else");
    if (exists) assert.deepEqual(fs.readFileSync(f.target), before);
    else assert.equal(fs.existsSync(f.target), false);
  });
}

for (const method of ["writeFileSync", "fsyncSync"]) {
  test(`Windows ${method} errors are not retried and clean up staging`, (t) => {
    const f = fixture(t);
    f.platform("win32");
    fs.writeFileSync(f.target, "old");
    const failure = Object.assign(new Error("not a rename"), { code: "EPERM" });
    const stub = f.mock(method, () => {
      throw failure;
    });
    const rename = f.mock("renameSync");
    assert.throws(
      () => atomicWriteSync(f.target, "new"),
      (e) => e === failure,
    );
    assert.equal(stub.mock.callCount(), 1);
    assert.equal(rename.mock.callCount(), 0);
    assert.equal(fs.readFileSync(f.target, "utf8"), "old");
    assert.deepEqual(fs.readdirSync(f.dir), ["current.jsonl"]);
  });
}

test("a failed cleanup reports the residual path without replacing the rename error", (t) => {
  const f = fixture(t);
  f.platform("win32");
  fs.writeFileSync(f.target, "old");
  const cleanupError = Object.assign(new Error("blocked cleanup"), {
    code: "EBUSY",
  });
  let failure;
  f.mock("renameSync", (from, to) => {
    failure = renameError("EACCES", from, to);
    throw failure;
  });
  f.mock("rmSync", () => {
    throw cleanupError;
  });
  assert.throws(
    () => atomicWriteSync(f.target, "new"),
    (error) => {
      assert.equal(error, failure);
      assert.equal(error.code, "EACCES");
      assert.equal(error.cleanupError, cleanupError);
      assert.ok(
        error.message.includes(`could not remove staging path ${error.path}`),
      );
      assert.equal(fs.readFileSync(error.path, "utf8"), "new");
      return true;
    },
  );
  assert.equal(fs.readFileSync(f.target, "utf8"), "old");
});

for (const corrupt of [false, true]) {
  test(`object publication race ${corrupt ? "rejects a corrupt" : "reuses a verified"} winner`, async (t) => {
    const f = fixture(t);
    const source = join(f.dir, "source");
    fs.mkdirSync(source);
    fs.writeFileSync(join(source, "index.md"), "correct");
    const rename = fs.renameSync;
    let winner;
    f.mock("renameSync", (from, to) => {
      if (!winner) {
        winner = to;
        copyDirSync(from, to);
        if (corrupt) fs.writeFileSync(join(to, "index.md"), "corrupt");
      }
      rename(from, to);
    });
    if (corrupt) {
      await assert.rejects(() => storeObject(f.dir, source), {
        code: "OBJECT_CORRUPTED",
      });
    } else {
      const result = await storeObject(f.dir, source);
      assert.equal(result.existed, true);
      assert.equal(result.objectDir, winner);
    }
    assert.equal(
      fs.readFileSync(join(winner, "index.md"), "utf8"),
      corrupt ? "corrupt" : "correct",
    );
    assert.deepEqual(fs.readdirSync(join(f.dir, "objects")), [
      basename(winner),
    ]);
  });
}
