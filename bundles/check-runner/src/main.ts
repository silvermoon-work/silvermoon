import { runCheckCli } from "@ipab/check-core/cli";
import type { CheckAppHostContext } from "@ipab/check-core/runtime";

function isHostContext(value: unknown): value is CheckAppHostContext {
  return (
    typeof value === "object" &&
    value !== null &&
    "appCid" in value &&
    typeof value.appCid === "string" &&
    "readFile" in value &&
    typeof value.readFile === "function" &&
    "output" in value &&
    typeof value.output === "object" &&
    value.output !== null &&
    "writeFile" in value.output &&
    typeof value.output.writeFile === "function"
  );
}

async function main(): Promise<void> {
  const context: unknown = Reflect.get(globalThis, "ipab");
  if (!isHostContext(context))
    throw new Error("Check Runner requires the IPAB host output context.");
  await runCheckCli(process.argv.slice(2), { context });
}

void main().catch((error: unknown) => {
  console.error(error);
  if (!process.exitCode) process.exitCode = 1;
});
