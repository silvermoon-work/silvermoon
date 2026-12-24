import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const skillRoot = resolve(__dirname, "..");
const targetDir = join(__dirname, "overlay-silvermoon", "silvermoon");

const REQUIRED_PATHS = [
  "SKILL.md",
  "WORKER_PROTOCOL.md",
  "package.json",
  "bin",
  "lib",
  "adapters",
  "examples",
  "presets",
];

rmSync(targetDir, { recursive: true, force: true });
mkdirSync(targetDir, { recursive: true });

for (const rel of REQUIRED_PATHS) {
  const src = join(skillRoot, rel);
  if (!existsSync(src)) {
    throw new Error(
      `Missing required Silvermoon runtime path: ${src}. Run "npm run build" in skills/silvermoon first.`,
    );
  }
  cpSync(src, join(targetDir, rel), {
    recursive: true,
    dereference: false,
  });
}

console.log(`Synced Silvermoon runtime overlay into ${targetDir}`);
