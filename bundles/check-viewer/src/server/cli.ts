import { parseOpenDescriptor } from "@ipab/bundle/open";
import {
  parseRunArgs,
  runCheckCli,
  type ParsedRunCommand,
  type RunCheckCliOptions,
} from "@ipab/check-core/cli";
import { runCheckWebApp, type RunCheckWebAppOptions } from "./web-host.js";
import { viewer } from "../shared/viewer.js";

export {
  MAX_INPUT_BYTES,
  parseSingleJsonUtf8,
  readInputFile,
  readInputStream,
} from "@ipab/check-core/cli";

export type ParsedCliCommand =
  | ParsedRunCommand
  | {
      readonly mode: "view";
      readonly folder?: string;
      readonly source?: string;
      readonly noOpen: boolean;
    };

export function parseCliArgs(argv: readonly string[]): ParsedCliCommand {
  if (argv[0] === "run") return parseRunArgs(argv);
  const noOpen = argv.includes("--no-open");
  const args = argv.filter((value) => value !== "--no-open");
  const folder =
    args.length === 2 && args[0] === "--folder" ? args[1] : undefined;
  if (!folder && (args.length !== 1 || args[0] === "--folder"))
    throw new Error("Expected one folder, pin or CID, or --folder PATH");
  return {
    mode: "view",
    ...(folder !== undefined ? { folder } : { source: args[0]! }),
    noOpen,
  };
}

export interface RunCliOptions extends RunCheckCliOptions {
  readonly runWebApp?: (options: RunCheckWebAppOptions) => Promise<void>;
}

export async function runCli(
  argv: readonly string[],
  options: RunCliOptions = {},
): Promise<void> {
  const parsed = parseCliArgs(argv);
  if (parsed.mode === "run") return runCheckCli(argv, options);
  if (!options.context)
    throw new Error("Check Web App requires the IPAB host context.");
  const appCid = options.context.appCid;
  const startWebApp = options.runWebApp ?? runCheckWebApp;
  await startWebApp({
    context: options.context,
    ...(parsed.folder !== undefined
      ? { folder: parsed.folder }
      : { source: parsed.source! }),
    viewer,
    frontendRoot: "resources/web",
    openBrowser: !parsed.noOpen,
    onListening: (url) => {
      const descriptor = parseOpenDescriptor({
        version: 1,
        appCid,
        bundleCid: appCid,
        interfaces: { web: { url } },
      });
      const write =
        options.stdout ?? ((text: string) => process.stdout.write(text));
      write(`${JSON.stringify(descriptor)}\n`);
    },
    ...(options.signal ? { signal: options.signal } : {}),
  });
}
