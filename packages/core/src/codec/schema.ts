import { fail, type Failure, type Result } from "../model/types.js";
import {
  nonblank,
  validArtifactPath,
  validCid,
  validId,
  validPath,
  validUuid,
} from "../model/rules.js";
import type { Action, Envelope, State } from "../model/types.js";
import { jsonNumber, scalarText } from "./json.js";

type Rule = {
  code: Failure["code"];
  priority: number;
  test: (x: never) => boolean;
};
type Schema =
  | { kind: "string" | "number"; choices?: readonly string[]; rule?: Rule }
  | { kind: "array" | "nullable"; item: Schema; rule?: Rule }
  | { kind: "object"; fields: Fields; rule?: Rule }
  | { kind: "union"; key: string; cases: Record<string, Schema> }
  | { kind: "json" | "opaque" };
type Fields = Record<string, Schema | readonly [Schema]>;
const object = (fields: Fields, rule?: Rule): Schema =>
  rule ? { kind: "object", fields, rule } : { kind: "object", fields };
const array = (item: Schema, rule?: Rule): Schema =>
  rule ? { kind: "array", item, rule } : { kind: "array", item };
const optional = (s: Schema) => [s] as const;
const nullable = (item: Schema): Schema => ({ kind: "nullable", item });
const oneOf = (...choices: string[]): Schema => ({ kind: "string", choices });
const union = (key: string, cases: Record<string, Schema>): Schema => ({
  kind: "union",
  key,
  cases,
});
function rule<T>(
  priority: number,
  code: Rule["code"],
  test: (x: T) => boolean,
): Rule {
  return { priority, code, test };
}
const str = (r?: Rule): Schema =>
  r ? { kind: "string", rule: r } : { kind: "string" };
const string = str();
const id = str(rule(0, "INVALID_ID", validId));
const messageId = (prefix: "bul-" | "dir-") =>
  str(
    rule(
      0,
      "INVALID_ID",
      (s: string) =>
        s.startsWith(prefix) &&
        /^[1-9]\d*$/.test(s.slice(prefix.length)) &&
        Number.isSafeInteger(Number(s.slice(prefix.length))),
    ),
  );
const bulletinId = messageId("bul-");
const directiveId = messageId("dir-");
const text = str(rule(1, "INVALID_TEXT", nonblank));
const path = str(rule(2, "INVALID_PATH", (s: string) => validPath(s)));
const digest = str(rule(3, "INVALID_VALUE", validCid));
const uuid = str(rule(3, "INVALID_VALUE", validUuid));
const role = str(rule(3, "INVALID_VALUE", nonblank));
const rev = (min: number): Schema => ({
  kind: "number",
  rule: rule(
    3,
    "INVALID_VALUE",
    (n: number) => jsonNumber(n) && Number.isSafeInteger(n) && n >= min,
  ),
});
const positive = rev(1);
const rootRev = rev(0);
const priority = oneOf("urgent", "high", "normal", "low");
const workspace = (fields: Fields = {}) =>
  union("mode", {
    none: object({ ...fields, mode: oneOf("none") }),
    dir: object({ ...fields, mode: oneOf("dir"), path: role }),
    "git-worktree": object({
      ...fields,
      mode: oneOf("git-worktree"),
      path: role,
      baseRef: optional(role),
    }),
  });
const resolution = union("kind", {
  "resolved-in": object({ kind: oneOf("resolved-in"), refTaskId: id }),
  "duplicate-to": object({ kind: oneOf("duplicate-to"), refTaskId: id }),
  "wont-fix": object({ kind: oneOf("wont-fix") }),
  obsolete: object({ kind: oneOf("obsolete") }),
});
const position = union("kind", {
  start: object({ kind: oneOf("start") }),
  end: object({ kind: oneOf("end") }),
  before: object({ kind: oneOf("before"), stageId: id }),
  after: object({ kind: oneOf("after"), stageId: id }),
});
export const actorSchema = union("kind", {
  assistant: object({ kind: oneOf("assistant") }),
  runner: object({ kind: oneOf("runner") }),
  check: object({ kind: oneOf("check") }),
  worker: object({ kind: oneOf("worker"), role }),
  user: object({ kind: oneOf("user"), keyId: role }),
});
const gate = union("kind", {
  review: object({
    id,
    kind: oneOf("review"),
    reviewer: role,
    instructions: optional(string),
  }),
  check: object({
    id,
    kind: oneOf("check"),
    bundlePath: path,
    bundleDigest: digest,
    params: { kind: "json" },
  }),
  ledger: object({
    id,
    kind: oneOf("ledger"),
    op: oneOf("task-terminal"),
    taskId: id,
    acceptedStatuses: array(
      string,
      rule(
        3,
        "INVALID_VALUE",
        (xs: string[]) =>
          xs.length > 0 &&
          new Set(xs).size === xs.length &&
          xs.every((x) => x === "completed" || x === "closed"),
      ),
    ),
  }),
});
const taskKey = { taskId: id };
const stageKey = { ...taskKey, stageId: id };
const voteKey = { ...stageKey, gateId: id, submissionId: positive };
const contract = { contractPath: path, contractDigest: digest };
const decisions = (fields: Fields, yes: string, no: string) => ({
  [yes]: object({ ...fields, decision: oneOf(yes), comment: optional(string) }),
  [no]: object({ ...fields, decision: oneOf(no), reason: text }),
});
const review = (fields: Fields, history = false) =>
  union("via", {
    role: union(
      "decision",
      decisions({ ...fields, via: oneOf("role") }, "approve", "reject"),
    ),
    "user-proxy": union(
      "decision",
      decisions(
        { ...fields, via: oneOf("user-proxy"), confirmation: text },
        "approve",
        "reject",
      ),
    ),
    ...(history
      ? {}
      : {
          "user-direct": union(
            "decision",
            decisions(
              { ...fields, via: oneOf("user-direct") },
              "approve",
              "reject",
            ),
          ),
        }),
  });
const action = (type: Action["type"], fields: Fields = {}, r?: Rule) =>
  object({ type: oneOf(type), ...fields }, r);
const actions = {
  "squad.setName": action("squad.setName", { name: text }),
  "squad.setDescription": action("squad.setDescription", {
    description: string,
  }),
  "bulletin.post": action("bulletin.post", { text }),
  "bulletin.remove": action("bulletin.remove", { bulletinId }),
  "tag.create": action("tag.create", { tagId: id }),
  "tag.setDescription": action("tag.setDescription", {
    tagId: id,
    description: string,
  }),
  "tag.attach": action("tag.attach", { tagId: id, ...taskKey }),
  "tag.detach": action("tag.detach", { tagId: id, ...taskKey }),
  "tag.remove": action("tag.remove", { tagId: id }),
  "task.create": action("task.create", taskKey),
  "task.setTitle": action("task.setTitle", { ...taskKey, title: text }),
  "task.setDescription": action("task.setDescription", {
    ...taskKey,
    description: string,
  }),
  "task.setPriority": action("task.setPriority", { ...taskKey, priority }),
  "task.setWorkspace": workspace({
    type: oneOf("task.setWorkspace"),
    ...taskKey,
  }),
  "task.activate": action("task.activate", taskKey),
  "task.deactivate": action("task.deactivate", { ...taskKey, reason: text }),
  "task.close": action("task.close", { ...taskKey, resolution, reason: text }),
  "task.raiseAndon": action("task.raiseAndon", {
    ...stageKey,
    expectedTaskRev: positive,
    reason: text,
  }),
  "task.resolveAndon": action("task.resolveAndon", {
    ...taskKey,
    expectedAndonRev: positive,
    reason: text,
  }),
  "task.directive.post": action("task.directive.post", { ...taskKey, text }),
  "task.stage.insert": action("task.stage.insert", {
    ...stageKey,
    proposer: text,
    ...contract,
    position: optional(position),
  }),
  "task.stage.remove": action("task.stage.remove", stageKey),
  "task.stage.setContract": action("task.stage.setContract", {
    ...stageKey,
    ...contract,
  }),
  "task.stage.setProposer": action("task.stage.setProposer", {
    ...stageKey,
    proposer: text,
  }),
  "task.stage.addGate": action("task.stage.addGate", { ...stageKey, gate }),
  "task.stage.removeGate": action("task.stage.removeGate", {
    ...stageKey,
    gateId: id,
  }),
  "task.stage.reopen": action("task.stage.reopen", {
    ...stageKey,
    reason: text,
  }),
  "task.submission.propose": action(
    "task.submission.propose",
    {
      ...stageKey,
      expectedTaskRev: positive,
      artifactPath: string,
      artifactDigest: digest,
      summary: string,
    },
    rule(2, "INVALID_PATH", validArtifactPath),
  ),
  "task.submission.review": review({
    type: oneOf("task.submission.review"),
    ...voteKey,
  }),
  "task.submission.check": union(
    "decision",
    decisions(
      { type: oneOf("task.submission.check"), ...voteKey },
      "pass",
      "fail",
    ),
  ),
} satisfies Record<Action["type"], Schema>;
const actionSchema = union("type", actions);
const envelope = { actor: actorSchema, expectedGeneration: uuid };
export const writeOuter = object({ ...envelope, action: { kind: "opaque" } });
export const batchOuter = object({ ...envelope, actions: { kind: "opaque" } });
export const querySchema = (strict: boolean) =>
  union("type", {
    task: object({ type: oneOf("task"), ...taskKey }),
    stage: object({ type: oneOf("stage"), ...stageKey }),
    submission: object({
      type: oneOf("submission"),
      ...stageKey,
      submissionId: positive,
    }),
    canApply: object({
      type: oneOf("canApply"),
      request: strict
        ? object({ ...envelope, action: actionSchema })
        : { kind: "opaque" },
    }),
  });
const attestation = union("decision", {
  approve: review({ gateId: id, actor: actorSchema, atRev: positive }, true),
  reject: review({ gateId: id, actor: actorSchema, atRev: positive }, true),
  ...decisions(
    { gateId: id, actor: actorSchema, atRev: positive },
    "pass",
    "fail",
  ),
});
const message = (messageId: Schema) =>
  object({ id: messageId, text, atRev: positive });
const invalidation = union(
  "type",
  Object.fromEntries(
    (
      [
        "task.setDescription",
        "task.setWorkspace",
        "task.deactivate",
        "task.resolveAndon",
        "task.directive.post",
        "task.stage.insert",
        "task.stage.remove",
        "task.stage.setContract",
        "task.stage.setProposer",
        "task.stage.addGate",
        "task.stage.reopen",
      ] as const
    ).map((type) => [
      type,
      action(type, {
        atRev: positive,
        ...(type.startsWith("task.stage.") ? { stageId: id } : {}),
        ...([
          "task.deactivate",
          "task.resolveAndon",
          "task.stage.reopen",
        ].includes(type)
          ? { reason: text }
          : {}),
      }),
    ]),
  ),
);
const submission = object({
  id: positive,
  prevSubmissionId: nullable(positive),
  artifactPath: string,
  artifactDigest: digest,
  summary: string,
  status: oneOf("active", "failed", "superseded", "consensual"),
  attestations: array(attestation),
});
const stage = object({
  id,
  proposer: text,
  ...contract,
  gates: array(gate),
  submissions: array(submission),
  activeSubmissionId: nullable(positive),
  consensusRev: nullable(positive),
});
const task = object({
  id,
  status: oneOf("backlog", "active", "completed", "closed"),
  title: string,
  description: string,
  priority,
  workspace: workspace(),
  rev: positive,
  updatedAtRev: positive,
  directives: array(message(directiveId)),
  stages: array(stage),
  andon: nullable(
    object({ atRev: positive, taskRev: positive, stageId: id, reason: text }),
  ),
  closure: nullable(object({ resolution, reason: text, atRev: positive })),
  lastInvalidation: nullable(invalidation),
});
export const stateSchema = object({
  squad: object({
    name: string,
    description: string,
    generation: uuid,
    rev: rootRev,
    rolledBackFrom: optional(
      object({ rootCid: digest, generation: uuid, rev: rootRev }),
    ),
  }),
  bulletins: array(message(bulletinId)),
  tags: array(object({ id, description: string, taskIds: array(id) })),
  tasks: array(task),
});

export const pointer = (base: string, key: string | number) =>
  `${base}/${String(key).replaceAll("~", "~0").replaceAll("/", "~1")}`;

function isRecord(x: unknown): x is Record<string, unknown> {
  if (!x || typeof x !== "object") return false;
  const proto: unknown = Object.getPrototypeOf(x);
  return proto === Object.prototype || proto === null;
}

function own(x: object, key: PropertyKey): { value: unknown } | undefined {
  const descriptor = Object.getOwnPropertyDescriptor(x, key);
  return descriptor?.enumerable && Object.hasOwn(descriptor, "value")
    ? { value: descriptor.value }
    : undefined;
}

export function arrayInput(x: unknown, p: string): Result<readonly unknown[]> {
  if (!Array.isArray(x) || Object.getPrototypeOf(x) !== Array.prototype)
    return fail("INVALID_SHAPE", p);
  const keys = Reflect.ownKeys(x);
  const extras = keys.filter(
    (k) =>
      k !== "length" &&
      (typeof k !== "string" ||
        !/^(?:0|[1-9]\d*)$/.test(k) ||
        Number(k) >= x.length),
  );
  if (extras.length) return fail("INVALID_SHAPE", p);
  return { ok: true, value: x };
}
export function element(
  list: readonly unknown[],
  i: number,
  p: string,
): Result<unknown> {
  const d = own(list, i);
  return d ? { ok: true, value: d.value } : fail("INVALID_SHAPE", p);
}

type Work =
  | {
      value: unknown;
      schema: Schema;
      path: string;
      assign: (v: unknown) => void;
    }
  | { exit: object }
  | { error: Failure };

// Structure is validated before semantic rules; an action can arbitrate actor first.
export function inspect<T>(
  value: unknown,
  schema: Schema,
  path = "",
): Result<{ data: T; validate: () => Failure | undefined }> {
  let data: unknown;
  const stack: Work[] = [
    {
      value,
      schema,
      path,
      assign: (v) => {
        data = v;
      },
    },
  ];
  const ancestors = new Set<object>();
  const checks: { rule: Rule; value: unknown; path: string }[] = [];
  const js: Schema = { kind: "json" };
  for (let item = stack.pop(); item; item = stack.pop()) {
    if ("exit" in item) {
      ancestors.delete(item.exit);
      continue;
    }
    if ("error" in item) return item.error;
    const { value: x, path: p, assign } = item;
    let s = item.schema;
    while (s.kind === "union") {
      if (!isRecord(x)) return fail("INVALID_SHAPE", p);
      const key: unknown = own(x, s.key)?.value;
      const branch =
        typeof key === "string" && Object.hasOwn(s.cases, key)
          ? s.cases[key]
          : undefined;
      if (!branch) return fail("INVALID_SHAPE", pointer(p, s.key));
      s = branch;
    }
    if (s.kind === "nullable") {
      if (x === null) assign(null);
      else stack.push({ ...item, schema: s.item });
      continue;
    }
    if (s.kind === "opaque") {
      assign(x);
      continue;
    }
    if (s.kind === "string" || s.kind === "number") {
      if (
        s.kind === "string"
          ? typeof x !== "string" ||
            !scalarText(x) ||
            (s.choices && !s.choices.includes(x))
          : typeof x !== "number"
      )
        return fail("INVALID_SHAPE", p);
      if (s.rule) checks.push({ rule: s.rule, value: x, path: p });
      assign(x);
      continue;
    }
    if (s.kind === "json" && (x === null || typeof x !== "object")) {
      if (typeof x === "number")
        checks.push({
          rule: rule(3, "INVALID_VALUE", jsonNumber),
          value: x,
          path: p,
        });
      else if (
        x !== null &&
        typeof x !== "boolean" &&
        (typeof x !== "string" || !scalarText(x))
      )
        return fail("INVALID_SHAPE", p);
      assign(x);
      continue;
    }
    if (s.kind === "array" || (s.kind === "json" && Array.isArray(x))) {
      const found = arrayInput(x, p);
      if (!found.ok) return found;
      const source = found.value;
      if (Object.getOwnPropertyNames(source).length - 1 !== source.length) {
        let missing = 0;
        while (Object.hasOwn(source, missing)) missing++;
        return fail("INVALID_SHAPE", pointer(p, missing));
      }
      if (ancestors.has(source)) return fail("INVALID_SHAPE", p);
      const copy: unknown[] = [];
      assign(copy);
      if (s.kind === "array" && s.rule)
        checks.push({ rule: s.rule, value: copy, path: p });
      ancestors.add(source);
      stack.push({ exit: source });
      for (let i = source.length - 1; i >= 0; i--) {
        const d = own(source, i);
        const child = pointer(p, i);
        stack.push(
          d
            ? {
                value: d.value,
                schema: s.kind === "array" ? s.item : js,
                path: child,
                assign: (v) => {
                  copy[i] = v;
                },
              }
            : { error: fail("INVALID_SHAPE", child) },
        );
      }
      continue;
    }
    if (!isRecord(x) || ancestors.has(x)) return fail("INVALID_SHAPE", p);
    const copy: Record<string, unknown> = {};
    assign(copy);
    const keys = Reflect.ownKeys(x);
    if (s.kind === "object" && s.rule)
      checks.push({
        rule: s.rule,
        value: copy,
        path: pointer(p, "artifactPath"),
      });
    ancestors.add(x);
    stack.push({ exit: x });
    const fields = s.kind === "object" ? s.fields : undefined;
    const extras = keys.filter(
      (k) =>
        typeof k !== "string" ||
        !scalarText(k) ||
        (fields !== undefined && !Object.hasOwn(fields, k)),
    );
    if (extras.length) {
      const name = extras.filter((k) => typeof k === "string").sort()[0];
      stack.push({
        error: fail("INVALID_SHAPE", name === undefined ? p : pointer(p, name)),
      });
    }
    const names = fields
      ? Object.keys(fields)
      : keys.filter((k): k is string => typeof k === "string" && scalarText(k));
    for (const k of names.reverse()) {
      const field = fields?.[k] ?? js;
      const child = pointer(p, k);
      const d = own(x, k);
      const childSchema = "kind" in field ? field : field[0];
      if (d)
        stack.push({
          value: d.value,
          schema: childSchema,
          path: child,
          assign: (v) => {
            Object.defineProperty(copy, k, {
              value: v,
              writable: true,
              configurable: true,
              enumerable: true,
            });
          },
        });
      else if ("kind" in field || Object.hasOwn(x, k))
        stack.push({ error: fail("INVALID_SHAPE", child) });
    }
  }
  return {
    ok: true,
    value: {
      data: data as T,
      validate: () => {
        checks.sort((a, b) => a.rule.priority - b.rule.priority);
        for (const check of checks)
          if (!check.rule.test(check.value as never))
            return fail(check.rule.code, check.path);
        return undefined;
      },
    },
  };
}

export function validated<T>(
  value: unknown,
  schema: Schema,
  path = "",
): Result<T> {
  const r = inspect<T>(value, schema, path);
  return r.ok ? (r.value.validate() ?? { ok: true, value: r.value.data }) : r;
}

export const actionInput = (value: unknown, path: string) =>
  inspect<Action>(value, actionSchema, path);
export const stateInput = (value: unknown) =>
  validated<State>(value, stateSchema);
export const writeInput = (value: unknown) =>
  validated<Envelope & { action: unknown }>(value, writeOuter);
export const batchInput = (value: unknown) =>
  validated<Envelope & { actions: unknown }>(value, batchOuter);
