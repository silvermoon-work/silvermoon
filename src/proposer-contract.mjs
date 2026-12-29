import { assertObjectCid } from "./ipab-store.mjs";
import { loadRetainedBundle, readClosedJsonBundle } from "./check-bundle.mjs";
import {
  isParameterBinding,
  normalizedJson,
  resolveCheckParameters,
  validateCheckBinding,
} from "./check-contract.mjs";
import { canonicalJson, checkError, shape } from "./check-json.mjs";

const ABI = "silvermoon.proposer/v1";
const LANDING = "landing/v1";
const landingSchema = {
  type: "object",
  additionalProperties: false,
  required: ["remote", "branch"],
  properties: {
    remote: { type: "string", minLength: 1, maxLength: 1024 },
    branch: { type: "string", minLength: 1, maxLength: 240 },
  },
};

function assertLandingContract(bundle) {
  if (
    !shape(bundle, ["abi", "operation", "parametersSchema", "inputs"]) ||
    bundle.abi !== ABI ||
    bundle.operation !== LANDING ||
    !Array.isArray(bundle.inputs) ||
    bundle.inputs.length !== 1 ||
    bundle.inputs[0] !== "candidate" ||
    canonicalJson(bundle.parametersSchema) !== canonicalJson(landingSchema)
  )
    throw checkError("PROPOSER_BUNDLE_CONTRACT");
}

export function normalizeMechanicalProposer(value) {
  if (value === undefined) return undefined;
  if (
    !shape(value, ["cid", "bind"]) ||
    !shape(value.bind, ["remote", "branch", "candidate"]) ||
    !isParameterBinding(value.bind.remote) ||
    !isParameterBinding(value.bind.branch) ||
    !shape(value.bind.candidate, ["input"]) ||
    value.bind.candidate.input !== "implementation"
  )
    throw checkError("PROPOSER_BIND_INVALID");
  assertObjectCid(value.cid);
  const normalized = normalizedJson(value);
  if (
    !isParameterBinding(normalized.bind.remote) ||
    !isParameterBinding(normalized.bind.branch)
  )
    throw checkError("PROPOSER_BIND_INVALID");
  return normalized;
}

export async function readProposerBundle(directory, cid) {
  const bundle = await readClosedJsonBundle(
    directory,
    cid,
    "proposer.json",
    "PROPOSER",
  );
  assertLandingContract(bundle);
  return bundle;
}

export function loadProposerBundle(cid, { signal } = {}) {
  return loadRetainedBundle(cid, {
    kind: "PROPOSER",
    signal,
    verify: readProposerBundle,
  });
}

function parameterBindings(instance) {
  const normalized = normalizeMechanicalProposer(instance);
  if (normalized === undefined) throw checkError("PROPOSER_BIND_INVALID");
  const { remote, branch } = normalized.bind;
  return { bind: { remote, branch } };
}

export function resolveProposerParameters(instance, bundle, params) {
  assertLandingContract(bundle);
  return resolveCheckParameters(
    parameterBindings(instance),
    landingSchema,
    params,
  );
}

export function validateMechanicalBinding(instance, taskSchema) {
  validateCheckBinding(parameterBindings(instance), landingSchema, taskSchema);
}

export function validateMechanicalTaskParameters(stages, params) {
  for (const stage of stages ?? []) {
    if (stage.mechanicalProposer === undefined) continue;
    resolveCheckParameters(
      parameterBindings(stage.mechanicalProposer),
      landingSchema,
      params,
    );
  }
}

export function assertMechanicalCheckTarget(instance, check) {
  const { bind } = parameterBindings(instance);
  if (
    !Object.keys(bind).every(
      (key) => canonicalJson(bind[key]) === canonicalJson(check.bind[key]),
    )
  )
    throw checkError("PROPOSER_CHECK_TARGET_MISMATCH");
}

export function validateMechanicalPredecessors(stages) {
  let upstream;
  for (const stage of stages) {
    if (stage.mechanicalProposer !== undefined) {
      const { bind } = normalizeMechanicalProposer(stage.mechanicalProposer);
      if (upstream !== bind.candidate.input)
        throw checkError("PROPOSER_BIND_PREDECESSOR");
    }
    if (!stage.skipped) upstream = stage.id ?? stage.stageId;
  }
}
