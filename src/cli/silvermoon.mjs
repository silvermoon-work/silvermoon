#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs as parseStrictArgs } from "node:util";
import {
  BUILTIN_ADAPTER_NAMES,
  WAIT_REASONS,
  activateTask,
  addDirective,
  approveStage,
  archiveProject,
  assertStorage,
  closeTask,
  compareTaskIds,
  computeNextAction,
  configureTower,
  countTaskTags,
  createTask,
  deactivateTask,
  defineRole,
  defineTemplate,
  deriveStageStatus,
  mechanicalProjection,
  mechanicalHandoff,
  stageBasis,
  exportPreset,
  formatDoctorHuman,
  formatRunnerStatus,
  getFlagBool,
  getFlagInt,
  getFlagString,
  getLatestSeq,
  getRunnerConcurrencyFlag,
  getStrictOptionalString,
  readRepeatableOptions,
  handleCliError,
  importPreset,
  migrateDependencies,
  initProject,
  insertStage,
  inspectRunner,
  isCanonicalTaskId,
  listAvailablePresets,
  loadLedgerState,
  matchesTaskFocus,
  migrateObjects,
  parseArgs,
  parseInteractionExpectedCid,
  parsePriorityTaskFocus,
  parseTaskFocus,
  parseTaskResolution,
  pauseRunner,
  planTextInputs,
  preferencesError,
  prepareInteractionDocumentUpdate,
  prepareWikiDraft,
  printOutput,
  pruneTaskWorktree,
  readTextInputs,
  readUserConfig,
  recommendModel,
  rejectStage,
  retryStage,
  repairObjectViews,
  resolveAdapter,
  resolveBoundModel,
  resolveLedgerDir,
  resolveBoundObject,
  requireLedger,
  resolveStorage,
  restoreProject,
  resumeRunner,
  retireDirective,
  retireRole,
  runDoctorWithIpab,
  selectListedTasks,
  setRoleModel,
  setRunnerConcurrency,
  setStageApprovers,
  setTaskDeps,
  taskWaitView,
  validateWaitFlags,
  setTaskPriority,
  setTower,
  setWorkspace,
  showInteractionDocument,
  slugifyProjectName,
  storageError,
  syncRoleModels,
  tagTask,
  updateStage,
  updateWiki,
  waitForLedgerEvent,
  waitForSelection,
} from "../lib/core.mjs";
import { runRunnerCli, RUNNER_CONCURRENCY_HELP } from "./runner.mjs";
import { runServeCli } from "./serve.mjs";
import {
  getStageRecoveryOptions,
  rejectRetiredRecoverySyntax,
} from "./stage-recovery.mjs";
import {
  cliGateScope,
  formatWaitTask,
  statusTaskView,
} from "./status-view.mjs";
import { runWorkerCli } from "./worker.mjs";
import { parseCheckJson } from "../check-json.mjs";
import { readRegularFile } from "../read-regular-file.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const skillRoot = resolve(__dirname, "..");

function getPackageVersion() {
  const pkg = JSON.parse(readFileSync(join(skillRoot, "package.json"), "utf8"));
  return pkg.version || "0.0.0";
}

function printHelp() {
  console.log(`Silvermoon Master CLI (Project Spirit)

Usage:
  silvermoon <command> [--ledger <path> | --project <slug>] [options]
  silvermoon run --ledger <path> --adapter <id> [options]
  silvermoon serve [--host <ip>] [--port <n>] [--token <file|->]
  silvermoon worker --as <role> --ledger <path> <worker-command> [options]
  silvermoon --version | -V
  (or via: node bin/silvermoon.mjs ...)

Top-Level Namespaces:
  run                 Deterministic dual-loop Runner scheduler (run \`silvermoon run --help\`)
  serve               Read-only HTTP and SSE status server (run \`silvermoon serve --help\`)
  worker              Perspective-isolated Worker CLI (run \`silvermoon worker --help\`)

Master Commands:
  Project & Preset:
    init-project        --slug <slug> [--goal <file|->] [--ledger <path>]
    archive-project     --project <slug> [--out <path>] [--keep-source] [--json]
    restore-project     --from <archive-path> [--slug <new-slug>] [--json]
    migrate-objects     --project <slug> [--dry-run] [--json]
    repair-object-views --project <slug> [--json]
    import-preset       --preset <id-or-path> [--on-conflict fail|reuse|overwrite] [--rename <old=new>]...
    list-presets
    export-preset       --out <dir> [--id <id>] [--title <text>] [--description <file|->]

  Roles & Models:
    define-role         --from <dir> [--id <id>] [--title <text>] [--summary <text>] [--model-profile <p>]
    retire-role         --id <role>
    list-roles
    show-role           --id <role>
    set-role-model      --harness <id> --role <role> --model <model> [--reason <file|->]
    sync-role-models    --harness <id>
    list-role-models    [--harness <id>]

  Soul (Spirit Persona — interaction-only, zero ledger events, never injected into Worker prompts):
    show-soul           [--json]
    set-soul            (--from <file|-> | --patch <file|-> | --clear) [--expected-cid <cid|none>] [--json]
      Path:      $SILVERMOON_HOME/soul.md (default ~/.silvermoon/soul.md)
      Whitespace-only --from clears Soul and is also subject to --expected-cid.

  Templates:
    define-template     --from <dir> [--id <id>]
    list-templates
    show-template       --id <template>

  Preferences (Spirit collaboration only — not tone, Wiki, or workflow configuration):
    show-preferences    [--json]
    set-preferences     (--from <file|-> | --patch <file|-> | --clear) [--expected-cid <cid|none>] [--json]
      $SILVERMOON_HOME/preferences.md (default ~/.silvermoon/preferences.md).
      Use templates for formal workflow rules. Workers cannot use these commands.

    For both documents: show-soul --json and show-preferences --json return the
      raw file's cid (null only if missing; an empty file still has a CID).
      Pass that CID to --expected-cid for conditional --from, --patch, or --clear.
      Lowercase none requires a missing file, not an empty file or a skipped check.
      On INTERACTION_CAS_CONFLICT, re-read with the matching show command and --json,
      reconcile the edit, and retry with the new CID (none if missing), not unconditionally.
      --patch takes one JSON operation: append (text), replace (match, text), or
      delete (match). Match must occur exactly once; append does not create a file.

  Tasks & Workspace:
    create-task         --title <text> [--kind <k>] [--description <file|->]
                        [--priority <level>]
                        [--depends-on <id>]... [--related <id>]... [--template <id> | --tower <file-or-json>]
                        [--params <file>]
                        [--workspace-mode none|dir|git-worktree] [--workspace-path <path>] [--base-ref <ref>]
                        [--activate] [--tags <tag>]...
    tag-task            --task <id> [--add <tag|key:>]... [--remove <tag|key:>]... [--json]
                        Master only; any task status, including completed and closed.
                        --add key:value replaces the current value for key.
                        --remove key:value removes only an exact match; either option with key: clears key.
                        Do not combine --add and --remove for the same key.
    set-task-deps       --task <id> [--at <stage>] [--add <task[:stage]>]... [--remove <task[:stage]>]... [--clear] [--json]
                        Master only; repeat --add or --remove for each ID (no comma lists).
    migrate-dependencies (--dry-run | --expected-seq <seq>) [--json]
    set-task-priority   --task <id> --priority <level> [--json]  (Master only; backlog or active)
    set-tower           --task <id> (--template <id> | --tower <file-or-json>)
    set-workspace       --task <id> --mode none|dir|git-worktree [--path <path>] [--base-ref <ref>]
    activate-task       --task <id> [--template <id> | --tower <file-or-json>]
                        [--params <file>]
                        [--workspace-mode ...] [--workspace-path ...] [--base-ref ...]
    deactivate-task     --task <id> [--reason <file|->]
    close-task          --task <id> --resolution <spec> --reason <file|->
    retry-stage         --task <id> --stage <stage> --reason <file|->
      Retrying a stage invalidates it and downstream work, requiring fresh proposals and approvals. This can reactivate a completed task.
      Mechanical proposers attempt once per basis. Retry creates a new basis; it does not reset external state.
    prune-worktrees     --task <id> [--dry-run] (stop the Runner first)
                        spec: resolved-in:<taskId> | duplicate-to:<taskId> | wont-fix | obsolete

  Tower Adjustments:
    configure-tower     --task <id> [--skip <stage>]... [--enable <stage>]... [--reopen]
    set-stage-approvers --task <id> --stage <stage> (--approvers <role> [--approvers <role>]... | --clear) [--reopen]
    insert-stage        --task <id> --stage-spec <file-or-json> [--before <stage> | --after <stage> | --index <n>] [--reopen]
                        Stage specs may opt into a CID-pinned mechanicalProposer; proposer remains the fallback role. [--reopen]
                        Runs once per basis; recover read-only after writer exit. For handoff,
                        idempotency, authorization and upgrades: https://github.com/silvermoon-work/silvermoon/blob/main/docs/mechanical-proposer.zh-CN.md
    update-stage        --task <id> --stage <stage> --patch <file-or-json> [--reopen]

  User Gate Consensus:
    approve-stage       --task <id> --stage <stage> --proposal <seq> --confirmation <file|-> [--comment <file|->]
    reject-stage        --task <id> --stage <stage> --proposal <seq> --reason <file|-> [--confirmation <file|->]

  Knowledge & Queries:
    prepare-wiki-draft  [--draft-dir <dir>]
                        Edit only affected pages in the isolated draft, not shared Wiki.
    update-wiki         --from <draftDir> --expected-cid <cid> [--summary <text>]
    For stage rework, use worker prepare-draft; verify the prior proposalId/CID and
    feedback, and make local edits only. Explain any full rewrite in the summary.
    list-tasks          [--kind <k>] [--status backlog|active|completed|closed] [--blocked] [--incomplete]
                        [--priority <level>]
                        [--workspace <path>] [--tag <tag>] [--json]
    list-tags           [--json]
    show-task           --task <id>
    show-status         [--adapter <harness>] [--workspace <path>] [--tag <tag>] [--priority <level>] [--blocked] [--json]
    runner-status       [--json]

  任务优先级：
    urgent > high > normal > low（默认 normal，含历史任务）。
    list-tasks / show-status 的 --priority 精确筛选，只影响查询；任务列表仍按 ID 排序。
    Runner 同级按数字 ID 升序派发，不抢占在途工作；依赖与资源锁不变。
    首次写入优先级前请备份并统一升级账本读写端及 Runner；不保证旧版能读取新账本。

  Steering & Scheduling:
    doctor              [--adapter <id>] [--ledger <path> | --project <slug>] [--json]
    add-directive       --text <file|-> [--scope task|project] [--task <id>] [--stage <id>] [--role <role>]
    retire-directive    --id <dir-N> [--json] (Master only; including stage directives without --role)
      Acknowledgment does not retire a directive. Retirement preserves history but may change the stage basis.
      Adding or retiring a stage-targeted directive can reactivate a completed task: the affected stage and downstream work must be proposed and approved again.
    pause-runner        [--reason <file|->]
    resume-runner
    set-runner-concurrency --concurrency <n> [--json]  持久化项目 Runner 并发目标（仅 Master）
    next-action         --adapter <harness> [--max-rejections <n>]
    wait-event          [--tag <tag>] [--workspace <path>] [--task <id>]
                        [--on <event>]...
                        [--adapter <id>] [--after-seq <n>] [--timeout-ms <n>] [--json]

${RUNNER_CONCURRENCY_HELP}

Repeatable options (...): pass one value each time, never a comma-separated list.
Tags: use a plain tag or key:value (one value per key on each task). Each segment
  is 1–64 ASCII letters, digits, ".", "_" or "-", starting with a letter or digit.
  Tags are trimmed and lowercased. --tag matches one complete tag; --tags and
  --tag require a nonempty value after ":".
  Before first writing an attribute tag, stop the Runner and other writers,
  back up the ledger, and upgrade all readers, writers, and the Runner.
  Older versions cannot replay attribute tag history, even after clearing tags.
  --on events: ${WAIT_REASONS.join(" | ")}
  silvermoon wait-event --project demo --adapter copilot --on need-user --on task-terminal --on runner-stopped --json

Text Input Convention (<file|->):
  - Options typed <file|-> read strict UTF-8 text from a file path or "-" (stdin); inline text is not accepted.
  - At most one option per command invocation may use "-" (stdin); multiple "-" inputs fail immediately.
  - On Windows PowerShell, avoid double quotes for Markdown containing backticks; use a UTF-8 file or
    set UTF-8 pipe output and pipe a multiline single-quoted here-string (closing '@ must start at column 1):

$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
@'
Preserve \`backticks\`, $var, and multiline **Markdown**.
'@ | node bin/silvermoon.mjs add-directive --project demo --scope task --task 1 --text -
`);
}

function readJsonArg(raw) {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    return parseCheckJson(trimmed, 1024 * 1024);
  }
  return parseCheckJson(
    readRegularFile(resolve(trimmed), { limit: 1024 * 1024 }),
    1024 * 1024,
  );
}

function readCheckParams(flags) {
  const file = getStrictOptionalString(flags, "params");
  if (file === undefined) return undefined;
  return parseCheckJson(
    readRegularFile(resolve(file), { limit: 64 * 1024 }),
    64 * 1024,
  );
}
function parseWorkspaceFlags(flags, prefix = "workspace-") {
  const mode = getFlagString(flags, `${prefix}mode`, null);
  const wsPath = getFlagString(flags, `${prefix}path`, null);
  const baseRef = getFlagString(flags, `${prefix}base-ref`, null);
  if (!mode && !wsPath && !baseRef) return null;
  const ws = { mode: mode || "none" };
  if (wsPath) ws.path = wsPath;
  if (baseRef) ws.baseRef = baseRef;
  return ws;
}

function getLedger(flags) {
  return resolveLedgerDir(flags.ledger, flags.project);
}

function getStorage(flags, projectSlug = flags.project) {
  return resolveStorage({ ledgerOption: flags.ledger, projectSlug });
}

function getStrictBoolFlag(flags, key) {
  const raw = flags[key];
  if (raw === undefined) return false;
  if (Array.isArray(raw)) {
    throw new Error(`Flag --${key} cannot be specified more than once.`);
  }
  if (raw === true) return true;
  throw new Error(
    `Flag --${key} does not accept a value; pass --${key} alone.`,
  );
}

function getWaitOptions(flags, events) {
  const allowed = new Set([
    "ledger",
    "project",
    "tag",
    "workspace",
    "task",
    "on",
    "adapter",
    "after-seq",
    "timeout-ms",
    "json",
  ]);
  try {
    if (Object.keys(flags).some((key) => !allowed.has(key))) {
      throw new Error("Invalid wait-event arguments. See silvermoon --help.");
    }
    const focus = parseTaskFocus(flags);
    const taskId = getStrictOptionalString(flags, "task");
    if (taskId !== undefined && !isCanonicalTaskId(taskId)) {
      throw new Error("--task must be a canonical task ID.");
    }
    const selected = new Set(events.map((event) => event.toLowerCase()));
    if ([...selected].some((event) => !WAIT_REASONS.includes(event))) {
      throw new Error(`--on accepts only: ${WAIT_REASONS.join(", ")}.`);
    }
    const on = selected.size
      ? WAIT_REASONS.filter((event) => selected.has(event))
      : ["task-change"];
    const integer = (key) => {
      const raw = getStrictOptionalString(flags, key);
      if (raw === undefined) return undefined;
      if (!/^[0-9]+$/.test(raw) || !Number.isSafeInteger(Number(raw))) {
        throw new Error(`--${key} must be a non-negative safe integer.`);
      }
      return Number(raw);
    };
    const adapterId = getStrictOptionalString(flags, "adapter");
    const afterSeq = integer("after-seq");
    const timeoutMs = integer("timeout-ms") ?? 0;
    getStrictBoolFlag(flags, "json");
    return { focus, taskId, on, adapterId, afterSeq, timeoutMs };
  } catch (error) {
    throw Object.assign(error, { code: "INVALID_ARGUMENT" });
  }
}

async function runInteractionCli(command, args, flags) {
  const soul = command.endsWith("-soul");
  const writing = command.startsWith("set-");
  try {
    if (process.env.SILVERMOON_ROLE !== undefined) {
      throw preferencesError(
        command,
        "WORKER_FORBIDDEN",
        "Use a Spirit session, not a Worker.",
      );
    }
    let plan;
    let expectedCid;
    try {
      if (writing)
        expectedCid = parseInteractionExpectedCid(flags["expected-cid"]);
      plan = planTextInputs("master", command, flags);
      const allowed = writing
        ? ["json", "from", "patch", "clear", "expected-cid"]
        : ["json"];
      for (const key of Object.keys(flags)) {
        if (!allowed.includes(key)) {
          throw new Error(`${command}: unsupported option --${key}.`);
        }
      }
      if (args.length > 0) throw new Error(`${command}: unexpected argument.`);
      getStrictBoolFlag(flags, "json");
      if (
        writing &&
        Number(getStrictBoolFlag(flags, "clear")) + plan.length !== 1
      ) {
        throw new Error(
          `${command}: specify exactly one of --from <file|->, --patch <file|->, or --clear.`,
        );
      }
    } catch (error) {
      if (soul || error?.code === "INVALID_EXPECTED_CID") throw error;
      throw preferencesError(
        command,
        "INVALID_OPTIONS",
        writing
          ? "Specify exactly one of --from <file|->, --patch <file|->, or --clear."
          : "Only --json is supported.",
      );
    }
    if (!writing) {
      const result = await showInteractionDocument(command, flags.json);
      printOutput(
        flags,
        { ok: true, ...result },
        soul
          ? formatSoulHuman
          : ({ present, active, effective }) =>
              `Preferences: ${active ? "present (active)" : present ? "present (empty)" : "absent"}${
                active ? `\n\n${effective}` : ""
              }`,
      );
      return;
    }
    const update = prepareInteractionDocumentUpdate(command, expectedCid);
    let input;
    try {
      input = await readTextInputs(plan);
    } catch (error) {
      if (soul && plan[0]?.key === "from") throw error;
      const code =
        error?.code === "INVALID_UTF8" ? "INVALID_UTF8" : "INPUT_FAILED";
      throw preferencesError(
        command,
        code,
        `Supply readable UTF-8 from a regular file or stdin via --${plan[0].key}.`,
      );
    }
    printOutput(
      flags,
      { ok: true, ...(await update(input)) },
      soul
        ? undefined
        : ({ cleared }) =>
            cleared ? "Preferences cleared." : "Preferences saved.",
    );
  } catch (error) {
    handleCliError(flags, error);
  }
}

function formatSoulHuman(payload) {
  const lines = [
    `User soul: ${payload.path}`,
    `Status:    ${payload.active ? "已启用" : "未启用"}`,
  ];
  if (payload.active) lines.push("", payload.effective);
  return lines.join("\n");
}

function formatTaskSummary(task, state, gateScope) {
  return {
    id: task.id,
    title: task.title,
    kind: task.kind,
    priority: task.priority,
    tags: task.tags,
    description: task.description || "",
    ...taskWaitView(state._raw, task, gateScope),
    closure: task.closure ?? null,
    blocksParent: task.blocksParent,
    relatedTo: task.relatedTo,
    workspace: task.workspace,
    workspaceRevision: task.workspaceRevision,
    ...(task.params !== undefined
      ? { params: task.params, paramsDigest: task.paramsDigest }
      : {}),
    towerRevision: task.towerRevision,
    dispatchEpoch: task.dispatchEpoch,
    hasTower: Boolean(task.tower),
    stages: task.tower
      ? task.tower.stages.map((s, idx) => ({
          stageId: s.stageId,
          label: s.label,
          deliverable: s.deliverable,
          proposer: s.proposer,
          approvers: s.approvers,
          skipped: s.skipped,
          waitForChildren: s.waitForChildren,
          status: deriveStageStatus(task, idx),
          ...mechanicalProjection(
            state._raw,
            task,
            idx,
            deriveStageStatus(task, idx),
          ),
          contractRevision: s.contractRevision,
          approvalPolicyRevision: s.approvalPolicyRevision,
          currentProposalId: s.currentProposalId,
          currentConsensusId: s.currentConsensusId,
          consensusPolicyRevision: s.consensusPolicyRevision,
          proposals: s.proposals,
          reviews: s.reviews,
          ...(s.checks ? { checks: s.checks } : {}),
          ...(s.checkSlots ? { checkSlots: s.checkSlots } : {}),
          ...(s.mechanicalProposer && {
            mechanicalProposer: s.mechanicalProposer,
          }),
          ...(s.mechanicalProposer && {
            mechanicalHandoff: mechanicalHandoff(
              task,
              s,
              stageBasis(state._raw, task, idx),
            ),
          }),
        }))
      : [],
  };
}

function validateCloseTaskOptions(flags, args) {
  if (args.length)
    throw new Error("close-task does not accept positional arguments.");
  for (const key of Object.keys(flags)) {
    if (
      !["task", "resolution", "reason", "ledger", "project", "json"].includes(
        key,
      )
    ) {
      throw new Error(`close-task does not accept --${key}.`);
    }
  }
  getStrictBoolFlag(flags, "json");
  getStrictOptionalString(flags, "ledger");
  getStrictOptionalString(flags, "project");
  const taskId = getStrictOptionalString(flags, "task");
  if (!isCanonicalTaskId(taskId)) {
    throw new Error(
      "close-task requires --task <id> with a positive decimal task ID.",
    );
  }
  const resolution = getStrictOptionalString(flags, "resolution");
  parseTaskResolution(resolution);
  return { taskId, resolution };
}

function validateRetireDirectiveOptions(flags, args) {
  if (
    args.length ||
    Object.keys(flags).some(
      (key) => !["id", "ledger", "project", "json"].includes(key),
    ) ||
    typeof flags.id !== "string"
  ) {
    throw Object.assign(
      new Error(
        "Specify one --id <dir-N> with only ledger selection and --json options.",
      ),
      { code: "INVALID_DIRECTIVE_ID" },
    );
  }
  getStrictBoolFlag(flags, "json");
  getStrictOptionalString(flags, "ledger");
  getStrictOptionalString(flags, "project");
  return flags.id;
}

function validateSetTaskDepsOptions(flags, args) {
  if (args.length)
    throw new Error("set-task-deps does not accept positional arguments.");
  for (const key of Object.keys(flags)) {
    if (
      ![
        "task",
        "at",
        "add",
        "remove",
        "clear",
        "ledger",
        "project",
        "json",
      ].includes(key)
    ) {
      throw new Error(`set-task-deps does not accept --${key}.`);
    }
  }
  getStrictBoolFlag(flags, "json");
  getStrictOptionalString(flags, "ledger");
  getStrictOptionalString(flags, "project");
  const taskId = getStrictOptionalString(flags, "task");
  if (!isCanonicalTaskId(taskId)) {
    throw new Error(
      "set-task-deps requires --task <id> with a positive decimal task ID.",
    );
  }
  return {
    taskId,
    at: getStrictOptionalString(flags, "at") ?? null,
    add: [flags.add ?? []].flat(),
    remove: [flags.remove ?? []].flat(),
    clear: getStrictBoolFlag(flags, "clear"),
  };
}

async function runProjectArchiveCli(command, args) {
  const archiving = command === "archive-project";
  const json = args.includes("--json");
  if (args.length === 1 && args[0] === "--help") {
    console.log(
      archiving
        ? "Usage: silvermoon archive-project --project <slug> [--out <path>] [--keep-source] [--json]\nStop the Runner and other project writers first. The verified .tar.gz defaults to <archiveDir>/<slug>-<YYYY-MM-DD>[-HHMMSS].tar.gz (UTC). Existing files are never overwritten. By default, clean eligible worktrees and the active ledger are removed; --keep-source only makes a backup."
        : "Usage: silvermoon restore-project --from <archive-path> [--slug <new-slug>] [--json]\nVerify and replay the ledger into <dataDir>/projects/<slug>. The default slug comes from the archive. Existing targets are never overwritten; worktrees are not restored.",
    );
    return;
  }
  try {
    let values;
    try {
      const options = archiving
        ? {
            project: { type: "string" },
            out: { type: "string" },
            "keep-source": { type: "boolean" },
          }
        : { from: { type: "string" }, slug: { type: "string" } };
      const parsed = parseStrictArgs({
        args,
        options: { ...options, json: { type: "boolean" } },
        strict: true,
        tokens: true,
      });
      const seen = new Set();
      for (const token of parsed.tokens) {
        if (
          token.kind !== "option" ||
          seen.has(token.name) ||
          token.inlineValue
        )
          throw new Error(
            "Use each supported option at most once, without inline values.",
          );
        seen.add(token.name);
      }
      values = parsed.values;
      if (!(archiving ? values.project : values.from))
        throw new Error(
          archiving
            ? "Missing required --project <slug>."
            : "Missing required --from <archive-path>.",
        );
    } catch (error) {
      throw Object.assign(new Error(error.message), {
        code: "INVALID_ARGUMENT",
        phase: "arguments",
      });
    }
    const result = archiving
      ? await archiveProject({
          project: values.project,
          out: values.out,
          keepSource: values["keep-source"],
        })
      : await restoreProject({ from: values.from, slug: values.slug });
    if (json) console.log(JSON.stringify({ ok: true, command, ...result }));
    else if (!archiving)
      console.log(
        `Restored ${result.slug} to ${result.ledgerDir} (sequence ${result.latestSeq}).`,
      );
    else
      console.log(
        `Verified archive: ${result.archivePath}. ${result.sourceRemoved ? "Active ledger removed." : "Source retained."}`,
      );
  } catch (error) {
    const {
      code,
      phase,
      message,
      archivePath,
      verified,
      sourceRemoved,
      cleanup,
      residualPath,
    } = error;
    if (json)
      console.log(
        JSON.stringify({
          ok: false,
          command,
          code,
          phase,
          message,
          archivePath,
          verified,
          sourceRemoved,
          cleanup,
          residualPath,
        }),
      );
    else {
      console.error(`[${code}] ${message}`);
      if (archivePath)
        console.error(
          `Verified archive: ${archivePath}. ${sourceRemoved ? "Active ledger removed." : "Active ledger retained."}`,
        );
      if (cleanup?.removedTaskIds.length)
        console.error(
          `Removed worktrees for tasks: ${cleanup.removedTaskIds.join(", ")}.`,
        );
      if (cleanup?.blocked.length)
        console.error(
          `Worktree cleanup: ${cleanup.blocked.map(({ taskId, code }) => `${taskId ?? "unknown"}: ${code}`).join(", ")}.`,
        );
      if (residualPath)
        console.error(`Inspect residual data at ${residualPath}.`);
    }
    process.exitCode = 1;
  }
}

async function main() {
  const rawArgv = process.argv.slice(2);
  const proposerGithubToken = process.env.SILVERMOON_PROPOSER_GITHUB_TOKEN;
  delete process.env.SILVERMOON_PROPOSER_GITHUB_TOKEN;
  if (rawArgv[0] === "--version" || rawArgv[0] === "-V") {
    console.log(getPackageVersion());
    process.exit(0);
  }
  if (rawArgv[0] === "run") {
    await runRunnerCli(rawArgv.slice(1), { proposerGithubToken });
    return;
  }
  if (rawArgv[0] === "serve") {
    await runServeCli(rawArgv.slice(1));
    return;
  }
  if (rawArgv[0] === "worker") {
    await runWorkerCli(rawArgv.slice(1));
    return;
  }
  if (rawArgv[0] === "archive-project" || rawArgv[0] === "restore-project") {
    await runProjectArchiveCli(rawArgv[0], rawArgv.slice(1));
    return;
  }
  const { command, args, flags } = parseArgs(rawArgv);
  if (
    ["show-soul", "set-soul", "show-preferences", "set-preferences"].includes(
      command,
    )
  ) {
    if (
      command.endsWith("-soul") &&
      rawArgv.length === 2 &&
      ["--help", "-h"].includes(rawArgv[1])
    ) {
      printHelp();
      return;
    }
    await runInteractionCli(command, args, flags);
    return;
  }
  if (command === "set-runner-concurrency" && flags.help) {
    console.log(`用法：silvermoon set-runner-concurrency [--project <slug> | --ledger <path>] --concurrency <n> [--json]

${RUNNER_CONCURRENCY_HELP}`);
    return;
  }
  if (command === "prune-worktrees" && flags.help) {
    console.log(
      "Usage: silvermoon prune-worktrees [--project <slug> | --ledger <path>] --task <id> [--dry-run] [--json]\nStop the Runner and verify no external process is using the worktree. Only clean, merged worktrees of completed or closed tasks are eligible.",
    );
    return;
  }
  if (
    command === "set-task-deps" &&
    rawArgv.length === 2 &&
    ["--help", "-h"].includes(rawArgv[1])
  ) {
    console.log(`Usage: silvermoon set-task-deps [--project <slug> | --ledger <path>] --task <id> [--at <stage>] [--add <task[:stage]>]... [--remove <task[:stage]>]... [--clear] [--json]
Master only. Repeat --add or --remove for each prerequisite; do not use comma lists.
Only --at accepts task:stage targets. --clear clears the selected scope only.
Completed and closed tasks cannot be changed. DEPENDENCY_CYCLE includes the milestone path.`);
    return;
  }
  try {
    rejectRetiredRecoverySyntax(command, flags);
    if (!command || (flags.help && command !== "set-task-deps")) {
      printHelp();
      return;
    }
    validateWaitFlags(flags);
    const lists = readRepeatableOptions("master", command, flags, args);
    const closeTaskOptions =
      command === "close-task" ? validateCloseTaskOptions(flags, args) : null;
    let retryOptions;
    if (command === "retry-stage") {
      if (
        process.env.SILVERMOON_ROLE !== undefined ||
        Object.keys(process.env).some((key) =>
          key.startsWith("SILVERMOON_DISPATCH"),
        )
      ) {
        const error = new Error("Only the Master can retry a stage.");
        error.code = "FORBIDDEN";
        throw error;
      }
      retryOptions = getStageRecoveryOptions(command, flags, args);
    }
    const textPlan = planTextInputs("master", command, flags);
    if (command === "add-directive") {
      if (
        process.env.SILVERMOON_ROLE !== undefined ||
        process.env.SILVERMOON_DISPATCH_ID !== undefined
      )
        throw Object.assign(new Error("Only the Master can add directives."), {
          code: "FORBIDDEN",
        });
      if (
        args.length ||
        Object.keys(flags).some(
          (key) =>
            ![
              "ledger",
              "project",
              "scope",
              "task",
              "stage",
              "role",
              "text",
              "json",
            ].includes(key),
        )
      )
        throw new Error("Invalid arguments for add-directive.");
      for (const key of ["ledger", "project", "scope", "task", "stage", "role"])
        getStrictOptionalString(flags, key);
    }
    const textInputs = await readTextInputs(textPlan);

    switch (command) {
      case "migrate-dependencies": {
        if (process.env.SILVERMOON_ROLE || process.env.SILVERMOON_DISPATCH_ID)
          throw Object.assign(
            new Error("Only the Master can migrate dependencies."),
            { code: "FORBIDDEN" },
          );
        const allowed = [
          "ledger",
          "project",
          "json",
          "dry-run",
          "expected-seq",
        ];
        const seq = getStrictOptionalString(flags, "expected-seq");
        if (
          args.length ||
          Object.keys(flags).some((key) => !allowed.includes(key)) ||
          (seq !== undefined && !isCanonicalTaskId(seq))
        ) {
          throw new Error(
            "Usage: migrate-dependencies (--dry-run | --expected-seq N) [--json]",
          );
        }
        const result = await migrateDependencies({
          ledgerDir: getLedger(flags),
          dryRun: getStrictBoolFlag(flags, "dry-run"),
          expectedSeq: seq === undefined ? undefined : Number(seq),
        });
        printOutput(flags, result);
        if (!result.ok) process.exitCode = 1;
        break;
      }
      case "migrate-objects": {
        if (
          args.length ||
          (flags["dry-run"] !== undefined && flags["dry-run"] !== true)
        )
          throw new Error(
            "Usage: migrate-objects --project <slug> [--dry-run] [--json]",
          );
        const result = await migrateObjects({
          ledgerDir: getLedger(flags),
          dryRun: flags["dry-run"] === true,
        });
        printOutput(flags, result);
        if (!result.ok) process.exitCode = 1;
        break;
      }
      case "repair-object-views": {
        await repairObjectViews(getLedger(flags));
        printOutput(flags, { ok: true });
        break;
      }
      case "init-project": {
        const name =
          getStrictOptionalString(flags, "slug") ??
          getStrictOptionalString(flags, "project");
        if (name === undefined)
          throw new Error("init-project requires --slug <slug>.");
        const slug = slugifyProjectName(name);
        const goal = textInputs.goal ?? "";
        const storage = getStorage(flags, slug);
        const ledgerDir = requireLedger(storage);
        assertStorage(storage, ["ledger"], ["ledger"]);
        let res;
        try {
          res = await initProject({ ledgerDir, slug, goal });
        } catch (cause) {
          if (
            ![
              "EACCES",
              "EPERM",
              "EXDEV",
              "ENAMETOOLONG",
              "ENOTDIR",
              "EROFS",
              "ENOSPC",
            ].includes(cause.code)
          )
            throw cause;
          throw storageError(
            "PATH_ACCESS",
            "ledger",
            ledgerDir,
            "Initialize",
            cause,
          );
        }
        printOutput(flags, {
          ok: true,
          ledgerDir: res.ledgerDir,
          slug: res.slug,
          goal: res.goal,
          wikiCid: res.wikiCid,
          seq: res.seq,
        });
        break;
      }

      case "import-preset": {
        const ledgerDir = getLedger(flags);
        const presetRef = getFlagString(flags, "preset");
        if (!presetRef)
          throw new Error("import-preset requires --preset <id-or-path>.");
        const onConflict = getFlagString(flags, "on-conflict", "fail");
        const renames = lists.rename;
        const res = await importPreset({
          ledgerDir,
          presetRef,
          skillRoot,
          onConflict,
          renames,
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "list-presets": {
        let ledgerDir = null;
        try {
          ledgerDir = getLedger(flags);
        } catch {
          ledgerDir = null;
        }
        const res = listAvailablePresets({ ledgerDir, skillRoot });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "export-preset": {
        const ledgerDir = getLedger(flags);
        const outputDir = getFlagString(flags, "out");
        if (!outputDir) throw new Error("export-preset requires --out <dir>.");
        const res = await exportPreset({
          ledgerDir,
          outputDir,
          id: getFlagString(flags, "id"),
          title: getFlagString(flags, "title"),
          description: textInputs.description ?? "",
          defaultTemplate: getFlagString(flags, "default-template"),
          defaultTaskKind: getFlagString(flags, "default-task-kind", "task"),
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "define-role": {
        const ledgerDir = getLedger(flags);
        const fromDir = getFlagString(flags, "from");
        if (!fromDir) throw new Error("define-role requires --from <dir>.");
        const res = await defineRole({
          ledgerDir,
          fromDir,
          id: getFlagString(flags, "id"),
          title: getFlagString(flags, "title"),
          summary: getFlagString(flags, "summary"),
          modelProfile: getFlagString(flags, "model-profile"),
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "retire-role": {
        const ledgerDir = getLedger(flags);
        const id = getFlagString(flags, "id") || getFlagString(flags, "role");
        if (!id) throw new Error("retire-role requires --id <role>.");
        const res = await retireRole({ ledgerDir, id });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "list-roles": {
        const ledgerDir = getLedger(flags);
        const state = loadLedgerState(ledgerDir);
        const roles = [...state.roles.values()].sort((a, b) =>
          a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
        );
        printOutput(flags, { ok: true, roles });
        break;
      }

      case "show-role": {
        const ledgerDir = getLedger(flags);
        const id = getFlagString(flags, "id") || getFlagString(flags, "role");
        if (!id) throw new Error("show-role requires --id <role>.");
        const state = loadLedgerState(ledgerDir);
        const role = state.roles.get(id);
        if (!role) throw new Error(`Unknown role "${id}".`);
        const objDir = await resolveBoundObject(
          ledgerDir,
          role.cid,
          join(ledgerDir, "roles", role.id),
          { stable: true },
        );
        const content = readFileSync(join(objDir, "index.md"), "utf8");
        printOutput(flags, { ok: true, role, objectDir: objDir, content });
        break;
      }

      case "set-role-model": {
        const ledgerDir = getLedger(flags);
        const res = await setRoleModel({
          ledgerDir,
          harness:
            getFlagString(flags, "harness") || getFlagString(flags, "adapter"),
          role: getFlagString(flags, "role"),
          model: getFlagString(flags, "model"),
          reason: textInputs.reason ?? null,
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "sync-role-models": {
        const ledgerDir = getLedger(flags);
        const harness =
          getFlagString(flags, "harness") || getFlagString(flags, "adapter");
        const res = await syncRoleModels({ ledgerDir, harness });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "list-role-models": {
        const ledgerDir = getLedger(flags);
        const state = loadLedgerState(ledgerDir);
        const localConfig = readUserConfig();
        const filterHarness =
          getFlagString(flags, "harness") || getFlagString(flags, "adapter");
        const harnesses = filterHarness
          ? [filterHarness]
          : [
              ...new Set([
                ...BUILTIN_ADAPTER_NAMES,
                ...Object.keys(state.roleModels || {}),
                ...Object.keys(localConfig.adapters || {}),
              ]),
            ];
        const matrix = {};
        for (const h of harnesses) {
          matrix[h] = {};
          for (const role of state.roles.values()) {
            matrix[h][role.id] = {
              bound: resolveBoundModel(state, h, role.id),
              recommended: recommendModel(h, role, localConfig),
            };
          }
        }
        printOutput(flags, { ok: true, matrix });
        break;
      }

      case "define-template": {
        const ledgerDir = getLedger(flags);
        const fromDir = getFlagString(flags, "from");
        if (!fromDir) throw new Error("define-template requires --from <dir>.");
        const res = await defineTemplate({
          ledgerDir,
          fromDir,
          id: getFlagString(flags, "id"),
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "list-templates": {
        const ledgerDir = getLedger(flags);
        const state = loadLedgerState(ledgerDir);
        const templates = [...state.templates.values()].map((t) => ({
          id: t.id,
          title: t.title,
          description: t.description,
          cid: t.cid,
          workspace: t.workspace,
          stages: (t.towerSpec?.stages || []).map((s) => s.id),
        }));
        printOutput(flags, { ok: true, templates });
        break;
      }

      case "show-template": {
        const ledgerDir = getLedger(flags);
        const id =
          getFlagString(flags, "id") || getFlagString(flags, "template");
        if (!id) throw new Error("show-template requires --id <template>.");
        const state = loadLedgerState(ledgerDir);
        const tpl = state.templates.get(id);
        if (!tpl) throw new Error(`Unknown template "${id}".`);
        const objDir = await resolveBoundObject(
          ledgerDir,
          tpl.cid,
          join(ledgerDir, "templates", tpl.id),
          { stable: true },
        );
        printOutput(flags, { ok: true, template: tpl, objectDir: objDir });
        break;
      }

      case "create-task": {
        const ledgerDir = getLedger(flags);
        const res = await createTask({
          ledgerDir,
          actor: "silvermoon",
          isWorker: false,
          title: getFlagString(flags, "title"),
          kind: getFlagString(flags, "kind", "task"),
          priority: getStrictOptionalString(flags, "priority", {
            allowEmpty: true,
          }),
          tags: lists.tags,
          description: textInputs.description ?? "",
          dependsOn: lists["depends-on"],
          relatedTo: lists.related,
          templateId: getFlagString(flags, "template"),
          towerJson: readJsonArg(getFlagString(flags, "tower")),
          params: readCheckParams(flags),
          workspace: parseWorkspaceFlags(flags, "workspace-"),
          activate: getFlagBool(flags, "activate", false),
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "set-tower": {
        const ledgerDir = getLedger(flags);
        const res = await setTower({
          ledgerDir,
          taskId: getFlagString(flags, "task"),
          templateId: getFlagString(flags, "template"),
          towerJson: readJsonArg(getFlagString(flags, "tower")),
          params: readCheckParams(flags),
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "set-workspace": {
        const ledgerDir = getLedger(flags);
        const ws = {
          mode: getFlagString(flags, "mode", "none"),
          ...(getFlagString(flags, "path")
            ? { path: getFlagString(flags, "path") }
            : {}),
          ...(getFlagString(flags, "base-ref")
            ? { baseRef: getFlagString(flags, "base-ref") }
            : {}),
        };
        const res = await setWorkspace({
          ledgerDir,
          taskId: getFlagString(flags, "task"),
          workspace: ws,
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "activate-task": {
        const ledgerDir = getLedger(flags);
        const res = await activateTask({
          ledgerDir,
          taskId: getFlagString(flags, "task"),
          templateId: getFlagString(flags, "template"),
          towerJson: readJsonArg(getFlagString(flags, "tower")),
          params: readCheckParams(flags),
          workspace: parseWorkspaceFlags(flags, "workspace-"),
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "deactivate-task": {
        const ledgerDir = getLedger(flags);
        const res = await deactivateTask({
          ledgerDir,
          taskId: getFlagString(flags, "task"),
          reason: textInputs.reason ?? null,
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "close-task": {
        const res = await closeTask({
          ledgerDir: getLedger(flags),
          ...closeTaskOptions,
          reason: textInputs.reason,
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "configure-tower": {
        const ledgerDir = getLedger(flags);
        const res = await configureTower({
          ledgerDir,
          actor: "silvermoon",
          taskId: getFlagString(flags, "task"),
          skip: lists.skip,
          enable: lists.enable,
          reopen: getFlagBool(flags, "reopen", false),
          monotonicOnly: false,
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "set-stage-approvers": {
        const ledgerDir = getLedger(flags);
        const clearProvided = flags.clear !== undefined;
        const hasClear = clearProvided ? getFlagBool(flags, "clear") : false;
        if (clearProvided && !hasClear) {
          throw new Error(
            "set-stage-approvers: --clear=false is not allowed; omit --clear and pass --approvers <role> instead.",
          );
        }
        const hasApprovers = flags.approvers !== undefined;
        if (hasClear && hasApprovers) {
          throw new Error(
            "set-stage-approvers: specify either --approvers <role> or --clear, not both.",
          );
        }
        if (!hasClear && !hasApprovers) {
          throw new Error(
            "set-stage-approvers requires either --approvers <role> or --clear.",
          );
        }
        const res = await setStageApprovers({
          ledgerDir,
          actor: "silvermoon",
          taskId: getFlagString(flags, "task"),
          stageId: getFlagString(flags, "stage"),
          approvers: lists.approvers,
          addOnly: false,
          reopen: getFlagBool(flags, "reopen", false),
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "insert-stage": {
        const ledgerDir = getLedger(flags);
        const specRaw = getFlagString(flags, "stage-spec");
        if (!specRaw)
          throw new Error("insert-stage requires --stage-spec <file-or-json>.");
        const res = await insertStage({
          ledgerDir,
          taskId: getFlagString(flags, "task"),
          stageSpec: readJsonArg(specRaw),
          beforeStageId: getFlagString(flags, "before"),
          afterStageId: getFlagString(flags, "after"),
          index: getFlagInt(flags, "index", null),
          reopen: getFlagBool(flags, "reopen", false),
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "retry-stage": {
        const res = await retryStage({
          ledgerDir: getLedger(flags),
          ...retryOptions,
          reason: textInputs.reason,
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "update-stage": {
        const ledgerDir = getLedger(flags);
        const patchRaw = getFlagString(flags, "patch");
        if (!patchRaw)
          throw new Error("update-stage requires --patch <file-or-json>.");
        const res = await updateStage({
          ledgerDir,
          taskId: getFlagString(flags, "task"),
          stageId: getFlagString(flags, "stage"),
          patch: readJsonArg(patchRaw),
          reopen: getFlagBool(flags, "reopen", false),
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "approve-stage": {
        const ledgerDir = getLedger(flags);
        const res = await approveStage({
          ledgerDir,
          actor: "silvermoon",
          approver: "user",
          taskId: getFlagString(flags, "task"),
          stageId: getFlagString(flags, "stage"),
          proposalId: getFlagInt(flags, "proposal", null),
          comment: textInputs.comment ?? null,
          confirmation: textInputs.confirmation,
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "reject-stage": {
        const ledgerDir = getLedger(flags);
        const res = await rejectStage({
          ledgerDir,
          actor: "silvermoon",
          approver: "user",
          taskId: getFlagString(flags, "task"),
          stageId: getFlagString(flags, "stage"),
          proposalId: getFlagInt(flags, "proposal", null),
          reason: textInputs.reason,
          confirmation: textInputs.confirmation ?? null,
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "prepare-wiki-draft": {
        const ledgerDir = getLedger(flags);
        const res = await prepareWikiDraft({
          ledgerDir,
          draftDir: getFlagString(flags, "draft-dir"),
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "update-wiki": {
        const ledgerDir = getLedger(flags);
        const res = await updateWiki({
          ledgerDir,
          actor: "silvermoon",
          fromDir: getFlagString(flags, "from"),
          expectedCid: getFlagString(flags, "expected-cid"),
          summary: getFlagString(flags, "summary"),
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "list-tasks": {
        const ledgerDir = getLedger(flags);
        const state = loadLedgerState(ledgerDir);
        const gateScope = cliGateScope(
          flags,
          inspectRunner(ledgerDir, state.runner),
        );
        const tasks = selectListedTasks(state.tasks.values(), flags)
          .map((task) => formatTaskSummary(task, state, gateScope))
          .filter((task) => !flags.blocked || task.blocked);
        printOutput(
          flags,
          { ok: true, tasks },
          ({ tasks }) =>
            tasks.map(formatWaitTask).join("\n") || "No matching tasks.",
        );
        break;
      }

      case "tag-task": {
        const ledgerDir = getLedger(flags);
        const res = await tagTask({
          ledgerDir,
          taskId: getStrictOptionalString(flags, "task"),
          add: lists.add,
          remove: lists.remove,
        });
        printOutput(flags, res);
        break;
      }

      case "set-task-priority": {
        const res = await setTaskPriority({
          ledgerDir: getLedger(flags),
          taskId: getStrictOptionalString(flags, "task"),
          priority: getStrictOptionalString(flags, "priority", {
            allowEmpty: true,
          }),
        });
        printOutput(
          flags,
          res,
          ({ taskId, priority, changed, seq }) =>
            `Task ${taskId}: priority ${priority} (${changed ? `changed, seq=${seq}` : "unchanged, seq=null"}).`,
        );
        break;
      }

      case "set-task-deps": {
        const options = validateSetTaskDepsOptions(flags, args);
        const result = await setTaskDeps({
          ledgerDir: getLedger(flags),
          ...options,
        });
        printOutput(
          flags,
          result,
          ({ taskId, dependencies, changed }) =>
            `Task ${taskId}: ${changed ? "dependencies updated" : "no change"}; ${
              dependencies
                .map(
                  ({ at, taskId, stageId }) =>
                    `${at ?? "whole task"} waits for ${taskId}${stageId ? `:${stageId}` : ""}`,
                )
                .join("; ") || "no dependencies"
            }.`,
        );
        break;
      }

      case "list-tags": {
        const state = loadLedgerState(getLedger(flags));
        const tags = countTaskTags(state.tasks.values());
        printOutput(
          flags,
          { ok: true, tags },
          (result) =>
            result.tags
              .map(({ tag, count }) => `${tag}: ${count}`)
              .join("\n") || "No task tags.",
        );
        break;
      }

      case "runner-status": {
        const ledgerDir = getLedger(flags);
        const state = loadLedgerState(ledgerDir);
        const runner = inspectRunner(ledgerDir, state.runner);
        printOutput(flags, { ok: true, runner }, formatRunnerStatus);
        break;
      }

      case "show-task": {
        const ledgerDir = getLedger(flags);
        const taskId = getFlagString(flags, "task");
        if (!taskId) throw new Error("show-task requires --task <id>.");
        const state = loadLedgerState(ledgerDir);
        const task = state.tasks.get(String(taskId));
        if (!task) throw new Error(`Unknown task "${taskId}".`);
        const gateScope = cliGateScope(
          flags,
          inspectRunner(ledgerDir, state.runner),
        );
        printOutput(flags, {
          ok: true,
          task: formatTaskSummary(task, state, gateScope),
        });
        break;
      }

      case "show-status": {
        const focus = parsePriorityTaskFocus(flags);
        const storage = getStorage(flags);
        const ledgerDir = requireLedger(storage);
        const state = loadLedgerState(ledgerDir);
        const runner = inspectRunner(ledgerDir, state.runner);
        const gateScope = cliGateScope(flags, runner);
        const { adapter, maxRejections } = gateScope;
        const next = await computeNextAction(state, {
          ledgerDir,
          storage,
          adapter,
          maxRejections,
          skillRoot,
        });
        const roles = [...state.roles.values()]
          .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
          .map((r) => ({
            id: r.id,
            title: r.title,
          }));
        const tasks = [...state.tasks.values()]
          .filter((task) => matchesTaskFocus(task, focus))
          .sort((a, b) => compareTaskIds(a.id, b.id))
          .map((t) => ({
            id: t.id,
            title: t.title,
            kind: t.kind,
            priority: t.priority,
            tags: t.tags,
            ...taskWaitView(state._raw, t, gateScope),
            hasTower: Boolean(t.tower),
          }))
          .filter(
            (task) =>
              (!flags.blocked || task.blocked) &&
              (!flags.status || flags.status === task.status),
          );
        printOutput(
          flags,
          {
            ok: true,
            project: state.project,
            latestSeq: state.latestSeq,
            wiki: state.wiki,
            runner,
            waitModel: state.waitModel,
            gateScope,
            rolesCount: state.roles.size,
            roles,
            templatesCount: state.templates.size,
            tasks,
            ...statusTaskView(
              next,
              tasks,
              Boolean(
                focus.tag ||
                focus.workspace ||
                focus.priority ||
                flags.blocked ||
                flags.status,
              ),
            ),
          },
          ({ tasks, nextAction, gateScope }) =>
            `${tasks.map(formatWaitTask).join("\n") || "No matching tasks."}\nModel checks: ${gateScope.modelChecks}; max rejections: ${gateScope.maxRejections}${nextAction?.message ? `\n${nextAction.reason ?? nextAction.kind}: ${nextAction.message}` : ""}`,
        );
        break;
      }

      case "doctor": {
        if (flags.ledger !== undefined && flags.project !== undefined) {
          throw new Error(
            "Specify either --ledger <path> or --project <slug>, not both.",
          );
        }
        const adapter = getFlagString(flags, "adapter");
        const report = await runDoctorWithIpab({
          adapter,
          storage: getStorage(flags),
        });
        printOutput(flags, report, formatDoctorHuman);
        if (!report.ok) {
          process.exit(report.exitCode);
        }
        break;
      }

      case "prune-worktrees": {
        const allowed = new Set([
          "ledger",
          "project",
          "task",
          "dry-run",
          "json",
        ]);
        if (
          args.length ||
          Object.keys(flags).some((key) => !allowed.has(key))
        ) {
          throw new Error(
            "Invalid prune-worktrees arguments. See prune-worktrees --help.",
          );
        }
        const res = await pruneTaskWorktree({
          storage: getStorage(flags),
          taskId: getStrictOptionalString(flags, "task") ?? null,
          dryRun: getStrictBoolFlag(flags, "dry-run"),
        });
        printOutput(
          flags,
          res,
          (report) =>
            `Task ${report.taskId}: ${report.status}${report.worktreePath ? ` (${report.worktreePath})` : ""}${report.reason ? ` [${report.reason}] ${report.hint}` : ""}\nremoved=${report.removed}, pruned=${report.pruned}`,
        );
        if (!res.ok) process.exitCode = 1;
        break;
      }

      case "add-directive": {
        const ledgerDir = getLedger(flags);
        const res = await addDirective({
          ledgerDir,
          scope: getFlagString(flags, "scope", "task"),
          taskId: getFlagString(flags, "task"),
          stageId: getStrictOptionalString(flags, "stage") ?? null,
          role: getFlagString(flags, "role"),
          text: textInputs.text,
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "set-runner-concurrency": {
        if (
          process.env.SILVERMOON_ROLE !== undefined ||
          process.env.SILVERMOON_DISPATCH_ID !== undefined
        ) {
          throw Object.assign(new Error("仅 Master 可设置 Runner 并发。"), {
            code: "WORKER_FORBIDDEN",
          });
        }
        const concurrency = getRunnerConcurrencyFlag(flags);
        const res = await setRunnerConcurrency({
          ledgerDir: getLedger(flags),
          concurrency,
        });
        printOutput(
          flags,
          { ok: true, ...res },
          ({ concurrency, seq }) =>
            `已记录 Runner 并发目标 ${concurrency}（账本序号 ${seq}）。`,
        );
        break;
      }

      case "retire-directive": {
        const id = validateRetireDirectiveOptions(flags, args);
        const result = await retireDirective({
          ledgerDir: getLedger(flags),
          id,
        });
        printOutput(flags, { ok: true, ...result });
        break;
      }

      case "pause-runner": {
        const ledgerDir = getLedger(flags);
        const res = await pauseRunner({
          ledgerDir,
          reason: textInputs.reason ?? null,
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "resume-runner": {
        const ledgerDir = getLedger(flags);
        const res = await resumeRunner({ ledgerDir });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "next-action": {
        const storage = getStorage(flags);
        const ledgerDir = requireLedger(storage);
        const adapter =
          getFlagString(flags, "adapter") ||
          process.env.SILVERMOON_ADAPTER ||
          null;
        const state = loadLedgerState(ledgerDir);
        const gateScope = cliGateScope(
          flags,
          inspectRunner(ledgerDir, state.runner),
          adapter,
        );
        const next = await computeNextAction(state, {
          ledgerDir,
          storage,
          adapter: gateScope.adapter,
          skillRoot,
          maxRejections: gateScope.maxRejections,
        });
        printOutput(flags, { ok: true, ...next });
        break;
      }

      case "wait-event": {
        if (
          ["tag", "workspace", "task", "on", "priority"].some((key) =>
            Object.hasOwn(flags, key),
          )
        ) {
          const options = getWaitOptions(flags, lists.on);
          const storage = getStorage(flags);
          const ledgerDir = requireLedger(storage);
          let adapter = null;
          if (options.adapterId !== undefined) {
            try {
              adapter = resolveAdapter(options.adapterId, {
                skillRoot,
                userConfig: storage.config,
              }).id;
            } catch (error) {
              throw Object.assign(error, {
                code: error.code ?? "INVALID_ARGUMENT",
              });
            }
          }
          printOutput(
            flags,
            await waitForSelection(ledgerDir, { ...options, adapter }),
          );
          break;
        }
        const ledgerDir = getLedger(flags);
        const afterSeq = getFlagInt(
          flags,
          "after-seq",
          getLatestSeq(ledgerDir),
        );
        const timeoutMs = getFlagInt(flags, "timeout-ms", 0);
        const res = await waitForLedgerEvent(ledgerDir, afterSeq, {
          timeoutMs,
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      default:
        throw new Error(
          `Unknown silvermoon command: "${command}". Run with --help.`,
        );
    }
  } catch (err) {
    handleCliError(flags, err);
  }
}

main();
