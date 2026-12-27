import {
  canonicalJson,
  checkError,
  compileCheckSchema,
  ownPointer,
  record,
  shape,
} from "./check-json.mjs";

const bounded = (value, limit) =>
  typeof value === "string" && value.length > 0 && value.length <= limit;
const label = (value) =>
  typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/u.test(value);
export const checkPath = (value) =>
  bounded(value, 240) &&
  value
    .split("/")
    .every(
      (part) =>
        /^[a-zA-Z0-9_.-]+$/u.test(part) &&
        part !== "." &&
        part !== ".." &&
        !part.endsWith(".") &&
        !/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/iu.test(part),
    );
const sha = (value) =>
  typeof value === "string" && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u.test(value);
const fields = (properties, required = Object.keys(properties)) => ({
  type: "object",
  additionalProperties: false,
  properties,
  required,
});
const string = (maxLength) => ({ type: "string", minLength: 1, maxLength });
const worktree = fields(
  {
    head: string(64),
    clean: { type: "boolean" },
    candidate: string(64),
  },
  ["head", "clean"],
);
export const factSchema = {
  proposalFiles: compileCheckSchema(
    {
      type: "array",
      maxItems: 1024,
      items: string(240),
    },
    { object: false },
  ),
  worktree: compileCheckSchema(worktree),
  targetHistory: compileCheckSchema(
    fields({
      candidate: string(64),
      tip: string(64),
      contains: { type: "boolean" },
    }),
  ),
};

const MISSING_FILE = "Required file is missing.";
const DIRTY_WORKTREE =
  "Worktree is dirty or HEAD does not match the candidate.";
const MISSING_CANDIDATE = "Target branch does not contain the candidate.";
const predicates = new Map([
  [
    "fileExists@1",
    {
      schema: fields({
        path: string(240),
        files: { type: "array", items: string(240), maxItems: 1024 },
      }),
      facts: { files: "proposalFiles" },
      reason: MISSING_FILE,
      async predicate({ path, files }) {
        if (!checkPath(path) || !files.every(checkPath))
          throw checkError("CHECK_PATH_INVALID");
        return files.includes(path)
          ? { pass: true }
          : { pass: false, reason: MISSING_FILE };
      },
      evidence: ({ path }) => ({ path }),
      evidenceValid: (value) => shape(value, ["path"]) && checkPath(value.path),
    },
  ],
  [
    "cleanWorktree@1",
    {
      schema: fields(
        {
          candidate: string(64),
          snapshot: worktree,
        },
        ["snapshot"],
      ),
      facts: { snapshot: "worktree" },
      reason: DIRTY_WORKTREE,
      async predicate({ snapshot, candidate = snapshot.candidate }) {
        if (!sha(candidate) || !sha(snapshot.head))
          throw checkError("CHECK_SHA_INVALID");
        return snapshot.clean && snapshot.head === candidate
          ? { pass: true }
          : {
              pass: false,
              reason: DIRTY_WORKTREE,
            };
      },
      evidence: ({ candidate, snapshot }) => ({
        candidate: candidate ?? snapshot.candidate,
        head: snapshot.head,
        clean: snapshot.clean,
      }),
      evidenceValid: (value) =>
        shape(value, ["candidate", "head", "clean"]) &&
        sha(value.candidate) &&
        sha(value.head) &&
        typeof value.clean === "boolean",
    },
  ],
  [
    "submittedToPrimary@1",
    {
      schema: fields(
        {
          candidate: string(64),
          history: fields({
            candidate: string(64),
            tip: string(64),
            contains: { type: "boolean" },
          }),
        },
        ["history"],
      ),
      facts: { history: "targetHistory" },
      reason: MISSING_CANDIDATE,
      async predicate({ candidate, history }) {
        if (
          !sha(history.candidate) ||
          (candidate !== undefined && candidate !== history.candidate) ||
          !sha(history.tip)
        )
          throw checkError("CHECK_HISTORY_INVALID");
        return history.contains
          ? { pass: true }
          : {
              pass: false,
              reason: MISSING_CANDIDATE,
            };
      },
      evidence: ({ history }) => ({
        candidate: history.candidate,
        tip: history.tip,
      }),
      evidenceValid: (value) =>
        shape(value, ["candidate", "tip"]) &&
        sha(value.candidate) &&
        sha(value.tip),
    },
  ],
]);
export const CHECK_ABI = 1;

function validateRuleArgs(rule, entry, facts) {
  const schema = compileCheckSchema(entry.schema);
  if (
    !shape(
      rule.args,
      schema.required,
      [...schema.properties.keys()].filter(
        (key) => !schema.required.includes(key),
      ),
    )
  )
    throw checkError("CHECK_RULE_ARGS");
  for (const [key, source] of Object.entries(rule.args)) {
    if (Object.hasOwn(entry.facts, key)) {
      if (
        !shape(source, ["fact"]) ||
        source.fact !== entry.facts[key] ||
        !facts.includes(source.fact)
      )
        throw checkError("CHECK_RULE_FACT");
    } else if (shape(source, ["parameter"])) {
      if (
        typeof source.parameter !== "string" ||
        !/^\/(?:[^~]|~[01])*$/u.test(source.parameter)
      )
        throw checkError("CHECK_RULE_PARAMETER");
    } else if (
      !shape(source, ["const"]) ||
      !schema.properties.get(key).test(source.const)
    )
      throw checkError("CHECK_RULE_ARGS");
  }
  return schema;
}

export function compileCheckPlan(plan) {
  if (
    !shape(plan, ["version", "parameter", "facts", "checkpoints"]) ||
    plan.version !== CHECK_ABI ||
    !shape(plan.parameter, ["schema"]) ||
    !Array.isArray(plan.facts) ||
    new Set(plan.facts).size !== plan.facts.length ||
    plan.facts.some((fact) => !Object.hasOwn(factSchema, fact)) ||
    !Array.isArray(plan.checkpoints) ||
    plan.checkpoints.length === 0 ||
    plan.checkpoints.length > 256
  )
    throw checkError("CHECK_PLAN_INVALID");
  const parameter = compileCheckSchema(plan.parameter.schema);
  const ids = new Set();
  const codes = new Set();
  const rules = [];
  const usedFacts = new Set();
  for (const checkpoint of plan.checkpoints) {
    if (
      !shape(checkpoint, ["id", "rules"]) ||
      !label(checkpoint.id) ||
      ids.has(checkpoint.id) ||
      !Array.isArray(checkpoint.rules) ||
      checkpoint.rules.length === 0
    )
      throw checkError("CHECK_CHECKPOINT_INVALID");
    ids.add(checkpoint.id);
    for (const rule of checkpoint.rules) {
      if (
        !shape(rule, ["code", "predicate", "args"], ["instructions"]) ||
        !label(rule.code) ||
        codes.has(rule.code) ||
        (Object.hasOwn(rule, "instructions") &&
          (!bounded(rule.instructions, 1024) ||
            [...rule.instructions].some(
              (char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127,
            ))) ||
        !predicates.has(rule.predicate) ||
        rules.length >= 256
      )
        throw checkError("CHECK_RULE_INVALID");
      const entry = predicates.get(rule.predicate);
      const schema = validateRuleArgs(rule, entry, plan.facts);
      for (const fact of Object.values(entry.facts)) usedFacts.add(fact);
      codes.add(rule.code);
      rules.push({ rule, entry, schema });
    }
  }
  if (usedFacts.size !== plan.facts.length)
    throw checkError("CHECK_UNUSED_FACT");
  return { parameter, facts: plan.facts, rules };
}

function freeze(value) {
  if (record(value) || Array.isArray(value)) {
    for (const item of Object.values(value)) freeze(item);
    Object.freeze(value);
  }
}

export async function interpretCheck(check, input) {
  if (
    !shape(input, ["version", "parameter", "facts"]) ||
    input.version !== CHECK_ABI ||
    Buffer.byteLength(canonicalJson(input.parameter)) > 64 * 1024 ||
    !check.parameter.test(input.parameter) ||
    !shape(input.facts, check.facts) ||
    !check.facts.every((fact) => factSchema[fact].test(input.facts[fact]))
  )
    throw checkError("CHECK_INPUT_INVALID");
  freeze(input);
  const rules = [];
  for (const { rule, entry, schema } of check.rules) {
    const args = Object.fromEntries(
      Object.entries(rule.args).map(([key, source]) => [
        key,
        Object.hasOwn(source, "fact")
          ? input.facts[source.fact]
          : Object.hasOwn(source, "parameter")
            ? ownPointer(input.parameter, source.parameter)
            : source.const,
      ]),
    );
    if (!schema.test(args)) throw checkError("CHECK_RULE_ARGS");
    const result = await entry.predicate(args);
    if (result.pass) continue;
    const evidence = entry.evidence(args);
    if (!entry.evidenceValid(evidence))
      throw checkError("CHECK_EVIDENCE_INVALID");
    rules.push({
      code: rule.code,
      reason: result.reason,
      evidence,
      ...(rule.instructions !== undefined
        ? { instructions: rule.instructions }
        : {}),
    });
  }
  return rules.length ? { rules } : "PASS";
}

export function validateCheckResult(check, result) {
  if (result === "PASS") return;
  if (
    !shape(result, ["rules"]) ||
    !Array.isArray(result.rules) ||
    !result.rules.length
  )
    throw checkError("CHECK_RESPONSE_INVALID");
  let last = -1;
  for (const failure of result.rules) {
    if (!shape(failure, ["code", "reason", "evidence"], ["instructions"]))
      throw checkError("CHECK_RESPONSE_INVALID");
    const index = check.rules.findIndex(
      ({ rule }) => rule.code === failure.code,
    );
    if (index <= last) throw checkError("CHECK_RESPONSE_INVALID");
    const { rule, entry } = check.rules[index];
    if (
      failure.reason !== entry.reason ||
      !entry.evidenceValid(failure.evidence) ||
      rule.instructions !== failure.instructions
    )
      throw checkError("CHECK_RESPONSE_INVALID");
    last = index;
  }
}
