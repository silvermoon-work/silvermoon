import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const tempRoot = join(root, ".test-tmp");
mkdirSync(tempRoot, { recursive: true });
const isolated = mkdtempSync(join(tempRoot, "mutations-"));
const pkg = join(isolated, "packages", "core");
mkdirSync(pkg, { recursive: true });
const transition = "src/apply/transition.ts";
const desc = [
  /t!\.description = a\.description;\s*invalidate\(t!, a, rev, 0\);/,
  "t!.description = a.description;",
];
const lock =
  /sub\.status = "failed";\s*st!\.activeSubmissionId = null;\s*t!\.rev = rev;/;
const vote = (which) => [
  lock,
  `sub.status = "failed"; st!.activeSubmissionId = null; ${which}`,
];
const cases = [
  ["description", [desc], "task.setDescription task.rev"],
  [
    "review(reject)",
    [vote('if (a.decision === "fail") t!.rev = rev;')],
    "task.submission.review(reject) task.rev",
  ],
  [
    "check(fail)",
    [vote('if (a.decision === "reject") t!.rev = rev;')],
    "task.submission.check(fail) task.rev",
  ],
  ["combined", [desc, vote("")], "task.setDescription task.rev"],
];
const tsc = fileURLToPath(
  new URL("bin/tsc", import.meta.resolve("typescript/package.json")),
);

function run(args, cwd = pkg) {
  const result = spawnSync(process.execPath, args, {
    cwd,
    env: { ...process.env, CORE_CONTRACTS_ONLY: "1" },
    encoding: "utf8",
  });
  if (result.error) throw result.error;
  assert.equal(result.signal, null);
  return result;
}

try {
  cpSync(
    join(root, "..", "..", "tsconfig.json"),
    join(isolated, "tsconfig.json"),
  );
  for (const name of [
    "src",
    "test",
    "package.json",
    "tsconfig.json",
    "tsconfig.build.json",
  ]) {
    cpSync(join(root, name), join(pkg, name), { recursive: true });
  }
  const original = readFileSync(join(pkg, transition), "utf8");
  const build = () => {
    const result = run([tsc, "-p", "tsconfig.build.json"]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
  };
  build();
  const baseline = run(["test/verification.test.ts"]);
  assert.equal(baseline.status, 0, baseline.stdout + baseline.stderr);
  console.log("Unmodified product: build and directed contracts exit 0.");
  for (const [label, changes, expected] of cases) {
    let mutant = original;
    for (const [pattern, replacement] of changes) {
      assert.equal(
        mutant.split(pattern).length,
        2,
        `Mutation anchor must be unique: ${label}`,
      );
      mutant = mutant.replace(pattern, replacement);
    }
    writeFileSync(join(pkg, transition), mutant);
    build();
    const result = run(["test/verification.test.ts"]);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert(
      result.stderr.includes("AssertionError") &&
        result.stderr.includes(expected),
      result.stderr,
    );
    console.log(
      `Detected ${label}: build exit 0, contracts exit 1 (${expected}).`,
    );
  }
} finally {
  rmSync(isolated, { recursive: true, force: true });
}
