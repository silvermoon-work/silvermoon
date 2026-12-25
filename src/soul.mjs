import { lstatSync, mkdirSync, readFileSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { decodeStrictUtf8 } from "./cli-shared.mjs";
import { getSilvermoonHome } from "./config.mjs";
import { atomicWriteInteractionFile } from "./interaction-files.mjs";

export const SOUL_FILENAME = "soul.md";

function makeSoulError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

export function getUserSoulPath() {
  return join(getSilvermoonHome(), SOUL_FILENAME);
}

function normalizeSoulText(text) {
  return text.replace(/\r\n?/g, "\n").trim();
}

export function isRegularSoulFile(path) {
  try {
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) {
      throw makeSoulError(
        "SOUL_SYMLINK_FORBIDDEN",
        `Soul file must not be a symbolic link: ${path}. Remove or replace it manually.`,
      );
    }
    if (!stat.isFile()) {
      throw makeSoulError(
        "SOUL_NOT_A_FILE",
        `Soul path must be a regular file: ${path}. Remove or replace it manually.`,
      );
    }
    return true;
  } catch (err) {
    if (err?.code === "ENOENT") return false;
    throw err;
  }
}

function readSoul(path, read) {
  try {
    return read();
  } catch (err) {
    if (
      err?.code === "SOUL_SYMLINK_FORBIDDEN" ||
      err?.code === "SOUL_NOT_A_FILE"
    ) {
      throw err;
    }
    throw makeSoulError(
      err?.code ?? "SOUL_READ_FAILED",
      `Cannot read Soul file ${path}: ${err.message}. Fix permissions or UTF-8 encoding, or run \`silvermoon set-soul --clear\`.`,
    );
  }
}

export function readSoulBytes(
  path,
  present = readSoul(path, () => isRegularSoulFile(path)),
) {
  return present ? readSoul(path, () => readFileSync(path)) : null;
}

export function soulView(path, bytes) {
  if (bytes === null) {
    return { path, present: false, active: false, effective: "" };
  }
  const effective = readSoul(path, () =>
    normalizeSoulText(decodeStrictUtf8(bytes, `Soul file ${path}`)),
  );
  return { path, present: true, active: effective.length > 0, effective };
}

export function readUserSoulFile(path) {
  return soulView(path, readSoulBytes(path));
}

export function soulReplacement(text) {
  const body = normalizeSoulText(text);
  return body ? `${body}\n` : null;
}

export function commitSoul(path, content, present) {
  if (content !== null) {
    mkdirSync(dirname(path), { recursive: true });
    atomicWriteInteractionFile(path, content, { restrictOwner: true });
  } else if (present) {
    try {
      unlinkSync(path);
    } catch (err) {
      if (err?.code !== "ENOENT") throw err;
    }
  }
  return { path, cleared: content === null };
}

export function resolveSoul() {
  if (arguments.length !== 0) {
    throw makeSoulError(
      "INVALID_SOUL_OPTIONS",
      "resolveSoul does not accept arguments.",
    );
  }
  return readUserSoulFile(getUserSoulPath());
}

export function setSoul(options = {}) {
  if (
    arguments.length > 1 ||
    options === null ||
    typeof options !== "object" ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(options)) ||
    Reflect.ownKeys(options).some((key) => key !== "text" && key !== "clear")
  ) {
    throw makeSoulError(
      "INVALID_SOUL_OPTIONS",
      "setSoul accepts only a Soul options object with text or clear.",
    );
  }
  const { text, clear = false } = options;
  if ((clear === true) === (text !== undefined) || typeof clear !== "boolean") {
    throw makeSoulError(
      "INVALID_SOUL_OPTIONS",
      "Specify exactly one of --from <file|-> or --clear.",
    );
  }
  if (text !== undefined && typeof text !== "string") {
    throw makeSoulError("INVALID_SOUL_TEXT", "Soul text must be a string.");
  }

  const path = getUserSoulPath();
  return commitSoul(
    path,
    clear ? null : soulReplacement(text),
    isRegularSoulFile(path),
  );
}
