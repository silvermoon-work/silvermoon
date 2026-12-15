import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export function run(tool, args) {
  const entry =
    tool === "vitest"
      ? new URL("./vitest.mjs", import.meta.resolve("vitest/package.json"))
      : new URL(import.meta.resolve(tool));
  const result = spawnSync(process.execPath, [fileURLToPath(entry), ...args], {
    stdio: "inherit",
    shell: false,
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

export const testArgs = [
  "run",
  "--root",
  ".",
  "--config",
  "../../vitest.config.ts",
];
