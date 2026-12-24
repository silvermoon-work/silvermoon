import { spawnSync } from "node:child_process";
import {
  accessSync,
  constants,
  existsSync,
  readFileSync,
  statSync,
} from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { BUILTIN_ADAPTER_NAMES, getSilvermoonHome } from "./config.mjs";
import { isLedgerInitialized, loadLedgerState } from "./events.mjs";
import { readUserSoulFile, SOUL_FILENAME } from "./soul.mjs";

const MIN_NODE_MAJOR = 20;

function isPathLike(bin) {
  return isAbsolute(bin) || bin.includes("/") || bin.includes("\\");
}

function defaultRunCommand(bin, args = [], { timeoutMs = 5_000 } = {}) {
  try {
    const baseOpts = {
      encoding: "utf8",
      timeout: timeoutMs,
      stdio: ["ignore", "pipe", "pipe"],
      shell: false,
    };
    let res = spawnSync(bin, args, baseOpts);
    if (
      res.error &&
      res.error.code === "ENOENT" &&
      process.platform === "win32" &&
      !isPathLike(bin)
    ) {
      const comspec = process.env.ComSpec || "cmd.exe";
      const cmdLine = [bin, ...args].join(" ");
      res = spawnSync(comspec, ["/d", "/s", "/c", cmdLine], baseOpts);
    }
    const stdout = String(res.stdout || "").trim();
    const stderr = String(res.stderr || "").trim();
    if (res.error) {
      return {
        ok: false,
        status: null,
        stdout,
        stderr,
        error: res.error.message,
      };
    }
    return {
      ok: res.status === 0,
      status: res.status,
      stdout,
      stderr,
      error:
        res.status === 0
          ? null
          : stderr || stdout || `Exited with status ${res.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      status: null,
      stdout: "",
      stderr: "",
      error: err?.message || String(err),
    };
  }
}

function firstLine(text) {
  const line = String(text || "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .find(Boolean);
  return line || "";
}

function probeCustomExecutable(executable, runCommand) {
  const bin = String(executable || "").trim();
  if (!bin) {
    return { ok: false, detail: "Empty executable path." };
  }
  if (isPathLike(bin)) {
    const abs = resolve(bin);
    if (!existsSync(abs)) {
      return { ok: false, detail: `Executable not found at ${abs}.` };
    }
    try {
      const st = statSync(abs);
      if (!st.isFile()) {
        return {
          ok: false,
          detail: `Executable path is not a regular file: ${abs}.`,
        };
      }
      if (process.platform !== "win32") {
        accessSync(abs, constants.X_OK);
      }
    } catch (err) {
      return {
        ok: false,
        detail: `Executable not accessible (${abs}): ${err.message}`,
      };
    }
    return { ok: true, detail: `Executable present at ${abs}.` };
  }

  const res = runCommand(bin, ["--version"]);
  if (res.ok) {
    const ver = firstLine(res.stdout) || firstLine(res.stderr);
    return {
      ok: true,
      detail: ver ? `${bin} (${ver})` : `${bin} is executable.`,
    };
  }
  return {
    ok: false,
    detail: `Executable "${bin}" failed probe: ${res.error || `status=${res.status}`}`,
  };
}

function probeAdapter(id, entry, runCommand) {
  if (entry && typeof entry === "object" && entry.executable) {
    return probeCustomExecutable(entry.executable, runCommand);
  }
  if (BUILTIN_ADAPTER_NAMES.includes(id)) {
    const res = runCommand(id, ["--version"]);
    if (res.ok) {
      const ver = firstLine(res.stdout) || firstLine(res.stderr);
      return {
        ok: true,
        detail: ver
          ? `Built-in "${id}" CLI available (${ver}).`
          : `Built-in "${id}" CLI available.`,
      };
    }
    return {
      ok: false,
      detail: `Built-in "${id}" CLI not runnable: ${res.error || `status=${res.status}`}`,
    };
  }
  return {
    ok: false,
    detail: `Adapter "${id}" is neither a built-in (${BUILTIN_ADAPTER_NAMES.join(", ")}) nor registered with "executable" in config.json.`,
  };
}

/**
 * Pure read-only device & optional ledger readiness check.
 * Never creates or mutates any files, directories, or dependencies.
 */
export function runDoctor({
  adapter = null,
  ledgerDir = null,
  homeDir = null,
  runCommand = defaultRunCommand,
} = {}) {
  const checks = [];
  const resolvedHome = homeDir ? resolve(homeDir) : getSilvermoonHome();
  const configPath = join(resolvedHome, "config.json");
  const soulPath = join(resolvedHome, SOUL_FILENAME);

  // 1. node.version
  const nodeVersion = process.versions.node;
  const nodeMajor = Number.parseInt(nodeVersion.split(".")[0], 10);
  if (Number.isFinite(nodeMajor) && nodeMajor >= MIN_NODE_MAJOR) {
    checks.push({
      id: "node.version",
      label: "Node.js runtime",
      status: "pass",
      blocking: false,
      detail: `Node.js v${nodeVersion} satisfies >=${MIN_NODE_MAJOR}.0.0.`,
    });
  } else {
    checks.push({
      id: "node.version",
      label: "Node.js runtime",
      status: "fail",
      blocking: true,
      detail: `Node.js v${nodeVersion} is below minimum required >=${MIN_NODE_MAJOR}.0.0.`,
      hint: `Upgrade Node.js to v${MIN_NODE_MAJOR}+ (LTS recommended).`,
    });
  }

  // 2. home.config
  let configAdapters = {};
  let configValid = true;
  if (!existsSync(resolvedHome)) {
    checks.push({
      id: "home.config",
      label: "Silvermoon home & config",
      status: "pass",
      blocking: false,
      detail: `Home directory ${resolvedHome} does not exist yet (will be created on first use).`,
    });
  } else {
    let isDir = false;
    let statErr = null;
    try {
      isDir = statSync(resolvedHome).isDirectory();
    } catch (err) {
      statErr = err;
    }

    if (statErr || !isDir) {
      configValid = false;
      checks.push({
        id: "home.config",
        label: "Silvermoon home & config",
        status: "fail",
        blocking: true,
        detail: statErr
          ? `Cannot access SILVERMOON_HOME (${resolvedHome}): ${statErr.message}`
          : `SILVERMOON_HOME (${resolvedHome}) exists but is not a directory.`,
        hint: "Ensure SILVERMOON_HOME points to an accessible directory.",
      });
    } else {
      let configFail = null;
      if (existsSync(configPath)) {
        try {
          const raw = readFileSync(configPath, "utf8").replace(/^\uFEFF/, "");
          const parsed = JSON.parse(raw);
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
            configFail = `Invalid config.json (${configPath}): root value must be a JSON object.`;
          } else if (
            parsed.adapters !== undefined &&
            (typeof parsed.adapters !== "object" ||
              parsed.adapters === null ||
              Array.isArray(parsed.adapters))
          ) {
            configFail = `Invalid config.json (${configPath}): "adapters" must be a JSON object.`;
          } else {
            configAdapters = parsed.adapters || {};
          }
        } catch (err) {
          configFail = `Invalid JSON in ${configPath}: ${err.message}`;
        }
      }

      if (configFail) {
        configValid = false;
        checks.push({
          id: "home.config",
          label: "Silvermoon home & config",
          status: "fail",
          blocking: true,
          detail: configFail,
          hint: `Fix or remove ${configPath} so it contains valid JSON with an "adapters" object.`,
        });
      } else {
        let soulError = null;
        try {
          readUserSoulFile(soulPath);
        } catch (err) {
          soulError = err;
        }
        if (soulError) {
          const needsManualHandling =
            soulError.code === "SOUL_NOT_A_FILE" ||
            soulError.code === "SOUL_SYMLINK_FORBIDDEN";
          checks.push({
            id: "home.config",
            label: "Silvermoon home & config",
            status: "warn",
            blocking: false,
            detail: `Config OK (${resolvedHome}), but ${soulError.message}`,
            hint: needsManualHandling
              ? "Remove or replace user soul.md manually with a regular file."
              : "Fix user soul.md permissions or UTF-8 encoding, or run `silvermoon set-soul --clear`.",
          });
        } else {
          checks.push({
            id: "home.config",
            label: "Silvermoon home & config",
            status: "pass",
            blocking: false,
            detail: existsSync(configPath)
              ? `Home directory ${resolvedHome} and config.json are valid.`
              : `Home directory ${resolvedHome} is accessible (no config.json yet).`,
          });
        }
      }
    }
  }

  // 3. adapter.<id>
  const requestedAdapter = adapter ? String(adapter).trim() : null;
  if (requestedAdapter) {
    const entry = configValid ? configAdapters[requestedAdapter] : null;
    const isRegistered =
      BUILTIN_ADAPTER_NAMES.includes(requestedAdapter) ||
      Boolean(entry && typeof entry === "object" && entry.executable);

    if (!isRegistered) {
      checks.push({
        id: `adapter.${requestedAdapter}`,
        label: `Adapter (${requestedAdapter})`,
        status: "fail",
        blocking: true,
        detail: `Unknown adapter "${requestedAdapter}".`,
        hint: `Use a built-in adapter (${BUILTIN_ADAPTER_NAMES.join(", ")}) or register "${requestedAdapter}" with "executable" in ${configPath}.`,
      });
    } else {
      const probe = probeAdapter(requestedAdapter, entry, runCommand);
      checks.push({
        id: `adapter.${requestedAdapter}`,
        label: `Adapter (${requestedAdapter})`,
        status: probe.ok ? "pass" : "fail",
        blocking: !probe.ok,
        detail: probe.detail,
        ...(probe.ok
          ? {}
          : {
              hint: BUILTIN_ADAPTER_NAMES.includes(requestedAdapter)
                ? `Install the "${requestedAdapter}" CLI on PATH, or configure a custom executable under adapters.${requestedAdapter} in ${configPath}.`
                : `Verify the "executable" configured for adapters.${requestedAdapter} in ${configPath} exists and is executable.`,
            }),
      });
    }
  } else {
    const customIds = configValid
      ? Object.keys(configAdapters).filter(
          (k) =>
            !BUILTIN_ADAPTER_NAMES.includes(k) &&
            configAdapters[k] &&
            typeof configAdapters[k] === "object" &&
            configAdapters[k].executable,
        )
      : [];
    const candidateIds = [...BUILTIN_ADAPTER_NAMES, ...customIds];
    let availableCount = 0;

    for (const id of candidateIds) {
      const entry = configValid ? configAdapters[id] : null;
      const probe = probeAdapter(id, entry, runCommand);
      if (probe.ok) availableCount += 1;
      checks.push({
        id: `adapter.${id}`,
        label: `Adapter (${id})`,
        status: probe.ok ? "pass" : "warn",
        blocking: false,
        detail: probe.detail,
        ...(probe.ok
          ? {}
          : {
              hint: `Install "${id}" CLI on PATH if you plan to run with --adapter ${id}.`,
            }),
      });
    }

    if (availableCount === 0) {
      checks.push({
        id: "adapter.availability",
        label: "Usable harness adapter",
        status: "fail",
        blocking: true,
        detail: `No usable harness adapter found among [${candidateIds.join(", ")}].`,
        hint: `Install at least one built-in CLI (${BUILTIN_ADAPTER_NAMES.join(", ")}) on PATH or register a custom adapter in ${configPath}.`,
      });
    }
  }

  // 4. ledger.state & workspace.git (only when ledgerDir is explicitly provided)
  if (ledgerDir) {
    const absLedger = resolve(ledgerDir);
    if (!isLedgerInitialized(absLedger)) {
      checks.push({
        id: "ledger.state",
        label: "Project ledger state",
        status: "fail",
        blocking: true,
        detail: `Project ledger is not initialized at ${absLedger}.`,
        hint: `Initialize it with \`silvermoon init-project --slug <slug> --ledger "${absLedger}"\`.`,
      });
    } else {
      let state = null;
      try {
        state = loadLedgerState(absLedger);
      } catch (err) {
        checks.push({
          id: "ledger.state",
          label: "Project ledger state",
          status: "fail",
          blocking: true,
          detail: `Failed to load project ledger (${absLedger}): ${err.message}`,
          hint: "Inspect events/ for corrupted JSON or sequence gaps.",
        });
      }

      if (state) {
        const activeTasks = [...state.tasks.values()].filter(
          (t) => t.status === "active",
        );
        const gitWorktreeTasks = activeTasks.filter(
          (t) => t.workspace?.mode === "git-worktree",
        );
        checks.push({
          id: "ledger.state",
          label: "Project ledger state",
          status: "pass",
          blocking: false,
          detail: `Ledger "${state.project?.slug || "unknown"}" loaded cleanly (latestSeq=${state.latestSeq}, activeTasks=${activeTasks.length}).`,
        });

        if (gitWorktreeTasks.length > 0) {
          const gitProbe = runCommand("git", ["--version"]);
          checks.push({
            id: "workspace.git",
            label: "Git CLI for git-worktree workspaces",
            status: gitProbe.ok ? "pass" : "fail",
            blocking: !gitProbe.ok,
            detail: gitProbe.ok
              ? `${firstLine(gitProbe.stdout) || "git available"} (${gitWorktreeTasks.length} active git-worktree task(s)).`
              : `git CLI unavailable while ${gitWorktreeTasks.length} active task(s) require git-worktree: ${gitProbe.error || `status=${gitProbe.status}`}`,
            ...(gitProbe.ok
              ? {}
              : {
                  hint: "Install Git and ensure `git` is available on PATH.",
                }),
          });
        } else {
          checks.push({
            id: "workspace.git",
            label: "Git CLI for git-worktree workspaces",
            status: "pass",
            blocking: false,
            detail: "No active git-worktree tasks; git is not required.",
          });
        }
      }
    }
  }

  const ok = !checks.some((c) => c.blocking && c.status === "fail");
  return {
    ok,
    exitCode: ok ? 0 : 3,
    checkedAt: new Date().toISOString(),
    checks,
  };
}

export function formatDoctorHuman(report) {
  const lines = [
    `Silvermoon Doctor — ${report.ok ? "PASS" : "FAIL"} (exitCode=${report.exitCode})`,
    "",
  ];
  for (const c of report.checks) {
    const tag = c.status.toUpperCase().padEnd(4, " ");
    lines.push(`[${tag}] ${c.id} — ${c.detail}`);
    if (c.hint) {
      lines.push(`       hint: ${c.hint}`);
    }
  }
  return lines.join("\n");
}
