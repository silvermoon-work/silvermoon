import { canonicalJson, shape } from "./check-json.mjs";
import { STAGE_BASIS_CID_RE, stageBasis } from "./stage-basis.mjs";
import { makeError } from "./errors.mjs";
import { isObjectCid } from "./ipab-store.mjs";

const FALLBACK = new Set([
  "merge-conflict",
  "not-fast-forward",
  "ci-failed",
  "ci-timeout",
  "external-unavailable",
  "unknown-write",
  "judgment-required",
  "interrupted",
  "evidence-incomplete",
  "policy-unsupported",
  "previous-attempt",
]);
const BLOCKED = new Set([
  "target-denied",
  "policy-denied",
  "permission-denied",
  "invalid-observation",
  "invalid-binding",
  "invalid-bundle",
  "authorization-denied",
  "authorization-changed",
  "write-unconfirmed",
  "mechanical-internal",
]);
const STEPS = new Set([
  "input",
  "target",
  "prepare",
  "push",
  "pull-request",
  "checks",
  "merge",
  "evidence",
  "recovery",
  "directives",
]);
const SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u;
const positive = (n) => Number.isSafeInteger(n) && n > 0;
const invalid = () =>
  makeError("MECHANICAL_EVENT", "Invalid mechanical proposer event.");

export function hasMechanicalConfiguration(event) {
  const p = event.payload;
  return Boolean(
    p?.stage?.mechanicalProposer ||
    p?.towerSpec?.stages?.some((s) => s.mechanicalProposer) ||
    p?.templates?.some((t) =>
      t.towerSpec?.stages?.some((s) => s.mechanicalProposer),
    ),
  );
}

export function validDiagnostic(value, code = value?.code) {
  if (
    !shape(value, ["code", "step", "observed"]) ||
    value.code !== code ||
    !FALLBACK.has(code) ||
    !STEPS.has(value.step) ||
    !shape(
      value.observed,
      [],
      [
        "candidate",
        "tip",
        "prNumber",
        "ciState",
        "conflictCount",
        "writeState",
      ],
    )
  )
    return false;
  const o = value.observed;
  return (
    Object.entries(o).every(([key, v]) => {
      switch (key) {
        case "candidate":
        case "tip":
          return typeof v === "string" && SHA.test(v);
        case "prNumber":
        case "conflictCount":
          return positive(v) && v <= 2_147_483_647;
        case "ciState":
          return ["pending", "failure", "success", "missing"].includes(v);
        case "writeState":
          return ["none", "confirmed", "unknown"].includes(v);
        default:
          return false;
      }
    }) && Buffer.byteLength(canonicalJson(value)) <= 4096
  );
}

export const isMechanicalBlock = (code) => BLOCKED.has(code);
export const mechanicalAttempt = (task, basisCid) =>
  task?.mechanicalAttempts?.[basisCid] ?? null;

export function mechanicalIdentity(raw, task, index) {
  const stage = task.tower.stages[index];
  const upstream = task.tower.stages
    .slice(0, index)
    .findLast((s) => !s.skipped);
  return {
    taskId: task.id,
    stageId: stage.stageId,
    basisCid: stageBasis(raw, task, index),
    proposerCid: stage.mechanicalProposer.cid,
    dispatchEpoch: task.dispatchEpoch,
    towerRevision: task.towerRevision,
    contractRevision: stage.contractRevision,
    approvalPolicyRevision: stage.approvalPolicyRevision,
    workspaceRevision: task.workspaceRevision,
    upstreamConsensusId: upstream?.currentConsensusId ?? null,
    expectedProposalId: stage.currentProposalId,
  };
}

export function mechanicalMode(task, stage, basisCid) {
  if (!stage.mechanicalProposer) return null;
  const attempt = mechanicalAttempt(task, basisCid);
  if (!attempt) return "execute";
  if (stage.mechanicalCycle?.attemptSeq !== attempt.attemptSeq)
    return "revalidate";
  if (!attempt.outcome) return "observe";
  return null;
}

export function assertMechanicalIdentity(raw, task, index, input) {
  if (!task?.tower?.stages[index]?.mechanicalProposer) throw invalid();
  const actual = mechanicalIdentity(raw, task, index);
  for (const [k, v] of Object.entries(actual))
    if (input[k] !== v)
      throw makeError("MECHANICAL_STALE", "Mechanical proposer basis changed.");
  return actual;
}

export function applyMechanicalEvent(raw, ev, task, index, assertReady) {
  const p = ev.payload;
  if (
    raw.mechanicalVersion !== 1 ||
    ev.actor !== "silvermoon" ||
    !task ||
    task.id !== p.taskId ||
    typeof p.stageId !== "string" ||
    typeof p.basisCid !== "string" ||
    !STAGE_BASIS_CID_RE.test(p.basisCid)
  )
    throw invalid();
  const stage = task.tower?.stages[index];
  const attempt = mechanicalAttempt(task, p.basisCid);
  if (ev.type === "mechanical.finished" && p.outcome === "superseded") {
    if (
      !shape(p, [
        "taskId",
        "stageId",
        "basisCid",
        "attemptSeq",
        "outcome",
        "code",
      ]) ||
      !attempt ||
      attempt.stageId !== p.stageId ||
      attempt.outcome ||
      p.attemptSeq !== attempt.attemptSeq ||
      p.code !== "basis-changed" ||
      (stage?.stageId === p.stageId &&
        stage.mechanicalCycle?.attemptSeq === attempt.attemptSeq &&
        p.basisCid === stageBasis(raw, task, index))
    )
      throw invalid();
    Object.assign(attempt, {
      outcome: p.outcome,
      code: p.code,
      finishedSeq: ev.seq,
    });
    return;
  }
  assertReady();
  const identity = assertMechanicalIdentity(raw, task, index, p);
  const keys = Object.keys(identity);
  if (ev.type === "mechanical.started") {
    if (!shape(p, keys) || attempt) throw invalid();
    (task.mechanicalAttempts ??= {})[p.basisCid] = {
      ...identity,
      attemptSeq: ev.seq,
    };
    stage.mechanicalCycle = { attemptSeq: ev.seq };
    return;
  }
  if (
    !attempt ||
    p.attemptSeq !== attempt.attemptSeq ||
    !shape(p, [...keys, "attemptSeq", "outcome", "code"], ["diagnostic"]) ||
    (p.outcome === "fallback"
      ? !validDiagnostic(p.diagnostic, p.code)
      : p.outcome !== "blocked" ||
        !isMechanicalBlock(p.code) ||
        Object.hasOwn(p, "diagnostic"))
  )
    throw invalid();
  const result = {
    outcome: p.outcome,
    code: p.code,
    finishedSeq: ev.seq,
    ...(p.diagnostic && { diagnostic: p.diagnostic }),
  };
  if (ev.type === "mechanical.revalidated") {
    if (
      !attempt.outcome ||
      stage.mechanicalCycle?.attemptSeq === p.attemptSeq ||
      (p.outcome === "fallback" && p.code !== "previous-attempt")
    )
      throw invalid();
    stage.mechanicalCycle = { attemptSeq: p.attemptSeq, ...result };
  } else {
    if (attempt.outcome || stage.mechanicalCycle?.attemptSeq !== p.attemptSeq)
      throw invalid();
    Object.assign(attempt, result);
  }
  if (p.outcome === "blocked") {
    delete task.dispatchFailure;
    task.andon = {
      stageId: p.stageId,
      basisCid: p.basisCid,
      attemptSeq: p.attemptSeq,
      source: "andon",
      action: "propose",
      role: stage.proposer,
      seq: ev.seq,
      proposalId: stage.currentProposalId,
      code: p.code,
      kind:
        p.code === "mechanical-internal"
          ? "mechanical-internal"
          : "mechanical-governance",
      reason: `Mechanical proposer stopped (${p.code}).`,
    };
  }
}

export function assertProposalSource(raw, task, index, ev, p) {
  const stage = task.tower.stages[index];
  if (p.source === "mechanical") {
    assertMechanicalIdentity(raw, task, index, p);
    const attempt = mechanicalAttempt(task, p.basisCid);
    if (
      raw.mechanicalVersion !== 1 ||
      ev.actor !== "silvermoon" ||
      !attempt ||
      attempt.outcome ||
      attempt.attemptSeq !== p.attemptSeq ||
      stage.mechanicalCycle?.attemptSeq !== p.attemptSeq ||
      p.dispatchId != null ||
      !isObjectCid(p.artifactCid) ||
      typeof p.summary !== "string" ||
      !p.summary.isWellFormed() ||
      !p.summary.trim() ||
      Buffer.byteLength(p.summary) > 1024 ||
      ["ackDirectiveSeq", "appendChecks", "appendChecksDigest"].some((key) =>
        Object.hasOwn(p, key),
      ) ||
      typeof p.authorizationDigest !== "string" ||
      !/^[0-9a-f]{64}$/u.test(p.authorizationDigest)
    )
      throw invalid();
    return attempt;
  }
  if (ev.actor !== stage.proposer)
    throw makeError("FORBIDDEN", "Invalid stage proposer.");
  const attempt = mechanicalHandoff(task, stage, p.basisCid);
  if (
    (p.source !== "llm" && (raw.mechanicalVersion || p.source !== undefined)) ||
    (stage.mechanicalProposer && !attempt) ||
    p.attemptSeq !== attempt?.attemptSeq ||
    Object.hasOwn(p, "authorizationDigest") ||
    Object.hasOwn(p, "proposerCid")
  )
    throw invalid();
  return null;
}

export function mechanicalHandoff(task, stage, basisCid) {
  if (!stage.mechanicalProposer) return null;
  const attempt = mechanicalAttempt(task, basisCid);
  const cycle = stage.mechanicalCycle;
  if (!attempt || cycle?.attemptSeq !== attempt.attemptSeq) return null;
  const current = cycle.outcome ? cycle : attempt;
  if (current.outcome === "fallback") {
    const { attemptSeq, code, diagnostic } = current;
    return { attemptSeq, code, diagnostic };
  }
  if (current.outcome === "proposed")
    return {
      attemptSeq: attempt.attemptSeq,
      code: "proposal-returned",
      proposalId: attempt.proposalId,
    };
  return null;
}

export function mechanicalProjection(raw, task, index, status) {
  const stage = task.tower.stages[index];
  const basisCid = stage.skipped ? null : stageBasis(raw, task, index);
  const attempt =
    stage.mechanicalProposer && basisCid
      ? mechanicalAttempt(task, basisCid)
      : null;
  const cycle = stage.mechanicalCycle;
  const current =
    cycle?.attemptSeq === attempt?.attemptSeq
      ? cycle?.outcome
        ? cycle
        : attempt
      : null;
  const proposal = stage.proposals.find(
    (p) => p.proposalId === stage.currentProposalId,
  );
  return {
    basisCid,
    mechanical: {
      state: !stage.mechanicalProposer
        ? "unconfigured"
        : !current
          ? "ready"
          : current.outcome === "proposed" &&
              (status === "rejected" ||
                (proposal && proposal.proposalId !== current.proposalId))
            ? "fallback"
            : (current.outcome ?? "running"),
      attemptSeq: current?.attemptSeq ?? null,
      ...(current?.code && { code: current.code }),
      ...(current?.proposalId && { proposalId: current.proposalId }),
    },
    proposalSource: proposal?.source ?? (proposal ? "llm" : null),
  };
}
