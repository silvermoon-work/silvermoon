import { readdir, realpath } from "node:fs/promises";
import { join } from "node:path";
import { invariant, text, validIdeaId } from "./domain.js";
import { flatHistory, parseFlatEvents } from "./flat.js";
import { absent, readRegular, regular } from "./repository.js";

export interface IdeaSummary {
  readonly id: string;
  readonly alias: string | null;
  readonly abandoned: boolean;
}

/** Read local log facts only; this is not a checkpoint or synchronization check. */
export async function listIdeas(
  repoRoot: string,
): Promise<readonly IdeaSummary[]> {
  const root = await realpath(repoRoot);
  await regular(root, true);
  let base = root;
  for (const part of [".silvermoon", "i"]) {
    base = join(base, part);
    if (await absent(base)) return [];
    await regular(base, true);
  }
  const ideas: IdeaSummary[] = [];
  for (const id of (await readdir(base)).sort()) {
    const directory = join(base, id);
    try {
      invariant(validIdeaId(id), "identity", `Invalid Idea ID: ${id}`);
      await regular(directory, true);
      const events = parseFlatEvents(
        text(await readRegular(join(directory, "events.jsonl"))),
        id,
      );
      let alias: string | null = null;
      for (const event of events) {
        if (event.type === "setAlias") alias = event.alias;
      }
      ideas.push({ id, alias, abandoned: flatHistory(events).abandoned });
    } catch (error) {
      throw new Error(
        `Cannot list Idea at ${directory}: ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }
  }
  return ideas;
}
