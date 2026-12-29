import { checkedState } from "../codec/index.js";
import {
  arrayInput,
  batchInput,
  element,
  writeInput,
} from "../codec/schema.js";
import { fail, type Result, type WriteResult } from "../model/types.js";
import { validUuid } from "../model/rules.js";
import type {
  Batch,
  DeepReadonly,
  State,
  Uuid,
  Write,
} from "../model/types.js";
import { step } from "./transition.js";

type Snapshot = DeepReadonly<State>;

export function initial(generation: Uuid): Result<Snapshot> {
  if (typeof generation !== "string") return fail("INVALID_SHAPE", "");
  if (!validUuid(generation)) return fail("INVALID_VALUE", "");
  return {
    ok: true,
    value: {
      squad: { name: "", description: "", generation, rev: 0 },
      tasks: [],
      bulletins: [],
      tags: [],
    },
  };
}

export function evaluate(state: State, request: unknown, perform: boolean) {
  const parsed = writeInput(request);
  if (!parsed.ok) return parsed;
  if (parsed.value.expectedGeneration !== state.squad.generation)
    return fail("STALE");
  return step(state, parsed.value, parsed.value.action, "/action", perform);
}

export function apply(
  state: Snapshot,
  request: DeepReadonly<Write>,
): WriteResult<Snapshot> {
  const candidate = checkedState(state);
  if (!candidate.ok) return candidate;
  return (
    evaluate(candidate.value, request, true) ?? {
      ok: true,
      state: candidate.value,
    }
  );
}

export function applyBatch(
  state: Snapshot,
  request: DeepReadonly<Batch>,
): WriteResult<Snapshot> {
  const candidate = checkedState(state);
  if (!candidate.ok) return candidate;
  const parsed = batchInput(request);
  if (!parsed.ok) return parsed;
  if (parsed.value.expectedGeneration !== candidate.value.squad.generation)
    return fail("STALE");
  const list = arrayInput(parsed.value.actions, "/actions");
  if (!list.ok) return list;
  if (!list.value.length) return { ok: true, state };
  for (let index = 0; index < list.value.length; index++) {
    const path = `/actions/${index}`;
    const entry = element(list.value, index, path);
    if (!entry.ok) return { ...entry, index };
    const error = step(candidate.value, parsed.value, entry.value, path, true);
    if (error) return { ...error, index };
  }
  return { ok: true, state: candidate.value };
}
