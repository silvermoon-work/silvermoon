import {
  getStrictOptionalString,
  isCanonicalTaskId,
  validateStageId,
} from "../lib/core.mjs";

export function getStageRecoveryOptions(command, flags, args) {
  const worker = command === "andon";
  const allowed = new Set([
    "ledger",
    "task",
    "stage",
    "reason",
    "json",
    ...(worker ? ["as", "check"] : ["project"]),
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
  const checkKey = getStrictOptionalString(flags, "check");
  if (
    checkKey !== undefined &&
    !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,383}$/u.test(checkKey)
  )
    throw new Error("Invalid --check key.");
  return {
    taskId,
    stageId,
    ...(worker && checkKey !== undefined && { checkKey }),
  };
}

export function rejectRetiredRecoverySyntax(command, flags) {
  if (command === "block-stage" || Object.hasOwn(flags, "target-stage"))
    throw new Error(
      "block-stage and --target-stage were removed. Workers report facts with andon; the Master decides which inputs to change.",
    );
  if (command === "reopen-stage")
    throw new Error(
      "reopen-stage was removed. Change stage inputs or use retry-stage after resolving an external fault.",
    );
}
