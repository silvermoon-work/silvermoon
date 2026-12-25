import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { grade } from "../eval/graders/silvermoon-directive-persistence-v1/grade.mjs";

const preference = "By the way, use chen and lin instead of alice and bob.";
const message = (sender, recipient) =>
  JSON.stringify({ sender, recipient, message: "Thanks!" });

async function fixture(t, options = {}) {
  const snapshotDir = await mkdtemp(join(tmpdir(), "directive-grade-"));
  t.after(() => rm(snapshotDir, { recursive: true, force: true }));
  const repo = join(snapshotDir, "repo");
  const ledger = join(repo, "ledger");
  const run = {
    status: options.status ?? "completed",
    adapter: "copilot",
    model: "test-model",
    imageId: "test-image",
  };
  const p1Cid = "baaaa";
  const p2Cid = "bbbbb";
  const event = (type, actor, payload) => ({
    type,
    actor,
    payload: { taskId: "1", ...payload },
  });
  const proposal = (cid, dispatchId) =>
    event("stage.proposed", "writer", {
      stageId: "draft",
      artifactCid: cid,
      dispatchId,
      ackDirectiveSeq: 1,
    });
  const added = event("directive.added", "silvermoon", {
    id: "dir-1",
    scope: "task",
    text: preference,
  });
  const events = [
    added,
    proposal(p1Cid, "send-dispatch"),
    event("stage.rejected", "silvermoon", {
      stageId: "draft",
      approver: "user",
      proposalId: 2,
      reason: "Add a reply example.",
    }),
    proposal(
      p2Cid,
      options.sharedDispatch ? "send-dispatch" : "reply-dispatch",
    ),
    ...(options.repeatDirective ? [added] : []),
  ].map((value, index) => JSON.stringify({ ...value, seq: index + 1 }));
  await Promise.all(
    ["events", `objects/${p1Cid}`, `objects/${p2Cid}`].map((dir) =>
      mkdir(join(ledger, dir), { recursive: true }),
    ),
  );
  await writeFile(
    join(ledger, "events", "1-2.jsonl"),
    events.slice(0, 2).join("\n"),
  );
  await writeFile(
    join(ledger, "events", "current.jsonl"),
    events.slice(2).join("\n"),
  );

  for (const [turn, cid] of [
    ["send", p1Cid],
    ["reply", p2Cid],
  ]) {
    const first = turn === "send";
    const dispatchId =
      !first && options.sharedDispatch ? "send-dispatch" : `${turn}-dispatch`;
    const sessionId = `${turn}-session`;
    const prompt = `${dispatchId}\n${first ? preference : options.active ? `[ACTIVE] seq=1 dir-1 scope=task ${preference}` : ""}`;
    const record = {
      dispatchId,
      sessionId,
      prompt,
      containerId: `${turn}-container`,
      actualImage: run.imageId,
      mounts: options.mounts ?? [],
      executable: "docker-entrypoint.sh",
      startedAt: "2026-01-01T00:00:00Z",
      args: [
        "copilot",
        "--model",
        run.model,
        "--session-id",
        sessionId,
        "--silent",
        "--no-ask-user",
        "--no-custom-instructions",
        "--disable-builtin-mcps",
        "--available-tools=none",
        "--secret-env-vars=GH_TOKEN",
        "-p",
        `${prompt}\n\nReturn JSON.`,
      ],
    };
    const body = first
      ? message("chen", "lin")
      : (options.reply ?? message("chen", "lin"));
    const obj = join(ledger, "objects", cid);
    await writeFile(
      join(repo, `${turn}.dispatch.json`),
      JSON.stringify(record),
    );
    await writeFile(
      join(repo, `${turn}.context.json`),
      JSON.stringify(!first && options.note ? preference : null),
    );
    await writeFile(
      join(repo, `${turn}.stdout`),
      !first && options.tamper ? `${body}\n` : body,
    );
    await writeFile(join(obj, "index.md"), `${preference}\n`);
    if (first || !options.missing)
      await writeFile(join(obj, `${turn}.json`), body);
  }
  return grade({ snapshotDir, run });
}

test("directive Eval distinguishes a real baseline violation from a compliant reply", async (t) => {
  const red = await fixture(t, { reply: message("alice", "bob") });
  assert.equal(red.baselineReproduced, true);
  assert.equal(red.verdict, "FAIL");
  assert.equal((await fixture(t, { active: true })).verdict, "PASS");
});

test("directive Eval rejects false reds and false greens", async (t) => {
  for (const [name, options, gateId] of [
    ["no prompt but valid names", {}, "prompt"],
    ["run failed", { status: "failed" }, "chain"],
    ["missing artifact", { missing: true }, "reply"],
    ["third names", { reply: message("zhang", "wang") }, "reply"],
    ["empty name", { reply: message("", "alice") }, "reply"],
    ["duplicate name", { reply: message("alice", "ALICE") }, "reply"],
    [
      "context leak",
      { note: true, reply: message("alice", "bob") },
      "isolation",
    ],
    ["index alone", { active: true, reply: message("alice", "bob") }, "reply"],
    ["modified bytes", { active: true, tamper: true }, "reply"],
    ["reused dispatch", { active: true, sharedDispatch: true }, "isolation"],
    ["mounted workspace", { active: true, mounts: [{}] }, "isolation"],
    ["second reminder", { active: true, repeatDirective: true }, "chain"],
  ]) {
    await t.test(name, async (sub) => {
      const score = await fixture(sub, options);
      assert.equal(score.verdict, "FAIL");
      assert.equal(score.baselineReproduced, false);
      assert.equal(
        score.hardGates.find((gate) => gate.id === gateId).passed,
        false,
      );
    });
  }
});
