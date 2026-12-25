import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { after, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as core from "../lib/core.mjs";

const skillRoot = fileURLToPath(new URL("../", import.meta.url));
const silvermoonBin = join(skillRoot, "bin", "silvermoon.mjs");
const tmpRoot = join(
  skillRoot,
  ".test-tmp",
  `soul-${process.pid}-${Date.now()}`,
);
after(() => rmSync(tmpRoot, { recursive: true, force: true }));

function fixture(name) {
  const dir = join(tmpRoot, name);
  const fakeHome = join(dir, "os-home");
  mkdirSync(fakeHome, { recursive: true });
  const home = join(dir, "silvermoon-home");
  const path = join(home, "soul.md");
  const env = {
    ...Object.fromEntries(
      Object.entries(process.env).filter(
        ([key]) => !key.startsWith("SILVERMOON_"),
      ),
    ),
    HOME: fakeHome,
    USERPROFILE: fakeHome,
    SILVERMOON_HOME: home,
  };
  function run(args, { input, overrides, nodeArgs = [] } = {}) {
    const result = spawnSync(
      process.execPath,
      [...nodeArgs, silvermoonBin, ...args],
      {
        env: { ...env, ...overrides },
        encoding: "utf8",
        input,
        timeout: 30_000,
      },
    );
    if (result.error) throw result.error;
    return result;
  }
  function ok(args, options) {
    const result = run(args, options);
    assert.equal(result.status, 0, result.stderr);
    return args.includes("--json") ? JSON.parse(result.stdout) : result.stdout;
  }
  return { dir, fakeHome, home, path, run, ok };
}

async function shown(path, present, effective = "") {
  const cid = present ? await core.computeFileCid(path) : null;
  return { ok: true, path, present, active: effective !== "", effective, cid };
}

it("reports unset, empty and cleared user Soul without creating a home on clear", async () => {
  const { home, path, ok } = fixture("unset");
  assert.deepEqual(ok(["show-soul", "--json"]), await shown(path, false));
  assert.equal(
    ok(["show-soul"]).trimEnd(),
    `User soul: ${path}\nStatus:    未启用`,
  );
  assert.deepEqual(ok(["set-soul", "--clear", "--json"]), {
    ok: true,
    path,
    cleared: true,
  });
  assert.equal(existsSync(home), false);
  mkdirSync(home);
  writeFileSync(path, " \r\n\t");
  assert.deepEqual(ok(["show-soul", "--json"]), await shown(path, true));
  assert.deepEqual(
    ok(["set-soul", "--from", "-", "--json"], { input: " \r\n\t" }),
    {
      ok: true,
      path,
      cleared: true,
    },
  );
  assert.equal(existsSync(path), false);
  assert.deepEqual(ok(["show-soul", "--json"]), await shown(path, false));
  ok(["set-soul", "--from", "-"], { input: "tone" });
  ok(["set-soul", "--clear"]);
  assert.deepEqual(ok(["show-soul", "--json"]), await shown(path, false));
});

it("shows the same user Soul across projects and replaces it without touching legacy files", async () => {
  const { dir, fakeHome, path, ok, run } = fixture("projects");
  const defaultHome = join(fakeHome, ".silvermoon");
  mkdirSync(defaultHome);
  writeFileSync(join(defaultHome, "soul.md"), "fake home sentinel");
  const ledgers = [];
  const legacy = new Map();
  for (const [slug, mode] of [
    ["proj-a", "extend"],
    ["proj-b", "replace"],
  ]) {
    const ledger = join(dir, slug);
    await core.initProject({ ledgerDir: ledger, slug, goal: "isolation" });
    ledgers.push(ledger);
    const legacyPath = join(ledger, "soul.md");
    const bytes = Buffer.from(
      `<!-- silvermoon-soul-mode: ${mode} -->\n${slug} sentinel`,
    );
    writeFileSync(legacyPath, bytes);
    legacy.set(legacyPath, bytes);
  }
  const first = "First `tone` $var\n第二行 🌙\nA\uFEFFB";
  const inputFile = join(dir, "input.md");
  writeFileSync(
    inputFile,
    `\uFEFF  ${first.replace("\n", "\r\n").replace("\nA", "\rA")}  \r\n`,
  );
  const mutation = ["set-soul", "--from", inputFile];
  assert.deepEqual(ok([...mutation, "--json"]), {
    ok: true,
    path,
    cleared: false,
  });
  assert.equal(ok(mutation).includes("First"), false);
  assert.deepEqual(readFileSync(path), Buffer.from(`${first}\n`));
  const check = async (body, contexts) => {
    const expected = await shown(path, true, body);
    for (const ledger of contexts) {
      const options = { overrides: { SILVERMOON_LEDGER: ledger } };
      assert.deepEqual(ok(["show-soul", "--json"], options), expected);
      assert.equal(
        ok(["show-soul"], options).trimEnd(),
        `User soul: ${path}\nStatus:    已启用\n\n${body}`,
      );
    }
  };
  await check(first, [undefined, ...ledgers]);
  const second = "Replacement user tone";
  assert.deepEqual(
    ok(["set-soul", "--from", "-", "--json"], {
      input: second,
      overrides: { SILVERMOON_LEDGER: ledgers[0] },
    }),
    { ok: true, path, cleared: false },
  );
  await check(second, ledgers);

  for (const mode of ["replace", "invalid"]) {
    const body = `<!-- silvermoon-soul-mode: ${mode} -->\nOrdinary Markdown`;
    writeFileSync(path, body);
    await check(body, ledgers);
  }
  const malformedPath = join(ledgers[1], "soul.md");
  const malformed = Buffer.from([0xff, 0xfe, 0x80]);
  writeFileSync(malformedPath, malformed);
  legacy.set(malformedPath, malformed);
  const selected = { overrides: { SILVERMOON_LEDGER: ledgers[1] } };
  ok(["set-soul", "--from", "-"], { ...selected, input: second });
  await check(second, ledgers);
  ok(["set-soul", "--clear"], selected);
  for (const ledger of ledgers) {
    assert.deepEqual(
      ok(["show-soul", "--json"], { overrides: { SILVERMOON_LEDGER: ledger } }),
      await shown(path, false),
    );
  }
  for (const [file, bytes] of legacy)
    assert.deepEqual(readFileSync(file), bytes);
  for (const value of ["", "  "]) {
    const res = run(["show-soul", "--json"], {
      overrides: { SILVERMOON_HOME: value },
    });
    assert.equal(res.status, 1);
    assert.match(JSON.parse(res.stderr).error, /SILVERMOON_HOME/);
  }
});

it("defaults to the isolated home and never falls back to the ledger", async () => {
  const { dir, fakeHome, ok } = fixture("default-home");
  const ledger = join(dir, "legacy");
  await core.initProject({
    ledgerDir: ledger,
    slug: "legacy",
    goal: "isolation",
  });
  const legacyPath = join(ledger, "soul.md");
  const legacy = Buffer.from("Legacy persona\n");
  writeFileSync(legacyPath, legacy);
  const path = join(fakeHome, ".silvermoon", "soul.md");
  const options = {
    overrides: { SILVERMOON_HOME: undefined, SILVERMOON_LEDGER: ledger },
  };
  assert.deepEqual(
    ok(["show-soul", "--json"], options),
    await shown(path, false),
  );
  assert.deepEqual(
    ok(["set-soul", "--from", "-", "--json"], {
      ...options,
      input: "User persona",
    }),
    { ok: true, path, cleared: false },
  );
  assert.deepEqual(
    ok(["show-soul", "--json"], options),
    await shown(path, true, "User persona"),
  );
  assert.deepEqual(ok(["set-soul", "--clear", "--json"], options), {
    ok: true,
    path,
    cleared: true,
  });
  assert.equal(existsSync(path), false);
  assert.deepEqual(
    ok(["show-soul", "--json"], options),
    await shown(path, false),
  );
  assert.deepEqual(readFileSync(legacyPath), legacy);
});

it("exports the user-only core API and rejects invalid mutations before touching disk", () => {
  for (const key of [
    "resolveSoul",
    "setSoul",
    "getUserSoulPath",
    "SOUL_FILENAME",
  ]) {
    assert.ok(Object.hasOwn(core, key), key);
  }
  for (const key of [
    "getProjectSoulPath",
    "SOUL_MODES",
    "SOUL_MODE_PREFIX",
    "assertValidSoulMode",
  ]) {
    assert.equal(Object.hasOwn(core, key), false, key);
  }
  assert.throws(() => core.setSoul(), /--from.*--clear/);
  assert.throws(
    () => core.setSoul({ text: "x", clear: true }),
    /--from.*--clear/,
  );
  for (const text of [123, null])
    assert.throws(() => core.setSoul({ text }), /must be a string/);
});

it("rejects legacy core Soul calls before reading or changing the user file", () => {
  const { home, path } = fixture("legacy-core-options");
  const previousHome = process.env.SILVERMOON_HOME;
  process.env.SILVERMOON_HOME = home;
  try {
    mkdirSync(home);
    const original = Buffer.from("\uFEFFOriginal user tone\r\n");
    writeFileSync(path, original);
    const legacy = { scope: "project", ledgerDir: home, mode: "replace" };
    const invalid = { code: "INVALID_SOUL_OPTIONS" };
    for (const options of [
      { ...legacy, text: "replacement" },
      { ...legacy, clear: true },
      { scope: "project", clear: true },
      { ledgerDir: home, text: "replacement" },
      { mode: "replace", text: "replacement" },
    ]) {
      assert.throws(() => core.setSoul(options), invalid);
      assert.deepEqual(readFileSync(path), original);
    }

    // A directory would raise SOUL_NOT_A_FILE if resolution got as far as I/O.
    rmSync(path);
    mkdirSync(path);
    for (const args of [[{ ledgerDir: home }], [home], [undefined]]) {
      assert.throws(() => core.resolveSoul(...args), invalid);
    }
    assert.throws(() => core.resolveSoul(), { code: "SOUL_NOT_A_FILE" });
  } finally {
    if (previousHome === undefined) delete process.env.SILVERMOON_HOME;
    else process.env.SILVERMOON_HOME = previousHome;
  }
});

it("reports encoding and read errors without fallback or disclosing either Soul", () => {
  const { dir, home, path, ok, run } = fixture("read-errors");
  const ledger = join(dir, "legacy");
  mkdirSync(home);
  mkdirSync(ledger);
  const legacyPath = join(ledger, "soul.md");
  const legacy = Buffer.from("LEGACY_PROJ_SENTINEL_READ");
  writeFileSync(legacyPath, legacy);
  const opts = { overrides: { SILVERMOON_LEDGER: ledger } };
  const badUtf8 = Buffer.from([0xff, 0xfe, 0x61]);
  writeFileSync(path, badUtf8);
  for (const args of [["show-soul"], ["show-soul", "--json"]]) {
    const res = run(args, opts);
    assert.equal(res.status, 1);
    const error = args.includes("--json")
      ? JSON.parse(res.stderr).error
      : res.stderr;
    assert.ok(error.includes(path));
    assert.match(error, /UTF-8/);
    assert.equal(res.stdout, "");
    assert.equal(res.stderr.includes(legacy.toString()), false);
    assert.deepEqual(readFileSync(path), badUtf8);
    assert.deepEqual(readFileSync(legacyPath), legacy);
  }
  ok(["set-soul", "--clear"], opts);
  assert.equal(existsSync(path), false);
  assert.deepEqual(readFileSync(legacyPath), legacy);

  const user = Buffer.from("USER_UNREADABLE_SENTINEL");
  writeFileSync(path, user);
  const preload = join(dir, "deny-read.mjs");
  writeFileSync(
    preload,
    `
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
const read = fs.readFileSync;
fs.readFileSync = (path, ...args) => {
  if (path === ${JSON.stringify(path)}) {
    throw Object.assign(new Error("Permission denied"), { code: "EACCES" });
  }
  return read(path, ...args);
};
syncBuiltinESMExports();
`,
  );
  const res = run(["show-soul", "--json"], {
    ...opts,
    nodeArgs: ["--import", pathToFileURL(preload).href],
  });
  assert.equal(res.status, 1);
  assert.equal(res.stdout, "");
  const failure = JSON.parse(res.stderr);
  assert.equal(failure.ok, false);
  assert.equal(failure.code, "EACCES");
  assert.ok(failure.error.includes(path));
  assert.match(failure.error, /Fix permissions.*set-soul --clear/);
  for (const body of [user, legacy])
    assert.equal(res.stderr.includes(body.toString()), false);
  assert.deepEqual(readFileSync(path), user);
  assert.deepEqual(readFileSync(legacyPath), legacy);
});

for (const kind of ["directory", "symlink"]) {
  it(`refuses to read, overwrite or clear a Soul ${kind}`, (t) => {
    const { dir, home, path, run } = fixture(kind);
    const target = join(dir, "target.md");
    mkdirSync(home);
    writeFileSync(target, "untouched");
    if (kind === "directory") {
      mkdirSync(path);
    } else {
      try {
        symlinkSync(target, path, "file");
      } catch (err) {
        if (!["EPERM", "EACCES", "ENOSYS", "ENOTSUP"].includes(err.code))
          throw err;
        t.skip(`Cannot create symlinks: ${err.code}`);
        return;
      }
    }
    for (const args of [
      ["show-soul"],
      ["set-soul", "--from", "-"],
      ["set-soul", "--clear"],
    ]) {
      const res = run([...args, "--json"], { input: "replacement" });
      assert.equal(res.status, 1);
      assert.equal(
        JSON.parse(res.stderr).code,
        kind === "directory" ? "SOUL_NOT_A_FILE" : "SOUL_SYMLINK_FORBIDDEN",
      );
      assert.ok(existsSync(path));
      assert.equal(readFileSync(target, "utf8"), "untouched");
    }
  });
}

function snapshotEvents(ledger) {
  const dir = join(ledger, "events");
  return Object.fromEntries(
    readdirSync(dir).map((file) => [file, readFileSync(join(dir, file))]),
  );
}

it("keeps user Soul out of live Runner/Worker dispatches, all-role reviews, state, events and deliverables", async () => {
  const { dir, home, ok, run } = fixture("runner");
  const ledger = join(dir, "ledger");
  const adapter = "mock-soul-iso";
  const sentinels = [
    "USER_SOUL_SENTINEL_YINYUE_7788",
    "LEGACY_PROJ_SOUL_SENTINEL_9900",
  ];
  const overrides = { SILVERMOON_EVENT_SEGMENT_SIZE: "3" };
  const receiptPath = join(dir, "receipt.json");
  const fixturePath = join(dir, "fixture.json");
  const scriptPath = join(dir, "adapter.mjs");
  writeFileSync(fixturePath, JSON.stringify({ sentinels, receiptPath }));
  writeFileSync(
    scriptPath,
    `
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { composeDispatchPrompt } from ${JSON.stringify(new URL("../lib/core.mjs", import.meta.url).href)};
const { sentinels, receiptPath } = JSON.parse(readFileSync(process.argv[2], "utf8"));
const receipt = { stdinChecked: false, promptChecked: false, workerCallsChecked: 0, leakedBoundaries: [] };
function check(text, boundary) {
  if (sentinels.some((sentinel) => text.includes(sentinel))) {
    receipt.leakedBoundaries.push(boundary);
    writeFileSync(receiptPath, JSON.stringify(receipt));
    console.error(boundary);
    process.exit(1);
  }
}
const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const raw = Buffer.concat(chunks).toString("utf8");
check(raw, "stdin_packet");
const pkt = JSON.parse(raw);
check(JSON.stringify(pkt), "parsed_packet");
receipt.stdinChecked = true;
check(composeDispatchPrompt(pkt), "composed_prompt");
receipt.promptChecked = true;
function worker(command, args = []) {
  const result = spawnSync(process.execPath, [
    pkt.cliPath, "worker", "--as", pkt.role, "--ledger", pkt.ledgerDir,
    command, "--task", String(pkt.taskId), ...args, "--json",
  ], { encoding: "utf8" });
  check(result.stdout ?? "", "worker_stdout");
  check(result.stderr ?? "", "worker_stderr");
  receipt.workerCallsChecked += 1;
  if (result.status !== 0) throw new Error("Worker command failed: " + command);
  return JSON.parse(result.stdout);
}
if (pkt.action === "propose") {
  const draft = worker("prepare-draft", ["--stage", pkt.stageId]);
  writeFileSync(join(draft.deliverableDir, "index.md"), "# Safe fixture deliverable\\n");
  worker("propose-stage", ["--stage", pkt.stageId, "--from", draft.deliverableDir, "--summary", "Fixture"]);
  worker("commit-context", ["--from", draft.draftDir, "--cleanup"]);
} else if (pkt.action === "review") {
  worker("approve-stage", ["--stage", pkt.stageId, "--proposal", String(pkt.expectedProposalId)]);
} else {
  throw new Error("Unexpected action");
}
writeFileSync(receiptPath, JSON.stringify(receipt));
`,
  );
  mkdirSync(home);
  writeFileSync(
    join(home, "config.json"),
    JSON.stringify({
      adapters: {
        [adapter]: {
          executable: process.execPath,
          args: [scriptPath, fixturePath],
        },
      },
    }),
  );
  await core.initProject({
    ledgerDir: ledger,
    slug: "iso-proj",
    goal: "isolation",
  });
  await core.importPreset({
    ledgerDir: ledger,
    presetRef: "software-dev",
    skillRoot,
  });
  const roles = ["pm", "arch", "dev", "qa"];
  for (const role of roles) {
    await core.setRoleModel({
      ledgerDir: ledger,
      harness: adapter,
      role,
      model: `model-${role}`,
    });
  }
  const created = await core.createTask({
    ledgerDir: ledger,
    title: "Four-role isolation",
    templateId: "feature",
    workspace: { mode: "none" },
  });
  await core.setStageApprovers({
    ledgerDir: ledger,
    taskId: created.id,
    stageId: "tech-design",
    approvers: ["dev"],
  });
  await core.activateTask({ ledgerDir: ledger, taskId: created.id });
  writeFileSync(join(ledger, "soul.md"), sentinels[1]);
  ok(["set-soul", "--from", "-"], { input: sentinels[0] });
  assert.equal(ok(["show-soul", "--json"]).effective, sentinels[0]);

  const state = () => core.loadLedgerState(ledger);
  const stages = () => state().tasks.get(created.id).tower.stages;
  const seen = new Set();
  const assertPrivate = (text, boundary) => {
    for (const sentinel of sentinels)
      assert.ok(!text.includes(sentinel), boundary);
  };
  function step(role, action, stageId) {
    const next = ok([
      "next-action",
      "--ledger",
      ledger,
      "--adapter",
      adapter,
      "--json",
    ]);
    assert.equal(next.kind, "dispatch", next.message);
    assertPrivate(JSON.stringify(next), "computeNextAction packet");
    const pkt = next.parallelizable[0];
    assert.deepEqual(
      [pkt.role, pkt.action, pkt.stageId],
      [role, action, stageId],
    );
    assertPrivate(core.composeDispatchPrompt(pkt), "computed prompt");
    rmSync(receiptPath, { force: true });
    const result = run(
      [
        "run",
        "--ledger",
        ledger,
        "--adapter",
        adapter,
        "--max-steps",
        "1",
        "--json",
      ],
      { overrides },
    );
    assertPrivate(result.stdout, "Runner stdout");
    assertPrivate(result.stderr, "Runner stderr");
    assert.equal(result.status, 0, result.stderr);
    const { dispatches } = JSON.parse(result.stdout);
    assert.equal(dispatches.length, 1);
    assert.equal(dispatches[0].outcome, "completed");
    assert.ok(dispatches[0].matchedEvent);
    const receipt = JSON.parse(readFileSync(receiptPath, "utf8"));
    assert.equal(receipt.stdinChecked, true);
    assert.equal(receipt.promptChecked, true);
    assert.ok(receipt.workerCallsChecked >= 1);
    assert.deepEqual(receipt.leakedBoundaries, []);
    assert.ok(
      stages().find((stage) => stage.stageId === stageId).currentProposalId,
    );
    seen.add(`${role}:${action}`);
  }

  step("pm", "propose", "requirements");
  const proposal = stages()[0].currentProposalId;
  ok(
    [
      "approve-stage",
      "--ledger",
      ledger,
      "--task",
      created.id,
      "--stage",
      "requirements",
      "--proposal",
      String(proposal),
      "--confirmation",
      "-",
    ],
    { input: "Fixture human approval", overrides },
  );
  const consensus = stages()[0].currentConsensusId;
  assert.ok(consensus);
  const events = snapshotEvents(ledger);
  assert.ok(Object.hasOwn(events, "current.jsonl"));
  assert.ok(Object.keys(events).length >= 2, "expected sealed segments");
  const seq = state().latestSeq;
  for (const [args, input] of [
    [["--from", "-"], `${sentinels[0]}_V2`],
    [["--clear"], undefined],
    [["--from", "-"], sentinels[0]],
  ]) {
    ok(["set-soul", ...args], { input, overrides });
    assert.deepEqual(snapshotEvents(ledger), events);
    assert.equal(state().latestSeq, seq);
    assert.equal(stages()[0].currentConsensusId, consensus);
  }
  for (const [proposer, reviewer, stageId] of [
    ["arch", "dev", "tech-design"],
    ["qa", "pm", "test-plan"],
    ["dev", "arch", "implementation"],
    ["dev", null, "landing"],
    ["dev", "qa", "deployment"],
  ]) {
    step(proposer, "propose", stageId);
    if (reviewer) step(reviewer, "review", stageId);
    assert.ok(
      stages().find((stage) => stage.stageId === stageId).currentConsensusId,
    );
  }
  for (const role of roles) {
    assert.ok(seen.has(`${role}:propose`));
    assert.ok(seen.has(`${role}:review`));
  }
  for (const args of [
    ["show-status", "--adapter", adapter],
    ["show-task", "--task", created.id],
  ]) {
    assertPrivate(
      JSON.stringify(ok([...args, "--ledger", ledger, "--json"])),
      args[0],
    );
  }
  for (const [file, bytes] of Object.entries(snapshotEvents(ledger))) {
    assertPrivate(bytes.toString("utf8"), file);
  }
  for (const stage of stages().filter(
    ({ currentConsensusId }) => currentConsensusId,
  )) {
    const content = readFileSync(
      join(ledger, "tasks", created.id, stage.deliverable, "index.md"),
      "utf8",
    );
    assertPrivate(content, stage.deliverable);
  }
});
