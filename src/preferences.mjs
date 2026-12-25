import { mkdirSync, readFileSync, unlinkSync } from "node:fs";
import { basename, join } from "node:path";
import { atomicWriteSync } from "./atomic-write.mjs";
import { decodeStrictUtf8 } from "./cli-shared.mjs";
import { getSilvermoonHome } from "./config.mjs";
import { lstatIfPresent } from "./interaction-files.mjs";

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

function normalize(text) {
  return text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}

function preferencesHome(action) {
  try {
    return getSilvermoonHome();
  } catch {
    throw preferencesError(
      action,
      "INVALID_HOME",
      "Set SILVERMOON_HOME to a valid directory.",
    );
  }
}

function inspectTarget(action, path) {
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

export function resolvePreferences(...args) {
  const action = "show-preferences";
  if (args.length) throw invalidOptions(action);
  const path = join(preferencesHome(action), "preferences.md");
  if (!inspectTarget(action, path)) {
    return { present: false, active: false, effective: "" };
  }
  let bytes;
  try {
    bytes = readFileSync(path);
  } catch {
    throw preferencesError(
      action,
      "READ_FAILED",
      "Check permissions or use --clear to remove the file.",
    );
  }
  let effective;
  try {
    effective = normalize(decodeStrictUtf8(bytes));
  } catch {
    throw preferencesError(
      action,
      "INVALID_UTF8",
      "Save the file as UTF-8 or use --clear.",
    );
  }
  return { present: true, active: Boolean(effective.trim()), effective };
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

export function preparePreferencesUpdate(options = {}) {
  const action = "set-preferences";
  validateUpdateOptions(options, ["clear"]);
  const { clear = false } = options;
  const home = preferencesHome(action);
  const path = join(home, "preferences.md");
  inspectTarget(action, path);
  return (text) => {
    if (clear ? text !== undefined : typeof text !== "string") {
      throw invalidOptions(action);
    }
    // The target may have changed while the caller was reading input.
    const present = inspectTarget(action, path);
    if (clear) {
      if (present) {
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
    } else {
      try {
        mkdirSync(home, { recursive: true });
        atomicWriteSync(path, normalize(text), { mode: 0o600 });
      } catch (cause) {
        const error = preferencesError(
          action,
          "WRITE_FAILED",
          cause?.cleanupError
            ? `${cause.code}: could not remove staging file ${basename(cause.stagingPath)} from the preferences directory (${cause.cleanupError.code}).`
            : "Check directory permissions and free space, then retry.",
        );
        throw Object.assign(error, { cause });
      }
    }
    return { cleared: clear };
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
