import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { composeDispatchPrompt } from "../../../lib/core.mjs";

const output = process.env.SM_EVAL_DISPATCH_DIR;
assert.ok(
  output,
  "Set SM_EVAL_DISPATCH_DIR to the isolated capture directory.",
);
const packet = JSON.parse(readFileSync(0, "utf8"));
const prompt = composeDispatchPrompt(packet);
const handler = spawnSync(
  process.execPath,
  [
    "-e",
    `
  const { readFileSync } = require("node:fs");
  process.stdout.write(JSON.stringify({ argv: process.argv.slice(1), prompt: readFileSync(0, "utf8") }));
`,
    "--",
    "--model",
    packet.model,
  ],
  { encoding: "utf8", input: prompt },
);
assert.equal(handler.status, 0, handler.stderr);
writeFileSync(
  join(output, `${packet.dispatchId}.json`),
  JSON.stringify(
    {
      received: JSON.parse(handler.stdout),
      adapterArgv: process.argv.slice(1),
      packet,
    },
    null,
    2,
  ),
);
assert.equal(packet.action, "propose");
const base = [
  packet.cliPath,
  "worker",
  "--as",
  packet.role,
  "--ledger",
  packet.ledgerDir,
];
function worker(command, args) {
  const result = spawnSync(
    process.execPath,
    [...base, command, "--task", packet.taskId, ...args, "--json"],
    { encoding: "utf8" },
  );
  writeFileSync(
    join(output, `${packet.dispatchId}-${command}.log`),
    result.stdout + result.stderr,
  );
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}
const stage = ["--stage", packet.stageId];
const draft = worker("prepare-draft", stage);
writeFileSync(
  join(draft.deliverableDir, "index.md"),
  "# Synthetic workflow evidence\n",
);
writeFileSync(draft.context.draftFile, "Synthetic Worker context snapshot.\n");
worker("propose-stage", [
  ...stage,
  "--from",
  draft.deliverableDir,
  "--summary",
  "Synthetic proposal",
]);
worker("commit-context", ["--from", draft.draftDir, "--cleanup"]);
