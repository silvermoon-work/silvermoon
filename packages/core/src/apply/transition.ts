import type {
  Action,
  Actor,
  Envelope,
  Rev,
  State,
  Task,
} from "../model/types.js";
import {
  artifactPath,
  current,
  live,
  nonblank,
  reaches,
  settle,
  terminal,
} from "../model/rules.js";
import { fail, type Failure } from "../model/types.js";
import { actionInput } from "../codec/schema.js";
function invalidate(
  t: Task,
  a: Action,
  rev: Rev,
  start: number,
  full = false,
  clearAffectedAndon = false,
) {
  const stages = t.stages.slice(start);
  for (const st of stages) {
    const sub = live(st);
    if (sub) sub.status = "superseded";
    st.activeSubmissionId = null;
    if (full && st.consensusRev !== null) {
      const accepted = st.submissions.find((s) => s.status === "consensual");
      if (accepted) accepted.status = "superseded";
      st.consensusRev = null;
    }
  }
  if (
    clearAffectedAndon &&
    t.andon &&
    stages.some((st) => st.id === t.andon?.stageId)
  )
    t.andon = null;
  t.rev = rev;
  t.lastInvalidation = {
    atRev: rev,
    type: a.type,
    ...("stageId" in a ? { stageId: a.stageId } : {}),
    ...("reason" in a ? { reason: a.reason } : {}),
  };
}
function allowed(a: Action, actor: Actor) {
  switch (a.type) {
    case "tag.attach":
    case "task.create":
    case "task.setTitle":
    case "task.setDescription":
      return actor.kind === "assistant" || actor.kind === "worker";
    case "task.raiseAndon":
      return actor.kind === "worker" || actor.kind === "runner";
    case "task.submission.propose":
      return actor.kind === "worker";
    case "task.submission.review":
      return a.via === "role"
        ? actor.kind === "worker"
        : a.via === "user-proxy"
          ? actor.kind === "assistant"
          : actor.kind === "user";
    case "task.submission.check":
      return actor.kind === "check";
    default:
      return actor.kind === "assistant";
  }
}
export function step(
  state: State,
  e: Envelope,
  input: unknown,
  path: string,
  perform: boolean,
): Failure | undefined {
  const parsed = actionInput(input, path);
  if (!parsed.ok) return parsed;
  const a = parsed.value.data;
  if (!allowed(a, e.actor)) return fail("FORBIDDEN");
  if (a.type === "task.submission.review" && a.via === "user-direct")
    return fail("UNSUPPORTED");
  const invalid = parsed.value.validate();
  if (invalid) return invalid;
  const rev = state.squad.rev + 1;
  if (!Number.isSafeInteger(rev)) return fail("REV_EXHAUSTED");
  const t =
    "taskId" in a ? state.tasks.find((t) => t.id === a.taskId) : undefined;
  const tag =
    "tagId" in a ? state.tags.find((t) => t.id === a.tagId) : undefined;
  if (a.type === "task.create" && t) return fail("ALREADY_EXISTS");
  if ("taskId" in a && a.type !== "task.create" && !t) return fail("NOT_FOUND");
  if (t && a.type.startsWith("task.") && terminal(t.status))
    return fail("TERMINAL");
  const idx =
    t && "stageId" in a ? t.stages.findIndex((s) => s.id === a.stageId) : -1;
  const st = t?.stages[idx];
  if ("stageId" in a && a.type !== "task.stage.insert" && !st)
    return fail("NOT_FOUND");
  let derive = false;
  switch (a.type) {
    case "squad.setName":
      if (!perform) return;
      state.squad.name = a.name;
      break;
    case "squad.setDescription":
      if (!perform) return;
      state.squad.description = a.description;
      break;
    case "bulletin.post":
      if (!perform) return;
      state.bulletins.push({ id: `bul-${rev}`, atRev: rev, text: a.text });
      break;
    case "bulletin.remove": {
      const i = state.bulletins.findIndex((b) => b.id === a.bulletinId);
      if (i < 0) return fail("NOT_FOUND");
      if (!perform) return;
      state.bulletins.splice(i, 1);
      break;
    }
    case "tag.create":
      if (tag) return fail("ALREADY_EXISTS");
      if (!perform) return;
      state.tags.push({ id: a.tagId, description: "", taskIds: [] });
      break;
    case "tag.setDescription":
    case "tag.attach":
    case "tag.detach":
    case "tag.remove":
      if (!tag) return fail("NOT_FOUND");
      if (!perform) return;
      if (a.type === "tag.setDescription") tag.description = a.description;
      if (a.type === "tag.attach" && !tag.taskIds.includes(a.taskId))
        tag.taskIds.push(a.taskId);
      if (a.type === "tag.detach")
        tag.taskIds = tag.taskIds.filter((id) => id !== a.taskId);
      if (a.type === "tag.remove")
        state.tags = state.tags.filter((x) => x !== tag);
      break;
    case "task.create":
      if (!perform) return;
      state.tasks.push({
        id: a.taskId,
        status: "backlog",
        title: "",
        description: "",
        priority: "normal",
        workspace: { mode: "none" },
        rev,
        updatedAtRev: rev,
        stages: [],
        directives: [],
        andon: null,
        lastInvalidation: null,
        closure: null,
      });
      break;
    case "task.setTitle":
      if (!perform) return;
      t!.title = a.title;
      break;
    case "task.setPriority":
      if (!perform) return;
      t!.priority = a.priority;
      break;
    case "task.setDescription":
      if (!perform) return;
      t!.description = a.description;
      invalidate(t!, a, rev, 0);
      break;
    case "task.setWorkspace": {
      if (!perform) return;
      t!.workspace =
        a.mode === "none"
          ? { mode: a.mode }
          : a.mode === "dir"
            ? { mode: a.mode, path: a.path }
            : {
                mode: a.mode,
                path: a.path,
                ...(a.baseRef !== undefined ? { baseRef: a.baseRef } : {}),
              };
      invalidate(t!, a, rev, 0);
      break;
    }
    case "task.activate":
      if (t!.status !== "backlog") return fail("NOT_BACKLOG");
      if (!nonblank(t!.title)) return fail("TITLE_REQUIRED");
      if (!t!.stages.length) return fail("STAGES_REQUIRED");
      if (!perform) return;
      t!.status = "active";
      derive = true;
      break;
    case "task.deactivate":
      if (t!.status !== "active") return fail("NOT_ACTIVE");
      if (!perform) return;
      t!.status = "backlog";
      invalidate(t!, a, rev, 0);
      break;
    case "task.close":
      if ("refTaskId" in a.resolution) {
        const target = a.resolution.refTaskId;
        if (target === a.taskId) return fail("SELF_REFERENCE");
        if (!state.tasks.some((x) => x.id === target)) return fail("NOT_FOUND");
      }
      if (!perform) return;
      for (const s of t!.stages) {
        const sub = live(s);
        if (sub) sub.status = "superseded";
        s.activeSubmissionId = null;
      }
      t!.status = "closed";
      t!.andon = null;
      t!.closure = { resolution: a.resolution, reason: a.reason, atRev: rev };
      derive = true;
      break;
    case "task.raiseAndon":
      if (t!.status !== "active") return fail("NOT_ACTIVE");
      if (t!.rev !== a.expectedTaskRev) return fail("STALE");
      if (t!.andon) return fail("ANDON_ACTIVE");
      if (st !== current(t!)) return fail("NOT_CURRENT_STAGE");
      if (!perform) return;
      t!.andon = {
        atRev: rev,
        taskRev: a.expectedTaskRev,
        stageId: a.stageId,
        reason: a.reason,
      };
      t!.rev = rev;
      break;
    case "task.resolveAndon":
      if (!t!.andon) return fail("ANDON_NOT_FOUND");
      if (t!.andon.atRev !== a.expectedAndonRev) return fail("STALE");
      if (!perform) return;
      t!.andon = null;
      invalidate(t!, a, rev, 0);
      derive = true;
      break;
    case "task.directive.post":
      if (!perform) return;
      t!.directives.push({ id: `dir-${rev}`, atRev: rev, text: a.text });
      invalidate(t!, a, rev, 0);
      break;
    case "task.stage.insert": {
      if (st) return fail("ALREADY_EXISTS");
      const pos = a.position ?? { kind: "end" };
      let start = pos.kind === "start" ? 0 : t!.stages.length;
      if ("stageId" in pos) {
        const anchor = t!.stages.findIndex((x) => x.id === pos.stageId);
        if (anchor < 0) return fail("NOT_FOUND");
        start = anchor + (pos.kind === "after" ? 1 : 0);
      }
      if (!perform) return;
      invalidate(t!, a, rev, start, true, true);
      t!.stages.splice(start, 0, {
        id: a.stageId,
        proposer: a.proposer,
        contractPath: a.contractPath,
        contractDigest: a.contractDigest,
        gates: [],
        submissions: [],
        activeSubmissionId: null,
        consensusRev: null,
      });
      break;
    }
    case "task.stage.remove":
      if (t!.status === "active" && t!.stages.length === 1)
        return fail("LAST_STAGE");
      if (!perform) return;
      if (t!.andon?.stageId === a.stageId) t!.andon = null;
      t!.stages.splice(idx, 1);
      invalidate(t!, a, rev, idx, true);
      derive = true;
      break;
    case "task.stage.setContract":
      if (!perform) return;
      st!.contractPath = a.contractPath;
      st!.contractDigest = a.contractDigest;
      invalidate(t!, a, rev, idx, true);
      break;
    case "task.stage.setProposer":
      if (!perform) return;
      st!.proposer = a.proposer;
      invalidate(t!, a, rev, idx, true);
      break;
    case "task.stage.addGate":
      if (st!.gates.some((g) => g.id === a.gate.id))
        return fail("ALREADY_EXISTS");
      if (a.gate.kind === "ledger") {
        const target = a.gate.taskId;
        if (!state.tasks.some((x) => x.id === target)) return fail("NOT_FOUND");
        if (reaches(state, target, a.taskId)) return fail("LEDGER_CYCLE");
      }
      if (!perform) return;
      st!.gates.push(a.gate);
      invalidate(t!, a, rev, idx, true);
      break;
    case "task.stage.removeGate": {
      const i = st!.gates.findIndex((g) => g.id === a.gateId);
      if (i < 0) return fail("NOT_FOUND");
      if (!perform) return;
      st!.gates.splice(i, 1);
      derive = true;
      break;
    }
    case "task.stage.reopen":
      if (!perform) return;
      invalidate(t!, a, rev, idx, true, true);
      break;
    case "task.submission.propose":
    case "task.submission.review":
    case "task.submission.check": {
      if (t!.status !== "active") return fail("NOT_ACTIVE");
      if (t!.andon) return fail("ANDON_ACTIVE");
      if (a.type === "task.submission.propose") {
        if (e.actor.kind !== "worker" || e.actor.role !== st!.proposer)
          return fail("FORBIDDEN");
        if (t!.rev !== a.expectedTaskRev) return fail("STALE");
        if (st !== current(t!)) return fail("NOT_CURRENT_STAGE");
        if (st!.activeSubmissionId !== null) return fail("SUBMISSION_ACTIVE");
        if (a.artifactPath !== artifactPath(a.taskId, a.stageId, rev))
          return fail("INVALID_ARTIFACT_PATH");
        if (!perform) return;
        st!.submissions.push({
          id: rev,
          prevSubmissionId: st!.submissions.at(-1)?.id ?? null,
          artifactPath: a.artifactPath,
          artifactDigest: a.artifactDigest,
          summary: a.summary,
          status: "active",
          attestations: [],
        });
        st!.activeSubmissionId = rev;
        t!.rev = rev;
        derive = true;
      } else {
        const sub = live(st!);
        if (!sub || sub.id !== a.submissionId) return fail("STALE");
        if (st !== current(t!)) return fail("NOT_CURRENT_STAGE");
        const g = st!.gates.find((g) => g.id === a.gateId);
        if (!g) return fail("NOT_FOUND");
        if (a.type === "task.submission.review") {
          if (g.kind !== "review") return fail("WRONG_GATE_KIND");
          if (
            a.via === "role"
              ? e.actor.kind !== "worker" ||
                e.actor.role !== g.reviewer ||
                g.reviewer === "user"
              : g.reviewer !== "user"
          )
            return fail("FORBIDDEN");
        } else if (g.kind !== "check") return fail("WRONG_GATE_KIND");
        if (sub.attestations.some((v) => v.gateId === a.gateId))
          return fail("ALREADY_ATTESTED");
        if (!perform) return;
        const vote = { ...a, atRev: rev, actor: e.actor };
        const { type, taskId, stageId, submissionId, ...attestation } = vote;
        void [type, taskId, stageId, submissionId];
        sub.attestations.push(attestation);
        if (a.decision === "reject" || a.decision === "fail") {
          sub.status = "failed";
          st!.activeSubmissionId = null;
          t!.rev = rev;
        } else derive = true;
      }
      break;
    }
    default:
      a satisfies never;
  }
  if (t && a.type.startsWith("task.")) t.updatedAtRev = rev;
  state.squad.rev = rev;
  if (derive) settle(state, rev);
  return undefined;
}
