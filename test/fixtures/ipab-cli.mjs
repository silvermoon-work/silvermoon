import {
  cp,
  link,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";

const [, , stateFlag, state, family, operation, ...args] = process.argv;
if (stateFlag !== "--state-dir")
  throw new Error("Fixture requires an isolated state directory.");
const objects = join(state, "objects");
const object = (cid) => join(objects, cid);
const binding = (path) => join(state, "bindings", path.split("/").at(-1));
const write = (result) => console.log(JSON.stringify(result));
async function importTree(dir) {
  // Only tree imports need the bundled UnixFS importer.
  const { computeDirectoryCid } = await import("../../lib/core.mjs");
  const cid = await computeDirectoryCid(dir);
  await mkdir(objects, { recursive: true });
  const scratch = await mkdtemp(join(objects, ".import-"));
  try {
    const tree = join(scratch, "tree");
    await cp(dir, tree, { recursive: true });
    try {
      await rename(tree, object(cid));
    } catch (error) {
      if (!["EEXIST", "ENOTEMPTY", "EPERM"].includes(error.code)) throw error;
      if ((await computeDirectoryCid(object(cid))) !== cid) throw error;
    }
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
  return cid;
}

try {
  if (args.includes("--help")) {
    console.log("Fixture help");
  } else if (family === "host" && operation === "status") {
    write({ watchdog: { state: "healthy" }, trustUnavailable: false });
  } else if (family === "bundle" && operation === "import") {
    write({ kind: "bundle-import", cid: await importTree(args[0]) });
  } else if (family === "fs" && operation === "set") {
    const [path, source] = args;
    const cid = source.startsWith("bafybei")
      ? source
      : await importTree(source);
    const file = binding(path);
    await mkdir(dirname(file), { recursive: true });
    const scratch = await mkdtemp(join(dirname(file), ".bind-"));
    try {
      const sourceFile = join(scratch, "cid");
      await writeFile(sourceFile, cid, { flag: "wx" });
      await link(sourceFile, file);
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
    write({ path, cid });
  } else if (family === "fs" && operation === "stat") {
    const [path] = args;
    write({ path, cid: await readFile(binding(path), "utf8") });
  } else if (family === "fs" && operation === "rm") {
    const [path, flag, expected] = args;
    const file = binding(path);
    if (flag !== "--expect" || (await readFile(file, "utf8")) !== expected)
      throw new Error("Fixture removal requires the matching CID.");
    await rm(file);
    write({ path });
  } else if (family === "fs" && operation === "get") {
    const cid = args[0].slice("ipfs://".length);
    await cp(object(cid), args[2], {
      recursive: true,
      force: false,
      errorOnExist: true,
    });
    write({ cid, kind: "directory" });
  } else if (family === "bundle" && operation === "diff") {
    const [baseCid, targetCid] = args;
    await readFile(join(object(baseCid), ".bundle.yaml"));
    await readFile(join(object(targetCid), ".bundle.yaml"));
    write({
      version: 1,
      baseCid,
      targetCid,
      added: [],
      removed: [],
      modified: [],
      manifestChanges: [],
    });
  } else {
    throw new Error("Unrecognized fixture command.");
  }
} catch (error) {
  write({
    error: {
      code:
        error.code === "ENOENT"
          ? "NOT_FOUND"
          : (error.code ?? "FIXTURE_FAILED"),
    },
  });
  process.exitCode = 1;
}
