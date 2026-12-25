import assert from "node:assert/strict";
import { readdirSync } from "node:fs";

export function assertInteractionHomeAfterLock(home, fileName, present) {
  const expected = present ? [fileName] : [];
  // The flock backend retains its mutex inode, not the diagnostic lock.
  if (process.platform !== "win32" && process.platform !== "linux") {
    expected.push(`.${fileName}.lock.flock`);
  }
  assert.deepEqual(readdirSync(home).sort(), expected.sort());
}
