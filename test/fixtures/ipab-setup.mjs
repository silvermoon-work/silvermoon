import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const entry = fileURLToPath(new URL("./ipab-cli.mjs", import.meta.url));
if (
  !process.env.IPAB_CLI_ENTRY ||
  (process.env.IPAB_CLI_ENTRY === entry && process.env.NODE_TEST_CONTEXT)
) {
  const state = mkdtempSync(join(tmpdir(), "silvermoon-ipab-fixture-"));
  process.env.IPAB_CLI_ENTRY = entry;
  process.env.IPAB_STATE_DIR = state;
  process.on("exit", () => rmSync(state, { recursive: true, force: true }));
}
