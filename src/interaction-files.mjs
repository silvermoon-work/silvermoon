import { lstatSync } from "node:fs";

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
