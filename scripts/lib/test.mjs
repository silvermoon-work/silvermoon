import { spawnSync } from "node:child_process";

export function runTests({ coverage = false } = {}) {
  const result = spawnSync(
    process.execPath,
    [
      "--import",
      "./test/fixtures/ipab-setup.mjs",
      "--test",
      "--test-concurrency=4",
      ...(coverage ? ["--experimental-test-coverage"] : []),
      "test/*.test.mjs",
    ],
    { stdio: "inherit" },
  );
  if (result.error) throw result.error;
  if (result.signal) throw new Error(`Tests terminated by ${result.signal}.`);
  process.exitCode = result.status;
}
