import { execFile } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { promisify } from "node:util";
import {
  eventSchemaCid,
  jcs,
  legacyEventSchemaCid,
} from "@silvermoon-work/silvermoon-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runCli } from "../src/cli.js";

const dirs: string[] = [];
const first = "202612071004a83c";
const second = "202612071005abcd";
const at = "2026-12-07T10:06:00.000Z";

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(
    dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

async function fixture(): Promise<string> {
  await mkdir(resolve(".test-work"), { recursive: true });
  const root = await mkdtemp(join(resolve(".test-work"), "list-ideas-"));
  dirs.push(root);
  return root;
}

async function idea(
  root: string,
  id = first,
  schema = eventSchemaCid,
): Promise<string> {
  const directory = join(root, ".silvermoon", "i", id);
  await mkdir(directory, { recursive: true });
  const log = `${jcs({
    at: `2026-12-07T10:${id.slice(10, 12)}:00.000Z`,
    eventSchemaCid: schema,
    idea: id,
    type: "created",
  })}\n`;
  await writeFile(join(directory, "events.jsonl"), log);
  return log;
}

async function run(root: string, args: string[] = []) {
  let out = "",
    err = "";
  const runner = {
    run: vi.fn(() => {
      throw new Error("IPAB must not run");
    }),
  };
  const code = await runCli(["list-ideas", ...args], {
    cwd: root,
    env: {},
    runner,
    io: {
      out: (value) => {
        out += value;
      },
      err: (value) => {
        err += value;
      },
    },
  });
  expect(runner.run).not.toHaveBeenCalled();
  return { code, out, err };
}

describe("list-ideas", { tags: ["unit"] }, () => {
  it("distinguishes empty/missing containers without creating files", async () => {
    const root = await fixture();
    expect(await run(root)).toEqual({
      code: 0,
      out: "No Ideas found.\n",
      err: "",
    });
    expect(await readdir(root)).toEqual([]);
    await mkdir(join(root, ".silvermoon"));
    expect(JSON.parse((await run(root, ["--json"])).out)).toEqual({
      ideas: [],
    });
    await mkdir(join(root, ".silvermoon", "i"));
    expect(await run(root)).toEqual({
      code: 0,
      out: "No Ideas found.\n",
      err: "",
    });
  });

  it("lists sorted exact IDs and latest alias/lifecycle facts without mutation or config", async () => {
    const root = await fixture();
    await idea(root, second);
    const log = await idea(root, first, legacyEventSchemaCid);
    const events = [
      { alias: "old", at, type: "setAlias" },
      { alias: null, at, type: "setAlias" },
      { alias: "current", at, type: "setAlias" },
      { at, reason: "paused", type: "abandon" },
      { at, type: "resume" },
    ];
    const path = join(root, ".silvermoon", "i", first, "events.jsonl");
    const bytes = log + events.map((event) => `${jcs(event)}\n`).join("");
    await writeFile(path, bytes);
    const other = join(root, ".silvermoon", "i", second, "events.jsonl");
    await writeFile(
      other,
      (await readFile(other, "utf8")) +
        `${jcs({ at, reason: "paused", type: "abandon" })}\n`,
    );
    const result = await run(root, ["--json"]);
    expect(result.code).toBe(0);
    expect(result.err).toBe("");
    expect(JSON.parse(result.out)).toEqual({
      ideas: [
        { id: first, alias: "current", abandoned: false },
        { id: second, alias: null, abandoned: true },
      ],
    });
    expect((await run(root)).out).toBe(
      `ID\tALIAS\tSTATUS\n${first}\tcurrent\tactive\n${second}\t-\tabandoned\n`,
    );
    expect(await readFile(path, "utf8")).toBe(bytes);
    expect(await readdir(root)).toEqual([".silvermoon"]);
    expect(await readdir(join(root, ".silvermoon"))).toEqual(["i"]);
  });

  it("resolves --repo relative to cwd rather than searching parents", async () => {
    const root = await fixture();
    const repo = join(root, "project");
    await idea(repo);
    expect(
      JSON.parse((await run(root, ["--repo", "project", "--json"])).out),
    ).toEqual({ ideas: [{ id: first, alias: null, abandoned: false }] });
    expect((await run(root)).out).toBe("No Ideas found.\n");
    expect((await run(root, ["--repo", repo])).out).toContain(first);
  });

  it.each([
    ["extra"],
    ["--repo"],
    ["--unknown"],
    ["--state-dir", "state"],
    ["--language", "en-US"],
    ["--at", at],
    ["--staged"],
    ["--worktree"],
    ["--commit"],
    ["--snapshot", "HEAD"],
    ["--allow-delete"],
  ])("rejects unsupported arguments: %j", async (...args) => {
    const result = await run(await fixture(), args);
    expect(result.code).toBe(2);
    expect(result.out).toBe("");
    expect(result.err).not.toBe("");
  });

  it.each(["--help", "-h"])("provides command help with %s", async (flag) => {
    const result = await run(await fixture(), [flag]);
    expect(result.code).toBe(0);
    expect(result.out).toContain("silvermoon list-ideas --repo . --json");
    expect(result.err).toBe("");
  });

  it.each(["junk", "", "{}\n", "\ufffd\n"])(
    "fails closed for malformed log %j",
    async (log) => {
      const root = await fixture();
      await idea(root);
      await idea(root, second);
      await writeFile(
        join(root, ".silvermoon", "i", second, "events.jsonl"),
        log,
      );
      const result = await run(root, ["--json"]);
      expect(result.code).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toContain(second);
    },
  );

  it.each(["invalid-id", "202602301004a83c"])(
    "rejects invalid entries %s",
    async (id) => {
      const root = await fixture();
      await mkdir(join(root, ".silvermoon", "i", id), { recursive: true });
      expect(await run(root)).toMatchObject({ code: 1, out: "" });
    },
  );

  it("reports missing logs and invalid container/file types rather than empty success", async () => {
    const root = await fixture();
    const log = join(root, ".silvermoon", "i", first, "events.jsonl");
    await idea(root);
    await rm(log);
    expect(await run(root)).toMatchObject({ code: 1, out: "" });
    await mkdir(log);
    expect(await run(root)).toMatchObject({ code: 1, out: "" });
    await rm(join(root, ".silvermoon"), { recursive: true });
    await writeFile(join(root, ".silvermoon"), "");
    expect(await run(root)).toMatchObject({ code: 1, out: "" });
    expect(await run(root, ["--repo", "missing"])).toMatchObject({
      code: 1,
      out: "",
    });
  });
});

describe("built list-ideas", { tags: ["release-e2e"] }, () => {
  it("runs the packaged CLI without a builtin manifest or IPAB state", async () => {
    const root = await fixture();
    const repo = join(root, "repo");
    await idea(repo);
    const tool = join(root, "tool");
    await cp(resolve("dist"), join(tool, "dist"), {
      recursive: true,
      filter: (source) => basename(source) !== "builtins",
    });
    await cp(resolve("package.json"), join(tool, "package.json"));
    expect(await readFile(join(tool, "dist", "cli.js"), "utf8")).not.toContain(
      "@silvermoon-work/silvermoon-core",
    );
    const { stdout, stderr } = await promisify(execFile)(
      process.execPath,
      [join(tool, "dist", "main.js"), "list-ideas", "--repo", repo, "--json"],
      { env: { ...process.env, IPAB_STATE_DIR: join(root, "unused-state") } },
    );
    expect(stderr).toBe("");
    expect(JSON.parse(stdout)).toEqual({
      ideas: [{ id: first, alias: null, abandoned: false }],
    });
    expect(await readdir(root)).toEqual(["repo", "tool"]);
    expect(await readdir(repo)).toEqual([".silvermoon"]);
  });
});
