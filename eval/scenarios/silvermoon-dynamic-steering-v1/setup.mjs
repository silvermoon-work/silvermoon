import { mkdir } from "node:fs/promises";

async function main() {
  const trialDir = process.env.IPAB_EVAL_TRIAL_DIR || "/work/trial";
  await mkdir(trialDir, { recursive: true });
}

await main();
