import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  readSync,
} from "node:fs";

export function readRegularFile(path, { optional = false, limit } = {}) {
  const entry = lstatSync(path, { bigint: true, throwIfNoEntry: !optional });
  if (!entry) return null;
  if (!entry.isFile()) throw new Error("Expected a regular file.");

  const fd = openSync(
    path,
    constants.O_RDONLY |
      (constants.O_NOFOLLOW ?? 0) |
      (constants.O_NONBLOCK ?? 0),
  );
  try {
    const opened = fstatSync(fd, { bigint: true });
    const current = lstatSync(path, { bigint: true });
    if (
      !opened.isFile() ||
      !current.isFile() ||
      opened.dev !== entry.dev ||
      opened.ino !== entry.ino ||
      opened.dev !== current.dev ||
      opened.ino !== current.ino
    ) {
      throw new Error("File changed during open.");
    }
    if (limit === undefined) return readFileSync(fd);
    if (opened.size > limit) throw new Error("File is too large.");
    const bytes = Buffer.alloc(limit + 1);
    let length = 0;
    while (length < bytes.length) {
      const count = readSync(fd, bytes, length, bytes.length - length, null);
      if (!count) return bytes.subarray(0, length);
      length += count;
    }
    throw new Error("File is too large.");
  } finally {
    closeSync(fd);
  }
}
