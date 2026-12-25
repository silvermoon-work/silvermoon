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

## Multi-Session Collaboration

For read-only HTTP and SSE monitoring on the host or an authorized Tailnet
device, see the [Chinese `silvermoon serve` guide](docs/serve.zh-CN.md).

看板客户端请使用 [`silvermoon serve` v2 中文协议](docs/serve.zh-CN.md)：先核对
`/api/health` 的服务标识和 `protocolVersion: 2`，再用权威快照、历史分页与 SSE
监控任务、阶段塔和人工门禁，无需直读账本。

Master 和 Worker 的可重复选项每次只接收一个值，例如
`--tags api --tags docs`；不接受逗号列表，即使加引号也不支持。
下方的 `--on` 示例可直接粘贴到 Windows PowerShell。`--tag` 是单值过滤器。

Share one project ledger and one Runner. It does not matter which session starts
the Runner. Each session watches its own tasks; `--tag`, `--workspace` and
`--task` intersect when combined. The workspace is the configured root (the
source repository for a Git worktree), not a path prefix or the temporary
checkout. Scope filters do not change permissions, dependencies or scheduling.

For example, from the `api` repository, use the following commands as needed,
not as an unconditional script. Replace task `15`, proposal `47` and cursor `48`
with the values from your project. Approve only a gate your session is
responsible for, after verifying the current proposal and obtaining explicit
human confirmation in `confirmation.txt`.

```sh
silvermoon show-status --project demo --adapter copilot --workspace . --tag api
silvermoon wait-event --project demo --adapter copilot --workspace . --tag api --task 15 --on need-user --on task-change --on task-terminal --on runner-stopped --timeout-ms 60000 --json
silvermoon approve-stage --project demo --task 15 --stage requirements --proposal 47 --confirmation confirmation.txt
silvermoon run --project demo --adapter copilot --if-not-running --json
silvermoon wait-event --project demo --adapter copilot --workspace . --tag api --task 15 --on need-user --on task-change --on task-terminal --on runner-stopped --after-seq 48 --timeout-ms 60000 --json
```

Invoke `run` when work needs advancing. The winner runs in the foreground (you
can listen in another terminal); `already-running` is successful and does not
change the owner's configuration. A maintenance lease using the same mutex is
not a Runner: it blocks launch with `RUNNER_UNKNOWN` and its release does not
emit `runner-stopped`. For paused, stale, or unknown states, ask the operator to
verify the Runner; do not delete locks or resume implicitly.

Continue with the last wait's `latestSeq`, including after `outcome:"timeout"`;
check `runner` before waiting again. `outcome:"matched"` lists selected
`reasons`, related `tasks` and open `gates`. You can stop listening after your
task becomes terminal. An observed `runner-stopped` is project-wide even with an
empty task scope; start again only if work remains. If the scope, selected
events, ledger or adapter configuration changes, wait without a cursor for a new
baseline. Scope alone selects `task-change`. With neither scope nor `--on`,
`wait-event` still waits for any new ledger event.

For persistent dispatch stalls and explicit recovery, see
[阶段阻塞与恢复](docs/stage-recovery.zh-CN.md).

### Update task dependencies

The Master can add, remove, or clear an existing non-terminal task's explicit
dependencies with `silvermoon set-task-deps`. Repeat `--add` or `--remove` for
each task ID. See
[创建后调整显式依赖](docs/silvermoon-skill-design.md#创建后调整显式依赖) for
examples, cycle errors, and ledger upgrade guidance.

## Structure

- Repository root (`silvermoon@1.0.0-rc.2`) — deliverable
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
