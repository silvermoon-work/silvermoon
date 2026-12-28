import {
  accessSync,
  constants,
  lstatSync,
  readFileSync,
  realpathSync,
} from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, parse, relative, resolve, sep } from "node:path";

export const BUILTIN_ADAPTER_NAMES = ["copilot", "codex", "claude"];

const directoryFields = ["dataDir", "worktreeDir", "archiveDir"];
const utf8 = new TextDecoder("utf-8", { fatal: true });

export function storageError(code, field, path, operation, cause) {
  const causeCode = cause.code ?? null;
  const hint = `Check ${field}, directory permissions, and path length; configure a shorter absolute path if needed.`;
  const err = new Error(
    `${operation} ${field} (${JSON.stringify(path)}): ${causeCode ? `${causeCode}: ` : ""}${cause.message}. ${hint}`,
    { cause },
  );
  return Object.assign(err, {
    code,
    details: { field, path, operation, causeCode, hint },
  });
}

export function normalizeStoragePath(value, base, field) {
  let valid =
    typeof value === "string" && value.trim() && !value.includes("\0");
  if (valid && process.platform === "win32") {
    const root = parse(value).root;
    const isFullRoot = /^(?:[a-z]:[/\\]|[/\\]{2}[^/\\]+[/\\][^/\\]+)/i.test(
      root,
    );
    const components = value.replace(/^[a-z]:/i, "").split(/[/\\]+/);
    valid =
      (!root || isFullRoot) &&
      !/^[\\/]{2}[?.][\\/]/.test(value) &&
      components.every(
        (part) =>
          part === "." ||
          part === ".." ||
          (!/[<>:"|?*]/u.test(part) &&
            !Array.from(part).some((char) => char.charCodeAt(0) < 32) &&
            !/[. ]$/.test(part) &&
            !/^(?:con|prn|aux|nul|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i.test(
              part,
            )),
      );
  }
  if (!valid) {
    throw storageError(
      "INVALID_PATH",
      field,
      typeof value === "string" ? value : null,
      "Resolve",
      new Error("expected a non-blank, unambiguous platform path"),
    );
  }
  return resolve(base, value);
}

function resolveHome(cwd, env, homeDir) {
  const override = homeDir ?? env.SILVERMOON_HOME;
  return override === undefined
    ? { path: resolve(homedir(), ".silvermoon"), source: "default" }
    : {
        path: normalizeStoragePath(override, cwd, "SILVERMOON_HOME"),
        source: "env",
      };
}

export function getSilvermoonHome() {
  return resolveHome(process.cwd(), process.env).path;
}

export function getUserConfigPath() {
  return join(getSilvermoonHome(), "config.json");
}

export function getDefaultProjectsDir() {
  const storage = resolveStorage({
    env: { ...process.env, SILVERMOON_LEDGER: undefined },
  });
  assertStorage(storage, ["dataDir"]);
  return join(storage.paths.dataDir.path, "projects");
}

export function slugifyProjectName(input) {
  const cleaned = String(input || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!cleaned) {
    throw new Error("Project slug cannot be empty.");
  }
  return cleaned;
}

export function resolveLedgerDir(ledgerOption, projectSlug) {
  return requireLedger(resolveStorage({ ledgerOption, projectSlug }));
}

export function readUserConfig() {
  return readConfig(getSilvermoonHome());
}

function readConfig(home) {
  const configPath = join(home, "config.json");
  try {
    try {
      lstatSync(configPath);
    } catch (err) {
      if (err.code === "ENOENT") {
        inspectStoragePath("configHome", home);
        return { adapters: {}, configPath, exists: false };
      }
      throw err;
    }
    const text = utf8.decode(readFileSync(configPath));
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (cause) {
      throw new Error("invalid JSON syntax", { cause });
    }
    if (
      !isObject(parsed) ||
      ("adapters" in parsed && !isObject(parsed.adapters))
    ) {
      throw new Error(
        'expected a JSON object with an optional "adapters" object',
      );
    }
    return {
      ...parsed,
      adapters: parsed.adapters ?? {},
      configPath,
      exists: true,
    };
  } catch (cause) {
    throw storageError(
      "INVALID_CONFIG",
      "config.json",
      configPath,
      "Read",
      cause,
    );
  }
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function resolveStorage({
  cwd = process.cwd(),
  env = process.env,
  homeDir,
  ledgerOption,
  projectSlug,
} = {}) {
  const paths = {
    configHome: null,
    dataDir: null,
    worktreeDir: null,
    archiveDir: null,
    ledger: null,
  };
  const issues = [];
  let config = null;
  function capture(field, operation) {
    try {
      return operation();
    } catch (err) {
      issues.push({ field, error: err });
      return null;
    }
  }
  paths.configHome = capture("configHome", () =>
    resolveHome(cwd, env, homeDir),
  );
  if (paths.configHome) {
    const home = paths.configHome.path;
    config = capture("home.config", () => readConfig(home));
    if (config) {
      for (const field of directoryFields) {
        paths[field] = capture(field, () => {
          if (Object.hasOwn(config, field)) {
            if (typeof config[field] !== "string" || !config[field].trim()) {
              throw storageError(
                "INVALID_CONFIG",
                field,
                config.configPath,
                "Read",
                new Error("expected a non-blank directory string"),
              );
            }
            return {
              path: normalizeStoragePath(config[field], home, field),
              source: "config",
            };
          }
          if (field === "dataDir") {
            return { path: home, source: "default", derivedFrom: "configHome" };
          }
          if (!paths.dataDir) return null;
          return {
            path: join(
              paths.dataDir.path,
              field === "worktreeDir" ? "worktrees" : "archives",
            ),
            source: "default",
            derivedFrom: "dataDir",
          };
        });
      }
    }
  }
  paths.ledger = capture("ledger", () => {
    if (ledgerOption !== undefined && ledgerOption !== null) {
      return {
        path: normalizeStoragePath(ledgerOption, cwd, "--ledger"),
        source: "cli",
      };
    }
    if (env.SILVERMOON_LEDGER !== undefined) {
      return {
        path: normalizeStoragePath(
          env.SILVERMOON_LEDGER,
          cwd,
          "SILVERMOON_LEDGER",
        ),
        source: "env",
      };
    }
    if (projectSlug !== undefined && projectSlug !== null) {
      if (typeof projectSlug !== "string" || !projectSlug.trim()) {
        throw storageError(
          "INVALID_PATH",
          "--project",
          null,
          "Resolve",
          new Error("expected a project slug"),
        );
      }
      const slug = slugifyProjectName(projectSlug);
      if (!paths.dataDir) return null;
      return {
        path: normalizeStoragePath(
          join("projects", slug),
          paths.dataDir.path,
          "ledger",
        ),
        source: paths.dataDir.source,
        derivedFrom: "dataDir",
      };
    }
    return null;
  });
  return { paths, config, issues };
}

export function inspectStoragePath(
  field,
  path,
  { write = false, noLinksBelow = null, resolvePhysical = realpathSync } = {},
) {
  const { root } = parse(path);
  const segments = relative(root, path).split(sep).filter(Boolean);
  let current = root;
  let physical;
  let exists = true;
  try {
    physical = resolvePhysical(root);
    for (const segment of segments) {
      const parent = current;
      current = join(current, segment);
      if (!exists) {
        physical = join(physical, segment);
        continue;
      }
      let stat;
      try {
        stat = lstatSync(current);
      } catch (err) {
        if (err.code !== "ENOENT") throw err;
        accessSync(parent, constants.X_OK | (write ? constants.W_OK : 0));
        exists = false;
        physical = join(physical, segment);
        continue;
      }
      if (
        stat.isSymbolicLink() &&
        noLinksBelow &&
        containsPath(noLinksBelow, parent)
      ) {
        throw storageError(
          "INVALID_PATH",
          field,
          path,
          "Inspect directory",
          new Error(`unexpected redirected directory: ${current}`),
        );
      }
      if (stat.isSymbolicLink()) {
        try {
          physical = resolvePhysical(current);
          stat = lstatSync(physical);
        } catch (cause) {
          throw storageError(
            "INVALID_PATH",
            field,
            path,
            `Resolve redirected directory ${current}`,
            cause,
          );
        }
      } else {
        physical = resolvePhysical(current);
      }
      if (!stat.isDirectory()) {
        throw Object.assign(new Error(`not a directory: ${current}`), {
          code: "ENOTDIR",
        });
      }
    }
    if (exists) {
      accessSync(path, constants.X_OK | (write ? constants.W_OK : 0));
      physical = resolvePhysical(path);
    }
    return { physical, exists };
  } catch (cause) {
    if (cause.code === "INVALID_PATH") throw cause;
    throw storageError(
      "PATH_ACCESS",
      field,
      path,
      write ? "Check writable directory" : "Inspect directory",
      cause,
    );
  }
}

export function containsPath(parent, child) {
  const rel = relative(parent, child);
  return !isAbsolute(rel) && rel !== ".." && !rel.startsWith(`..${sep}`);
}

export function assertDisjoint(field, path, otherField, otherPath) {
  if (containsPath(path, otherPath) || containsPath(otherPath, path)) {
    throw storageError(
      "PATH_OVERLAP",
      field,
      path,
      "Isolate",
      new Error(`overlaps ${otherField} (${otherPath})`),
    );
  }
}

export function storagePathIssues(
  paths,
  { fields = Object.keys(paths), write = [] } = {},
) {
  const issues = [];
  const physical = {};
  const entries = {
    ...paths,
    projects: paths.dataDir && { path: join(paths.dataDir.path, "projects") },
  };
  for (const [field, info] of Object.entries(entries)) {
    if (!info) continue;
    try {
      physical[field] = inspectStoragePath(field, info.path).physical;
      if (write.includes(field))
        inspectStoragePath(field, info.path, { write: true });
    } catch (error) {
      if (fields.includes(field) || error.code === "INVALID_PATH")
        issues.push({ field, error });
    }
  }
  for (const [field, other] of [
    ["worktreeDir", "archiveDir"],
    ["worktreeDir", "projects"],
    ["worktreeDir", "ledger"],
    ["archiveDir", "projects"],
    ["archiveDir", "ledger"],
  ]) {
    if (!entries[field] || !entries[other]) continue;
    try {
      assertDisjoint(field, entries[field].path, other, entries[other].path);
      if (physical[field] && physical[other]) {
        assertDisjoint(field, physical[field], other, physical[other]);
      }
    } catch (error) {
      issues.push({ field, error });
    }
  }
  return issues;
}

export function assertStorage(storage, fields, write = []) {
  const issue =
    storage.issues[0] ?? storagePathIssues(storage.paths, { fields, write })[0];
  if (issue) throw issue.error;
}

export function requireLedger(storage) {
  assertStorage(storage, ["configHome", "ledger"]);
  if (storage.paths.ledger) return storage.paths.ledger.path;
  throw new Error(
    "Missing project ledger path. Provide --ledger <path>, --project <slug>, or SILVERMOON_LEDGER.",
  );
}

/**
 * Resolve an adapter ID strictly against built-ins or registered entries in `~/.silvermoon/config.json`.
 * Never falls back to arbitrary shell commands.
 */
export function resolveAdapter(
  rawAdapterId,
  { skillRoot, userConfig = readUserConfig() },
) {
  const id = String(rawAdapterId || "").trim();
  if (!id) {
    const err = new Error(
      `Missing --adapter <id>. Supported builtins: ${BUILTIN_ADAPTER_NAMES.join(", ")}, or register custom IDs in ${userConfig.configPath}.`,
    );
    err.code = "ADAPTER_NOT_FOUND";
    throw err;
  }

  const customEntry = userConfig.adapters[id];
  if (
    customEntry &&
    typeof customEntry === "object" &&
    customEntry.executable
  ) {
    const executable = String(customEntry.executable).trim();
    const args = Array.isArray(customEntry.args)
      ? customEntry.args.map((a) => String(a))
      : [];
    return {
      id,
      executable,
      args,
      source: "user-config",
      ...(customEntry.sessionProtocol === 1 && { sessionProtocol: 1 }),
      profiles:
        customEntry.profiles && typeof customEntry.profiles === "object"
          ? customEntry.profiles
          : {},
      configPath: userConfig.configPath,
    };
  }

  if (BUILTIN_ADAPTER_NAMES.includes(id)) {
    const adapterScript = join(skillRoot, "adapters", `${id}.mjs`);
    return {
      id,
      executable: process.execPath,
      args: [adapterScript],
      source: "builtin",
      profiles:
        customEntry &&
        typeof customEntry === "object" &&
        customEntry.profiles &&
        typeof customEntry.profiles === "object"
          ? customEntry.profiles
          : {},
      configPath: userConfig.configPath,
    };
  }

  const err = new Error(
    `Unknown adapter "${id}". Only built-in adapters (${BUILTIN_ADAPTER_NAMES.join(", ")}) or adapters explicitly registered with "executable" in ${userConfig.configPath} are allowed.`,
  );
  err.code = "ADAPTER_NOT_FOUND";
  throw err;
}

/**
 * Execution-time model resolution: ONLY reads project ledger `roleModels[harness][role]`.
 * Never falls back to local config.json so ledger behavior is deterministic across machines.
 */
export function resolveBoundModel(state, harness, role) {
  const byHarness = state?.roleModels?.[harness];
  const binding = byHarness ? byHarness[role] : null;
  if (binding && typeof binding.model === "string" && binding.model.trim()) {
    return {
      bound: true,
      harness,
      role,
      model: binding.model.trim(),
      reason: binding.reason || null,
      source: "ledger",
    };
  }
  return {
    bound: false,
    harness,
    role,
    model: null,
    reason: "missing-role-model",
    source: "unbound",
  };
}

/**
 * Recommendation-only model lookup from local `~/.silvermoon/config.json`.
 * Used by `list-role-models` and explicit `sync-role-models --harness <h>`.
 */
export function recommendModel(
  harness,
  roleMeta,
  localConfig = readUserConfig(),
) {
  const adapterCfg = localConfig?.adapters?.[harness];
  const profiles =
    adapterCfg && typeof adapterCfg === "object" && adapterCfg.profiles
      ? adapterCfg.profiles
      : {};
  const desiredProfile = roleMeta?.modelProfile || "balanced";
  if (
    typeof profiles[desiredProfile] === "string" &&
    profiles[desiredProfile].trim()
  ) {
    return {
      harness,
      role: roleMeta?.id || null,
      profile: desiredProfile,
      model: profiles[desiredProfile].trim(),
      source: "local-config-profile",
    };
  }
  if (typeof profiles.default === "string" && profiles.default.trim()) {
    return {
      harness,
      role: roleMeta?.id || null,
      profile: desiredProfile,
      model: profiles.default.trim(),
      source: "local-config-default",
    };
  }
  return {
    harness,
    role: roleMeta?.id || null,
    profile: desiredProfile,
    model: null,
    source: "none",
  };
}
