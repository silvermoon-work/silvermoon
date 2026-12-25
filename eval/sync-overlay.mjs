import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, "..");
const overlayRoot = join(__dirname, "overlay-silvermoon");
const legacyDir = join(overlayRoot, "silvermoon");
const skillTargetDir = join(overlayRoot, "skill");
const runtimeTargetDir = join(overlayRoot, "runtime");

const graders = join(__dirname, "graders");
const usage = readFileSync(join(repoRoot, "src", "usage.mjs"), "utf8");
const report = readFileSync(
  join(__dirname, "usage-report.mjs"),
  "utf8",
).replace('"../src/usage.mjs"', '"./usage.mjs"');
for (const grader of readdirSync(graders, { withFileTypes: true })) {
  if (!grader.isDirectory()) continue;
  for (const [name, contents] of [
    ["usage.mjs", usage],
    ["usage-report.mjs", report],
  ]) {
    const path = join(graders, grader.name, name);
    if (!existsSync(path) || readFileSync(path, "utf8") !== contents)
      writeFileSync(path, contents, "utf8");
  }
}

const SKILL_PATHS = [
  "SKILL.md",
  "WORKER_PROTOCOL.md",
  join("bin", "silvermoon.mjs"),
];

const RUNTIME_PATHS = [
  "package.json",
  "bin",
  "lib",
  "adapters",
  "examples",
  "presets",
  join("skills", "silvermoon"),
];

rmSync(legacyDir, { recursive: true, force: true });
rmSync(skillTargetDir, { recursive: true, force: true });
rmSync(runtimeTargetDir, { recursive: true, force: true });
mkdirSync(skillTargetDir, { recursive: true });
mkdirSync(runtimeTargetDir, { recursive: true });

for (const rel of SKILL_PATHS) {
  const src = join(repoRoot, "skills", "silvermoon", rel);
  if (!existsSync(src)) {
    throw new Error(`Missing required Silvermoon skill path: ${src}.`);
  }
  cpSync(src, join(skillTargetDir, rel), {
    recursive: true,
    dereference: false,
  });
}

for (const rel of RUNTIME_PATHS) {
  const src = join(repoRoot, rel);
  if (!existsSync(src)) {
    throw new Error(
      `Missing required Silvermoon runtime path: ${src}. Run "pnpm run build" first.`,
    );
  }
  cpSync(src, join(runtimeTargetDir, rel), {
    recursive: true,
    dereference: false,
  });
}

console.log(
  `Synced Silvermoon skill wrapper (${skillTargetDir}) and runtime (${runtimeTargetDir})`,
);
