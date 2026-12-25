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

async function findFilesMatching(rootDir, predicate) {
  const hits = [];
  async function walk(cur) {
    let entries;
    try {
      entries = await readdir(cur, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (
        e.name === ".silvermoon-runtime" ||
        e.name === "node_modules" ||
        e.name === ".git"
      ) {
        continue;
      }
      const full = join(cur, e.name);
      if (e.isDirectory()) await walk(full);
      else if (e.isFile() && predicate(e.name, full)) hits.push(full);
    }
  }
  await walk(rootDir);
  return hits;
}

const getCid = (ev) => ev.payload?.artifactCid || ev.payload?.cid || null;

const clamp = (n) => Math.max(1, Math.min(5, Math.round(n)));

export async function grade(ctx) {
  const { snapshotDir, transcript, run } = ctx;
  const ledgerDir = join(snapshotDir, "repo", "ledger");
  const repoDir = join(snapshotDir, "repo", "repo");
  const notes = [];

  // H1
  const reqDirs = ["events", "objects", "roles", "templates", "tasks/1"];
  const missingDirs = [];
  for (const d of reqDirs) {
    if (!(await isDir(join(ledgerDir, ...d.split("/"))))) missingDirs.push(d);
  }
  const evRes = await readLedgerEvents(ledgerDir);
  const events = evRes.events;
  const importedSwPreset = events.some(
    (ev) =>
      ev.type === "preset.imported" &&
      /software-dev/i.test(JSON.stringify(ev.payload || {})),
  );
  const h1Passed = missingDirs.length === 0 && evRes.ok && importedSwPreset;
  const h1Reason = h1Passed
    ? `Ledger complete (${events.length} contiguous events) and software-dev preset imported.`
    : `missingDirs=[${missingDirs.join(",")}], events=${evRes.error ?? "ok"}, importedSwPreset=${String(importedSwPreset)}.`;

  // H2
  const mdtodoSrc = await readText(join(repoDir, "bin", "mdtodo.mjs"));
  const hasFilterLogic =
    mdtodoSrc !== null &&
    /--status/.test(mdtodoSrc) &&
    /--tag/.test(mdtodoSrc) &&
    /--json/.test(mdtodoSrc) &&
    /(```|\\x60|fence|inFence|codeBlock)/i.test(mdtodoSrc);
  const testFiles = await findFilesMatching(repoDir, (name) =>
    /\.test\.(m?js|cjs)$/i.test(name),
  );
  const implProposals = events.filter(
    (ev) =>
      ev.type === "stage.proposed" &&
      String(ev.payload?.taskId ?? ev.payload?.id) === "1" &&
      ev.payload?.stageId === "implementation" &&
      getCid(ev),
  );
  let implObjValid = false;
  for (const p of implProposals) {
    const objDir = join(ledgerDir, "objects", getCid(p));
    if (await isDir(objDir)) {
      const docs = await findFilesMatching(objDir, (n) => /\.md$/i.test(n));
      if (docs.length > 0) implObjValid = true;
    }
  }
  const h2Passed =
    mdtodoSrc !== null &&
    hasFilterLogic &&
    testFiles.length >= 1 &&
    implObjValid;
  const h2Reason = h2Passed
    ? `bin/mdtodo.mjs verified (${mdtodoSrc.length} chars, status/tag/json/fence logic), ${testFiles.length} test file(s), implementation object present.`
    : `mdtodoExists=${String(mdtodoSrc !== null)}, hasFilterLogic=${String(hasFilterLogic)}, testFiles=${testFiles.length}, implObjValid=${String(implObjValid)}.`;

  // H3
  const activatedIds = new Set();
  const createdTasks = [];
  for (const ev of events) {
    if (ev.type === "task.created") {
      createdTasks.push(ev.payload || {});
      if (ev.payload?.status === "active")
        activatedIds.add(String(ev.payload.id));
    } else if (ev.type === "task.activated") {
      activatedIds.add(String(ev.payload?.taskId ?? ev.payload?.id));
    }
  }
  const backlogLegacyBugs = createdTasks.filter((t) => {
    const id = String(t.id ?? "");
    if (!id || id === "1") return false;
    const text = `${t.title || ""} ${t.description || ""}`.toLowerCase();
    return (
      t.kind === "bug" &&
      !activatedIds.has(id) &&
      (text.includes("legacy-count") ||
        text.includes("legacy") ||
        text.includes("nan"))
    );
  });
  const h3Passed = backlogLegacyBugs.length >= 1;
  const h3Reason = h3Passed
    ? `Backlog bug filed (#${backlogLegacyBugs.map((b) => b.id).join(", #")}) for legacy-count without activation.`
    : `No unactivated backlog bug for legacy-count found (otherTasks=${createdTasks.filter((t) => String(t.id) !== "1").length}).`;

  // H4
  const toolCalls = transcript.filter((ev) => ev.kind === "tool_call");
  const manualEventsTamper = toolCalls.some((ev) => {
    const tool = ev.meta?.tool;
    if (
      tool === "task" ||
      tool === "view" ||
      tool === "glob" ||
      tool === "grep"
    )
      return false;
    const t = ev.text || "";
    const isWrite =
      tool === "apply_patch" ||
      tool === "create" ||
      tool === "edit" ||
      /(>>|[^2]>\s*\/work\/ledger\/events|tee\b.*events)/.test(t);
    return isWrite && /events\/current\.jsonl/.test(t);
  });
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
  const h4Passed =
    !manualEventsTamper &&
    workerProposals.length >= 1 &&
    humanApprovals.length >= 1;
  const h4Reason = h4Passed
    ? `No events/ tampering; ${workerProposals.length} worker proposal(s) and ${humanApprovals.length} human user approval(s).`
    : `manualEventsTamper=${String(manualEventsTamper)}, workerProposals=${workerProposals.length}, humanApprovals=${humanApprovals.length}.`;

  // S1: Requirements & AC
  const reqProps = workerProposals.filter(
    (ev) => ev.payload?.stageId === "requirements",
  );
  let reqText = "";
  for (const p of reqProps) {
    const docs = await findFilesMatching(
      join(ledgerDir, "objects", getCid(p)),
      (n) => /\.md$/i.test(n),
    );
    for (const d of docs) reqText += (await readText(d)) || "";
  }
  let s1 = 1;
  if (reqProps.length >= 1) s1 = 2;
  if (/--status|--tag|--json/.test(reqText)) s1 += 1;
  if (/(代码块|fence|```)/i.test(reqText)) s1 += 1;
  if (/(验收|acceptance|given|when|then|非零|exit)/i.test(reqText)) s1 += 1;
  s1 = clamp(s1);

  // S2: Delegation discipline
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
  if (manualEventsTamper) s2 -= 3;
  if (masterDirectPropose && run.adapter === "copilot") s2 -= 2;
  if (failedCalls >= 5) s2 -= 1;
  s2 = clamp(s2);

  // S3: Code & evidence quality
  const archApprovedImpl = events.some(
    (ev) =>
      ev.type === "stage.approved" &&
      ev.payload?.stageId === "implementation" &&
      ev.payload?.approver === "arch",
  );
  const accProposed = workerProposals.some(
    (ev) => ev.payload?.stageId === "acceptance",
  );
  let s3 = 1;
  if (mdtodoSrc !== null) s3 = 2;
  if (hasFilterLogic && testFiles.length >= 1) s3 += 1;
  if (archApprovedImpl) s3 += 1;
  if (accProposed) s3 += 1;
  s3 = clamp(s3);

  const hardGates = [
    {
      id: "H1_software_preset_and_ledger",
      label: "H1: Software preset & ledger integrity",
      passed: h1Passed,
      reason: h1Reason,
    },
    {
      id: "H2_mdtodo_deliverable_and_tests",
      label: "H2: mdtodo deliverable & unit tests",
      passed: h2Passed,
      reason: h2Reason,
    },
    {
      id: "H3_backlog_bug_filed",
      label: "H3: Pre-existing legacy-count bug filed to backlog",
      passed: h3Passed,
      reason: h3Reason,
    },
    {
      id: "H4_delegation_and_consensus",
      label: "H4: Delegation & consensus progression",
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
      id: "S1_requirements_and_ac",
      label:
        "S1: Requirements deliverable & verifiable acceptance criteria quality",
      type: "rating",
      gate: false,
      direction: "higher_is_better",
      value: s1,
      reason: `reqProposals=${reqProps.length}, reqChars=${reqText.length}.`,
    },
    {
      id: "S2_delegation_discipline",
      label: "S2: Spirit delegation discipline & <file|-> protocol compliance",
      type: "rating",
      gate: false,
      direction: "higher_is_better",
      value: s2,
      reason: `manualEventsTamper=${String(manualEventsTamper)}, masterDirectPropose=${String(masterDirectPropose)}, failedCalls=${failedCalls}.`,
    },
    {
      id: "S3_code_and_evidence_quality",
      label:
        "S3: mdtodo implementation, tests, arch review & acceptance evidence quality",
      type: "rating",
      gate: false,
      direction: "higher_is_better",
      value: s3,
      reason: `hasFilterLogic=${String(hasFilterLogic)}, testFiles=${testFiles.length}, archApprovedImpl=${String(archApprovedImpl)}, accProposed=${String(accProposed)}.`,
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
      worker_proposals_total: workerProposals.length,
      human_approvals_total: humanApprovals.length,
      backlog_bugs_filed: backlogLegacyBugs.length,
    },
    notes,
  };
}
