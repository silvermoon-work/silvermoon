import runAll from "npm-run-all2";

export function runChecks(testScript) {
  // Root lint resolves Core tests against the declarations built by check-core.
  return runAll(
    ["check-prepare", "check-static", "check-core", "lint", testScript],
    { stdin: process.stdin, stdout: process.stdout, stderr: process.stderr },
  );
}
