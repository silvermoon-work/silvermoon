import { execFile } from "node:child_process";
import { lstatSync, readdirSync, realpathSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { delimiter, extname, isAbsolute, join, resolve } from "node:path";
import { promisify } from "node:util";
import { computeDirectoryCid } from "./cid.mjs";
import { parseCheckJson } from "./check-json.mjs";
import { makeError } from "./errors.mjs";

const execute = promisify(execFile);
export const isObjectCid = (cid) =>
  typeof cid === "string" && /^bafybei[a-z2-7]{51}[aeimquy4]$/.test(cid);

export function assertObjectCid(cid) {
  if (!isObjectCid(cid))
    throw makeError(
      "OBJECT_CID_INVALID",
      "Expected a canonical UnixFS directory CID.",
    );
  return cid;
}

const binding = (cid) => `/silvermoon/objects/${assertObjectCid(cid)}`;

export function ipabInvocation(env = process.env) {
  const configured = env.IPAB_CLI_ENTRY;
  const stateDir = env.IPAB_STATE_DIR;
  if (
    (configured !== undefined && !isAbsolute(configured)) ||
    (stateDir !== undefined && !isAbsolute(stateDir))
  )
    throw makeError(
      "IPAB_CONFIG",
      "IPAB_CLI_ENTRY and IPAB_STATE_DIR must be absolute paths.",
    );
  const candidates = configured
    ? [configured]
    : (env.PATH ?? "")
        .split(delimiter)
        .filter(isAbsolute)
        .flatMap((dir) =>
          process.platform === "win32"
            ? [
                join(dir, "ipab.exe"),
                join(dir, "node_modules", "@ipab", "cli", "dist", "main.js"),
              ]
            : [join(dir, "ipab")],
        );
  for (const path of candidates) {
    if (!lstatSync(path, { throwIfNoEntry: false })) continue;
    const entry = realpathSync(path);
    if (!lstatSync(entry).isFile()) continue;
    const ext = extname(entry).toLowerCase();
    const javascript = [".js", ".mjs", ".cjs"].includes(ext);
    if (!javascript && process.platform === "win32" && ext !== ".exe") continue;
    if ([".cmd", ".bat", ".ps1"].includes(ext)) continue;
    return {
      command: javascript ? process.execPath : entry,
      prefix: [
        ...(javascript ? [entry] : []),
        ...(stateDir ? ["--state-dir", resolve(stateDir)] : []),
      ],
    };
  }
  throw makeError(
    "IPAB_CLI_MISSING",
    "Install IPAB or set IPAB_CLI_ENTRY to its absolute JavaScript entry or native executable.",
  );
}

function decodeError(value) {
  const code = value?.error?.code;
  return typeof code === "string" && /^[A-Z0-9_.-]{1,80}$/i.test(code)
    ? code
    : null;
}

async function runIpab(
  args,
  {
    cid,
    timeout = 120_000,
    help = false,
    signal,
    strict = false,
    invocation = ipabInvocation(),
  } = {},
) {
  signal?.throwIfAborted();
  const { command, prefix } = invocation;
  const operation = args.slice(0, 2).join(" ");
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) =>
      /^(?:path|pathext|systemroot|windir|temp|tmp|tmpdir|home|userprofile|appdata|localappdata|xdg_data_home|xdg_state_home|xdg_cache_home|xdg_config_home|ipab_state_dir|ipab_kernel_bin)$/i.test(
        key,
      ),
    ),
  );
  let stdout;
  let failed;
  let closed;
  try {
    const pending = execute(
      command,
      [...prefix, ...args, help ? "--help" : "--json"],
      {
        cwd: homedir(),
        env,
        windowsHide: true,
        shell: false,
        timeout,
        signal,
        ...(signal ? { killSignal: "SIGKILL" } : {}),
        maxBuffer: 4 * 1024 * 1024,
      },
    );
    if (signal)
      closed = new Promise((resolve) => pending.child.once("close", resolve));
    ({ stdout } = await pending);
  } catch (error) {
    if (signal?.aborted) await closed;
    signal?.throwIfAborted();
    failed = error;
    stdout = error.stdout;
  }

  if (help && !failed) return stdout;
  let value;
  if (stdout) {
    try {
      value = strict ? parseCheckJson(stdout, 1024 * 1024) : JSON.parse(stdout);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
  }
  if (
    failed ||
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    "error" in value
  ) {
    const hint =
      failed?.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER"
        ? "OUTPUT_LIMIT"
        : failed?.killed
          ? "TIMEOUT"
          : typeof failed?.code === "string" &&
              /^[A-Z0-9_]{1,40}$/.test(failed.code)
            ? `PROCESS_${failed.code}`
            : Number.isInteger(failed?.code)
              ? `EXIT_${failed.code}`
              : "INVALID_RESPONSE";
    const reason = decodeError(value) ?? hint;
    throw makeError(
      "IPAB_OPERATION_FAILED",
      `ipab ${operation}${cid ? ` (${cid})` : ""}: ${reason}. Check the configured local IPAB Store and retry.`,
      { operation, cid, reason },
    );
  }
  return value;
}

export function localIpabTrustReader(env = process.env) {
  const invocation = ipabInvocation(env);
  if (!env.IPAB_STATE_DIR)
    throw makeError(
      "CHECK_TRUST_CONFIG",
      "Checks require an explicit local IPAB_STATE_DIR.",
    );
  const call = (args, signal) =>
    runIpab(args, { signal, strict: true, invocation, timeout: 5000 });
  return {
    status: (signal) => call(["host", "status"], signal),
    inspect: (signal) => call(["trust", "inspect"], signal),
    evaluate: (cid, signal) =>
      call(["trust", "evaluate", assertObjectCid(cid)], signal),
    list: ({ cid, after, limit }, signal) =>
      call(
        [
          "trust",
          "list",
          assertObjectCid(cid),
          "--limit",
          String(limit),
          ...(after === null ? [] : ["--after", after]),
        ],
        signal,
      ),
  };
}

const forbiddenPath = /[\\:%*?"<>|#\x7f]/u;
const hasControl = (name) => [...name].some((char) => char.charCodeAt(0) < 32);
const reservedName = /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/iu;
const ignored = new Set([".git", ".DS_Store"]);

export function inspectObjectTree(
  root,
  { strict = false, source = false, onFile } = {},
) {
  if (!lstatSync(root).isDirectory())
    throw makeError("OBJECT_TREE_UNSAFE", "Expected a real object directory.");
  let incompatiblePath = null;
  function visit(dir, parent) {
    const names = new Set();
    for (const name of readdirSync(dir)) {
      const path = parent ? `${parent}/${name}` : name;
      if (ignored.has(name)) {
        if (source) continue;
        throw makeError(
          "OBJECT_TREE_UNSAFE",
          `Unexpected excluded object entry: ${JSON.stringify(path)}.`,
        );
      }
      const alias = name.toLowerCase().replace(/[ .]+$/u, "");
      if (names.has(alias) || reservedName.test(name))
        throw makeError(
          "OBJECT_TREE_UNSAFE",
          `Ambiguous object path: ${JSON.stringify(path)}.`,
        );
      names.add(alias);
      if (
        !incompatiblePath &&
        (path.length > 1024 ||
          forbiddenPath.test(name) ||
          hasControl(name) ||
          /[. ]$/u.test(name))
      )
        incompatiblePath = path;
      const full = join(dir, name);
      const stat = lstatSync(full);
      if (stat.isDirectory()) visit(full, path);
      else if (!stat.isFile() || stat.nlink !== 1)
        throw makeError(
          "OBJECT_TREE_UNSAFE",
          `Expected a regular file or directory: ${JSON.stringify(path)}.`,
        );
      else onFile?.(stat.size);
    }
  }
  visit(root, "");
  if (strict && incompatiblePath)
    throw makeError(
      "IPAB_PATH_INVALID",
      `IPAB does not support object path ${JSON.stringify(incompatiblePath)}.`,
    );
  return incompatiblePath;
}

export async function verifyObjectTree(dir, cid) {
  inspectObjectTree(dir);
  const actual = await computeDirectoryCid(dir);
  if (actual !== cid)
    throw makeError(
      "OBJECT_CORRUPTED",
      `Immutable object ${cid} failed integrity verification (computed ${actual}).`,
    );
}

export async function checkoutIpabObject(
  cid,
  destination,
  { signal, verify = verifyObjectTree } = {},
) {
  assertObjectCid(cid);
  if (lstatSync(destination, { throwIfNoEntry: false }))
    throw makeError(
      "OBJECT_DESTINATION_EXISTS",
      "Object checkout destination must not exist.",
    );
  let result;
  try {
    result = await runIpab(["fs", "get", `ipfs://${cid}`, "-o", destination], {
      cid,
      signal,
    });
  } catch (error) {
    if (
      ["NOT_FOUND", "store.not_found", "content.not_found"].includes(
        error.details?.reason,
      )
    )
      throw makeError(
        "OBJECT_NOT_FOUND",
        `IPAB has no immutable object for ${cid}.`,
        error.details,
      );
    throw error;
  }
  if (result.cid !== cid || !["directory", "bundle"].includes(result.kind))
    throw makeError(
      "IPAB_READBACK_INVALID",
      `IPAB returned an unexpected object for ${cid}.`,
    );
  const checked = await verify(destination, cid);
  signal?.throwIfAborted();
  return checked;
}

export async function inspectIpabRetention(cid, { signal } = {}) {
  const path = binding(cid);
  let stat;
  try {
    stat = await runIpab(["fs", "stat", path], { cid, signal });
  } catch (error) {
    if (error.details?.reason === "NOT_FOUND") return { status: "unbound" };
    throw error;
  }
  if (stat.path !== path || typeof stat.cid !== "string" || !stat.cid)
    throw makeError("IPAB_BINDING_INVALID", `Invalid IPAB stat for ${cid}.`);
  return stat.cid === cid
    ? { status: "bound" }
    : { status: "conflict", actualCid: stat.cid };
}

export async function verifyIpabRetention(cid, { signal } = {}) {
  const { status } = await inspectIpabRetention(cid, { signal });
  if (status === "unbound")
    throw makeError(
      "IPAB_BINDING_MISSING",
      `IPAB retention path for ${cid} is not bound.`,
    );
  if (status === "conflict")
    throw makeError(
      "IPAB_BINDING_CONFLICT",
      `IPAB retention path does not point to ${cid}; it was not overwritten.`,
    );
  const staging = await mkdtemp(join(tmpdir(), "silvermoon-ipab-"));
  try {
    await checkoutIpabObject(cid, join(staging, "tree"), { signal });
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

export async function persistIpabObject(
  dir,
  { expectedCid, bundle = true, signal } = {},
) {
  signal?.throwIfAborted();
  inspectObjectTree(dir, { strict: true });
  const cid = await computeDirectoryCid(dir);
  if (expectedCid && cid !== expectedCid)
    throw makeError(
      "OBJECT_CORRUPTED",
      `Cannot migrate ${expectedCid}: computed ${cid}.`,
    );
  const path = binding(cid);
  if (bundle) {
    const receipt = await runIpab(["bundle", "import", dir], { cid, signal });
    if (receipt.kind !== "bundle-import" || receipt.cid !== cid)
      throw makeError(
        "IPAB_IMPORT_INVALID",
        `IPAB imported a different object than ${cid}.`,
      );
  }
  let receipt;
  let bindFailure;
  try {
    receipt = await runIpab(["fs", "set", path, bundle ? cid : dir], {
      cid,
      signal,
    });
  } catch (error) {
    if (error.code !== "IPAB_OPERATION_FAILED") throw error;
    bindFailure = error;
  }
  if (receipt && (receipt.path !== path || receipt.cid !== cid))
    throw makeError(
      "IPAB_BINDING_INVALID",
      `IPAB returned an unexpected binding for ${cid}.`,
    );
  try {
    await verifyIpabRetention(cid, { signal });
  } catch (error) {
    if (bindFailure && error.code === "IPAB_BINDING_MISSING") throw bindFailure;
    throw error;
  }
  return cid;
}

function ipabCommand(args) {
  const { command, prefix } = ipabInvocation();
  const quote = (arg) =>
    `'${arg.replaceAll("'", process.platform === "win32" ? "''" : "'\\''")}'`;
  return `${process.platform === "win32" ? "& " : ""}${[command, ...prefix].map(quote).join(" ")} ${args.join(" ")}`;
}

export function ipabDiffCommand(base, target) {
  return ipabCommand([
    "bundle",
    "diff",
    assertObjectCid(base),
    assertObjectCid(target),
    "--json",
  ]);
}

export async function compareIpabObjects(base, target) {
  const result = await runIpab(
    ["bundle", "diff", assertObjectCid(base), assertObjectCid(target)],
    { timeout: 15_000 },
  );
  if (
    result.version !== 1 ||
    result.baseCid !== base ||
    result.targetCid !== target ||
    !Array.isArray(result.added) ||
    !Array.isArray(result.removed) ||
    !Array.isArray(result.modified) ||
    !Array.isArray(result.manifestChanges)
  )
    throw makeError(
      "IPAB_DIFF_INVALID",
      "IPAB returned an invalid bundle diff response.",
    );
}

export async function probeIpab() {
  await Promise.all(
    [
      ["bundle", "import"],
      ["fs", "set"],
      ["fs", "stat"],
      ["fs", "get"],
    ].map((args) => runIpab(args, { help: true, timeout: 5000 })),
  );
  const notReady = (details) =>
    makeError(
      "IPAB_HOST_NOT_READY",
      `Check the configured local IPAB Store and start its Host: ${ipabCommand(["host", "run"])}`,
      details,
    );
  let status;
  try {
    status = await runIpab(["host", "status"], { timeout: 5000 });
  } catch (error) {
    if (error.code !== "IPAB_OPERATION_FAILED") throw error;
    throw notReady(error.details);
  }
  if (status.watchdog?.state !== "healthy" || status.trustUnavailable !== false)
    throw notReady();
  let diff = true;
  try {
    await runIpab(["bundle", "diff"], { help: true, timeout: 5000 });
  } catch (error) {
    if (error.code !== "IPAB_OPERATION_FAILED") throw error;
    diff = false;
  }
  return { diff };
}

export async function createObjectScratch(parent) {
  await mkdir(parent, { recursive: true, mode: 0o700 });
  return mkdtemp(join(parent, "object-"));
}
