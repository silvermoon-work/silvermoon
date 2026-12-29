import { spawnSync } from "node:child_process";
import { tests } from "./lib/run.mjs";
const result = spawnSync(process.execPath, tests(), { stdio: "inherit" });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
