import {
  getStrictOptionalString,
  isCanonicalTaskId,
  validateStageId,
} from "../lib/core.mjs";

export function getStageRecoveryOptions(command, flags, args) {
  const worker = command === "block-stage";
  const allowed = new Set([
    "ledger",
    "task",
    "stage",
    "reason",
    "json",
    ...(worker ? ["as", "target-stage"] : ["project"]),
  ]);
  if (
    args.length ||
    Object.keys(flags).some((key) => !allowed.has(key)) ||
    (flags.json !== undefined && flags.json !== true)
  ) {
    throw new Error(`Invalid arguments for ${command}. See --help.`);
  }
  for (const key of ["ledger", "project", "as"])
    getStrictOptionalString(flags, key);
  const taskId = getStrictOptionalString(flags, "task");
  if (!isCanonicalTaskId(taskId))
    throw new Error(`${command} requires a positive decimal --task ID.`);
  const stageId = validateStageId(getStrictOptionalString(flags, "stage"));
  const target = getStrictOptionalString(flags, "target-stage");
  return {
    taskId,
    stageId,
    ...(worker && {
      targetStageId: target === undefined ? null : validateStageId(target),
    }),
  };
}
