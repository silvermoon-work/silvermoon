import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
  rename,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import {
  encodeSchema,
  parseBundleManifest,
  parseBundleType,
} from "@ipab/bundle";
import { describe, expect, it, vi } from "vitest";
import { viewer } from "../src/shared/viewer.js";
import definition from "../schemas/check.json" with { type: "json" };
import { checkSpecDefinition } from "@ipab/check-spec/bundle";

async function testDirectory(prefix: string): Promise<string> {
  await mkdir(resolve(".test-work"), { recursive: true });
  return realpath(await mkdtemp(join(resolve(".test-work"), prefix)));
}

async function startViewer(
  cli: string,
  work: string,
  env: NodeJS.ProcessEnv,
  app: string,
  source: string,
) {
  const command = async (args: string[]) => {
    const result = await promisify(execFile)(
      process.execPath,
      [cli, "--state-dir", join(work, "state"), ...args],
      { env },
    );
    return JSON.parse(result.stdout) as {
      runId: string;
      sessionId: string;
      session: { status: string };
      run: { appExitCode: number };
    };
  };
  const session = await command([
    "exec",
    "--json",
    "--no-browser",
    "--log",
    app,
    source,
    "--no-open",
  ]);
  let url = "";
  await vi.waitFor(
    async () => {
      const log = await readFile(
        join(work, "state", "logs", session.runId, "stderr.log"),
        "utf8",
      );
      url = /Web App URL: (http:\/\/127\.0\.0\.1:\d+\/)/.exec(log)?.[1] ?? "";
      expect(url, log).not.toBe("");
    },
    { timeout: 15_000, interval: 200 },
  );
  return {
    url,
    async closed(this: void) {
      await vi.waitFor(
        async () => {
          const detail = await command([
            "session",
            "show",
            session.sessionId,
            "--json",
          ]);
          expect(detail.session.status).toBe("finished");
          expect(detail.run.appExitCode).toBe(0);
        },
        { timeout: 15_000, interval: 300 },
      );
      return 0;
    },
  };
}

async function stopDaemon(cli: string, work: string, env: NodeJS.ProcessEnv) {
  if (existsSync(join(work, "state", "swarm-daemon", "endpoint.json")))
    await promisify(execFile)(
      process.execPath,
      [cli, "--state-dir", join(work, "state"), "daemon", "stop"],
      { env },
    );
}

describe("shared Check component", { tags: ["unit"] }, () => {
  it("renders the shared Check component using real definition data", () => {
    expect(definition).toEqual(checkSpecDefinition);
    const html = renderToString(
      createElement(viewer, {
        data: {
          name: "Untitled Check",
          description: "Describe the scope of the check.",
          parameter: { schema: { type: "object" } },
          checkpoints: [
            {
              id: "review",
              title: "Review",
              description: "Review the supplied target.",
              instructions: "Read the target and report evidence.",
              output: { description: "Successful output is undefined." },
              rules: [
                {
                  code: "target-valid",
                  description: "The target meets the documented requirements.",
                },
              ],
            },
          ],
        },
      }),
    );
    expect(html).toContain("Untitled Check");
    expect(html).toContain("Review");
    expect(html).toContain("任务总览");
    expect(html).toContain("仅 Spec 定义");
  });
});

describe("built Check viewer App", { tags: ["release-e2e"] }, () => {
  it.each(["cid", "folder", "retained"])(
    "executes the actual App CAR and resolves Markdown from %s before SSR",
    async (mode) => {
      const work = await testDirectory("ipab-check-viewer-");
      const cli = join(
        dirname(fileURLToPath(import.meta.resolve("@ipab/cli/package.json"))),
        "dist",
        "main.js",
      );
      const app = fileURLToPath(new URL("../dist/app.car", import.meta.url));
      const example = fileURLToPath(
        new URL("../../../examples/check-spec", import.meta.url),
      );
      const env = {
        ...process.env,
        TASK_CONTENT_CONFIG: join(work, "store.json"),
        IPAB_SWARM_SYNC_INTERVAL: "86400",
        IPAB_DAEMON_AUTOSTART: "1",
      };
      await writeFile(
        env.TASK_CONTENT_CONFIG,
        JSON.stringify({ backend: "local", dataDir: join(work, "blocks") }),
      );
      const args = ["--state-dir", join(work, "state")];
      async function command(values: string[]): Promise<{ cid: string }> {
        const result = await promisify(execFile)(
          process.execPath,
          [cli, ...args, ...values, "--json"],
          { env },
        );
        const value: unknown = JSON.parse(result.stdout);
        if (
          !value ||
          typeof value !== "object" ||
          !("cid" in value) ||
          typeof value.cid !== "string"
        )
          throw new Error("CLI did not return a content CID");
        return { cid: value.cid };
      }
      try {
        const manifest = parseBundleManifest(
          await readFile(join(example, ".bundle.yaml")),
        );
        const type = parseBundleType(
          await readFile(join(example, manifest.type)),
        );
        expect((await encodeSchema(type)).cid.toString()).toBe(
          (await encodeSchema(definition)).cid.toString(),
        );
        const appIdentity = await command(["bundle", "import", app]);
        const local = join(work, "folder");
        let source = local;
        if (mode === "folder") {
          await mkdir(join(local, "instructions"), { recursive: true });
          for (const path of [
            ".bundle.yaml",
            ".bundle-type.yaml",
            "check.yaml",
            "instructions/project.md",
            "instructions/workspace.md",
          ])
            await writeFile(
              join(local, ...path.split("/")),
              await readFile(join(example, ...path.split("/"))),
            );
          await mkdir(join(local, "data"));
          await mkdir(join(local, "types"));
          await rename(
            join(local, manifest.entry),
            join(local, "data", "check.yaml"),
          );
          await rename(
            join(local, manifest.type),
            join(local, "types", "check.yaml"),
          );
          await writeFile(
            join(local, ".bundle.yaml"),
            JSON.stringify({
              ...manifest,
              entry: "data/check.yaml",
              type: "types/check.yaml",
            }),
          );
        } else {
          const content = await command([
            "bundle",
            "build",
            example,
            "-o",
            join(work, "content.car"),
          ]);
          source = content.cid;
          if (mode === "retained") {
            await promisify(execFile)(
              process.execPath,
              [
                cli,
                ...args,
                "fs",
                "set",
                "tests/check",
                content.cid,
                "--swarm",
                "local",
                "--json",
              ],
              { env },
            );
          }
        }
        const { url, closed } = await startViewer(
          cli,
          work,
          env,
          appIdentity.cid,
          source,
        );
        const host = await fetch(url).then((response) => response.text());
        const secret = /nonce="([^"]+)"/.exec(host)![1]!;
        const post = (path: string, data: unknown) =>
          fetch(new URL(path, url), {
            method: "POST",
            headers: {
              Origin: new URL(url).origin,
              "X-IPAB-Web": secret,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(data),
          });
        const session: unknown = await post("/session", {}).then((response) =>
          response.json(),
        );
        const response = await fetch(new URL("frame/index.html", url));
        const html = await response.text();
        expect(response.status).toBe(200);
        expect(html).toContain("TypeScript 项目");
        expect(html).toContain("任务总览");
        expect(html).toContain("Workspace 配置");
        expect(html).not.toContain("<!--ipab:viewer-->");
        const state = /type="application\/json">([^<]+)<\/script>/.exec(
          html,
        )![1]!;
        expect(state).toContain("只读核对根 manifest");
        expect(state).toContain("报告准确字段");
        expect(state).not.toContain('"instructions":{"path"');
        expect(response.headers.get("cache-control")).toBe("no-store");
        if (mode === "folder") {
          await writeFile(
            join(local, "instructions", "project.md"),
            "Local Markdown auto update",
          );
          await vi.waitFor(
            async () => {
              const changed = await fetch(
                new URL("frame/index.html", url),
              ).then((value) => value.text());
              expect(changed).toContain("Local Markdown auto update");
              expect(changed).toContain('id="ipab-viewer-live"');
            },
            { timeout: 5000, interval: 300 },
          );
        }
        await post("/disconnect", session);
        expect(await closed()).toBe(0);
      } finally {
        await stopDaemon(cli, work, env);
        await rm(work, { recursive: true, force: true });
      }
    },
    60_000,
  );

  it("executes an implemented Check Bundle with session input and via Web bridge", async () => {
    const work = await testDirectory("ipab-check-app-run-");
    const cli = join(
      dirname(fileURLToPath(import.meta.resolve("@ipab/cli/package.json"))),
      "dist",
      "main.js",
    );
    const app = fileURLToPath(new URL("../dist/app.car", import.meta.url));
    const env = {
      ...process.env,
      TASK_CONTENT_CONFIG: join(work, "store.json"),
      IPAB_SWARM_SYNC_INTERVAL: "86400",
      IPAB_DAEMON_AUTOSTART: "1",
    };
    await writeFile(
      env.TASK_CONTENT_CONFIG,
      JSON.stringify({ backend: "local", dataDir: join(work, "blocks") }),
    );
    const baseArgs = ["--state-dir", join(work, "state")];
    const runJson = async (values: string[]): Promise<{ cid: string }> => {
      const result = await promisify(execFile)(
        process.execPath,
        [cli, ...baseArgs, ...values, "--json"],
        { env },
      );
      return JSON.parse(result.stdout) as { cid: string };
    };
    try {
      const appIdentity = await runJson(["bundle", "import", app]);
      const checkDir = join(work, "check-bundle");
      await mkdir(join(checkDir, "instructions"), { recursive: true });
      await writeFile(
        join(checkDir, ".bundle.yaml"),
        JSON.stringify({
          title: "Executable Check",
          entry: "check.yaml",
          type: ".bundle-type.yaml",
        }),
      );
      await writeFile(
        join(checkDir, ".bundle-type.yaml"),
        JSON.stringify(checkSpecDefinition),
      );
      await writeFile(
        join(checkDir, "instructions", "step.md"),
        "Ensure value is greater than zero.",
      );
      await writeFile(
        join(checkDir, "check.yaml"),
        JSON.stringify({
          name: "E2E Check",
          description: "End-to-end executable check.",
          implementation: { entry: "impl.mjs" },
          parameter: {
            schema: {
              type: "object",
              required: ["value"],
              additionalProperties: false,
              properties: { value: { type: "number" } },
            },
          },
          checkpoints: [
            {
              id: "step",
              title: "Check Value",
              description: "Checks value > 0.",
              instructions: { path: "instructions/step.md" },
              handler: "checkValue",
              output: { description: "None." },
              rules: [
                { code: "not-positive", description: "Value must be > 0." },
              ],
            },
          ],
        }),
      );
      await writeFile(
        join(checkDir, "impl.mjs"),
        `export function checkValue(input) {
            if (input.value <= 0) {
              return { pass: false, problems: [{ code: "not-positive", context: { value: input.value } }] };
            }
            return { pass: true };
          }`,
      );
      const content = await runJson([
        "bundle",
        "build",
        checkDir,
        "-o",
        join(work, "check.car"),
      ]);

      // 1. CLI `run` with --input file (business pass; result is in output bundle).
      const inputFile = join(work, "input.json");
      await writeFile(inputFile, JSON.stringify({ value: 7 }));
      const passExecution = await promisify(execFile)(
        process.execPath,
        [
          cli,
          "--state-dir",
          join(work, "state"),
          "exec",
          "--json",
          "--wait",
          "--no-browser",
          appIdentity.cid,
          "run",
          content.cid,
          "--input",
          inputFile,
        ],
        { env },
      );
      const passMeta = JSON.parse(passExecution.stdout) as {
        outputCid?: string | null;
      };
      expect(passMeta.outputCid).toBeTruthy();
      const passEntry = await promisify(execFile)(
        process.execPath,
        [
          cli,
          "--state-dir",
          join(work, "state"),
          "fs",
          "get",
          passMeta.outputCid!,
          "--raw",
          "--output",
          join(work, "pass"),
        ],
        { env },
      );
      expect(passEntry.stderr).toBe("");
      const passDir = join(work, "pass");
      expect(
        JSON.parse(await readFile(join(passDir, "result.json"), "utf8")),
      ).toEqual({
        check: "check",
        checkpoint: "step",
        pass: true,
      });

      // 2. Business failure exits 0 and commits its result in the exact session.
      await writeFile(inputFile, JSON.stringify({ value: -1 }));
      const failExecution = await promisify(execFile)(
        process.execPath,
        [
          cli,
          "--state-dir",
          join(work, "state"),
          "exec",
          "--json",
          "--wait",
          "--no-browser",
          appIdentity.cid,
          "run",
          content.cid,
          "--input",
          inputFile,
        ],
        { env },
      );
      const failMeta = JSON.parse(failExecution.stdout) as {
        outputCid?: string | null;
      };
      expect(failMeta.outputCid).toBeTruthy();
      const failEntry = await promisify(execFile)(
        process.execPath,
        [
          cli,
          "--state-dir",
          join(work, "state"),
          "fs",
          "get",
          failMeta.outputCid!,
          "--raw",
          "--output",
          join(work, "fail"),
        ],
        { env },
      );
      expect(failEntry.stderr).toBe("");
      const failDir = join(work, "fail");
      expect(
        JSON.parse(await readFile(join(failDir, "result.json"), "utf8")),
      ).toEqual({
        check: "check",
        checkpoint: "step",
        pass: false,
        problems: [{ code: "not-positive", context: { value: -1 } }],
      });

      // 3. Web mode RPC `runCheck` over /call.
      const { url, closed } = await startViewer(
        cli,
        work,
        env,
        appIdentity.cid,
        content.cid,
      );
      const host = await fetch(url).then((r) => r.text());
      const secret = /nonce="([^"]+)"/.exec(host)![1]!;
      const post = (path: string, data: unknown) =>
        fetch(new URL(path, url), {
          method: "POST",
          headers: {
            Origin: new URL(url).origin,
            "X-IPAB-Web": secret,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(data),
        });
      const session = (await post("/session", {}).then((r) => r.json())) as {
        session: string;
      };
      const callReply = (await post("/call", {
        session: session.session,
        id: "r1",
        method: "runCheck",
        input: { input: { value: 42 } },
      }).then((r) => r.json())) as {
        type: string;
        value: { ok: boolean; pass: boolean; checkpoint: string };
      };
      expect(callReply.type).toBe("result");
      expect(callReply.value.ok).toBe(true);
      expect(callReply.value.pass).toBe(true);
      expect(callReply.value.checkpoint).toBe("step");

      await post("/disconnect", session);
      expect(await closed()).toBe(0);
    } finally {
      await stopDaemon(cli, work, env);
      await rm(work, { recursive: true, force: true });
    }
  }, 60_000);
});
