import { build } from "esbuild";
import { join } from "node:path";

const output = process.env.IPAB_BUILD_DIR;
if (!output)
  throw new Error(
    "Run the project preparation tool to provide IPAB_BUILD_DIR.",
  );
await build({
  entryPoints: ["src/main.ts"],
  outfile: join(output, "app.cjs"),
  platform: "node",
  format: "cjs",
  target: "node22.20",
  bundle: true,
});
