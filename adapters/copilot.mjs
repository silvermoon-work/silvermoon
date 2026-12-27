#!/usr/bin/env node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { composeDispatchPrompt } from "../lib/core.mjs";
import { launchHarness } from "./launch.mjs";
import {
  copilotSessionEvents,
  copilotSessionExists,
  copilotSessionProfile,
  readCopilotUsage,
  writeCopilotControl,
} from "./copilot-session.mjs";

let raw = "";
process.stdin.setEncoding("utf8");
for await (const chunk of process.stdin) {
  raw += chunk;
}
if (!raw.trim()) {
  console.error("copilot adapter expected a DispatchPacket JSON on stdin.");
  process.exit(2);
}

const pkt = JSON.parse(raw);
if (pkt.protocolVersion !== 1) {
  console.error(
    `Unsupported DispatchPacket protocolVersion: ${pkt.protocolVersion}`,
  );
  process.exit(2);
}

const emit = (frame) => writeCopilotControl(pkt.dispatchId, frame);
const profile = pkt.session && copilotSessionProfile();
if (pkt.session?.mode === "resume") {
  if (!profile) {
    emit({ kind: "error", code: "resume-failed", beforeWork: true });
    process.exit(1);
  }
  let exists;
  try {
    exists = copilotSessionExists(profile.home, pkt.session.sessionId);
  } catch {
    emit({ kind: "error", code: "resume-failed", beforeWork: true });
    process.exit(1);
  }
  if (!exists) {
    emit({ kind: "error", code: "missing", beforeWork: true });
    process.exit(1);
  }
}
const prompt = composeDispatchPrompt(pkt);
const events = profile && copilotSessionEvents(pkt, prompt, emit);
const usageDir =
  profile && mkdtempSync(join(tmpdir(), "silvermoon-copilot-usage-"));
const usageFile = usageDir && join(usageDir, "usage.json");
let res;
try {
  res = await launchHarness("copilot", {
    cwd: pkt.workspace?.cwd || pkt.ledgerDir || process.cwd(),
    model: pkt.model,
    stdinArgs: [
      "--allow-all-tools",
      "--allow-all-paths",
      "--no-ask-user",
      ...(profile
        ? [
            "--sync-session=off",
            "--excluded-tools=store_memory,vote_memory",
            "--stream",
            "on",
            "--usage-output-file",
            usageFile,
          ]
        : []),
      ...(pkt.session?.mode === "resume"
        ? [`--resume=${pkt.session.sessionId}`]
        : []),
    ],
    structured: ["--output-format", "json"],
    prompt,
    executable: profile?.executable,
    onOutputLine: events?.line,
  });
  let usage;
  if (usageFile) {
    try {
      usage = readCopilotUsage(usageFile);
    } catch {
      console.warn(
        "[SILVERMOON_RUNNER_SESSION:usage] Invalid Copilot usage snapshot.",
      );
    }
  }
  events?.close(usage);
} finally {
  if (usageDir) {
    try {
      rmSync(usageFile, { force: true });
      rmSync(usageDir, { recursive: true, force: true });
    } catch {
      console.warn(
        "[SILVERMOON_RUNNER_SESSION:usage] Cannot remove temporary Copilot usage snapshot.",
      );
    }
  }
}

if (res.error) {
  console.error(`Failed to launch "copilot" CLI: ${res.error.message}`);
  process.exit(127);
}
process.exitCode = res.status ?? 1;
