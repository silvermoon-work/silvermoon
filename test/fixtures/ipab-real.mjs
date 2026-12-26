import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { promisify } from "node:util";
import { gunzipSync, gzipSync } from "node:zlib";
import { computeDirectoryCid } from "../../src/cid.mjs";
import { resolveStorage } from "../../src/config.mjs";
import { resolveObject } from "../../src/objects.mjs";
import { restoreProject } from "../../src/project-archive.mjs";

const entry = process.argv[2];
if (!entry || !isAbsolute(entry))
  throw new Error("Pass the absolute IPAB CLI JavaScript entry.");
const root = await mkdtemp(join(tmpdir(), "silvermoon ipab G0 "));
let state = join(root, "state");
const jwk = join(root, "root.jwk");
const exec = promisify(execFile);
const silvermoon = join(
  import.meta.dirname,
  "..",
  "..",
  "bin",
  "silvermoon.mjs",
);
async function doctor(storageStatus, diffStatus) {
  let result;
  try {
    result = await exec(process.execPath, [silvermoon, "doctor", "--json"], {
      env: { ...process.env, SILVERMOON_HOME: join(root, "doctor home") },
      timeout: 45000,
    });
    assert.notEqual(storageStatus, "fail");
  } catch (error) {
    assert.equal(storageStatus, "fail");
    assert.equal(error.code, 3);
    result = error;
  }
  const report = JSON.parse(result.stdout);
  const storage = report.checks.find(({ id }) => id === "ipab.storage");
  assert.equal(storage.status, storageStatus);
  assert.equal(
    report.checks.find(({ id }) => id === "ipab.diff")?.status,
    diffStatus,
  );
  if (storageStatus === "fail") {
    assert.equal(storage.code, "IPAB_HOST_NOT_READY");
    assert.ok(storage.detail.includes(process.env.IPAB_STATE_DIR));
    assert.ok(storage.detail.includes("host run"));
  }
  console.log("doctor --json", storageStatus, diffStatus ?? "no diff check");
}
let host;
let kernel;
let stopped;
const cli = async (...args) => {
  const { stdout } = await exec(
    process.execPath,
    [entry, "--state-dir", state, ...args, "--json"],
    {
      timeout: 45000,
    },
  );
  const result = JSON.parse(stdout);
  console.log(args.slice(0, 2).join(" "), result.cid ?? result.version ?? "OK");
  return result;
};
async function start() {
  host = spawn(
    process.execPath,
    [
      entry,
      "--state-dir",
      state,
      "host",
      "run",
      "--init-trust",
      "--trust-root",
      jwk,
    ],
    {
      stdio: ["ignore", "ignore", "inherit"],
      windowsHide: true,
    },
  );
  stopped = new Promise((resolve) => host.once("exit", resolve));
  for (let i = 0; i < 35; i++) {
    if (host.exitCode !== null) throw new Error(`Host exited ${host.exitCode}`);
    const status = await cli("host", "status").catch((error) => {
      if (error.code !== 1 && error.code !== 2) throw error;
      return null;
    });
    if (
      status?.watchdog?.state === "healthy" &&
      status.trustUnavailable === false
    ) {
      console.log("kernel", status.kernel?.implementation?.version);
      kernel = status.watchdog.pid;
      return;
    }
    await setTimeout(300);
  }
  throw new Error("Host readiness timed out");
}
async function stop() {
  if (!host) return;
  if (host.exitCode === null) {
    try {
      await cli("host", "stop");
      await Promise.race([
        stopped,
        setTimeout(10000, null, { ref: false }).then(() => {
          throw new Error("Host did not exit");
        }),
      ]);
    } finally {
      if (host.exitCode === null) {
        host.kill();
        await stopped;
      }
    }
  }
  if (kernel) assert.throws(() => process.kill(kernel, 0), { code: "ESRCH" });
  host = null;
}

try {
  await writeFile(
    jwk,
    JSON.stringify(
      generateKeyPairSync("ed25519").publicKey.export({ format: "jwk" }),
    ),
  );
  await chmod(jwk, 0o400);
  process.env.IPAB_CLI_ENTRY = entry;
  process.env.IPAB_STATE_DIR = state;
  await start();
  await doctor("pass", "pass");
  const oldCli = join(root, "storage-only IPAB.mjs");
  await writeFile(
    oldCli,
    `
import { spawnSync } from "node:child_process";
const args = process.argv.slice(2);
if (args[2] === "bundle" && args[3] === "diff") process.exitCode = 2;
else {
  const result = spawnSync(process.execPath, [${JSON.stringify(entry)}, ...args], { stdio: "inherit" });
  process.exitCode = result.status ?? 1;
}
`,
  );
  process.env.IPAB_CLI_ENTRY = oldCli;
  await doctor("pass", "warn");
  process.env.IPAB_CLI_ENTRY = entry;
  const invalidDir = join(root, "not a state directory");
  await writeFile(invalidDir, "file");
  process.env.IPAB_STATE_DIR = invalidDir;
  await doctor("fail");
  process.env.IPAB_STATE_DIR = state;
  const objects = [];
  for (const kind of ["old bundle", "new bundle", "legacy pack"]) {
    const tree = join(root, kind);
    await mkdir(join(tree, "nested", "empty"), { recursive: true });
    await writeFile(join(tree, "index.md"), kind);
    await writeFile(join(tree, ".hidden"), "hidden");
    await writeFile(join(tree, "历史.bin"), Buffer.alloc(1_250_000, 123));
    if (kind.endsWith("bundle")) {
      await writeFile(
        join(tree, ".bundle.yaml"),
        "title: G0\nentry: index.md\ntype: .bundle-type.yaml\n",
      );
      await writeFile(
        join(tree, ".bundle-type.yaml"),
        'contentType: "text/markdown"\n',
      );
    } else await writeFile(join(tree, "pack.json"), "{}\n");
    const cid = await computeDirectoryCid(tree);
    const binding = `/silvermoon/objects/${cid}`;
    const normalBundle = kind.endsWith("bundle");
    if (normalBundle) {
      const imported = await cli("bundle", "import", tree);
      assert.equal(imported.cid, cid);
    }
    await cli("fs", "set", binding, normalBundle ? cid : tree);
    const stat = await cli("fs", "stat", binding);
    assert.equal(stat.cid, cid);
    objects.push({ kind, cid });
  }
  await stop();
  await doctor("fail");
  console.log(
    "IPAB diagnostics distinguish storage blockers from missing diff.",
  );
  await start();
  for (const { kind, cid } of objects) {
    const output = join(root, `readback ${kind}`);
    await cli("fs", "get", `ipfs://${cid}`, "-o", output);
    assert.equal(await computeDirectoryCid(output), cid);
    assert.equal(await readFile(join(output, "index.md"), "utf8"), kind);
  }
  const diff = await cli("bundle", "diff", objects[0].cid, objects[1].cid);
  assert.equal(diff.version, 1);
  assert.equal(diff.baseCid, objects[0].cid);
  assert.equal(diff.targetCid, objects[1].cid);
  assert.equal(
    diff.modified.some(({ path }) => path === "index.md"),
    true,
  );
  const archive = join(root, "migration backup.tar.gz");
  const cidsPath = join(root, "published-cids.json");
  const integration = spawn(
    process.execPath,
    ["--test", join(import.meta.dirname, "..", "ipab-store.test.mjs")],
    {
      env: { ...process.env, SM_TEST_ARCHIVE: archive, SM_TEST_CIDS: cidsPath },
      stdio: "inherit",
      windowsHide: true,
    },
  );
  const code = await new Promise((resolve, reject) => {
    integration.once("error", reject);
    integration.once("close", resolve);
  });
  assert.equal(code, 0, "Real IPAB integration suite failed");
  // Change a unique legacy object payload while its complete original is still in IPAB.
  const archived = gunzipSync(await readFile(archive));
  const { wikiCid, plainCid, specialCid } = JSON.parse(
    await readFile(`${archive}.json`, "utf8"),
  );
  const hotRead = join(root, "hot archive object");
  await cli("fs", "get", `ipfs://${plainCid}`, "-o", hotRead);
  assert.equal(await computeDirectoryCid(hotRead), plainCid);
  const payload = Buffer.from("hidden");
  // The manifest records entry names; the standalone six-byte member is padded.
  const offset = archived.indexOf(Buffer.concat([payload, Buffer.alloc(32)]));
  assert.ok(offset >= 0);
  archived[offset] ^= 1;
  const tampered = join(root, "tampered archive.tar.gz");
  await writeFile(tampered, gzipSync(archived));
  const storage = resolveStorage({ homeDir: join(root, "restore home") });
  await assert.rejects(
    restoreProject({ storage, from: tampered, slug: "tampered" }),
    { code: "ARCHIVE_INVALID" },
  );
  console.log(
    "Rejected a tampered archive while the original CID remained available.",
  );
  await stop();
  await start();
  const versions = JSON.parse(await readFile(cidsPath, "utf8"));
  assert.equal(new Set(versions).size, 10);
  for (const cid of versions) {
    const destination = join(root, `restart-${cid}`);
    await cli("fs", "get", `ipfs://${cid}`, "-o", destination);
    assert.equal(await computeDirectoryCid(destination), cid);
  }
  console.log("Rechecked all ten publication CIDs after Host restart.");
  await stop();
  for (const [from, slug] of [
    [`${archive}.legacy.tar.gz`, "legacy-restored"],
    [archive, "restored"],
  ]) {
    state = join(root, `empty state ${slug}`);
    process.env.IPAB_STATE_DIR = state;
    await start();
    const restored = await restoreProject({ storage, from, slug });
    for (const cid of [wikiCid, plainCid, specialCid])
      assert.equal(
        await computeDirectoryCid(
          await resolveObject(restored.ledgerDir, cid, { fresh: true }),
        ),
        cid,
      );
    await stop();
  }
  console.log(
    "Restored both legacy and migrated archives into separate empty state directories; retained the legacy exception.",
  );
} finally {
  try {
    await stop();
  } finally {
    await chmod(jwk, 0o600);
    await rm(root, { recursive: true, force: true });
  }
}
