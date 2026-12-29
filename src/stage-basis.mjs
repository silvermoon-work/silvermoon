import { createHash } from "node:crypto";
import { effectiveChecks } from "./check-contract.mjs";
import { canonicalJson } from "./check-json.mjs";
import { makeError } from "./errors.mjs";

const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";
export const STAGE_BASIS_CID_RE = /^bafkre[a-z2-7]{53}$/u;
export const DISPATCH_FAILURE_THRESHOLD = 2;

const directiveKey = (taskId, stageId, role) =>
  JSON.stringify([taskId ?? null, stageId ?? null, role ?? null]);

export function indexDirective(raw, directive) {
  const key = directiveKey(directive.taskId, directive.stageId, directive.role);
  if (!raw.directiveIndex.has(key)) raw.directiveIndex.set(key, []);
  raw.directiveIndex.get(key).push(directive.id);
}

export function* stageRoleDirectives(raw, taskId, stageId, role) {
  for (const scope of [null, taskId]) {
    for (const target of scope == null || stageId == null
      ? [null]
      : [null, stageId]) {
      for (const assignee of role == null ? [null] : [null, role]) {
        const key = directiveKey(scope, target, assignee);
        for (const id of raw.directiveIndex.get(key) ?? [])
          yield raw.directives.get(id);
      }
    }
  }
}

export function matchesDirective(
  d,
  taskId,
  stageId,
  role,
  { includeRetired = false } = {},
) {
  return (
    (includeRetired || d.retiredSeq == null) &&
    (d.scope === "project" || d.taskId === taskId) &&
    (d.stageId == null || d.stageId === stageId) &&
    (d.role == null || d.role === role)
  );
}

export function stageDirectives(raw, task, stage) {
  const roles = [...new Set([stage.proposer, ...stage.approvers])].filter(
    (role) => role !== "user",
  );
  const frozen = stage.frozenDirectiveIds;
  const directives = new Map();
  for (const id of frozen ?? []) {
    const directive = raw.directives.get(id);
    if (!directive)
      throw makeError("INVALID_STATE", "Missing frozen directive.");
    directives.set(id, directive);
  }
  for (const role of roles) {
    for (const directive of stageRoleDirectives(
      raw,
      task.id,
      stage.stageId,
      role,
    )) {
      if (
        (frozen == null || directive.stageId != null) &&
        matchesDirective(directive, task.id, stage.stageId, role)
      )
        directives.set(directive.id, directive);
    }
  }
  return [...directives.values()].sort((a, b) => a.seq - b.seq);
}

function assertBasisJson(value) {
  if (
    value === null ||
    typeof value === "boolean" ||
    typeof value === "string" ||
    (typeof value === "number" && Number.isFinite(value))
  )
    return;
  if (Array.isArray(value)) {
    for (const child of value) assertBasisJson(child);
  } else if (
    typeof value === "object" &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value))
  ) {
    for (const child of Object.values(value)) assertBasisJson(child);
  } else {
    throw makeError("INVALID_STATE", "Stage basis contains a non-JSON input.");
  }
}

function rawCid(text) {
  const bytes = Buffer.concat([
    Buffer.from([1, 0x55, 0x12, 0x20]),
    createHash("sha256").update(text, "utf8").digest(),
  ]);
  let encoded = "b";
  let bits = 0;
  let value = 0;
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      encoded += BASE32[(value >>> bits) & 31];
    }
  }
  if (bits) encoded += BASE32[(value << (5 - bits)) & 31];
  return encoded;
}

export function stageBasis(raw, task, index) {
  const stage = task.tower.stages[index];
  const upstream = [];
  for (let i = 0; i < index; i += 1) {
    const prior = task.tower.stages[i];
    if (prior.skipped) continue;
    const consensusId = prior.currentConsensusId;
    const proposal =
      consensusId === null
        ? null
        : prior.proposals.find(
            ({ proposalId }) => proposalId === prior.currentProposalId,
          );
    if (consensusId !== null && !proposal?.artifactCid)
      throw makeError(
        "INVALID_STATE",
        "Missing proposal for upstream consensus.",
      );
    upstream.push({
      stageId: prior.stageId,
      consensusId,
      artifactCid: proposal?.artifactCid ?? null,
    });
  }
  const basis = {
    domain: "silvermoon.stage-basis/v1",
    taskId: task.id,
    stageId: stage.stageId,
    upstream,
    contract: {
      contractRevision: stage.contractRevision,
      proposer: stage.proposer,
      deliverable: stage.deliverable ?? null,
      propose: stage.propose ?? null,
      review: stage.review ?? null,
      allowSelfReview: Boolean(stage.allowSelfReview),
      checks: stage.checks ?? [],
      checkSlots: stage.checkSlots ?? [],
      ...(stage.mechanicalProposer && {
        mechanicalProposer: stage.mechanicalProposer,
      }),
    },
    policy: {
      approvalPolicyRevision: stage.approvalPolicyRevision,
      approvers: [...new Set(stage.approvers)].sort(),
    },
    parameters: task.params ?? null,
    effectiveChecks: effectiveChecks(task, index),
    directives: stageDirectives(raw, task, stage).map(
      ({ id, seq, scope, taskId, stageId, role, text }) => ({
        id,
        seq,
        scope,
        taskId,
        stageId: stageId ?? null,
        role,
        text,
      }),
    ),
    retryNonce: stage.retryNonce ?? 0,
  };
  assertBasisJson(basis);
  return rawCid(canonicalJson(basis));
}

export function currentStop(raw, task, index) {
  if (task?.status !== "active" || index < 0) return null;
  const candidate =
    task.andon ??
    (task.dispatchFailure?.count >= DISPATCH_FAILURE_THRESHOLD
      ? {
          ...task.dispatchFailure,
          source: "dispatch-stalled",
          kind: "dispatch-stalled",
        }
      : null);
  if (!candidate || task.tower.stages[index]?.stageId !== candidate.stageId)
    return null;
  return candidate.basisCid === stageBasis(raw, task, index) ? candidate : null;
}
