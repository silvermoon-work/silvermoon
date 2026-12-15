import { execFile } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";

describe("headless Runner boundaries", { tags: ["unit"] }, () => {
  it("bundles the actual Node entry without UI, Web or SDK build dependencies", async () => {
    const compiled = await build({
      entryPoints: [fileURLToPath(new URL("../src/main.ts", import.meta.url))],
      bundle: true,
      platform: "node",
      format: "cjs",
      write: false,
      metafile: true,
    });
    const inputs = Object.keys(compiled.metafile.inputs);
    expect(inputs.some((path) => path.includes("check-core"))).toBe(true);
    expect(
      inputs.filter((path) =>
        /(?:check-viewer|check-spec|check-sdk|react|remark|rehype|web-app-sdk|bundle-viewer-sdk|vite)(?:[\\/.@-]|$)/.test(
          path,
        ),
      ),
    ).toEqual([]);
    const externalImports = Object.values(compiled.metafile.outputs).flatMap(
      (output) => output.imports.map((item) => item.path),
    );
    expect(externalImports).not.toContain("node:http");
    expect(externalImports).not.toContain("node:https");
  });
});

describe(
  "built headless Runner CAR",
  { tags: ["release-e2e"], timeout: 30_000 },
  () => {
    it("contains an independently named App and only a Node program resource", async () => {
      await mkdir(resolve(".test-work"), { recursive: true });
      const work = await realpath(
        await mkdtemp(join(resolve(".test-work"), "ipab-runner-artifact-")),
      );
      const cli = join(
        dirname(fileURLToPath(import.meta.resolve("@ipab/cli/package.json"))),
        "dist",
        "main.js",
      );
      const state = join(work, "state");
      const exported = join(work, "app");
      const command = async (args: string[]) =>
        promisify(execFile)(
          process.execPath,
          [cli, "--state-dir", state, "--json", ...args],
          {
            env: {
              ...process.env,
              TASK_CONTENT_CONFIG: join(work, "content.json"),
            },
          },
        );
      try {
        await writeFile(
          join(work, "content.json"),
          JSON.stringify({ backend: "local", dataDir: join(work, "blocks") }),
        );
        const imported = await command([
          "bundle",
          "import",
          fileURLToPath(new URL("../dist/app.car", import.meta.url)),
        ]);
        const { cid } = JSON.parse(imported.stdout) as { cid: string };
        await command(["fs", "get", cid, "--output", exported]);
        const app = JSON.parse(
          await readFile(join(exported, "app.json"), "utf8"),
        ) as {
          name: string;
          entry: string;
        };
        expect(app.name).toBe("IPAB Check Runner");
        expect(app.entry).toBe("resources/app.cjs");
        expect(await readdir(join(exported, "resources"))).toEqual(["app.cjs"]);
      } finally {
        await rm(work, { recursive: true, force: true });
      }
    });
  },
);
