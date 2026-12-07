import * as fs from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { jcs } from "../src/domain.js";
import { eventSchemaCid } from "../src/flat.js";
import { listIdeas } from "../src/list-ideas.js";

vi.mock("node:fs/promises", { spy: true });

const dirs: string[] = [];
const id = "202612071004a83c";
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(
    dirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })),
  );
});
async function fixture() {
  const base = resolve(".test-work");
  await fs.mkdir(base, { recursive: true });
  const root = await fs.mkdtemp(join(base, "list-ideas-"));
  dirs.push(root);
  return root;
}
async function create(root: string) {
  const directory = join(root, ".silvermoon", "i", id);
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(
    join(directory, "events.jsonl"),
    `${jcs({
      at: "2026-12-07T10:04:00.000Z",
      eventSchemaCid,
      idea: id,
      type: "created",
    })}\n${jcs({ alias: "test", at: "2026-12-07T10:05:00.000Z", type: "setAlias" })}\n`,
  );
}

describe("local Idea discovery", { tags: ["unit"] }, () => {
  it("reads minimal log facts and empty containers", async () => {
    const root = await fixture();
    expect(await listIdeas(root)).toEqual([]);
    await fs.mkdir(join(root, ".silvermoon"));
    expect(await listIdeas(root)).toEqual([]);
    await create(root);
    expect(await listIdeas(root)).toEqual([
      { id, alias: "test", abandoned: false },
    ]);
  });

  it.each([
    ".silvermoon",
    join(".silvermoon", "i"),
    join(".silvermoon", "i", id),
  ])("rejects a directory link at %s without traversing it", async (path) => {
    const root = await fixture(),
      external = await fixture();
    await create(external);
    const link = join(root, path);
    await fs.mkdir(join(link, ".."), { recursive: true });
    await fs.symlink(
      join(external, path),
      link,
      process.platform === "win32" ? "junction" : "dir",
    );
    await expect(listIdeas(root)).rejects.toThrow("regular directory");
  });

  it("rejects a nonregular log, invalid entries and malformed content", async () => {
    const root = await fixture();
    await create(root);
    const log = join(root, ".silvermoon", "i", id, "events.jsonl");
    await fs.writeFile(log, "bad\n");
    await expect(listIdeas(root)).rejects.toThrow(id);
    await fs.rm(log);
    await fs.mkdir(log);
    await expect(listIdeas(root)).rejects.toThrow("regular file");
    await fs.rm(join(log, ".."), { recursive: true });
    await fs.mkdir(join(root, ".silvermoon", "i", "bad"));
    await expect(listIdeas(root)).rejects.toThrow("Invalid Idea ID");
  });

  it("rejects linked logs but does not traverse stage contents", async () => {
    const root = await fixture(),
      external = await fixture();
    await create(root);
    const directory = join(root, ".silvermoon", "i", id);
    await fs.symlink(
      external,
      join(directory, "requirements"),
      process.platform === "win32" ? "junction" : "dir",
    );
    expect(await listIdeas(root)).toEqual([
      { id, alias: "test", abandoned: false },
    ]);
    await fs.rm(join(directory, "events.jsonl"));
    await fs.symlink(
      external,
      join(directory, "events.jsonl"),
      process.platform === "win32" ? "junction" : "dir",
    );
    await expect(listIdeas(root)).rejects.toThrow("regular file");
  });

  it("propagates unreadable directories and files, never as an empty list", async () => {
    const root = await fixture();
    await create(root);
    vi.spyOn(fs, "readdir").mockRejectedValueOnce(
      new Error("EACCES directory"),
    );
    await expect(listIdeas(root)).rejects.toThrow("EACCES directory");
    vi.spyOn(fs, "open").mockRejectedValueOnce(new Error("EACCES log"));
    await expect(listIdeas(root)).rejects.toThrow("EACCES log");
  });
});
