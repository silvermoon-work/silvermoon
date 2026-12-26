import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

if (!process.env.IPAB_CLI_ENTRY) {
  const state = mkdtempSync(join(tmpdir(), "silvermoon-ipab-fixture-"));
  process.env.IPAB_CLI_ENTRY = fileURLToPath(
    new URL("./ipab-cli.mjs", import.meta.url),
  );
  process.env.IPAB_STATE_DIR = state;
  process.on("exit", () => rmSync(state, { recursive: true, force: true }));
}
