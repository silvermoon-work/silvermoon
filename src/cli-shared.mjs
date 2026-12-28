import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { readRegularFile } from "./read-regular-file.mjs";
import { normalizeTaskTag, normalizeTaskTagEdit } from "./task-tags.mjs";

const STRICT_UTF8_DECODER = new TextDecoder("utf-8", { fatal: true });

export const TEXT_INPUT_SPECS = Object.freeze({
  master: Object.freeze({
    "init-project": Object.freeze([
      Object.freeze({ key: "goal", required: false }),
    ]),
    "export-preset": Object.freeze([
      Object.freeze({ key: "description", required: false }),
    ]),
    "create-task": Object.freeze([
      Object.freeze({ key: "description", required: false }),
    ]),
    "add-directive": Object.freeze([
      Object.freeze({ key: "text", required: true }),
    ]),
    "approve-stage": Object.freeze([
      Object.freeze({ key: "confirmation", required: true }),
      Object.freeze({ key: "comment", required: false }),
    ]),
    "reject-stage": Object.freeze([
      Object.freeze({ key: "reason", required: true }),
      Object.freeze({ key: "confirmation", required: false }),
    ]),
    "deactivate-task": Object.freeze([
      Object.freeze({ key: "reason", required: false }),
    ]),
    "close-task": Object.freeze([
      Object.freeze({ key: "reason", required: true }),
    ]),
    "retry-stage": Object.freeze([
      Object.freeze({ key: "reason", required: true }),
    ]),
    "pause-runner": Object.freeze([
      Object.freeze({ key: "reason", required: false }),
    ]),
    "set-role-model": Object.freeze([
      Object.freeze({ key: "reason", required: false }),
    ]),
    "set-soul": Object.freeze([
      Object.freeze({ key: "from", required: false }),
      Object.freeze({ key: "patch", required: false }),
    ]),
    "set-preferences": Object.freeze([
      Object.freeze({ key: "from", required: false }),
      Object.freeze({ key: "patch", required: false }),
    ]),
  }),
  worker: Object.freeze({
    andon: Object.freeze([Object.freeze({ key: "reason", required: true })]),
    "create-task": Object.freeze([
      Object.freeze({ key: "description", required: false }),
    ]),
    "approve-stage": Object.freeze([
      Object.freeze({ key: "comment", required: false }),
    ]),
    "reject-stage": Object.freeze([
      Object.freeze({ key: "reason", required: true }),
    ]),
  }),
});

const TEXT_INPUT_CANDIDATE_KEYS = new Set([
  "goal",
  "description",
  "text",
  "confirmation",
  "comment",
  "reason",
  "from",
  "patch",
]);

function isTextCandidateKey(key) {
  if (TEXT_INPUT_CANDIDATE_KEYS.has(key)) return true;
  if (key.endsWith("-file")) {
    return TEXT_INPUT_CANDIDATE_KEYS.has(key.slice(0, -5));
  }
  return false;
}

function makeTextInputError(code, message, details) {
  const err = new Error(message);
  err.code = code;
  if (details !== undefined) err.details = details;
  return err;
}

export function decodeStrictUtf8(bytes, sourceLabel = "input") {
  try {
    return STRICT_UTF8_DECODER.decode(bytes);
  } catch (cause) {
    throw makeTextInputError(
      "INVALID_UTF8",
      `Failed to decode ${sourceLabel} as strict UTF-8: ${cause.message}`,
      { source: sourceLabel },
    );
  }
}

export function planTextInputs(cli, command, flags) {
  const cliTable = TEXT_INPUT_SPECS[cli];
  if (!cliTable || !command) return [];

  if (
    cli === "master" &&
    command === "set-soul" &&
    Object.prototype.hasOwnProperty.call(flags, "text") &&
    flags.text !== undefined
  ) {
    throw makeTextInputError(
      "INVALID_TEXT_INPUT",
      "set-soul: --text was removed; use --from <file|-> (- reads stdin).",
      { command, flag: "--text" },
    );
  }

  if (
    cli === "master" &&
    command === "set-soul" &&
    Object.prototype.hasOwnProperty.call(flags, "text-file") &&
    flags["text-file"] !== undefined
  ) {
    throw makeTextInputError(
      "INVALID_TEXT_INPUT",
      "set-soul: --text-file is not supported; use --from <file|-> (- reads stdin).",
      { command, flag: "--text-file" },
    );
  }

  const specs = cliTable[command];
  if (!specs) return [];

  const plan = [];
  for (const spec of specs) {
    const aliasKey = `${spec.key}-file`;
    if (
      Object.prototype.hasOwnProperty.call(flags, aliasKey) &&
      flags[aliasKey] !== undefined
    ) {
      throw makeTextInputError(
        "INVALID_TEXT_INPUT",
        `${command}: --${aliasKey} is not supported; use --${spec.key} <file|-> (- reads stdin).`,
        { command, flag: `--${aliasKey}` },
      );
    }

    const raw = flags[spec.key];
    if (raw === undefined) {
      if (spec.required) {
        throw makeTextInputError(
          "INVALID_TEXT_INPUT",
          `${command} requires --${spec.key} <file|-> (- reads stdin).`,
          { command, flag: `--${spec.key}` },
        );
      }
      continue;
    }

    if (Array.isArray(raw)) {
      throw makeTextInputError(
        "INVALID_TEXT_INPUT",
        `${command}: --${spec.key} cannot be specified more than once; expected a single <file|->.`,
        { command, flag: `--${spec.key}` },
      );
    }

    if (typeof raw === "boolean") {
      throw makeTextInputError(
        "INVALID_TEXT_INPUT",
        `${command}: --${spec.key} requires a value; expected <file|-> (- reads stdin).`,
        { command, flag: `--${spec.key}` },
      );
    }

    const source = String(raw);
    if (source.length === 0 || !source.trim()) {
      throw makeTextInputError(
        "INVALID_TEXT_INPUT",
        `${command}: --${spec.key} cannot be empty; expected <file|-> (- reads stdin).`,
        { command, flag: `--${spec.key}` },
      );
    }

    plan.push({
      command,
      key: spec.key,
      source,
      required: spec.required,
    });
  }

  const stdinItems = plan.filter((item) => item.source === "-");
  if (stdinItems.length > 1) {
    const conflicting = stdinItems.map((item) => `--${item.key}`);
    throw makeTextInputError(
      "INVALID_TEXT_INPUT",
      `${command}: Only one stdin (-) allowed: ${conflicting.join(", ")}.`,
      { command, flags: conflicting },
    );
  }

  return plan;
}

function describeNonRegularFile(stat) {
  if (stat.isDirectory()) return "a directory";
  if (stat.isFIFO()) return "a FIFO/pipe";
  if (stat.isSocket()) return "a socket";
  if (stat.isCharacterDevice()) return "a character device";
  if (stat.isBlockDevice()) return "a block device";
  return "a non-regular file";
}

const stageReasonLimit = ({ command }) =>
  command === "andon" || command === "retry-stage" ? 4096 : undefined;

async function readStdinBytes(stdin, limit = Infinity) {
  const chunks = [];
  let length = 0;
  for await (const chunk of stdin) {
    let bytes;
    if (Buffer.isBuffer(chunk)) {
      bytes = chunk;
    } else if (chunk instanceof Uint8Array) {
      bytes = Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
    } else {
      bytes = Buffer.from(String(chunk), "utf8");
    }
    length += bytes.length;
    if (length > limit)
      throw makeTextInputError(
        "INVALID_TEXT_INPUT",
        `Input exceeds ${limit} bytes.`,
      );
    chunks.push(bytes);
  }
  return Buffer.concat(chunks, length);
}

export async function readTextInputs(
  plan,
  {
    stdin = process.stdin,
    cwd = process.cwd(),
    statSyncFn = statSync,
    readFileSyncFn = readFileSync,
  } = {},
) {
  const result = {};
  if (!plan || plan.length === 0) return result;

  const fileItems = plan.filter((item) => item.source !== "-");
  const stdinItems = plan.filter((item) => item.source === "-");
  if (stdinItems.length > 1) {
    const conflicting = stdinItems.map((item) => `--${item.key}`);
    throw makeTextInputError(
      "INVALID_TEXT_INPUT",
      `${stdinItems[0].command}: Only one stdin (-) allowed: ${conflicting.join(", ")}.`,
      { command: stdinItems[0].command, flags: conflicting },
    );
  }

  for (const item of fileItems) {
    const resolvedPath = resolve(cwd, item.source);
    let stat;
    try {
      stat = statSyncFn(resolvedPath);
    } catch (cause) {
      const code = cause?.code || "INVALID_TEXT_INPUT";
      throw makeTextInputError(
        code,
        `${item.command}: --${item.key} failed to access "${item.source}" (${resolvedPath}): ${cause.message}; expected <file|-> (- reads stdin).`,
        { command: item.command, flag: `--${item.key}`, path: item.source },
      );
    }

    if (!stat.isFile()) {
      const kind = describeNonRegularFile(stat);
      throw makeTextInputError(
        "INVALID_TEXT_INPUT",
        `${item.command}: --${item.key} path "${item.source}" (${resolvedPath}) is ${kind}, not a regular file; expected <file|-> (- reads stdin).`,
        { command: item.command, flag: `--${item.key}`, path: item.source },
      );
    }

    let bytes;
    try {
      const limit = stageReasonLimit(item);
      bytes =
        limit === undefined
          ? readFileSyncFn(resolvedPath)
          : readRegularFile(resolvedPath, { limit });
    } catch (cause) {
      const code = cause?.code || "INVALID_TEXT_INPUT";
      throw makeTextInputError(
        code,
        `${item.command}: --${item.key} failed to read "${item.source}" (${resolvedPath}): ${cause.message}; expected <file|-> (- reads stdin).`,
        { command: item.command, flag: `--${item.key}`, path: item.source },
      );
    }

    const decoded = decodeStrictUtf8(
      bytes,
      `${item.command} --${item.key} file "${item.source}"`,
    );
    if (item.required && !decoded.trim()) {
      throw makeTextInputError(
        "INVALID_TEXT_INPUT",
        `${item.command}: --${item.key} from "${item.source}" cannot be empty or whitespace-only.`,
        { command: item.command, flag: `--${item.key}`, path: item.source },
      );
    }
    result[item.key] = decoded;
  }

  if (stdinItems.length === 1) {
    const item = stdinItems[0];
    let bytes;
    try {
      bytes = await readStdinBytes(stdin, stageReasonLimit(item));
    } catch (cause) {
      const code = cause?.code || "INVALID_TEXT_INPUT";
      throw makeTextInputError(
        code,
        `${item.command}: --${item.key} failed to read stdin (-): ${cause.message}.`,
        { command: item.command, flag: `--${item.key}`, source: "stdin" },
      );
    }

    const decoded = decodeStrictUtf8(
      bytes,
      `${item.command} --${item.key} stdin (-)`,
    );
    if (item.required && !decoded.trim()) {
      throw makeTextInputError(
        "INVALID_TEXT_INPUT",
        `${item.command}: --${item.key} from stdin (-) cannot be empty or whitespace-only.`,
        { command: item.command, flag: `--${item.key}`, source: "stdin" },
      );
    }
    result[item.key] = decoded;
  }

  return result;
}

export function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--") {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (arg.startsWith("--")) {
      const eqIdx = arg.indexOf("=");
      if (eqIdx > 2) {
        const key = arg.slice(2, eqIdx);
        const val = arg.slice(eqIdx + 1);
        setFlag(flags, key, val);
      } else {
        const key = arg.slice(2);
        const next = argv[i + 1];
        if (
          next !== undefined &&
          (!next.startsWith("-") || (next === "-" && isTextCandidateKey(key)))
        ) {
          setFlag(flags, key, next);
          i += 1;
        } else {
          setFlag(flags, key, true);
        }
      }
    } else if (arg === "-h") {
      flags.help = true;
    } else {
      positionals.push(arg);
    }
  }
  return { command: positionals[0] || null, args: positionals.slice(1), flags };
}

function setFlag(flags, key, val) {
  if (!Object.hasOwn(flags, key)) {
    Object.defineProperty(flags, key, {
      value: val,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  } else if (Array.isArray(flags[key])) {
    flags[key].push(val);
  } else {
    flags[key] = [flags[key], val];
  }
}

const CREATE_TASK_LISTS = ["tags", "depends-on", "related"];
const REPEATABLE_OPTIONS = {
  master: new Map([
    ["wait-event", ["on"]],
    ["create-task", CREATE_TASK_LISTS],
    ["tag-task", ["add", "remove"]],
    ["configure-tower", ["skip", "enable"]],
    ["set-stage-approvers", ["approvers"]],
    ["import-preset", ["rename"]],
  ]),
  worker: new Map([
    ["create-task", CREATE_TASK_LISTS],
    ["enable-stage", ["stage"]],
    ["add-approver", ["approver"]],
  ]),
};

function invalidArgument(message) {
  return Object.assign(new Error(message), { code: "INVALID_ARGUMENT" });
}

export function readRepeatableOptions(cli, command, flags, args) {
  const keys = REPEATABLE_OPTIONS[cli].get(command);
  if (!keys) return {};
  if (args.length) {
    const supplied = keys.filter((key) => Object.hasOwn(flags, key));
    const options = (supplied.length ? supplied : keys)
      .map((key) => `--${key}`)
      .join(" / ");
    throw invalidArgument(
      `${command}: unexpected argument ${JSON.stringify(args[0])}. Repeat the option (${options}) with one value per occurrence.`,
    );
  }
  return Object.fromEntries(
    keys.map((key) => {
      const raw = flags[key];
      const values = raw === undefined ? [] : Array.isArray(raw) ? raw : [raw];
      return [
        key,
        values.map((value) => {
          if (typeof value !== "string" || !value.trim()) {
            throw invalidArgument(
              `Each --${key} requires one non-empty value.`,
            );
          }
          if (value.includes(",")) {
            throw invalidArgument(
              `--${key} does not accept commas. Repeat --${key} with one value per occurrence.`,
            );
          }
          if (key === "tags" || command === "tag-task") {
            try {
              return command === "tag-task"
                ? normalizeTaskTagEdit(value)
                : normalizeTaskTag(value);
            } catch (error) {
              throw invalidArgument(`--${key}: ${error.message}`);
            }
          }
          return value.trim();
        }),
      ];
    }),
  );
}

export function getFlagString(flags, key, fallback = null) {
  const v = flags[key];
  if (v === undefined || v === false || v === true) return fallback;
  return Array.isArray(v) ? String(v[v.length - 1]) : String(v);
}

export function getStrictOptionalString(
  flags,
  key,
  { allowEmpty = false } = {},
) {
  const raw = flags[key];
  if (raw === undefined) return undefined;
  if (Array.isArray(raw)) {
    throw new Error(`Flag --${key} cannot be specified more than once.`);
  }
  if (typeof raw !== "string") {
    throw new Error(`Flag --${key} requires a value.`);
  }
  if (!allowEmpty && !raw.trim()) {
    throw new Error(`Flag --${key} requires a non-empty value.`);
  }
  return raw;
}

export function getFlagInt(flags, key, fallback = null) {
  const raw = getFlagString(flags, key, null);
  if (raw === null) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Flag --${key} must be an integer, got "${raw}".`);
  }

  return parsed;
}

export function getMaxRejectionsFlag(flags) {
  const raw = getStrictOptionalString(flags, "max-rejections");
  if (raw === undefined) return undefined;
  const value = Number(raw);
  if (!/^[1-9][0-9]*$/.test(raw) || !Number.isSafeInteger(value)) {
    throw new Error("--max-rejections must be a positive safe integer.");
  }
  return value;
}

export function getRunnerConcurrencyFlag(flags, { optional = false } = {}) {
  const raw = flags.concurrency;
  if (optional && !Object.hasOwn(flags, "concurrency")) return undefined;
  const value = Number(typeof raw === "string" ? raw : NaN);
  if (
    typeof raw !== "string" ||
    !raw ||
    /[^0-9]/.test(raw) ||
    !Number.isSafeInteger(value) ||
    value < 1
  ) {
    throw Object.assign(
      new Error(
        "--concurrency must be a decimal integer in 1..9007199254740991.",
      ),
      { code: "INVALID_ARGUMENT" },
    );
  }
  return value;
}

export function getFlagBool(flags, key, fallback = false) {
  const v = flags[key];
  if (v === undefined) return fallback;
  if (typeof v === "boolean") return v;
  const raw = Array.isArray(v) ? v[v.length - 1] : v;
  if (typeof raw === "boolean") return raw;
  const lower = String(raw).trim().toLowerCase();
  if (lower === "true") return true;
  if (lower === "false") return false;
  throw new Error(
    `Flag --${key} must be a boolean (true/false), got "${raw}".`,
  );
}

export function printOutput(flags, payload, humanFormatter) {
  if (flags.json) {
    console.log(JSON.stringify(payload, null, 2));
  } else if (humanFormatter) {
    console.log(humanFormatter(payload));
  } else {
    console.log(JSON.stringify(payload, null, 2));
  }
}

export function handleCliError(flags, err) {
  const code = err?.code || "ERROR";
  const message = err?.message || String(err);
  if (flags?.json) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          code,
          error: message,
          ...(err?.details ? { details: err.details } : {}),
        },
        null,
        2,
      ),
    );
  } else {
    console.error(`[${code}] ${message}`);
    if (err?.details) {
      console.error(JSON.stringify(err.details, null, 2));
    }
  }
  process.exit(1);
}
