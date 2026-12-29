import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export function run(tool, ...args) {
  const manifest = import.meta.resolve(`${tool}/package.json`);
  const { bin } = JSON.parse(readFileSync(new URL(manifest), "utf8"));
  const entry = new URL(
    typeof bin === "string" ? bin : bin[tool === "typescript" ? "tsc" : tool],
    manifest,
  );
  const result = spawnSync(process.execPath, [fileURLToPath(entry), ...args], {
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

export function tests() {
  return ["--test", "test/*.test.ts"];
}
