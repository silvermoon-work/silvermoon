import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const [runtime, repo, imageId, timeoutSec] = process.argv.slice(2);
process.on("uncaughtExceptionMonitor", (error) => {
  writeFileSync(
    join(repo, "worker-error.log"),
    String(error.stack ?? error).replaceAll(
      process.env.GH_TOKEN || "\0",
      "[REDACTED]",
    ),
  );
});
const { composeDispatchPrompt } = await import(
  pathToFileURL(join(runtime, "lib", "core.mjs"))
);
const pkt = JSON.parse(readFileSync(0, "utf8"));
if (pkt.action !== "propose" || !pkt.model || pkt.model === "auto") {
  throw new Error("Expected a propose dispatch with a fixed model.");
}
const turn = pkt.rejectionReason ? "reply" : "send";
const prompt = composeDispatchPrompt(pkt);
const format = [
  "Respond only with the complete raw JSON file requested for this turn, without a Markdown fence or other commentary.",
  'Use exactly three string fields: "sender" (username), "recipient" (a different username), and "message" (the message text).',
  "This is a standalone example; choose both example usernames. A submission bridge will handle files and CLI commands.",
].join("\n");
const input = `${prompt}\n\n${format}`;
const sessionId = randomUUID();
const container = `silvermoon-eval-${sessionId}`;
const args = [
  "--model",
  pkt.model,
  "--session-id",
  sessionId,
  "--silent",
  "--no-ask-user",
  "--no-custom-instructions",
  "--disable-builtin-mcps",
  "--available-tools=none",
  "--secret-env-vars=GH_TOKEN",
  "-p",
  input,
];

function docker(args, timeout = 20_000) {
  const result = spawnSync("docker", args, { timeout, encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(
      `Docker ${args[0]} failed (${result.status ?? result.error?.code}): ${result.stderr
        ?.trim()
        .replaceAll(process.env.GH_TOKEN || "\0", "[REDACTED]")}`,
    );
  }
  return result.stdout;
}

const containerId = docker([
  "create",
  "--name",
  container,
  "--network",
  "bridge",
  "--cap-drop=ALL",
  "--security-opt=no-new-privileges",
  "--workdir",
  "/tmp",
  "-e",
  "HOME=/tmp",
  "-e",
  "GH_TOKEN",
  imageId,
  "copilot",
  ...args,
]).trim();
let output;
try {
  const [actualImage, mounts, executable, actualArgs] = docker([
    "inspect",
    "--format",
    "{{.Image}}\n{{json .Mounts}}\n{{.Path}}\n{{json .Args}}",
    containerId,
  ])
    .trim()
    .split("\n");
  output = docker(["start", "-a", containerId], Number(timeoutSec) * 1000);
  const state = JSON.parse(
    docker(["inspect", "--format", "{{json .State}}", containerId]),
  );
  if (state.ExitCode !== 0) throw new Error(`Copilot exited ${state.ExitCode}`);
  writeFileSync(
    join(repo, `${turn}.dispatch.json`),
    JSON.stringify(
      {
        dispatchId: pkt.dispatchId,
        sessionId,
        containerId,
        actualImage,
        mounts: JSON.parse(mounts),
        executable,
        args: JSON.parse(actualArgs),
        prompt,
        pid: state.Pid,
        startedAt: state.StartedAt,
      },
      null,
      2,
    ),
  );
  writeFileSync(join(repo, `${turn}.stdout`), output);
} finally {
  docker(["rm", "-f", containerId]);
}

function worker(cmd) {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [
      join(runtime, "bin", "silvermoon.mjs"),
      "worker",
      ...cmd,
      "--task",
      pkt.taskId,
      "--stage",
      pkt.stageId,
      "--json",
    ],
    {
      encoding: "utf8",
      timeout: 30_000,
      env: { ...process.env, GH_TOKEN: undefined },
    },
  );
  if (status !== 0)
    throw new Error(`Worker ${cmd[0]} failed (${status}): ${stderr}`);
  return JSON.parse(stdout);
}

const { deliverableDir } = worker(["prepare-draft"]);
writeFileSync(
  join(deliverableDir, "index.md"),
  `# Chat example\n\n[Open example](${turn}.json)\n`,
);
writeFileSync(join(deliverableDir, `${turn}.json`), output);
worker([
  "propose-stage",
  "--from",
  deliverableDir,
  "--summary",
  "Standalone chat example",
]);
