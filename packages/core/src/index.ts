import type * as M from "./model/types.js";
import type * as Q from "./query/index.js";
import type { WriteResult as ResultWithState } from "./model/types.js";

export { apply, applyBatch, initial } from "./apply/index.js";
export { query } from "./query/index.js";
export {
  decodeState,
  encodeState,
  decodeWrite,
  encodeWrite,
  decodeBatch,
  encodeBatch,
  decodeQuery,
  encodeQuery,
} from "./codec/index.js";
export type { Failure, Result } from "./model/types.js";
export type {
  Code,
  Rev,
  Uuid,
  Cid,
  RelPath,
  Terminal,
  Status,
  Priority,
} from "./model/types.js";
export type Json = M.Json;
export type Actor = M.DeepReadonly<M.Actor>;
export type Gate = M.DeepReadonly<M.Gate>;
export type Action = M.DeepReadonly<M.Action>;
export type Envelope = M.DeepReadonly<M.Envelope>;
export type Write = M.DeepReadonly<M.Write>;
export type Batch = M.DeepReadonly<M.Batch>;
export type State = M.DeepReadonly<M.State>;
export type Squad = State["squad"];
export type Tag = State["tags"][number];
export type Message = M.DeepReadonly<M.Message>;
export type Task = M.DeepReadonly<M.Task>;
export type Stage = M.DeepReadonly<M.Stage>;
export type Submission = M.DeepReadonly<M.Submission>;
export type Attestation = M.DeepReadonly<M.Attestation>;
export type Workspace = M.DeepReadonly<M.Workspace>;
export type Resolution = M.DeepReadonly<M.Resolution>;
export type Position = M.DeepReadonly<M.Position>;
export type Query = M.DeepReadonly<Q.Query>;
export type Answer<T extends Query> = M.DeepReadonly<Q.Answers[T["type"]]>;
export type WorkItem = M.DeepReadonly<Q.WorkItem>;
export type GateProjection = M.DeepReadonly<Q.GateProjection>;
export type { GateState, Phase } from "./query/index.js";
export type WriteResult = ResultWithState<State>;
