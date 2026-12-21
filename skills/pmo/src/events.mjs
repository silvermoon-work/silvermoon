import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const EVENTS_FILENAME = "events.jsonl";

export function getEventsPath(ledgerDir) {
  return join(ledgerDir, EVENTS_FILENAME);
}

export function readEvents(ledgerDir) {
  const eventsPath = getEventsPath(ledgerDir);
  if (!existsSync(eventsPath)) {
    throw new Error(`Project ledger not initialized (missing ${eventsPath}).`);
  }
  const raw = readFileSync(eventsPath, "utf8");
  const events = [];
  const lines = raw.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    try {
      events.push(JSON.parse(line));
    } catch (err) {
      throw new Error(
        `Invalid JSON on line ${i + 1} of ${eventsPath}: ${err.message}`,
        { cause: err },
      );
    }
  }
  return events;
}

export function appendEvent(ledgerDir, { type, actor, payload }) {
  const eventsPath = getEventsPath(ledgerDir);
  let nextSeq = 1;
  if (existsSync(eventsPath)) {
    const existing = readEvents(ledgerDir);
    nextSeq = existing.length + 1;
  }
  const event = {
    seq: nextSeq,
    ts: new Date().toISOString(),
    type,
    actor,
    payload: payload || {},
  };
  appendFileSync(eventsPath, `${JSON.stringify(event)}\n`, "utf8");
  return event;
}
