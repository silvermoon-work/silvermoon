import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

export const BUILTIN_ADAPTER_NAMES = ["copilot", "codex", "claude"];

export function getSilvermoonHome() {
  if (process.env.SILVERMOON_HOME !== undefined) {
    const trimmed = String(process.env.SILVERMOON_HOME).trim();
    if (!trimmed) {
      const err = new Error(
        "SILVERMOON_HOME is set but empty/whitespace. Unset SILVERMOON_HOME to use the default directory or provide a valid path.",
      );
      err.code = "INVALID_SILVERMOON_HOME";
      throw err;
    }
    return resolve(trimmed);
  }
  return resolve(join(homedir(), ".silvermoon"));
}

export function getUserConfigPath() {
  return join(getSilvermoonHome(), "config.json");
}

export function getDefaultProjectsDir() {
  return join(getSilvermoonHome(), "projects");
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
  if (ledgerOption) {
    return resolve(ledgerOption);
  }
  if (process.env.SILVERMOON_LEDGER) {
    return resolve(process.env.SILVERMOON_LEDGER);
  }
  if (projectSlug) {
    return join(getDefaultProjectsDir(), slugifyProjectName(projectSlug));
  }
  throw new Error(
    "Missing project ledger path. Provide --ledger <path>, --project <slug>, or SILVERMOON_LEDGER.",
  );
}

export function readUserConfig() {
  const configPath = getUserConfigPath();
  if (!existsSync(configPath)) {
    return { adapters: {}, configPath, exists: false };
  }
  const raw = readFileSync(configPath, "utf8").replace(/^\uFEFF/, "");
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(
      `Invalid JSON in Silvermoon config (${configPath}): ${err.message}`,
      { cause: err },
    );
  }
  return {
    adapters:
      parsed && parsed.adapters && typeof parsed.adapters === "object"
        ? parsed.adapters
        : {},
    configPath,
    exists: true,
  };
}

/**
 * Resolve an adapter ID strictly against built-ins or registered entries in `~/.silvermoon/config.json`.
 * Never falls back to arbitrary shell commands.
 */
export function resolveAdapter(rawAdapterId, { skillRoot }) {
  const id = String(rawAdapterId || "").trim();
  const userConfig = readUserConfig();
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
