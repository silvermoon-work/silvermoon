import assert from "node:assert/strict";
import { test } from "node:test";
import { collectUsage } from "../src/adapter-usage.mjs";
import {
  aggregateUsage,
  metricMap,
  normalizeUsage,
  premiumRequests,
  summarizePart,
  usageView,
} from "../src/usage.mjs";
import { flatUsage, masterUsage } from "../eval/usage-report.mjs";

const collect = (adapter, stdout, stderr = "", interrupted = false) =>
  collectUsage(adapter, stdout, stderr, "dispatch", interrupted);
const part = (usage, billingUnit, id = "part") =>
  summarizePart(normalizeUsage(usage, { billingUnit }), id);

test("usage rejects coercion, inherited properties and conflicting aliases without losing zeros", () => {
  const raw = Object.assign(Object.create({ cache_read_tokens: 99 }), {
    input_tokens: 100,
    inputTokens: 120,
    output_tokens: 0,
    billing_units: 1.5,
  });
  assert.deepEqual(
    normalizeUsage(raw, { aliases: { input_tokens: ["inputTokens"] } }).usage,
    {
      input_tokens: null,
      output_tokens: 0,
      cache_read_tokens: null,
      billing_units: 1.5,
    },
  );
  for (const value of [
    "100",
    true,
    "",
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ])
    assert.equal(
      normalizeUsage({ input_tokens: value }).usage.input_tokens,
      null,
    );
});

test("aggregation distinguishes zero, missing, overflow, and incomparable billing across multiple levels", () => {
  assert.deepEqual(
    aggregateUsage([]).values,
    metricMap(() => 0),
  );
  assert.deepEqual(
    aggregateUsage([], null).values,
    metricMap(() => null),
  );
  const a = part(
    { input_tokens: Number.MAX_SAFE_INTEGER, billing_units: 0 },
    null,
    "a",
  );
  const b = part({ input_tokens: 1, billing_units: 1.5 }, premiumRequests, "b");
  const folded = aggregateUsage([a, b], null);
  assert.deepEqual(folded.diagnostics, ["overflow:input_tokens"]);
  const batch = aggregateUsage([folded, b]);
  assert.equal(batch.values.input_tokens, null);
  assert.equal(batch.coverage.billing_units.state, "incomparable");
  assert.equal(batch.coverage.billing_units.expected, null);
  assert.equal(batch.coverage.billing_units.known, 3);
  assert.deepEqual(
    batch.billingParts.map(({ value }) => value),
    [0, 1.5, 1.5],
  );
  assert.equal(
    aggregateUsage([b, part({})]).coverage.billing_units.state,
    "partial",
  );
  assert.equal(aggregateUsage([a]).values.billing_units, 0);
});

test("the AC3 same-unit case sums actual leaves and never adds cached reads to input", () => {
  const master = masterUsage(
    {
      input_tokens: 100,
      output_tokens: 20,
      cache_read_tokens: 30,
      billing_units: 1,
    },
    "eval",
    premiumRequests,
  );
  const workers = aggregateUsage([
    part(
      {
        input_tokens: 40,
        output_tokens: 5,
        cache_read_tokens: 10,
        billing_units: 2,
      },
      premiumRequests,
      "a",
    ),
    part(
      { input_tokens: 60, output_tokens: 7, billing_units: 0 },
      premiumRequests,
      "b",
    ),
  ]);
  const flat = flatUsage(usageView(master, workers));
  assert.deepEqual(
    [
      flat.sm_total_input_tokens,
      flat.sm_total_output_tokens,
      flat.sm_total_cache_read_tokens,
      flat.sm_total_billing_units,
    ],
    [200, 32, 40, 3],
  );
  assert.deepEqual(
    [
      flat.sm_total_cache_read_tokens_state,
      flat.sm_total_cache_read_tokens_known,
      flat.sm_total_cache_read_tokens_expected,
    ],
    [2, 2, 3],
  );
});

test("Copilot prefers the root terminal usage and ignores nested usage and tool error lookalikes", () => {
  const report = collect(
    "copilot",
    [
      { type: "usage", input_tokens: 2, billing_units: 9 },
      {
        type: "tool.execution_complete",
        data: {
          result: "CONFLICT STALE_DISPATCH",
          usage: { input_tokens: 999 },
        },
      },
      {
        type: "result",
        data: { agentId: "child", usage: { input_tokens: 800 } },
      },
      {
        type: "result",
        usage: {
          inputTokens: 40,
          outputTokens: 0,
          cacheReadTokens: 10,
          totalPremiumRequests: 1.25,
        },
      },
    ]
      .map(JSON.stringify)
      .join("\r\n"),
    "plain progress",
  );
  assert.deepEqual(report.usage, {
    input_tokens: 40,
    output_tokens: 0,
    cache_read_tokens: 10,
    billing_units: 1.25,
  });
  assert.equal(report.billingUnit, premiumRequests);
  assert.deepEqual(report.diagnostic, { blocked: false, stale: false });
  const toolNoise = {
    type: "assistant.message",
    parentId: "previous",
    data: { parentToolCallId: "tool", content: "CONFLICT STALE_DISPATCH" },
  };
  for (const [reply, expected] of [
    [
      { type: "final", text: "STALE_DISPATCH" },
      { stale: true, blocked: false },
    ],
    [
      { type: "final", content: "CONFLICT" },
      { stale: false, blocked: true },
    ],
    [
      {
        type: "assistant.message",
        parentId: "previous",
        data: { content: "STALE_DISPATCH" },
      },
      { stale: true, blocked: false },
    ],
    [
      { type: "final", data: { content: "Done" } },
      { stale: false, blocked: false },
    ],
  ])
    assert.deepEqual(
      collect("copilot", [reply, toolNoise].map(JSON.stringify).join("\n"))
        .diagnostic,
      expected,
    );
});

test("Copilot keeps unverified billing separate from premium requests on both report paths", () => {
  for (const type of ["result", "usage"]) {
    const report = (usage) =>
      collect("copilot", JSON.stringify({ type, usage }));
    const summary = aggregateUsage([
      summarizePart(report({ billing_units: 4 }), "generic"),
      summarizePart(report({ premiumRequests: 1 }), "premium"),
    ]);
    assert.equal(summary.values.billing_units, null);
    assert.deepEqual(summary.coverage.billing_units, {
      state: "incomparable",
      known: 2,
      expected: 2,
    });
    assert.deepEqual(summary.billingParts, [
      { unit: null, value: 4, sourceId: "generic" },
      { unit: premiumRequests, value: 1, sourceId: "premium" },
    ]);
    assert.equal(
      report({ billing_units: 1, premiumRequests: 1 }).billingUnit,
      null,
    );
  }
});

test("Codex deduplicates turns by identity and retains completed turns on interruption", () => {
  const a = {
    type: "turn.completed",
    turn_id: "a",
    usage: { input_tokens: 40, output_tokens: 5, cached_input_tokens: 10 },
  };
  const report = collect(
    "codex",
    [
      a,
      a,
      {
        type: "turn.completed",
        turn_id: "b",
        usage: { input_tokens: 60, output_tokens: 7 },
      },
      { type: "session.completed", usage: { input_tokens: 100 } },
    ]
      .map(JSON.stringify)
      .join("\n"),
    "",
    true,
  );
  assert.deepEqual(report.usage, {
    input_tokens: 100,
    output_tokens: 12,
    cache_read_tokens: 10,
    billing_units: null,
  });
  assert.equal(report.state.input_tokens, "partial");
  assert.equal(report.state.cache_read_tokens, "partial");
});

test("Codex keeps completed turns with missing or invalid usage in coverage", () => {
  const good = { type: "turn.completed", usage: { input_tokens: 20 } };
  for (const bad of [
    { type: "turn.completed" },
    { type: "turn.completed", usage: [] },
  ]) {
    const from = (frames, stderr = "") =>
      collect("codex", frames.map(JSON.stringify).join("\n"), stderr);
    const a = { ...good, turn_id: "a" };
    const b = { ...bad, turn_id: "b" };
    for (const [frames, duplicate] of [
      [[a, b], b],
      [[{ type: "turn.started" }, good, { type: "turn.started" }, bad], null],
    ]) {
      const report = from(frames, duplicate ? JSON.stringify(duplicate) : "");
      assert.equal(report.usage.input_tokens, 20);
      assert.equal(report.state.input_tokens, "partial");
    }
    assert.equal(
      from([a, { ...bad, turn_id: "a" }]).state.input_tokens,
      "complete",
    );
    assert.deepEqual(
      from([b, b]).usage,
      metricMap(() => null),
    );
    assert.deepEqual(
      from([b, b]).state,
      metricMap(() => "unknown"),
    );
  }
});

test("built-in usage and diagnostics reject explicit mismatched dispatch IDs", () => {
  for (const [adapter, type] of [
    ["copilot", "result"],
    ["copilot", "usage"],
    ["claude", "result"],
    ["codex", "turn.completed"],
  ]) {
    const report = collect(
      adapter,
      JSON.stringify({
        type,
        dispatchId: "wrong",
        result: "CONFLICT STALE_DISPATCH",
        usage: { input_tokens: 999 },
      }),
    );
    assert.equal(report.source, "dispatch-mismatch");
    assert.equal(report.usage.input_tokens, null);
    assert.deepEqual(report.diagnostic, { stale: false, blocked: false });
    const ownReport = collect(
      adapter,
      JSON.stringify({
        type,
        dispatchId: "dispatch",
        usage: { input_tokens: 20 },
      }),
      JSON.stringify({
        type,
        dispatchId: "dispatch",
        data: { dispatchId: "wrong", usage: { input_tokens: 999 } },
      }),
    );
    assert.equal(ownReport.usage.input_tokens, 20);
    assert.equal(ownReport.state.input_tokens, "complete");
  }
});

test("Claude reads its JSON result, not cache creation, costs or repeated model usage", () => {
  const report = collect(
    "claude",
    JSON.stringify(
      {
        type: "result",
        usage: {
          input_tokens: 7,
          output_tokens: 0,
          cache_read_input_tokens: 3,
          cache_creation_input_tokens: 100,
        },
        modelUsage: { model: { input_tokens: 7 } },
        total_cost_usd: 0.2,
      },
      null,
      2,
    ),
  );
  assert.deepEqual(report.usage, {
    input_tokens: 7,
    output_tokens: 0,
    cache_read_tokens: 3,
    billing_units: null,
  });
});

test("custom usage accepts only dispatch-scoped terminal values, detects conflicts and namespaces billing units", () => {
  const frame = JSON.stringify({
    dispatchId: "dispatch",
    billingUnit: premiumRequests,
    usage: { input_tokens: 7, billing_units: 0 },
  });
  const report = collect(
    "local",
    frame,
    `ordinary progress\r\nSILVERMOON_USAGE ${frame}`,
  );
  assert.equal(report.billingUnit, `custom:local:${premiumRequests}`);
  assert.equal(report.usage.input_tokens, 7);
  const conflicting = collect(
    "local",
    frame,
    `SILVERMOON_USAGE ${frame.replace('"input_tokens":7', '"input_tokens":8')}`,
  );
  assert.equal(conflicting.usage.input_tokens, null);
  assert.equal(conflicting.modelUsageReported, true);
  assert.equal(conflicting.usage.billing_units, 0);
  const mismatched = collect("local", frame.replace('"dispatch"', '"wrong"'));
  assert.equal(mismatched.usage.input_tokens, null);
  assert.equal(mismatched.modelUsageReported, false);
  const large = `SILVERMOON_USAGE {"usage":{"input_tokens":9},"noise":"${"x".repeat(1024 * 1024)}"}`;
  assert.equal(collect("local", large).source, "frame-limit");
});

test("all adapters explicitly report unknown when there is no usage frame", () => {
  for (const adapter of ["copilot", "claude", "codex", "local"])
    for (const output of ["", "progress\r\nplain log"]) {
      const report = collect(adapter, output);
      assert.deepEqual(
        report.usage,
        metricMap(() => null),
      );
      assert.deepEqual(
        report.state,
        metricMap(() => "unknown"),
      );
      assert.equal(report.source, "no-report");
      assert.equal(report.billingUnit, null);
    }
});
