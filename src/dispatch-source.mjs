import { makeError } from "./errors.mjs";
import { currentStop, stageBasis } from "./stage-basis.mjs";
import { currentStageIndex } from "./tower.mjs";

export function assertDispatchSource(
  state,
  preconditions,
  { allowCompleted = false } = {},
) {
  if (!preconditions) return;
  const { dispatchId, taskId, dispatchEpoch } = preconditions;
  if (
    typeof dispatchId !== "string" ||
    !dispatchId.trim() ||
    typeof taskId !== "string" ||
    !taskId.trim() ||
    !Number.isSafeInteger(dispatchEpoch) ||
    dispatchEpoch < 1
  ) {
    throw makeError(
      "INVALID_DISPATCH_PRECONDITIONS",
      "Dispatch requires a source taskId, dispatchId, and positive safe dispatchEpoch.",
    );
  }
  const source = state.tasks.get(taskId);
  if (
    !source ||
    (source.status !== "active" &&
      !(allowCompleted && source.status === "completed")) ||
    source.dispatchEpoch !== dispatchEpoch
  ) {
    throw makeError(
      "STALE_DISPATCH",
      `Dispatch source task ${taskId} is no longer current.`,
    );
  }
  if (!allowCompleted) {
    const index = currentStageIndex(source);
    if (
      index < 0 ||
      source.tower.stages[index].stageId !== preconditions.stageId ||
      preconditions.basisCid !== stageBasis(state._raw, source, index) ||
      currentStop(state._raw, source, index)
    )
      throw makeError(
        "STALE_DISPATCH",
        `Dispatch source task ${taskId} no longer has the dispatched basis.`,
      );
  }
}
