#!/usr/bin/env node
import { composeDispatchPrompt } from "../lib/core.mjs";
import { launchHarness } from "./launch.mjs";

let raw = "";
process.stdin.setEncoding("utf8");
for await (const chunk of process.stdin) {
  raw += chunk;
}
if (!raw.trim()) {
  console.error("claude adapter expected a DispatchPacket JSON on stdin.");
  process.exit(2);
}

const pkt = JSON.parse(raw);
if (pkt.protocolVersion !== 1) {
  console.error(
    `Unsupported DispatchPacket protocolVersion: ${pkt.protocolVersion}`,
  );
  process.exit(2);
}

const prompt = composeDispatchPrompt(pkt);
const res = await launchHarness("claude", {
  cwd: pkt.workspace?.cwd || pkt.ledgerDir || process.cwd(),
  model: pkt.model,
  args: (modelArgs, outputArgs) => ["-p", prompt, ...outputArgs, ...modelArgs],
  stdinArgs: ["-p"],
  structured: ["--output-format", "json"],
  prompt,
});

if (res.error) {
  console.error(`Failed to launch "claude" CLI: ${res.error.message}`);
  process.exit(127);
}
process.exit(res.status ?? 1);
