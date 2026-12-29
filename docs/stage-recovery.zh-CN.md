# 安灯（Andon）与自动复线

`blocked` 是正交维度，不是任务生命周期状态。普通依赖等待由
`list-tasks --blocked` 或任务的 `blockers` 查看，不要用安灯
报告。前置达到约定终态或阶段共识后会自动恢复派发；无需重开等待方。
若前置已关闭却缺少所需的有效阶段共识，需显式移除或重定向依赖。
新加当前适用依赖或前置失去有效性会使旧派发失效，但保留草稿和已通过阶段。

提案者或 Worker 审核者可在当前派发拉响安灯。Runner 对同一「任务 / 阶段 / 动作 / 基座」的无进展失败记账：第一次允许重试，第二次熔断（`blocked`
和 `failed` 可混合计数，零退出但没有正式结果也算
`failed`）。计数跨 Runner 重启保留；别的任务写入、修改标签或优先级、重绑模型、暂停和恢复都不会解除熔断。有效的提案、审批、驳回或基座变更会结束旧一轮。已过期的派发不计数。停线只作用于该工位，不停止其他任务，也不替代人工审批。

## 上报、查看和恢复

在当前有效派发内执行，只报告本工位事实。提案者可用 `--check <key>` 质疑有效
Check；正式 Check 执行错误及授权丢失也会停线。可正常返工的审核问题用驳回。

```sh
silvermoon worker --as dev --ledger ./ledger andon --task 42 --stage landing --reason conflict.md
silvermoon show-status --ledger ./ledger --adapter copilot --json
silvermoon wait-event --ledger ./ledger --adapter copilot --task 42 --on need-user --json
```

上报后立即停止该动作，不再用同一派发提交提案或审核。上报不会驳回、重开或自动操作 Git。`--reason <file|->`
接受严格 UTF-8 文件或标准输入，非空白且不超过 4096 字节，不接受内联文本。理由写入不可变账本；不要放入密钥、原始日志或其他敏感信息。

`show-task` 显示各未跳过阶段的 `basisCid`。本地 `show-status` 的
`nextAction.needUserItems` 和 `wait-event` 的 `gates` 均包含
`taskId`、`stageId`、`action`、`reason`、`role`、`proposalId`、`harness`、`andonSeq`、`basisCid`、`kind`、`message`
与 `nextStep`。安灯为 `andon`，可含 `checkKey`；熔断为 `dispatch-stalled`，另有
`attempts`、`threshold`（均为 `2`）及
`lastOutcome`。暂停 Runner 不隐藏阻塞。无游标时可立即看到尚未解除的门禁；传
`--after-seq <seq>` 只匹配该游标之后出现且仍有效的门禁。

`basisCid` 由有效上游共识、阶段契约、Check、审批策略、任务参数、有效指令和
重试标识确定。暂停、标签和普通依赖不属于基座。Master 核实根因后修正输入；
纯外部环境修复使用 `retry-stage` 明确改变基座。无需再发送解锁事件。

```sh
silvermoon add-directive --ledger ./ledger --scope task --task 42 --stage implementation --text decision.md
silvermoon retry-stage --ledger ./ledger --task 42 --stage landing --reason environment-ready.md
```

PowerShell 可用单引号 here-string，以 UTF-8 将多行理由传至标准输入（结束行的
`'@` 必须从第一列开始）：

```powershell
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
@'
`landing` 遇到冲突：候选提交无法快进到当前目标分支。
远端尚未包含候选提交。
'@ | silvermoon worker --as dev --ledger ./ledger andon --task 42 --stage landing --reason -
```

```powershell
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
@'
部署验证服务已恢复，已确认 `deployment` 可重试。
未改动上游产物、契约或指令。
'@ | silvermoon retry-stage --ledger ./ledger --task 42 --stage deployment --reason -
```

普通项目/任务指令只作用于当前和未来工位，不追溯有效共识前缀。阶段定向指令可使当前阶段或已共识的上游重新计算，包括已完成任务；作用于当前阶段的指令退休也会改变基座。通常，显式重试要求有效停线、提案、驳回或共识；当前基座已占用机械首发时也可重试。不得定向重算已关闭、待激活任务或未来、已跳过阶段。

基座变更使该阶段及其下游当前提案与共识失效，旧灯立即清除，不会删除历史提案、审核、制品或账本事件。旧派发失效；相同制品重新提出也要重新审批。暂停中的项目仍需按正常流程恢复 Runner。Master 可关闭不再推进的任务，关闭后不会保留活动门禁。

## Landing 冲突

启用了[机械提案](mechanical-proposer.zh-CN.md)时，普通合并冲突进入同基座
Worker 接管，不计入 Worker 熔断。机械治理停线禁止接管；修复授权或目标配置后，
由 Master 定向 `retry-stage`。中断后同一尝试只读恢复，不能用重启重放远端写入。

先 fetch 核实远端是否已包含候选，避免把推送后验证中断当作尚未合入。确有冲突时，在
`landing`
只上报事实，不要宣称已合入，也不要让 Runner 自动回退分支、绕过分支保护或撤销审批。Master 核实后如需返工，修改
`implementation` 的输入；在最新
`origin/main` 基础上消解冲突、重跑检查，并取得 `arch`
对新实现的审批。再按仓库策略真实合入和推送，fetch 核对 `origin/main`
包含实际合入的完整 SHA，并在干净检出上验证该 SHA。若已经真实合入，只核对并补齐验证证据，勿重复合并或推送。后续人工验收仍需用户明确批准。

## 升级

新版事件格式为 v2，快照格式为 v5。不兼容的旧快照不会被采用；若无可用快照，
从事件重放。无论是否采用快照，均校验账本事件版本。全部旧 v1 账本（包括从未停线的账本）
及缺版本事件均不兼容，报
`ANDON_LEDGER_INCOMPATIBLE`。先用旧版停止 Runner 和其他写者，
备份一致的账本、Store 及工作区并隔离试恢复。保留旧版只读归档；使用新版创建
独立新项目，重建必要配置、任务和依赖并重新审批。所有读写端、Runner、适配器
和看板成套切换；不要删事件、改版本、混用快照或让旧版写入新项目。故障时保留新
记录，整体恢复已验证的备份或向前修复。
