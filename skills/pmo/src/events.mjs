import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  applyEventsToRawState,
  createEmptyRawState,
  deserializeRawState,
  reduceEvents,
  serializeRawState,
  SNAPSHOT_SCHEMA_VERSION,
} from "./tower.mjs";

export const EVENTS_DIRNAME = "events";
export const SNAPSHOTS_DIRNAME = "snapshots";
export const CURRENT_SEGMENT_FILENAME = "current.jsonl";
export const LEGACY_EVENTS_FILENAME = "events.jsonl";
export const DEFAULT_SEGMENT_SIZE = 500;

const SEALED_SEGMENT_RE = /^(\d+)-(\d+)\.jsonl$/;
const SNAPSHOT_FILE_RE = /^(\d+)\.json$/;

export function padSeq(seq) {
  return String(seq).padStart(6, "0");
}

export function getEventsDir(ledgerDir) {
  return join(ledgerDir, EVENTS_DIRNAME);
}

export function getCurrentSegmentPath(ledgerDir) {
  return join(getEventsDir(ledgerDir), CURRENT_SEGMENT_FILENAME);
}

export function getSnapshotsDir(ledgerDir) {
  return join(ledgerDir, SNAPSHOTS_DIRNAME);
}

export function getSnapshotPath(ledgerDir, seq) {
  return join(getSnapshotsDir(ledgerDir), `${padSeq(seq)}.json`);
}

export function isLedgerInitialized(ledgerDir) {
  return existsSync(getEventsDir(ledgerDir));
}

export function resolveSegmentSize(explicitSize) {
  if (Number.isInteger(explicitSize) && explicitSize > 0) {
    return explicitSize;
  }
  const envRaw = process.env.PMO_EVENT_SEGMENT_SIZE;
  if (envRaw) {
    const parsed = Number.parseInt(envRaw, 10);
    if (Number.isInteger(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return DEFAULT_SEGMENT_SIZE;
}

export function assertLedgerInitialized(ledgerDir) {
  const eventsDir = getEventsDir(ledgerDir);
  if (existsSync(eventsDir)) return;
  const legacyPath = join(ledgerDir, LEGACY_EVENTS_FILENAME);
  if (existsSync(legacyPath)) {
    throw new Error(
      `Legacy single-file ledger detected (${legacyPath}). Migrate it first with: node <pmo-skill>/bin/migrate-ledger.mjs --ledger "${ledgerDir}"`,
    );
  }
  throw new Error(`Project ledger not initialized (missing ${eventsDir}).`);
}

export function parseJsonlFile(filePath) {
  if (!existsSync(filePath)) return [];
  const raw = readFileSync(filePath, "utf8");
  const events = [];
  const lines = raw.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    try {
      events.push(JSON.parse(line));
    } catch (err) {
      throw new Error(
        `Invalid JSON on line ${i + 1} of ${filePath}: ${err.message}`,
        { cause: err },
      );
    }
  }
  return events;
}

export function listSealedSegments(ledgerDir) {
  const eventsDir = getEventsDir(ledgerDir);
  if (!existsSync(eventsDir)) return [];
  const entries = readdirSync(eventsDir);
  const segments = [];
  for (const file of entries) {
    const match = SEALED_SEGMENT_RE.exec(file);
    if (!match) continue;
    const startSeq = Number.parseInt(match[1], 10);
    const endSeq = Number.parseInt(match[2], 10);
    segments.push({
      file,
      path: join(eventsDir, file),
      startSeq,
      endSeq,
    });
  }
  segments.sort((a, b) => a.startSeq - b.startSeq || a.endSeq - b.endSeq);
  return segments;
}

export function readEventsAfter(ledgerDir, afterSeq = 0) {
  assertLedgerInitialized(ledgerDir);
  const events = [];
  for (const seg of listSealedSegments(ledgerDir)) {
    if (seg.endSeq <= afterSeq) continue;
    for (const ev of parseJsonlFile(seg.path)) {
      if (ev.seq > afterSeq) events.push(ev);
    }
  }
  const currentPath = getCurrentSegmentPath(ledgerDir);
  if (existsSync(currentPath)) {
    for (const ev of parseJsonlFile(currentPath)) {
      if (ev.seq > afterSeq) events.push(ev);
    }
  }
  return events;
}

export function readEvents(ledgerDir) {
  return readEventsAfter(ledgerDir, 0);
}

export function getLatestSeq(ledgerDir) {
  assertLedgerInitialized(ledgerDir);
  const currentPath = getCurrentSegmentPath(ledgerDir);
  if (existsSync(currentPath)) {
    const currentEvents = parseJsonlFile(currentPath);
    if (currentEvents.length > 0) {
      return currentEvents[currentEvents.length - 1].seq;
    }
  }
  const sealed = listSealedSegments(ledgerDir);
  if (sealed.length > 0) {
    return sealed[sealed.length - 1].endSeq;
  }
  return 0;
}

export function listSnapshots(ledgerDir) {
  const snapshotsDir = getSnapshotsDir(ledgerDir);
  if (!existsSync(snapshotsDir)) return [];
  const entries = readdirSync(snapshotsDir);
  const snapshots = [];
  for (const file of entries) {
    const match = SNAPSHOT_FILE_RE.exec(file);
    if (!match) continue;
    const seq = Number.parseInt(match[1], 10);
    snapshots.push({
      file,
      path: join(snapshotsDir, file),
      seq,
    });
  }
  snapshots.sort((a, b) => a.seq - b.seq);
  return snapshots;
}

export function readLatestSnapshot(ledgerDir, maxSeq = Infinity) {
  const candidates = listSnapshots(ledgerDir)
    .filter((s) => s.seq <= maxSeq)
    .reverse();
  for (const cand of candidates) {
    try {
      const parsed = JSON.parse(readFileSync(cand.path, "utf8"));
      if (
        parsed &&
        parsed.schemaVersion === SNAPSHOT_SCHEMA_VERSION &&
        parsed.seq === cand.seq
      ) {
        return parsed;
      }
    } catch {
      // Corrupt or unreadable snapshot; fall back to earlier snapshot or full replay
    }
  }
  return null;
}

export function writeSnapshot(ledgerDir, rawState) {
  const snapshotsDir = getSnapshotsDir(ledgerDir);
  mkdirSync(snapshotsDir, { recursive: true });
  const serialized = serializeRawState(rawState);
  const targetPath = getSnapshotPath(ledgerDir, serialized.seq);
  const tmpPath = `${targetPath}.tmp-${process.pid}-${Date.now()}`;
  writeFileSync(tmpPath, `${JSON.stringify(serialized, null, 2)}\n`, "utf8");
  renameSync(tmpPath, targetPath);
  return targetPath;
}

export function loadLedgerState(ledgerDir, { upToSeq } = {}) {
  assertLedgerInitialized(ledgerDir);
  const cap = upToSeq === undefined ? Infinity : upToSeq;
  const snapshot = readLatestSnapshot(ledgerDir, cap);
  let deltaEvents = readEventsAfter(ledgerDir, snapshot ? snapshot.seq : 0);
  if (upToSeq !== undefined) {
    deltaEvents = deltaEvents.filter((e) => e.seq <= upToSeq);
  }
  return reduceEvents(deltaEvents, snapshot);
}

function sealCurrentSegment(ledgerDir, currentEvents) {
  const startSeq = currentEvents[0].seq;
  const endSeq = currentEvents[currentEvents.length - 1].seq;
  const eventsDir = getEventsDir(ledgerDir);
  const currentPath = getCurrentSegmentPath(ledgerDir);
  const sealedName = `${padSeq(startSeq)}-${padSeq(endSeq)}.jsonl`;
  const sealedPath = join(eventsDir, sealedName);

  // Compute snapshot raw state before rotating
  const prevSnap = readLatestSnapshot(ledgerDir, startSeq - 1);
  let rawState =
    (prevSnap ? deserializeRawState(prevSnap) : null) || createEmptyRawState();
  if (rawState.latestSeq === startSeq - 1) {
    applyEventsToRawState(rawState, currentEvents);
  } else {
    const missing = readEventsAfter(ledgerDir, rawState.latestSeq).filter(
      (e) => e.seq <= endSeq,
    );
    applyEventsToRawState(rawState, missing);
  }

  renameSync(currentPath, sealedPath);
  writeFileSync(currentPath, "", "utf8");
  writeSnapshot(ledgerDir, rawState);
}

export function appendEvent(
  ledgerDir,
  { type, actor, payload },
  { segmentSize } = {},
) {
  const eventsDir = getEventsDir(ledgerDir);
  mkdirSync(eventsDir, { recursive: true });
  const currentPath = getCurrentSegmentPath(ledgerDir);
  const currentEvents = existsSync(currentPath)
    ? parseJsonlFile(currentPath)
    : [];

  let prevSeq = 0;
  if (currentEvents.length > 0) {
    prevSeq = currentEvents[currentEvents.length - 1].seq;
  } else {
    const sealed = listSealedSegments(ledgerDir);
    if (sealed.length > 0) {
      prevSeq = sealed[sealed.length - 1].endSeq;
    }
  }

  const event = {
    seq: prevSeq + 1,
    ts: new Date().toISOString(),
    type,
    actor,
    payload: payload || {},
  };
  appendFileSync(currentPath, `${JSON.stringify(event)}\n`, "utf8");

  const segSize = resolveSegmentSize(segmentSize);
  if (currentEvents.length + 1 >= segSize) {
    sealCurrentSegment(ledgerDir, [...currentEvents, event]);
  }
  return event;
}
