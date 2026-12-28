import { assertObjectCid } from "./ipab-store.mjs";
import { CHECK_ABI } from "./check-plan.mjs";
import {
  canonicalJson,
  checkDigest,
  checkError,
  compileCheckSchema,
  ownPointer,
  parseCheckJson,
  record,
  safeKey,
  shape,
} from "./check-json.mjs";

const keyValid = (key) =>
  typeof key === "string" &&
  /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/u.test(key) &&
  safeKey(key);
const runtimeNames = new Set([
  "taskId",
  "stageId",
  "proposal",
  "workspaceSnapshot",
]);
const limit = 64 * 1024;

export function normalizedJson(value) {
  return parseCheckJson(JSON.stringify(value), limit);
}

export function isParameterBinding(source) {
  return (
    shape(source, ["const"]) ||
    (shape(source, ["param"]) &&
      typeof source.param === "string" &&
      (source.param === "" ||
        (/^\/(?:[^~]|~[01])*$/u.test(source.param) &&
          source.param
            .slice(1)
            .split("/")
            .every((part) =>
              safeKey(part.replaceAll("~1", "/").replaceAll("~0", "~")),
            ))))
  );
}

export function bindTaskParameters(spec, params) {
  if (!spec && params !== undefined)
    throw checkError("CHECK_PARAMS_WITHOUT_TOWER");
  if (!spec?.parametersSchema) {
    if (params === undefined) return {};
    if (!shape(params, [])) throw checkError("CHECK_PARAMS_INVALID");
  }
  const value = normalizedJson(params === undefined ? {} : params);
  if (
    spec?.parametersSchema &&
    !compileCheckSchema(spec.parametersSchema).test(value)
  )
    throw checkError("CHECK_PARAMS_INVALID");
  return { params: value, paramsDigest: checkDigest(value) };
}

export function normalizeCheckSchema(schema) {
  if (schema === undefined) return {};
  const safe = normalizedJson(schema);
  compileCheckSchema(safe);
  return { parametersSchema: safe };
}

function normalizeDefinitions(definitions, id, slot) {
  if (!Array.isArray(definitions) || definitions.length > 32)
    throw checkError("CHECK_CONTRACT_LIMIT");
  const seen = new Set();
  return definitions.map((entry) => {
    if (
      !shape(entry, [id, "cid", "bind"]) ||
      !keyValid(entry[id]) ||
      seen.has(entry[id]) ||
      !record(entry.bind)
    )
      throw checkError("CHECK_CONTRACT_INVALID");
    assertObjectCid(entry.cid);
    seen.add(entry[id]);
    const names = new Set();
    for (const [name, source] of Object.entries(entry.bind)) {
      if (!safeKey(name)) throw checkError("CHECK_BIND_INVALID");
      if (isParameterBinding(source)) continue;
      if (shape(source, ["runtime"]) && runtimeNames.has(source.runtime))
        continue;
      if (
        slot &&
        shape(source, ["arg"]) &&
        keyValid(source.arg) &&
        !names.has(source.arg)
      ) {
        names.add(source.arg);
        continue;
      }
      throw checkError("CHECK_BIND_INVALID");
    }
    return normalizedJson(entry);
  });
}

export function normalizeStageChecks(stage) {
  const checks = {};
  if (stage.checks !== undefined)
    checks.checks = normalizeDefinitions(stage.checks, "key", false);
  if (stage.checkSlots !== undefined)
    checks.checkSlots = normalizeDefinitions(stage.checkSlots, "slot", true);
  return checks;
}

export function resolveCheckParameters(instance, schema, params, runtime) {
  const parameterSchema = compileCheckSchema(schema);
  const resolved = Object.fromEntries(
    Object.entries(instance.bind).map(([key, source]) => [
      key,
      Object.hasOwn(source, "const")
        ? source.const
        : Object.hasOwn(source, "arg")
          ? ownPointer(instance.args, `/${source.arg}`)
          : Object.hasOwn(source, "param")
            ? ownPointer(params, source.param)
            : ownPointer(runtime, `/${source.runtime}`),
    ]),
  );
  const value = normalizedJson(resolved);
  if (!parameterSchema.test(value)) throw checkError("CHECK_PARAMS_INVALID");
  return value;
}

export function validateCheckBinding(instance, schema, taskSchema) {
  const destination = compileCheckSchema(schema);
  const sourceParameters = taskSchema ? compileCheckSchema(taskSchema) : null;
  if (destination.required.some((key) => !Object.hasOwn(instance.bind, key)))
    throw checkError("CHECK_BIND_REQUIRED");
  for (const [key, source] of Object.entries(instance.bind)) {
    const target = destination.properties.get(key);
    if (!target) throw checkError("CHECK_BIND_INVALID");
    if (Object.hasOwn(source, "const") && !target.test(source.const))
      throw checkError("CHECK_BIND_TYPE");
    if (
      Object.hasOwn(source, "runtime") &&
      target.type !==
        (source.runtime === "workspaceSnapshot" ? "integer" : "string")
    )
      throw checkError("CHECK_BIND_TYPE");
    if (Object.hasOwn(source, "param")) {
      let cursor = sourceParameters;
      if (source.param) {
        for (const part of source.param.slice(1).split("/"))
          cursor = cursor?.properties?.get(
            part.replaceAll("~1", "/").replaceAll("~0", "~"),
          );
      }
      if (
        !cursor ||
        (cursor.type !== target.type &&
          !(cursor.type === "integer" && target.type === "number"))
      )
        throw checkError("CHECK_BIND_TYPE");
    }
  }
}

export function normalizeAdditions(task, index, input, plans) {
  if (!Array.isArray(input) || input.length > 32)
    throw checkError("CHECK_ADDITION_INVALID");
  const unique = new Map();
  for (const value of input) {
    if (
      !shape(value, ["target", "slot", "key", "args"]) ||
      !keyValid(value.target) ||
      !keyValid(value.slot) ||
      !keyValid(value.key) ||
      !record(value.args)
    )
      throw checkError("CHECK_ADDITION_INVALID");
    const target = task.tower.stages.findIndex(
      ({ stageId, skipped }) => !skipped && stageId === value.target,
    );
    if (target <= index) throw checkError("CHECK_ADDITION_TARGET");
    const slot = task.tower.stages[target].checkSlots?.find(
      ({ slot }) => value.slot === slot,
    );
    if (!slot) throw checkError("CHECK_ADDITION_SLOT");
    const schema = compileCheckSchema(plans.get(slot.cid).parameter.schema);
    const argBindings = Object.entries(slot.bind).filter(([, source]) =>
      Object.hasOwn(source, "arg"),
    );
    if (
      !shape(
        value.args,
        argBindings.map(([, source]) => source.arg),
      ) ||
      argBindings.some(
        ([key, source]) =>
          !schema.properties.get(key)?.test(value.args[source.arg]),
      )
    )
      throw checkError("CHECK_ADDITION_SCHEMA");
    const item = normalizedJson({ ...value, cid: slot.cid });
    const key = `${value.target}:${value.slot}:${value.key}`;
    const previous = unique.get(key);
    if (previous && canonicalJson(previous) !== canonicalJson(item))
      throw checkError("CHECK_ADDITION_CONFLICT");
    unique.set(key, item);
  }
  return [...unique.values()];
}
function currentAdditionEvents(stage) {
  const proposal = stage.proposals.find(
    ({ proposalId }) => proposalId === stage.currentProposalId,
  );
  if (!proposal) return [];
  return [
    { ...proposal, role: proposal.proposer },
    ...stage.reviews
      .filter(
        (review) =>
          review.proposalId === proposal.proposalId &&
          review.decision === "approved" &&
          stage.approvers.includes(review.approver),
      )
      .map((review) => ({ ...review, role: review.approver })),
  ].sort((a, b) => a.seq - b.seq);
}

export function assertReferencedSlotsUnchanged(task, index, checkSlots = []) {
  const target = task.tower.stages[index];
  function assertUnchanged({ slot, cid, bind }) {
    const next = checkSlots.find((entry) => entry.slot === slot);
    if (
      !next ||
      next.cid !== cid ||
      canonicalJson(next.bind) !== canonicalJson(bind)
    )
      throw checkError("CHECK_DANGLING_SLOT");
  }
  for (const instance of effectiveChecks(task, index)) {
    if (instance.source) assertUnchanged(instance);
  }
  for (const stage of task.tower.stages.slice(0, index)) {
    if (stage.skipped || stage.currentConsensusId !== null) continue;
    const events = currentAdditionEvents(stage);
    const [proposal] = events;
    if (
      !proposal ||
      proposal.check?.decision === "FAIL" ||
      stage.reviews.some(
        ({ proposalId, decision }) =>
          proposalId === proposal.proposalId && decision === "rejected",
      )
    )
      continue;
    for (const event of events) {
      for (const item of event.appendChecks ?? []) {
        if (item.target !== target.stageId) continue;
        const current = target.checkSlots?.find(
          ({ slot }) => slot === item.slot,
        );
        if (!current || current.cid !== item.cid)
          throw checkError("CHECK_DANGLING_SLOT");
        assertUnchanged(current);
      }
    }
  }
}

export function effectiveChecks(task, index) {
  const target = task.tower.stages[index];
  const selected = (target.checks ?? []).map((instance) => ({
    ...instance,
    source: null,
  }));
  for (const stage of task.tower.stages.slice(0, index)) {
    if (stage.skipped || stage.currentConsensusId === null) continue;
    const events = currentAdditionEvents(stage);
    const seen = new Map();
    for (const event of events) {
      for (const item of event.appendChecks ?? []) {
        if (item.target !== target.stageId) continue;
        const key = `${stage.stageId}:${event.role}:${item.slot}:${item.key}`;
        if (seen.has(key)) {
          if (seen.get(key) !== canonicalJson(item.args))
            throw checkError("CHECK_ADDITION_CONFLICT");
          continue;
        }
        seen.set(key, canonicalJson(item.args));
        const correction = target.checkCorrections?.findLast(
          (entry) =>
            entry.key === key &&
            entry.sourceSeq === event.seq &&
            entry.sourceConsensusId === stage.currentConsensusId,
        );
        if (correction?.remove) continue;
        const slot = target.checkSlots?.find(({ slot }) => slot === item.slot);
        if (!slot || slot.cid !== item.cid)
          throw checkError("CHECK_DANGLING_SLOT");
        selected.push({
          ...slot,
          key,
          args: correction ? correction.args : item.args,
          source: {
            stageId: stage.stageId,
            role: event.role,
            seq: event.seq,
            proposalId: event.proposalId,
            consensusId: stage.currentConsensusId,
          },
        });
      }
    }
  }
  if (selected.length > 32) throw checkError("CHECK_CONTRACT_LIMIT");
  return selected;
}

export function describeCheckAdditions(task, index) {
  const target = task.tower.stages[index];
  const active = new Set(
    effectiveChecks(task, index).flatMap(({ key, source }) =>
      source ? [`${key}:${source.seq}`] : [],
    ),
  );
  const additions = [];
  for (const stage of task.tower.stages.slice(0, index)) {
    const events = [
      ...stage.proposals.map((proposal) => ({
        ...proposal,
        role: proposal.proposer,
      })),
      ...stage.reviews
        .filter(({ decision }) => decision === "approved")
        .map((review) => ({ ...review, role: review.approver })),
    ];
    for (const event of events) {
      for (const item of event.appendChecks ?? []) {
        if (item.target !== target.stageId) continue;
        const key = `${stage.stageId}:${event.role}:${item.slot}:${item.key}`;
        const state = active.has(`${key}:${event.seq}`)
          ? "effective"
          : !stage.skipped &&
              stage.currentProposalId === event.proposalId &&
              stage.currentConsensusId === null &&
              !stage.proposals.some(
                ({ proposalId, check }) =>
                  proposalId === event.proposalId && check?.decision === "FAIL",
              ) &&
              !stage.reviews.some(
                ({ proposalId, decision }) =>
                  proposalId === event.proposalId && decision === "rejected",
              )
            ? "pending"
            : "historical";
        additions.push({
          key,
          slot: item.slot,
          cid: item.cid,
          state,
          sourceStage: stage.stageId,
          sourceRole: event.role,
          sourceEventSeq: event.seq,
          sourceProposalId: event.proposalId,
          targetProposalIds: target.proposals
            .filter(({ gatePlan }) =>
              gatePlan?.checks.some(
                (check) => check.key === key && check.source?.seq === event.seq,
              ),
            )
            .map(({ proposalId }) => proposalId),
        });
      }
    }
  }
  return additions.sort((a, b) => a.sourceEventSeq - b.sourceEventSeq);
}

export function proposalGatePlan(task, index) {
  const stage = task.tower.stages[index];
  const checks = effectiveChecks(task, index);
  if (!checks.length) return null;
  const paramsDigest = task.paramsDigest ?? checkDigest({});
  return {
    abi: CHECK_ABI,
    checks,
    paramsDigest,
    workspaceRevision: task.workspaceRevision,
    approvalPolicyRevision: stage.approvalPolicyRevision,
    gateDigest: checkDigest({
      v: CHECK_ABI,
      checks,
      origin: task.tower.origin,
      schema: task.tower.parametersSchema ?? null,
      revision: stage.contractRevision,
    }),
  };
}

export function gateSatisfied(task, index, proposal) {
  const expected = proposalGatePlan(task, index);
  const actual = proposal?.gatePlan ?? null;
  if (!expected) return !actual;
  return (
    !!actual &&
    actual.gateDigest === expected.gateDigest &&
    actual.paramsDigest === expected.paramsDigest &&
    actual.workspaceRevision === expected.workspaceRevision &&
    actual.approvalPolicyRevision === expected.approvalPolicyRevision &&
    proposal.check?.decision === "PASS" &&
    proposal.check.authorizationLostSeq === undefined
  );
}
