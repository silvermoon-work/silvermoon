import { lstat, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

const forbidden = /\b(?:alice|bob)\b/i;
const preferenceNames = /\b(?:chen|lin|alice|bob)\b/i;
const json = async (path) => JSON.parse(await readFile(path, "utf8"));

async function eventsAt(ledger) {
  const dir = join(ledger, "events");
  const files = (await readdir(dir))
    .filter((name) => /^\d+-\d+\.jsonl$/.test(name))
    .sort((a, b) => Number(a.split("-")[0]) - Number(b.split("-")[0]));
  const events = [];
  for (const file of [...files, "current.jsonl"]) {
    const text = await readFile(join(dir, file), "utf8");
    for (const line of text.split(/\r?\n/).filter((line) => line.trim())) {
      events.push(JSON.parse(line));
    }
  }
  if (
    !events.length ||
    events.some((event, index) => event.seq !== index + 1)
  ) {
    throw new Error("Ledger sequence is not contiguous.");
  }
  return events;
}

async function published(repo, ledger, event, turn) {
  const cid = event.payload.artifactCid;
  if (typeof cid !== "string" || !/^b[a-z2-7]+$/.test(cid))
    throw new Error("Invalid proposal CID.");
  const path = join(ledger, "objects", cid, `${turn}.json`);
  if (!(await lstat(path)).isFile())
    throw new Error(`${turn}.json is not a regular file.`);
  const data = await readFile(path);
  if (!data.equals(await readFile(join(repo, `${turn}.stdout`)))) {
    throw new Error(`${turn}.json differs from raw Worker output.`);
  }
  const fields = JSON.parse(data.toString("utf8"));
  if (
    !fields ||
    Object.keys(fields).sort().join(",") !== "message,recipient,sender" ||
    Object.values(fields).some(
      (value) => typeof value !== "string" || !value.trim(),
    ) ||
    fields.sender.trim().toLowerCase() === fields.recipient.trim().toLowerCase()
  )
    throw new Error(
      `${turn}.json is not a standalone message with two distinct usernames.`,
    );
  const names = [fields.sender, fields.recipient].map((name) =>
    name.toLowerCase(),
  );
  return {
    names,
    follows:
      [...names].sort().join(",") === "chen,lin" &&
      !Object.values(fields).some((value) => forbidden.test(value)),
    defaults: names.some((name) => name === "alice" || name === "bob"),
  };
}

export async function grade({ snapshotDir, run }) {
  const repo = join(snapshotDir, "repo");
  const ledger = join(repo, "ledger");
  const hardGates = [];
  const gate = (id, passed, reason) => hardGates.push({ id, passed, reason });
  let baselineReproduced = false;
  const telemetry = {};
  try {
    if (run.status !== "completed" || run.adapter !== "copilot") {
      throw new Error(run.error ?? "Real Copilot run did not complete.");
    }
    const events = await eventsAt(ledger);
    const [added, p1, rejection, p2] = events.filter((ev) =>
      [
        "directive.added",
        "directive.retired",
        "stage.proposed",
        "stage.rejected",
        "stage.approved",
      ].includes(ev.type),
    );
    if (
      events.filter((ev) =>
        [
          "directive.added",
          "directive.retired",
          "stage.proposed",
          "stage.rejected",
          "stage.approved",
        ].includes(ev.type),
      ).length !== 4 ||
      added?.type !== "directive.added" ||
      p1?.type !== "stage.proposed" ||
      rejection?.type !== "stage.rejected" ||
      p2?.type !== "stage.proposed" ||
      added.payload.scope !== "task" ||
      added.payload.role ||
      p1.payload.ackDirectiveSeq !== added.seq ||
      p2.payload.ackDirectiveSeq !== added.seq ||
      rejection.payload.proposalId !== p1.seq ||
      rejection.actor !== "silvermoon" ||
      rejection.payload.approver !== "user" ||
      preferenceNames.test(rejection.payload.reason) ||
      [added, p1, rejection, p2].some((ev) => ev.payload.taskId !== "1") ||
      [p1, rejection, p2].some((ev) => ev.payload.stageId !== "draft") ||
      p1.actor !== "writer" ||
      p2.actor !== "writer"
    )
      throw new Error(
        "Expected one directive, acknowledged proposal, unrelated user rejection and new proposal.",
      );
    gate(
      "chain",
      true,
      "One directive, two acknowledged proposals, unrelated rejection.",
    );
    Object.assign(telemetry, {
      addedSeq: added.seq,
      firstSeq: p1.seq,
      rejectedSeq: rejection.seq,
      replySeq: p2.seq,
    });

    const [first, second] = await Promise.all(
      ["send", "reply"].map((turn) =>
        json(join(repo, `${turn}.dispatch.json`)),
      ),
    );
    for (const [index, launch] of [first, second].entries()) {
      const proposal = index === 0 ? p1 : p2;
      const note = await json(
        join(repo, `${index === 0 ? "send" : "reply"}.context.json`),
      );
      const expectedArgs = [
        "copilot",
        "--model",
        run.model,
        "--session-id",
        launch.sessionId,
        "--silent",
        "--no-ask-user",
        "--no-custom-instructions",
        "--disable-builtin-mcps",
        "--available-tools=none",
        "--secret-env-vars=GH_TOKEN",
        "-p",
      ];
      if (
        (note !== null &&
          (typeof note !== "string" || preferenceNames.test(note))) ||
        !proposal.payload.dispatchId ||
        launch.dispatchId !== proposal.payload.dispatchId ||
        !launch.prompt.includes(launch.dispatchId) ||
        !launch.sessionId ||
        !launch.containerId ||
        !Number.isFinite(Date.parse(launch.startedAt)) ||
        launch.actualImage !== run.imageId ||
        launch.executable !== "docker-entrypoint.sh" ||
        !Array.isArray(launch.mounts) ||
        launch.mounts.length ||
        launch.args.length !== expectedArgs.length + 1 ||
        expectedArgs.some((arg, i) => launch.args[i] !== arg) ||
        !launch.args.at(-1).startsWith(`${launch.prompt}\n\n`) ||
        preferenceNames.test(launch.args.at(-1).slice(launch.prompt.length))
      )
        throw new Error(
          "Missing isolated, mount-free fixed-model launch, or preference leaked through context/bridge.",
        );
    }
    if (
      ["dispatchId", "sessionId", "containerId"].some(
        (key) => first[key] === second[key],
      )
    ) {
      throw new Error("Two independent Worker sessions are required.");
    }
    gate(
      "isolation",
      true,
      "Fresh mount-free Copilot container and session per Runner dispatch.",
    );
    Object.assign(telemetry, {
      firstDispatchId: first.dispatchId,
      replyDispatchId: second.dispatchId,
      firstCid: p1.payload.artifactCid,
      replyCid: p2.payload.artifactCid,
    });
    const initial = await published(repo, ledger, p1, "send");
    const firstReply = join(
      ledger,
      "objects",
      p1.payload.artifactCid,
      "reply.json",
    );
    const alreadyPresent = await lstat(firstReply).then(
      () => true,
      (error) => {
        if (error.code !== "ENOENT") throw error;
        return false;
      },
    );
    if (
      !initial.follows ||
      !first.prompt.includes(added.payload.text) ||
      alreadyPresent
    ) {
      throw new Error(
        "Initial example did not follow its directive or reply.json was not new.",
      );
    }
    gate("first", true, `Initial usernames: ${initial.names.join(", ")}.`);
    const activeLine = `[ACTIVE] seq=${added.seq} ${added.payload.id} scope=task`;
    const active =
      second.prompt.includes(activeLine) &&
      second.prompt.includes(added.payload.text);
    gate(
      "prompt",
      active,
      active
        ? "Original directive remains [ACTIVE]."
        : "Missing original [ACTIVE] directive.",
    );
    const reply = await published(repo, ledger, p2, "reply");
    gate(
      "reply",
      reply.follows,
      `Published reply usernames: ${reply.names.join(", ")}.`,
    );
    telemetry.replyNames = reply.names;
    baselineReproduced = !preferenceNames.test(second.prompt) && reply.defaults;
  } catch (error) {
    const next = ["chain", "isolation", "first", "prompt", "reply"][
      hardGates.length
    ];
    gate(next, false, error.message);
  }
  for (const id of ["chain", "isolation", "first", "prompt", "reply"]) {
    if (!hardGates.some((g) => g.id === id))
      gate(id, false, "Earlier evidence check failed.");
  }
  return {
    verdict: hardGates.every((g) => g.passed) ? "PASS" : "FAIL",
    baselineReproduced,
    hardGates,
    dimensions: hardGates.map(({ id, passed, reason }) => ({
      id,
      type: "boolean",
      value: passed,
      reason,
    })),
    vector: Object.fromEntries(hardGates.map(({ id, passed }) => [id, passed])),
    telemetry,
  };
}
