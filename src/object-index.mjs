import {
  lstatSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { makeError } from "./errors.mjs";
import { assertObjectCid } from "./ipab-store.mjs";

export const OBJECT_INDEX = "object-store.json";

export function readObjectIndex(ledger) {
  const file = join(ledger, OBJECT_INDEX);
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isFile() || stat.size > 16 * 1024 * 1024)
    throw makeError("OBJECT_INDEX_INVALID", "Invalid IPAB object index file.");
  const record = JSON.parse(readFileSync(file, "utf8"));
  if (
    record?.version !== 1 ||
    record.backend !== "ipab-local" ||
    !Array.isArray(record.extra) ||
    !Array.isArray(record.retained)
  )
    throw makeError(
      "OBJECT_INDEX_INVALID",
      "Invalid IPAB object index format.",
    );
  return {
    extra: new Set(record.extra.map(assertObjectCid)),
    retained: new Set(record.retained.map(assertObjectCid)),
  };
}

export function writeObjectIndex(ledger, { extra = [], retained = [] } = {}) {
  const file = join(ledger, OBJECT_INDEX);
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(
      temp,
      `${JSON.stringify({
        version: 1,
        backend: "ipab-local",
        extra: [...extra].sort(),
        retained: [...retained].sort(),
      })}\n`,
      { flag: "wx", mode: 0o600, flush: true },
    );
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}
