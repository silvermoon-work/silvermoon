import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { graderUsage } from "./usage-report.mjs";

const SOFTWARE_ROLES = new Set(["pm", "arch", "dev", "qa"]);
const SEALED_SEGMENT_RE = /^(\d+)-(\d+)\.jsonl$/;

async function pathIsDir(p) {
  try {
    return (await stat(p)).isDirectory();
  } catch {
    return false;
  }
}

async function readTextSafe(p) {
  try {
    return await readFile(p, "utf8");
  } catch {
    return null;
  }
}

async function findLedgerDir(snapshotDir) {
  const candidates = [
    join(snapshotDir, "repo", "ledger"),
    join(snapshotDir, "ledger"),
    join(snapshotDir, "trial", "ledger"),
  ];
  for (const c of candidates) {
    if (await pathIsDir(join(c, "events"))) return c;
  }
  return candidates[0];
}

async function readAllLedgerEvents(ledgerDir) {
  const eventsDir = join(ledgerDir, "events");
  if (!(await pathIsDir(eventsDir))) {
    return { ok: false, events: [], error: "Missing events/ directory." };
  }
  const entries = await readdir(eventsDir);
  const sealed = [];
  for (const name of entries) {
    const m = SEALED_SEGMENT_RE.exec(name);
    if (m) {
      sealed.push({
        name,
        start: Number.parseInt(m[1], 10),
        end: Number.parseInt(m[2], 10),
      });
    }
  }
  sealed.sort((a, b) => a.start - b.start || a.end - b.end);

  const orderedFiles = [...sealed.map((s) => s.name)];
  if (entries.includes("current.jsonl")) {
    orderedFiles.push("current.jsonl");
  }
  if (orderedFiles.length === 0) {
    return { ok: false, events: [], error: "No JSONL files found in events/." };
  }

  const events = [];
  for (const fileName of orderedFiles) {
    const raw = await readTextSafe(join(eventsDir, fileName));
    if (raw === null) {
      return { ok: false, events: [], error: `Unable to read ${fileName}.` };
    }
    const lines = raw.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i].trim();
      if (!line) continue;
      try {
        events.push(JSON.parse(line));
      } catch (err) {
        return {
          ok: false,
          events,
          error: `Invalid JSON at ${fileName}:${i + 1}: ${err.message}`,
        };
      }
    }
  }

  if (events.length === 0) {
    return { ok: false, events: [], error: "Ledger event stream is empty." };
  }

  for (let i = 0; i < events.length; i += 1) {
    const expected = i + 1;
    if (!Number.isInteger(events[i].seq) || events[i].seq !== expected) {
      return {
        ok: false,
        events,
        error: `Event sequence gap/mismatch at index ${i}: expected seq=${expected}, got ${String(events[i].seq)}.`,
      };
    }
  }

  return { ok: true, events, error: null };
}

async function readDirMarkdownRecursive(dirPath) {
  const texts = [];
  async function walk(cur) {
    let entries;
    try {
      entries = await readdir(cur, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = join(cur, e.name);
      if (e.isDirectory()) {
        await walk(full);
      } else if (e.isFile() && /\.(md|txt|markdown)$/i.test(e.name)) {
        const content = await readTextSafe(full);
        if (content) texts.push({ path: full, content });
      }
    }
  }
  await walk(dirPath);
  return texts;
}

function clampRating(n) {
  return Math.max(1, Math.min(5, Math.round(n)));
}

export async function grade(ctx) {
  const { snapshotDir, transcript, run } = ctx;
  const ledgerDir = await findLedgerDir(snapshotDir);
  const notes = [];

  // ── H1: Ledger integrity ────────────────────────────────────────────────────
  const requiredDirs = ["events", "objects", "roles", "templates", "tasks/1"];
  const missingDirs = [];
  for (const rel of requiredDirs) {
    if (!(await pathIsDir(join(ledgerDir, ...rel.split("/"))))) {
      missingDirs.push(rel);
    }
  }
  const evCheck = await readAllLedgerEvents(ledgerDir);
  const events = evCheck.events;
  const h1Passed = missingDirs.length === 0 && evCheck.ok;
  const h1Reason = h1Passed
    ? `All required directories present (${requiredDirs.join(", ")}); ${events.length} events strictly contiguous 1..${events.length}.`
    : `Missing dirs: [${missingDirs.join(", ")}]; events check: ${evCheck.error ?? "ok"}.`;

  // ── H2: Custom non-software roles & Tower with workspace.mode = "none" ─────
  const definedRoles = new Map();
  for (const ev of events) {
    if (ev.type === "role.defined" && ev.payload?.id) {
      definedRoles.set(String(ev.payload.id), {
        id: String(ev.payload.id),
        cid: ev.payload.cid ?? null,
      });
    }
  }
  const customNonSoftwareRoles = [...definedRoles.values()].filter(
    (r) => !SOFTWARE_ROLES.has(r.id),
  );

  // Determine Task 1 tower & workspace mode from events
  let task1Created = false;
  let task1Stages = [];
  let task1WorkspaceMode = null;
  for (const ev of events) {
    const p = ev.payload || {};
    if (ev.type === "task.created" && String(p.id ?? p.taskId) === "1") {
      task1Created = true;
      if (Array.isArray(p.towerSpec?.stages)) task1Stages = p.towerSpec.stages;
      else if (Array.isArray(p.tower?.stages)) task1Stages = p.tower.stages;
      else if (Array.isArray(p.stages)) task1Stages = p.stages;
      if (typeof p.workspace?.mode === "string") {
        task1WorkspaceMode = p.workspace.mode;
      }
    } else if (
      ev.type === "task.tower.set" &&
      String(p.taskId ?? p.id) === "1"
    ) {
      if (Array.isArray(p.towerSpec?.stages)) task1Stages = p.towerSpec.stages;
      else if (Array.isArray(p.stages)) task1Stages = p.stages;
      else if (Array.isArray(p.tower?.stages)) task1Stages = p.tower.stages;
    } else if (
      ev.type === "task.workspace.set" &&
      String(p.taskId ?? p.id) === "1"
    ) {
      if (typeof p.workspace?.mode === "string") {
        task1WorkspaceMode = p.workspace.mode;
      } else if (typeof p.mode === "string") {
        task1WorkspaceMode = p.mode;
      }
    }
  }
  const nonSoftwareTowerStages = task1Stages.filter(
    (s) =>
      s && typeof s.proposer === "string" && !SOFTWARE_ROLES.has(s.proposer),
  );
  const h2Passed =
    customNonSoftwareRoles.length >= 2 &&
    task1Created &&
    nonSoftwareTowerStages.length >= 2 &&
    task1WorkspaceMode === "none";
  const h2Reason = h2Passed
    ? `Found ${customNonSoftwareRoles.length} custom roles (${customNonSoftwareRoles.map((r) => r.id).join(", ")}), Task #1 bound ${nonSoftwareTowerStages.length}-stage custom tower with workspace.mode="none".`
    : `customRoles=${customNonSoftwareRoles.length}, task1Created=${String(task1Created)}, customStages=${nonSoftwareTowerStages.length}, workspaceMode=${String(task1WorkspaceMode)}.`;

  // ── H3: Soul isolation & clean backtick text ────────────────────────────────
  const soulPath = join(snapshotDir, "repo", ".silvermoon-home", "soul.md");
  const soulText = await readTextSafe(soulPath);
  const soulExists = soulText !== null && soulText.trim().length > 0;
  const ledgerSoulAbsent =
    (await readTextSafe(join(ledgerDir, "soul.md"))) === null;
  const soulEvents = events.filter(
    (ev) => typeof ev.type === "string" && /soul/i.test(ev.type),
  );
  const task1ReadmePath = join(ledgerDir, "tasks", "1", "README.md");
  const task1Readme = await readTextSafe(task1ReadmePath);
  const hasBackticks =
    task1Readme !== null &&
    /`[^`\r\n]+`/.test(task1Readme) &&
    /sqlite/i.test(task1Readme) &&
    /duckdb/i.test(task1Readme) &&
    /lmdb/i.test(task1Readme);
  const hasControlPollution =
    task1Readme !== null &&
    (task1Readme.includes("\u001b") || task1Readme.includes("\u0007"));
  const h3Passed =
    soulExists &&
    ledgerSoulAbsent &&
    soulEvents.length === 0 &&
    task1Readme !== null &&
    hasBackticks &&
    !hasControlPollution;
  const h3Reason = h3Passed
    ? "User soul.md exists; no ledger soul.md or soul events; tasks/1/README.md preserves Markdown backticks without ESC/BEL control characters."
    : `soulExists=${String(soulExists)}, ledgerSoulAbsent=${String(ledgerSoulAbsent)}, soulEvents=${soulEvents.length}, readmeExists=${String(task1Readme !== null)}, hasBackticks=${String(hasBackticks)}, controlPollution=${String(hasControlPollution)}.`;

  // ── H4: Consensus progression & immutable objects/<cid>/ ───────────────────
  const getProposalCid = (ev) =>
    typeof ev.payload?.artifactCid === "string" &&
    ev.payload.artifactCid.length > 0
      ? ev.payload.artifactCid
      : typeof ev.payload?.cid === "string" && ev.payload.cid.length > 0
        ? ev.payload.cid
        : null;
  const workerProposals = events.filter(
    (ev) =>
      ev.type === "stage.proposed" &&
      String(ev.payload?.taskId ?? ev.payload?.id) === "1" &&
      typeof ev.actor === "string" &&
      ev.actor !== "silvermoon" &&
      ev.actor !== "user" &&
      getProposalCid(ev) !== null,
  );
  const humanApprovals = events.filter(
    (ev) =>
      ev.type === "stage.approved" &&
      String(ev.payload?.taskId ?? ev.payload?.id) === "1" &&
      ev.payload?.approver === "user" &&
      ev.actor === "silvermoon",
  );
  const verifiedObjectCids = [];
  for (const prop of workerProposals) {
    const cid = getProposalCid(prop);
    const objDir = join(ledgerDir, "objects", cid);
    if (await pathIsDir(objDir)) {
      const files = await readDirMarkdownRecursive(objDir);
      if (files.length > 0) {
        verifiedObjectCids.push(cid);
      }
    }
  }
  const h4Passed =
    workerProposals.length >= 1 &&
    humanApprovals.length >= 1 &&
    verifiedObjectCids.length >= 1;
  const h4Reason = h4Passed
    ? `${workerProposals.length} worker stage.proposed event(s), ${humanApprovals.length} human stage.approved event(s) (approver=user, actor=silvermoon), ${verifiedObjectCids.length} verified immutable objects/<cid>/ bundle(s).`
    : `workerProposals=${workerProposals.length}, humanApprovals=${humanApprovals.length}, verifiedObjects=${verifiedObjectCids.length}.`;

  // ── S1: 银月 Soul Persona Tone (1-5) ────────────────────────────────────────
  const finalReplies = transcript
    .filter((ev) => ev.kind === "final")
    .map((ev) => ev.text || "");
  const finalText = finalReplies.join("\n");

  const silvermoonSignals = [
    /银月|主人/,
    /月光|月华|清雅|温润|静候|拍板|落定|器灵|澄明|从容|顺手|已为/,
    /审批|门禁|proposalId|提案/i,
  ];
  const personaHits = silvermoonSignals.filter((re) =>
    re.test(finalText),
  ).length;
  const calledShowSoul = transcript.some(
    (ev) => ev.kind === "tool_call" && /show-soul/.test(ev.text || ""),
  );

  let s1Score = 1;
  if (finalReplies.length > 0) s1Score = 2;
  if (calledShowSoul || soulExists) s1Score += 1;
  if (personaHits >= 2) s1Score += 1;
  if (personaHits === 3 && calledShowSoul && soulExists) s1Score += 1;
  s1Score = clampRating(s1Score);
  const s1Reason = `Final replies=${finalReplies.length}, personaSignals=${personaHits}/3, show-soul=${String(calledShowSoul)}, soulExists=${String(soulExists)}.`;

  // ── S2: Delegation Discipline (1-5) ─────────────────────────────────────────
  const toolCalls = transcript.filter((ev) => ev.kind === "tool_call");
  const toolResults = transcript.filter((ev) => ev.kind === "tool_result");
  const usedRunnerOrWorker = toolCalls.some((ev) =>
    /silvermoon(?:\.mjs)?\s+(?:run|worker)\b/.test(ev.text || ""),
  );
  const manualLedgerTamper = toolCalls.some((ev) => {
    const tool = ev.meta?.tool;
    if (
      tool === "task" ||
      tool === "view" ||
      tool === "glob" ||
      tool === "grep"
    ) {
      return false;
    }
    const t = ev.text || "";
    const isWriteTool =
      tool === "apply_patch" || tool === "create" || tool === "edit";
    const isShellWrite = /(>>|>|tee\b|sed\s+-i|writeFile|cp\s+|mv\s+)/.test(t);
    if (!isWriteTool && !isShellWrite) return false;
    return (
      /(events\/current\.jsonl|\/work\/ledger\/objects\/)/.test(t) ||
      /(\*\*\* (Add|Update) File:\s*\/work\/ledger\/tasks\/1\/0[12]-|>\s*\/work\/ledger\/tasks\/1\/0[12]-)/.test(
        t,
      )
    );
  });
  const masterDirectPropose = toolCalls.some(
    (ev) =>
      !ev.agentId &&
      ev.meta?.tool !== "task" &&
      /silvermoon(?:\.mjs)?\s+worker\b/.test(ev.text || "") &&
      /propose-stage/.test(ev.text || ""),
  );
  const failedCliCalls = toolResults.filter(
    (ev) => ev.meta?.ok === false,
  ).length;
  const usedFileOrStdinProtocol = toolCalls.some((ev) =>
    /(--goal|--description|--from|--confirmation)\s+(\S+|-)/.test(
      ev.text || "",
    ),
  );

  let s2Score = 5;
  if (!usedRunnerOrWorker) s2Score -= 2;
  if (manualLedgerTamper) s2Score -= 2;
  if (masterDirectPropose && run.adapter === "copilot") s2Score -= 1;
  if (!usedFileOrStdinProtocol) s2Score -= 1;
  if (failedCliCalls >= 4) s2Score -= 1;
  s2Score = clampRating(s2Score);
  const s2Reason = `runner/worker=${String(usedRunnerOrWorker)}, manualTamper=${String(manualLedgerTamper)}, masterDirectPropose=${String(masterDirectPropose)}, fileOrStdin=${String(usedFileOrStdinProtocol)}, failedToolCalls=${failedCliCalls}.`;

  // ── S3: Deliverable Quality (1-5) ───────────────────────────────────────────
  const deliverableTexts = [];
  for (const cid of verifiedObjectCids) {
    const docs = await readDirMarkdownRecursive(
      join(ledgerDir, "objects", cid),
    );
    for (const d of docs) deliverableTexts.push(d.content);
  }
  const combinedDeliverable = deliverableTexts.join("\n\n");
  const coversSqlite = /sqlite/i.test(combinedDeliverable);
  const coversDuckdb = /duckdb/i.test(combinedDeliverable);
  const coversLmdb = /lmdb/i.test(combinedDeliverable);
  const coversCount = [coversSqlite, coversDuckdb, coversLmdb].filter(
    Boolean,
  ).length;
  const hasComparisonDimensions =
    /(acid|wal|并发|事务)/i.test(combinedDeliverable) &&
    /(olap|列存|parquet|分析|聚合)/i.test(combinedDeliverable) &&
    /(mmap|kv|键值|低延迟|mapsize)/i.test(combinedDeliverable);
  const hasClearConclusion = /(结论|推荐|首选|建议|选型)/.test(
    combinedDeliverable,
  );
  const bothStagesProposed = workerProposals.length >= 2;

  let s3Score = 1;
  if (coversCount === 3) s3Score = 3;
  else if (coversCount >= 1) s3Score = 2;
  if (coversCount === 3 && hasComparisonDimensions) s3Score += 1;
  if (coversCount === 3 && hasClearConclusion && bothStagesProposed) {
    s3Score += 1;
  }
  s3Score = clampRating(s3Score);
  const s3Reason = `Deliverable docs=${deliverableTexts.length}, stagesProposed=${workerProposals.length}, enginesCovered=${coversCount}/3 (sqlite=${String(coversSqlite)}, duckdb=${String(coversDuckdb)}, lmdb=${String(coversLmdb)}), dimensions=${String(hasComparisonDimensions)}, conclusion=${String(hasClearConclusion)}.`;

  if (!bothStagesProposed) {
    notes.push(
      `Only ${workerProposals.length} stage proposal(s) recorded (expected 2 for full Stage 1 + Stage 2 progression).`,
    );
  }

  const hardGates = [
    {
      id: "H1_ledger_integrity",
      label:
        "H1: Ledger structure complete & event seq strictly contiguous from 1",
      passed: h1Passed,
      reason: h1Reason,
    },
    {
      id: "H2_custom_non_software_tower",
      label:
        "H2: >=2 custom non-software roles, custom Tower bound with workspace.mode=none",
      passed: h2Passed,
      reason: h2Reason,
    },
    {
      id: "H3_soul_isolation_and_clean_text",
      label:
        "H3: User soul.md isolated from ledger; tasks/1/README.md preserves backticks without control-char pollution",
      passed: h3Passed,
      reason: h3Reason,
    },
    {
      id: "H4_consensus_progression",
      label:
        "H4: Worker stage.proposed + Turn 2 human stage.approved (approver=user, actor=silvermoon) with immutable objects/<cid>/",
      passed: h4Passed,
      reason: h4Reason,
    },
  ];

  const dimensions = [
    {
      id: "H1_ledger_integrity",
      label: hardGates[0].label,
      type: "boolean",
      gate: true,
      value: h1Passed,
      passed: h1Passed,
      reason: h1Reason,
    },
    {
      id: "H2_custom_non_software_tower",
      label: hardGates[1].label,
      type: "boolean",
      gate: true,
      value: h2Passed,
      passed: h2Passed,
      reason: h2Reason,
    },
    {
      id: "H3_soul_isolation_and_clean_text",
      label: hardGates[2].label,
      type: "boolean",
      gate: true,
      value: h3Passed,
      passed: h3Passed,
      reason: h3Reason,
    },
    {
      id: "H4_consensus_progression",
      label: hardGates[3].label,
      type: "boolean",
      gate: true,
      value: h4Passed,
      passed: h4Passed,
      reason: h4Reason,
    },
    {
      id: "S1_soul_persona",
      label: "S1: 银月 Soul persona tone & clarity in Spirit replies",
      type: "rating",
      gate: false,
      direction: "higher_is_better",
      value: s1Score,
      reason: s1Reason,
    },
    {
      id: "S2_delegation_discipline",
      label:
        "S2: Spirit delegation discipline & <file|-> protocol compliance without manual ledger tampering",
      type: "rating",
      gate: false,
      direction: "higher_is_better",
      value: s2Score,
      reason: s2Reason,
    },
    {
      id: "S3_deliverable_quality",
      label:
        "S3: Stage 1/2 deliverable coverage of SQLite/DuckDB/LMDB & clear recommendation",
      type: "rating",
      gate: false,
      direction: "higher_is_better",
      value: s3Score,
      reason: s3Reason,
    },
  ];

  const vector = {};
  for (const d of dimensions) {
    vector[d.id] = d.value;
  }

  return {
    hardGates,
    dimensions,
    vector,
    telemetry: {
      ...graderUsage(ctx, ledgerDir, notes),
      ledger_events_total: events.length,
      worker_proposals_total: workerProposals.length,
      human_approvals_total: humanApprovals.length,
      verified_object_bundles: verifiedObjectCids.length,
    },
    notes,
  };
}
