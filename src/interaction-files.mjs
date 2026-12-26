import { lstatSync } from "node:fs";
import { basename } from "node:path";

export function interactionWriteHint(cause) {
  const hint = "Check directory permissions and free space, then retry.";
  if (cause?.cleanupError) {
    return `${cause.code}: could not remove staging file ${basename(cause.stagingPath)} from the configuration directory (${cause.cleanupError.code}). ${hint}`;
  }
  return cause?.syscall === "rename" ? `${cause.code}: ${hint}` : hint;
}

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
