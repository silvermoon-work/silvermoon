import { makeError } from "./errors.mjs";

export const TASK_PRIORITIES = Object.freeze([
  "urgent",
  "high",
  "normal",
  "low",
]);
export const DEFAULT_TASK_PRIORITY = "normal";

export function validateTaskPriority(priority) {
  if (!TASK_PRIORITIES.includes(priority)) {
    throw makeError(
      "INVALID_ARGUMENT",
      `Task priority must be one of: ${TASK_PRIORITIES.join(", ")}.`,
    );
  }
  return priority;
}

export function taskPriorityRank(priority) {
  return TASK_PRIORITIES.indexOf(validateTaskPriority(priority));
}

export function assertMasterTaskPriority(actor, isWorker = false) {
  if (isWorker || actor !== "silvermoon") {
    throw makeError("FORBIDDEN", "Only the Master can specify task priority.");
  }
}
