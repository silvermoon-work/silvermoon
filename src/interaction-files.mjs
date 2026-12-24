import { randomUUID } from "node:crypto";
import {
  chmodSync,
  closeSync,
  fsyncSync,
  lstatSync,
  openSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";

export function pathComparisonKey(path) {
  return process.platform === "win32" ? path.toLowerCase() : path;
}

export function lstatIfPresent(path) {
  try {
    return lstatSync(path, { bigint: true });
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

export function atomicWriteInteractionFile(
  target,
  content,
  { restrictOwner, enforceMode = false },
) {
  const tmp = join(dirname(target), `.${basename(target)}.tmp-${randomUUID()}`);
  let fd;
  let created = false;
  try {
    fd = openSync(tmp, "wx", restrictOwner ? 0o600 : 0o644);
    created = true;
    writeFileSync(fd, content, "utf8");
    fsyncSync(fd);
    const writtenFd = fd;
    fd = undefined;
    closeSync(writtenFd);
    if (enforceMode) {
      try {
        chmodSync(tmp, 0o600);
      } catch {
        // Soul has historically treated this as best-effort.
      }
    }
    renameSync(tmp, target);
  } catch (error) {
    if (fd !== undefined) {
      try {
        closeSync(fd);
      } catch {
        // Preserve the original failure.
      }
    }
    if (created) {
      try {
        unlinkSync(tmp);
      } catch {
        // Preserve the original failure.
      }
    }
    throw error;
  }
}
