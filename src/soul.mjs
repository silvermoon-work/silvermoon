import { randomUUID } from "node:crypto";
import {
  chmodSync,
  closeSync,
  existsSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, normalize, resolve } from "node:path";
import { decodeStrictUtf8 } from "./cli-shared.mjs";
import { getSilvermoonHome } from "./config.mjs";

export const SOUL_FILENAME = "soul.md";
export const SOUL_MODES = ["extend", "replace"];
export const SOUL_MODE_PREFIX = "<!-- silvermoon-soul-mode:";

const SOUL_MODE_HEADER_RE = /^<!-- silvermoon-soul-mode: (extend|replace) -->$/;

function makeSoulError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

export function assertValidSoulMode(mode) {
  if (mode !== undefined && !SOUL_MODES.includes(mode)) {
    throw makeSoulError(
      "INVALID_SOUL_MODE",
      `Invalid soul mode "${mode}". Allowed: ${SOUL_MODES.join(", ")}.`,
    );
  }
}

export function readStrictUtf8File(filePath) {
  const bytes = readFileSync(filePath);
  return decodeStrictUtf8(bytes, `Soul file ${filePath}`);
}

export function getUserSoulPath() {
  return join(getSilvermoonHome(), SOUL_FILENAME);
}

export function getProjectSoulPath(ledgerDir) {
  if (!ledgerDir || !String(ledgerDir).trim()) {
    throw makeSoulError(
      "SOUL_LEDGER_REQUIRED",
      "Project soul path requires a non-empty ledgerDir.",
    );
  }
  return join(resolve(ledgerDir), SOUL_FILENAME);
}

function normalizeLineEndings(raw) {
  return String(raw)
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n");
}

function canonicalPathForComparison(filePath) {
  const abs = resolve(filePath);
  try {
    const rp = realpathSync(abs);
    return process.platform === "win32" ? rp.toLowerCase() : rp;
  } catch {
    const parent = dirname(abs);
    const base = basename(abs);
    try {
      const rpParent = realpathSync(parent);
      const combined = join(rpParent, base);
      return process.platform === "win32" ? combined.toLowerCase() : combined;
    } catch {
      const norm = normalize(abs);
      return process.platform === "win32" ? norm.toLowerCase() : norm;
    }
  }
}

function assertNotSameSoulFile(userPath, projectPath) {
  if (
    canonicalPathForComparison(userPath) ===
    canonicalPathForComparison(projectPath)
  ) {
    throw makeSoulError(
      "SOUL_PATH_CONFLICT",
      `User soul path and project soul path resolve to the same file: ${userPath}`,
    );
  }
}

function assertNotSymlinkIfExists(filePath) {
  let st;
  try {
    st = lstatSync(filePath);
  } catch (err) {
    if (err && err.code === "ENOENT") {
      return null;
    }
    throw err;
  }
  if (st.isSymbolicLink()) {
    throw makeSoulError(
      "SOUL_SYMLINK_FORBIDDEN",
      `Soul file must not be a symbolic link: ${filePath}`,
    );
  }
  if (!st.isFile()) {
    throw makeSoulError(
      "SOUL_NOT_A_FILE",
      `Soul path must be a regular file: ${filePath}`,
    );
  }
  return st;
}

function assertInitializedProjectLedger(ledgerDir) {
  const absLedger = resolve(ledgerDir);
  const eventsDir = join(absLedger, "events");
  if (!existsSync(eventsDir) || !statSync(eventsDir).isDirectory()) {
    throw makeSoulError(
      "LEDGER_NOT_INITIALIZED",
      `Project ledger not initialized (missing ${eventsDir}).`,
    );
  }
}

function readUserSoulFile(filePath) {
  const st = assertNotSymlinkIfExists(filePath);
  if (!st) {
    return { path: filePath, present: false, body: "" };
  }
  const raw = readStrictUtf8File(filePath);
  const body = normalizeLineEndings(raw).trim();
  return { path: filePath, present: true, body };
}

function parseProjectSoulContent(raw, filePath) {
  const normalized = normalizeLineEndings(raw);
  const nlIdx = normalized.indexOf("\n");
  const firstLine = nlIdx === -1 ? normalized : normalized.slice(0, nlIdx);
  const rest = nlIdx === -1 ? "" : normalized.slice(nlIdx + 1);

  if (firstLine.startsWith(SOUL_MODE_PREFIX)) {
    const match = SOUL_MODE_HEADER_RE.exec(firstLine);
    if (!match) {
      throw makeSoulError(
        "INVALID_SOUL_HEADER",
        `Invalid soul mode header in ${filePath}. Expected "<!-- silvermoon-soul-mode: extend -->" or "<!-- silvermoon-soul-mode: replace -->" on the first line (or use --clear to remove the file).`,
      );
    }
    return { mode: match[1], body: rest.trim() };
  }
  return { mode: "extend", body: normalized.trim() };
}

function readProjectSoulFile(filePath) {
  const st = assertNotSymlinkIfExists(filePath);
  if (!st) {
    return { path: filePath, present: false, mode: "extend", body: "" };
  }
  const raw = readStrictUtf8File(filePath);
  const { mode, body } = parseProjectSoulContent(raw, filePath);
  return { path: filePath, present: true, mode, body };
}

function atomicWriteSoulFile(
  targetPath,
  content,
  { restrictOwner = false } = {},
) {
  assertNotSymlinkIfExists(targetPath);
  const dir = dirname(targetPath);
  const tmpPath = join(
    dir,
    `.${SOUL_FILENAME}.tmp-${process.pid}-${Date.now()}-${randomUUID().slice(0, 8)}`,
  );
  const fd = openSync(tmpPath, "wx", restrictOwner ? 0o600 : 0o644);
  try {
    writeFileSync(fd, content, "utf8");
    fsyncSync(fd);
  } catch (err) {
    try {
      closeSync(fd);
    } catch {
      // ignore close error
    }
    rmSync(tmpPath, { force: true });
    throw err;
  }
  closeSync(fd);
  if (restrictOwner) {
    try {
      chmodSync(tmpPath, 0o600);
    } catch {
      // best-effort on platforms where POSIX modes do not apply
    }
  }
  try {
    renameSync(tmpPath, targetPath);
  } catch (err) {
    rmSync(tmpPath, { force: true });
    throw err;
  }
}

function removeSoulFileIfExists(targetPath) {
  const st = assertNotSymlinkIfExists(targetPath);
  if (!st) return;
  try {
    unlinkSync(targetPath);
  } catch (err) {
    if (err && err.code === "ENOENT") return;
    throw err;
  }
}

/**
 * Resolve effective Soul Prompt across User Profile and optional Project layer.
 * Pure interaction-layer read: never touches ledger events or snapshots.
 */
export function resolveSoul({ ledgerDir = null } = {}) {
  const userPath = getUserSoulPath();
  const projectPath = ledgerDir ? getProjectSoulPath(ledgerDir) : null;
  if (projectPath) {
    assertNotSameSoulFile(userPath, projectPath);
  }

  const userFile = readUserSoulFile(userPath);
  const projectFile = projectPath ? readProjectSoulFile(projectPath) : null;

  const hasUserBody = userFile.body.length > 0;
  const hasProjectBody = Boolean(projectFile && projectFile.body.length > 0);
  const mode = projectFile ? projectFile.mode : "extend";

  let effective = "";
  let sources = [];

  if (hasUserBody && hasProjectBody) {
    if (mode === "replace") {
      effective = projectFile.body;
      sources = ["project"];
    } else {
      effective = `${userFile.body}\n\n${projectFile.body}`;
      sources = ["user", "project"];
    }
  } else if (hasUserBody) {
    effective = userFile.body;
    sources = ["user"];
  } else if (hasProjectBody) {
    effective = projectFile.body;
    sources = ["project"];
  }

  return {
    user: {
      path: userFile.path,
      present: userFile.present,
      active: hasUserBody,
    },
    project: projectFile
      ? {
          path: projectFile.path,
          present: projectFile.present,
          active: hasProjectBody,
        }
      : null,
    mode,
    sources,
    active: sources.length > 0,
    effective,
  };
}

/**
 * Set, update mode, or clear the User Profile or Project Soul Prompt.
 * Pure interaction-layer write: never emits ledger events.
 */
export function setSoul({
  scope = "user",
  ledgerDir = null,
  text = undefined,
  mode = undefined,
  clear = false,
} = {}) {
  if (scope !== "user" && scope !== "project") {
    throw makeSoulError(
      "INVALID_SOUL_SCOPE",
      `Invalid soul scope "${scope}". Allowed: user, project.`,
    );
  }

  if (scope === "user") {
    if (mode !== undefined) {
      throw makeSoulError(
        "INVALID_SOUL_OPTIONS",
        "--mode is only supported for project scope.",
      );
    }
    if (ledgerDir) {
      throw makeSoulError(
        "INVALID_SOUL_OPTIONS",
        "--ledger/--project cannot be used with --scope user.",
      );
    }
  } else {
    if (!ledgerDir) {
      throw makeSoulError(
        "SOUL_LEDGER_REQUIRED",
        "Project scope requires --ledger <dir> or --project <slug>.",
      );
    }
    assertInitializedProjectLedger(ledgerDir);
    assertValidSoulMode(mode);
  }

  const userPath = getUserSoulPath();
  const targetPath =
    scope === "user" ? userPath : getProjectSoulPath(ledgerDir);
  if (scope === "project") {
    assertNotSameSoulFile(userPath, targetPath);
  }

  if (clear) {
    if (text !== undefined || mode !== undefined) {
      throw makeSoulError(
        "INVALID_SOUL_OPTIONS",
        "--clear cannot be combined with --from or --mode.",
      );
    }
    removeSoulFileIfExists(targetPath);
    return {
      scope,
      path: targetPath,
      cleared: true,
      mode: null,
    };
  }

  if (text === undefined && mode === undefined) {
    throw makeSoulError(
      "INVALID_SOUL_OPTIONS",
      "Specify --from <file|->, --mode <extend|replace> (project only), or --clear.",
    );
  }

  if (text !== undefined) {
    if (typeof text !== "string") {
      throw makeSoulError("INVALID_SOUL_TEXT", "Soul text must be a string.");
    }
    const body = normalizeLineEndings(text).trim();
    if (!body) {
      removeSoulFileIfExists(targetPath);
      return {
        scope,
        path: targetPath,
        cleared: true,
        mode: null,
      };
    }

    if (scope === "user") {
      mkdirSync(dirname(targetPath), { recursive: true });
      atomicWriteSoulFile(targetPath, `${body}\n`, { restrictOwner: true });
      return {
        scope: "user",
        path: targetPath,
        cleared: false,
        mode: null,
      };
    }

    let finalMode = mode;
    if (finalMode === undefined) {
      const existing = readProjectSoulFile(targetPath);
      finalMode = existing.present ? existing.mode : "extend";
    }
    const formatted = `<!-- silvermoon-soul-mode: ${finalMode} -->\n${body}\n`;
    atomicWriteSoulFile(targetPath, formatted, { restrictOwner: false });
    return {
      scope: "project",
      path: targetPath,
      cleared: false,
      mode: finalMode,
    };
  }

  // Mode-only update for project scope
  const existing = readProjectSoulFile(targetPath);
  if (!existing.present || !existing.body) {
    throw makeSoulError(
      "SOUL_EMPTY_FOR_MODE",
      "Cannot update project soul mode because no non-empty project soul exists. Provide --from <file|-> alongside --mode.",
    );
  }
  const formatted = `<!-- silvermoon-soul-mode: ${mode} -->\n${existing.body}\n`;
  atomicWriteSoulFile(targetPath, formatted, { restrictOwner: false });
  return {
    scope: "project",
    path: targetPath,
    cleared: false,
    mode,
  };
}
