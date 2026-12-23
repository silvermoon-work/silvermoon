import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");

// 1. Bundle shared core (including ipfs-unixfs-importer) into a single zero-dep ESM file
mkdirSync(join(rootDir, "lib"), { recursive: true });
await build({
  entryPoints: [join(rootDir, "src", "core.mjs")],
  outfile: join(rootDir, "lib", "core.mjs"),
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node20",
  minify: false,
  sourcemap: false,
  banner: {
    js: "// Built by src/build.mjs — self-contained zero-runtime-dependency PMO core (includes ipfs-unixfs-importer).",
  },
});

// 2. Copy thin role CLI entrypoints (they import only from lib/core.mjs)
const roleTargets = [
  {
    src: join(rootDir, "src", "roles", "pmo.mjs"),
    dest: join(rootDir, "bin", "pmo.mjs"),
  },
  {
    src: join(rootDir, "src", "roles", "runner.mjs"),
    dest: join(rootDir, "bin", "runner.mjs"),
  },
  {
    src: join(rootDir, "src", "roles", "migrate-ledger.mjs"),
    dest: join(rootDir, "bin", "migrate-ledger.mjs"),
  },
  {
    src: join(rootDir, "src", "roles", "adapter-exec.mjs"),
    dest: join(rootDir, "bin", "adapter-exec.mjs"),
  },
  {
    src: join(rootDir, "src", "roles", "pm.mjs"),
    dest: join(rootDir, "skills", "pm", "bin", "pm.mjs"),
  },
  {
    src: join(rootDir, "src", "roles", "arch.mjs"),
    dest: join(rootDir, "skills", "arch", "bin", "arch.mjs"),
  },
  {
    src: join(rootDir, "src", "roles", "dev.mjs"),
    dest: join(rootDir, "skills", "dev", "bin", "dev.mjs"),
  },
  {
    src: join(rootDir, "src", "roles", "qa.mjs"),
    dest: join(rootDir, "skills", "qa", "bin", "qa.mjs"),
  },
];

for (const { src, dest } of roleTargets) {
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(src, dest);
}

console.log("Built lib/core.mjs and all 5 role CLIs successfully.");
