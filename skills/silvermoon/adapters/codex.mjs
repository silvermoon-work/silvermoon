#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { composeDispatchPrompt } from "../lib/core.mjs";

let raw = "";
for await (const chunk of process.stdin) {
  raw += chunk;
}
if (!raw.trim()) {
  console.error("codex adapter expected a DispatchPacket JSON on stdin.");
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
const args = ["exec"];
if (pkt.model) {
  args.push("--model", pkt.model);
}
args.push(prompt);

const res = spawnSync("codex", args, {
  cwd: pkt.workspace?.cwd || pkt.ledgerDir || process.cwd(),
  stdio: "inherit",
  shell: process.platform === "win32",
});

if (res.error) {
  console.error(`Failed to launch "codex" CLI: ${res.error.message}`);
  process.exit(127);
}
process.exit(res.status ?? 1);
