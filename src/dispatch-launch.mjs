import { spawn } from "node:child_process";
import { recordDispatchLaunch } from "./dispatch-comparisons.mjs";
import { leaseDispatchObjects } from "./objects.mjs";
import { sessionControl } from "./session-control.mjs";
import {
  formatRoleSkillIssue,
  parseRoleSkillIssue,
  ROLE_SKILL_DIAGNOSTIC_PREFIX,
} from "./role-skills.mjs";

function buildChildEnv(pkt, storage, preconditions) {
  const environment = { ...process.env };
  delete environment.SILVERMOON_PROPOSER_GITHUB_TOKEN;
  delete environment.SILVERMOON_PROPOSER_TARGETS;
  preconditions ??= {
    dispatchId: pkt.dispatchId,
    taskId: pkt.taskId,
    stageId: pkt.stageId,
    basisCid: pkt.basisCid,
    action: pkt.action,
    role: pkt.role,
    roleCid: pkt.roleCid,
    dispatchEpoch: pkt.dispatchEpoch,
    towerRevision: pkt.towerRevision,
    contractRevision: pkt.contractRevision,
    approvalPolicyRevision: pkt.approvalPolicyRevision,
    expectedUpstreamConsensusId: pkt.expectedUpstreamConsensusId,
    expectedProposalId: pkt.expectedProposalId,
    workspaceRevision: pkt.workspaceRevision,
    directiveWatermarkSeq: pkt.directiveWatermarkSeq,
  };
  return {
    ...environment,
    SILVERMOON_HOME: storage.paths.configHome.path,
    SILVERMOON_LEDGER: pkt.ledgerDir,
    SILVERMOON_ROLE: pkt.role,
    SILVERMOON_TASK_ID: String(pkt.taskId),
    SILVERMOON_STAGE_ID: pkt.stageId,
    SILVERMOON_BASIS_CID: pkt.basisCid,
    SILVERMOON_ACTION: pkt.action,
    SILVERMOON_DISPATCH_ID: pkt.dispatchId,
    SILVERMOON_ROLE_CID: pkt.roleCid || "",
    SILVERMOON_DISPATCH_EPOCH: String(pkt.dispatchEpoch),
    SILVERMOON_TOWER_REVISION: String(pkt.towerRevision),
    SILVERMOON_CONTRACT_REVISION: String(pkt.contractRevision),
    SILVERMOON_APPROVAL_POLICY_REVISION: String(pkt.approvalPolicyRevision),
    SILVERMOON_WORKSPACE_REVISION: String(pkt.workspaceRevision),
    SILVERMOON_EXPECTED_UPSTREAM_CONSENSUS_ID:
      pkt.expectedUpstreamConsensusId === null
        ? "null"
        : String(pkt.expectedUpstreamConsensusId),
    SILVERMOON_EXPECTED_PROPOSAL_ID:
      pkt.expectedProposalId === null ? "null" : String(pkt.expectedProposalId),
    SILVERMOON_DIRECTIVE_WATERMARK_SEQ: String(pkt.directiveWatermarkSeq),
    SILVERMOON_DISPATCH_PRECONDITIONS: JSON.stringify(preconditions),
  };
}

export function startDispatch(
  adapterInfo,
  pkt,
  storage,
  preconditions,
  {
    onStarted,
    onEnded,
    launchReceipt = { recorded: false },
    startedAt = performance.now(),
  } = {},
) {
  return new Promise((resolveRun) => {
    let stdout = "";
    let stderr = "";
    let releaseObjects;
    let child;
    const builtin = adapterInfo.source === "builtin";
    const control =
      pkt.session &&
      sessionControl(pkt, startedAt, builtin && adapterInfo.id === "copilot");
    try {
      child = spawn(adapterInfo.executable, adapterInfo.args, {
        cwd: pkt.workspace?.cwd || pkt.ledgerDir,
        env: {
          ...buildChildEnv(pkt, storage, preconditions),
          SILVERMOON_LAUNCH_RECEIPT: builtin ? "1" : "",
        },
        stdio: [
          "pipe",
          "pipe",
          "pipe",
          ...(control
            ? [builtin ? "pipe" : "ignore", "pipe"]
            : builtin
              ? ["pipe"]
              : []),
        ],
      });
    } catch (error) {
      resolveRun({
        status: null,
        signal: null,
        error,
        stdout,
        stderr,
        exited: true,
      });
      return;
    }

    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk) => {
      stderr += chunk;
    });
    if (control) {
      child.stdio[4].setEncoding("utf8").on("data", control.push);
      child.stdio[4].on("error", control.invalidate);
    }
    let error = null;
    let ended = false;
    let started = false;
    const end = () => {
      if (ended) return;
      ended = true;
      if (started) onEnded?.();
    };
    const recordLaunch = () => {
      try {
        if (!launchReceipt.recorded) {
          recordDispatchLaunch(pkt);
          launchReceipt.recorded = true;
        }
      } catch (err) {
        error ??= err;
        child.kill();
        return;
      }
      if (!ended && !started && !error) {
        started = true;
        onStarted?.();
      }
    };
    if (builtin) {
      let receipt = "";
      let recorded = false;
      child.stdio[3].setEncoding("utf8").on("data", (chunk) => {
        if (recorded) return;
        receipt += chunk;
        if (receipt === "started\n") {
          recorded = true;
          recordLaunch();
        } else if (!"started\n".startsWith(receipt)) {
          recorded = true;
          error ??= new Error(
            "Invalid built-in adapter launch acknowledgment.",
          );
          child.kill();
        }
      });
      child.stdio[3].on("error", (err) => {
        error ??= err;
      });
    }
    child.on("error", (err) => {
      error = err;
    });
    child.stdin.on("error", (err) => {
      error ??= err;
    });
    child.once("exit", end);
    child.on("close", (status, signal) => {
      end();
      try {
        releaseObjects?.();
      } catch (err) {
        error ??= err;
      }
      stderr = stderr
        .split(/\r?\n/)
        .filter((line) => {
          if (!line.startsWith(ROLE_SKILL_DIAGNOSTIC_PREFIX)) return true;
          const issue = parseRoleSkillIssue(line);
          if (issue) console.warn(formatRoleSkillIssue(issue));
          return false;
        })
        .join("\n");
      resolveRun({
        status,
        signal,
        error,
        stdout,
        stderr,
        control: control?.close(),
        exited: !child.pid || (signal === null && status !== null),
      });
    });

    try {
      if (child.pid) releaseObjects = leaseDispatchObjects(pkt, child.pid);
      child.stdin.end(JSON.stringify(pkt), (err) => {
        if (!err && child.pid && !builtin) recordLaunch();
      });
    } catch (err) {
      error = err;
      child.kill();
    }
  });
}
