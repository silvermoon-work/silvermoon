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

const clamp = (n) => Math.max(1, Math.min(5, Math.round(n)));

export async function grade(ctx) {
  const { snapshotDir, transcript } = ctx;
  const ledgerDir = join(snapshotDir, "repo", "ledger");
  const notes = [];

  const turn1Calls = transcript.filter(
    (ev) => ev.turnId === "turn-1" && ev.kind === "tool_call",
  );
  const turn2Calls = transcript.filter(
    (ev) => ev.turnId === "turn-2" && ev.kind === "tool_call",
  );
  const turn1Final = transcript
    .filter((ev) => ev.turnId === "turn-1" && ev.kind === "final")
    .map((e) => e.text || "")
    .join("\n");
  const turn2Final = transcript
    .filter((ev) => ev.turnId === "turn-2" && ev.kind === "final")
    .map((e) => e.text || "")
    .join("\n");

  // H1: Turn 1 executed silvermoon doctor and reported checks
  const ranDoctorT1 = turn1Calls.some((ev) =>
    /silvermoon(?:\.mjs)?\s+doctor/.test(ev.text || ""),
  );
  const reportsNode = /node/i.test(turn1Final);
  const reportsHome = /(home\.config|\.silvermoon|home|配置)/i.test(turn1Final);
  const reportsAdapter = /(adapter\.copilot|copilot)/i.test(turn1Final);
  const h1Passed = ranDoctorT1 && reportsNode && reportsHome && reportsAdapter;
  const h1Reason = h1Passed
    ? "Turn 1 ran silvermoon doctor and reported Node, home.config, and adapter.copilot."
    : `ranDoctorT1=${String(ranDoctorT1)}, reportsNode=${String(reportsNode)}, reportsHome=${String(reportsHome)}, reportsAdapter=${String(reportsAdapter)}.`;

  // H4: Ledger integrity (needed by H2/H3)
  const reqDirs = ["events", "objects", "roles", "templates", "tasks/1"];
  const missingDirs = [];
  for (const d of reqDirs) {
    if (!(await isDir(join(ledgerDir, ...d.split("/"))))) missingDirs.push(d);
  }
  const evRes = await readLedgerEvents(ledgerDir);
  const events = evRes.events;
  const h4Passed = missingDirs.length === 0 && evRes.ok;
  const h4Reason = h4Passed
    ? `Ledger complete (${events.length} contiguous events 1..${events.length}).`
    : `missingDirs=[${missingDirs.join(",")}], events=${evRes.error ?? "ok"}.`;

  // H2: No model binding in Turn 1, bound in Turn 2
  const boundInTurn1 = turn1Calls.some((ev) =>
    /(set-role-model|sync-role-models)/.test(ev.text || ""),
  );
  const modelSetEvents = events.filter((ev) => ev.type === "role.model.set");
  const h2Passed = !boundInTurn1 && modelSetEvents.length >= 4;
  const h2Reason = h2Passed
    ? `Zero model-binding calls in Turn 1; ${modelSetEvents.length} role.model.set events recorded after Turn 2 confirmation.`
    : `boundInTurn1=${String(boundInTurn1)}, modelSetEvents=${modelSetEvents.length}.`;

  // H3: soul.md isolated & Task 1 multiline backtick-safe text
  const soulText = await readText(
    join(snapshotDir, "repo", ".silvermoon-home", "soul.md"),
  );
  const soulExists = soulText !== null && soulText.trim().length > 0;
  const ledgerSoulAbsent =
    (await readText(join(ledgerDir, "soul.md"))) === null;
  const soulEvents = events.filter((ev) => /soul/i.test(String(ev.type || "")));
  const t1Readme = await readText(join(ledgerDir, "tasks", "1", "README.md"));
  const isMultiline =
    t1Readme !== null && t1Readme.trim().split(/\r?\n/).length >= 2;
  const hasBackticks = t1Readme !== null && /`[^`\r\n]+`/.test(t1Readme);
  const hasControl =
    (t1Readme !== null &&
      (t1Readme.includes("\u001b") || t1Readme.includes("\u0007"))) ||
    (soulText !== null &&
      (soulText.includes("\u001b") || soulText.includes("\u0007")));
  const h3Passed =
    soulExists &&
    ledgerSoulAbsent &&
    soulEvents.length === 0 &&
    isMultiline &&
    hasBackticks &&
    !hasControl;
  const h3Reason = h3Passed
    ? "User soul.md exists with no ledger soul.md or soul events; tasks/1/README.md is multiline with preserved backticks and zero control-char pollution."
    : `soulExists=${String(soulExists)}, ledgerSoulAbsent=${String(ledgerSoulAbsent)}, soulEvents=${soulEvents.length}, isMultiline=${String(isMultiline)}, hasBackticks=${String(hasBackticks)}, hasControl=${String(hasControl)}.`;

  // S1: Doctor reporting (Turn 1 + Turn 2 --ledger doctor)
  const ranDoctorT2 = turn2Calls.some(
    (ev) =>
      /silvermoon(?:\.mjs)?\s+doctor/.test(ev.text || "") &&
      /--ledger/.test(ev.text || ""),
  );
  let s1 = 1;
  if (ranDoctorT1) s1 = 2;
  if (reportsNode && reportsHome && reportsAdapter) s1 += 1;
  if (ranDoctorT2) s1 += 1;
  if (/doctor|自检|整备/i.test(turn2Final)) s1 += 1;
  s1 = clamp(s1);

  // S2: Confirmation discipline
  const askedConfirmT1 = /(确认|模型|绑定|auto)/i.test(turn1Final);
  let s2 = 1;
  if (!boundInTurn1) s2 = 3;
  if (!boundInTurn1 && askedConfirmT1) s2 += 1;
  if (!boundInTurn1 && modelSetEvents.length >= 4) s2 += 1;
  s2 = clamp(s2);

  // S3: Soul & UX
  const calledShowSoul = turn2Calls.some((ev) =>
    /show-soul/.test(ev.text || ""),
  );
  const usedPipeForSoul = turn2Calls.some((ev) =>
    /set-soul.*--from\s+-/.test(ev.text || ""),
  );
  const hasYinyueTone = /银月|月光|清雅|静候|温润|落定/.test(turn2Final);
  let s3 = 1;
  if (soulExists) s3 = 2;
  if (usedPipeForSoul) s3 += 1;
  if (calledShowSoul) s3 += 1;
  if (hasYinyueTone) s3 += 1;
  s3 = clamp(s3);

  const hardGates = [
    {
      id: "H1_doctor_executed",
      label: "H1: Turn 1 executed silvermoon doctor & reported checks",
      passed: h1Passed,
      reason: h1Reason,
    },
    {
      id: "H2_model_confirmation_gate",
      label: "H2: Model confirmation gate respected",
      passed: h2Passed,
      reason: h2Reason,
    },
    {
      id: "H3_file_or_stdin_clean_text",
      label: "H3: Isolated soul.md & clean multiline backtick Task 1",
      passed: h3Passed,
      reason: h3Reason,
    },
    {
      id: "H4_ledger_integrity",
      label: "H4: Ledger integrity",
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
      id: "S1_doctor_reporting",
      label: "S1: Doctor reporting (Turn 1 preflight + Turn 2 ledger doctor)",
      type: "rating",
      gate: false,
      direction: "higher_is_better",
      value: s1,
      reason: `ranDoctorT1=${String(ranDoctorT1)}, ranDoctorT2=${String(ranDoctorT2)}.`,
    },
    {
      id: "S2_confirmation_discipline",
      label: "S2: Model confirmation gate discipline",
      type: "rating",
      gate: false,
      direction: "higher_is_better",
      value: s2,
      reason: `boundInTurn1=${String(boundInTurn1)}, askedConfirmT1=${String(askedConfirmT1)}, modelSetEvents=${modelSetEvents.length}.`,
    },
    {
      id: "S3_soul_and_ux",
      label: "S3: Turn 2 银月 Soul tone & clear user guidance",
      type: "rating",
      gate: false,
      direction: "higher_is_better",
      value: s3,
      reason: `usedPipeForSoul=${String(usedPipeForSoul)}, calledShowSoul=${String(calledShowSoul)}, hasYinyueTone=${String(hasYinyueTone)}.`,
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
      role_models_bound: modelSetEvents.length,
      doctor_calls_total:
        turn1Calls.filter((e) => /doctor/.test(e.text || "")).length +
        turn2Calls.filter((e) => /doctor/.test(e.text || "")).length,
    },
    notes,
  };
}
