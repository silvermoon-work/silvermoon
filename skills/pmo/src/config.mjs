import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

export const SUBAGENT_ROLES = ["pm", "arch", "dev", "qa"];
export const ALL_ROLES = ["pmo", "user", ...SUBAGENT_ROLES];

export const ROLE_PROFILES = {
  pm: {
    title: "Product Manager",
    profile:
      "Large context window, balanced reasoning and clear language expression for requirements discovery, test-plan review, and acceptance guidance.",
  },
  arch: {
    title: "Architect",
    profile:
      "Flagship reasoning model for technical research, architecture design, and rigorous code/design reviews.",
  },
  dev: {
    title: "Developer",
    profile:
      "Strong, cost-effective coding model for engineering implementation and automated test development.",
  },
  qa: {
    title: "QA Engineer",
    profile:
      "Cost-effective multimodal model skilled in computer use and manual acceptance/deployment verification.",
  },
};

export function getPmoHome() {
  return resolve(process.env.PMO_HOME || join(homedir(), ".pmo"));
}

export function getUserConfigPath() {
  return join(getPmoHome(), "config.json");
}

export function readUserConfig() {
  const configPath = getUserConfigPath();
  if (!existsSync(configPath)) {
    return { models: {}, adapters: {}, configPath, exists: false };
  }
  const raw = readFileSync(configPath, "utf8").replace(/^\uFEFF/, "");
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(
      `Invalid JSON in PMO config (${configPath}): ${err.message}`,
      { cause: err },
    );
  }
  return {
    projectsDir: parsed.projectsDir ? resolve(parsed.projectsDir) : undefined,
    models:
      parsed.models && typeof parsed.models === "object" ? parsed.models : {},
    adapters:
      parsed.adapters && typeof parsed.adapters === "object"
        ? parsed.adapters
        : {},
    configPath,
    exists: true,
  };
}

export const BUILTIN_ADAPTER_NAMES = ["copilot", "codex", "claude"];

export function resolveAdapter(rawAdapter, { skillRoot }) {
  const requested = String(rawAdapter || "").trim();
  const userConfig = readUserConfig();
  if (!requested) {
    throw new Error(
      `Missing --adapter <name-or-command>. Pass a builtin (${BUILTIN_ADAPTER_NAMES.join(", ")}), an alias from ${userConfig.configPath} ("adapters"), or a shell command.`,
    );
  }

  // Tier 1: ~/.pmo/config.json adapters[name]
  if (
    typeof userConfig.adapters[requested] === "string" &&
    userConfig.adapters[requested].trim()
  ) {
    return {
      requested,
      command: userConfig.adapters[requested].trim(),
      source: "user-config",
      configPath: userConfig.configPath,
    };
  }

  // Tier 2: Built-in official harness adapters
  if (BUILTIN_ADAPTER_NAMES.includes(requested)) {
    const execScript = join(skillRoot, "bin", "adapter-exec.mjs");
    return {
      requested,
      command: `"${process.execPath}" "${execScript}" ${requested}`,
      source: "builtin",
      configPath: userConfig.configPath,
    };
  }

  // Tier 3: Raw shell command
  return {
    requested,
    command: requested,
    source: "shell",
    configPath: userConfig.configPath,
  };
}

export function getDefaultProjectsDir() {
  const cfg = readUserConfig();
  return cfg.projectsDir || join(getPmoHome(), "projects");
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
  if (projectSlug) {
    return join(getDefaultProjectsDir(), slugifyProjectName(projectSlug));
  }
  if (process.env.PMO_LEDGER) {
    return resolve(process.env.PMO_LEDGER);
  }
  throw new Error(
    "Missing project ledger path. Provide --ledger <path>, --project <slug>, or set PMO_LEDGER.",
  );
}

export function resolveEffectiveRoleModels(projectModelMap = {}) {
  const userConfig = readUserConfig();
  const result = {};
  for (const role of SUBAGENT_ROLES) {
    if (projectModelMap[role]) {
      result[role] = {
        model: projectModelMap[role].model,
        source: "project-event",
        reason: projectModelMap[role].reason || null,
        profile: ROLE_PROFILES[role].profile,
      };
    } else if (userConfig.models[role]) {
      result[role] = {
        model: userConfig.models[role],
        source: "user-config",
        reason: "Configured in user-level config.json",
        profile: ROLE_PROFILES[role].profile,
      };
    } else {
      result[role] = {
        model: null,
        source: "unset",
        reason:
          "No project event or user config found; PMO should infer from available provider models and record via set-role-model.",
        profile: ROLE_PROFILES[role].profile,
      };
    }
  }
  return result;
}
