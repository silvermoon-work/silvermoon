import assert from "node:assert/strict";
import { test } from "node:test";
import { indexDirective, stageBasis } from "../src/stage-basis.mjs";
import { applyEventToRawState, createEmptyRawState } from "../src/tower.mjs";

const vector = "bafkreihgzuc5ngtaiomsphnym6riyawic2tanhmf6tnc3qv7bomhm52mki";

test("the canonical raw CID is stable for the same work regardless of unrelated metadata", () => {
  const raw = createEmptyRawState();
  const task = {
    id: "1",
    priority: "normal",
    tower: {
      stages: [
        {
          stageId: "work",
          contractRevision: 1,
          approvalPolicyRevision: 1,
          proposer: "dev",
          deliverable: "work",
          allowSelfReview: false,
          approvers: [],
        },
      ],
    },
  };
  assert.equal(stageBasis(raw, task, 0), vector);
  task.priority = "urgent";
  task.tags = ["urgent"];
  raw.runner.paused = true;
  raw.directives.set("dir-1", {
    id: "dir-1",
    seq: 1,
    scope: "task",
    taskId: "1",
    stageId: "elsewhere",
    role: null,
    text: "not applicable",
  });
  indexDirective(raw, raw.directives.get("dir-1"));
  assert.equal(stageBasis(raw, task, 0), vector);
  task.tower.stages[0].retryNonce = 2;
  assert.notEqual(stageBasis(raw, task, 0), vector);
});

test("old and unversioned event prefixes fail closed without applying state", () => {
  for (const eventSchemaVersion of [1, undefined, 3]) {
    const raw = createEmptyRawState();
    assert.throws(
      () =>
        applyEventToRawState(raw, {
          seq: 1,
          type: "project.initialized",
          actor: "silvermoon",
          eventSchemaVersion,
          payload: { slug: "demo", goal: "private text" },
        }),
      {
        code: "ANDON_LEDGER_INCOMPATIBLE",
        message: /seq=1, type=project\.initialized, version=(1|3|missing)/,
      },
    );
    assert.equal(raw.latestSeq, 0);
    assert.equal(raw.project, null);
  }
});
