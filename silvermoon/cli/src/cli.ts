import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  loadBuiltinManifest,
  type BuiltinAsset,
  type BuiltinEventSchemaAsset,
  type BuiltinKey,
  type BuiltinManifest,
} from "./builtins.js";
import { inspectCidPath, type InspectResult } from "./inspect.js";
import {
  createProcessIpabRunner,
  defaultIpabStateDir,
  ensureBuiltinEventSchemaBlocks,
  ensureBuiltins,
  type IpabExecResult,
  type IpabRunner,
} from "./ipab-bridge.js";
import { buildProgressiveReport, formatProgressiveReport } from "./report.js";

export interface CliIo {
  readonly out: (text: string) => void;
  readonly err: (text: string) => void;
}

export interface CliOptions {
  readonly io?: CliIo;
  readonly cwd?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly runner?: IpabRunner;
  readonly manifest?: BuiltinManifest;
  readonly carPathOf?: (asset: BuiltinAsset) => string;
  readonly schemaPathOf?: (asset: BuiltinEventSchemaAsset) => string;
  readonly ensureSchemaBlocks?: () => Promise<void>;
  readonly inspectReader?: (
    cid: string,
    path: string | undefined,
  ) => Promise<InspectResult>;
}

const { version: CLI_VERSION } = createRequire(import.meta.url)(
  "../package.json",
) as { readonly version: string };

const HELP_TEXT = `silvermoon — Self-contained Silvermoon CLI backed by IPAB local Swarm

Usage:
  silvermoon check-project [--repo <path>] [--state-dir <dir>] [--json]
  silvermoon check-idea <idea> [--repo <path>] [--state-dir <dir>] [--json]
  silvermoon check-changes [--worktree|--staged|--snapshot <rev>|--commit] [--allow-delete <id>...] [--repo <path>] [--state-dir <dir>] [--json]
  silvermoon create-idea [<id>] [--repo <path>] [--language <tag>] [--at <iso>] [--state-dir <dir>]
  silvermoon list-ideas [--repo <path>] [--json]
  silvermoon inspect <cid> [relativePath] [--state-dir <dir>]
  silvermoon --help | --version

check-changes defaults to --worktree; --snapshot accepts HEAD or a full commit ID.
--commit is a compatibility alias for --snapshot HEAD.
Checks exit 0 only when passing; exit 1 also includes unfinished stages and
waiting for acceptance, not just errors. Use --json to inspect diagnostics.
`;

const CHECK_CHANGES_HELP = `Validate a candidate snapshot without requiring stage acceptance or primary synchronization.

Usage:
  silvermoon check-changes [--worktree|--staged|--snapshot <rev>|--commit] [--allow-delete <id>...] [--repo <path>] [--state-dir <dir>] [--json]

Snapshot modes (choose one):
  --worktree        Working files relative to HEAD (default)
  --staged          Git index relative to HEAD
  --snapshot <rev>  HEAD or a full 40/64-hex commit ID, relative to its first parent
  --commit          Compatibility alias for --snapshot HEAD

Examples:
  silvermoon check-changes --staged
  silvermoon check-changes --snapshot HEAD --json

--allow-delete <id>... permits only whole-Idea deletion for the listed IDs.
Existing identity and append-only history checks still apply.
Exit codes: 0 pass, 1 check failure or runtime error, 2 invalid arguments.
`;

const LIST_IDEAS_HELP = `List local Ideas without modifying files or checking stage acceptance.

Usage:
  silvermoon list-ideas [--repo <path>] [--json]

Options:
  --repo <path>  Project root (default: current directory)
  --json         Stable JSON: {"ideas":[{"id":"...","alias":null,"abandoned":false}]}
  -h, --help     Show this help

Examples:
  silvermoon list-ideas
  silvermoon list-ideas --repo . --json

Reads .silvermoon/i in ascending ID order; missing directories mean no Ideas.
Invalid entries or unreadable logs fail without partial output (exit 1).
`;

interface ParsedArgs {
  readonly command: string;
  readonly positional: readonly string[];
  readonly flags: ReadonlyMap<string, string | boolean>;
}

export function parseArgs(argv: readonly string[]): ParsedArgs {
  const flags = new Map<string, string | boolean>();
  const positional: string[] = [];
  const valueFlags = new Set([
    "--repo",
    "--state-dir",
    "--language",
    "--at",
    "--snapshot",
  ]);
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === "--help" || arg === "-h") {
      flags.set("--help", true);
    } else if (arg === "--version" || arg === "-v") {
      flags.set("--version", true);
    } else if (
      arg === "--json" ||
      arg === "--staged" ||
      arg === "--worktree" ||
      arg === "--commit" ||
      arg === "--allow-delete"
    ) {
      flags.set(arg, true);
    } else if (valueFlags.has(arg)) {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) {
        throw new UsageError(`Option ${arg} requires a value.`);
      }
      flags.set(arg, next);
      i += 1;
    } else if (arg.startsWith("-")) {
      throw new UsageError(`Unknown option: ${arg}`);
    } else {
      positional.push(arg);
    }
  }
  if (
    positional[0] === "check-changes" &&
    ["--worktree", "--staged", "--snapshot", "--commit"].filter((flag) =>
      flags.has(flag),
    ).length > 1
  ) {
    throw new UsageError("Choose only one check-changes snapshot mode.");
  }
  const command = positional[0] ?? "";
  return { command, positional: positional.slice(1), flags };
}

class UsageError extends Error {}

function generateIdeaId(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = [
    now.getUTCFullYear(),
    pad(now.getUTCMonth() + 1),
    pad(now.getUTCDate()),
    pad(now.getUTCHours()),
    pad(now.getUTCMinutes()),
  ].join("");
  return `${stamp}${randomBytes(2).toString("hex")}`;
}

function runnerFailure(
  res: { stderr: string; stdout: string },
  fallback: string,
): string {
  return res.stderr || res.stdout || fallback;
}

async function runCheckCommand(options: {
  readonly checkKey: Extract<
    BuiltinKey,
    "projectCheck" | "ideaCheck" | "commitCheck"
  >;
  readonly input: Record<string, unknown>;
  readonly json: boolean;
  readonly stateDir: string;
  readonly manifest: BuiltinManifest;
  readonly runner: IpabRunner;
  readonly io: CliIo;
  readonly carPathOf?: (asset: BuiltinAsset) => string;
  readonly schemaPathOf?: (asset: BuiltinEventSchemaAsset) => string;
  readonly ensureSchemaBlocks?: () => Promise<void>;
  readonly inspectReader?: (
    cid: string,
    path: string | undefined,
  ) => Promise<InspectResult>;
}): Promise<number> {
  const ensured = await ensureBuiltins({
    manifest: options.manifest,
    runner: options.runner,
    stateDir: options.stateDir,
    ...(options.carPathOf ? { carPathOf: options.carPathOf } : {}),
    ...(options.schemaPathOf ? { schemaPathOf: options.schemaPathOf } : {}),
    ...(options.ensureSchemaBlocks
      ? { ensureSchemaBlocks: options.ensureSchemaBlocks }
      : {}),
  });
  for (const conflict of ensured.skippedConflicts) {
    options.io.err(
      `Warning: ipab://local/${conflict.localName} points to ${conflict.existingCid} (not managed by silvermoon); preserving it and running built-in ${conflict.expectedCid}.\n`,
    );
  }

  await mkdir(options.stateDir, { recursive: true });
  const inputDir = await mkdtemp(join(options.stateDir, "silvermoon-input-"));
  let execRes: IpabExecResult;
  try {
    const inputFile = join(inputDir, "input.json");
    await writeFile(inputFile, `${JSON.stringify(options.input)}\n`, {
      mode: 0o600,
    });
    execRes = await options.runner.run(
      [
        "exec",
        "--json",
        "--wait",
        "--no-browser",
        options.manifest.checkRunner.cid,
        "run",
        options.manifest[options.checkKey].cid,
        "--input",
        inputFile,
      ],
      { stateDir: options.stateDir },
    );
  } finally {
    await rm(inputDir, { recursive: true, force: true });
  }
  if (execRes.code !== 0) {
    options.io.err(runnerFailure(execRes, "Check runner execution failed.\n"));
    return 1;
  }

  const execution: unknown = JSON.parse(execRes.stdout);
  if (
    !execution ||
    typeof execution !== "object" ||
    !("outputCid" in execution) ||
    typeof execution.outputCid !== "string" ||
    !execution.outputCid
  ) {
    options.io.err("Check runner did not produce an outputCid.\n");
    return 1;
  }
  const outputCid = execution.outputCid;

  const report = await buildProgressiveReport(outputCid, {
    stateDir: options.stateDir,
    ...(options.inspectReader ? { reader: options.inspectReader } : {}),
  });
  if (options.json) {
    options.io.out(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    options.io.out(formatProgressiveReport(report));
  }
  return report.pass ? 0 : 1;
}

export async function runCli(
  argv: readonly string[],
  options: CliOptions = {},
): Promise<number> {
  const io: CliIo = options.io ?? {
    out: (text) => process.stdout.write(text),
    err: (text) => process.stderr.write(text),
  };
  const cwd = options.cwd ?? process.cwd();
  const env = options.env ?? process.env;

  let parsed: ParsedArgs;
  try {
    parsed = parseArgs(argv);
  } catch (error) {
    io.err(`${error instanceof Error ? error.message : String(error)}\n`);
    return 2;
  }

  if (parsed.flags.get("--version")) {
    io.out(`${CLI_VERSION}\n`);
    return 0;
  }
  if (parsed.flags.get("--help") || !parsed.command) {
    io.out(
      parsed.command === "list-ideas"
        ? LIST_IDEAS_HELP
        : parsed.command === "check-changes"
          ? CHECK_CHANGES_HELP
          : HELP_TEXT,
    );
    return 0;
  }

  const repoFlag = parsed.flags.get("--repo");
  const repoRoot =
    typeof repoFlag === "string" ? resolve(cwd, repoFlag) : resolve(cwd);
  const json = Boolean(parsed.flags.get("--json"));

  try {
    if (parsed.command === "list-ideas") {
      const unsupported = [...parsed.flags.keys()].find(
        (flag) => flag !== "--repo" && flag !== "--json",
      );
      if (parsed.positional.length > 0 || unsupported) {
        io.err(
          `${unsupported ? `Unsupported option for list-ideas: ${unsupported}\n` : ""}Usage: silvermoon list-ideas [--repo <path>] [--json]\n`,
        );
        return 2;
      }
      const { listIdeas } = await import("@silvermoon-work/silvermoon-core");
      const ideas = await listIdeas(repoRoot);
      io.out(
        json
          ? `${JSON.stringify({ ideas }, null, 2)}\n`
          : ideas.length === 0
            ? "No Ideas found.\n"
            : `ID\tALIAS\tSTATUS\n${ideas.map((idea) => `${idea.id}\t${idea.alias ?? "-"}\t${idea.abandoned ? "abandoned" : "active"}`).join("\n")}\n`,
      );
      return 0;
    }

    const stateDirFlag = parsed.flags.get("--state-dir");
    const stateDir =
      typeof stateDirFlag === "string"
        ? resolve(cwd, stateDirFlag)
        : defaultIpabStateDir(env);

    if (parsed.command === "inspect") {
      const cid = parsed.positional[0];
      if (!cid) {
        io.err("Usage: silvermoon inspect <cid> [relativePath]\n");
        return 2;
      }
      const relativePath = parsed.positional[1];
      if (!relativePath) {
        const manifest = options.manifest ?? (await loadBuiltinManifest());
        const trimmedCid = cid.trim();
        if (manifest.eventSchemas.some((entry) => entry.cid === trimmedCid)) {
          if (options.ensureSchemaBlocks) {
            await options.ensureSchemaBlocks();
          } else {
            await ensureBuiltinEventSchemaBlocks({
              manifest,
              ...(options.schemaPathOf
                ? { schemaPathOf: options.schemaPathOf }
                : {}),
            });
          }
        }
      }
      const inspected = options.inspectReader
        ? await options.inspectReader(cid, relativePath)
        : await inspectCidPath(cid, relativePath, { stateDir });
      if (inspected.kind === "directory") {
        if (json) {
          io.out(`${JSON.stringify(inspected, null, 2)}\n`);
        } else {
          for (const entry of inspected.entries) {
            io.out(
              `${entry.type === "directory" ? `${entry.name}/` : entry.name}\n`,
            );
          }
        }
      } else {
        io.out(new TextDecoder("utf-8").decode(inspected.bytes));
      }
      return 0;
    }

    const manifest = options.manifest ?? (await loadBuiltinManifest());
    const runner = options.runner ?? createProcessIpabRunner();
    const shared = {
      json,
      stateDir,
      manifest,
      runner,
      io,
      ...(options.carPathOf ? { carPathOf: options.carPathOf } : {}),
      ...(options.schemaPathOf ? { schemaPathOf: options.schemaPathOf } : {}),
      ...(options.ensureSchemaBlocks
        ? { ensureSchemaBlocks: options.ensureSchemaBlocks }
        : {}),
      ...(options.inspectReader
        ? { inspectReader: options.inspectReader }
        : {}),
    };

    if (parsed.command === "check-project") {
      return await runCheckCommand({
        ...shared,
        checkKey: "projectCheck",
        input: { repoRoot },
      });
    }

    if (parsed.command === "check-idea") {
      const idea = parsed.positional[0];
      if (!idea) {
        io.err("Usage: silvermoon check-idea <idea> [--repo <path>]\n");
        return 2;
      }
      return await runCheckCommand({
        ...shared,
        checkKey: "ideaCheck",
        input: { repoRoot, idea },
      });
    }

    if (parsed.command === "check-changes") {
      const snapshotFlag = parsed.flags.get("--snapshot");
      const snapshot =
        typeof snapshotFlag === "string"
          ? snapshotFlag
          : parsed.flags.get("--staged")
            ? "staged"
            : parsed.flags.get("--commit")
              ? "HEAD"
              : "worktree";
      const allowDelete = Boolean(parsed.flags.get("--allow-delete"));
      return await runCheckCommand({
        ...shared,
        checkKey: "commitCheck",
        input: {
          repoRoot,
          snapshot,
          ...(allowDelete && parsed.positional.length > 0
            ? { allowDelete: parsed.positional }
            : {}),
        },
      });
    }

    if (parsed.command === "create-idea") {
      const ensured = await ensureBuiltins({
        manifest,
        runner,
        stateDir,
        ...(options.carPathOf ? { carPathOf: options.carPathOf } : {}),
        ...(options.schemaPathOf ? { schemaPathOf: options.schemaPathOf } : {}),
        ...(options.ensureSchemaBlocks
          ? { ensureSchemaBlocks: options.ensureSchemaBlocks }
          : {}),
      });
      for (const conflict of ensured.skippedConflicts) {
        io.err(
          `Warning: ipab://local/${conflict.localName} points to ${conflict.existingCid} (not managed by silvermoon); preserving it and running built-in ${conflict.expectedCid}.\n`,
        );
      }
      const now = new Date();
      const ideaId = parsed.positional[0] ?? generateIdeaId(now);
      const atFlag = parsed.flags.get("--at");
      const at = typeof atFlag === "string" ? atFlag : now.toISOString();
      const languageFlag = parsed.flags.get("--language");
      const targetDir = join(repoRoot, ".silvermoon", "i", ideaId);
      const renderArgs = [
        "template",
        "render",
        manifest.ideaTemplate.cid,
        ideaId,
        "-o",
        targetDir,
        "--swarm",
        "local",
        "--param",
        `at=${at}`,
        ...(typeof languageFlag === "string"
          ? ["--param", `language=${languageFlag}`]
          : []),
      ];
      const renderRes = await runner.run(renderArgs, { stateDir, cwd });
      if (renderRes.code !== 0) {
        io.err(runnerFailure(renderRes, "Failed to render Idea.\n"));
        return 1;
      }
      io.out(`Created Idea ${ideaId} at ${targetDir}\n`);
      return 0;
    }

    io.err(`Unknown command: ${parsed.command}\n`);
    return 2;
  } catch (error) {
    io.err(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
}
