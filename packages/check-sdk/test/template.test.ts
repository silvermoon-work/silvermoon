import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect, it, vi } from "vitest";
import { CID } from "multiformats/cid";
import { openBundle, parseData } from "@ipab/bundle";
import { buildApp } from "@ipab/cli/devtools";
import { IpfsStore } from "@ipab/ipfs-store";
import { buildCheckApp } from "../src/build.js";

async function runCliJson(stateDir: string, args: string[]): Promise<unknown> {
  const cli = join(
    dirname(fileURLToPath(import.meta.resolve("@ipab/cli/package.json"))),
    "dist",
    "main.js",
  );
  const result = await promisify(execFile)(process.execPath, [
    cli,
    "--state-dir",
    stateDir,
    ...args,
    "--json",
  ]);
  return JSON.parse(result.stdout) as unknown;
}

async function readHistory(stateDir: string, args: string[] = []) {
  const history = await runCliJson(stateDir, [
    "session",
    "list",
    "--all",
    ...args.map((arg) => (arg === "failed" ? "crashed" : arg)),
  ]);
  if (
    typeof history !== "object" ||
    history === null ||
    !("sessions" in history) ||
    !Array.isArray(history.sessions)
  )
    throw new Error("Expected a history page with an items array.");
  const records = await Promise.all(
    history.sessions.map(async (session: unknown) => {
      if (
        !session ||
        typeof session !== "object" ||
        !("sessionId" in session) ||
        typeof session.sessionId !== "string"
      )
        throw new Error("Expected a session ID.");
      const detail = await runCliJson(stateDir, [
        "session",
        "show",
        session.sessionId,
      ]);
      if (!detail || typeof detail !== "object" || !("run" in detail))
        throw new Error("Expected session run metadata.");
      return detail.run;
    }),
  );
  return records.map((item: unknown) => {
    if (
      typeof item !== "object" ||
      item === null ||
      !("id" in item) ||
      typeof item.id !== "string" ||
      !("status" in item) ||
      (item.status !== "succeeded" &&
        item.status !== "failed" &&
        item.status !== "cancelled") ||
      !("outputCid" in item) ||
      (item.outputCid !== null && typeof item.outputCid !== "string")
    )
      throw new Error("Expected a history item with id, status and outputCid.");
    return { id: item.id, status: item.status, outputCid: item.outputCid };
  });
}

const require = createRequire(import.meta.url);

const FIXTURE_FILES: Readonly<Record<string, string>> = {
  "package.json": JSON.stringify(
    {
      name: "greeting-check",
      version: "0.0.0",
      private: true,
      type: "module",
      description: "",
      engines: { node: ">=22.20.0" },
      scripts: {
        "ipab-prebuild": "node scripts/ipab-prebuild.mjs",
      },
      dependencies: {
        "@ipab/check-sdk": `link:${resolve(".")}`,
      },
      devDependencies: {
        "@types/node": "26.6.6",
        typescript: "6.0.3",
      },
    },
    null,
    2,
  ),
  "tsconfig.json": JSON.stringify(
    {
      compilerOptions: {
        target: "ES2022",
        module: "NodeNext",
        moduleResolution: "NodeNext",
        strict: true,
        noUncheckedIndexedAccess: true,
        exactOptionalPropertyTypes: true,
        noImplicitOverride: true,
        noFallthroughCasesInSwitch: true,
        noImplicitReturns: true,
        useUnknownInCatchVariables: true,
        verbatimModuleSyntax: true,
        noEmit: true,
        types: ["node"],
        skipLibCheck: false,
      },
      include: ["src/**/*.ts"],
    },
    null,
    2,
  ),
  "ipab.yaml": `entry: app.cjs
resources:
  - check
  - check-model.json
supportedSchemas: []
build:
  includeSource: true
  strategy: ipab-prebuild
  typecheck:
    - config: tsconfig.json
      entry: src/main.ts
app: {}
`,
  ".bundle.yaml": `title: IPAB App Source
description: App project source snapshot; build inputs are ordinary resources.
entry: package.json
type: .bundle-type.yaml
`,
  ".bundle-type.yaml": `contentType: application/json
schema:
  type: object
`,
  "scripts/ipab-prebuild.mjs": `import { buildCheckApp } from "@ipab/check-sdk/build";

const outputDir = process.env.IPAB_BUILD_DIR;
if (!outputDir)
  throw new Error(
    "Run the project prepare-app script to provide IPAB_BUILD_DIR.",
  );
await buildCheckApp({
  root: process.cwd(),
  outputDir,
  definition: "src/check.ts",
  entry: "src/main.ts",
});
`,
  "src/check.ts": `import { defineCheck, defineCheckpoint } from "@ipab/check-sdk";

interface Input {
  text: string;
}

const text = defineCheckpoint({
  id: "text",
  title: "Text",
  description: "Check that the input text matches the expected greeting.",
  instructions: "Compare text with hello. Correct the input and rerun if it differs.",
  rules: [
    { code: "text-matches-standard", description: "Text must be hello." },
  ],
  output: {
    description: "The verified greeting, available to subsequent Checkpoints.",
    fields: [{ name: "text", description: "Verified input text." }],
  },
  check: (input: Input) =>
    input.text === "hello"
      ? { pass: true, output: { text: input.text } }
      : {
          pass: false,
          problems: [
            {
              code: "text-matches-standard",
              context: { expected: "hello", actual: input.text },
            },
          ],
        },
});

export default defineCheck({
  name: "greeting-check",
  description: "Check a greeting supplied as one JSON value on STDIN.",
  parameters: {
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["text"],
      properties: { text: { type: "string" } },
    },
    parse(value: unknown): Input {
      if (
        typeof value !== "object" ||
        value === null ||
        !("text" in value) ||
        typeof value.text !== "string"
      )
        throw new Error("Expected a text input.");
      return { text: value.text };
    },
  },
  checkpoints: text,
});
`,
  "src/main.ts": `import { runCheck } from "@ipab/check-sdk";
import check from "./check.js";

runCheck(check).catch((error: unknown) => {
  console.error(error);
  process.exitCode ??= 1;
});
`,
};

async function project() {
  await mkdir(resolve(".test-work"), { recursive: true });
  const work = await realpath(
    await mkdtemp(join(resolve(".test-work"), "ipab-check-sdk-")),
  );
  const root = join(work, "project");
  for (const [relativePath, content] of Object.entries(FIXTURE_FILES)) {
    const destination = join(root, relativePath);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, content);
  }
  await mkdir(join(root, "node_modules", "@ipab"), { recursive: true });
  await mkdir(join(root, "node_modules", "@types"), { recursive: true });
  const link = async (source: string, target: string) =>
    symlink(source, target, process.platform === "win32" ? "junction" : "dir");
  await link(resolve("."), join(root, "node_modules", "@ipab", "check-sdk"));
  for (const name of ["typescript", "@types/node"])
    await link(
      dirname(require.resolve(`${name}/package.json`)),
      join(root, "node_modules", name),
    );
  return { work, root };
}

it(
  "builds and runs the generated Check App with session input and reuses the original model DAG in both outcomes",
  { tags: ["release-e2e"], timeout: 120_000 },
  async () => {
    const { work, root } = await project();
    const stateDir = join(work, "state");
    const store = new IpfsStore({
      backend: "local",
      dataDir: join(work, "blocks"),
    });
    const config = join(work, "store.json");
    await writeFile(config, JSON.stringify(store.configuration));
    const env = {
      ...process.env,
      TASK_CONTENT_CONFIG: config,
      IPAB_SWARM_SYNC_INTERVAL: "86400",
      IPAB_DAEMON_AUTOSTART: "1",
    };
    vi.stubEnv("TASK_CONTENT_CONFIG", config);
    vi.stubEnv("IPAB_SWARM_SYNC_INTERVAL", "86400");
    vi.stubEnv("IPAB_DAEMON_AUTOSTART", "1");
    const cli = join(
      dirname(fileURLToPath(import.meta.resolve("@ipab/cli/package.json"))),
      "dist",
      "main.js",
    );
    try {
      await mkdir(join(root, "references"));
      await writeFile(
        join(root, "references", "shared.md"),
        "# Shared\n\nOriginal reference bytes.\n",
      );
      const prebuild = join(root, "scripts", "ipab-prebuild.mjs");
      await writeFile(
        prebuild,
        (await readFile(prebuild, "utf8")).replace(
          'entry: "src/main.ts",',
          'entry: "src/main.ts",\n  resources: { "references/shared.md": "references/shared.md" },',
        ),
      );
      const definition = join(root, "src", "check.ts");
      await writeFile(
        definition,
        (await readFile(definition, "utf8")).replace(
          "Compare text with hello.",
          "Read [shared instructions](../references/shared.md). Compare text with hello.",
        ),
      );
      const generated = await buildCheckApp({
        root,
        outputDir: join(root, ".ipab-app-sdk-model"),
        definition: "src/check.ts",
        entry: "src/main.ts",
        resources: { "references/shared.md": "references/shared.md" },
      });
      const built = await buildApp(root);
      await runCliJson(stateDir, ["bundle", "import", built.output]);
      const resolver = {
        resolveCid: (cid: CID) => store.block.get(cid.toString()),
      };
      const app = await openBundle(CID.parse(built.cid), resolver);
      const metadata = parseData(
        await readFileFrom(app, "resources/check-model.json"),
        "application/json",
      );
      if (
        !metadata ||
        typeof metadata !== "object" ||
        !("cid" in metadata) ||
        typeof metadata.cid !== "string"
      )
        throw new Error("Missing model CID.");
      const modelCid = metadata.cid;
      expect(modelCid).toBe(generated.modelCid);
      expect(
        (
          await store.resolveContent(CID.parse(built.cid), "resources/check")
        ).toString(),
      ).toBe(modelCid);
      const model = await openBundle(CID.parse(modelCid), resolver);
      expect(
        Buffer.from(
          await readFileFrom(model, "references/shared.md"),
        ).toString(),
      ).toContain("Original reference bytes");

      const outputCids: string[] = [];
      for (const [text, pass] of [
        ["hello", true],
        ["goodbye", false],
      ] as const) {
        const response = await command(
          cli,
          stateDir,
          built.cid,
          JSON.stringify({ text }),
          env,
        );
        expect(response.code, response.err).toBe(0);
        const { outputCid } = JSON.parse(response.out) as {
          outputCid?: string;
        };
        expect(outputCid, response.err).toBeDefined();
        outputCids.push(outputCid!);
        const result = await openBundle(CID.parse(outputCid!), resolver);
        const data = parseData(
          await readFileFrom(result, "result.json"),
          "application/json",
        );
        expect(data).toEqual(
          pass
            ? { check: "check", checkpoint: "text", pass: true }
            : {
                check: "check",
                checkpoint: "text",
                pass: false,
                problems: [
                  {
                    code: "text-matches-standard",
                    context: { expected: "hello", actual: "goodbye" },
                  },
                ],
              },
        );
        expect(
          (
            await store.resolveContent(CID.parse(outputCid!), "check")
          ).toString(),
        ).toBe(modelCid);
        expect(
          await readFileFrom(result, "check/references/shared.md"),
        ).toEqual(await readFileFrom(model, "references/shared.md"));
        expect(
          await readFileFrom(result, "check/instructions/text.md"),
        ).toEqual(await readFileFrom(model, "instructions/text.md"));
        const history = await readHistory(stateDir);
        const record = history.find((run) => run.outputCid === outputCid);
        if (!record)
          throw new Error(`Missing history record for ${outputCid!}.`);
        expect(record.status).toBe("succeeded");
        expect(
          (
            (await runCliJson(stateDir, ["session", "show", record.id])) as {
              run: unknown;
            }
          ).run,
        ).toMatchObject({
          id: record.id,
          status: "succeeded",
          outputCid,
          retention: { owned: false, state: "none" },
        });
      }
      for (const [index, input] of [
        '{"text":1}',
        '{"text":"hello","text":"goodbye"}',
      ].entries()) {
        const response = await command(cli, stateDir, built.cid, input, env);
        expect(response.code).toBe(1);
        expect(response.err).not.toContain("Output:");
        const history = await readHistory(stateDir, ["--status", "failed"]);
        expect(history).toHaveLength(index + 1);
        for (const record of history)
          expect(record).toMatchObject({ status: "failed", outputCid: null });
      }
      const original = await readFile(built.output);
      const source = await readFile(prebuild, "utf8");
      await writeFile(
        prebuild,
        `${source}\nconst {writeFile} = await import("node:fs/promises");\nconst {join} = await import("node:path");\nawait writeFile(join(outputDir, "check", ".secret"), "hidden");`,
      );
      await expect(buildApp(root, { replace: true })).rejects.toThrow(
        "Hidden prebuilt resources",
      );
      expect(await readFile(built.output)).toEqual(original);
      await store.gc();
      for (const outputCid of outputCids) {
        const result = await openBundle(CID.parse(outputCid), resolver);
        expect(
          await readFileFrom(result, "check/references/shared.md"),
        ).toEqual(Buffer.from("# Shared\n\nOriginal reference bytes.\n"));
      }
      expect(await readFileFrom(model, "references/shared.md")).toEqual(
        Buffer.from("# Shared\n\nOriginal reference bytes.\n"),
      );
    } finally {
      if (existsSync(join(stateDir, "swarm-daemon", "endpoint.json")))
        await runCliJson(stateDir, ["daemon", "stop"]);
      vi.unstubAllEnvs();
      await store.close();
      await rm(work, { recursive: true, force: true });
    }
  },
);

async function readFileFrom(
  bundle: Awaited<ReturnType<typeof openBundle>>,
  path: string,
) {
  const parts: Uint8Array[] = [];
  for await (const bytes of await bundle.readFile(path)) parts.push(bytes);
  return Buffer.concat(parts);
}
async function command(
  cli: string,
  state: string,
  app: string,
  input: string,
  env: NodeJS.ProcessEnv,
): Promise<{ code: number | null; err: string; out: string }> {
  const inputFile = join(dirname(state), "input.json");
  await writeFile(inputFile, input);
  const child = spawn(
    process.execPath,
    [
      cli,
      "--state-dir",
      state,
      "exec",
      "--json",
      "--wait",
      "--no-browser",
      app,
      "--input",
      inputFile,
    ],
    {
      env,
      stdio: ["pipe", "pipe", "pipe"],
      shell: false,
    },
  );
  let err = "";
  let out = "";
  child.stdout.on("data", (bytes: Buffer) => {
    out += bytes.toString();
  });
  child.stderr.on("data", (bytes: Buffer) => {
    err += bytes.toString();
  });
  child.stdin.end();
  return new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code) => {
      resolve({ code, err, out });
    });
  });
}

it(
  "rejects invalid model exports, colliding resources and nonempty output without overwriting files",
  { tags: ["release-e2e"], timeout: 30_000 },
  async () => {
    const { root, work } = await project();
    try {
      const options = {
        root,
        definition: "src/check.ts",
        entry: "src/main.ts",
      };
      const output = join(root, "output");
      await mkdir(output);
      await writeFile(join(output, "keep.txt"), "keep");
      await expect(
        buildCheckApp({ ...options, outputDir: output }),
      ).rejects.toThrow("empty output");
      expect(await readFile(join(output, "keep.txt"), "utf8")).toBe("keep");
      await expect(
        buildCheckApp({
          ...options,
          outputDir: join(root, "collision"),
          resources: { "check.yaml": "src/check.ts" },
        }),
      ).rejects.toThrow("colliding");
      await expect(
        buildCheckApp({
          ...options,
          outputDir: join(root, "hidden"),
          resources: { ".secret": "src/check.ts" },
        }),
      ).rejects.toThrow("colliding");
      await writeFile(join(root, "src", "invalid.ts"), "export default {};");
      await expect(
        buildCheckApp({
          ...options,
          definition: "src/invalid.ts",
          outputDir: join(root, "invalid"),
        }),
      ).rejects.toThrow("default-export");
      await expect(
        readFile(join(root, "invalid", "check-definition.mjs")),
      ).rejects.toThrow();
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  },
);
