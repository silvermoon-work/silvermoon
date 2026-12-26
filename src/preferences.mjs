import { mkdirSync, readFileSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { atomicWriteSync } from "./atomic-write.mjs";
import { decodeStrictUtf8 } from "./cli-shared.mjs";
import { getSilvermoonHome } from "./config.mjs";
import { interactionWriteHint, lstatIfPresent } from "./interaction-files.mjs";

export function preferencesError(action, code, hint) {
  return Object.assign(new Error(`${action} ${code}: ${hint}`), { code });
}

function invalidOptions(action) {
  return preferencesError(
    action,
    "INVALID_OPTIONS",
    "Use the user-only interface; specify either text or clear for updates.",
  );
}

export function preferencesReplacement(text) {
  return text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}

export function preferencesPath(action) {
  try {
    return join(getSilvermoonHome(), "preferences.md");
  } catch {
    throw preferencesError(
      action,
      "INVALID_HOME",
      "Set SILVERMOON_HOME to a valid directory.",
    );
  }
}

export function inspectPreferences(action, path) {
  let stat;
  try {
    stat = lstatIfPresent(path);
  } catch {
    throw preferencesError(
      action,
      "ACCESS_FAILED",
      "Check directory and file permissions.",
    );
  }
  if (stat && !stat.isFile()) {
    throw preferencesError(
      action,
      "NOT_REGULAR_FILE",
      "Remove the non-regular entry; use a regular file, not a link.",
    );
  }
  return stat !== null;
}

export function readPreferencesBytes(
  action,
  path,
  present = inspectPreferences(action, path),
) {
  if (!present) return null;
  try {
    return readFileSync(path);
  } catch {
    throw preferencesError(
      action,
      "READ_FAILED",
      "Check permissions or use --clear to remove the file.",
    );
  }
}

export function preferencesView(bytes) {
  if (bytes === null) return { present: false, active: false, effective: "" };
  let effective;
  try {
    effective = preferencesReplacement(decodeStrictUtf8(bytes));
  } catch {
    throw preferencesError(
      "show-preferences",
      "INVALID_UTF8",
      "Save the file as UTF-8 or use --clear.",
    );
  }
  return { present: true, active: Boolean(effective.trim()), effective };
}

export function resolvePreferences(...args) {
  const action = "show-preferences";
  if (args.length) throw invalidOptions(action);
  return preferencesView(readPreferencesBytes(action, preferencesPath(action)));
}

function validateUpdateOptions(options, allowed) {
  if (
    !options ||
    typeof options !== "object" ||
    ![null, Object.prototype].includes(Object.getPrototypeOf(options)) ||
    Reflect.ownKeys(options).some((key) => !allowed.includes(key)) ||
    (options.clear !== undefined && typeof options.clear !== "boolean")
  ) {
    throw invalidOptions("set-preferences");
  }
}

export function commitPreferences(path, content, present) {
  const action = "set-preferences";
  if (content !== null) {
    try {
      mkdirSync(dirname(path), { recursive: true });
      atomicWriteSync(path, content, { mode: 0o600 });
    } catch (cause) {
      throw Object.assign(
        preferencesError(action, "WRITE_FAILED", interactionWriteHint(cause)),
        { cause },
      );
    }
  } else if (present) {
    try {
      unlinkSync(path);
    } catch (error) {
      if (error?.code !== "ENOENT") {
        throw preferencesError(
          action,
          "CLEAR_FAILED",
          "Check directory permissions and retry --clear.",
        );
      }
    }
  }
  return { cleared: content === null };
}

export function preparePreferencesUpdate(options = {}) {
  const action = "set-preferences";
  validateUpdateOptions(options, ["clear"]);
  const { clear = false } = options;
  const path = preferencesPath(action);
  inspectPreferences(action, path);
  return (text) => {
    if (clear ? text !== undefined : typeof text !== "string") {
      throw invalidOptions(action);
    }
    return commitPreferences(
      path,
      clear ? null : preferencesReplacement(text),
      inspectPreferences(action, path),
    );
  };
}

export function setPreferences(options = {}) {
  validateUpdateOptions(options, ["clear", "text"]);
  const { text, clear } = options;
  if (clear ? text !== undefined : typeof text !== "string") {
    throw invalidOptions("set-preferences");
  }
  return preparePreferencesUpdate({ clear })(text);
}
