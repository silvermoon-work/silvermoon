import { fail, type Result } from "../model/types.js";
import { validState } from "../model/invariants.js";
import { validArtifactPath } from "../model/rules.js";
import type {
  Batch,
  DeepReadonly,
  Json,
  State,
  Write,
} from "../model/types.js";
import type { Query } from "../query/index.js";
import { readJson, writeJson } from "./json.js";
import {
  actionInput,
  arrayInput,
  batchInput,
  element,
  querySchema,
  stateInput,
  validated,
  writeInput,
} from "./schema.js";

export function checkedState(value: unknown): Result<State> {
  const result = stateInput(value);
  if (!result.ok) return result;
  for (const [i, task] of result.value.tasks.entries()) {
    for (const [j, stage] of task.stages.entries()) {
      for (const [k, submission] of stage.submissions.entries()) {
        if (
          !validArtifactPath({
            taskId: task.id,
            stageId: stage.id,
            artifactPath: submission.artifactPath,
          })
        )
          return fail(
            "INVALID_PATH",
            `/tasks/${i}/stages/${j}/submissions/${k}/artifactPath`,
          );
      }
    }
  }
  return validState(result.value) ? result : fail("INVALID_STATE", "");
}

function checkedWrite(value: unknown): Result<Write> {
  const r = writeInput(value);
  if (!r.ok) return r;
  const a = actionInput(r.value.action, "/action");
  if (!a.ok) return a;
  return (
    a.value.validate() ?? {
      ok: true,
      value: { ...r.value, action: a.value.data },
    }
  );
}

function checkedBatch(value: unknown): Result<Batch> {
  const r = batchInput(value);
  if (!r.ok) return r;
  const list = arrayInput(r.value.actions, "/actions");
  if (!list.ok) return list;
  const actions: Batch["actions"] = [];
  for (let index = 0; index < list.value.length; index++) {
    const path = `/actions/${index}`;
    const entry = element(list.value, index, path);
    if (!entry.ok) return { ...entry, index };
    const a = actionInput(entry.value, path);
    if (!a.ok) return { ...a, index };
    const error = a.value.validate();
    if (error) return { ...error, index };
    actions.push(a.value.data);
  }
  return { ok: true, value: { ...r.value, actions } };
}
const checkedQuery = (value: unknown) =>
  validated<Query>(value, querySchema(true));

function decode<T>(text: string, guard: (x: unknown) => Result<T>): Result<T> {
  const parsed = readJson(text);
  return parsed.ok ? guard(parsed.value) : parsed;
}
function encode<T>(
  value: unknown,
  guard: (x: unknown) => Result<T>,
): Result<string> {
  const result = guard(value);
  return result.ok
    ? { ok: true, value: writeJson(result.value as Json) }
    : result;
}

export const decodeState = (text: string): Result<DeepReadonly<State>> =>
  decode(text, checkedState);
export const decodeWrite = (text: string): Result<DeepReadonly<Write>> =>
  decode(text, checkedWrite);
export const decodeBatch = (text: string): Result<DeepReadonly<Batch>> =>
  decode(text, checkedBatch);
export const decodeQuery = (text: string): Result<DeepReadonly<Query>> =>
  decode<Query>(text, checkedQuery);
export const encodeState = (value: DeepReadonly<State>) =>
  encode(value, checkedState);
export const encodeWrite = (value: DeepReadonly<Write>) =>
  encode(value, checkedWrite);
export const encodeBatch = (value: DeepReadonly<Batch>) =>
  encode(value, checkedBatch);
export const encodeQuery = (value: DeepReadonly<Query>) =>
  encode(value, checkedQuery);
