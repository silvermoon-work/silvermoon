import { randomUUID } from "node:crypto";
import {
  closeSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { decodeStrictUtf8 } from "./cli-shared.mjs";
import { getSilvermoonHome } from "./config.mjs";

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

function isRegularSoulFile(path) {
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

export function readUserSoulFile(path) {
  try {
    if (!isRegularSoulFile(path)) {
      return { path, present: false, active: false, effective: "" };
    }
    const effective = normalizeSoulText(
      decodeStrictUtf8(readFileSync(path), `Soul file ${path}`),
    );
    return { path, present: true, active: effective.length > 0, effective };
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

function atomicWriteSoulFile(path, content) {
  isRegularSoulFile(path);
  const dir = dirname(path);
  mkdirSync(dir, { recursive: true });
  const tmpPath = join(dir, `.${SOUL_FILENAME}.tmp-${randomUUID()}`);
  const fd = openSync(tmpPath, "wx", 0o600);
  try {
    try {
      writeFileSync(fd, content, "utf8");
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(tmpPath, path);
  } catch (err) {
    rmSync(tmpPath, { force: true });
    throw err;
  }
}

function removeSoulFileIfExists(path) {
  if (!isRegularSoulFile(path)) return;
  try {
    unlinkSync(path);
  } catch (err) {
    if (err?.code !== "ENOENT") throw err;
  }
}

export function resolveSoul() {
  return readUserSoulFile(getUserSoulPath());
}

export function setSoul({ text, clear = false } = {}) {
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
  const body = clear ? "" : normalizeSoulText(text);
  if (!body) {
    removeSoulFileIfExists(path);
    return { path, cleared: true };
  }

  atomicWriteSoulFile(path, `${body}\n`);
  return { path, cleared: false };
}
