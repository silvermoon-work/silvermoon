export type Rev = number;
export type Uuid = string;
export type Cid = string;
export type RelPath = string;
export type Json =
  | null
  | boolean
  | number
  | string
  | readonly Json[]
  | { readonly [key: string]: Json };
export type DeepReadonly<T> = T extends object
  ? {
      readonly [K in keyof T]: K extends "params" ? T[K] : DeepReadonly<T[K]>;
    }
  : T;
export type Terminal = "completed" | "closed";
export type Status = "backlog" | "active" | Terminal;
export type Priority = "urgent" | "high" | "normal" | "low";
export type Workspace =
  | { mode: "none" }
  | { mode: "dir"; path: string }
  | { mode: "git-worktree"; path: string; baseRef?: string };
export type Resolution =
  | { kind: "resolved-in" | "duplicate-to"; refTaskId: string }
  | { kind: "wont-fix" | "obsolete" };
export type Position =
  { kind: "start" | "end" } | { kind: "before" | "after"; stageId: string };
export type Actor =
  | { kind: "assistant" | "check" | "runner" }
  | { kind: "worker"; role: string }
  | { kind: "user"; keyId: string };
export type Gate = { id: string } & (
  | { kind: "review"; reviewer: string; instructions?: string }
  | { kind: "check"; bundlePath: string; bundleDigest: string; params: Json }
  | {
      kind: "ledger";
      op: "task-terminal";
      taskId: string;
      acceptedStatuses: Terminal[];
    }
);
export type Review = (
  | { decision: "approve"; comment?: string; reason?: never }
  | { decision: "reject"; reason: string; comment?: never }
) &
  (
    | { via: "role" | "user-direct"; confirmation?: never }
    | { via: "user-proxy"; confirmation: string }
  );
export type Check =
  | { decision: "pass"; comment?: string; reason?: never }
  | { decision: "fail"; reason: string; comment?: never };
type Contract = { contractPath: string; contractDigest: string };
type TaskKey = { taskId: string };
type StageKey = TaskKey & { stageId: string };
type VoteKey = StageKey & { gateId: string; submissionId: Rev };
type Actions = {
  "squad.setName": { name: string };
  "squad.setDescription": { description: string };
  "bulletin.post": { text: string };
  "bulletin.remove": { bulletinId: string };
  "tag.create": { tagId: string };
  "tag.setDescription": { tagId: string; description: string };
  "tag.attach": { tagId: string } & TaskKey;
  "tag.detach": { tagId: string } & TaskKey;
  "tag.remove": { tagId: string };
  "task.create": TaskKey;
  "task.setTitle": TaskKey & { title: string };
  "task.setDescription": TaskKey & { description: string };
  "task.setPriority": TaskKey & { priority: Priority };
  "task.setWorkspace": TaskKey & Workspace;
  "task.activate": TaskKey;
  "task.deactivate": TaskKey & { reason: string };
  "task.close": TaskKey & { resolution: Resolution; reason: string };
  "task.raiseAndon": StageKey & { expectedTaskRev: Rev; reason: string };
  "task.resolveAndon": TaskKey & { expectedAndonRev: Rev; reason: string };
  "task.directive.post": TaskKey & { text: string };
  "task.stage.insert": StageKey &
    Contract & { proposer: string; position?: Position };
  "task.stage.remove": StageKey;
  "task.stage.setContract": StageKey & Contract;
  "task.stage.setProposer": StageKey & { proposer: string };
  "task.stage.addGate": StageKey & { gate: Gate };
  "task.stage.removeGate": StageKey & { gateId: string };
  "task.stage.reopen": StageKey & { reason: string };
  "task.submission.propose": StageKey & {
    artifactPath: string;
    artifactDigest: string;
    summary: string;
    expectedTaskRev: Rev;
  };
  "task.submission.review": VoteKey & Review;
  "task.submission.check": VoteKey & Check;
};
export type Action = {
  [K in keyof Actions]: { type: K } & Actions[K];
}[keyof Actions];
export type Envelope = { actor: Actor; expectedGeneration: string };
export type Write = Envelope & { action: Action };
export type Batch = Envelope & { actions: Action[] };
export type Message = { id: string; text: string; atRev: Rev };
export type Attestation = (Review | Check) & {
  gateId: string;
  actor: Actor;
  atRev: Rev;
};
export type Submission = {
  id: Rev;
  prevSubmissionId: Rev | null;
  artifactPath: string;
  artifactDigest: string;
  summary: string;
  status: "active" | "failed" | "superseded" | "consensual";
  attestations: Attestation[];
};
export type Stage = Contract & {
  id: string;
  proposer: string;
  gates: Gate[];
  submissions: Submission[];
  activeSubmissionId: Rev | null;
  consensusRev: Rev | null;
};
export type Task = {
  id: string;
  status: Status;
  title: string;
  description: string;
  priority: Priority;
  workspace: Workspace;
  rev: Rev;
  updatedAtRev: Rev;
  stages: Stage[];
  directives: Message[];
  andon: { atRev: Rev; taskRev: Rev; stageId: string; reason: string } | null;
  lastInvalidation: {
    atRev: Rev;
    type: Action["type"];
    stageId?: string;
    reason?: string;
  } | null;
  closure: { resolution: Resolution; reason: string; atRev: Rev } | null;
};
export type State = {
  squad: {
    name: string;
    description: string;
    generation: string;
    rev: Rev;
    rolledBackFrom?: { rootCid: string; generation: string; rev: Rev };
  };
  tasks: Task[];
  bulletins: Message[];
  tags: { id: string; description: string; taskIds: string[] }[];
};
export type Code =
  | "STALE"
  | "FORBIDDEN"
  | "INVALID_ID"
  | "INVALID_TEXT"
  | "INVALID_PATH"
  | "INVALID_VALUE"
  | "INVALID_ARTIFACT_PATH"
  | "REV_EXHAUSTED"
  | "NOT_FOUND"
  | "ALREADY_EXISTS"
  | "TERMINAL"
  | "NOT_ACTIVE"
  | "NOT_BACKLOG"
  | "TITLE_REQUIRED"
  | "STAGES_REQUIRED"
  | "LAST_STAGE"
  | "ANDON_ACTIVE"
  | "ANDON_NOT_FOUND"
  | "NOT_CURRENT_STAGE"
  | "SUBMISSION_ACTIVE"
  | "WRONG_GATE_KIND"
  | "ALREADY_ATTESTED"
  | "SELF_REFERENCE"
  | "LEDGER_CYCLE"
  | "UNSUPPORTED"
  | "INVALID_JSON"
  | "DUPLICATE_KEY"
  | "INVALID_SHAPE"
  | "INVALID_STATE";

export type Failure = {
  readonly ok: false;
  readonly code: Code;
  readonly index?: number;
  readonly path?: string;
};
export type Result<T> = { readonly ok: true; readonly value: T } | Failure;
export type WriteResult<S = State> =
  { readonly ok: true; readonly state: S } | Failure;

export function fail(code: Code, path?: string): Failure {
  return path === undefined ? { ok: false, code } : { ok: false, code, path };
}
