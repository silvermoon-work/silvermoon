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

### Local IPAB object storage

Start the local IPAB Host before publishing or running workers. Use an IPAB
build that supports `bundle import`, `fs set/stat/get` (including empty
directory exports), and `bundle diff`. Silvermoon uses `ipab` on `PATH` on
POSIX; on Windows or for an isolated installation, set `IPAB_CLI_ENTRY` to the
absolute path of the CLI JavaScript entry or native executable. Set
`IPAB_STATE_DIR` to an absolute path when using a nondefault local Store. Use
the same entry and Store for the Runner and workers. `doctor` distinguishes
unavailable storage from optional diff support.

Published snapshots are retained by their CID under `/silvermoon/objects/<cid>`
in the local IPAB content tree. Ledger directories such as `roles/`,
`templates/`, `tasks/<id>/<deliverable>/` and `wiki/` contain only the current
views. Do not replace or remove the IPAB retention bindings. Cross-device sync
is not part of this storage mode.

For an existing ledger, stop the Runner, old clients, and checkout users. Make a
consistent archive with `--keep-source`, inspect
`silvermoon migrate-objects --project demo --dry-run --json`, then run it
without `--dry-run`. The preview lists local bytes and checks retention bindings
without writing to IPAB. Migration retains original CIDs and events and only
removes verified legacy copies. Interrupted cleanup can be retried with the same
command. Incompatible legacy paths such as `#` and `%` are reported and retained
under the original `objects/<cid>/`; Silvermoon reads those particular objects
through a verified read-only checkout. New publications with unsupported paths
are rejected. Do not switch back to older writers after migration. If a
publication reports `OBJECT_VIEW_PENDING`, the event already committed; use
`silvermoon repair-object-views --project demo` instead of resubmitting it.

Use an absent or empty output directory for `export-preset`. Export refuses a
nonempty or changed destination rather than replacing its contents.

### Programmatic stage checks

A tower can declare `parametersSchema` and pin stage `checks` by IPAB Content
Bundle CID. The Master supplies immutable task parameters with `--params <file>`
on creation or activation. Local workspace settings are separate. The
`software-dev` preset includes an opt-in `gated-development` template and a
`research` template; existing templates do not acquire gates automatically.

Run the gated tower against a healthy local IPAB Host. Set `IPAB_STATE_DIR`
explicitly and set `SILVERMOON_CHECK_TRUST_ROOT` to the absolute path of the
administrator-pinned public root JWK. Authorize each exact Check CID in that
Host's Trust store. Check Bundles are declarative data, not installed apps or
repository scripts. For remote landing checks, the operator also sets
`SILVERMOON_CHECK_REMOTES` to a JSON array of allowed remote URLs.

The Runner records formal Check results before sending a proposal for review.
Failed rules return the proposal to its proposer; execution or authorization
errors raise Andon on the current stage basis. A dispatched proposer can use
`worker run-check --task <id> --stage <stage> --from <draft-deliverable>` for
advisory feedback only, or `worker andon ... --check <key>` to challenge an
invalid check. A live proposer or reviewer can attach downstream additions with
`--append-checks <file>` for slots declared by the tower. Those additions become
effective only when their source stage reaches consensus.

### Mechanical proposers

After importing `software-dev`, the opt-in `software-dev-mechanical` preset
demonstrates `landing/v1`: it binds a frozen implementation candidate and an
explicitly authorized target to a built-in executor. It tries once per stage
`basisCid`, before looking up the fallback role's model. Successful proposals
still run the configured Checks and approvals. Ordinary execution failures leave
a bounded handoff for the fallback role; authorization failures stop the stage
instead.

The Runner does not retry external writes on the same basis. On restart after an
interruption it only observes the target once the previous writer is known to
have stopped; unconfirmed writes raise Andon instead. An already landed
candidate is verified, not pushed or merged again. Operators can use
`retry-stage` after repairing the environment; the new basis does not reset
external state. See the
[configuration and recovery guide](docs/mechanical-proposer.zh-CN.md).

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

Archives include the referenced objects and retained extras, so a matching live
Store cannot mask a damaged archive. Restore replays the history and imports
verified objects into the selected local Store before opening the new project,
using the archived slug unless `--slug` is supplied. Even an empty existing
target is refused. Restore does not recreate worktrees or start the Runner.
Check repository paths and task branches before resuming work. Use trusted local
storage and treat archives as private: checksums detect corruption, not
provenance.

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

看板客户端请使用 [`silvermoon serve` v4 中文协议](docs/serve.zh-CN.md)：先核对
`/api/health` 的服务标识和 `protocolVersion: 4`，再用权威快照、历史分页与 SSE
监控任务（含有效优先级 `priority`）、阶段塔和人工门禁，无需直读账本。

Master 和 Worker 的可重复选项每次只接收一个值，例如
`--tags api --tags docs`；不接受逗号列表，即使加引号也不支持。
下方的 `--on` 示例可直接粘贴到 Windows PowerShell。`--tag` 是单值过滤器。

Share one project ledger and one Runner. It does not matter which session starts
the Runner. Each session watches its own tasks; `--tag`, `--workspace` and
`--task` intersect when combined. The workspace is the configured root (the
source repository for a Git worktree), not a path prefix or the temporary
checkout. Scope filters do not change permissions, dependencies or scheduling.

### 属性型标签

普通标签可与 `key:value` 并存，例如 `domain` 和 `domain:ipab`。每段为
1–64 个 ASCII 字符，以字母或数字开头，其余可用字母、数字、`.`、`_`、`-`；
仅去除整串两端的空白，再转为小写。每个任务同键只存一个值。

```sh
silvermoon create-task --project demo --title "Update API docs" --tags api --tags domain:ipab
silvermoon tag-task --project demo --task 1 --add domain:silvermoon
silvermoon list-tasks --project demo --tag domain:silvermoon
silvermoon tag-task --project demo --task 1 --remove domain:
```

用创建返回的 ID 替换 `1`。仅 Master 可用 `tag-task`。`--add key:value`
覆盖旧值；`--remove key:value` 只移除精确匹配的值（可列出多个候选）。
`--add key:` 和 `--remove key:` 均无条件清除该属性，不影响同名普通标签。
创建或添加时同键异值、添加时同时设置与清除、同键同时出现在增删两侧，
均拒绝整次命令；完全相同的重复值去重。
`create-task --tags` 及 `list-tasks`、`show-status`、`wait-event` 的
`--tag` 都不接受 `key:`；`--tag` 精确匹配完整标签，不支持通配符。
`list-tags --json` 按完整标签计数，脚本无需拆分文本里的冒号。

首次写入属性标签前，停止 Runner 和其他写入，备份一致账本并确认可恢复，
统一升级全部读写端（含 Worker、serve、归档恢复工具）及 Runner。
属性标签不改变账本版本；旧版不能重放包含属性标签的历史，清除当前属性也不能降级。
使用本版仍须遵守下文的安灯账本切换边界。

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

Worker 安灯、Check 执行异常和派发熔断绑定阶段的 `basisCid`。Master 修正输入，
或在外部故障排除后显式 `retry-stage`；基座变更后自动复线，无需手工解锁。
新版只读写 v2 账本（包括无旧阻塞记录的 v1 账本也不支持原地升级）。
见[安灯、自动复线与离线切换](docs/stage-recovery.zh-CN.md)。

### Runner role sessions

`run --session-mode auto` (default) can resume a verified local harness session
for the same project, task, role, model, role definition and workspace. A review
rejection, stage change or stage retry does not itself reset the session. The
current dispatch always replaces old authorization. On a cold dispatch the
Worker uses the current ledger and its structured role note.

The verified native Copilot CLI version is 1.0.129; other built-in harnesses,
unverified versions/shims, and custom adapters without `sessionProtocol: 1`
remain stateless. Session handles live in local user state, not in the ledger or
archive. Use `--session-mode off` for a cold baseline; it invalidates any local
slot it touches. Use `--reset-session 53:dev` when starting a new Runner to
reset only that task and role. `--dry-run` does not change local state.

By default a verified context window reaching `--session-context-ratio 0.60`
triggers a rebuild on the next dispatch. Compaction or overflow invalidates the
session independently. Without exact window data, the default is
`--session-max-dispatches 12`. Runner JSON and usage records report reuse, reset
reason, attempt coverage and attributable cache and first-output data; missing
supplier data remains unknown.

### 运行中调整 Runner 并发

```sh
silvermoon set-runner-concurrency --project demo --concurrency 2 --json
silvermoon run --project demo --adapter copilot
silvermoon runner-status --project demo --json
```

仅 Master 可设置项目并发目标，接受 `1..9007199254740991` 的十进制整数。
命令成功表示设置已写入账本，不表示 Runner 已采纳；已有 Runner 时无需再次运行
`run`，在另一终端设置、查询即可。调高后立即用符合条件的任务补槽；调低不打断
在途 Worker，已占槽数低于新目标才继续派发。设置不会启动或恢复 Runner。

启动未传 `--concurrency` 时，读取账本最近设定，未设置则用 `3`。显式值只覆盖本次
启动的初始目标，不写账本；启动后的新设置（包括重设同值）取代覆盖，无参重启仍读账本。
`--if-not-running` 返回 `already-running` 时不改变生效值。

`runner-status --json` 和 `show-status --json` 的 `runner.concurrency`
是已采纳的目标，
`runner.activeWorkers` 是已派发且未释放的槽位数（空闲为 `0`，缩容中可超过目标，
不可确认时为 `null`）。任务筛选不改变这两个项目级指标。

首次写入新事件前，请协调停写、备份一致账本并升级全部共享读写端和 Runner。
旧版本无法重放新事件，不要删除历史来降级。

### Update task dependencies

The Master can add, remove, or clear an existing non-terminal task's explicit
dependencies with `silvermoon set-task-deps`. Without `--at`, a task waits for
the prerequisite to complete or close. Use `--at acceptance --add 12:deploy` to
wait for the named stage's valid consensus only at acceptance. Repeat `--add` or
`--remove` per prerequisite. Use tags for grouping and `--blocked` to filter
waiting tasks without changing their lifecycle. See
[创建后调整显式依赖](docs/silvermoon-skill-design.md#创建后调整显式依赖) for
examples, cycle errors, and the offline legacy cutover.

## 任务优先级

优先级从高到低为
`urgent`、`high`、`normal`、`low`。未指定时（包括旧账本中的任务）默认为
`normal`。只有 Master 可以指定初始优先级或调整 `backlog`、`active`
任务的优先级；关闭或完成的任务仍可查询，但不能改级。

以下示例中的 `10` 请替换为创建命令返回的任务 ID：

```sh
silvermoon create-task --project demo --title "解锁构建" --priority high
silvermoon set-task-priority --project demo --task 10 --priority urgent
silvermoon list-tasks --project demo --priority urgent
silvermoon show-status --project demo --adapter copilot --priority urgent
```

`list-tasks`、`show-task` 和 `show-status`
的文本与 JSON 均显示有效优先级。列表和状态的 `--priority`
精确匹配一个级别，可与其它范围条件取交集；任务列表仍按 ID 排序，筛选不影响调度。

Runner 只在符合显式依赖与工作区锁条件的候选中按优先级派发；同级按数字 ID 升序（`2`
先于
`10`），不抢占在途工作、不预留槽位。持续有更高优先级任务可派发时，低优任务可能继续等待。

首次写入优先级前，协调停止 Runner 和其它写入、备份一致账本并统一升级所有读写端（包括归档恢复工具）。新版可重放旧账本，但旧版可能忽略初始优先级或拒绝改级事件；改回
`normal` 不会移除事件，不能据此回退旧版。

## Structure

新一代内核的[进程内 JSON ABI 与一致性向量](packages/core-protocol/README.md)独立于当前 CLI，不要求启动 Core 服务。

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
