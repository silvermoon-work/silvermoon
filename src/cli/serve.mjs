import { isIP } from "node:net";
import { parseArgs } from "node:util";
import {
  decodeStrictUtf8,
  digestToken,
  getDefaultProjectsDir,
  isLoopback,
  MAX_TOKEN_BYTES,
  readRegularFile,
  startStatusServer,
  validBearerToken,
} from "../lib/core.mjs";

const usage =
  "Usage: silvermoon serve [--host <ip>] [--port <n>] [--token <file|->]";

function parse(argv) {
  const { values, tokens } = parseArgs({
    args: argv,
    options: {
      host: { type: "string", default: "127.0.0.1" },
      port: { type: "string", default: "8787" },
      token: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
    tokens: true,
  });
  const names = new Set();
  for (const token of tokens) {
    if (token.kind !== "option" || names.has(token.name)) {
      throw new Error("Invalid serve options.");
    }
    names.add(token.name);
  }
  const { host, port } = values;
  if (
    !isIP(host) ||
    host.includes("%") ||
    !/^[0-9]+$/.test(port) ||
    Number(port) < 1 ||
    Number(port) > 65535
  ) {
    throw new Error("Invalid host or port.");
  }
  return { ...values, port: Number(port) };
}

async function readStdinToken() {
  const chunks = [];
  let length = 0;
  for await (const chunk of process.stdin) {
    length += chunk.length;
    if (length > MAX_TOKEN_BYTES) throw new Error("Token is too large.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, length);
}

async function readToken(source) {
  const bytes =
    source === "-"
      ? await readStdinToken()
      : readRegularFile(source, { limit: MAX_TOKEN_BYTES });
  if (bytes.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))) {
    throw new Error("Token source contains a BOM.");
  }
  const text = decodeStrictUtf8(bytes).replace(/\r?\n$/, "");
  if (!validBearerToken(text)) throw new Error("Invalid Bearer token.");
  return digestToken(text);
}

export async function runServeCli(argv) {
  function fail(message) {
    console.error(`silvermoon serve: ${message}`);
    process.exitCode = 1;
  }

  let options;
  try {
    options = parse(argv);
  } catch {
    return fail(`invalid arguments. ${usage}`);
  }
  if (options.help) {
    console.log(`${usage}\n  --help, -h   Show this help.`);
    return;
  }
  let tokenDigest;
  if (options.token !== undefined) {
    try {
      tokenDigest = await readToken(options.token);
    } catch {
      return fail("invalid or unreadable token source.");
    }
  }
  let projectsDir;
  try {
    projectsDir = getDefaultProjectsDir();
  } catch {
    return fail("invalid Silvermoon storage configuration.");
  }

  let service;
  function stop() {
    void service.close().finally(removeSignals);
  }
  function removeSignals() {
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }
  try {
    service = await startStatusServer({
      host: options.host,
      port: options.port,
      projectsDir,
      tokenDigest,
      onError() {
        fail("HTTP server failed.");
        stop();
      },
    });
  } catch (error) {
    const reasons = {
      EADDRINUSE: "address already in use.",
      EADDRNOTAVAIL: "address not available.",
      EACCES: "permission denied binding address.",
    };
    return fail(
      Object.hasOwn(reasons, error?.code)
        ? reasons[error.code]
        : "could not bind address.",
    );
  }
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  const { address, family, port } = service.address;
  const authority =
    family === "IPv6" ? `[${address}]:${port}` : `${address}:${port}`;
  console.log(
    `silvermoon serve listening on http://${authority} (Bearer authentication ${tokenDigest ? "enabled" : "disabled"})`,
  );
  if (!tokenDigest && !isLoopback(address)) {
    console.error(
      "WARNING: anonymous non-loopback listener; restrict network access. Wildcard binds are not Tailnet-only.",
    );
  }
}
