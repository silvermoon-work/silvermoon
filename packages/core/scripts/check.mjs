import { spawnSync } from "node:child_process";

for (const name of [
  "build",
  "typecheck",
  "lint",
  "format-check",
  "test",
  "test-coverage",
  "lint-package",
]) {
  console.log(`> ${name}`);
  const result = spawnSync(process.execPath, [`scripts/${name}.mjs`], {
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
