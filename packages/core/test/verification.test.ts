import assert from "node:assert/strict";
import fc from "fast-check";
import {
  apply as write,
  applyBatch as writeBatch,
  initial as createState,
  query as read,
} from "@silvermoon-work/core";
import type {
  Action,
  Actor,
  Code,
  Envelope,
  Gate,
  Stage,
  State,
  Task,
  Terminal,
} from "@silvermoon-work/core";

const cid = "bafybeiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const terminal = (status: Task["status"]): status is Terminal =>
  status === "completed" || status === "closed";
const current = (t: Task) => t.stages.find((s) => s.consensusRev === null);
function initial(generation: string) {
  const r = createState(generation);
  assert(r.ok);
  return r.value;
}
function apply(s: State, e: Envelope, action: Action) {
  const request = { ...e, action };
  const r = write(s, request);
  const prediction = read(s, { type: "canApply", request });
  assert.deepEqual(
    prediction.ok ? true : prediction.code,
    r.ok ? true : r.code,
  );
  return r;
}
function applyBatch(s: State, e: Envelope, actions: readonly Action[]) {
  return writeBatch(s, { ...e, actions });
}
function query(s: State, taskId: string) {
  const r = read(s, { type: "task", taskId });
  return r.ok ? { ok: true as const, ...r.value } : r;
}
function gateState(s: State, gate: Gate) {
  for (const t of s.tasks)
    for (const stage of t.stages) {
      if (
        !stage.gates.includes(gate) &&
        !stage.gates.some((g) => g.id === gate.id && g.kind === gate.kind)
      )
        continue;
      const r = read(s, { type: "stage", taskId: t.id, stageId: stage.id });
      assert(r.ok);
      return r.value.gates.find((g) => g.id === gate.id)?.state;
    }
  assert.fail("Gate missing from fixture");
}
function restoreSnapshot(
  old: State,
  rootCid: string,
  generation: string,
): State {
  return {
    ...old,
    squad: {
      ...old.squad,
      generation,
      rolledBackFrom: {
        rootCid,
        generation: old.squad.generation,
        rev: old.squad.rev,
      },
    },
  };
}

const g0 = "00000000-0000-4000-8000-000000000001";
const g1 = "00000000-0000-4000-8000-000000000002";
const assistant = { kind: "assistant" } as const;
const worker = (role: string): Actor => ({ kind: "worker", role });
const envelope = (s: State, actor: Actor = assistant): Envelope => ({
  actor,
  expectedGeneration: s.squad.generation,
});
const contract = {
  contractPath: "assets/contracts/spec.md",
  contractDigest: cid,
};
const insert = (
  taskId: string,
  stageId = "s",
): Extract<Action, { type: "task.stage.insert" }> => ({
  type: "task.stage.insert",
  taskId,
  stageId,
  proposer: "dev",
  ...contract,
});
const add = (taskId: string, gate: Gate, stageId = "s"): Action => ({
  type: "task.stage.addGate",
  taskId,
  stageId,
  gate,
});
const review = (id: string, reviewer = id): Gate => ({
  kind: "review",
  id,
  reviewer,
});
const check: Gate = {
  kind: "check",
  id: "ci",
  bundlePath: "assets/checks/ci",
  bundleDigest: cid,
  params: {},
};
const ledger = (
  taskId: string,
  acceptedStatuses: ("completed" | "closed")[],
  id = "dep",
): Gate => ({
  kind: "ledger",
  id,
  taskId,
  op: "task-terminal",
  acceptedStatuses,
});
const task = (s: State, id: string) => s.tasks.find((t) => t.id === id)!;
const freeze = (x: unknown) => {
  if (typeof x === "object" && x !== null && !Object.isFrozen(x)) {
    for (const v of Object.values(x)) freeze(v);
    Object.freeze(x);
  }
};
const accept = (r: ReturnType<typeof apply>) => {
  if (!r.ok) assert.fail(JSON.stringify(r));
  return r.state;
};
function reject(r: ReturnType<typeof apply>, code: Code, index?: number) {
  assert(!r.ok);
  const expected = {
    ok: false,
    code,
    ...(index === undefined ? {} : { index }),
  };
  const { path, ...observed } = r;
  assert.deepEqual(observed, expected, path ?? "");
  directedRejections.add(code);
}
const seenAccept = new Set<Action["type"]>();
const seenReject = new Set<Code>();
const directedRejections = new Set<Code>();
function take(s: State, a: Action, actor?: Actor) {
  const request = { ...envelope(s, actor), action: a };
  assert.deepEqual(read(s, { type: "canApply", request }), {
    ok: true,
    value: { allowed: true },
  });
  const after = accept(write(s, request));
  seenAccept.add(a.type);
  edge(s, after, a);
  return after;
}
const proposal = (
  s: State,
  taskId: string,
  stageId = "s",
  advance = 1,
): Action => ({
  type: "task.submission.propose",
  taskId,
  stageId,
  expectedTaskRev: task(s, taskId).rev,
  artifactPath: `tasks/${taskId}/stages/${stageId}/sub-${s.squad.rev + advance}`,
  artifactDigest: cid,
  summary: "证据",
});
const vote = (
  taskId: string,
  submissionId: number,
  gateId: string,
  stageId = "s",
) =>
  ({
    type: "task.submission.review",
    taskId,
    stageId,
    submissionId,
    gateId,
    via: "role",
    decision: "approve",
  }) as const;
function setup(ids: string[], stages = ["s"]) {
  let s = initial(g0);
  for (const taskId of ids) {
    s = take(s, { type: "task.create", taskId });
    s = take(s, { type: "task.setTitle", taskId, title: taskId });
    for (const stageId of stages) s = take(s, insert(taskId, stageId));
  }
  return s;
}
const activate = (s: State, taskId: string) =>
  take(s, { type: "task.activate", taskId });
const propose = (s: State, taskId: string, stageId = "s") =>
  take(s, proposal(s, taskId, stageId), worker("dev"));
const close = (taskId: string): Action => ({
  type: "task.close",
  taskId,
  resolution: { kind: "obsolete" },
  reason: "关闭",
});

// 独立检查采用集合、传递闭包及直接布尔判定，不调用裁决函数。
function invariant(s: State) {
  const r = s.squad.rev;
  assert(Number.isSafeInteger(r) && r >= 0);
  assert.match(
    s.squad.generation,
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/,
  );
  const between = (x: number) => {
    assert(Number.isSafeInteger(x) && x >= 1 && x <= r);
  };
  const unique = <T>(xs: readonly T[]) => {
    assert.equal(new Set(xs).size, xs.length);
  };
  const ids = (xs: readonly { id: string }[]) => {
    unique(xs.map((x) => x.id));
    for (const { id } of xs) {
      assert.match(id, /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/);
      assert(!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/.test(id));
    }
  };
  ids(s.tasks);
  ids(s.tags);
  ids(s.bulletins);
  for (const b of s.bulletins) {
    between(b.atRev);
    assert.equal(b.id, `bul-${b.atRev}`);
  }
  for (const tag of s.tags) {
    unique(tag.taskIds);
    for (const id of tag.taskIds) assert(s.tasks.some((t) => t.id === id));
  }
  const submissions: number[] = [];
  const edges = new Map<string, Set<string>>();
  for (const t of s.tasks) {
    between(t.rev);
    between(t.updatedAtRev);
    assert(t.rev <= t.updatedAtRev);
    ids(t.stages);
    ids(t.directives);
    if (t.status === "active" || t.status === "completed")
      assert(t.title.trim() && t.stages.length);
    assert.equal(t.status === "closed", t.closure !== null);
    if (t.closure) between(t.closure.atRev);
    if (t.lastInvalidation) between(t.lastInvalidation.atRev);
    if (t.andon) {
      assert(!terminal(t.status));
      between(t.andon.atRev);
      assert(t.andon.taskRev < t.andon.atRev && t.andon.atRev <= t.rev);
      assert(
        t.stages.some((st) => st.id === t.andon!.stageId),
        "安灯锚点必须仍存在",
      );
    }
    let incomplete = false;
    let prevDirective = 0;
    for (const d of t.directives) {
      between(d.atRev);
      assert(d.atRev > prevDirective);
      prevDirective = d.atRev;
      assert.equal(d.id, `dir-${d.atRev}`);
    }
    const targets = new Set<string>();
    for (const st of t.stages) {
      ids(st.gates);
      for (const g of st.gates)
        if (g.kind === "ledger") {
          assert(s.tasks.some((x) => x.id === g.taskId));
          if (!terminal(t.status)) targets.add(g.taskId);
        }
      if (st.consensusRev !== null) {
        between(st.consensusRev);
        assert(!incomplete);
      } else incomplete = true;
      const live = st.submissions.filter((sub) => sub.status === "active");
      const agreed = st.submissions.filter(
        (sub) => sub.status === "consensual",
      );
      const allGreen = (sub: Stage["submissions"][number]) =>
        st.gates.every((g) =>
          g.kind === "ledger"
            ? g.acceptedStatuses.some(
                (status) => task(s, g.taskId).status === status,
              )
            : sub.attestations.some(
                (a) =>
                  a.gateId === g.id && ["approve", "pass"].includes(a.decision),
              ),
        );
      assert.equal(live.length, st.activeSubmissionId === null ? 0 : 1);
      assert.equal(agreed.length, st.consensusRev === null ? 0 : 1);
      if (agreed.length)
        assert(agreed[0]!.id <= st.consensusRev! && allGreen(agreed[0]!));
      if (live.length) {
        const sub = live[0]!;
        assert.equal(t.status, "active");
        assert.equal(
          st,
          t.stages.find((st) => st.consensusRev === null),
        );
        assert.equal(sub.id, st.activeSubmissionId);
        assert(t.andon || !allGreen(sub), "未达不动点");
      }
      let prev: number | null = null;
      for (const sub of st.submissions) {
        between(sub.id);
        submissions.push(sub.id);
        assert.equal(sub.prevSubmissionId, prev);
        assert(prev === null || prev < sub.id);
        prev = sub.id;
        assert.equal(
          sub.artifactPath,
          `tasks/${t.id}/stages/${st.id}/sub-${sub.id}`,
        );
        unique(sub.attestations.map((a) => a.gateId));
        const negative = sub.attestations.filter(
          (a) => a.decision === "reject" || a.decision === "fail",
        );
        assert.equal(negative.length, sub.status === "failed" ? 1 : 0);
        let last = sub.id;
        for (const a of sub.attestations) {
          between(a.atRev);
          assert(a.atRev > last);
          last = a.atRev;
        }
        if (negative.length) assert.equal(negative[0], sub.attestations.at(-1));
      }
    }
    if (t.status === "completed") assert(!incomplete);
    if (t.status === "active" && !t.andon) assert(incomplete);
    edges.set(t.id, targets);
  }
  unique(submissions);
  for (const source of edges.keys()) {
    const visited = new Set<string>();
    let frontier = [...edges.get(source)!];
    while (frontier.length) {
      assert(!frontier.includes(source), "非终态等待图有环");
      for (const x of frontier) visited.add(x);
      frontier = [
        ...new Set(frontier.flatMap((x) => [...edges.get(x)!])),
      ].filter((x) => !visited.has(x));
    }
  }
}
function edge(before: State, after: State, a: Action) {
  const rev = before.squad.rev + 1;
  assert.equal(after.squad.rev, rev);
  assert.equal(after.squad.generation, before.squad.generation);
  const owned = a.type.startsWith("task.") && "taskId" in a ? a.taskId : null;
  if (a.type === "task.create") {
    assert.equal(task(after, a.taskId).rev, rev);
    assert.equal(task(after, a.taskId).updatedAtRev, rev);
  }
  for (const t of before.tasks) {
    const n = task(after, t.id);
    assert(n);
    if (terminal(t.status) || !a.type.startsWith("task."))
      assert.deepEqual(n, t);
    const direct = owned === t.id;
    const negative =
      direct &&
      "decision" in a &&
      (a.decision === "reject" || a.decision === "fail");
    let invalidation = false;
    let suffix: number | undefined;
    let order = t.stages.map((st) => st.id);
    if (direct)
      switch (a.type) {
        case "task.setDescription":
        case "task.setWorkspace":
        case "task.deactivate":
        case "task.directive.post":
        case "task.resolveAndon":
          invalidation = true;
          break;
        case "task.stage.setContract":
        case "task.stage.setProposer":
        case "task.stage.addGate":
        case "task.stage.reopen":
        case "task.stage.remove":
          invalidation = true;
          suffix = order.indexOf(a.stageId);
          if (a.type === "task.stage.remove")
            order = order.filter((id) => id !== a.stageId);
          break;
        case "task.stage.insert": {
          invalidation = true;
          const p = a.position;
          if (!p || p.kind === "end") suffix = order.length;
          else if (p.kind === "start") suffix = 0;
          else if ("stageId" in p) {
            suffix =
              order.findIndex((id) => id === p.stageId) +
              Number(p.kind === "after");
          }
          order = [
            ...order.slice(0, suffix),
            a.stageId,
            ...order.slice(suffix),
          ];
          break;
        }
      }
    const label = a.type + ("decision" in a ? `(${a.decision})` : "");
    const lockMoves =
      invalidation ||
      negative ||
      (direct &&
        (a.type === "task.submission.propose" || a.type === "task.raiseAndon"));
    assert.equal(n.rev, lockMoves ? rev : t.rev, `${label} task.rev`);
    const derived =
      t.status !== n.status || n.stages.some((st) => st.consensusRev === rev);
    assert.equal(
      n.updatedAtRev,
      direct || derived ? rev : t.updatedAtRev,
      `${label} updatedAtRev`,
    );
    assert.deepEqual(
      n.lastInvalidation,
      invalidation
        ? {
            atRev: rev,
            type: a.type,
            ...("stageId" in a ? { stageId: a.stageId } : {}),
            ...("reason" in a ? { reason: a.reason } : {}),
          }
        : t.lastInvalidation,
      `${label} lastInvalidation`,
    );
    assert.deepEqual(
      n.stages.map((st) => st.id),
      order,
      `${label} 阶段顺序`,
    );
    assert.deepEqual(n.directives.slice(0, t.directives.length), t.directives);
    for (const [j, stage] of t.stages.entries()) {
      const next = n.stages.find((st) => st.id === stage.id);
      if (!next) {
        assert(
          a.type === "task.stage.remove" &&
            a.taskId === t.id &&
            a.stageId === stage.id,
        );
        continue;
      }
      const clearsConsensus = suffix !== undefined && j >= suffix;
      assert.equal(
        next.consensusRev,
        clearsConsensus
          ? null
          : (stage.consensusRev ?? (next.consensusRev === null ? null : rev)),
        `${label} 共识前缀/后缀`,
      );
      const isProposal =
        direct &&
        a.type === "task.submission.propose" &&
        a.stageId === stage.id;
      assert.equal(
        next.submissions.length,
        stage.submissions.length + Number(isProposal),
      );
      const liveId = isProposal ? rev : stage.activeSubmissionId;
      const invalidLive: boolean =
        (invalidation && (suffix === undefined || clearsConsensus)) ||
        (direct && a.type === "task.close");
      const isVote =
        direct &&
        (a.type === "task.submission.review" ||
          a.type === "task.submission.check") &&
        a.stageId === stage.id;
      const expectedLive: number | null =
        next.consensusRev !== null || invalidLive || (isVote && negative)
          ? null
          : liveId;
      assert.equal(next.activeSubmissionId, expectedLive, `${label} 活跃提交`);
      for (const [i, sub] of stage.submissions.entries()) {
        const old: Stage["submissions"][number] = next.submissions[i]!;
        assert.deepEqual(
          [
            old.id,
            old.prevSubmissionId,
            old.artifactPath,
            old.artifactDigest,
            old.summary,
          ],
          [
            sub.id,
            sub.prevSubmissionId,
            sub.artifactPath,
            sub.artifactDigest,
            sub.summary,
          ],
        );
        assert.deepEqual(
          old.attestations.slice(0, sub.attestations.length),
          sub.attestations,
        );
        const voted = isVote && a.submissionId === sub.id;
        assert.equal(
          old.attestations.length,
          sub.attestations.length + Number(voted),
        );
        if (voted) {
          const attested = old.attestations.at(-1)!;
          assert.deepEqual(
            [attested.gateId, attested.decision, attested.atRev],
            [a.gateId, a.decision, rev],
          );
          if (a.decision === "reject" || a.decision === "fail")
            assert.equal(attested.reason, a.reason);
        }
        const expectedStatus: Stage["submissions"][number]["status"] =
          sub.status === "consensual" && clearsConsensus
            ? "superseded"
            : sub.status !== "active"
              ? sub.status
              : invalidLive
                ? "superseded"
                : voted && negative
                  ? "failed"
                  : next.consensusRev === rev
                    ? "consensual"
                    : "active";
        assert.equal(old.status, expectedStatus, `${label} 历史提交状态`);
      }
      if (isProposal)
        assert.equal(
          next.submissions.at(-1)?.status,
          expectedLive === null ? "consensual" : "active",
        );
    }
  }
  if (a.type === "task.stage.removeGate") {
    const old = task(before, a.taskId);
    const n = task(after, a.taskId);
    assert.equal(n.rev, old.rev);
    assert.deepEqual(n.lastInvalidation, old.lastInvalidation);
    const original = old.stages.find((st) => st.id === a.stageId)!;
    const updated = n.stages.find((st) => st.id === a.stageId)!;
    assert.deepEqual(
      updated.submissions.map((sub) => sub.attestations),
      original.submissions.map((sub) => sub.attestations),
    );
    assert(
      !updated.submissions.some(
        (sub, i) =>
          original.submissions[i]!.status !== "superseded" &&
          sub.status === "superseded",
      ),
    );
  }
  invariant(after);
}

function scenarios() {
  let s = setup(["a"], ["s", "tail"]);
  const a = "a";
  s = take(s, add(a, review("pm")));
  s = take(s, add(a, review("qa")));
  s = take(s, add(a, check));
  const beforeProposal = activate(s, a);
  const expected = proposal(beforeProposal, a);
  assert(expected.type === "task.submission.propose");
  reject(
    apply(beforeProposal, envelope(beforeProposal, worker("dev")), {
      ...expected,
      artifactPath: "tasks/a/stages/s/sub-1",
    }),
    "INVALID_ARTIFACT_PATH",
  );
  reject(
    apply(beforeProposal, envelope(beforeProposal, worker("dev")), {
      ...expected,
      expectedTaskRev: 0,
    }),
    "INVALID_VALUE",
  );
  s = propose(beforeProposal, a);
  const sub = task(s, a).stages[0]!.activeSubmissionId!;
  const pm = vote(a, sub, "pm");
  const qa = vote(a, sub, "qa");
  const pq = take(take(s, pm, worker("pm")), qa, worker("qa"));
  const qp = take(take(s, qa, worker("qa")), pm, worker("pm"));
  for (const end of [pq, qp]) {
    assert.equal(task(end, a).rev, task(s, a).rev);
    const found = task(end, a).stages[0]!.submissions[0]!.attestations;
    assert.deepEqual(found.map((v) => v.gateId).sort(), ["pm", "qa"]);
  }
  reject(apply(pq, envelope(pq, worker("pm")), pm), "ALREADY_ATTESTED");
  reject(apply(s, envelope(s, worker("qa")), pm), "FORBIDDEN");
  reject(
    apply(s, envelope(s, worker("pm")), vote(a, sub, "ci")),
    "WRONG_GATE_KIND",
  );
  const light: Action = {
    type: "task.raiseAndon",
    taskId: a,
    stageId: "s",
    expectedTaskRev: task(s, a).rev,
    reason: "并发停线",
  };
  for (const [first, second] of [
    [worker("dev"), { kind: "runner" }],
    [{ kind: "runner" }, worker("dev")],
  ] as [Actor, Actor][]) {
    const stopped = take(s, light, first);
    reject(apply(stopped, envelope(stopped, second), light), "STALE");
    reject(
      apply(stopped, envelope(stopped, second), {
        ...light,
        expectedTaskRev: task(stopped, a).rev,
      }),
      "ANDON_ACTIVE",
    );
    reject(apply(stopped, envelope(stopped, worker("pm")), pm), "ANDON_ACTIVE");
    const resolve = {
      type: "task.resolveAndon",
      taskId: a,
      expectedAndonRev: task(stopped, a).andon!.atRev,
      reason: "恢复",
    } as const;
    reject(
      apply(stopped, envelope(stopped), {
        ...resolve,
        expectedAndonRev: resolve.expectedAndonRev - 1,
      }),
      "STALE",
    );
    const unstopped = take(stopped, resolve);
    reject(apply(unstopped, envelope(unstopped, worker("pm")), pm), "STALE");
  }
  const blocked = take(s, light, worker("dev"));
  const narrowed = ["pm", "qa", "ci"].reduce(
    (x, gateId) =>
      take(x, {
        type: "task.stage.removeGate",
        taskId: a,
        stageId: "s",
        gateId,
      }),
    blocked,
  );
  assert.equal(task(narrowed, a).stages[0]!.activeSubmissionId, sub);
  assert.equal(task(narrowed, a).stages[0]!.consensusRev, null);
  let paused = take(s, { type: "task.deactivate", taskId: a, reason: "暂停" });
  assert.equal(task(paused, a).stages[0]!.submissions[0]!.status, "superseded");
  reject(apply(paused, envelope(paused, worker("pm")), pm), "NOT_ACTIVE");
  for (const gateId of ["pm", "qa", "ci"])
    paused = take(paused, {
      type: "task.stage.removeGate",
      taskId: a,
      stageId: "s",
      gateId,
    });
  assert.equal(task(paused, a).status, "backlog");
  paused = activate(paused, a);
  reject(apply(paused, envelope(paused, worker("pm")), pm), "STALE");
  const failed = take(
    s,
    {
      type: "task.submission.check",
      taskId: a,
      stageId: "s",
      gateId: "ci",
      submissionId: sub,
      decision: "fail",
      reason: "失败",
    },
    { kind: "check" },
  );
  assert.equal(task(failed, a).stages[0]!.submissions[0]!.status, "failed");
  reject(apply(failed, envelope(failed, worker("pm")), pm), "STALE");
  const narrowed2 = take(pq, {
    type: "task.stage.removeGate",
    taskId: a,
    stageId: "s",
    gateId: "ci",
  });
  assert.equal(
    task(narrowed2, a).stages[0]!.submissions[0]!.status,
    "consensual",
  );
  const pass: Action = {
    type: "task.submission.check",
    taskId: a,
    stageId: "s",
    gateId: "ci",
    submissionId: sub,
    decision: "pass",
  };
  let passed = take(pq, pass, { kind: "check" });
  const ciFirst = take(
    take(take(s, pass, { kind: "check" }), qa, worker("qa")),
    pm,
    worker("pm"),
  );
  assert.equal(
    task(ciFirst, a).stages[0]!.consensusRev,
    task(passed, a).stages[0]!.consensusRev,
  );
  assert.equal(task(passed, a).stages[0]!.consensusRev, passed.squad.rev);
  const rm: Action = { type: "task.stage.remove", taskId: a, stageId: "tail" };
  const ins = insert(a, "next");
  reject(applyBatch(passed, envelope(passed), [rm, ins]), "TERMINAL", 1);
  const replacement = accept(applyBatch(passed, envelope(passed), [ins, rm]));
  assert.equal(task(replacement, a).status, "active");
  assert.deepEqual(
    task(replacement, a).stages.map((st) => st.id),
    ["s", "next"],
  );
  const before = passed;
  passed = take(passed, rm);
  assert.equal(task(passed, a).status, "completed");
  assert.equal(task(before, a).status, "active");
  reject(
    apply(passed, envelope(passed), {
      type: "task.setTitle",
      taskId: a,
      title: "终态",
    }),
    "TERMINAL",
  );

  const reverted = restoreSnapshot(s, cid, g1);
  assert.equal(reverted.squad.rev, s.squad.rev);
  assert.equal(task(reverted, a).stages[0]!.activeSubmissionId, sub);
  assert.deepEqual(reverted.squad.rolledBackFrom, {
    rootCid: cid,
    generation: g0,
    rev: s.squad.rev,
  });
  reject(apply(reverted, envelope(s, worker("pm")), pm), "STALE");
  reject(applyBatch(reverted, envelope(s), []), "STALE");
  take(reverted, pm, worker("pm"));
  const reused = propose(restoreSnapshot(beforeProposal, cid, g1), a);
  assert.equal(task(reused, a).stages[0]!.activeSubmissionId, sub);
  reject(apply(reused, envelope(s, worker("pm")), pm), "STALE");
  take(reused, pm, worker("pm"));
  const oldBatch: Action[] = [pm, vote(a, sub, "qa")];
  reject(applyBatch(reused, envelope(s, worker("pm")), oldBatch), "STALE");
  reject(
    applyBatch(reused, envelope(reused, worker("pm")), oldBatch),
    "FORBIDDEN",
    1,
  );
  assert.equal(
    task(reused, a).stages[0]!.submissions[0]!.attestations.length,
    0,
  );
  const newBatch = accept(
    applyBatch(reused, envelope(reused, worker("pm")), [pm]),
  );
  assert.equal(
    task(newBatch, a).stages[0]!.submissions[0]!.attestations[0]!.gateId,
    "pm",
  );

  let chain = setup(["a", "b", "c", "d"]);
  chain = take(chain, add("a", ledger("b", ["completed"])));
  chain = take(chain, add("b", ledger("c", ["completed"])));
  chain = take(chain, add("c", ledger("d", ["closed"])));
  reject(
    apply(chain, envelope(chain), add("d", ledger("a", ["completed"]))),
    "LEDGER_CYCLE",
  );
  reject(
    apply(chain, envelope(chain), add("a", ledger("a", ["closed"], "self"))),
    "LEDGER_CYCLE",
  );
  const waiting = query(chain, "a");
  assert(waiting.ok);
  assert.equal(waiting.gates[0]!.needUser, "dependency-awaiting-activation");
  for (const id of ["a", "b", "c"]) chain = propose(activate(chain, id), id);
  chain = take(chain, close("d"));
  for (const id of ["a", "b", "c"]) {
    assert.equal(task(chain, id).status, "completed");
    assert.equal(task(chain, id).stages[0]!.consensusRev, chain.squad.rev);
  }
  for (const target of ["closed", "completed"] as const) {
    let x = setup(["a", "b"]);
    const g = ledger("b", [target === "closed" ? "completed" : "closed"]);
    x = take(x, add("a", g));
    x = propose(activate(x, "a"), "a");
    x =
      target === "closed"
        ? take(x, close("b"))
        : propose(activate(x, "b"), "b");
    assert.equal(gateState(x, g), "unsatisfiable");
    const q = query(x, "a");
    assert(q.ok);
    assert.equal(q.gates[0]!.needUser, "dependency-unsatisfiable");
    assert.equal(task(x, "a").status, "active");
  }
  let roots = setup(["a"]);
  roots = take(roots, { type: "squad.setName", name: "小队" });
  roots = take(roots, { type: "squad.setDescription", description: "" });
  roots = take(roots, { type: "bulletin.post", text: "公告" });
  roots = take(roots, {
    type: "bulletin.remove",
    bulletinId: roots.bulletins[0]!.id,
  });
  roots = take(roots, { type: "tag.create", tagId: "stable" });
  roots = take(roots, {
    type: "tag.setDescription",
    tagId: "stable",
    description: "外部索引",
  });
  roots = take(roots, {
    type: "task.setDescription",
    taskId: a,
    description: "",
  });
  roots = take(roots, {
    type: "task.setPriority",
    taskId: a,
    priority: "high",
  });
  roots = take(roots, {
    type: "task.setWorkspace",
    taskId: a,
    mode: "dir",
    path: "D:\\repo",
  });
  roots = take(roots, { type: "task.directive.post", taskId: a, text: "指示" });
  roots = take(roots, {
    type: "task.stage.setContract",
    taskId: a,
    stageId: "s",
    ...contract,
  });
  roots = take(roots, {
    type: "task.stage.setProposer",
    taskId: a,
    stageId: "s",
    proposer: "dev",
  });
  roots = take(roots, {
    type: "task.stage.reopen",
    taskId: a,
    stageId: "s",
    reason: "重开",
  });
  roots = take(roots, add(a, review("user-review", "user")));
  roots = propose(activate(roots, a), a);
  const proxy: Action = {
    type: "task.submission.review",
    taskId: a,
    stageId: "s",
    gateId: "user-review",
    submissionId: task(roots, a).stages[0]!.activeSubmissionId!,
    decision: "approve",
    via: "user-proxy",
    confirmation: "确认",
  };
  reject(
    apply(roots, envelope(roots), { ...proxy, confirmation: " " }),
    "INVALID_TEXT",
  );
  reject(
    apply(roots, envelope(roots, { kind: "user", keyId: "reserved" }), {
      type: "task.submission.review",
      taskId: a,
      stageId: "s",
      gateId: "user-review",
      submissionId: proxy.submissionId,
      decision: "approve",
      via: "user-direct",
    }),
    "UNSUPPORTED",
  );
  roots = take(roots, proxy);
  roots = take(
    roots,
    { type: "tag.attach", tagId: "stable", taskId: a },
    worker("dev"),
  );
  roots = take(roots, { type: "tag.detach", tagId: "stable", taskId: a });
  take(roots, { type: "tag.remove", tagId: "stable" });
  for (const taskId of ["con.txt", "A", "a.", "../a", "a\\b"])
    reject(
      apply(s, envelope(s), { type: "task.create", taskId }),
      "INVALID_ID",
    );
  for (const contractPath of [
    "../asset",
    "C:/asset",
    "//host/path",
    "assets/TASK.JSON",
    "assets/aux.txt",
  ])
    reject(
      apply(s, envelope(s), {
        type: "task.stage.setContract",
        taskId: a,
        stageId: "s",
        ...contract,
        contractPath,
      }),
      "INVALID_PATH",
    );
  reject(
    apply(s, envelope(s), {
      type: "task.close",
      taskId: a,
      resolution: { kind: "duplicate-to", refTaskId: a },
      reason: "同任务",
    }),
    "SELF_REFERENCE",
  );
  const emptyState = initial(g0);
  const exhausted = {
    ...emptyState,
    squad: { ...emptyState.squad, rev: Number.MAX_SAFE_INTEGER },
  };
  reject(
    apply(exhausted, envelope(exhausted), {
      type: "squad.setName",
      name: "小队",
    }),
    "REV_EXHAUSTED",
  );
}

function designWitness() {
  const a = "a";
  const seed = take(
    setup([a, "b"], ["s", "mid", "tail"]),
    add(a, ledger("b", ["closed"]), "tail"),
  );
  const agreed = propose(propose(activate(seed, a), a), a, "mid");
  const live = propose(agreed, a, "tail");
  const sub = task(live, a).stages[2]!.activeSubmissionId!;
  const stopped = take(
    live,
    {
      type: "task.raiseAndon",
      taskId: a,
      stageId: "tail",
      expectedTaskRev: task(live, a).rev,
      reason: "停线",
    },
    worker("dev"),
  );
  const resolve: Action = {
    type: "task.resolveAndon",
    taskId: a,
    expectedAndonRev: task(stopped, a).andon!.atRev,
    reason: "恢复",
  };
  for (const action of [
    { type: "task.stage.setContract", taskId: a, stageId: "s", ...contract },
    {
      type: "task.stage.setProposer",
      taskId: a,
      stageId: "s",
      proposer: "dev",
    },
    add(a, review("pm")),
    { type: "task.stage.remove", taskId: a, stageId: "s" },
  ] satisfies Action[]) {
    let edited = take(stopped, action);
    const now = action.type === "task.stage.remove" ? "mid" : "s";
    assert.equal(current(task(edited, a))?.id, now);
    assert.deepEqual(task(edited, a).andon, task(stopped, a).andon);
    reject(
      apply(edited, envelope(edited, worker("dev")), proposal(edited, a, now)),
      "ANDON_ACTIVE",
    );
    reject(
      apply(edited, envelope(edited, worker("pm")), vote(a, sub, "pm", "tail")),
      "ANDON_ACTIVE",
    );
    edited = take(edited, close("b"));
    assert.equal(task(edited, a).status, "active");
    assert.equal(current(task(edited, a))?.consensusRev, null);
    reject(
      apply(edited, envelope(edited), {
        ...resolve,
        expectedAndonRev: resolve.expectedAndonRev - 1,
      }),
      "STALE",
    );
    edited = take(edited, resolve);
    assert.equal(task(edited, a).andon, null);
    propose(edited, a, now);
  }
  const satisfiedWhileStopped = take(stopped, close("b"));
  assert.equal(
    task(satisfiedWhileStopped, a).stages[2]!.activeSubmissionId,
    sub,
  );
  assert.equal(task(satisfiedWhileStopped, a).stages[2]!.consensusRev, null);
  const resumed = take(satisfiedWhileStopped, resolve);
  assert.equal(
    task(resumed, a).stages[2]!.submissions[0]!.status,
    "superseded",
  );
  assert.equal(task(propose(resumed, a, "tail"), a).status, "completed");
  for (const action of [
    { ...insert(a, "new"), position: { kind: "before", stageId: "tail" } },
    { type: "task.stage.reopen", taskId: a, stageId: "s", reason: "重开" },
    { type: "task.stage.remove", taskId: a, stageId: "tail" },
  ] satisfies Action[])
    assert.equal(task(take(stopped, action), a).andon, null);

  let graph = setup(["a", "b"]);
  graph = take(graph, add("a", ledger("b", ["completed"])));
  reject(
    apply(graph, envelope(graph), add("b", ledger("a", ["closed"]))),
    "LEDGER_CYCLE",
  );
  graph = take(graph, close("a"));
  graph = take(graph, add("b", ledger("a", ["closed"])));
  graph = propose(activate(graph, "b"), "b");
  assert.equal(task(graph, "b").status, "completed");
  console.log(
    "封板回归：上游变更保留任务停线且可精确解除；终态历史边不阻塞反向依赖",
  );
}

function transitionContracts() {
  const a = "a";
  for (const [taskId, stageId] of [
    ["task.json", "s"],
    ["a", "squad.json"],
  ] as const) {
    const base = activate(setup([taskId], [stageId]), taskId);
    const submitted = propose(base, taskId, stageId);
    assert.equal(task(submitted, taskId).status, "completed");
    assert.equal(
      task(submitted, taskId).stages[0]!.submissions[0]!.artifactPath,
      `tasks/${taskId}/stages/${stageId}/sub-${submitted.squad.rev}`,
    );
    const p = proposal(base, taskId, stageId);
    assert(p.type === "task.submission.propose");
    reject(
      apply(base, envelope(base, worker("dev")), {
        ...p,
        artifactPath: `tasks/${taskId}/task.json`,
      }),
      "INVALID_PATH",
    );
  }

  const altCheck = { ...check, id: "ci2" };
  let base = setup([a], ["s", "mid", "tail"]);
  for (const g of [review("pm"), check, altCheck])
    base = take(base, add(a, g, "mid"));
  base = propose(propose(activate(base, a), a), a, "mid");
  const sub = task(base, a).stages[1]!.activeSubmissionId!;
  const pm = vote(a, sub, "pm", "mid");
  const rejectPm = { ...pm, decision: "reject", reason: "否决" } as const;
  const ci = {
    type: "task.submission.check",
    taskId: a,
    stageId: "mid",
    gateId: "ci",
    submissionId: sub,
    decision: "pass",
  } as const;
  const ci2 = { ...ci, gateId: "ci2" } as const;
  const failCi = { ...ci, decision: "fail", reason: "否决" } as const;
  const checker = { kind: "check" } as const;
  const desc = take(base, {
    type: "task.setDescription",
    taskId: a,
    description: "输入改变",
  });
  reject(apply(desc, envelope(desc, worker("pm")), pm), "STALE");
  assert.equal(
    task(desc, a).stages[0]!.consensusRev,
    task(base, a).stages[0]!.consensusRev,
  );
  const light: Action = {
    type: "task.raiseAndon",
    taskId: a,
    stageId: "mid",
    expectedTaskRev: task(base, a).rev,
    reason: "旧版本请求",
  };
  reject(apply(desc, envelope(desc, worker("dev")), light), "STALE");
  const sameLock = take(
    take(base, { type: "task.setTitle", taskId: a, title: "新标题" }),
    { type: "task.setPriority", taskId: a, priority: "high" },
  );
  assert.equal(task(sameLock, a).rev, task(base, a).rev);
  take(sameLock, light, worker("dev"));
  const paused = take(base, {
    type: "task.deactivate",
    taskId: a,
    reason: "暂停",
  });
  reject(apply(paused, envelope(paused, checker), ci), "NOT_ACTIVE");
  const fresh = propose(activate(paused, a), a, "mid");
  reject(apply(fresh, envelope(fresh, checker), ci), "STALE");
  assert.equal(
    task(fresh, a).stages[1]!.submissions.at(-1)?.prevSubmissionId,
    sub,
  );
  for (const [first, second] of [
    [ci, ci2],
    [ci2, ci],
  ] as const) {
    const positive = take(take(base, first, checker), second, checker);
    assert.equal(task(positive, a).rev, task(base, a).rev);
    const unanimous = take(positive, pm, worker("pm"));
    assert.equal(
      task(unanimous, a).stages[1]!.consensusRev,
      unanimous.squad.rev,
    );
    reject(
      apply(unanimous, envelope(unanimous, worker("pm")), rejectPm),
      "STALE",
    );
  }
  for (const [neg, actor] of [
    [rejectPm, worker("pm")],
    [failCi, checker],
  ] as const) {
    for (const starting of [base, take(base, ci2, checker)]) {
      const failed = take(starting, neg, actor);
      assert.equal(task(failed, a).stages[1]!.submissions[0]!.status, "failed");
      reject(apply(failed, envelope(failed, worker("dev")), light), "STALE");
      reject(apply(failed, envelope(failed, checker), ci), "STALE");
      reject(apply(failed, envelope(failed, worker("pm")), pm), "STALE");
    }
  }
  const positions = [
    [{ kind: "start" }, ["new", "s", "mid", "tail"], false, false],
    [
      { kind: "before", stageId: "mid" },
      ["s", "new", "mid", "tail"],
      true,
      false,
    ],
    [
      { kind: "after", stageId: "mid" },
      ["s", "mid", "new", "tail"],
      true,
      true,
    ],
    [{ kind: "end" }, ["s", "mid", "tail", "new"], true, true],
  ] as const;
  for (const [position, order, keepsConsensus, keepsLive] of positions) {
    const result = take(base, { ...insert(a, "new"), position });
    const stages = task(result, a).stages;
    assert.deepEqual(
      stages.map((st) => st.id),
      order,
    );
    assert.equal(
      stages.find((st) => st.id === "s")?.consensusRev,
      keepsConsensus ? task(base, a).stages[0]!.consensusRev : null,
    );
    assert.equal(
      stages.find((st) => st.id === "mid")?.activeSubmissionId,
      keepsLive ? sub : null,
    );
    if (!keepsLive)
      reject(apply(result, envelope(result, checker), ci), "STALE");
    else take(result, ci, checker);
  }
}

function rejectionMatrix() {
  const taskId = "a";
  const start = initial(g0);
  const create: Action = { type: "task.create", taskId };
  const act: Action = { type: "task.activate", taskId };
  reject(apply(start, envelope(start), act), "NOT_FOUND");
  const empty = take(start, create);
  reject(apply(empty, envelope(empty), create), "ALREADY_EXISTS");
  reject(apply(empty, envelope(empty), act), "TITLE_REQUIRED");
  const titled = take(empty, { type: "task.setTitle", taskId, title: "标题" });
  reject(apply(titled, envelope(titled), act), "STAGES_REQUIRED");
  const active = activate(take(titled, insert(taskId)), taskId);
  reject(apply(active, envelope(active), act), "NOT_BACKLOG");
  reject(
    apply(active, envelope(active), {
      type: "task.stage.remove",
      taskId,
      stageId: "s",
    }),
    "LAST_STAGE",
  );
  reject(
    apply(active, envelope(active), {
      type: "task.resolveAndon",
      taskId,
      expectedAndonRev: 1,
      reason: "恢复",
    }),
    "ANDON_NOT_FOUND",
  );
  const next = take(
    take(active, insert(taskId, "tail")),
    add(taskId, review("pm")),
  );
  reject(
    apply(next, envelope(next, worker("dev")), proposal(next, taskId, "tail")),
    "NOT_CURRENT_STAGE",
  );
  const live = propose(next, taskId);
  reject(
    apply(live, envelope(live, worker("dev")), proposal(live, taskId)),
    "SUBMISSION_ACTIVE",
  );
}

function ledgerOracle(seed: number) {
  const nodes = ["a", "b", "c", "d", "e"];
  const pairs = nodes.flatMap((id, i) =>
    nodes.slice(i + 1).map((target) => [id, target] as const),
  );
  const matrix = fc.array(fc.integer({ min: 0, max: 3 }), {
    minLength: pairs.length,
    maxLength: pairs.length,
  });
  const cases = 512;
  fc.assert(
    fc.property(
      matrix,
      fc.shuffledSubarray(nodes, { minLength: 5, maxLength: 5 }),
      (gates, order) => {
        let s = setup(nodes);
        const graph = pairs.flatMap(([id, target], i) =>
          gates[i] === 0
            ? []
            : [
                {
                  id,
                  target,
                  accepted:
                    gates[i] === 1
                      ? (["completed"] as const)
                      : gates[i] === 2
                        ? (["closed"] as const)
                        : (["completed", "closed"] as const),
                },
              ],
        );
        for (const { id, target, accepted } of graph)
          s = take(s, add(id, ledger(target, [...accepted], `to-${target}`)));
        const predicted = new Map<string, "completed" | "closed">();
        const proposed = new Set<string>();
        for (const id of order) {
          if (id === "e") {
            s = take(s, close(id));
            predicted.set(id, "closed");
          } else {
            s = propose(activate(s, id), id);
            proposed.add(id);
          }
          const previous = new Map(predicted);
          for (const source of nodes.slice().reverse()) {
            if (!proposed.has(source)) continue;
            if (
              graph
                .filter((edge) => edge.id === source)
                .every((edge) =>
                  edge.accepted.some(
                    (status) => status === predicted.get(edge.target),
                  ),
                )
            )
              predicted.set(source, "completed");
          }
          for (const n of nodes) {
            assert.equal(
              task(s, n).status,
              predicted.get(n) ?? (proposed.has(n) ? "active" : "backlog"),
            );
            if (predicted.get(n) === "completed" && !previous.has(n)) {
              assert.equal(task(s, n).stages[0]!.consensusRev, s.squad.rev);
            }
          }
        }
      },
    ),
    { seed, numRuns: cases },
  );
  console.log(
    `Ledger 独立判定：${cases} 张五任务 DAG，逐步验算完结集合和传播版本`,
  );
}

const keys = ["a", "b", "c"] as const;
const ops = [
  "create",
  "title",
  "desc",
  "priority",
  "workspace",
  "activate",
  "deactivate",
  "close",
  "andon",
  "resolve",
  "directive",
  "insert",
  "remove",
  "contract",
  "proposer",
  "add-review",
  "add-check",
  "add-ledger",
  "remove-gate",
  "reopen",
  "propose",
  "review",
  "check",
  "tag",
  "attach",
  "detach",
  "remove-tag",
  "tag-desc",
  "bulletin",
  "remove-bulletin",
  "name",
  "squad-desc",
] as const;
const token = fc.record({
  op: fc.constantFrom(...ops),
  id: fc.constantFrom(...keys),
  to: fc.constantFrom(...keys),
  stage: fc.constantFrom("s", "tail"),
  gate: fc.constantFrom("pm", "qa", "ci", "dep"),
  mode: fc.integer({ min: 0, max: 7 }),
  bad: fc.integer({ min: 0, max: 9 }),
});
type Token = typeof token extends fc.Arbitrary<infer U> ? U : never;
function materialize(s: State, x: Token): [Action, Actor] {
  const t = s.tasks.find((t) => t.id === x.id);
  const taskId = x.bad === 8 ? "missing" : x.id;
  const stageId = x.mode < 5 && t ? (current(t)?.id ?? x.stage) : x.stage;
  const st = t?.stages.find((st) => st.id === stageId);
  const k = { taskId, stageId };
  const sub = st?.activeSubmissionId ?? 1;
  const gateId =
    x.mode < 5
      ? (st?.gates.find((g) => g.kind === x.op)?.id ?? x.gate)
      : x.gate;
  const tagId = "tag";
  switch (x.op) {
    case "create":
      return [{ type: "task.create", taskId }, assistant];
    case "title":
      return [{ type: "task.setTitle", taskId, title: "标题" }, assistant];
    case "desc":
      return [
        { type: "task.setDescription", taskId, description: "描述" },
        assistant,
      ];
    case "priority":
      return [
        { type: "task.setPriority", taskId, priority: "urgent" },
        assistant,
      ];
    case "workspace":
      return [{ type: "task.setWorkspace", taskId, mode: "none" }, assistant];
    case "activate":
      return [{ type: "task.activate", taskId }, assistant];
    case "deactivate":
      return [{ type: "task.deactivate", taskId, reason: "暂停" }, assistant];
    case "close":
      return [close(taskId), assistant];
    case "andon":
      return [
        {
          type: "task.raiseAndon",
          ...k,
          expectedTaskRev: x.bad === 0 ? 1 : (t?.rev ?? 1),
          reason: "停线",
        },
        worker("dev"),
      ];
    case "resolve":
      return [
        {
          type: "task.resolveAndon",
          taskId,
          expectedAndonRev: x.bad === 0 ? 1 : (t?.andon?.atRev ?? 1),
          reason: "恢复",
        },
        assistant,
      ];
    case "directive":
      return [{ type: "task.directive.post", taskId, text: "指示" }, assistant];
    case "insert":
      return [insert(taskId, x.stage), assistant];
    case "remove":
      return [{ type: "task.stage.remove", ...k }, assistant];
    case "contract":
      return [{ type: "task.stage.setContract", ...k, ...contract }, assistant];
    case "proposer":
      return [
        {
          type: "task.stage.setProposer",
          ...k,
          proposer: x.mode < 6 ? "dev" : "qa",
        },
        assistant,
      ];
    case "add-review":
      return [add(taskId, review(x.gate), stageId), assistant];
    case "add-check":
      return [add(taskId, check, stageId), assistant];
    case "add-ledger":
      return [
        add(
          taskId,
          ledger(x.to, x.mode < 4 ? ["completed"] : ["closed"], x.gate),
          stageId,
        ),
        assistant,
      ];
    case "remove-gate":
      return [{ type: "task.stage.removeGate", ...k, gateId }, assistant];
    case "reopen":
      return [{ type: "task.stage.reopen", ...k, reason: "重开" }, assistant];
    case "propose":
      return [
        {
          type: "task.submission.propose",
          ...k,
          expectedTaskRev: x.bad === 0 ? 1 : (t?.rev ?? 1),
          artifactPath: `tasks/${taskId}/stages/${stageId}/sub-${s.squad.rev + 1}`,
          artifactDigest: cid,
          summary: "交付",
        },
        worker(x.bad === 1 ? "other" : (st?.proposer ?? "dev")),
      ];
    case "review": {
      const g = st?.gates.find((g) => g.kind === "review" && g.id === gateId);
      const base = {
        type: "task.submission.review",
        ...k,
        gateId,
        submissionId: x.bad === 0 ? 1 : sub,
        via: "role",
      } as const;
      return [
        x.mode > 4
          ? { ...base, decision: "reject", reason: "拒绝" }
          : { ...base, decision: "approve" },
        worker(g?.kind === "review" ? g.reviewer : "qa"),
      ];
    }
    case "check": {
      const base = {
        type: "task.submission.check",
        ...k,
        gateId,
        submissionId: x.bad === 0 ? 1 : sub,
      } as const;
      return [
        x.mode > 4
          ? { ...base, decision: "fail", reason: "失败" }
          : { ...base, decision: "pass" },
        { kind: "check" },
      ];
    }
    case "tag":
      return [{ type: "tag.create", tagId }, assistant];
    case "attach":
      return [{ type: "tag.attach", tagId, taskId }, assistant];
    case "detach":
      return [{ type: "tag.detach", tagId, taskId }, assistant];
    case "remove-tag":
      return [{ type: "tag.remove", tagId }, assistant];
    case "tag-desc":
      return [
        { type: "tag.setDescription", tagId, description: "说明" },
        assistant,
      ];
    case "bulletin":
      return [{ type: "bulletin.post", text: "公告" }, assistant];
    case "remove-bulletin":
      return [
        { type: "bulletin.remove", bulletinId: s.bulletins[0]?.id ?? "bul-1" },
        assistant,
      ];
    case "name":
      return [{ type: "squad.setName", name: "小队" }, assistant];
    case "squad-desc":
      return [
        { type: "squad.setDescription", description: "小队说明" },
        assistant,
      ];
  }
}
let atomics = 0;
let batches = 0;
let failedBatches = 0;
function one(s: State, e: Envelope, a: Action) {
  const before = structuredClone(s);
  freeze(s);
  freeze(e);
  freeze(a);
  const r = apply(s, e, a);
  assert.deepEqual(s, before);
  assert.deepEqual(r, write(s, { ...e, action: a }));
  if (r.ok) {
    edge(s, r.state, a);
    seenAccept.add(a.type);
  } else seenReject.add(r.code);
  atomics++;
  return r;
}
class Command implements fc.Command<{ rev: number }, { state: State }> {
  constructor(tokens: Token[], batch: boolean) {
    this.tokens = tokens;
    this.batch = batch;
  }
  readonly tokens: Token[];
  readonly batch: boolean;
  check() {
    return true;
  }
  run(model: { rev: number }, real: { state: State }) {
    const first = this.tokens[0]!;
    const [a, who] = materialize(real.state, first);
    const e =
      first.bad === 9
        ? { actor: who, expectedGeneration: g1 }
        : envelope(real.state, who);
    if (!this.batch) {
      const r = one(real.state, e, a);
      if (r.ok) {
        real.state = r.state;
        model.rev++;
      }
    } else {
      batches++;
      let prefix = real.state;
      let failure: ReturnType<typeof apply> | undefined;
      const actions = this.tokens.map((x, i) => {
        const [next] = materialize(prefix, x);
        if (!failure) {
          const r = one(prefix, e, next);
          if (r.ok) prefix = r.state;
          else
            failure = {
              ...r,
              ...(e.expectedGeneration === g1 ? {} : { index: i }),
              ...(r.path === undefined
                ? {}
                : { path: r.path.replace(/^\/action/, `/actions/${i}`) }),
            };
        }
        return next;
      });
      const before = structuredClone(real.state);
      const result = applyBatch(real.state, e, actions);
      assert.deepEqual(real.state, before);
      assert.deepEqual(result, failure ?? { ok: true, state: prefix });
      if (result.ok) {
        real.state = result.state;
        model.rev += actions.length;
      } else failedBatches++;
    }
    assert.equal(real.state.squad.rev, model.rev);
  }
  toString() {
    return JSON.stringify({ actions: this.tokens, batch: this.batch });
  }
}
function bounded() {
  let root = setup(["a", "b"]);
  root = take(root, add("a", ledger("b", ["closed"])));
  root = take(root, add("a", review("pm")));
  root = propose(activate(root, "a"), "a");
  let count = 0;
  let layer = [root];
  const depth = 5;
  for (let d = 0; d < depth; d++) {
    const next = new Map<string, State>();
    for (const s of layer) {
      const t = task(s, "a");
      const sub = t.stages[0]!.activeSubmissionId ?? 1;
      const actions: [Action, Actor][] = [
        [close("b"), assistant],
        [vote("a", sub, "pm"), worker("pm")],
        [
          {
            type: "task.stage.removeGate",
            taskId: "a",
            stageId: "s",
            gateId: "dep",
          },
          assistant,
        ],
        [{ type: "task.deactivate", taskId: "a", reason: "暂停" }, assistant],
        [{ type: "task.activate", taskId: "a" }, assistant],
        [
          {
            type: "task.raiseAndon",
            taskId: "a",
            stageId: "s",
            expectedTaskRev: t.rev,
            reason: "停线",
          },
          worker("dev"),
        ],
        [
          {
            type: "task.resolveAndon",
            taskId: "a",
            expectedAndonRev: t.andon?.atRev ?? 1,
            reason: "恢复",
          },
          assistant,
        ],
        [proposal(s, "a"), worker("dev")],
      ];
      for (const [a, actor] of actions) {
        count++;
        const r = one(s, envelope(s, actor), a);
        const end = r.ok ? r.state : s;
        next.set(JSON.stringify(end), end);
      }
    }
    layer = [...next.values()];
  }
  assert.equal(count, 2256);
  assert.equal(layer.length, 443);
  console.log(
    `有界搜索：深度=${depth}，每状态 8 个动作，尝试=${count}，末层不同状态=${layer.length}`,
  );
}

transitionContracts();
if (process.env.CORE_CONTRACTS_ONLY === "1") {
  console.log("路径与转换契约断言通过");
  process.exit(0);
}
scenarios();
designWitness();
rejectionMatrix();
bounded();
const lines = (process.env.CORE_REPLAY ?? "").split(",").filter(Boolean);
const runs = Number(lines[0] ?? 6000);
const seed = Number(lines[1] ?? 70129);
const path = lines[2];
assert(Number.isSafeInteger(runs) && runs > 0 && Number.isSafeInteger(seed));
ledgerOracle(seed);
const bases = [
  initial(g0),
  setup([...keys]),
  propose(activate(take(setup([...keys]), add("a", review("pm"))), "a"), "a"),
  propose(activate(take(setup([...keys]), add("a", check)), "a"), "a"),
  propose(
    activate(take(setup([...keys]), add("a", ledger("b", ["closed"]))), "a"),
    "a",
  ),
];
const atomic = token.map((x) => new Command([x], false));
const batch = fc
  .array(token, { minLength: 2, maxLength: 5 })
  .map((xs) => new Command(xs, true));
const arb = fc.commands([atomic, batch], { maxCommands: 43, size: "large" });
const randomStart = atomics;
fc.assert(
  fc.property(
    fc.integer({ min: 0, max: bases.length - 1 }),
    atomic,
    batch,
    arb,
    (start, first, second, commands) => {
      const state = bases[start]!;
      invariant(state);
      fc.modelRun(
        () => ({ model: { rev: state.squad.rev }, real: { state } }),
        [first, second, ...commands],
      );
    },
  ),
  { numRuns: runs, seed, ...(path === undefined ? {} : { path }) },
);
assert.deepEqual(seenAccept.size, 30);
assert.equal(directedRejections.size, 25);
assert([...seenReject].every((code) => directedRejections.has(code)));
console.log(
  `fast-check：种子=${seed}，序列=${runs}，逐条裁决=${atomics - randomStart}，批次=${batches}，拒绝批次=${failedBatches}`,
);
console.log(
  `成功动作种类=${seenAccept.size}/30；定向断言拒绝码=${[...directedRejections].sort().join(",")}`,
);
console.log("全部断言通过");
