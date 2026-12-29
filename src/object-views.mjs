import {
  lstatSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, join, relative } from "node:path";
import { readEvents, transact } from "./events.mjs";
import { makeError } from "./errors.mjs";
import { assertObjectCid, verifyObjectTree } from "./ipab-store.mjs";
import { prepareWorkingView, resolveObject } from "./objects.mjs";

export const OBJECT_VIEW_JOURNAL = ".object-views.json";
const component = /^[a-z0-9][a-z0-9._-]*$/i;

function viewPath(ledger, parts) {
  const root = parts?.[0];
  if (
    !Array.isArray(parts) ||
    !parts.every(
      (item) =>
        typeof item === "string" && component.test(item) && !/[. ]$/.test(item),
    ) ||
    !(
      (root === "wiki" && parts.length === 1) ||
      (["roles", "templates"].includes(root) && parts.length === 2) ||
      (root === "tasks" && parts.length === 3 && /^[1-9]\d*$/.test(parts[1]))
    )
  )
    throw makeError("OBJECT_VIEW_INVALID", "Invalid object view path.");
  let path = ledger;
  for (const part of parts) {
    path = join(path, part);
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (stat && !stat.isDirectory())
      throw makeError(
        "OBJECT_VIEW_INVALID",
        `Not a regular view directory: ${relative(ledger, path)}.`,
      );
  }
  return path;
}

function reportCommitted(views, event, cause) {
  return Object.assign(
    makeError(
      "OBJECT_VIEW_PENDING",
      `Publication committed at seq ${event.seq} (${views.map(({ cid }) => cid).join(", ")}); the current view needs repair. Run repair-object-views before retrying.`,
      { committed: true, seq: event.seq, cids: views.map(({ cid }) => cid) },
    ),
    { cause },
  );
}

async function repairUnderLock(ledger) {
  const journal = join(ledger, OBJECT_VIEW_JOURNAL);
  const stat = lstatSync(journal, { throwIfNoEntry: false });
  if (!stat) return;
  if (!stat.isFile() || stat.size > 1024 * 1024)
    throw makeError(
      "OBJECT_VIEW_INVALID",
      "Invalid object projection journal.",
    );
  const { event, views } = JSON.parse(readFileSync(journal, "utf8"));
  if (!Number.isSafeInteger(event?.seq) || !Array.isArray(views))
    throw makeError(
      "OBJECT_VIEW_INVALID",
      "Malformed object projection journal.",
    );
  const committed = readEvents(ledger).find(({ seq }) => seq === event.seq);
  const applied = JSON.stringify(event) === JSON.stringify(committed);
  for (const { parts, cid, scratch } of views) {
    assertObjectCid(cid);
    const dest = viewPath(ledger, parts);
    if (
      typeof scratch !== "string" ||
      !/^\.silvermoon-view-[a-zA-Z0-9]+$/.test(scratch)
    )
      throw makeError(
        "OBJECT_VIEW_INVALID",
        "Invalid object projection staging directory.",
      );
    const temp = join(dirname(dest), scratch);
    const staging = lstatSync(temp, { throwIfNoEntry: false });
    if (staging && !staging.isDirectory())
      throw makeError(
        "OBJECT_VIEW_INVALID",
        "Unsafe object projection staging directory.",
      );
    if (applied) {
      try {
        await verifyObjectTree(dest, cid);
      } catch {
        const source = await resolveObject(ledger, cid, { fresh: true });
        const view = prepareWorkingView(source, dest);
        try {
          view.install();
        } finally {
          view.dispose();
        }
      }
    }
    if (staging) rmSync(temp, { recursive: true, force: true });
  }
  rmSync(journal);
}

export const repairObjectViews = (ledger) =>
  transact(ledger, async () => {
    await repairUnderLock(ledger);
    return { events: [] };
  });

export async function publishObjectViews(ledger, plan, { beforeCommit } = {}) {
  const journal = join(ledger, OBJECT_VIEW_JOURNAL);
  let entries = [];
  let event;
  let journalWritten = false;
  try {
    return await transact(
      ledger,
      async (state) => {
        await repairUnderLock(ledger);
        const { views, ...outcome } = await plan(state);
        for (const { parts, cid, source } of views) {
          const dest = viewPath(ledger, parts);
          entries.push({ parts, cid, ...prepareWorkingView(source, dest) });
        }
        return outcome;
      },
      {
        beforeCommit: async ({ events }) => {
          await beforeCommit?.();
          event = events[0];
          const temp = `${journal}.${randomUUID()}.tmp`;
          try {
            writeFileSync(
              temp,
              JSON.stringify({
                event,
                views: entries.map(({ parts, cid, scratch }) => ({
                  parts,
                  cid,
                  scratch,
                })),
              }),
              { flag: "wx", mode: 0o600, flush: true },
            );
            renameSync(temp, journal);
          } finally {
            rmSync(temp, { force: true });
          }
          journalWritten = true;
        },
        afterCommit: () => {
          for (const entry of entries) entry.install();
          for (const entry of entries) entry.dispose();
          rmSync(journal);
          journalWritten = false;
          entries = [];
        },
      },
    );
  } catch (error) {
    if (
      journalWritten &&
      readEvents(ledger).some(
        (committed) => JSON.stringify(committed) === JSON.stringify(event),
      )
    )
      throw reportCommitted(entries, event, error);
    throw error;
  } finally {
    if (!journalWritten) {
      for (const entry of entries) entry.dispose();
    }
  }
}
