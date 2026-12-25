# Silvermoon Eval Taskset

Build Silvermoon, then run the Taskset against an existing `ipab-eval` checkout:

```powershell
pnpm build
$env:IPAB_EVAL_ROOT = "D:\Code\ipab-incubator\bundles\ipab-eval"
node eval/run-taskset.mjs --adapter mock --out .test-tmp/taskset
```

Use `--only <scenario-id,...>` to select cases. Taskset syncs the runtime
overlay and standalone grader helpers. Each case produces a run snapshot and a
score; `summary.json` and the terminal Markdown table use the same totals. The
same output directory can be reused sequentially, but concurrent runs must use
different directories. If a Taskset is forcibly terminated, verify it is no
longer running before removing its `.silvermoon-taskset.lock`.

The directive-persistence scenario is opt-in. With the local
`ipab-eval/copilot-base:local` Docker image and `IPAB_EVAL_GH_TOKEN` set, run:

```powershell
node eval/run-taskset.mjs --adapter copilot --model gpt-5.6-sol-fast --only silvermoon-directive-persistence-v1 --out .test-tmp/directive-trial-1
```

Use a fresh output directory for each trial. The two isolated Workers run
without a Master model; their usage is not measured by this adapter and is
reported as unavailable, not zero.

## Reading the cost report

- **Master** is the original four fields in `score.json.telemetry` from
  `ipab-eval`. Graders get those same values from the run manifest before the
  score exists and add only `sm_*` fields; usage never changes scoring.
- **Workers** are actual Silvermoon Runner attempts with the exact evaluation
  run ID, read from `snapshot/repo/ledger/telemetry/runner/`. Retries, failed
  attempts, and separate Runner calls in the same case count independently. The
  Runner exposes the same attempt fields in `dispatches[]` and publishes
  `runnerRunId`, `usageSummary`, and any `usageWarnings` in its JSON output.
  Telemetry is separate from events and is not required for normal operation.
- **Total** combines Master and Worker evidence once. The batch includes costs
  from PASS, FAIL, and ERROR cases when attributable. A missing, malformed, or
  mismatched score does not supply Master usage; a separately attributable
  Worker snapshot can still contribute. Missing or invalid usage fields alone do
  not invalidate an otherwise valid score.

Each cell is **I / O / Cache / BU**: `input_tokens`, `output_tokens`,
`cache_read_tokens`, and `billing_units`. Cached reads are reported separately
and never added back to or deducted from the reported input. For example,
`100 (2/2) / 12 (2/2) / 10* (1/2) / 2 (2/2)` describes two Worker attempts with
complete input, output, and billing coverage, and 10 observed cache reads from
one of them.

`0` is an explicit zero (or confirmed zero dispatches); `—` is unavailable; `*`
marks a known subtotal, not a complete total; `≠` marks incomparable billing.
`known/expected` counts contributing sources per field; `?` means the expected
count is unknown. A missing, incomplete, or legacy snapshot doesn't establish
that no Workers ran. Only a closed Runner manifest with the current eval run ID
can establish zero dispatches; attempts with that ID can still contribute
partial usage if their manifest cannot be attributed. Directly invoked agents
and Runner calls that left no telemetry are outside the observation boundary.

`billing_units` is neither tokens nor currency. The report sums multiple billing
values only when all reporting sources attest the same known unit, including
sources reporting zero. `ipab-eval` does not currently tag Master billing with a
verified unit, so its original value is preserved but not added to Worker
billing when both report values. Custom adapter units are scoped to that
adapter. For Copilot, the explicitly named `premiumRequests` and
`totalPremiumRequests` counters identify premium requests; the generic
`billing_units` field alone does not establish a unit. The report retains
individual billing values rather than converting units or guessing rates.

Compare pass rates first, then compare complete costs for the same cases,
model/token accounting, and coverage. A lower subtotal alone is not evidence
that a prompt, directive, or patch was cheaper.

## Custom adapters and offline verification

Adapters still accept DispatchPacket v1 on stdin. A custom adapter may emit one
top-level JSON document or a `SILVERMOON_USAGE ` line with this shape:

```json
{
  "usage": {
    "input_tokens": 40,
    "output_tokens": 5,
    "cache_read_tokens": null,
    "billing_units": 0
  },
  "billingUnit": "request.v1"
}
```

An optional `dispatchId` must match the packet. Unreported or invalid fields
remain `null`. Built-in adapters request structured output when the installed
CLI advertises it; older versions retain their existing invocation and are never
rerun just to collect usage.

With `IPAB_EVAL_ROOT` set, run the offline scorer gate without Docker or model
calls:

```powershell
node --test --test-name-pattern "real ipab-eval scorer" test/eval-usage.test.mjs
```
