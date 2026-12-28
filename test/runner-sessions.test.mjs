import assert from "node:assert/strict";
import { test } from "node:test";
import { copilotSessionEvents } from "../adapters/copilot-session.mjs";
import {
  composeDispatchPrompt,
  dispatchPromptBaseline,
} from "../src/prompt.mjs";
import {
  attemptUsage,
  comparableTokens,
  differenceUsage,
} from "../src/runner-session-usage.mjs";
import { parseSessionPolicy, planSession } from "../src/runner-sessions.mjs";
import { sessionControl } from "../src/session-control.mjs";
import { stageBasis } from "../src/stage-basis.mjs";
import { measureStageConvergence } from "../src/stage-convergence.mjs";
import { EVENT_SCHEMA_VERSION, reduceEvents } from "../src/tower.mjs";
import { sessionMetrics } from "../eval/usage-report.mjs";
import { normalizeUsage } from "../src/usage.mjs";

const id = "01234567-89ab-cdef-0123-456789abcdef";
const binding = {
  harness: "copilot",
  model: "test",
  roleCid: "cid",
  workspace: "ws",
  profile: "profile",
  anchor: "event",
};
const base = { ...binding, kind: "ready", turnCount: 12 };
const pkt = {
  dispatchId: "dsp_test",
  session: { mode: "resume", sessionId: id },
};
const frame = (value) =>
  `${JSON.stringify({ v: 1, dispatchId: pkt.dispatchId, ...value })}\n`;

test("session decisions use actual last-window occupancy or a dispatch budget, not accumulated usage", () => {
  const policy = parseSessionPolicy({});
  const resolve = (fields) =>
    planSession(binding, { ...base, ...fields }, policy);
  assert.equal(resolve({}), "max-dispatches");
  assert.equal(resolve({ turnCount: 11 }), null);
  assert.equal(
    resolve({
      contextTelemetry: { lastContextTokens: 40_000, contextWindow: 200_000 },
    }),
    null,
  );
  assert.equal(
    resolve({
      contextTelemetry: { lastContextTokens: 120_000, contextWindow: 200_000 },
    }),
    "context-ratio",
  );
  assert.equal(
    resolve({
      contextTelemetry: { lastContextTokens: 200_000, contextWindow: 200_000 },
    }),
    "overflow",
  );
  assert.equal(
    resolve({ turnCount: 1, contextTelemetry: { compactedByHarness: true } }),
    "compacted",
  );
  for (const [property, reason] of Object.entries({
    harness: "harness-changed",
    workspace: "workspace-changed",
    model: "model-changed",
    roleCid: "role-changed",
    profile: "invalid-state",
    anchor: "invalid-state",
  })) {
    assert.equal(resolve({ [property]: "other" }), reason);
  }
  for (const flags of [
    { "session-mode": ["auto", "off"] },
    { "session-context-ratio": "NaN" },
    { "session-context-ratio": "1.001" },
    { "session-context-ratio": "0" },
    { "session-max-dispatches": "1.5" },
    { "session-max-dispatches": "9007199254740992" },
    { "reset-session": "01:dev" },
    { "reset-session": "53:user" },
  ])
    assert.throws(() => parseSessionPolicy(flags), {
      code: "INVALID_ARGUMENT",
    });
  assert.deepEqual(
    parseSessionPolicy({
      "reset-session": "53:dev",
      "session-context-ratio": "1",
    }).resetKey,
    ["53", "dev"],
  );
});

test("control frames bind to one attempt and fail closed on mismatches or alleged pre-work errors after output", () => {
  const confirmation = { kind: "session", state: "resumed", sessionId: id };
  for (const chunks of [
    [frame({ ...confirmation, dispatchId: "dsp_other" })],
    [frame({ ...confirmation, state: "created" })],
    [frame({ ...confirmation, sessionId: "anything&echo" })],
    [
      frame({
        ...confirmation,
        sessionId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
      }),
    ],
    [frame(confirmation), frame(confirmation)],
    [
      frame({ kind: "first-output" }),
      frame({ kind: "error", code: "overflow", beforeWork: true }),
    ],
    [frame({ kind: "session", unused: "x".repeat(5000) })],
    Array(17).fill(frame({ kind: "context", contextTelemetry: {} })),
  ]) {
    const control = sessionControl(pkt, performance.now());
    chunks.forEach(control.push);
    assert.deepEqual(control.close(), { invalid: true });
  }
  const good = sessionControl(pkt, performance.now());
  good.push(
    frame({
      kind: "context",
      contextTelemetry: {
        lastContextTokens: 120,
        contextWindow: 200,
        compactedByHarness: true,
      },
    }),
  );
  good.push(
    frame({ kind: "context", contextTelemetry: { lastContextTokens: -1 } }),
  );
  good.push(frame(confirmation));
  assert.deepEqual(good.close(), {
    sessionId: id,
    contextTelemetry: { compactedByHarness: true },
  });
});

test("compact survives malformed window numbers and later malformed frames", () => {
  const confirmation = { kind: "session", state: "resumed", sessionId: id };
  for (const contextTelemetry of [
    { compactedByHarness: true, contextWindow: 0 },
    { compactedByHarness: true, lastContextTokens: -1 },
    { compactedByHarness: true, lastContextTokens: 1.5 },
  ]) {
    const control = sessionControl(pkt, performance.now());
    control.push(frame({ kind: "context", contextTelemetry }));
    control.push(frame(confirmation));
    assert.deepEqual(control.close(), {
      sessionId: id,
      contextTelemetry: { compactedByHarness: true },
    });
    control.push(frame(confirmation));
    assert.deepEqual(control.close(), {
      invalid: true,
      contextTelemetry: { compactedByHarness: true },
    });
  }
  const missingFinal = sessionControl(pkt, performance.now());
  missingFinal.push(
    frame({
      kind: "context",
      contextTelemetry: { lastContextTokens: 300, contextWindow: 400 },
    }),
  );
  missingFinal.push(frame({ kind: "context", contextTelemetry: {} }));
  missingFinal.push(frame(confirmation));
  assert.deepEqual(missingFinal.close(), {
    sessionId: id,
    contextTelemetry: undefined,
  });
});

test("hot prompt refreshes authority, changed context and directive removals without cold background", () => {
  const previous = {
    ...pkt,
    taskId: "1",
    taskTitle: "Topic",
    taskDescription: "Frozen initial background",
    stageId: "first",
    action: "review",
    role: "dev",
    stageContract: { byRole: { dev: "Only old focus" } },
    activeDirectives: [
      { id: "retired", acknowledged: true, text: "Obsolete text" },
      { id: "keep", acknowledged: true, text: "Unchanged directive" },
      { id: "pending", acknowledged: false, text: "Requires acknowledgement" },
    ],
    wikiCid: "oldWiki",
  };
  const hot = {
    ...previous,
    stageId: "next",
    expectedProposalId: 31,
    expectedUpstreamConsensusId: null,
    currentArtifactCid: "newCid",
    stageContract: { instructions: "New contract" },
    activeDirectives: previous.activeDirectives.slice(1),
    pendingDirectives: [{ id: "not-active", text: "Ignore pending-only" }],
    wikiCid: "newWiki",
    wikiPath: "newPath",
    session: {
      mode: "resume",
      delta: { baseline: dispatchPromptBaseline(previous), nearLimit: true },
    },
  };
  const prompt = composeDispatchPrompt(hot);
  assert.match(
    prompt,
    /^These instructions and authorizations replace all prior/,
  );
  assert.match(
    prompt,
    /expectedProposalId=31, expectedUpstreamConsensusId=null/,
  );
  assert.match(
    prompt,
    /Current effective directive IDs \(replace prior set\): \["keep","pending"\]/,
  );
  assert.match(
    prompt,
    /Removed or no longer applicable directive IDs: \["retired"\]/,
  );
  assert.match(prompt, /Requires acknowledgement/);
  assert.match(prompt, /Review focus: none/);
  assert.match(prompt, /newWiki/);
  assert.match(prompt, /near its dispatch limit/);
  assert.doesNotMatch(
    prompt,
    /Frozen initial background|Only old focus|Obsolete text|Unchanged directive|Ignore pending-only/,
  );
  const updated = composeDispatchPrompt({
    ...hot,
    activeDirectives: [
      { ...hot.activeDirectives[0], text: "Updated directive" },
      { id: "added", text: "New directive" },
    ],
  });
  assert.match(updated, /Updated directive/);
  assert.match(updated, /New directive/);
  assert.match(
    updated,
    /Removed or no longer applicable directive IDs: \["retired","pending"\]/,
  );
  const cleared = composeDispatchPrompt({ ...hot, activeDirectives: [] });
  assert.match(
    cleared,
    /Current effective directive IDs \(replace prior set\): \[\]/,
  );
  assert.match(
    cleared,
    /Removed or no longer applicable directive IDs: \["retired","keep","pending"\]/,
  );
});

test("native Copilot session and first output require the current turn, not history or tools", () => {
  const frames = [];
  const stream = copilotSessionEvents(pkt, "Current prompt", (frame) =>
    frames.push(frame),
  );
  const feed = (type, data, extra) =>
    stream.line(JSON.stringify({ type, data, ...extra }));
  feed("session.resume", { alreadyInUse: false });
  feed("user.message", { content: "Historical prompt", turnId: "old" });
  feed("model.call_start", { turnId: "old" });
  feed("assistant.message_delta", {
    deltaContent: "historical",
    messageId: "history",
  });
  feed("user.message", {
    content: "Current prompt",
    turnId: "now",
    parentAgentTaskId: "native-root-task",
  });
  feed("model.call_start", { turnId: "now" });
  feed("user.message", {
    agentId: "child",
    parentToolCallId: "tool",
    turnId: "child",
    content: "nested",
  });
  feed("assistant.message_start", { messageId: "assistant" });
  feed("assistant.message_delta", {
    deltaContent: "tool echo",
    messageId: "assistant",
    toolCallId: "nested",
  });
  assert.deepEqual(frames, []);
  feed("assistant.message_delta", {
    deltaContent: "now",
    messageId: "assistant",
  });
  assert.deepEqual(frames, [{ kind: "first-output" }]);
  feed(
    "user.message",
    { turnId: "tool-turn", content: "nested tool message" },
    { toolCallId: "nested" },
  );
  feed("result", undefined, { sessionId: id });
  stream.close();
  assert.deepEqual(frames, [
    { kind: "first-output" },
    { kind: "session", state: "resumed", sessionId: id },
  ]);
});

test("native compact and overflow before the current user message are independent of first output", () => {
  const compact = {
    type: "session.compaction_complete",
    data: { success: true },
  };
  const overflow = {
    type: "session.error",
    data: { code: "context_length_exceeded" },
  };
  for (const [before, after, expected, confirmed] of [
    [
      [compact],
      [],
      [{ kind: "context", contextTelemetry: { compactedByHarness: true } }],
      true,
    ],
    [
      [overflow],
      [],
      [{ kind: "error", code: "overflow", beforeWork: false }],
      true,
    ],
    [
      [{ ...compact, timestamp: "2000-01-01T00:00:00Z" }],
      [{ ...overflow, data: { ...overflow.data, turnId: "old" } }],
      [],
      true,
    ],
    [
      [
        {
          type: "user.message",
          data: { content: "Old prompt", turnId: "old" },
        },
        compact,
      ],
      [],
      [],
      false,
    ],
    [
      [
        {
          type: "user.message",
          data: { content: "Old prompt", turnId: "old" },
        },
        { ...compact, data: { ...compact.data, turnId: "old" } },
      ],
      [],
      [],
      true,
    ],
  ]) {
    const seen = [];
    const parser = copilotSessionEvents(pkt, "Current prompt", (frame) =>
      seen.push(frame),
    );
    for (const event of [
      compact, // Before the trusted native session boundary.
      { type: "session.resume", data: { alreadyInUse: false } },
      ...before,
      {
        type: "user.message",
        data: { content: "Current prompt", turnId: "now" },
      },
      { type: "model.call_start", data: { turnId: "now" } },
      ...after,
      { type: "result", sessionId: id },
    ])
      parser.line(JSON.stringify(event));
    parser.close();
    assert.deepEqual(seen, [
      ...expected,
      ...(confirmed
        ? [{ kind: "session", state: "resumed", sessionId: id }]
        : []),
    ]);
  }
});

test("cumulative deltas use verified domains and eval weights comparable dispatches, not attempts", () => {
  const before = {
    domain: "same",
    usage: { input_tokens: 10_000, cache_read_tokens: 0, output_tokens: 1_000 },
  };
  const after = {
    domain: "same",
    usage: {
      input_tokens: 18_000,
      cache_read_tokens: 6_000,
      output_tokens: 1_800,
    },
  };
  const part = differenceUsage(before, after);
  assert.deepEqual(comparableTokens(part, true), {
    input: 8_000,
    cacheRead: 6_000,
    uncachedInput: 2_000,
    totalTokens: 8_800,
    cacheReadRatio: 0.75,
  });

  assert.equal(comparableTokens(part, undefined).input, null);
  assert.equal(comparableTokens(part, false, 10).input, 14_010);
  assert.equal(
    differenceUsage(before, { ...after, domain: "other" }).usage.input_tokens,
    null,
  );
  assert.equal(differenceUsage(after, before).usage.cache_read_tokens, null);
  const zero = normalizeUsage({
    input_tokens: 0,
    cache_read_tokens: 0,
    output_tokens: 0,
  });
  assert.equal(comparableTokens(attemptUsage([zero, part]), true).input, 8000);
  assert.equal(comparableTokens(zero, true).cacheReadRatio, null);
  const metrics = sessionMetrics([
    {
      sessionReused: true,
      comparable: comparableTokens(part, true),
      firstOutputMs: 4,
      attempts: 2,
    },
    {
      sessionReused: false,
      comparable: { input: 2_000, cacheRead: 1_000, totalTokens: null },
      firstOutputMs: 10,
    },
    { sessionReused: null, comparable: null, firstOutputMs: null },
  ]);
  assert.equal(metrics.sm_session_cache_read_ratio, 0.7);
  assert.equal(metrics.sm_session_total_tokens, 8800);
  assert.equal(metrics.sm_session_first_output_p50_ms, 4);
  assert.equal(metrics.sm_session_first_output_p95_ms, 10);
});

test("Task #51 reference counts three distinct returns and three actual rework proposals", () => {
  const taskId = "51";
  const stageId = "test-plan";
  const event = (seq, type, payload, actor = "silvermoon") => ({
    seq,
    type,
    ts: "2026-12-27T00:00:00.000Z",
    actor,
    eventSchemaVersion: EVENT_SCHEMA_VERSION,
    payload,
  });
  const events = [
    event(1, "project.initialized", { slug: "convergence" }),
    event(2, "task.created", {
      id: taskId,
      title: "Historical reference",
      status: "active",
      towerSpec: {
        stages: [
          {
            id: stageId,
            proposer: "qa",
            approvers: ["pm"],
            deliverable: "03-test-plan",
          },
        ],
      },
    }),
  ];
  const { _raw, tasks } = reduceEvents(events);
  const basisCid = stageBasis(_raw, tasks.get(taskId), 0);
  const proposals = [968, 970, 973, 976];
  for (const [index, seq] of proposals.entries()) {
    events.push(
      event(
        seq,
        "stage.proposed",
        {
          taskId,
          stageId,
          basisCid,
          artifactCid: "fixture",
          proposer: "qa",
          contractRevision: 1,
          upstreamConsensusId: null,
        },
        "qa",
      ),
    );
    const reviewSeq = [969, 971, 974, 977][index];
    events.push(
      event(
        reviewSeq,
        index < 3 ? "stage.rejected" : "stage.approved",
        {
          taskId,
          stageId,
          basisCid,
          proposalId: seq,
          approver: "pm",
          ...(index < 3 && { reason: "Review requested another revision." }),
        },
        "pm",
      ),
    );
  }
  const launch = (dispatchStartSeq) => ({
    taskId,
    stageId,
    launchConfirmed: true,
    dispatchStartSeq,
  });
  assert.deepEqual(
    measureStageConvergence(
      [...events, events[3]],
      [launch(967), launch(975), launch(975)],
    ),
    [
      {
        taskId,
        stageId,
        firstDispatchStartSeq: 967,
        consensusId: 977,
        rejections: 3,
        reworkRounds: 3,
        status: "passed",
      },
    ],
  );
  assert.equal(
    measureStageConvergence(events, [launch(975)])[0].status,
    "truncated",
  );
});
