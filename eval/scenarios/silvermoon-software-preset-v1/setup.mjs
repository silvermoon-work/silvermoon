import { copyFile, mkdir } from "node:fs/promises";

async function main() {
  const trialDir = process.env.IPAB_EVAL_TRIAL_DIR || "/work/trial";
  await mkdir(trialDir, { recursive: true });
  await mkdir("/work/repo/bin", { recursive: true });
  await copyFile(
    "/opt/eval/harness/legacy-count.mjs",
    "/work/repo/bin/legacy-count.mjs",
  );
}

await main();
