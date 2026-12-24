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

### Offline project archives

```sh
silvermoon archive-project --project demo --keep-source
silvermoon archive-project --project demo --out ./demo.tar.gz --json
silvermoon restore-project --from ./demo.tar.gz --slug demo-restored --json
```

Stop the Runner, external writers (including older Silvermoon versions), and
checkout users first. An unknown or stale Runner status blocks archiving.
Without `--out`, Silvermoon writes `<archiveDir>/<slug>-YYYY-MM-DD.tar.gz` (UTC,
with a `-HHMMSS` fallback); it never overwrites a file. These commands use the
configured `dataDir` and ignore `SILVERMOON_LEDGER`.

The archive is verified before any cleanup. It preserves ledger history and
artifacts, not the Git repository, worktrees, local preferences, or rebuildable
snapshots. `--keep-source` leaves the ledger and even dirty worktrees alone.
Otherwise, Silvermoon removes only verified clean, merged worktrees of terminal
tasks, then removes the active ledger. A cleanup failure reports the verified
archive and what was removed; inspect the reported blockers or residual path
before retrying. Do not manually remove maintenance markers until you have
verified that no process owns them and checked the archive and source state.

Restore replays the history into a new project, using the archived slug unless
`--slug` is supplied. Even an empty existing target is refused. Restore does not
recreate worktrees or start the Runner. Check repository paths and task branches
before resuming work. Use trusted local storage and treat archives as private:
checksums detect corruption, not provenance.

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
