import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import { atomicWriteSync } from "./atomic-write.mjs";
import { hasLaterRoleLaunch } from "./dispatch-comparisons.mjs";
import { makeError } from "./errors.mjs";
import { readEvents, readEventsAfter } from "./events.mjs";
import { getObjectCacheRoot } from "./objects.mjs";
import { dispatchPromptBaseline } from "./prompt.mjs";
import { copilotUsageSnapshot } from "./runner-session-usage.mjs";
import { isCanonicalTaskId } from "./tower.mjs";
import { RESERVED_ROLE_IDS, ROLE_ID_RE } from "./validate.mjs";

export const sessionIdPattern =
  /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const digest = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const hashPattern = /^[0-9a-f]{64}$/;
const isHash = (value) => typeof value === "string" && hashPattern.test(value);
const isRecord = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const limit = 64 * 1024;
const verifiedWindowsDirectories = new Map();
const matchResult = (event, pkt) =>
  event.payload.taskId === pkt.taskId &&
  (event.type === "stage.proposed"
    ? (event.payload.proposer ?? event.actor) === pkt.role
    : ["stage.approved", "stage.rejected"].includes(event.type)
      ? event.payload.approver === pkt.role
      : ["stage.dispatch.failed", "stage.blocked"].includes(event.type) &&
        event.payload.role === pkt.role);

export function parseSessionPolicy(flags) {
  const mode = flags["session-mode"] ?? "auto";
  const ratio = flags["session-context-ratio"] ?? "0.60";
  const max = flags["session-max-dispatches"] ?? "12";
  const reset = flags["reset-session"];
  const invalid = (flag) => {
    throw makeError("INVALID_ARGUMENT", `Invalid --${flag}.`);
  };
  if (!["auto", "off"].includes(mode)) invalid("session-mode");
  if (
    typeof ratio !== "string" ||
    !/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(ratio) ||
    !(Number(ratio) > 0 && Number(ratio) <= 1)
  )
    invalid("session-context-ratio");
  if (
    typeof max !== "string" ||
    !/^[1-9]\d*$/.test(max) ||
    !Number.isSafeInteger(Number(max))
  )
    invalid("session-max-dispatches");
  let resetKey;
  if (reset !== undefined) {
    const parts = typeof reset === "string" ? reset.split(":") : [];
    if (
      parts.length !== 2 ||
      !isCanonicalTaskId(parts[0]) ||
      !ROLE_ID_RE.test(parts[1]) ||
      RESERVED_ROLE_IDS.has(parts[1])
    )
      invalid("reset-session");
    resetKey = parts;
  }
  return { mode, ratio: Number(ratio), maxDispatches: Number(max), resetKey };
}

export function validContextTelemetry(value) {
  return (
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).every((key) =>
      ["lastContextTokens", "contextWindow", "compactedByHarness"].includes(
        key,
      ),
    ) &&
    (value.lastContextTokens === undefined ||
      (Number.isSafeInteger(value.lastContextTokens) &&
        value.lastContextTokens >= 0)) &&
    (value.contextWindow === undefined ||
      (Number.isSafeInteger(value.contextWindow) && value.contextWindow > 0)) &&
    (value.compactedByHarness === undefined ||
      typeof value.compactedByHarness === "boolean")
  );
}

const exact = (telemetry) =>
  telemetry?.lastContextTokens !== undefined &&
  telemetry?.contextWindow !== undefined;

export function planSession(binding, entry, policy) {
  if (policy.mode === "off") return "disabled";
  if (entry?.reason === "explicit") return "explicit";
  if (!binding.profile) return "unsupported";
  if (!entry) return "no-local-session";
  if (entry.kind === "claimed") return "invalid-state";
  if (entry.kind === "invalid") return entry.reason;
  if (entry.harness !== binding.harness) return "harness-changed";
  if (entry.model !== binding.model) return "model-changed";
  if (entry.roleCid !== binding.roleCid) return "role-changed";
  if (entry.workspace !== binding.workspace) return "workspace-changed";
  if (entry.profile !== binding.profile || entry.anchor !== binding.anchor)
    return "invalid-state";
  const telemetry = entry.contextTelemetry;
  if (telemetry?.compactedByHarness) return "compacted";
  if (exact(telemetry)) {
    if (telemetry.lastContextTokens >= telemetry.contextWindow)
      return "overflow";
    if (telemetry.lastContextTokens / telemetry.contextWindow >= policy.ratio)
      return "context-ratio";
  } else if (entry.turnCount >= policy.maxDispatches) {
    return "max-dispatches";
  }
  return null;
}

const windows = process.platform === "win32";
const normalized = (path) => (windows ? path.toLowerCase() : path);
const related = (a, b) => {
  const contains = (root, target) => {
    const suffix = relative(root, target);
    return (
      !suffix ||
      (!isAbsolute(suffix) && suffix !== ".." && !suffix.startsWith(`..${sep}`))
    );
  };
  return contains(a, b) || contains(b, a);
};

function physicalPath(path) {
  try {
    return realpathSync.native(path);
  } catch (error) {
    const parent = dirname(path);
    if (error.code !== "ENOENT" || parent === path) throw error;
    return join(physicalPath(parent), basename(path));
  }
}

function isDirectoryAlias(path, physical, parent) {
  if (!windows || normalized(dirname(physical)) !== normalized(parent))
    return false;
  // A short name must identify the same directory under the verified parent.
  const alias = lstatSync(path, { bigint: true });
  const target = lstatSync(physical, { bigint: true });
  return (
    alias.isDirectory() &&
    target.isDirectory() &&
    alias.ino !== 0n &&
    alias.ino === target.ino &&
    alias.dev === target.dev
  );
}

function checkDirectory(path, parent, create, privateDirectory) {
  if (create) {
    try {
      mkdirSync(path, { mode: 0o700 });
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  }
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isDirectory()) throw new Error("Unsafe session state directory");
  const physical = realpathSync.native(path);
  if (
    (normalized(physical) !== normalized(path) &&
      !isDirectoryAlias(path, physical, parent)) ||
    (privateDirectory &&
      process.getuid &&
      (stat.uid !== process.getuid() || (stat.mode & 0o077) !== 0))
  )
    throw new Error("Unsafe session state directory");
  if (privateDirectory && windows) {
    const fingerprint = `${stat.dev}:${stat.ino}:${stat.birthtimeMs}`;
    if (verifiedWindowsDirectories.get(path) !== fingerprint) {
      const probe = spawnSync(
        join(
          process.env.SystemRoot || "C:\\Windows",
          "System32",
          "WindowsPowerShell",
          "v1.0",
          "powershell.exe",
        ),
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          `
$ErrorActionPreference = 'Stop'
$me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$acl = [System.IO.Directory]::GetAccessControl($env:SILVERMOON_SESSION_CHECK_PATH)
$allowed = @($me, 'S-1-5-18', 'S-1-5-32-544')
if ($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $me) { exit 1 }
foreach ($rule in $acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) {
  if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Value -notin $allowed) { exit 1 }
}
exit 0`,
        ],
        {
          windowsHide: true,
          timeout: 5000,
          stdio: "ignore",
          env: { ...process.env, SILVERMOON_SESSION_CHECK_PATH: path },
        },
      );
      if (probe.status !== 0)
        throw new Error("Cannot verify private session state");
      verifiedWindowsDirectories.set(path, fingerprint);
    }
  }
  return physical;
}

function localRoot(create, excluded) {
  const base = windows
    ? process.env.LOCALAPPDATA
    : process.env.XDG_STATE_HOME || join(homedir(), ".local", "state");
  if (!base || !isAbsolute(base) || (windows && !/^[A-Za-z]:[\\/]/.test(base)))
    throw new Error("No local state root");
  const root = join(resolve(base), "silvermoon", "runner-sessions", "v1");
  const physicalRoot = windows ? physicalPath(root) : root;
  if (
    excluded.some(
      (path) =>
        path &&
        (related(normalized(root), normalized(resolve(path))) ||
          (windows &&
            related(
              normalized(physicalRoot),
              normalized(physicalPath(resolve(path))),
            ))),
    )
  )
    throw new Error("Overlapping local state root");
  const paths = [];
  let parent = root;
  for (; dirname(parent) !== parent; parent = dirname(parent))
    paths.unshift(parent);
  if (windows) parent = realpathSync.native(parent);
  for (const path of paths) {
    parent = checkDirectory(path, parent, create, path === root);
    if (!parent) return null;
  }
  return parent;
}

function readSlot(path) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return undefined;
  if (
    !stat.isFile() ||
    stat.nlink !== 1 ||
    stat.size > limit ||
    (process.getuid &&
      (stat.uid !== process.getuid() || (stat.mode & 0o077) !== 0))
  )
    throw new Error("Unsafe session slot");
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const opened = fstatSync(fd);
    if (opened.ino !== stat.ino || opened.dev !== stat.dev)
      throw new Error("Session slot changed");
    const buffer = Buffer.alloc(limit + 1);
    const length = readSync(fd, buffer, 0, buffer.length, null);
    if (length > limit) throw new Error("Oversized session slot");
    return JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(
        buffer.subarray(0, length),
      ),
    );
  } finally {
    closeSync(fd);
  }
}

const invalidReasons = new Set([
  "explicit",
  "invalid-state",
  "harness-changed",
  "resume-failed",
  "session-missing",
  "compacted",
  "overflow",
]);

function validBaseline(baseline) {
  const hashes = ["contract", "description", "references"];
  if (
    !isRecord(baseline) ||
    Object.keys(baseline).length !== hashes.length + 2 ||
    !hashes.every((name) => isHash(baseline[name])) ||
    !Array.isArray(baseline.directives) ||
    !isRecord(baseline.directiveDigests)
  )
    return false;
  const ids = new Set(baseline.directives);
  return (
    ids.size === baseline.directives.length &&
    ids.size === Object.keys(baseline.directiveDigests).length &&
    [...ids].every(
      (id) =>
        typeof id === "string" &&
        id.length > 0 &&
        Object.hasOwn(baseline.directiveDigests, id) &&
        isHash(baseline.directiveDigests[id]),
    )
  );
}

function validatedSlot(raw, key) {
  if (raw === undefined) return null;
  if (isRecord(raw) && raw.v === 1 && raw.key === key) {
    if (
      raw.kind === "claimed" &&
      typeof raw.generation === "string" &&
      sessionIdPattern.test(raw.generation)
    )
      return raw;
    if (raw.kind === "invalid" && invalidReasons.has(raw.reason)) return raw;
    if (
      raw.kind === "ready" &&
      ["harness", "model", "roleCid"].every(
        (name) => typeof raw[name] === "string",
      ) &&
      ["workspace", "profile", "anchor"].every((name) => isHash(raw[name])) &&
      Number.isSafeInteger(raw.anchorSeq) &&
      raw.anchorSeq > 0 &&
      typeof raw.sessionId === "string" &&
      sessionIdPattern.test(raw.sessionId) &&
      Number.isSafeInteger(raw.turnCount) &&
      raw.turnCount > 0 &&
      Number.isSafeInteger(raw.lastUsedAt) &&
      raw.lastUsedAt > 0 &&
      typeof raw.lastStageId === "string" &&
      (raw.contextTelemetry === undefined ||
        validContextTelemetry(raw.contextTelemetry)) &&
      validBaseline(raw.baseline)
    )
      return raw;
  }
  throw new Error("Invalid stored session schema");
}

export function openRunnerSessions({ ledgerDir, storage, state, policy }) {
  const warn = (operation) =>
    console.warn(
      `[SILVERMOON_RUNNER_SESSION:${operation}] Local session state unavailable or invalid.`,
    );
  let project;
  const excluded = [
    ...Object.values(storage.paths).map((entry) => entry?.path),
    process.env.IPAB_STATE_DIR,
  ].flatMap((path) => {
    if (!path) return [];
    try {
      return [path, realpathSync.native(path)];
    } catch (error) {
      if (error.code !== "ENOENT") warn("storage");
      return [path];
    }
  });
  try {
    excluded.push(getObjectCacheRoot(ledgerDir));
    const creation = readEvents(ledgerDir).find(
      (event) => event.type === "project.initialized",
    );
    if (!creation) throw new Error("Missing project identity");
    project = digest([
      normalized(realpathSync.native(ledgerDir)),
      state.project.slug,
      creation,
    ]);
  } catch {
    warn("identity");
  }
  const keyOf = (taskId, role) => digest([project, taskId, role]);
  const write = (path, key, value) => {
    const text = JSON.stringify({ v: 1, key, ...value });
    if (Buffer.byteLength(text) > limit) throw new Error("Session slot limit");
    atomicWriteSync(path, text, { mode: 0o600 });
  };
  if (policy.resetKey) {
    const [taskId, role] = policy.resetKey;
    if (
      !project ||
      !state.tasks.has(taskId) ||
      !state.tasks
        .get(taskId)
        .tower?.stages.some(
          (stage) => stage.proposer === role || stage.approvers.includes(role),
        )
    )
      throw makeError(
        "INVALID_ARGUMENT",
        "Unknown session reset task or role.",
      );
    try {
      const key = keyOf(taskId, role);
      write(join(localRoot(true, excluded), `${key}.json`), key, {
        kind: "invalid",
        reason: "explicit",
      });
    } catch {
      throw makeError(
        "SESSION_RESET_FAILED",
        "Cannot invalidate local session state.",
      );
    }
  }
  return {
    prune(state, activeTasks) {
      if (!project) return;
      try {
        const root = localRoot(false, excluded);
        if (!root) return;
        for (const task of state.tasks.values()) {
          if (
            activeTasks.has(task.id) ||
            !["completed", "closed"].includes(task.status)
          )
            continue;
          const roles = new Set(
            task.tower?.stages.flatMap((stage) => [
              stage.proposer,
              ...stage.approvers,
            ]),
          );
          for (const role of roles)
            rmSync(join(root, `${keyOf(task.id, role)}.json`), { force: true });
        }
      } catch {
        warn("prune");
      }
    },
    claim(pkt, profile, task) {
      const fallback = { reason: planSession({ profile }, null, policy) };
      if (!project)
        return {
          reason:
            fallback.reason === "no-local-session"
              ? "invalid-state"
              : fallback.reason,
        };
      const key = keyOf(pkt.taskId, pkt.role);
      try {
        const cwd = resolve(pkt.workspace?.cwd || ledgerDir);
        const actual = realpathSync.native(cwd);
        const exclusions = [...excluded, cwd, actual, pkt.workspace?.repoPath];
        const root = localRoot(
          policy.mode !== "off" && Boolean(profile),
          exclusions,
        );
        if (!root) return fallback;
        const path = join(root, `${key}.json`);
        let entry;
        try {
          entry = validatedSlot(readSlot(path), key);
        } catch {
          warn("read");
          entry = { kind: "claimed" };
        }
        if (!profile || policy.mode === "off") {
          if (entry && entry.reason !== "explicit") {
            write(path, key, {
              kind: "invalid",
              reason:
                !profile && entry.harness && entry.harness !== pkt.harness
                  ? "harness-changed"
                  : "invalid-state",
            });
          }
          return { reason: planSession({ profile }, entry, policy) };
        }
        const binding = {
          harness: pkt.harness,
          model: pkt.model,
          roleCid: pkt.roleCid,
          workspace: digest([
            normalized(cwd),
            normalized(actual),
            pkt.workspaceRevision,
          ]),
          profile: digest(profile),
          anchor: null,
        };
        const handlePath = (sessionId) =>
          join(
            root,
            `${digest([binding.profile, sessionId.toLowerCase()])}.binding`,
          );
        if (entry?.kind === "ready") {
          const previous = readEventsAfter(
            ledgerDir,
            entry.anchorSeq - 1,
          ).findLast((event) => matchResult(event, pkt));
          if (
            previous &&
            readSlot(handlePath(entry.sessionId)) === key &&
            !hasLaterRoleLaunch(ledgerDir, task, pkt.role, previous)
          )
            binding.anchor = digest(previous);
        }
        const reason = planSession(binding, entry, policy);
        const generation = randomUUID();
        write(path, key, { kind: "claimed", generation });
        const baseline = dispatchPromptBaseline(pkt);
        return {
          reason,
          ...(reason === null && {
            sessionId: entry.sessionId,
            priorUsage: copilotUsageSnapshot(entry.copilotUsage),
            delta: {
              baseline: entry.baseline,
              nearLimit:
                !exact(entry.contextTelemetry) &&
                entry.turnCount === policy.maxDispatches - 1 &&
                (entry.lastStageId !== pkt.stageId ||
                  Boolean(pkt.latestReopen)),
            },
          }),
          finish({
            sessionId,
            contextTelemetry,
            matchedEvent,
            failure,
            reused,
            copilotUsage,
          }) {
            try {
              const owner =
                localRoot(false, exclusions) === root &&
                validatedSlot(readSlot(path), key);
              if (
                !owner ||
                owner.kind !== "claimed" ||
                owner.generation !== generation
              )
                throw new Error("Session ownership changed");
              if (
                !failure &&
                exact(contextTelemetry) &&
                contextTelemetry.lastContextTokens >=
                  contextTelemetry.contextWindow
              )
                failure = "overflow";
              if (failure) {
                write(path, key, { kind: "invalid", reason: failure });
                return;
              }
              if (!sessionId || !matchedEvent) return;
              const event = readEventsAfter(
                ledgerDir,
                matchedEvent.seq - 1,
              ).find(({ seq }) => seq === matchedEvent.seq);
              if (
                !event ||
                !matchResult(event, pkt) ||
                event.payload.dispatchId !== pkt.dispatchId
              )
                return;
              // Exclusive per-provider handle registration prevents cross-key
              // binding even when unrelated project owners finish concurrently.
              const handle = handlePath(sessionId);
              try {
                writeFileSync(handle, JSON.stringify(key), {
                  flag: "wx",
                  mode: 0o600,
                  flush: true,
                });
              } catch (error) {
                if (error.code !== "EEXIST" || readSlot(handle) !== key)
                  throw error;
              }
              write(path, key, {
                kind: "ready",
                ...binding,
                anchor: digest(event),
                anchorSeq: event.seq,
                sessionId,
                baseline,
                turnCount: reused ? entry.turnCount + 1 : 1,
                lastUsedAt: Date.now(),
                lastStageId: pkt.stageId,
                contextTelemetry,
                copilotUsage,
              });
            } catch {
              warn("publish");
            }
          },
        };
      } catch {
        warn("claim");
        return {
          reason:
            fallback.reason === "no-local-session"
              ? "invalid-state"
              : fallback.reason,
        };
      }
    },
  };
}
