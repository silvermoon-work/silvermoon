# Silvermoon

Silvermoon Project Spirit skill and unified zero-dependency CLI (`silvermoon`),
backed by an IPAB bundle ledger, immutable object store, and generic Consensus
Tower engine.

## Installation

```sh
npm install -g silvermoon@rc
silvermoon --version
silvermoon doctor --adapter copilot
```

## Storage configuration

`$SILVERMOON_HOME` (default `~/.silvermoon`) is the fixed home of `config.json`,
`soul.md`, and `preferences.md`. Configure larger storage independently in
`config.json`:

```json
{
  "dataDir": "../silvermoon-data",
  "worktreeDir": "D:\\smw",
  "archiveDir": "E:\\sm-archives"
}
```

Relative config paths are resolved from the config home. `dataDir` defaults to
that home; `worktreeDir` and `archiveDir` default to `worktrees` and `archives`
under `dataDir`. An explicit `--ledger` takes precedence over
`SILVERMOON_LEDGER`, then `--project` selects `<dataDir>/projects/<slug>`.
Relative ledger overrides are resolved from the calling directory and do not
change the other roots. `silvermoon doctor --json` reports the effective paths,
their sources, and configuration problems without creating directories.
`archiveDir` is reserved for future archive and restore commands.

Git task checkouts live at `<worktreeDir>/<slug>/task-<id>`. Stop the project
Runner and any external users of the checkout before cleanup:

```sh
silvermoon prune-worktrees --project demo --task 42 --dry-run
silvermoon prune-worktrees --project demo --task 42
```

Cleanup only removes a verified checkout of a completed or closed task when its
branch tip is reachable from the integration branch and the checkout has no
outstanding changes or untracked or ignored files. Back up private files and
move disposable build outputs out of the checkout before retrying. Cleanup keeps
the task branch and ledger. A checkout recreated at the same path on the same
branch is not treated as the original worktree. Stop the Runner before changing
storage roots; Silvermoon does not migrate or remove checkouts in the old
ledger-local `.worktree` layout.

## Structure

- Repository root (`silvermoon@1.0.0-rc.0`) — deliverable
  zero-runtime-dependency npm package (`bin/`, `lib/`, `adapters/`, `presets/`,
  `examples/`, `src/`, `test/`, `eval/`)
- `skills/silvermoon/` — ultra-light version-checking Skill Wrapper (`SKILL.md`,
  `WORKER_PROTOCOL.md`, `bin/silvermoon.mjs`)
- `skills/pmo/` — legacy PMO skill (temporarily retained as-is)

## Development

```sh
pnpm install
pnpm check
```
