import { mkdirSync, readFileSync, realpathSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";
import { decodeStrictUtf8 } from "./cli-shared.mjs";
import { getSilvermoonHome } from "./config.mjs";
import { readEvents } from "./events.mjs";
import {
  atomicWriteInteractionFile,
  lstatIfPresent,
  pathComparisonKey,
} from "./interaction-files.mjs";

const FILENAME = "preferences.md";
const MODE_PREFIX = "<!-- silvermoon-preferences-mode:";
const modeHeader = (mode) => `${MODE_PREFIX} ${mode} -->`;

export function preferencesError(action, layer, code, hint) {
  return Object.assign(new Error(`${action} ${layer} ${code}: ${hint}`), {
    code,
  });
}

function normalize(text) {
  return text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}

function canonicalDirectory(dir) {
  try {
    return pathComparisonKey(realpathSync(dir));
  } catch (error) {
    if (error?.code === "ENOENT") return pathComparisonKey(dir);
    throw error;
  }
}

function preferenceLayer(action, layer, dir) {
  const path = join(dir, FILENAME);
  let stat, canonical;
  try {
    canonical = canonicalDirectory(dir);
    stat = lstatIfPresent(path);
  } catch {
    throw preferencesError(
      action,
      layer,
      "ACCESS_FAILED",
      "Check directory and file permissions.",
    );
  }
  if (stat && !stat.isFile()) {
    throw preferencesError(
      action,
      layer,
      "NOT_REGULAR_FILE",
      "Remove the non-regular entry; use a regular file, not a link.",
    );
  }
  return { dir, path, stat, canonical, layer };
}

function preferenceLayers(action, ledgerDir) {
  let home;
  try {
    home = getSilvermoonHome();
  } catch {
    throw preferencesError(
      action,
      "user",
      "INVALID_HOME",
      "Set SILVERMOON_HOME to a valid directory.",
    );
  }
  if (ledgerDir !== null) {
    try {
      if (typeof ledgerDir !== "string" || !ledgerDir.trim()) throw new Error();
      ledgerDir = resolve(ledgerDir);
      const [initialization] = readEvents(ledgerDir);
      if (
        initialization?.type !== "project.initialized" ||
        typeof initialization.payload?.slug !== "string" ||
        !initialization.payload.slug.trim()
      ) {
        throw new Error();
      }
    } catch {
      throw preferencesError(
        action,
        "project",
        "INVALID_PROJECT",
        "Select an initialized project with --ledger or --project.",
      );
    }
  }
  const user = preferenceLayer(action, "user", home);
  const project =
    ledgerDir === null ? null : preferenceLayer(action, "project", ledgerDir);
  if (
    project &&
    (user.canonical === project.canonical ||
      (user.stat &&
        project.stat &&
        user.stat.dev === project.stat.dev &&
        user.stat.ino === project.stat.ino))
  ) {
    throw preferencesError(
      action,
      "project",
      "FILE_CONFLICT",
      "Use distinct directories and independent files for user and project preferences.",
    );
  }
  return { user, project };
}

function readLayer(action, { path, stat, layer }) {
  if (!stat) return { body: "", mode: "extend" };
  let bytes;
  try {
    bytes = readFileSync(path);
  } catch {
    throw preferencesError(
      action,
      layer,
      "READ_FAILED",
      "Check permissions or use --clear to remove the file.",
    );
  }
  let text;
  try {
    text = normalize(decodeStrictUtf8(bytes));
  } catch {
    throw preferencesError(
      action,
      layer,
      "INVALID_UTF8",
      "Save the file as UTF-8 or use --clear.",
    );
  }
  const firstLine = text.split("\n", 1)[0];
  if (layer === "project" && firstLine.startsWith(MODE_PREFIX)) {
    const mode = ["extend", "replace"].find(
      (value) => firstLine === modeHeader(value),
    );
    if (!mode) {
      throw preferencesError(
        action,
        layer,
        "INVALID_HEADER",
        "Fix the first-line mode header (extend or replace) or use --clear.",
      );
    }
    return { body: text.slice(firstLine.length).trim(), mode };
  }
  return { body: text.trim(), mode: "extend" };
}

export function resolvePreferences({ ledgerDir = null } = {}) {
  const action = "show-preferences";
  const { user, project } = preferenceLayers(action, ledgerDir);
  const userContent = readLayer(action, user);
  const projectContent = project ? readLayer(action, project) : null;
  const mode = projectContent?.mode ?? "extend";
  const parts = [
    ...(mode !== "replace" && userContent.body
      ? [["user", userContent.body]]
      : []),
    ...(projectContent?.body ? [["project", projectContent.body]] : []),
  ];
  return {
    user: { present: user.stat !== null },
    project: project ? { present: project.stat !== null } : null,
    mode,
    sources: parts.map(([layer]) => layer),
    active: parts.length > 0,
    effective: parts.map(([, body]) => body).join("\n\n"),
  };
}

// Validate the destination before a CLI caller consumes stdin.
export function preparePreferencesUpdate({
  scope,
  ledgerDir = null,
  mode,
  clear = false,
}) {
  const action = "set-preferences";
  if (scope !== "user" && scope !== "project") {
    throw preferencesError(
      action,
      "arguments",
      "INVALID_OPTIONS",
      "Specify --scope user or project.",
    );
  }
  if (
    (scope === "project") !== (ledgerDir !== null) ||
    (mode !== undefined && (scope !== "project" || clear))
  ) {
    throw preferencesError(
      action,
      scope,
      "INVALID_OPTIONS",
      "Use a project selector and optional --mode only for project writes; --clear takes no mode.",
    );
  }
  if (mode !== undefined && mode !== "extend" && mode !== "replace") {
    throw preferencesError(
      action,
      scope,
      "INVALID_MODE",
      "Use --mode extend or replace.",
    );
  }
  const { user, project } = preferenceLayers(action, ledgerDir);
  const target = project ?? user;
  const current = clear ? null : readLayer(action, target);
  return (text) => {
    if (clear ? text !== undefined : typeof text !== "string") {
      throw preferencesError(
        action,
        scope,
        "INVALID_OPTIONS",
        "Specify --from <file|-> or --clear, not both.",
      );
    }
    if (clear) {
      if (target.stat) {
        try {
          unlinkSync(target.path);
        } catch (error) {
          if (error?.code !== "ENOENT") {
            throw preferencesError(
              action,
              scope,
              "CLEAR_FAILED",
              "Check directory permissions and retry --clear.",
            );
          }
        }
      }
      return { scope, cleared: true, mode: null };
    }
    const body = normalize(text).trim();
    const finalMode = project ? (mode ?? current.mode) : null;
    if (project && body.startsWith(MODE_PREFIX)) {
      throw preferencesError(
        action,
        scope,
        "INVALID_HEADER",
        "Supply the body only; use --mode to set the header.",
      );
    }
    const content = finalMode
      ? `${modeHeader(finalMode)}\n${body ? `${body}\n` : ""}`
      : `${body}\n`;
    try {
      if (!project) mkdirSync(target.dir, { recursive: true });
      atomicWriteInteractionFile(target.path, content, { restrictOwner: true });
    } catch {
      throw preferencesError(
        action,
        scope,
        "WRITE_FAILED",
        "Check directory permissions and free space, then retry.",
      );
    }
    return { scope, cleared: false, mode: finalMode };
  };
}

export function setPreferences({ text, ...options } = {}) {
  return preparePreferencesUpdate(options)(text);
}
