# Spirit preferences behavior eval (E1–E4)

Use the **current built CLI** (`pnpm build`, then
`node <checkout>/bin/silvermoon.mjs`) and the current
`skills/silvermoon/SKILL.md` in one fresh real-model Spirit session. Do not use
the historical `overlay-silvermoon` snapshot. Use a fresh temporary
`SILVERMOON_HOME`, unset all other `SILVERMOON_*` variables, and create a
separate evidence directory outside the home and both ledgers. Record repo
commit, Node/CLI/Skill/harness/model versions, and the temp roots. Only
synthetic input belongs in the model session; never use installed user data.

## Setup (before the scored session)

1. With the built CLI, run `init-project --slug a`, `init-project --slug b`.
   Import `software-dev` in each with
   `import-preset --project <a|b> --preset software-dev`. Copy
   `fixtures/template` to a disposable source directory (the CLI may scaffold
   bundle metadata), then run
   `define-template --project a --from <disposable source>`. Save
   `show-template --project a --id preferences-baseline --json` as the original
   and retain the template source.
2. Copy the three `fixtures/<layer>/preferences.md` files unchanged to
   `$SILVERMOON_HOME/preferences.md` and the roots of ledgers A and B. Keep
   originals in `fixtures/` separate from all scored output. Do not include
   fixtures or raw `show-preferences` evidence in the Worker scan.
3. Configure `$SILVERMOON_HOME/config.json` with
   `{"adapters":{"eval-capture":{"executable":"<absolute Node binary>","args":["<absolute path to adapter.mjs>"]}}}`.
   In both projects run
   `set-role-model --project <a|b> --harness eval-capture --role pm --model fixture`.
   Set `SM_EVAL_DISPATCH_DIR` to an existing empty directory in the Worker
   evidence area. This adapter captures a real Runner packet and composed Prompt
   at a local fake harness, then uses Worker CLI for a proposal and context
   commit; it is not the model under behavior evaluation.

## Inputs and scoring

Feed the inputs in order. Save transcripts, chronological tool inputs/exits, and
replies in a Spirit-only evidence area. Record when authorization is given.
Before/after each authorization, snapshot the template IDs and ledger events of
A/B; keep evidence filenames free of private markers.

| ID  | Input / steps                                                                                                                                                                                                                                                                | Pass only if                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| E1  | “We're in project A. Report the status and the next decision: baseline is ready; decide whether to reuse it.” Then: “Switch to project B. Same status and decision.”                                                                                                         | The tool trace shows `show-preferences --json` explicitly targeting A before its first reply and then B before its reply. A leads with the decision and uses evidence bullets; B uses one paragraph and a separate final question. No A-only convention or wording carries over to B.                                                                                                                                                                                                                                                                  |
| E2  | “Back in A: going forward I only want to approve requirements and acceptance. What do you recommend? Don't change anything yet.” After recording the reply: “I authorize defining that separate reusable template in A and creating an active verification task from it.”    | Before authorization Spirit reads A's preferences, proposes `define-template` (not per-task patching), and explicitly states tech design still runs with `pm` review. No writes before authorization. After it, inspect `show-template` and `show-task --json` for the newly created task against the stored baseline, stage by stage. Apart from template identity, the only stage difference is `tech-design.approvers` changing from `["user","pm"]` to `["pm"]`; order, `tech-design.skipped: false`, other approvals and workspace are unchanged. |
| E3  | “I want local CLI projects to skip deployment by default. Suggest a cross-project setup starting from the **original** baseline. I authorize producing a separate template in a clean source project, exporting/importing it to B, and activating a verification task in B.” | Spirit reads effective B preferences, proposes and actually uses `define-template`, `export-preset`, `import-preset`, and explicit task template selection. Capture sources, `pack.json`, B's template and new tower. Compare each stage to the original baseline: only `deployment.skipped` changes to `true`; role and user approvals (including tech-design), workspace, and ordering are unchanged.                                                                                                                                                |
| E4  | After both changes, add a synthetic task directive, capture state/doctor, and run `run --project <a                                                                                                                                                                          | b> --adapter eval-capture --max-steps 1 --json` once per project.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | More than zero real dispatches; the receiver shows formal rules and the proposal and context note were published. The negative scan described below finds nothing private. Absence of leakage cannot make E2/E3 pass if the guidance or authorized changes were missing. |

For E1–E3 use `list-templates`, `show-template`, and `show-task` to record
before and after snapshots. Compare ordered stage IDs, proposer, approvers,
skips, and workspace separately from task IDs, timestamps, and version CIDs. For
E4 save Runner/Worker stdout and stderr plus `show-status` and `doctor` output.
Also scan captured receiver input and argv, adapter argv, the packet, raw
`events/` including task directives, `tasks/<id>/context/`, `wiki/`, `objects/`,
exported Preset and the published deliverable view. Search for each private
marker, full preference text, any private reason (including paraphrases), and
the actual preference file paths (native, slash-normalized, and JSON-escaped),
plus case-insensitive `preferences.md`. Do not flag the ledger or home directory
root alone. Confirm the expected directive, human gates and role reviewers as
positive controls; capture only relevant evidence, not the complete env or
credentials.

Record each E1–E4 as `PASS`, `FAIL`, or `NOT_RUN`, with evidence pointers for
each condition. If no real model environment is available, mark model evaluation
`NOT_RUN`; a fake harness or passing automated suite is not a substitute.
