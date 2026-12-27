import { join } from "node:path";
import { readRegularFile } from "./read-regular-file.mjs";
import { ROLE_ID_RE, STAGE_ID_RE } from "./validate.mjs";

export const RUNNER_EXECUTIONS_FILENAME = ".runner-executions.json";
export const RUNNER_LEASE_MS = 60_000;
const LIMIT = 1024 * 1024;
const DECODER = new TextDecoder("utf-8", { fatal: true });
const FIELDS = ["taskId", "stageId", "role", "action"];
const TASK_ID = /^[1-9]\d*$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function matches(value, re) {
  return typeof value === "string" && re.exec(value)?.[0] === value;
}

export function isExecutionRef(value) {
  return matches(value, UUID);
}

function compare(left, right) {
  for (const field of FIELDS) {
    if (left[field] < right[field]) return -1;
    if (left[field] > right[field]) return 1;
  }
  return 0;
}

export function encodeExecutions(ref, items) {
  const header = `{"version":1,"ref":${JSON.stringify(ref)},"items":[`;
  const footer = "]}\n";
  let length = Buffer.byteLength(header) + Buffer.byteLength(footer);
  const parts = [header];
  for (const item of items) {
    const part = JSON.stringify(item);
    length += Buffer.byteLength(part) + (parts.length > 1 ? 1 : 0);
    if (length > LIMIT) {
      const error = new Error("Runner execution snapshot is too large.");
      error.code = "EXECUTIONS_TOO_LARGE";
      throw error;
    }
    if (parts.length > 1) parts.push(",");
    parts.push(part);
  }
  parts.push(footer);
  return parts.join("");
}

export function readExecutions(ledgerDir, ref, activeWorkers) {
  if (!isExecutionRef(ref) || !Number.isSafeInteger(activeWorkers)) return null;
  try {
    const bytes = readRegularFile(join(ledgerDir, RUNNER_EXECUTIONS_FILENAME), {
      limit: LIMIT,
    });
    const snapshot = JSON.parse(DECODER.decode(bytes));
    if (
      snapshot?.version !== 1 ||
      snapshot.ref !== ref ||
      !Array.isArray(snapshot.items) ||
      snapshot.items.length > activeWorkers
    )
      return null;
    const items = [];
    for (const item of snapshot.items) {
      if (!item || typeof item !== "object" || Array.isArray(item)) return null;
      const { taskId, stageId, role, action } = item;
      if (
        !matches(taskId, TASK_ID) ||
        !matches(stageId, STAGE_ID_RE) ||
        !matches(role, ROLE_ID_RE) ||
        (action !== "propose" && action !== "review")
      )
        return null;
      items.push({ taskId, stageId, role, action });
    }
    return items.sort(compare);
  } catch {
    // An untrusted sidecar makes executions unknown, not the project unreadable.
    return null;
  }
}
