import type {
  Action,
  Attestation,
  Gate,
  Rev,
  Stage,
  State,
  Status,
  Submission,
  Task,
  Terminal,
} from "./types.js";
export const terminal = (status: Status): status is Terminal =>
  status === "completed" || status === "closed";
export const current = (t: Task) =>
  t.stages.find((s) => s.consensusRev === null);
export const ready = (t: Task) =>
  t.status === "active" && !t.andon && t.stages.length > 0;
export const nonblank = (s: string) =>
  typeof s === "string" && s.trim().length > 0;
const device = /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i;
export const validId = (s: string) =>
  /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/.test(s) && !device.test(s);
export const validUuid = (s: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
    s,
  );
export const validCid = (s: string) =>
  /^(?:bafybei|bafkrei)[a-h][a-z2-7]{50}[aeimquy4]$/.test(s);
const bareCid = (s: string) =>
  validCid(s) ||
  (s.startsWith("B") && s === s.toUpperCase() && validCid(s.toLowerCase())) ||
  /^Qm[1-9A-HJ-NP-Za-km-z]{44}$/.test(s);
export const validPath = (s: string, submissionDirectories = false) =>
  !bareCid(s) &&
  s.split("/").every(
    (p, i) =>
      p !== "" &&
      p !== "." &&
      p !== ".." &&
      // eslint-disable-next-line no-control-regex -- Relative paths must exclude all C0 characters.
      !/[\x00-\x1f\\:<>"|?*]|[ .]$/.test(p) &&
      !device.test(p) &&
      ((submissionDirectories && (i === 1 || i === 3)) ||
        !/^(?:squad\.json|task\.json|\.bundle.*\.yaml)$/i.test(p)),
  );
export function validArtifactPath(
  a: Pick<
    Extract<Action, { type: "task.submission.propose" }>,
    "artifactPath" | "taskId" | "stageId"
  >,
) {
  const [tasks, task, stages, stage, sub = "", ...tail] =
    a.artifactPath.split("/");
  const submissionDirectories =
    tasks === "tasks" &&
    task === a.taskId &&
    stages === "stages" &&
    stage === a.stageId &&
    /^sub-[1-9][0-9]*$/.test(sub) &&
    tail.length === 0;
  return validPath(a.artifactPath, submissionDirectories);
}
export const artifactPath = (taskId: string, stageId: string, rev: Rev) =>
  `tasks/${taskId}/stages/${stageId}/sub-${rev}`;
export const live = (st: Stage) =>
  st.submissions.find(
    (s) => s.id === st.activeSubmissionId && s.status === "active",
  );
export const positive = (v: Attestation) =>
  v.decision === "approve" || v.decision === "pass";
export function taskIndex(state: State) {
  return new Map(state.tasks.map((task) => [task.id, task]));
}
export function voteIndex(sub?: Submission) {
  return new Map(sub?.attestations.map((v) => [v.gateId, v]));
}
export function gateState(
  tasks: ReadonlyMap<string, Task>,
  gate: Gate,
  votes: ReadonlyMap<string, Attestation>,
) {
  if (gate.kind === "ledger") {
    const target = tasks.get(gate.taskId);
    if (!target || !terminal(target.status)) return "pending";
    return gate.acceptedStatuses.includes(target.status)
      ? "satisfied"
      : "unsatisfiable";
  }
  const vote = votes.get(gate.id);
  return !vote ? "pending" : positive(vote) ? "satisfied" : "failed";
}
export function settle(state: State, rev: Rev) {
  const indexed = taskIndex(state);
  const tasks = state.tasks
    .slice()
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  let changed: boolean;
  do {
    changed = false;
    for (const t of tasks) {
      if (!ready(t)) continue;
      const st = current(t);
      if (st) {
        const sub = live(st);
        if (!sub) continue;
        const votes = voteIndex(sub);
        if (
          !st.gates.every((g) => gateState(indexed, g, votes) === "satisfied")
        )
          continue;
        st.consensusRev = rev;
        st.activeSubmissionId = null;
        sub.status = "consensual";
        t.updatedAtRev = rev;
        changed = true;
      }
      if (!current(t)) {
        t.status = "completed";
        t.updatedAtRev = rev;
        changed = true;
      }
    }
  } while (changed);
}
// 已终态任务没有出边等待；其他任务保留结构边，含将来的阶段。
export function reaches(state: State, start: string, target: string): boolean {
  const tasks = taskIndex(state);
  const seen = new Set<string>();
  const pending = [start];
  while (pending.length) {
    const id = pending.pop()!;
    if (id === target) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    const t = tasks.get(id);
    if (t && !terminal(t.status))
      for (const st of t.stages)
        for (const gate of st.gates) {
          if (gate.kind === "ledger") pending.push(gate.taskId);
        }
  }
  return false;
}
