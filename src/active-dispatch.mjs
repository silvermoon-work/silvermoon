import { readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { makeError } from "./errors.mjs";
import { atomicWriteSync } from "./events.mjs";
import { inspectRunner } from "./runner-status.mjs";
import { isCanonicalTaskId } from "./tower.mjs";

function registrationPath(ledgerDir, taskId) {
  if (!isCanonicalTaskId(taskId))
    throw makeError("INVALID_ARGUMENT", "Invalid dispatch task ID.");
  return join(ledgerDir, "tasks", taskId, ".active-dispatch.json");
}

function readRegistration(ledgerDir, taskId) {
  try {
    return JSON.parse(
      readFileSync(registrationPath(ledgerDir, taskId), "utf8"),
    );
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

// Call under the ledger lock. A new lease supersedes crash-left registrations.
export function registerActiveDispatch(ledgerDir, preconditions, ownerToken) {
  atomicWriteSync(
    registrationPath(ledgerDir, preconditions.taskId),
    JSON.stringify({ ownerToken, preconditions }),
  );
}

export function clearActiveDispatch(ledgerDir, taskId, dispatchId, ownerToken) {
  const record = readRegistration(ledgerDir, taskId);
  if (
    !record ||
    record.ownerToken !== ownerToken ||
    record.preconditions?.dispatchId !== dispatchId
  ) {
    throw makeError(
      "STALE_DISPATCH",
      `Active dispatch registration changed for task ${taskId}.`,
    );
  }
  unlinkSync(registrationPath(ledgerDir, taskId));
}

export function assertActiveDispatch(ledgerDir, state, taskId, preconditions) {
  const record = readRegistration(ledgerDir, taskId);
  if (
    record &&
    typeof record.ownerToken === "string" &&
    record.ownerToken &&
    Number.isSafeInteger(record.preconditions?.dispatchStartSeq) &&
    Object.entries(record.preconditions).every(
      ([key, value]) => preconditions?.[key] === value,
    )
  ) {
    const runner = inspectRunner(ledgerDir, state.runner, {
      expectedOwnerToken: record.ownerToken,
    });
    if (runner.status === "running" && runner.diagnostic === null) return;
  }
  throw makeError(
    "STALE_DISPATCH",
    `No matching live Runner dispatch for task ${taskId}.`,
  );
}
