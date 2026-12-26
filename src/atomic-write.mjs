import { randomUUID } from "node:crypto";
import {
  closeSync,
  fsyncSync,
  openSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";

const retryableCodes = new Set(["EPERM", "EACCES", "EBUSY"]);
const retryDelaysMs = [5, 10, 20, 40, 80, 120, 120];
const sleeper = new Int32Array(new SharedArrayBuffer(4));

export function renameWithRetrySync(source, target) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      renameSync(source, target);
      return;
    } catch (error) {
      const delay = retryDelaysMs[attempt];
      if (
        process.platform !== "win32" ||
        !retryableCodes.has(error?.code) ||
        delay === undefined
      ) {
        throw error;
      }
      Atomics.wait(sleeper, 0, 0, delay);
    }
  }
}

export function cleanupStagingAfterError(
  path,
  error,
  { recursive = false } = {},
) {
  try {
    rmSync(path, { force: true, recursive });
  } catch (cleanupError) {
    error.message += `; could not remove staging path ${path}: ${cleanupError.message}`;
    error.cleanupError = cleanupError;
    error.stagingPath = path;
  }
}

export function atomicWriteSync(target, content, { mode = 0o666 } = {}) {
  const tmp = `${target}.tmp-${randomUUID()}`;
  let fd = openSync(tmp, "wx", mode);
  try {
    writeFileSync(fd, content, "utf8");
    fsyncSync(fd);
    const writtenFd = fd;
    fd = undefined;
    closeSync(writtenFd);
    renameWithRetrySync(tmp, target);
  } catch (error) {
    if (fd !== undefined) {
      try {
        closeSync(fd);
      } catch (closeError) {
        error.message += `; could not close staging file ${tmp}: ${closeError.message}`;
      }
    }
    cleanupStagingAfterError(tmp, error);
    throw error;
  }
}
