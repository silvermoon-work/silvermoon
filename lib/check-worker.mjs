// src/check-worker.mjs
import { threadId, workerData } from "node:worker_threads";

// src/errors.mjs
function makeError(code, message, details = null) {
  const err = new Error(message);
  err.code = code;
  if (details) err.details = details;
  return err;
}

// src/check-json.mjs
var checkError = (code) => makeError(code, code);
var record = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
var safeKey = (key) => !["__proto__", "constructor", "prototype"].includes(key);
function shape(value, required, optional = []) {
  return record(value) && required.every((key) => Object.hasOwn(value, key)) && Object.keys(value).every(
    (key) => required.includes(key) || optional.includes(key)
  );
}
function parseCheckJson(bytes, limit, depthLimit = 16) {
  if (Buffer.byteLength(bytes) > limit) throw checkError("CHECK_JSON_LIMIT");
  let text;
  let value;
  try {
    text = typeof bytes === "string" ? bytes : new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      bytes
    );
    value = JSON.parse(text);
  } catch (error) {
    if (!(error instanceof SyntaxError || error instanceof TypeError))
      throw error;
    throw checkError("CHECK_JSON_INVALID");
  }
  const token = /"(?:[^"\\]|\\.)*"|[{}[\]:,]|[^\s{}[\]:,"]+/gu;
  const stack = [];
  for (const match of text.matchAll(token)) {
    const part = match[0];
    const frame = stack.at(-1);
    if (part === "{") stack.push({ keys: /* @__PURE__ */ new Set(), expectingKey: true });
    else if (part === "[") stack.push(null);
    else if (part === "}" || part === "]") stack.pop();
    else if (frame && part === ",") frame.expectingKey = true;
    else if (frame?.expectingKey) {
      const key = JSON.parse(part);
      if (!safeKey(key) || !key.isWellFormed() || frame.keys.has(key))
        throw checkError("CHECK_JSON_KEY");
      frame.keys.add(key);
      frame.expectingKey = false;
    } else if (part.startsWith('"')) {
      if (!JSON.parse(part).isWellFormed())
        throw checkError("CHECK_JSON_INVALID");
    } else if (/^-?\d/u.test(part)) {
      const number = Number(part);
      if (!Number.isFinite(number) || Number.isInteger(number) && !Number.isSafeInteger(number))
        throw checkError("CHECK_JSON_NUMBER");
    }
    if (stack.length > depthLimit) throw checkError("CHECK_JSON_DEPTH");
  }
  return value;
}
function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (record(value))
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  return JSON.stringify(value);
}
function ownPointer(root, pointer) {
  if (pointer === "") return root;
  if (typeof pointer !== "string" || !/^\/(?:[^~]|~[01])*$/u.test(pointer))
    throw checkError("CHECK_POINTER");
  for (const raw of pointer.slice(1).split("/")) {
    const key = raw.replaceAll("~1", "/").replaceAll("~0", "~");
    if (!safeKey(key) || !(record(root) || Array.isArray(root) && /^(0|[1-9]\d*)$/u.test(key)) || !Object.hasOwn(root, key))
      throw checkError("CHECK_POINTER");
    root = root[key];
  }
  return root;
}
var bounds = {
  string: ["minLength", "maxLength"],
  integer: ["minimum", "maximum"],
  number: ["minimum", "maximum"],
  array: ["minItems", "maxItems"]
};
var types = [...Object.keys(bounds), "object", "boolean", "null"];
function compileCheckSchema(schema, { object = true } = {}) {
  let nodes = 0;
  function visit(node, trail) {
    const invalid = () => {
      throw checkError("CHECK_SCHEMA_INVALID");
    };
    if (++nodes > 4096 || !record(node) || trail.has(node) || trail.size > 16)
      invalid();
    const next = new Set(trail).add(node);
    if (Object.hasOwn(node, "$ref")) {
      if (!shape(node, ["$ref"]) || typeof node.$ref !== "string" || !node.$ref.startsWith("#/$defs/"))
        invalid();
      return visit(ownPointer(schema, node.$ref.slice(1)), next);
    }
    const { type } = node;
    const limits = bounds[type] ?? [];
    if (!types.includes(type) || !shape(
      node,
      ["type"],
      [
        ...node === schema ? ["$defs", "$schema"] : [],
        "enum",
        "const",
        ...limits,
        ...type === "object" ? [
          "properties",
          "required",
          "additionalProperties",
          "dependentRequired"
        ] : [],
        ...type === "array" ? ["items"] : []
      ]
    ))
      invalid();
    if (node.$schema !== void 0 && node.$schema !== "https://json-schema.org/draft/2020-12/schema")
      invalid();
    if (node.enum !== void 0 && (!Array.isArray(node.enum) || node.enum.length === 0 || new Set(node.enum.map(canonicalJson)).size !== node.enum.length))
      invalid();
    for (const key of limits) {
      const value = node[key];
      if (value === void 0) continue;
      if (typeof value !== "number" || !Number.isFinite(value) || (type === "string" || type === "array" || type === "integer") && !Number.isSafeInteger(value) || (type === "string" || type === "array") && value < 0)
        invalid();
    }
    if (limits.length && node[limits[0]] > node[limits[1]]) invalid();
    let properties;
    let required;
    let dependencies = [];
    let items;
    if (type === "object") {
      required = node.required ?? [];
      if (node.additionalProperties !== false || !record(node.properties) || !Array.isArray(required) || new Set(required).size !== required.length || required.some(
        (key) => typeof key !== "string" || !Object.hasOwn(node.properties, key)
      ))
        invalid();
      properties = new Map(
        Object.entries(node.properties).map(([key, value]) => {
          if (!safeKey(key)) invalid();
          return [key, visit(value, next)];
        })
      );
      if (node.dependentRequired !== void 0) {
        if (!record(node.dependentRequired)) invalid();
        dependencies = Object.entries(node.dependentRequired);
        for (const [key, needs] of dependencies) {
          if (!properties.has(key) || !Array.isArray(needs) || new Set(needs).size !== needs.length || needs.some((name) => !properties.has(name)))
            invalid();
        }
      }
    } else if (type === "array") items = visit(node.items, next);
    const enumValues = node.enum ? new Set(node.enum.map(canonicalJson)) : null;
    const constant = Object.hasOwn(node, "const") ? canonicalJson(node.const) : void 0;
    return {
      type,
      properties,
      required,
      test(value) {
        if (type === "object" && (!record(value) || required.some((key) => !Object.hasOwn(value, key)) || dependencies.some(
          ([key, needs]) => Object.hasOwn(value, key) && needs.some((name) => !Object.hasOwn(value, name))
        ) || Object.entries(value).some(
          ([key, child]) => !properties.get(key)?.test(child)
        )))
          return false;
        if (type === "array" && (!Array.isArray(value) || !value.every((item) => items.test(item))))
          return false;
        if (type === "null" && value !== null) return false;
        if ((type === "string" || type === "boolean") && typeof value !== type)
          return false;
        if (type === "number" && !Number.isFinite(value)) return false;
        if (type === "integer" && !Number.isSafeInteger(value)) return false;
        if (limits.length) {
          const size = type === "string" ? [...value].length : type === "array" ? value.length : value;
          if (size < node[limits[0]] || size > node[limits[1]]) return false;
        }
        return (!enumValues || enumValues.has(canonicalJson(value))) && (constant === void 0 || constant === canonicalJson(value));
      }
    };
  }
  if (schema?.$defs !== void 0) {
    if (!record(schema.$defs)) throw checkError("CHECK_SCHEMA_INVALID");
    for (const definition of Object.values(schema.$defs))
      visit(definition, /* @__PURE__ */ new Set());
  }
  const compiled = visit(schema, /* @__PURE__ */ new Set());
  if (object && compiled.type !== "object")
    throw checkError("CHECK_SCHEMA_INVALID");
  return compiled;
}

// src/check-plan.mjs
var bounded = (value, limit) => typeof value === "string" && value.length > 0 && value.length <= limit;
var label = (value) => typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/u.test(value);
var checkPath = (value) => bounded(value, 240) && value.split("/").every(
  (part) => /^[a-zA-Z0-9_.-]+$/u.test(part) && part !== "." && part !== ".." && !part.endsWith(".") && !/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/iu.test(part)
);
var sha = (value) => typeof value === "string" && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u.test(value);
var fields = (properties, required = Object.keys(properties)) => ({
  type: "object",
  additionalProperties: false,
  properties,
  required
});
var string = (maxLength) => ({ type: "string", minLength: 1, maxLength });
var worktree = fields(
  {
    head: string(64),
    clean: { type: "boolean" },
    candidate: string(64)
  },
  ["head", "clean"]
);
var factSchema = {
  proposalFiles: compileCheckSchema(
    {
      type: "array",
      maxItems: 1024,
      items: string(240)
    },
    { object: false }
  ),
  worktree: compileCheckSchema(worktree),
  targetHistory: compileCheckSchema(
    fields({
      candidate: string(64),
      tip: string(64),
      contains: { type: "boolean" }
    })
  )
};
var MISSING_FILE = "Required file is missing.";
var DIRTY_WORKTREE = "Worktree is dirty or HEAD does not match the candidate.";
var MISSING_CANDIDATE = "Target branch does not contain the candidate.";
var predicates = /* @__PURE__ */ new Map([
  [
    "fileExists@1",
    {
      schema: fields({
        path: string(240),
        files: { type: "array", items: string(240), maxItems: 1024 }
      }),
      facts: { files: "proposalFiles" },
      reason: MISSING_FILE,
      async predicate({ path, files }) {
        if (!checkPath(path) || !files.every(checkPath))
          throw checkError("CHECK_PATH_INVALID");
        return files.includes(path) ? { pass: true } : { pass: false, reason: MISSING_FILE };
      },
      evidence: ({ path }) => ({ path }),
      evidenceValid: (value) => shape(value, ["path"]) && checkPath(value.path)
    }
  ],
  [
    "cleanWorktree@1",
    {
      schema: fields(
        {
          candidate: string(64),
          snapshot: worktree
        },
        ["snapshot"]
      ),
      facts: { snapshot: "worktree" },
      reason: DIRTY_WORKTREE,
      async predicate({ snapshot, candidate = snapshot.candidate }) {
        if (!sha(candidate) || !sha(snapshot.head))
          throw checkError("CHECK_SHA_INVALID");
        return snapshot.clean && snapshot.head === candidate ? { pass: true } : {
          pass: false,
          reason: DIRTY_WORKTREE
        };
      },
      evidence: ({ candidate, snapshot }) => ({
        candidate: candidate ?? snapshot.candidate,
        head: snapshot.head,
        clean: snapshot.clean
      }),
      evidenceValid: (value) => shape(value, ["candidate", "head", "clean"]) && sha(value.candidate) && sha(value.head) && typeof value.clean === "boolean"
    }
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
            contains: { type: "boolean" }
          })
        },
        ["history"]
      ),
      facts: { history: "targetHistory" },
      reason: MISSING_CANDIDATE,
      async predicate({ candidate, history }) {
        if (!sha(history.candidate) || candidate !== void 0 && candidate !== history.candidate || !sha(history.tip))
          throw checkError("CHECK_HISTORY_INVALID");
        return history.contains ? { pass: true } : {
          pass: false,
          reason: MISSING_CANDIDATE
        };
      },
      evidence: ({ history }) => ({
        candidate: history.candidate,
        tip: history.tip
      }),
      evidenceValid: (value) => shape(value, ["candidate", "tip"]) && sha(value.candidate) && sha(value.tip)
    }
  ]
]);
var CHECK_ABI = 1;
function validateRuleArgs(rule, entry, facts) {
  const schema = compileCheckSchema(entry.schema);
  if (!shape(
    rule.args,
    schema.required,
    [...schema.properties.keys()].filter(
      (key) => !schema.required.includes(key)
    )
  ))
    throw checkError("CHECK_RULE_ARGS");
  for (const [key, source] of Object.entries(rule.args)) {
    if (Object.hasOwn(entry.facts, key)) {
      if (!shape(source, ["fact"]) || source.fact !== entry.facts[key] || !facts.includes(source.fact))
        throw checkError("CHECK_RULE_FACT");
    } else if (shape(source, ["parameter"])) {
      if (typeof source.parameter !== "string" || !/^\/(?:[^~]|~[01])*$/u.test(source.parameter))
        throw checkError("CHECK_RULE_PARAMETER");
    } else if (!shape(source, ["const"]) || !schema.properties.get(key).test(source.const))
      throw checkError("CHECK_RULE_ARGS");
  }
  return schema;
}
function compileCheckPlan(plan2) {
  if (!shape(plan2, ["version", "parameter", "facts", "checkpoints"]) || plan2.version !== CHECK_ABI || !shape(plan2.parameter, ["schema"]) || !Array.isArray(plan2.facts) || new Set(plan2.facts).size !== plan2.facts.length || plan2.facts.some((fact) => !Object.hasOwn(factSchema, fact)) || !Array.isArray(plan2.checkpoints) || plan2.checkpoints.length === 0 || plan2.checkpoints.length > 256)
    throw checkError("CHECK_PLAN_INVALID");
  const parameter = compileCheckSchema(plan2.parameter.schema);
  const ids = /* @__PURE__ */ new Set();
  const codes = /* @__PURE__ */ new Set();
  const rules = [];
  const usedFacts = /* @__PURE__ */ new Set();
  for (const checkpoint of plan2.checkpoints) {
    if (!shape(checkpoint, ["id", "rules"]) || !label(checkpoint.id) || ids.has(checkpoint.id) || !Array.isArray(checkpoint.rules) || checkpoint.rules.length === 0)
      throw checkError("CHECK_CHECKPOINT_INVALID");
    ids.add(checkpoint.id);
    for (const rule of checkpoint.rules) {
      if (!shape(rule, ["code", "predicate", "args"], ["instructions"]) || !label(rule.code) || codes.has(rule.code) || Object.hasOwn(rule, "instructions") && (!bounded(rule.instructions, 1024) || [...rule.instructions].some(
        (char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127
      )) || !predicates.has(rule.predicate) || rules.length >= 256)
        throw checkError("CHECK_RULE_INVALID");
      const entry = predicates.get(rule.predicate);
      const schema = validateRuleArgs(rule, entry, plan2.facts);
      for (const fact of Object.values(entry.facts)) usedFacts.add(fact);
      codes.add(rule.code);
      rules.push({ rule, entry, schema });
    }
  }
  if (usedFacts.size !== plan2.facts.length)
    throw checkError("CHECK_UNUSED_FACT");
  return { parameter, facts: plan2.facts, rules };
}
function freeze(value) {
  if (record(value) || Array.isArray(value)) {
    for (const item of Object.values(value)) freeze(item);
    Object.freeze(value);
  }
}
async function interpretCheck(check2, input) {
  if (!shape(input, ["version", "parameter", "facts"]) || input.version !== CHECK_ABI || Buffer.byteLength(canonicalJson(input.parameter)) > 64 * 1024 || !check2.parameter.test(input.parameter) || !shape(input.facts, check2.facts) || !check2.facts.every((fact) => factSchema[fact].test(input.facts[fact])))
    throw checkError("CHECK_INPUT_INVALID");
  freeze(input);
  const rules = [];
  for (const { rule, entry, schema } of check2.rules) {
    const args = Object.fromEntries(
      Object.entries(rule.args).map(([key, source]) => [
        key,
        Object.hasOwn(source, "fact") ? input.facts[source.fact] : Object.hasOwn(source, "parameter") ? ownPointer(input.parameter, source.parameter) : source.const
      ])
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
      ...rule.instructions !== void 0 ? { instructions: rule.instructions } : {}
    });
  }
  return rules.length ? { rules } : "PASS";
}

// src/check-worker.mjs
var { port, plan } = workerData;
var check = compileCheckPlan(parseCheckJson(plan, 1024 * 1024));
port.once("message", (frame) => {
  void respond(frame).catch(() => {
    port.close();
    process.exitCode = 1;
  });
});
async function respond(frame) {
  const input = parseCheckJson(frame, 1088 * 1024);
  const result = canonicalJson(await interpretCheck(check, input));
  port.postMessage({
    pid: process.pid,
    threadId,
    json: result,
    isolated: Object.keys(process.env).length === 0 && process.execArgv.length === 0
  });
  port.close();
}
