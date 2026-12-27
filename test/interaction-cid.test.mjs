import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  composeDispatchPrompt,
  computeBytesCid,
  computeDirectoryCid,
  computeFileCid,
} from "../lib/core.mjs";
import { assertInteractionHomeAfterLock } from "./helpers/interaction-home.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const bin = join(root, "bin", "silvermoon.mjs");
const cleanEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith("SILVERMOON_")),
);

function tempDir(t) {
  const tmp = join(root, ".test-tmp");
  mkdirSync(tmp, { recursive: true });
  const dir = mkdtempSync(join(tmp, "interaction-cid-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function fixture(t, name) {
  const dir = tempDir(t);
  const home = join(dir, "home");
  const path = join(home, `${name}.md`);
  const env = { ...cleanEnv, SILVERMOON_HOME: home };
  const show = `show-${name}`;
  const set = `set-${name}`;
  const expected = (cid) => ["--expected-cid", cid ?? "none"];
  const run = (args, input, { nodeArgs = [], overrides } = {}) => {
    const res = spawnSync(
      process.execPath,
      [...nodeArgs, bin, ...args, "--json"],
      {
        input,
        env: { ...env, ...overrides },
        cwd: dir,
        encoding: "utf8",
        timeout: 15_000,
      },
    );
    assert.ifError(res.error);
    return res;
  };
  const ok = (args, input, options) => {
    const result = run(args, input, options);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  const setFrom = (text, cid) =>
    ok([set, "--from", "-", ...expected(cid)], text);
  const patch = (op, cid) =>
    ok([set, "--patch=-", ...expected(cid)], JSON.stringify(op));
  const cid = () => ok([show]).cid;
  const lock = join(home, `.${name}.md.lock`);
  return {
    dir,
    home,
    path,
    lock,
    env,
    show,
    set,
    expected,
    run,
    ok,
    setFrom,
    patch,
    cid,
  };
}

function failure(res, code, details) {
  assert.equal(res.status, 1, res.stderr);
  assert.equal(res.stdout, "");
  const error = JSON.parse(res.stderr);
  assert.equal(error.ok, false);
  assert.equal(error.code, code, res.stderr);
  if (details) assert.deepEqual(error.details, details);
  return error;
}

function startCli(t, f, args, nodeArgs = []) {
  const child = spawn(process.execPath, [...nodeArgs, bin, ...args, "--json"], {
    cwd: f.dir,
    env: f.env,
    stdio: ["pipe", "pipe", "pipe", "ipc"],
  });
  child.stdin.on("error", () => {}); // Early validation can close stdin.
  t.after(() => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
  });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8").on("data", (chunk) => {
    stdout += chunk;
  });
  child.stderr.setEncoding("utf8").on("data", (chunk) => {
    stderr += chunk;
  });
  const done = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (status) => resolve({ status, stdout, stderr }));
  });
  return { child, done };
}

function waitingForInput(t, f, args) {
  const preload = join(f.dir, "observe-stdin.mjs");
  // Both children import this file; don't truncate it while one may be loading it.
  if (!existsSync(preload)) {
    writeFileSync(
      preload,
      `
const stdin = process.stdin;
const iterate = stdin[Symbol.asyncIterator];
stdin[Symbol.asyncIterator] = function () {
  const iterator = iterate.call(this);
  const next = iterator.next;
  let announced = false;
  iterator.next = function () {
    const pending = next.call(this);
    if (!announced) {
      announced = true;
      process.send("stdin-wait");
    }
    return pending;
  };
  return iterator;
};
`,
    );
  }
  const { child, done } = startCli(t, f, args, [
    "--import",
    pathToFileURL(preload).href,
  ]);
  const ready = Promise.race([
    new Promise((resolve) =>
      child.once("message", (msg) => {
        assert.equal(msg, "stdin-wait");
        resolve();
      }),
    ),
    done.then((res) => {
      throw new Error(`CLI exited before stdin wait: ${res.stderr}`);
    }),
  ]);
  return { child, done, ready };
}

for (const name of ["soul", "preferences"]) {
  test(
    `${name}: conditional patch commits once after a transient Windows rename failure`,
    { skip: process.platform !== "win32" },
    (t) => {
      const f = fixture(t, name);
      mkdirSync(f.home);
      writeFileSync(f.path, "before\n");
      const cid = f.cid();
      const preload = join(f.dir, "retry-rename.mjs");
      writeFileSync(
        preload,
        `
import assert from "node:assert/strict";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
const rename = fs.renameSync;
let attempts = 0;
fs.renameSync = (src, dst) => {
  if (dst === ${JSON.stringify(f.path)}) {
    assert.equal(fs.readFileSync(dst, "utf8"), "before\\n");
    if (++attempts === 1) {
      throw Object.assign(new Error("sharing violation"), { code: "EPERM", syscall: "rename" });
    }
  }
  return rename(src, dst);
};
syncBuiltinESMExports();
`,
      );
      f.ok(
        [f.set, "--patch=-", ...f.expected(cid)],
        JSON.stringify({ op: "append", text: "after\n" }),
        { nodeArgs: ["--import", pathToFileURL(preload).href] },
      );
      assert.equal(readFileSync(f.path, "utf8"), "before\nafter\n");
      assert.notEqual(f.cid(), cid);
      assertInteractionHomeAfterLock(f.home, `${name}.md`, true);
    },
  );

  test(`${name}: CID describes raw UnixFS bytes, independent of path and display normalization`, async (t) => {
    const f = fixture(t, name);
    assert.deepEqual(f.ok([f.show]), {
      ok: true,
      present: false,
      active: false,
      effective: "",
      cid: null,
      ...(name === "soul" ? { path: f.path } : {}),
    });
    assert.equal(existsSync(f.home), false);
    mkdirSync(f.home);
    const bytes = [
      "",
      " \r\n\t",
      "\uFEFFA\r\nB",
      "A\r\nB",
      "A\nB",
      "x".repeat(262145),
    ];
    const views = [];
    for (const raw of bytes) {
      writeFileSync(f.path, raw);
      const view = f.ok([f.show]);
      assert.equal(view.cid, await computeFileCid(f.path));
      assert.equal(view.cid.length, 59);
      assert.equal(view.present, true);
      assert.equal(view.active, Boolean(raw.trim()));
      views.push(view);
    }
    const normalized = views[4];
    assert.equal(normalized.effective, "A\nB");
    for (const raw of [views[2], views[3]]) {
      assert.equal(raw.effective, normalized.effective);
      assert.notEqual(raw.cid, normalized.cid);
    }
    assert.notEqual(views[2].cid, views[3].cid);
    assert.equal(
      normalized.cid,
      await computeBytesCid(Buffer.from(normalized.effective)),
    );
    const other = fixture(t, name);
    mkdirSync(other.home);
    writeFileSync(other.path, bytes[2]);
    assert.equal(other.cid(), views[2].cid);
    assert.deepEqual(readdirSync(f.home), [`${name}.md`]);
  });

  test(`${name}: conditional creation, replacement, clearing, and recovery`, async (t) => {
    const f = fixture(t, name);
    const clear = (cid) => [f.set, "--clear", ...f.expected(cid)];
    const stale = await computeBytesCid(Buffer.from("stale\n"));
    failure(f.run(clear(stale)), "INTERACTION_CAS_CONFLICT", {
      expectedCid: stale,
      headCid: null,
    });
    assert.equal(f.ok(clear(null)).cleared, true);
    assert.equal(existsSync(f.home), false);
    assert.equal(f.setFrom("first\n", null).cleared, false);
    const first = f.cid();
    f.setFrom("second\n", first);
    const second = f.cid();
    failure(f.run(clear(first)), "INTERACTION_CAS_CONFLICT", {
      expectedCid: first,
      headCid: second,
    });
    assert.equal(readFileSync(f.path, "utf8"), "second\n");
    f.setFrom("first\n", f.cid());
    assert.equal(f.cid(), first);
    const emptyWrite = f.setFrom(" \r\n\t", first);
    assert.equal(emptyWrite.cleared, name === "soul");
    if (name === "soul") assert.equal(existsSync(f.path), false);
    else assert.equal(readFileSync(f.path, "utf8"), " \n\t");
    for (const bytes of [
      Buffer.alloc(0),
      Buffer.from(" \r\n"),
      Buffer.from([255]),
    ]) {
      writeFileSync(f.path, bytes);
      const headCid = await computeFileCid(f.path);
      const res = f.run(clear(null));
      failure(res, "INTERACTION_CAS_CONFLICT", { expectedCid: null, headCid });
      assert.doesNotMatch(res.stderr, /\.md\.lock|preferences\.md/);
      assert.deepEqual(readFileSync(f.path), bytes);
      if (bytes[0] === 255) {
        failure(
          f.run([f.set, "--patch=-"], '{"op":"append","text":"x"}'),
          "INVALID_UTF8",
        );
        assert.deepEqual(readFileSync(f.path), bytes);
        f.setFrom("repaired", headCid);
        writeFileSync(f.path, bytes);
      }
      assert.equal(f.ok(clear(headCid)).cleared, true);
    }
    assert.equal(existsSync(f.path), false);
    assertInteractionHomeAfterLock(f.home, `${name}.md`, false);
  });

  test(
    `${name}: invalid options fail before reading open stdin`,
    { timeout: 20000 },
    async (t) => {
      const f = fixture(t, name);
      const cid = await computeBytesCid(Buffer.alloc(0));
      const cases = [
        [[], "INVALID_EXPECTED_CID"],
        [[""], "INVALID_EXPECTED_CID"],
        [["null"], "INVALID_EXPECTED_CID"],
        [[cid.toUpperCase()], "INVALID_EXPECTED_CID"],
        [[cid.slice(1)], "INVALID_EXPECTED_CID"],
        [[`${cid.slice(0, -1)}z`], "INVALID_EXPECTED_CID"],
        [[cid, "--expected-cid", cid], "INVALID_EXPECTED_CID"],
      ].map(([values, code]) => [
        ["--patch=-", "--expected-cid", ...values],
        code,
      ]);
      cases.push(
        ...[
          ["--from", "-", "--patch", "-"],
          ["--patch=-", "--patch", "-"],
          ["--patch", "-", "--clear"],
          ["--patch=-", "--unknown"],
          ["--patch=-", "PRIVATE_INLINE"],
        ].map((args) => [
          args,
          name === "soul" ? undefined : "INVALID_OPTIONS",
        ]),
      );
      await Promise.all(
        cases.map(async ([args, code]) => {
          const res = await startCli(t, f, [f.set, ...args]).done;
          if (code) failure(res, code);
          else {
            assert.equal(res.status, 1, res.stderr);
            assert.equal(res.stdout, "");
          }
          assert.doesNotMatch(res.stderr, /PRIVATE_INLINE/);
        }),
      );
      assert.equal(existsSync(f.home), false);
    },
  );

  test(`${name}: exact patches preserve bytes and reject ambiguous, stale, and invalid changes`, async (t) => {
    const f = fixture(t, name);
    const append = { op: "append", text: "\r\nend" };
    const replace = {
      op: "replace",
      match: "old.* `detail`\r\n中文 🌙",
      text: "$& $1 $$",
    };
    const remove = { op: "delete", match: replace.text };
    for (const op of [append, replace, remove]) {
      for (const condition of [[], f.expected(null)]) {
        failure(
          f.run([f.set, "--patch", "-", ...condition], JSON.stringify(op)),
          "PATCH_DOCUMENT_MISSING",
        );
      }
    }
    assert.equal(existsSync(f.home), false);
    const before = `\uFEFF start \r\n${replace.match}\r\nlast  `;
    mkdirSync(f.home);
    writeFileSync(f.path, before);
    const patchFile = join(f.dir, "-");
    writeFileSync(patchFile, JSON.stringify(replace));
    const replaced = f.ok([
      f.set,
      "--patch",
      `.${sep}-`,
      ...f.expected(f.cid()),
    ]);
    assert.deepEqual(replaced, {
      ok: true,
      cleared: false,
      ...(name === "soul" ? { path: f.path } : {}),
    });
    assert.equal(
      readFileSync(f.path, "utf8"),
      `\uFEFF start \r\n${replace.text}\r\nlast  `,
    );
    f.patch(remove, f.cid());
    f.patch(append, f.cid());
    const after = "\uFEFF start \r\n\r\nlast  \r\nend";
    assert.equal(readFileSync(f.path, "utf8"), after);
    const old = f.cid();
    f.patch({ op: "append", text: " " }, old);
    const head = f.cid();
    failure(
      f.run(
        [f.set, "--patch", "-", ...f.expected(old)],
        JSON.stringify({ op: "delete", match: "last" }),
      ),
      "INTERACTION_CAS_CONFLICT",
      { expectedCid: old, headCid: head },
    );
    assert.equal(readFileSync(f.path, "utf8"), `${after} `);

    writeFileSync(f.path, "aaa PRIVATE_BODY two two");
    const source = readFileSync(f.path);
    for (const op of ["delete", "replace"]) {
      for (const [match, code] of [
        ["PRIVATE_MATCH", "PATCH_TARGET_NOT_FOUND"],
        ["aa", "PATCH_TARGET_AMBIGUOUS"],
        ["two", "PATCH_TARGET_AMBIGUOUS"],
      ]) {
        const res = f.run(
          [f.set, "--patch=-"],
          JSON.stringify({
            op,
            match,
            ...(op === "replace" ? { text: "PRIVATE_TEXT" } : {}),
          }),
        );
        failure(res, code);
        assert.doesNotMatch(res.stderr, /PRIVATE_|\.md\.lock|preferences\.md/);
        assert.deepEqual(readFileSync(f.path), source);
      }
    }
    for (const input of [
      '{"PRIVATE_JSON":',
      "[]",
      "{}",
      '{"op":"unknown"}',
      '{"op":"append","text":"a","match":"b"}',
      '{"op":"append","text":0}',
      '{"op":"replace","match":"a"}',
      '{"op":"delete","match":""}',
      '{"op":"append","text":"\\uD800"}',
    ]) {
      const res = f.run([f.set, "--patch=-"], input);
      failure(res, "INVALID_PATCH");
      assert.doesNotMatch(res.stderr, /PRIVATE_|\.md\.lock|preferences\.md/);
      assert.deepEqual(readFileSync(f.path), source);
    }
    failure(f.run([f.set, "--patch=-"], Buffer.from([255])), "INVALID_UTF8");
    for (const inputPath of [f.dir, join(f.dir, "PRIVATE_MISSING")]) {
      const res = f.run([f.set, "--patch", inputPath]);
      failure(res, "INPUT_FAILED");
      assert.doesNotMatch(res.stderr, /PRIVATE_MISSING/);
    }
    assert.deepEqual(readFileSync(f.path), source);
    const preload = join(f.dir, "fail-rename.mjs");
    writeFileSync(
      preload,
      `
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
const rename = fs.renameSync;
fs.renameSync = (src, dst) => {
  if (dst === ${JSON.stringify(f.path)} && fs.existsSync(${JSON.stringify(f.lock)})) {
    throw new Error("PRIVATE_STACK");
  }
  return rename(src, dst);
};
syncBuiltinESMExports();
`,
    );
    const res = f.run([f.set, "--patch=-"], JSON.stringify(append), {
      nodeArgs: ["--import", pathToFileURL(preload).href],
    });
    failure(res, "WRITE_FAILED");
    assert.doesNotMatch(res.stderr, /PRIVATE_|\.md\.lock|preferences\.md/);
    assert.deepEqual(readFileSync(f.path), source);
    assertInteractionHomeAfterLock(f.home, `${name}.md`, true);
    f.patch({ op: "delete", match: source.toString() }, f.cid());
    assert.deepEqual(readFileSync(f.path), Buffer.alloc(0));
    f.patch({ op: "append", text: "\n" }, f.cid());
    assert.equal(readFileSync(f.path, "utf8"), "\n");
  });

  test(
    `${name}: two real processes serialize create, replace, patch and clear`,
    { timeout: 45000 },
    async (t) => {
      const f = fixture(t, name);
      const from = (text) => ({ mode: "--from", input: text, final: text });
      const patch = (text) => ({
        mode: "--patch",
        input: JSON.stringify({ op: "append", text }),
        final: `base\n${text}`,
      });
      for (const [left, right, create] of [
        [from("a\n"), from("b\n"), true],
        [from("a\n"), from("b\n"), false],
        [patch("A"), from("b\n"), false],
        [patch("A"), patch("B"), false],
        [{ mode: "--clear", final: null }, patch("B"), false],
      ]) {
        if (!create) {
          mkdirSync(f.home, { recursive: true });
          writeFileSync(f.path, "base\n");
        }
        const base = create ? null : await computeFileCid(f.path);
        const entries = [left, right];
        const waiting = entries.map(({ mode }) =>
          mode === "--clear"
            ? null
            : waitingForInput(t, f, [f.set, mode, "-", ...f.expected(base)]),
        );
        await Promise.all(waiting.filter(Boolean).map(({ ready }) => ready));
        const running = waiting.map(
          (entry) =>
            entry ?? startCli(t, f, [f.set, "--clear", ...f.expected(base)]),
        );
        waiting.forEach((entry, i) => entry?.child.stdin.end(entries[i].input));
        const results = await Promise.all(running.map(({ done }) => done));
        assert.deepEqual(results.map(({ status }) => status).sort(), [0, 1]);
        const winner = entries[results.findIndex(({ status }) => status === 0)];
        const headCid =
          winner.final === null ? null : await computeFileCid(f.path);
        failure(
          results.find(({ status }) => status === 1),
          "INTERACTION_CAS_CONFLICT",
          { expectedCid: base, headCid },
        );
        if (winner.final === null) assert.equal(existsSync(f.path), false);
        else assert.equal(readFileSync(f.path, "utf8"), winner.final);
        assertInteractionHomeAfterLock(
          f.home,
          `${name}.md`,
          winner.final !== null,
        );
      }
    },
  );

  test(
    `${name}: stdin wait does not hold a lock or hide another session's update`,
    { timeout: 20000 },
    async (t) => {
      const f = fixture(t, name);
      f.setFrom("original\n", null);
      const base = f.cid();
      const first = waitingForInput(t, f, [
        f.set,
        "--patch",
        "-",
        ...f.expected(base),
      ]);
      await first.ready;
      assert.equal(existsSync(f.lock), false);
      f.setFrom("other session\n", base);
      const headCid = f.cid();
      first.child.stdin.end('{"op":"append","text":"loser"}');
      failure(await first.done, "INTERACTION_CAS_CONFLICT", {
        expectedCid: base,
        headCid,
      });
      assert.equal(readFileSync(f.path, "utf8"), "other session\n");
      f.patch({ op: "append", text: "next" }, headCid);
      assert.equal(readFileSync(f.path, "utf8"), "other session\nnext");
    },
  );
}

test("Master help exposes both CID contracts; Worker help and dispatch describe only draft rework", () => {
  function help(args) {
    const res = spawnSync(process.execPath, [bin, ...args, "--help"], {
      env: cleanEnv,
      encoding: "utf8",
    });
    assert.equal(res.status, 0, res.stderr);
    return res.stdout;
  }
  const master = help([]);
  for (const doc of ["soul", "preferences"]) {
    assert.match(
      master,
      new RegExp(
        `set-${doc}\\s+\\(--from <file\\|-> \\| --patch <file\\|-> \\| --clear\\) \\[--expected-cid <cid\\|none>\\]`,
      ),
    );
    assert.ok(master.includes(`show-${doc} --json`));
  }
  assert.match(master, /null only if missing; an empty file still has a CID/);
  assert.match(master, /conditional --from, --patch, or --clear/);
  assert.match(master, /none requires a missing file/);
  assert.match(master, /INTERACTION_CAS_CONFLICT[\s\S]*retry with the new CID/);
  assert.match(
    master,
    /append \(text\), replace \(match, text\), or\s+delete \(match\)/,
  );
  assert.match(master, /append does not create a file/);
  const worker = help(["worker"]);
  const prompt = composeDispatchPrompt({
    role: "dev",
    taskId: "18",
    stageId: "implementation",
    action: "propose",
    rejectionReason: "Second paragraph only.",
  });
  for (const text of [master, worker, prompt]) {
    assert.match(text, /prepare-draft/);
    assert.match(text, /proposalId\/CID/);
    assert.match(text, /<file\|->/);
  }
  for (const text of [worker, prompt]) {
    assert.doesNotMatch(text, /(?:show|set)-(?:soul|preferences)|<cid\|none>/);
    assert.match(text, /explain any full rewrite/i);
    assert.match(text, /never shared Wiki|not shared Wiki/);
  }
  for (const text of [master, worker]) {
    assert.match(text, /strict UTF-8/);
    assert.match(text, /At most one option/);
    assert.match(text, /single-quoted here-string/);
  }
});

test("single-paragraph stage rework keeps other passages and files byte-for-byte", async (t) => {
  const dir = tempDir(t);
  const original = join(dir, "original");
  const draft = join(dir, "draft");
  mkdirSync(original);
  mkdirSync(draft);
  const paragraphs = [
    "First paragraph.",
    "Timeout: 5 seconds.",
    "Third paragraph.",
  ];
  const revised = "Timeout: 15 seconds.";
  for (const [version, middle] of [
    [original, paragraphs[1]],
    [draft, revised],
  ]) {
    writeFileSync(
      join(version, "index.md"),
      `${paragraphs[0]}\n\n${middle}\n\n${paragraphs[2]}\n`,
    );
    writeFileSync(
      join(version, "diagram.svg"),
      '<svg xmlns="http://www.w3.org/2000/svg"/>\n',
    );
  }
  const oldDiagram = join(original, "diagram.svg");
  const newDiagram = join(draft, "diagram.svg");
  assert.deepEqual(readFileSync(oldDiagram), readFileSync(newDiagram));
  assert.equal(
    await computeFileCid(oldDiagram),
    await computeFileCid(newDiagram),
  );
  assert.notEqual(
    await computeDirectoryCid(original),
    await computeDirectoryCid(draft),
  );
  const diff = spawnSync(
    "git",
    [
      "--no-pager",
      "diff",
      "--no-index",
      "--no-color",
      "--no-ext-diff",
      "--no-textconv",
      "--",
      original,
      draft,
    ],
    {
      encoding: "utf8",
      env: cleanEnv,
    },
  );
  assert.ifError(diff.error);
  assert.equal(diff.status, 1, diff.stderr);
  const changes = diff.stdout
    .split(/\r?\n/)
    .filter((line) => /^[+-](?![+-])/.test(line));
  assert.deepEqual(changes, [`-${paragraphs[1]}`, `+${revised}`]);
});
