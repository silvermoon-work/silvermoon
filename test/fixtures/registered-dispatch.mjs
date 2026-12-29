import { join } from "node:path";
import {
  clearActiveDispatch,
  getLedgerLockPath,
  loadLedgerState,
  registerActiveDispatch,
  RUNNER_LOCK_FILENAME,
  withExclusiveLock,
} from "../../lib/core.mjs";

export function withRegisteredDispatch(ledgerDir, packet, action) {
  return withExclusiveLock(
    join(ledgerDir, RUNNER_LOCK_FILENAME),
    async ({ ownerToken }) => {
      const preconditions = Object.fromEntries(
        Object.entries(packet).filter(
          ([, value]) => value === null || typeof value !== "object",
        ),
      );
      await withExclusiveLock(getLedgerLockPath(ledgerDir), () => {
        preconditions.dispatchStartSeq = loadLedgerState(ledgerDir).latestSeq;
        registerActiveDispatch(ledgerDir, preconditions, ownerToken);
      });
      try {
        return await action(preconditions);
      } finally {
        await withExclusiveLock(getLedgerLockPath(ledgerDir), () => {
          clearActiveDispatch(
            ledgerDir,
            preconditions.taskId,
            preconditions.dispatchId,
            ownerToken,
          );
        });
      }
    },
    { runnerInfo: { adapter: "copilot", concurrency: 1, activeWorkers: 1 } },
  );
}
