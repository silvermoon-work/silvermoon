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
import { computeDirectoryCid } from "../../src/cid.mjs";
import { resolveStorage } from "../../src/config.mjs";
import { probeIpab } from "../../src/ipab-store.mjs";
import { resolveObject } from "../../src/objects.mjs";
import { restoreProject } from "../../src/project-archive.mjs";

const entry = process.argv[2];
if (!entry || !isAbsolute(entry))
  throw new Error("Pass the absolute IPAB CLI JavaScript entry.");
const root = await mkdtemp(join(tmpdir(), "silvermoon ipab G0 "));
let state = join(root, "state");
const jwk = join(root, "root.jwk");
const exec = promisify(execFile);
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
  assert.deepEqual(await probeIpab(), { diff: true });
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
  assert.deepEqual(await probeIpab(), { diff: false });
  process.env.IPAB_CLI_ENTRY = entry;
  const invalidDir = join(root, "not a state directory");
  await writeFile(invalidDir, "file");
  process.env.IPAB_STATE_DIR = invalidDir;
  await assert.rejects(
    probeIpab(),
    (error) =>
      error.code === "IPAB_HOST_NOT_READY" &&
      error.message.includes(invalidDir),
  );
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
  await assert.rejects(
    probeIpab(),
    (error) =>
      error.code === "IPAB_HOST_NOT_READY" && error.message.includes(state),
  );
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
  state = join(root, "empty restore state");
  process.env.IPAB_STATE_DIR = state;
  await start();
  const storage = resolveStorage({ homeDir: join(root, "restore home") });
  const restored = await restoreProject({
    storage,
    from: archive,
    slug: "restored",
  });
  const { wikiCid, plainCid, specialCid } = JSON.parse(
    await readFile(`${archive}.json`, "utf8"),
  );
  for (const cid of [wikiCid, plainCid, specialCid])
    assert.equal(
      await computeDirectoryCid(
        await resolveObject(restored.ledgerDir, cid, { fresh: true }),
      ),
      cid,
    );
  console.log(
    "Restored a self-contained archive into an empty state directory; retained the legacy exception.",
  );
} finally {
  try {
    await stop();
  } finally {
    await chmod(jwk, 0o600);
    await rm(root, { recursive: true, force: true });
  }
}
