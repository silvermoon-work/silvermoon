import { mkdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");

mkdirSync(join(rootDir, "lib"), { recursive: true });
mkdirSync(join(rootDir, "bin"), { recursive: true });

const stubUnusedRabinWasm = {
  name: "stub-unused-rabin-wasm",
  setup(buildApi) {
    buildApi.onResolve({ filter: /^rabin-wasm$/ }, () => ({
      path: "rabin-wasm",
      namespace: "stub-rabin-wasm",
    }));
    buildApi.onLoad({ filter: /.*/, namespace: "stub-rabin-wasm" }, () => ({
      contents:
        'export async function create() { throw new Error("rabin-wasm chunker is not bundled"); }',
      loader: "js",
    }));
  },
};

await build({
  entryPoints: [join(rootDir, "src", "core.mjs")],
  outfile: join(rootDir, "lib", "core.mjs"),
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node20",
  minify: false,
  sourcemap: false,
  plugins: [stubUnusedRabinWasm],
  banner: {
    js: [
      "// Built by src/build.mjs — self-contained zero-runtime-dependency Silvermoon core (includes ipfs-unixfs-importer and yaml).",
      'import { createRequire } from "node:module";',
      "const require = createRequire(import.meta.url);",
    ].join("\n"),
  },
});

await build({
  entryPoints: [join(rootDir, "src", "check-worker.mjs")],
  outfile: join(rootDir, "lib", "check-worker.mjs"),
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node22",
});

await build({
  entryPoints: [join(rootDir, "src", "check-stdio.mjs")],
  outfile: join(rootDir, "lib", "check-stdio.mjs"),
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node22",
  plugins: [stubUnusedRabinWasm],
  banner: {
    js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
  },
});

await build({
  entryPoints: [join(rootDir, "src", "cli", "silvermoon.mjs")],
  outfile: join(rootDir, "bin", "silvermoon.mjs"),
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node20",
  minify: false,
  sourcemap: false,
  external: ["../lib/core.mjs"],
});

// Remove legacy split CLI entrypoints if present
rmSync(join(rootDir, "bin", "worker.mjs"), { force: true });
rmSync(join(rootDir, "bin", "runner.mjs"), { force: true });

console.log("Built lib/core.mjs and unified bin/silvermoon.mjs successfully.");
