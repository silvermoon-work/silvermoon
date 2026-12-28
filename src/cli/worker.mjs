import { resolve } from "node:path";
import {
  approveStage,
  assertMasterTaskPriority,
  raiseAndon,
  cleanupDraftDir,
  withProjectWriter,
  commitContextFromDraft,
  configureTower,
  createTask,
  deriveStageStatus,
  mechanicalProjection,
  getFlagBool,
  getFlagInt,
  getFlagString,
  getStrictOptionalString,
  handleCliError,
  inspectRunner,
  loadLedgerState,
  parseArgs,
  planTextInputs,
  prepareDraftDir,
  prepareWikiDraft,
  preflightStageChecks,
  printOutput,
  proposeStage,
  readContextNote,
  readRepeatableOptions,
  readTextInputs,
  rejectStage,
  resolveLedgerDir,
  selectListedTasks,
  setStageApprovers,
  workerTaskWaitView,
  updateWiki,
  validateRoleId,
  effectiveChecks,
  describeCheckAdditions,
  validateWaitFlags,
} from "../lib/core.mjs";
import {
  getStageRecoveryOptions,
  rejectRetiredRecoverySyntax,
} from "./stage-recovery.mjs";
import { cliGateScope, formatWaitTask } from "./status-view.mjs";

function printHelp() {
  console.log(`Silvermoon Worker CLI (Perspective-Isolated Role Entrypoint)

Usage:
  silvermoon worker --as <role> --ledger <path> <command> [options]
  node bin/silvermoon.mjs worker --as <role> --ledger <path> <command> [options]
  (role also falls back to SILVERMOON_ROLE; ledger to SILVERMOON_LEDGER)

Commands:
  Task Creation (backlog only):
    create-task     --title <text> [--kind <k>] [--description <file|->]
                    [--depends-on <id>]... [--related <id>]... [--tags <tag>]...

  Monotonic Tower Tightening:
    enable-stage    --task <id> --stage <stage> [--stage <stage>]...
    add-approver    --task <id> --stage <stage> --approver <role> [--approver <role>]...

  Consensus Transitions:
    propose-stage   --task <id> --stage <stage> --from <dir> [--summary <text>] [--append-checks <JSON file>] [--ack-directives <seq>] [--manual]
    approve-stage   --task <id> --stage <stage> [--proposal <seq>] [--comment <file|->] [--append-checks <JSON file>] [--ack-directives <seq>] [--manual]
    reject-stage    --task <id> --stage <stage> --reason <file|-> [--proposal <seq>] [--ack-directives <seq>] [--manual]
    andon           --task <id> --stage <stage> --reason <file|-> [--check <key>] (live dispatch only)
                    Use --check <key> to challenge an effective gate.
    run-check       --task <id> --stage <stage> --from <draft deliverable> (preflight only)
    Follow both [NEW] and [ACTIVE] directives. Acknowledgment does not retire them.
    If supplied, --ack-directives must be a non-negative safe integer in decimal digits.
    Use the Runner's directive watermark. On STALE_DISPATCH, keep the draft and wait for redispatch.

  Drafts & Context Notes (CAS):
    prepare-draft   --task <id> [--stage <stage>] [--draft-dir <dir>]
                    For rework verify the prior proposalId/CID and feedback. Edit only the
                    affected parts in the isolated draft; explain any full rewrite in the summary.
    read-context    --task <id>
    commit-context  --task <id> --from <draftDir> [--expected-cid <cid>] [--cleanup]
    cleanup-draft   --from <draftDir>

  Knowledge & Queries:
    prepare-wiki-draft [--draft-dir <dir>]
                       Edit only affected pages in the isolated draft, not shared Wiki.
    update-wiki        --from <draftDir> --expected-cid <cid> [--summary <text>]
    list-tasks         [--kind <k>] [--status backlog|active|completed|closed] [--blocked] [--incomplete]
                       [--priority <level>]
                       [--workspace <path>] [--tag <tag>] [--json]
    show-task          --task <id>

Repeatable options (...): pass one value each time, never a comma-separated list.
Tags: --tags accepts plain tags and key:value with one value per key; --tag
  matches one complete tag. Each segment is 1–64 ASCII letters, digits, ".", "_"
  or "-", starting with a letter or digit. Tags are trimmed and lowercased.
  An empty value after ":" is not accepted.
  silvermoon worker --as dev --ledger ./ledger add-approver --task 1 --stage work --approver arch --approver qa

Text Input Convention (<file|->):
  - Options typed <file|-> read strict UTF-8 text from a file path or "-" (stdin); inline text is not accepted.
  - At most one option per command invocation may use "-" (stdin); multiple "-" inputs fail immediately.
  - On Windows PowerShell, avoid double quotes for Markdown containing backticks; use a UTF-8 file or
    set UTF-8 pipe output and pipe a multiline single-quoted here-string (closing '@ must start at column 1):

$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
@'
Preserve \`backticks\`, $var, and multiline **Markdown**.
'@ | node bin/silvermoon.mjs worker --as arch --ledger ./ledger reject-stage --task 1 --stage implementation --proposal 1 --reason -
`);
}

function resolveWorkerRole(flags) {
  const raw = getFlagString(flags, "as") || process.env.SILVERMOON_ROLE || "";
  if (!raw.trim()) {
    throw new Error(
      "Missing worker role. Pass --as <role> or set SILVERMOON_ROLE.",
    );
  }
  return validateRoleId(raw);
}

const DISPATCH_OVERRIDE_FLAGS = [
  "dispatch-id",
  "basis-cid",
  "dispatch-epoch",
  "tower-revision",
  "contract-revision",
  "approval-policy-revision",
  "workspace-revision",
  "expected-upstream-consensus",
  "expected-proposal",
  "directive-watermark",
  "role-cid",
];

function readDirectiveAck(flags) {
  const raw = flags["ack-directives"];
  if (raw === undefined) return null;
  const seq =
    typeof raw === "string" && /^[0-9]+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(seq)) {
    const err = new Error(
      "--ack-directives requires one non-negative safe integer in decimal digits.",
    );
    err.code = "INVALID_DIRECTIVE_ACK";
    throw err;
  }
  return seq;
}

function readDispatchPreconditionsStrict(flags, { requireManual = true } = {}) {
  const inDispatchEnv = Boolean(
    process.env.SILVERMOON_DISPATCH_PRECONDITIONS !== undefined ||
    process.env.SILVERMOON_DISPATCH_ID !== undefined ||
    process.env.SILVERMOON_DISPATCH_EPOCH !== undefined ||
    process.env.SILVERMOON_DISPATCH !== undefined,
  );

  if (inDispatchEnv) {
    // Forbid CLI flags from overriding Runner-injected dispatch preconditions
    const attemptedOverrides = DISPATCH_OVERRIDE_FLAGS.filter(
      (f) => flags[f] !== undefined,
    );
    if (attemptedOverrides.length > 0) {
      const err = new Error(
        `Cannot override Runner-injected dispatch preconditions via CLI flags: ${attemptedOverrides.map((f) => `--${f}`).join(", ")}.`,
      );
      err.code = "FORBIDDEN";
      throw err;
    }

    const rawJson = process.env.SILVERMOON_DISPATCH_PRECONDITIONS;
    if (!rawJson || !rawJson.trim()) {
      const err = new Error(
        "Missing or empty SILVERMOON_DISPATCH_PRECONDITIONS in Runner dispatch environment.",
      );
      err.code = "INVALID_DISPATCH_ENV";
      throw err;
    }

    let parsed;
    try {
      parsed = JSON.parse(rawJson);
    } catch (parseErr) {
      const err = new Error(
        `Corrupted SILVERMOON_DISPATCH_PRECONDITIONS JSON: ${parseErr.message}`,
      );
      err.code = "INVALID_DISPATCH_ENV";
      throw err;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      const err = new Error(
        "SILVERMOON_DISPATCH_PRECONDITIONS must be a JSON object.",
      );
      err.code = "INVALID_DISPATCH_ENV";
      throw err;
    }
    return parsed;
  }

  // Outside Runner dispatch environment: require explicit --manual
  if (requireManual && !getFlagBool(flags, "manual", false)) {
    const err = new Error(
      "Standalone worker stage submission outside Runner requires explicit --manual flag.",
    );
    err.code = "MANUAL_MODE_REQUIRED";
    throw err;
  }
  return null;
}

function formatTask(task, state, gateScope) {
  return {
    id: task.id,
    title: task.title,
    kind: task.kind,
    priority: task.priority,
    tags: task.tags,
    description: task.description || "",
    ...workerTaskWaitView(state._raw, task, gateScope),
    closure: task.closure ?? null,
    blocksParent: task.blocksParent,
    relatedTo: task.relatedTo,
    workspace: task.workspace,
    ...(task.params !== undefined
      ? { params: task.params, paramsDigest: task.paramsDigest }
      : {}),
    towerRevision: task.towerRevision,
    dispatchEpoch: task.dispatchEpoch,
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
          proposals: s.proposals,
          reviews: s.reviews,
          ...(s.checks ? { checks: s.checks } : {}),
          ...(s.checkSlots ? { checkSlots: s.checkSlots } : {}),
          ...(s.checks || s.checkSlots
            ? {
                effectiveChecks: effectiveChecks(task, idx),
                checkAdditions: describeCheckAdditions(task, idx),
              }
            : {}),
        }))
      : [],
  };
}

export async function runWorkerCli(argv = process.argv.slice(2)) {
  const { command, args, flags } = parseArgs(argv);
  try {
    rejectRetiredRecoverySyntax(command, flags);
    if (!command || flags.help) {
      printHelp();
      return;
    }
    if (
      Object.hasOwn(flags, "append-checks") &&
      !["propose-stage", "approve-stage"].includes(command)
    )
      throw new Error(
        "--append-checks is only accepted by propose-stage or approve-stage.",
      );
    if (Object.hasOwn(flags, "params"))
      throw new Error("Only the Master may bind task parameters.");
    validateWaitFlags(flags);
    const lists = readRepeatableOptions("worker", command, flags, args);
    const textPlan = planTextInputs("worker", command, flags);
    const role = resolveWorkerRole(flags);
    const ledgerDir = resolveLedgerDir(flags.ledger, flags.project);
    let andonOptions;
    if (command === "andon") {
      andonOptions = getStageRecoveryOptions(command, flags, args);
      const pre = readDispatchPreconditionsStrict(flags, {
        requireManual: false,
      });
      if (
        !pre ||
        !process.env.SILVERMOON_LEDGER ||
        resolve(process.env.SILVERMOON_LEDGER) !== ledgerDir ||
        process.env.SILVERMOON_ROLE !== role ||
        process.env.SILVERMOON_TASK_ID !== andonOptions.taskId ||
        process.env.SILVERMOON_STAGE_ID !== andonOptions.stageId ||
        process.env.SILVERMOON_ACTION !== pre.action ||
        process.env.SILVERMOON_DISPATCH_ID !== pre.dispatchId
      ) {
        const error = new Error(
          "andon requires the Worker's own active Runner dispatch.",
        );
        error.code = "FORBIDDEN";
        throw error;
      }
      andonOptions.dispatchPreconditions = pre;
    }
    const textInputs = await readTextInputs(textPlan);

    switch (command) {
      case "andon": {
        const res = await raiseAndon({
          ledgerDir,
          role,
          ...andonOptions,
          reason: textInputs.reason,
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "create-task": {
        if (Object.hasOwn(flags, "priority"))
          assertMasterTaskPriority(role, true);
        const res = await createTask({
          ledgerDir,
          actor: role,
          isWorker: true, // forced backlog
          title: getFlagString(flags, "title"),
          kind: getFlagString(flags, "kind", "bug"),
          tags: lists.tags,
          description: textInputs.description ?? "",
          dependsOn: lists["depends-on"],
          relatedTo: lists.related,
          activate: false,
          dispatchPreconditions: readDispatchPreconditionsStrict(flags, {
            requireManual: false,
          }),
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "enable-stage": {
        if (!lists.stage.length) {
          throw new Error("enable-stage requires --stage <stage>.");
        }
        const res = await configureTower({
          ledgerDir,
          actor: role,
          taskId: getFlagString(flags, "task"),
          skip: [],
          enable: lists.stage,
          reopen: false,
          monotonicOnly: true,
          dispatchPreconditions: readDispatchPreconditionsStrict(flags, {
            requireManual: false,
          }),
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "add-approver": {
        if (!lists.approver.length) {
          throw new Error("add-approver requires --approver <role>.");
        }
        const res = await setStageApprovers({
          ledgerDir,
          actor: role,
          taskId: getFlagString(flags, "task"),
          stageId: getStrictOptionalString(flags, "stage"),
          approvers: lists.approver,
          addOnly: true,
          reopen: false,
          dispatchPreconditions: readDispatchPreconditionsStrict(flags, {
            requireManual: false,
          }),
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "propose-stage": {
        const fromDir = getFlagString(flags, "from");
        if (!fromDir) throw new Error("propose-stage requires --from <dir>.");
        const res = await proposeStage({
          ledgerDir,
          role,
          taskId: getFlagString(flags, "task"),
          stageId: getFlagString(flags, "stage"),
          fromDir,
          summary: getFlagString(flags, "summary"),
          dispatchPreconditions: readDispatchPreconditionsStrict(flags),
          ackDirectiveSeq: readDirectiveAck(flags),
          appendChecksFile: getStrictOptionalString(flags, "append-checks"),
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "approve-stage": {
        const res = await approveStage({
          ledgerDir,
          actor: role,
          approver: role,
          taskId: getFlagString(flags, "task"),
          stageId: getFlagString(flags, "stage"),
          proposalId: getFlagInt(flags, "proposal", null),
          comment: textInputs.comment ?? null,
          dispatchPreconditions: readDispatchPreconditionsStrict(flags),
          ackDirectiveSeq: readDirectiveAck(flags),
          appendChecksFile: getStrictOptionalString(flags, "append-checks"),
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "run-check": {
        const fromDir = getStrictOptionalString(flags, "from");
        if (!fromDir)
          throw new Error("run-check requires --from <draft deliverable>.");
        const result = await preflightStageChecks({
          ledgerDir,
          role,
          taskId: getFlagString(flags, "task"),
          stageId: getFlagString(flags, "stage"),
          fromDir,
          dispatchPreconditions: readDispatchPreconditionsStrict(flags, {
            requireManual: false,
          }),
        });
        printOutput(flags, result);
        break;
      }

      case "reject-stage": {
        const res = await rejectStage({
          ledgerDir,
          actor: role,
          approver: role,
          taskId: getFlagString(flags, "task"),
          stageId: getFlagString(flags, "stage"),
          proposalId: getFlagInt(flags, "proposal", null),
          reason: textInputs.reason,
          dispatchPreconditions: readDispatchPreconditionsStrict(flags),
          ackDirectiveSeq: readDirectiveAck(flags),
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "prepare-draft": {
        const taskId = getFlagString(flags, "task");
        if (!taskId) throw new Error("prepare-draft requires --task <id>.");
        const state = loadLedgerState(ledgerDir);
        const task = state.tasks.get(String(taskId));
        if (!task) throw new Error(`Unknown task "${taskId}".`);
        const res = await prepareDraftDir({
          ledgerDir,
          task,
          role,
          stageId: getFlagString(flags, "stage"),
          draftDir: getFlagString(flags, "draft-dir"),
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "read-context": {
        const taskId = getFlagString(flags, "task");
        if (!taskId) throw new Error("read-context requires --task <id>.");
        const res = await readContextNote({ ledgerDir, taskId, role });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "commit-context": {
        const taskId = getFlagString(flags, "task");
        const fromDir = getFlagString(flags, "from");
        if (!taskId || !fromDir) {
          throw new Error(
            "commit-context requires --task <id> and --from <draftDir>.",
          );
        }
        const expectedCid =
          flags["expected-cid"] !== undefined
            ? getFlagString(flags, "expected-cid")
            : undefined;
        const res = await commitContextFromDraft({
          ledgerDir,
          taskId,
          role,
          draftDir: fromDir,
          expectedCid,
          cleanup: Boolean(flags.cleanup),
          dispatchPreconditions: readDispatchPreconditionsStrict(flags, {
            requireManual: false,
          }),
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "cleanup-draft": {
        const fromDir = getFlagString(flags, "from");
        if (!fromDir)
          throw new Error("cleanup-draft requires --from <draftDir>.");
        const res = await withProjectWriter(ledgerDir, () =>
          cleanupDraftDir(fromDir),
        );
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "prepare-wiki-draft": {
        const res = await prepareWikiDraft({
          ledgerDir,
          draftDir: getFlagString(flags, "draft-dir"),
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "update-wiki": {
        const res = await updateWiki({
          ledgerDir,
          actor: role,
          fromDir: getFlagString(flags, "from"),
          expectedCid: getFlagString(flags, "expected-cid"),
          summary: getFlagString(flags, "summary"),
        });
        printOutput(flags, { ok: true, ...res });
        break;
      }

      case "list-tasks": {
        const state = loadLedgerState(ledgerDir);
        const gateScope = cliGateScope(
          flags,
          inspectRunner(ledgerDir, state.runner),
        );
        const tasks = selectListedTasks(state.tasks.values(), flags)
          .map((task) => formatTask(task, state, gateScope))
          .filter((task) => !flags.blocked || task.blocked);
        printOutput(
          flags,
          { ok: true, tasks },
          ({ tasks }) =>
            tasks.map(formatWaitTask).join("\n") || "No matching tasks.",
        );
        break;
      }

      case "show-task": {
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
          task: formatTask(task, state, gateScope),
        });
        break;
      }

      default:
        throw new Error(
          `Unknown worker command: "${command}". Run with --help.`,
        );
    }
  } catch (err) {
    handleCliError(flags, err);
  }
}
