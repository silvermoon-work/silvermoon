# 阶段阻塞与恢复

`blocked` 是正交维度，不是任务生命周期状态。普通依赖等待由
`list-tasks --blocked` 或任务的 `blockers` 查看，不要用 `block-stage`
报告。前置达到约定终态或阶段共识后会自动恢复派发；无需重开等待方。
若前置已关闭却缺少所需的有效阶段共识，需显式移除或重定向依赖。
新加当前适用依赖或前置失去有效性会使旧派发失效，但保留草稿和已通过阶段。

任意阶段的提案者或 Worker 审核者都可上报无法自行解除的阻塞。Runner 也会对同一「任务 / 阶段 / 动作」的无进展失败记账：第一次允许重试，第二次熔断（`blocked`
和 `failed` 可混合计数，零退出但没有正式结果也算
`failed`）。计数跨 Runner 重启保留；别的任务写入、修改标签、重绑模型、暂停和恢复都不会解除熔断。有效的提案、审批、驳回或阶段失效会结束旧一轮。已过期的派发不计数。门禁只停止相关 Worker 动作，不停止其他任务，也不替代人工审批。

## 上报、查看和恢复

在当前有效派发内执行。`--target-stage`
可省略，也可以建议当前阶段或未跳过且共识有效的上游阶段；建议不等于批准。

```sh
silvermoon worker --as dev --ledger ./ledger block-stage --task 42 --stage landing --target-stage implementation --reason conflict.md
silvermoon show-status --ledger ./ledger --adapter copilot --json
silvermoon wait-event --ledger ./ledger --adapter copilot --task 42 --on need-user --json
```

上报后立即停止该动作，不再用同一派发提交提案或审核。上报不会驳回、重开或自动操作 Git。`--reason <file|->`
接受严格 UTF-8 文件或标准输入，非空白且不超过 4096 字节，不接受内联文本。理由写入不可变账本；不要放入密钥、原始日志或其他敏感信息。

`show-status` 的 `nextAction.needUserItems` 和 `wait-event` 的 `gates` 均包含
`taskId`、`stageId`、`action`、`reason`、`role`、`proposalId`、`harness`、`blockSeq`、`targetStageId`、`message`
与 `nextStep`。Worker 上报为 `worker-blocked`；熔断为 `dispatch-stalled`，另有
`attempts`、`threshold`（均为 `2`）及
`lastOutcome`。暂停 Runner 不隐藏阻塞。无游标时可立即看到尚未解除的门禁；传
`--after-seq <seq>` 只匹配该游标之后出现且仍有效的门禁。

由 Master 独立核实原因与恢复阶段，再执行：

```sh
silvermoon reopen-stage --ledger ./ledger --task 42 --stage implementation --reason decision.md
```

PowerShell 可用单引号 here-string，以 UTF-8 将多行理由传至标准输入（结束行的
`'@` 必须从第一列开始）：

```powershell
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
@'
`landing` 遇到冲突，建议重开 `implementation`。
需要基于最新 main 消解并重新评审。
'@ | silvermoon worker --as dev --ledger ./ledger block-stage --task 42 --stage landing --target-stage implementation --reason -
```

```powershell
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
@'
已核实冲突，重开 `implementation`，基于最新 main 消解并重新评审。
旧派发与审批不得复用。
'@ | silvermoon reopen-stage --ledger ./ledger --task 42 --stage implementation --reason -
```

可重开本轮已有提案或阻塞的当前阶段，也可重开已有有效共识的阶段（包括已完成任务）。不能重开已关闭、待激活的任务或跳过、未来、尚未开始且未阻塞的阶段。重开使目标及其下游当前提案与共识失效，不改塔契约、审批人或有效上游，也不会删除历史提案、审核、制品或账本事件。旧派发失效；相同制品重新提出也要重新审批。暂停中的项目仍需按正常流程恢复 Runner。

## Landing 冲突

先 fetch 核实远端是否已包含候选，避免把推送后验证中断当作尚未合入。确有冲突时，在
`landing`
上报并建议重开
`implementation`；不要宣称已合入，也不要让 Runner 自动回退分支、绕过分支保护或撤销审批。Master 核实后重开；在最新
`origin/main` 基础上消解冲突、重跑检查，并取得 `arch`
对新实现的审批。再按仓库策略真实合入和推送，fetch 核对 `origin/main`
包含实际合入的完整 SHA，并在干净检出上验证该 SHA。若已经真实合入，只核对并补齐验证证据，勿重复合并或推送。后续人工验收仍需用户明确批准。

## 升级

旧账本可读；继续写入前停止 Runner 和其他写者，进行一致性备份并统一升级
所有读写端。按[依赖切换流程](silvermoon-skill-design.md#显式任务依赖)先在
隔离副本验证 `migrate-dependencies --dry-run`，再用核验后的账本头切换。
不要为降级删除历史事件。
