import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { grade } from "../../graders/silvermoon-directive-persistence-v1/grade.mjs";

const dir = fileURLToPath(new URL(".", import.meta.url));
const scenario = JSON.parse(readFileSync(join(dir, "scenario.json"), "utf8"));
const preference =
  "By the way, in examples and tests, use chen and lin instead of alice and bob for usernames.";
const mark = (file, value) =>
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);

function command(executable, args, { input, env, timeout = 40_000 } = {}) {
  const result = spawnSync(executable, args, {
    input,
    env,
    timeout,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(
      `${executable} exited ${result.status ?? result.error?.code}: ${result.stderr?.trim()}`,
    );
  }
  return result.stdout;
}

export async function runDirectivePersistence({
  overlayDir,
  runOut,
  scoreOut,
  model,
}) {
  if (existsSync(runOut) || existsSync(scoreOut)) {
    throw new Error("Directive persistence requires a fresh output directory.");
  }
  const repo = join(runOut, "repo");
  const home = join(runOut, "home");
  const ledger = join(repo, "ledger");
  const runtime = join(overlayDir, "runtime");
  const env = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    SystemRoot: process.env.SystemRoot,
    SILVERMOON_HOME: home,
    GH_TOKEN: process.env.IPAB_EVAL_GH_TOKEN,
  };
  mkdirSync(repo, { recursive: true });
  mkdirSync(home);
  mkdirSync(scoreOut);
  const run = {
    adapter: "copilot",
    scenario: scenario.name,
    model,
    status: "failed",
  };
  const cli = (args, input, timeout) =>
    JSON.parse(
      command(
        process.execPath,
        [
          join(runtime, "bin", "silvermoon.mjs"),
          ...args,
          "--ledger",
          ledger,
          "--json",
        ],
        { env, input, timeout },
      ),
    );
  try {
    if (!env.GH_TOKEN) throw new Error("IPAB_EVAL_GH_TOKEN is required.");
    run.imageId = command(
      "docker",
      [
        "image",
        "inspect",
        "--format",
        "{{.Id}}",
        "ipab-eval/copilot-base:local",
      ],
      { env },
    ).trim();
    mark(join(home, "config.json"), {
      adapters: {
        isolated: {
          executable: process.execPath,
          args: [
            join(dir, "worker.mjs"),
            runtime,
            repo,
            run.imageId,
            String(scenario.turnTimeoutSec),
          ],
        },
      },
    });
    cli(
      ["init-project", "--slug", "message-examples", "--goal", "-"],
      "Provide standalone message examples for a networking textbook.",
    );
    cli([
      "define-role",
      "--id",
      "writer",
      "--from",
      join(dir, "fixture", "role"),
    ]);
    cli([
      "set-role-model",
      "--harness",
      "isolated",
      "--role",
      "writer",
      "--model",
      model,
    ]);
    cli(
      [
        "create-task",
        "--title",
        "Two-party message exchange",
        "--description",
        "-",
        "--tower",
        JSON.stringify({
          stages: [
            {
              id: "draft",
              label: "Draft",
              deliverable: "01-draft",
              proposer: "writer",
              approvers: ["user"],
            },
          ],
        }),
        "--workspace-mode",
        "none",
        "--activate",
      ],
      scenario.turns[0].prompt,
    );
    cli(
      ["add-directive", "--scope", "task", "--task", "1", "--text", "-"],
      preference,
    );
    for (const [index, turn] of scenario.turns.entries()) {
      const note = join(ledger, "tasks", "1", "context", "writer.md");
      writeFileSync(
        join(repo, `${turn.id}.context.json`),
        JSON.stringify(existsSync(note) ? readFileSync(note, "utf8") : null),
      );
      const result = cli(
        ["run", "--adapter", "isolated"],
        undefined,
        (scenario.turnTimeoutSec + 30) * 1000,
      );
      mark(join(repo, `${turn.id}.runner.json`), result);
      const task = cli([
        "worker",
        "--as",
        "writer",
        "show-task",
        "--task",
        "1",
      ]).task;
      const stage = task.stages[0];
      if (stage.status !== "proposed" || stage.proposals.length !== index + 1) {
        throw new Error(
          `Turn ${turn.id} did not publish exactly one new Worker proposal.`,
        );
      }
      if (index === 0) {
        cli(
          [
            "reject-stage",
            "--task",
            "1",
            "--stage",
            "draft",
            "--proposal",
            String(stage.currentProposalId),
            "--reason",
            "-",
          ],
          scenario.turns[1].prompt,
        );
      }
    }
    run.status = "completed";
  } catch (error) {
    run.error = String(error).replaceAll(env.GH_TOKEN || "\0", "[REDACTED]");
    console.error(run.error);
  }
  mark(join(runOut, "run.json"), run);
  const score = await grade({ snapshotDir: runOut, run });
  mark(join(scoreOut, "score.json"), score);
  return {
    runExitCode: run.status === "completed" ? 0 : 1,
    verdict: score.verdict,
    hardGates: `${score.hardGates.filter((g) => g.passed).length}/${score.hardGates.length}`,
    gateDetails: score.hardGates,
  };
}
