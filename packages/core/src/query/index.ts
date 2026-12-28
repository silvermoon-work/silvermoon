import { evaluate } from "../apply/index.js";
import { checkedState } from "../codec/index.js";
import { querySchema, validated } from "../codec/schema.js";
import { fail, type Result } from "../model/types.js";
import {
  current,
  gateState,
  live,
  positive,
  ready,
  taskIndex,
  voteIndex,
} from "../model/rules.js";
import type {
  DeepReadonly,
  Gate,
  Stage,
  State,
  Submission,
  Task,
  Write,
} from "../model/types.js";

function phase(stage: Stage, selected: Stage | undefined): StagePhase {
  return {
    stageId: stage.id,
    phase:
      stage.consensusRev !== null
        ? "consensual"
        : stage === selected
          ? "current"
          : "waiting",
    consensusRev: stage.consensusRev,
    activeSubmissionId: stage.activeSubmissionId,
  };
}
function gatesFor(state: State, stage: Stage): GateProjection[] {
  const sub =
    live(stage) ?? stage.submissions.find((s) => s.status === "consensual");
  const tasks = taskIndex(state);
  const votes = voteIndex(sub);
  return stage.gates.map((gate) => {
    const result = gateState(tasks, gate, votes);
    return {
      gate,
      id: gate.id,
      state: result,
      needUser:
        gate.kind !== "ledger"
          ? null
          : result === "unsatisfiable"
            ? "dependency-unsatisfiable"
            : tasks.get(gate.taskId)?.status === "backlog"
              ? "dependency-awaiting-activation"
              : null,
    };
  });
}
function work(
  state: State,
  task: Task,
  stage: Stage | undefined,
  gates: GateProjection[],
): WorkItem[] {
  if (!stage || !ready(task) || state.squad.rev === Number.MAX_SAFE_INTEGER)
    return [];
  const stageId = stage.id;
  const submissionId = stage.activeSubmissionId;
  if (submissionId === null)
    return [
      {
        type: "task.submission.propose",
        stageId,
        proposer: stage.proposer,
        expectedTaskRev: task.rev,
      },
    ];
  const actions: WorkItem[] = [];
  for (const { id: gateId, state: status, gate } of gates) {
    if (status !== "pending") continue;
    if (gate.kind === "review")
      actions.push({
        type: "task.submission.review",
        stageId,
        submissionId,
        gateId,
        reviewer: gate.reviewer,
        via: gate.reviewer === "user" ? "user-proxy" : "role",
      });
    else if (gate.kind === "check")
      actions.push({
        type: "task.submission.check",
        stageId,
        submissionId,
        gateId,
      });
  }
  return actions;
}

export function query<Q extends DeepReadonly<Query>>(
  snapshot: DeepReadonly<State>,
  q: Q,
): Result<DeepReadonly<Answers[Q["type"]]>>;
export function query(
  snapshot: DeepReadonly<State>,
  q: DeepReadonly<Query>,
): Result<DeepReadonly<Answers[Query["type"]]>> {
  const checked = checkedState(snapshot);
  if (!checked.ok) return checked;
  const state = checked.value;
  const parsed = validated<Query>(q, querySchema(false));
  if (!parsed.ok) return parsed;
  const request = parsed.value;
  if (request.type === "canApply") {
    const error = evaluate(state, request.request, false);
    return error
      ? error.path === undefined
        ? error
        : { ...error, path: `/request${error.path}` }
      : { ok: true, value: { allowed: true } };
  }
  const task = state.tasks.find((t) => t.id === request.taskId);
  if (!task) return fail("NOT_FOUND");
  const selected = current(task);
  if (request.type === "task") {
    const gates = selected ? gatesFor(state, selected) : [];
    const actions = work(state, task, selected, gates);
    return {
      ok: true,
      value: {
        taskId: task.id,
        status: task.status,
        generation: state.squad.generation,
        rev: state.squad.rev,
        taskRev: task.rev,
        stageId: selected?.id ?? null,
        submissionId: selected?.activeSubmissionId ?? null,
        andon: task.andon,
        canPropose: actions[0]?.type === "task.submission.propose",
        gates,
        stages: task.stages.map((st) => phase(st, selected)),
        actions,
      },
    };
  }
  const stage = task.stages.find((s) => s.id === request.stageId);
  if (!stage) return fail("NOT_FOUND");
  if (request.type === "stage") {
    const gates = gatesFor(state, stage);
    return {
      ok: true,
      value: {
        taskId: task.id,
        ...phase(stage, selected),
        gates,
        pendingGateIds: gates
          .filter((g) => g.state === "pending")
          .map((g) => g.id),
        actions: stage === selected ? work(state, task, stage, gates) : [],
      },
    };
  }
  const submission = stage.submissions.find(
    (s) => s.id === request.submissionId,
  );
  if (!submission) return fail("NOT_FOUND");
  return {
    ok: true,
    value: {
      taskId: task.id,
      stageId: stage.id,
      submission,
      results: submission.attestations.map((v) => ({
        gateId: v.gateId,
        state: positive(v) ? "satisfied" : "failed",
      })),
    },
  };
}

export type Query =
  | { type: "task"; taskId: string }
  | { type: "stage"; taskId: string; stageId: string }
  | {
      type: "submission";
      taskId: string;
      stageId: string;
      submissionId: number;
    }
  | { type: "canApply"; request: Write };
export type Phase = "current" | "waiting" | "consensual";
export type GateState = "pending" | "satisfied" | "unsatisfiable" | "failed";
export type GateProjection = {
  gate: Gate;
  id: string;
  state: GateState;
  needUser:
    "dependency-awaiting-activation" | "dependency-unsatisfiable" | null;
};
export type WorkItem =
  | {
      type: "task.submission.propose";
      stageId: string;
      proposer: string;
      expectedTaskRev: number;
    }
  | {
      type: "task.submission.review";
      stageId: string;
      submissionId: number;
      gateId: string;
      reviewer: string;
      via: "user-proxy" | "role";
    }
  | {
      type: "task.submission.check";
      stageId: string;
      submissionId: number;
      gateId: string;
    };
export type StagePhase = {
  stageId: string;
  phase: Phase;
  consensusRev: Stage["consensusRev"];
  activeSubmissionId: Stage["activeSubmissionId"];
};
export type Answers = {
  task: {
    taskId: string;
    status: Task["status"];
    generation: string;
    rev: number;
    taskRev: number;
    stageId: string | null;
    submissionId: number | null;
    andon: Task["andon"];
    canPropose: boolean;
    gates: GateProjection[];
    stages: StagePhase[];
    actions: WorkItem[];
  };
  stage: StagePhase & {
    taskId: string;
    gates: GateProjection[];
    pendingGateIds: string[];
    actions: WorkItem[];
  };
  submission: {
    taskId: string;
    stageId: string;
    submission: Submission;
    results: { gateId: string; state: "satisfied" | "failed" }[];
  };
  canApply: { allowed: true };
};
