import { artifactPath, nonblank, positive, terminal } from "./rules.js";
import type { Attestation, Gate, State, Task } from "./types.js";

function matches(v: Attestation, gate: Gate): boolean {
  if (gate.kind === "check") return !("via" in v);
  if (gate.kind === "ledger" || !("via" in v)) return false;
  return gate.reviewer === "user"
    ? v.via === "user-proxy"
    : v.via === "role" &&
        v.actor.kind === "worker" &&
        v.actor.role === gate.reviewer;
}

function hasCycle(edges: Map<string, Set<string>>): boolean {
  const incoming = new Map(Array.from(edges.keys(), (id) => [id, 0]));
  for (const targets of edges.values())
    for (const target of targets)
      incoming.set(target, (incoming.get(target) ?? 0) + 1);
  const ready = Array.from(incoming)
    .filter(([, n]) => n === 0)
    .map(([id]) => id);
  for (const id of ready) {
    for (const next of edges.get(id) ?? []) {
      const count = (incoming.get(next) ?? 0) - 1;
      incoming.set(next, count);
      if (count === 0) ready.push(next);
    }
  }
  return ready.length !== edges.size;
}

export function validState(s: State): boolean {
  const { rev, generation, rolledBackFrom, name } = s.squad;
  if (name && !nonblank(name)) return false;
  if (
    rolledBackFrom &&
    (rolledBackFrom.generation === generation || rolledBackFrom.rev > rev)
  )
    return false;
  const tasks = new Map(s.tasks.map((t) => [t.id, t]));
  const unique = <T>(values: readonly T[]) =>
    new Set(values).size === values.length;
  if (
    tasks.size !== s.tasks.length ||
    !unique(s.tags.map((t) => t.id)) ||
    !unique(s.bulletins.map((b) => b.id))
  )
    return false;
  for (const b of s.bulletins)
    if (b.atRev > rev || b.id !== `bul-${b.atRev}`) return false;
  for (const tag of s.tags)
    if (!unique(tag.taskIds) || tag.taskIds.some((id) => !tasks.has(id)))
      return false;
  const submissions = new Set<number>();
  const edges = new Map<string, Set<string>>();
  function ledgerSatisfied(g: Extract<Gate, { kind: "ledger" }>): boolean {
    const target = tasks.get(g.taskId);
    return (
      !!target &&
      terminal(target.status) &&
      g.acceptedStatuses.includes(target.status)
    );
  }
  for (const t of s.tasks) {
    const targets = new Set<string>();
    edges.set(t.id, targets);
    if (!validTask(t, tasks, rev)) return false;
    const invalidation = t.lastInvalidation;
    const scope = invalidation?.stageId;
    const start =
      scope === undefined ? 0 : t.stages.findIndex((st) => st.id === scope);
    // A remove record names only the deleted stage; it cannot locate the surviving suffix.
    if (start < 0 && invalidation?.type !== "task.stage.remove") return false;
    let seenIncomplete = false;
    let lastConsensus = 0;
    for (const [i, st] of t.stages.entries()) {
      const affected =
        invalidation && start >= 0 && i >= start ? invalidation : null;
      const isCurrent = !seenIncomplete && st.consensusRev === null;
      if (st.consensusRev === null) seenIncomplete = true;
      else {
        if (
          seenIncomplete ||
          st.consensusRev > t.updatedAtRev ||
          st.consensusRev <= lastConsensus ||
          (t.andon && st.consensusRev >= t.andon.atRev)
        )
          return false;
        lastConsensus = st.consensusRev;
      }
      const gates = new Map(st.gates.map((g) => [g.id, g]));
      if (gates.size !== st.gates.length) return false;
      for (const g of st.gates)
        if (g.kind === "ledger") {
          if (!tasks.has(g.taskId) || g.taskId === t.id) return false;
          if (!terminal(t.status)) targets.add(g.taskId);
        }
      let prev: number | null = null;
      let prevEnd = 0;
      let hasConsensus = false;
      let hasLive = false;
      for (const sub of st.submissions) {
        if (
          submissions.has(sub.id) ||
          sub.id > t.rev ||
          sub.prevSubmissionId !== prev ||
          sub.id <= prevEnd ||
          sub.id === invalidation?.atRev ||
          sub.artifactPath !== artifactPath(t.id, st.id, sub.id)
        )
          return false;
        submissions.add(sub.id);
        prev = sub.id;
        const votes = new Map<string, Attestation>();
        let last = sub.id;
        let negative = false;
        const currentEvidence =
          sub.status === "active" || sub.status === "consensual";
        for (const v of sub.attestations) {
          if (
            negative ||
            v.atRev <= last ||
            v.atRev > t.updatedAtRev ||
            v.atRev === invalidation?.atRev ||
            votes.has(v.gateId)
          )
            return false;
          if (
            "via" in v
              ? v.via === "role"
                ? v.actor.kind !== "worker" || v.actor.role === "user"
                : v.via !== "user-proxy" || v.actor.kind !== "assistant"
              : v.actor.kind !== "check"
          )
            return false;
          const gate = gates.get(v.gateId);
          if (currentEvidence && gate && !matches(v, gate)) return false;
          votes.set(v.gateId, v);
          last = v.atRev;
          negative = !positive(v);
        }
        prevEnd = last;
        if (t.andon && last >= t.andon.atRev) return false;
        if (affected && sub.id < affected.atRev) {
          if (last >= affected.atRev || sub.status === "active") return false;
          if (
            sub.status === "consensual" &&
            (scope !== undefined ||
              (st.consensusRev !== null && st.consensusRev >= affected.atRev))
          )
            return false;
        }
        if (
          negative !== (sub.status === "failed") ||
          (negative && last > t.rev)
        )
          return false;
        if (currentEvidence) {
          if (sub !== st.submissions.at(-1)) return false;
          const allGreen = st.gates.every((g) =>
            g.kind === "ledger" ? ledgerSatisfied(g) : votes.has(g.id),
          );
          if (sub.status === "active") {
            if (
              t.status !== "active" ||
              !isCurrent ||
              sub.id !== st.activeSubmissionId ||
              (t.andon &&
                (st.id !== t.andon.stageId || sub.id > t.andon.taskRev)) ||
              (!t.andon && allGreen)
            )
              return false;
            hasLive = true;
          } else {
            if (st.consensusRev === null || last > st.consensusRev || !allGreen)
              return false;
            hasConsensus = true;
          }
        }
      }
      if (
        hasConsensus !== (st.consensusRev !== null) ||
        hasLive !== (st.activeSubmissionId !== null)
      )
        return false;
    }
    if (t.status === "completed" && seenIncomplete) return false;
    if (t.status === "active" && !t.andon && !seenIncomplete) return false;
  }
  return !hasCycle(edges);
}

function validTask(t: Task, tasks: Map<string, Task>, rev: number): boolean {
  if (t.rev > t.updatedAtRev || t.updatedAtRev > rev) return false;
  if (
    (t.title && !nonblank(t.title)) ||
    ((t.status === "active" || t.status === "completed") &&
      (!t.title || !t.stages.length))
  )
    return false;
  if (new Set(t.stages.map((st) => st.id)).size !== t.stages.length)
    return false;
  if ((t.status === "closed") !== (t.closure !== null)) return false;
  if (t.closure) {
    if (t.closure.atRev !== t.updatedAtRev || t.closure.atRev <= t.rev)
      return false;
    const r = t.closure.resolution;
    if ("refTaskId" in r && (r.refTaskId === t.id || !tasks.has(r.refTaskId)))
      return false;
  }
  if (t.lastInvalidation && t.lastInvalidation.atRev > t.rev) return false;
  if (
    t.andon &&
    (terminal(t.status) ||
      t.andon.taskRev >= t.andon.atRev ||
      t.andon.atRev > t.rev ||
      !t.stages.some((st) => st.id === t.andon?.stageId))
  )
    return false;
  let prev = 0;
  for (const d of t.directives) {
    if (d.atRev <= prev || d.atRev > t.rev || d.id !== `dir-${d.atRev}`)
      return false;
    prev = d.atRev;
  }
  return true;
}
