import { lstatSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { makeError } from "./errors.mjs";
import { loadLedgerState, transact, withOsMutex } from "./events.mjs";
import {
  assertSameLedger,
  ledgerIdentity,
  withProjectMaintenance,
} from "./project-maintenance.mjs";
import { inspectRunner, RUNNER_LOCK_FILENAME } from "./runner-status.mjs";
import { planDependencyMigration } from "./tower.mjs";

function assertStopped(ledger) {
  if (
    inspectRunner(ledger, { paused: false }).status !== "stopped" ||
    lstatSync(join(ledger, RUNNER_LOCK_FILENAME), { throwIfNoEntry: false }) ||
    readdirSync(join(ledger, "tasks"), { withFileTypes: true }).some(
      (task) =>
        /^[1-9][0-9]*$/.test(task.name) &&
        (!task.isDirectory() ||
          lstatSync(join(ledger, "tasks", task.name, ".active-dispatch.json"), {
            throwIfNoEntry: false,
          })),
    )
  ) {
    throw makeError(
      "RUNNER_UNCERTAIN",
      "Stop the Runner and resolve any residual dispatch or lease before migrating dependencies.",
    );
  }
}

function preview(state) {
  return {
    latestSeq: state.latestSeq,
    waitModel: state.waitModel,
    alreadyMigrated: state.waitModel === 2,
    ...(state.waitModel === 2
      ? { mappings: [], diagnostics: [] }
      : planDependencyMigration(state._raw)),
  };
}

export async function migrateDependencies({ ledgerDir, dryRun, expectedSeq }) {
  const ledger = resolve(ledgerDir);
  if (dryRun) {
    if (expectedSeq !== undefined)
      throw makeError(
        "INVALID_ARGUMENT",
        "Use either --dry-run or --expected-seq.",
      );
    const result = preview(loadLedgerState(ledger, { useSnapshot: false }));
    return { ...result, ok: !result.diagnostics.length, dryRun: true };
  }
  if (!Number.isSafeInteger(expectedSeq) || expectedSeq < 1) {
    throw makeError(
      "INVALID_ARGUMENT",
      "Migration requires --expected-seq from a successful dry run.",
    );
  }
  const identity = ledgerIdentity(ledger);
  assertStopped(ledger);
  return withProjectMaintenance(
    ledger,
    "migrate-dependencies",
    (actual, write) =>
      withOsMutex(join(actual, RUNNER_LOCK_FILENAME), async (verifyMutex) => {
        const check = () => {
          verifyMutex();
          assertSameLedger(actual, identity);
          assertStopped(actual);
        };
        check();
        const { state, result } = await write(() =>
          transact(
            actual,
            (current) => {
              const result = preview(current);
              if (result.alreadyMigrated) return { result };
              if (current.latestSeq !== expectedSeq) {
                throw makeError(
                  "WAIT_MIGRATION_CONFLICT",
                  "Ledger head changed. Repeat the dry run.",
                  { latestSeq: current.latestSeq },
                );
              }
              if (result.diagnostics.length) {
                throw makeError(
                  "WAIT_MIGRATION_CONFLICT",
                  "Legacy dependencies cannot be migrated without changes.",
                  { diagnostics: result.diagnostics },
                );
              }
              return {
                result,
                events: [
                  {
                    type: "project.waits.migrated",
                    actor: "silvermoon",
                    payload: {
                      fromSeq: expectedSeq,
                      version: 2,
                      mappings: result.mappings,
                    },
                  },
                ],
              };
            },
            { migrateWaits: true, beforeCommit: check },
          ),
        );
        return {
          ...result,
          ok: true,
          latestSeq: state.latestSeq,
          waitModel: state.waitModel,
        };
      }),
  );
}
