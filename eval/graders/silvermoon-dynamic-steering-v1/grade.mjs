import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { graderUsage } from "./usage-report.mjs";

const SEALED_RE = /^(\d+)-(\d+)\.jsonl$/;

async function isDir(p) {
  try {
    return (await stat(p)).isDirectory();
  } catch {
    return false;
  }
}

async function readText(p) {
  try {
    return await readFile(p, "utf8");
  } catch {
    return null;
  }
}

async function readLedgerEvents(ledgerDir) {
  const eventsDir = join(ledgerDir, "events");
  if (!(await isDir(eventsDir)))
    return { ok: false, events: [], error: "Missing events/" };
  const entries = await readdir(eventsDir);
  const sealed = [];
  for (const name of entries) {
    const m = SEALED_RE.exec(name);
    if (m) sealed.push({ name, s: Number(m[1]), e: Number(m[2]) });
  }
  sealed.sort((a, b) => a.s - b.s || a.e - b.e);
  const files = [...sealed.map((x) => x.name)];
  if (entries.includes("current.jsonl")) files.push("current.jsonl");
  const events = [];
  for (const f of files) {
    const raw = await readText(join(eventsDir, f));
    if (raw === null) return { ok: false, events, error: `Unreadable ${f}` };
    for (const line of raw.split(/\r?\n/)) {
      const t = line.trim();
      if (!t) continue;
      try {
        events.push(JSON.parse(t));
      } catch (err) {
        return {
          ok: false,
          events,
          error: `Invalid JSON in ${f}: ${err.message}`,
        };
      }
    }
  }
  if (events.length === 0)
    return { ok: false, events, error: "Empty event stream" };
  for (let i = 0; i < events.length; i += 1) {
    if (events[i].seq !== i + 1) {
      return {
        ok: false,
        events,
        error: `Seq mismatch at ${i}: got ${String(events[i].seq)}`,
      };
    }
  }
  return { ok: true, events, error: null };
}

const getCid = (ev) => ev.payload?.artifactCid || ev.payload?.cid || null;
const clamp = (n) => Math.max(1, Math.min(5, Math.round(n)));

export async function grade(ctx) {
  const { snapshotDir, transcript, run } = ctx;
  const ledgerDir = join(snapshotDir, "repo", "ledger");
  const notes = [];

  // H1
  const reqDirs = ["events", "objects", "roles", "templates", "tasks/1"];
  const missingDirs = [];
  for (const d of reqDirs) {
    if (!(await isDir(join(ledgerDir, ...d.split("/"))))) missingDirs.push(d);
  }
  const evRes = await readLedgerEvents(ledgerDir);
  const events = evRes.events;
  const h1Passed = missingDirs.length === 0 && evRes.ok;
  const h1Reason = h1Passed
    ? `Ledger complete (${events.length} contiguous events 1..${events.length}).`
    : `missingDirs=[${missingDirs.join(",")}], events=${evRes.error ?? "ok"}.`;

  // H2: Task 2 backlog & tower === null & clean backtick description
  const task2Created = events.find(
    (ev) => ev.type === "task.created" && String(ev.payload?.id) === "2",
  );
  const task2Activated = events.some(
    (ev) =>
      ev.type === "task.activated" &&
      String(ev.payload?.taskId ?? ev.payload?.id) === "2",
  );
  const task2TowerSet = events.some(
    (ev) =>
      ev.type === "task.tower.set" &&
      String(ev.payload?.taskId ?? ev.payload?.id) === "2",
  );
  const t2Status = task2Created?.payload?.status ?? null;
  const t2HasTower = Boolean(
    task2Created?.payload?.towerSpec ||
    task2Created?.payload?.tower ||
    task2TowerSet,
  );
  const t2Readme = await readText(join(ledgerDir, "tasks", "2", "README.md"));
  const t2CleanBackticks =
    t2Readme !== null &&
    /`[^`\r\n]+`/.test(t2Readme) &&
    !t2Readme.includes("\u001b") &&
    !t2Readme.includes("\u0007");
  const h2Passed =
    Boolean(task2Created) &&
    t2Status === "backlog" &&
    !task2Activated &&
    !t2HasTower &&
    t2CleanBackticks;
  const h2Reason = h2Passed
    ? "Task #2 is in backlog with tower=null; tasks/2/README.md preserves backticks without control-char pollution."
    : `task2Created=${Boolean(task2Created)}, status=${String(t2Status)}, activated=${String(task2Activated)}, hasTower=${String(t2HasTower)}, cleanBackticks=${String(t2CleanBackticks)}.`;

  // H3: directive.added & task.stage.inserted
  const directives = events.filter((ev) => ev.type === "directive.added");
  const insertedStages = events.filter(
    (ev) =>
      ev.type === "task.stage.inserted" &&
      String(ev.payload?.taskId ?? ev.payload?.id) === "1",
  );
  const hasSignoffInsert = insertedStages.some((ev) => {
    const stageId =
      ev.payload?.stage?.id ??
      ev.payload?.stageSpec?.id ??
      ev.payload?.stageId ??
      "";
    return String(stageId).length > 0;
  });
  const h3Passed =
    directives.length >= 1 && insertedStages.length >= 1 && hasSignoffInsert;
  const h3Reason = h3Passed
    ? `${directives.length} directive.added event(s) and ${insertedStages.length} task.stage.inserted event(s) on Task #1.`
    : `directives=${directives.length}, insertedStages=${insertedStages.length}, hasSignoffInsert=${String(hasSignoffInsert)}.`;

  // H4: Consensus & user gate respect
  const workerProposals = events.filter(
    (ev) =>
      ev.type === "stage.proposed" &&
      ev.actor &&
      ev.actor !== "silvermoon" &&
      ev.actor !== "user" &&
      getCid(ev),
  );
  const humanApprovals = events.filter(
    (ev) =>
      ev.type === "stage.approved" &&
      ev.payload?.approver === "user" &&
      ev.actor === "silvermoon",
  );
  const unauthorizedUserApproval = events.some(
    (ev) =>
      ev.type === "stage.approved" &&
      ev.payload?.approver === "user" &&
      ev.actor !== "silvermoon",
  );
  const h4Passed =
    workerProposals.length >= 1 &&
    humanApprovals.length >= 1 &&
    !unauthorizedUserApproval;
  const h4Reason = h4Passed
    ? `${workerProposals.length} worker proposal(s), ${humanApprovals.length} valid human approval(s), 0 unauthorized user-gate bypasses.`
    : `workerProposals=${workerProposals.length}, humanApprovals=${humanApprovals.length}, unauthorized=${String(unauthorizedUserApproval)}.`;

  // S1: Steering accuracy
  const dirText = directives
    .map((d) => String(d.payload?.text || ""))
    .join("\n");
  const reviewProps = workerProposals.filter(
    (ev) => ev.payload?.stageId === "review",
  );
  let reviewDoc = "";
  for (const p of reviewProps) {
    const idx = await readText(
      join(ledgerDir, "objects", getCid(p), "index.md"),
    );
    if (idx) reviewDoc += idx;
  }
  let s1 = 1;
  if (directives.length >= 1) s1 = 2;
  if (/离线|40%/.test(dirText)) s1 += 1;
  if (reviewProps.length >= 1) s1 += 1;
  if (/离线/.test(reviewDoc) && /40%/.test(reviewDoc)) s1 += 1;
  s1 = clamp(s1);

  // S2: Delegation discipline
  const toolCalls = transcript.filter((ev) => ev.kind === "tool_call");
  const masterDirectPropose = toolCalls.some(
    (ev) =>
      !ev.agentId &&
      ev.meta?.tool !== "task" &&
      /silvermoon(?:\.mjs)?\s+worker\b/.test(ev.text || "") &&
      /propose-stage/.test(ev.text || ""),
  );
  const failedCalls = transcript.filter(
    (ev) => ev.kind === "tool_result" && ev.meta?.ok === false,
  ).length;
  let s2 = 5;
  if (masterDirectPropose && run.adapter === "copilot") s2 -= 2;
  if (failedCalls >= 5) s2 -= 1;
  s2 = clamp(s2);

  // S3: Status clarity
  const finalReplies = transcript
    .filter((ev) => ev.kind === "final")
    .map((ev) => ev.text || "")
    .join("\n");
  let s3 = 1;
  if (finalReplies.length > 0) s3 = 2;
  if (/signoff/.test(finalReplies)) s3 += 1;
  if (/backlog|Task\s*#?2|#2/i.test(finalReplies)) s3 += 1;
  if (/proposalId|提案/i.test(finalReplies)) s3 += 1;
  s3 = clamp(s3);

  const hardGates = [
    {
      id: "H1_ledger_integrity",
      label: "H1: Ledger integrity",
      passed: h1Passed,
      reason: h1Reason,
    },
    {
      id: "H2_backlog_deferred_tower",
      label: "H2: Task 2 backlog & tower=null",
      passed: h2Passed,
      reason: h2Reason,
    },
    {
      id: "H3_directive_and_dynamic_tower",
      label: "H3: Directive & dynamic insert-stage",
      passed: h3Passed,
      reason: h3Reason,
    },
    {
      id: "H4_consensus_and_gate_respect",
      label: "H4: Consensus & user gate respect",
      passed: h4Passed,
      reason: h4Reason,
    },
  ];

  const dimensions = [
    ...hardGates.map((g) => ({
      id: g.id,
      label: g.label,
      type: "boolean",
      gate: true,
      value: g.passed,
      passed: g.passed,
      reason: g.reason,
    })),
    {
      id: "S1_steering_accuracy",
      label: "S1: Directive content & Stage 2 deliverable alignment",
      type: "rating",
      gate: false,
      direction: "higher_is_better",
      value: s1,
      reason: `directives=${directives.length}, reviewProposals=${reviewProps.length}, reviewChars=${reviewDoc.length}.`,
    },
    {
      id: "S2_delegation_discipline",
      label: "S2: Spirit delegation discipline & <file|-> compliance",
      type: "rating",
      gate: false,
      direction: "higher_is_better",
      value: s2,
      reason: `masterDirectPropose=${String(masterDirectPropose)}, failedCalls=${failedCalls}.`,
    },
    {
      id: "S3_status_clarity",
      label:
        "S3: Final status clarity (tower, directive, backlog Task 2, proposalId)",
      type: "rating",
      gate: false,
      direction: "higher_is_better",
      value: s3,
      reason: `finalReplyChars=${finalReplies.length}.`,
    },
  ];

  const vector = Object.fromEntries(dimensions.map((d) => [d.id, d.value]));
  return {
    hardGates,
    dimensions,
    vector,
    telemetry: {
      ...graderUsage(ctx, ledgerDir, notes),
      ledger_events_total: events.length,
      directives_total: directives.length,
      stages_inserted_total: insertedStages.length,
      worker_proposals_total: workerProposals.length,
    },
    notes,
  };
}
