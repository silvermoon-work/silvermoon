import {
  applyEventToRawState,
  createEmptyRawState,
  isStageConsensusValid,
} from "./tower.mjs";

// Inputs are all events from one project and logical launches across its runs.
export function measureStageConvergence(events, launches) {
  const ordered = [
    ...new Map(events.map((event) => [event.seq, event])).values(),
  ].sort((a, b) => a.seq - b.seq);
  const state = createEmptyRawState();
  const stages = new Map();
  const key = (taskId, stageId) => JSON.stringify([String(taskId), stageId]);
  const get = (taskId, stageId) => {
    const id = key(taskId, stageId);
    if (!stages.has(id))
      stages.set(id, {
        taskId: String(taskId),
        stageId,
        firstDispatchStartSeq: null,
        consensusId: null,
        rejections: 0,
        reworkRounds: 0,
        pending: false,
        truncated: false,
      });
    return stages.get(id);
  };
  for (const launch of launches) {
    if (
      launch.launchConfirmed !== true ||
      !Number.isSafeInteger(launch.dispatchStartSeq) ||
      launch.dispatchStartSeq < 0 ||
      launch.taskId == null ||
      typeof launch.stageId !== "string"
    )
      continue;
    const row = get(launch.taskId, launch.stageId);
    row.firstDispatchStartSeq =
      row.firstDispatchStartSeq === null
        ? launch.dispatchStartSeq
        : Math.min(row.firstDispatchStartSeq, launch.dispatchStartSeq);
  }
  for (const event of ordered) {
    applyEventToRawState(state, event);
    const { taskId, stageId } = event.payload;
    const result = [
      "stage.proposed",
      "stage.rejected",
      "stage.approved",
    ].includes(event.type);
    if (result && taskId != null && stageId) {
      const row = get(taskId, stageId);
      if (
        row.firstDispatchStartSeq === null ||
        event.seq <= row.firstDispatchStartSeq
      ) {
        row.truncated = true;
      } else if (row.consensusId === null) {
        if (event.type === "stage.rejected") {
          row.pending = true;
          row.rejections += 1;
        } else if (event.type === "stage.proposed" && row.pending) {
          row.pending = false;
          row.reworkRounds += 1;
        }
      }
    }
    // Contract or approver changes can affect effective consensus too.
    if (taskId != null) {
      const task = state.tasks.get(String(taskId));
      for (const [index, stage] of (task?.tower?.stages ?? []).entries()) {
        const row = stages.get(key(taskId, stage.stageId));
        if (
          row &&
          row.consensusId === null &&
          row.firstDispatchStartSeq !== null &&
          event.seq > row.firstDispatchStartSeq &&
          isStageConsensusValid(task, index)
        )
          row.consensusId = stage.currentConsensusId;
      }
    }
  }
  return [...stages.values()].map(
    ({
      taskId,
      stageId,
      firstDispatchStartSeq,
      consensusId,
      rejections,
      reworkRounds,
      truncated,
    }) => ({
      taskId,
      stageId,
      firstDispatchStartSeq,
      consensusId,
      rejections,
      reworkRounds,
      status:
        truncated || firstDispatchStartSeq === null
          ? "truncated"
          : consensusId === null
            ? "unpassed"
            : "passed",
    }),
  );
}
