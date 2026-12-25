# Directive persistence behavioral Eval

Build the Silvermoon runtime before running. In an environment with Linux
Docker, the prebuilt `ipab-eval/copilot-base:local` image and the authorized
`IPAB_EVAL_GH_TOKEN` environment variable, run:

```sh
node eval/run-taskset.mjs --adapter copilot --model gpt-5.6-sol-fast \
  --only silvermoon-directive-persistence-v1 --out /path/to/fresh-output
```

This scenario uses a deterministic controller rather than an outer Copilot
conversation. The controller starts the normal Silvermoon Runner locally with an
isolated ledger and config. Its adapter runs each actual Copilot Worker in a
fresh container by image ID, with no mounts, prior history, or available tools.
Only the normal dispatch prompt and the neutral JSON output contract reach the
model. The bridge publishes its output unchanged with the Worker CLI and the
Runner's dispatch credentials. The model never reads the ledger, grader, or
earlier deliverable. The Docker credential is passed by environment variable
name; don't pass its value on the command line.

The grader checks the immutable proposals, the response bytes, and isolation
evidence. A baseline reproduction is a failing result with
`baselineReproduced: true` in `score.json`. Other failures are not
reproductions. A fixed run must pass all five gates. Use distinct directories
for repeated trials; preserve `run.json`, `score.json`, `summary.json` and the
`repo/` evidence for each trial.
