import { existsSync, watch } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  SUBAGENT_ROLES,
  resolveEffectiveRoleModels,
  resolveLedgerDir,
} from "./config.mjs";
import { getContextFilePath } from "./context.mjs";
import { appendEvent, readEvents } from "./events.mjs";
import {
  compareWorkItemIds,
  getPendingDirectives,
  normalizeWorkItemId,
  reduceEvents,
} from "./tower.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));

function resolveSkillRoot() {
  // When bundled into lib/core.mjs, __dirname is <skillRoot>/lib; in src/, it is <skillRoot>/src.
  return resolve(__dirname, "..");
}

function getLedger(flags) {
  return resolveLedgerDir(flags.ledger, flags.project);
}

function loadState(ledgerDir) {
  const eventsPath = join(ledgerDir, "events.jsonl");
  if (!existsSync(eventsPath)) {
    throw new Error(`Project ledger not initialized (missing ${eventsPath}).`);
  }
  const events = readEvents(ledgerDir);
  return { events, state: reduceEvents(events) };
}

function printOut(flags, jsonValue, humanFormatter) {
  if (flags.json) {
    console.log(JSON.stringify(jsonValue, null, 2));
  } else {
    console.log(humanFormatter(jsonValue));
  }
}

export function computeNextAction(
  state,
  { ledgerDir, skillRoot = resolveSkillRoot(), maxRejections = 3 } = {},
) {
  const latestSeq = state.latestSeq ?? state.eventCount ?? 0;

  if (state.runner?.paused) {
    return {
      kind: "paused",
      reason: state.runner.reason || "Paused by PMO",
      latestSeq,
      parallelizable: [],
      needUserItems: [],
    };
  }

  const effectiveModels = resolveEffectiveRoleModels(state.roleModels);
  const allItems = [...state.workItems.values()].sort((a, b) =>
    compareWorkItemIds(a.id, b.id),
  );
  const incomplete = allItems.filter((wi) => !wi.complete);

  if (allItems.length === 0) {
    return {
      kind: "need-user",
      reason: "no-work-items",
      message: "No work items created yet. PMO should create a work item.",
      latestSeq,
      parallelizable: [],
      needUserItems: [],
    };
  }

  if (incomplete.length === 0) {
    return {
      kind: "done",
      completedCount: allItems.length,
      latestSeq,
      parallelizable: [],
      needUserItems: [],
    };
  }

  // Order leaves (items with no incomplete children) before blocked parents
  const ordered = [
    ...incomplete.filter((wi) => wi.incompleteChildren.length === 0),
    ...incomplete.filter((wi) => wi.incompleteChildren.length > 0),
  ];

  const dispatches = [];
  const needUsers = [];
  const escalations = [];

  for (const wi of ordered) {
    const activeStages = wi.stages.filter((s) => !s.skipped);
    const nextStage = activeStages.find((s) => s.status !== "approved");
    if (!nextStage) continue;

    if (nextStage.status === "blocked") {
      // Blocked by incomplete children; children will appear earlier in `ordered`
      continue;
    }

    if (
      nextStage.status === "rejected" &&
      nextStage.rejectionCount >= maxRejections
    ) {
      const latestRej =
        nextStage.rejections[nextStage.rejections.length - 1] || null;
      escalations.push({
        kind: "escalate",
        workItemId: wi.id,
        workItemTitle: wi.title,
        stage: nextStage.id,
        rejectionCount: nextStage.rejectionCount,
        latestReason: latestRej ? latestRej.reason : null,
        latestSeq,
      });
      continue;
    }

    if (
      nextStage.status === "pending" ||
      nextStage.status === "rejected" ||
      nextStage.status === "invalidated"
    ) {
      const role = nextStage.proposer;
      const pendingDirectives = getPendingDirectives(state, wi.id, role);
      const latestRej =
        nextStage.rejections[nextStage.rejections.length - 1] || null;
      dispatches.push({
        kind: "dispatch",
        action: "propose",
        workItemId: wi.id,
        workItemTitle: wi.title,
        stage: nextStage.id,
        deliverable: nextStage.deliverable,
        status: nextStage.status,
        role,
        model: effectiveModels[role]?.model || null,
        skillPath: join(skillRoot, "skills", role, "SKILL.md"),
        cliPath: join(skillRoot, "skills", role, "bin", `${role}.mjs`),
        contextPath: ledgerDir
          ? getContextFilePath(ledgerDir, wi.id, role)
          : null,
        pendingDirectives,
        rejectionReason: latestRej ? latestRej.reason : null,
        latestSeq,
      });
      continue;
    }

    if (nextStage.status === "proposed") {
      const nonUserApprovers = nextStage.pendingApprovers.filter(
        (r) => r !== "user",
      );
      if (nonUserApprovers.length > 0) {
        const role = nonUserApprovers[0];
        const pendingDirectives = getPendingDirectives(state, wi.id, role);
        dispatches.push({
          kind: "dispatch",
          action: "review",
          workItemId: wi.id,
          workItemTitle: wi.title,
          stage: nextStage.id,
          deliverable: nextStage.deliverable,
          cid: nextStage.currentCid,
          deliverablePath: ledgerDir
            ? join(ledgerDir, "work-items", wi.id, nextStage.deliverable)
            : null,
          role,
          model: effectiveModels[role]?.model || null,
          skillPath: join(skillRoot, "skills", role, "SKILL.md"),
          cliPath: join(skillRoot, "skills", role, "bin", `${role}.mjs`),
          contextPath: ledgerDir
            ? getContextFilePath(ledgerDir, wi.id, role)
            : null,
          pendingDirectives,
          latestSeq,
        });
      } else if (nextStage.pendingApprovers.includes("user")) {
        needUsers.push({
          kind: "need-user",
          reason: "stage-approval",
          workItemId: wi.id,
          workItemTitle: wi.title,
          stage: nextStage.id,
          cid: nextStage.currentCid,
          deliverablePath: ledgerDir
            ? join(ledgerDir, "work-items", wi.id, nextStage.deliverable)
            : null,
          latestSeq,
        });
      }
    }
  }

  if (escalations.length > 0) {
    return {
      ...escalations[0],
      parallelizable: dispatches,
      needUserItems: needUsers,
    };
  }
  if (dispatches.length > 0) {
    return {
      ...dispatches[0],
      parallelizable: dispatches,
      needUserItems: needUsers,
    };
  }
  if (needUsers.length > 0) {
    return {
      ...needUsers[0],
      parallelizable: [],
      needUserItems: needUsers,
    };
  }

  return {
    kind: "need-user",
    reason: "stalled",
    message: "No dispatchable stages found; PMO inspection required.",
    latestSeq,
    parallelizable: [],
    needUserItems: [],
  };
}

export function enforceDirectivesPiggyback({
  ledgerDir,
  state,
  workItemId,
  role,
  flags,
}) {
  if (!SUBAGENT_ROLES.includes(role)) {
    return { blocked: false, ackedUpTo: null, pendingDirectives: [] };
  }
  const pending = getPendingDirectives(state, workItemId, role);
  if (pending.length === 0) {
    return { blocked: false, ackedUpTo: null, pendingDirectives: [] };
  }
  const latestDirectiveSeq = pending[pending.length - 1].seq;
  const rawAck = flags["ack-directives"];
  let ackSeq = null;
  if (rawAck === true || rawAck === "all") {
    ackSeq = latestDirectiveSeq;
  } else if (rawAck !== undefined && rawAck !== false) {
    const parsed = Number.parseInt(String(rawAck), 10);
    if (Number.isInteger(parsed)) ackSeq = parsed;
  }

  if (ackSeq === null || ackSeq < latestDirectiveSeq) {
    const payload = {
      status: "NEW_DIRECTIVES",
      workItemId,
      role,
      latestDirectiveSeq,
      pendingDirectives: pending.map((d) => ({
        seq: d.seq,
        id: d.id,
        text: d.text,
        ts: d.ts,
      })),
      hint: `Review the human directive(s) above, adjust your work if needed, then re-run with --ack-directives ${latestDirectiveSeq}.`,
    };
    printOut(flags, payload, (r) => {
      const lines = [
        `NEW_DIRECTIVES: ${r.pendingDirectives.length} unacknowledged directive(s) for work item ${r.workItemId} (${r.role}):`,
      ];
      for (const d of r.pendingDirectives) {
        lines.push(`  - [seq=${d.seq} ${d.id}] ${d.text}`);
      }
      lines.push(`Next: ${r.hint}`);
      return lines.join("\n");
    });
    process.exitCode = 1;
    return { blocked: true, ackedUpTo: null, pendingDirectives: pending };
  }

  appendEvent(ledgerDir, {
    type: "directive.acked",
    actor: role,
    payload: {
      workItemId,
      role,
      upToSeq: ackSeq,
    },
  });
  return { blocked: false, ackedUpTo: ackSeq, pendingDirectives: [] };
}

export async function actionAddDirective({ flags, actor }) {
  const ledgerDir = getLedger(flags);
  const { state } = loadState(ledgerDir);
  const workItemId =
    typeof flags["work-item"] === "string" && flags["work-item"].trim()
      ? normalizeWorkItemId(flags["work-item"])
      : null;
  if (workItemId && !state.workItems.has(workItemId)) {
    throw new Error(`Work item "${workItemId}" does not exist.`);
  }
  const role = String(flags.role || "all")
    .trim()
    .toLowerCase();
  if (role !== "all" && !SUBAGENT_ROLES.includes(role)) {
    throw new Error(
      `Invalid --role "${role}". Valid values: all, ${SUBAGENT_ROLES.join(", ")}`,
    );
  }
  const text = typeof flags.text === "string" ? flags.text.trim() : "";
  if (!text) {
    throw new Error("Missing required option --text <directive text>.");
  }

  const event = appendEvent(ledgerDir, {
    type: "directive.added",
    actor,
    payload: {
      workItemId,
      role,
      text,
    },
  });

  printOut(
    flags,
    {
      seq: event.seq,
      id: `dir-${event.seq}`,
      workItemId,
      role,
      text,
      event,
    },
    (r) =>
      `Added directive dir-${r.seq} (workItem=${r.workItemId || "all"}, role=${r.role}): ${r.text}`,
  );
}

export async function actionPauseRunner({ flags, actor }) {
  const ledgerDir = getLedger(flags);
  loadState(ledgerDir);
  const reason =
    typeof flags.reason === "string" && flags.reason.trim()
      ? flags.reason.trim()
      : "Paused by PMO";
  const event = appendEvent(ledgerDir, {
    type: "runner.paused",
    actor,
    payload: { reason },
  });
  printOut(
    flags,
    { paused: true, reason, event },
    (r) => `Runner paused (seq=${r.event.seq}): ${r.reason}`,
  );
}

export async function actionResumeRunner({ flags, actor }) {
  const ledgerDir = getLedger(flags);
  loadState(ledgerDir);
  const reason =
    typeof flags.reason === "string" && flags.reason.trim()
      ? flags.reason.trim()
      : "Resumed by PMO";
  const event = appendEvent(ledgerDir, {
    type: "runner.resumed",
    actor,
    payload: { reason },
  });
  printOut(
    flags,
    { paused: false, reason, event },
    (r) => `Runner resumed (seq=${r.event.seq}): ${r.reason}`,
  );
}

export async function actionNextAction({ flags }) {
  const ledgerDir = getLedger(flags);
  const { state } = loadState(ledgerDir);
  const maxRejections = flags["max-rejections"]
    ? Number.parseInt(String(flags["max-rejections"]), 10)
    : 3;
  const action = computeNextAction(state, {
    ledgerDir,
    maxRejections:
      Number.isInteger(maxRejections) && maxRejections > 0 ? maxRejections : 3,
  });

  printOut(flags, action, (a) => {
    if (a.kind === "done") {
      return `NEXT_ACTION: DONE (${a.completedCount} work item(s) complete, seq=${a.latestSeq})`;
    }
    if (a.kind === "paused") {
      return `NEXT_ACTION: PAUSED (${a.reason}, seq=${a.latestSeq})`;
    }
    if (a.kind === "escalate") {
      return `NEXT_ACTION: ESCALATE wi=${a.workItemId} stage=${a.stage} rejections=${a.rejectionCount} (${a.latestReason || "no reason"})`;
    }
    if (a.kind === "need-user") {
      return `NEXT_ACTION: NEED_USER (${a.reason}) wi=${a.workItemId || "-"} stage=${a.stage || "-"} cid=${a.cid || "-"}`;
    }
    return [
      `NEXT_ACTION: DISPATCH (${a.action}) wi=${a.workItemId} stage=${a.stage} role=${a.role} model=${a.model || "auto"}`,
      `  skill:   ${a.skillPath}`,
      `  cli:     ${a.cliPath}`,
      `  context: ${a.contextPath}`,
      a.pendingDirectives.length > 0
        ? `  directives: ${a.pendingDirectives.length} pending`
        : null,
    ]
      .filter(Boolean)
      .join("\n");
  });
}

function parseFilterSet(raw) {
  if (!raw) {
    return new Set([
      "need-user",
      "work-item-complete",
      "escalate",
      "paused",
      "stage.rejected",
    ]);
  }
  return new Set(
    String(raw)
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

function evaluateWaitMatch(ledgerDir, afterSeq, filters, maxRejections) {
  const events = readEvents(ledgerDir);
  const newEvents = events.filter((e) => e.seq > afterSeq);
  if (newEvents.length === 0) return null;

  const state = reduceEvents(events);
  const next = computeNextAction(state, { ledgerDir, maxRejections });
  const reasons = [];

  if (filters.has("all")) {
    reasons.push("all");
  }
  for (const ev of newEvents) {
    if (filters.has(ev.type)) {
      reasons.push(`event:${ev.type}@${ev.seq}`);
    }
  }
  const prevState = reduceEvents(events.filter((e) => e.seq <= afterSeq));
  const prevNext = computeNextAction(prevState, { ledgerDir, maxRejections });

  if (filters.has("need-user")) {
    const prevNeedKeys = new Set(
      (prevNext.needUserItems || []).map(
        (n) => `${n.workItemId}:${n.stage}:${n.cid || ""}`,
      ),
    );
    for (const item of next.needUserItems || []) {
      const key = `${item.workItemId}:${item.stage}:${item.cid || ""}`;
      if (!prevNeedKeys.has(key)) {
        reasons.push(`need-user:${item.workItemId}:${item.stage}`);
      }
    }
    if (
      reasons.length === 0 &&
      next.kind === "need-user" &&
      prevNext.kind !== "need-user"
    ) {
      reasons.push(`need-user:${next.workItemId || "-"}:${next.stage || "-"}`);
    }
  }
  if (filters.has("escalate") && next.kind === "escalate") {
    reasons.push(`escalate:${next.workItemId}:${next.stage}`);
  }
  if (filters.has("paused") && next.kind === "paused") {
    reasons.push("paused");
  }
  if (filters.has("done") && next.kind === "done") {
    reasons.push("done");
  }
  if (filters.has("work-item-complete")) {
    for (const [id, wi] of state.workItems.entries()) {
      const prevWi = prevState.workItems.get(id);
      if (wi.complete && (!prevWi || !prevWi.complete)) {
        reasons.push(`work-item-complete:${id}`);
      }
    }
  }

  if (reasons.length === 0) return null;
  return {
    matched: true,
    timedOut: false,
    afterSeq,
    latestSeq: state.latestSeq,
    reasons: [...new Set(reasons)],
    newEvents,
    nextAction: next,
  };
}

export async function actionWaitEvent({ flags }) {
  const ledgerDir = getLedger(flags);
  const { state: initialState } = loadState(ledgerDir);
  const afterSeq =
    flags["after-seq"] !== undefined
      ? Number.parseInt(String(flags["after-seq"]), 10)
      : initialState.latestSeq;
  if (!Number.isInteger(afterSeq) || afterSeq < 0) {
    throw new Error("--after-seq must be a non-negative integer.");
  }
  const timeoutSec = flags.timeout !== undefined ? Number(flags.timeout) : 300;
  const maxRejections = flags["max-rejections"]
    ? Number.parseInt(String(flags["max-rejections"]), 10)
    : 3;
  const filters = parseFilterSet(flags.filter);
  const eventsPath = join(ledgerDir, "events.jsonl");

  // Immediate check before blocking (avoid race)
  const immediate = evaluateWaitMatch(
    ledgerDir,
    afterSeq,
    filters,
    maxRejections,
  );
  if (immediate) {
    printOut(
      flags,
      immediate,
      (r) =>
        `WAIT_EVENT MATCHED (seq=${r.latestSeq}): ${r.reasons.join(", ")} | next=${r.nextAction.kind}`,
    );
    return;
  }

  const result = await new Promise((resolveWait) => {
    let settled = false;
    let watcher = null;
    let timer = null;
    let poller = null;

    function finish(payload) {
      if (settled) return;
      settled = true;
      if (watcher) {
        try {
          watcher.close();
        } catch {
          // ignore
        }
      }
      if (timer) clearTimeout(timer);
      if (poller) clearInterval(poller);
      resolveWait(payload);
    }

    function probe() {
      try {
        const hit = evaluateWaitMatch(
          ledgerDir,
          afterSeq,
          filters,
          maxRejections,
        );
        if (hit) finish(hit);
      } catch {
        // File might be mid-append; retry on next event/tick
      }
    }

    try {
      watcher = watch(eventsPath, () => probe());
    } catch {
      // Fallback to poller only if fs.watch fails
    }
    poller = setInterval(probe, 500);

    if (Number.isFinite(timeoutSec) && timeoutSec > 0) {
      timer = setTimeout(() => {
        const { state: nowState } = loadState(ledgerDir);
        finish({
          matched: false,
          timedOut: true,
          afterSeq,
          latestSeq: nowState.latestSeq,
          reasons: [],
          newEvents: [],
          nextAction: computeNextAction(nowState, { ledgerDir, maxRejections }),
        });
      }, timeoutSec * 1000);
    }
  });

  printOut(flags, result, (r) =>
    r.matched
      ? `WAIT_EVENT MATCHED (seq=${r.latestSeq}): ${r.reasons.join(", ")} | next=${r.nextAction.kind}`
      : `WAIT_EVENT TIMEOUT (seq=${r.latestSeq}, next=${r.nextAction.kind})`,
  );
}
