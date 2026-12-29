# 确定性机械 Proposer

机械 Proposer 是效率优化，不代替 Check 或 Approver。Master 可为阶段配置一个
`mechanicalProposer`，同时保留原来的 `proposer` 和 `propose`。没有此配置的
阶段仍直接走原 Worker 流程。`landing/v1` 是随 CLI 交付的受控实现；Bundle
只有声明，不执行工作区里的 JS、shell 或任意命令。

```json
{
  "cid": "<精确 proposer Bundle CID>",
  "bind": {
    "remote": { "param": "/repo" },
    "branch": { "param": "/primaryBranch" },
    "candidate": { "input": "implementation" }
  }
}
```

先导入 `software-dev`，再用
`silvermoon import-preset --preset software-dev-mechanical` 导入独立
opt-in 模板，或由 Master 将上述配置加入自定义塔。`remote` 和 `branch` 只能
绑定冻结任务参数或常量；候选必须来自最近未跳过的 `implementation` 阶段的有效
共识，其 `candidate.json` 仅含完整 `sha`。配置更新整体替换，`null` 删除。
导入模板不会改动既有任务。

## 授权

1. 在 Runner 配置显式的 `IPAB_STATE_DIR` 及 Check 已使用的
   `SILVERMOON_CHECK_TRUST_ROOT`。在该 IPAB Host 的 Trust store 单独授权
   精确的 Proposer Bundle CID；授权 Check CID 不授权机械写入。不加第二套签名根。
2. 由管理员设置 `SILVERMOON_PROPOSER_TARGETS` 为严格 JSON 数组。每项精确包含
   `cid`、`operation:"landing/v1"`、`remote`、`branch`、`mode`、`requiredChecks`。
   无匹配条目即拒绝执行。`git-ff` 只用于明确允许非强制快进且无 PR/CI
   要求的目标，此时 `requiredChecks` 为 `[]`。`github-pr` 要求可验证的 GitHub
   分支保护及冻结的必需检查（每项 `{ "name": "...", "appId": 123 }`）；
   不尝试绕过不支持或不可核实的规则。该模式使用管理员仅为 Runner 提供的
   `SILVERMOON_PROPOSER_GITHUB_TOKEN`；权限限定到目标仓库及读取策略、检查、操作
   内容和 PR 所需的能力。`git-ff` 不使用此凭据。
3. Check 的 `SILVERMOON_CHECK_REMOTES` 仍独立配置。检查所绑定的目标须与
   机械合入目标一致。不要把凭据放进任务参数、Bundle、诊断、或远端 URL。

## 首发、恢复和证据

Runner 先持久占用 `(taskId, stageId, basisCid)`，才探测或写入目标。首发不派发
Worker、不用 LLM token，也不跳过 Check 或审批。已达成的目标只采证；真正的
合入以冻结候选及权威远端为准，不使用工作区 HEAD 替代。GitHub 模式必须分别核对
精确 PR head 与实际落地 SHA 的所需检查。无法取得证据时不提成功提案。

普通冲突、CI 失败或业务异常降级给配置的 Worker，不计入 Worker 熔断。授权、
非法输入和内部错误走安灯，不派 Worker 绕过。中断后新 Runner 仅以原尝试 ID
做只读确认；能证明目标已达成才提案，否则降级或安灯。远端和账本之间没有原子事务，
不保证外部 exactly-once；写结果不明时不得盲重放。同一基座的返工始终交回原
Worker。环境修复后，Master 用 `retry-stage` 产生新基座；这不会重置外部状态。

写入前 Runner 在账本目录的 `.proposer-writers` 留下按目标仓库隔离的写入记录。
POSIX 本地 Git 记录专用进程组；只有确认该组已退出才可只读恢复，已尝试但未结算的
写入以 `unknown` 而不是 `none` 表示。远端请求无明确结束证明、进程组仍活跃、
或记录不完整时触发 `write-unconfirmed` 安灯，不派接手 Worker，也不因更换
`basisCid`
解除目标隔离。若无法自动确认，管理员须先核实所有本地与远端写者已经退出
及权威目标状态；确认后在停止 Runner 的情况下处理对应记录，再执行 `retry-stage`。
不要因超时、进程 PID 变化或仅看到旧 tip 而清除记录。迁移或恢复归档不得跳过此核实。

`git-ff` 先证明预期旧 tip 是冻结候选的祖先，再用该完整 SHA 作为远端更新条件。
目标被删除或被并发更新时，不能重新创建、回退或覆盖它。

`show-task`、`show-status`、`next-action` 和 `wait-event` 可核对基座、机械状态
与提案来源。`serve` v4 只公开状态、枚举与 ID，不公开现场诊断或授权材料。

## 升级

启用前停止所有写入端、备份账本及 Store，并统一升级 CLI、Runner、看板与归档
工具。第一次保存带机械能力的模板或塔之前会在同一事务写入 `mechanical.enabled`；
旧版不能重放该事件。旧版 v2 且未启用机械能力的账本仍可重放。不要删除事件降级；
若要停用，移除配置，已发生的远端变化不会回滚。

`publish/v1` 和 `smoke/v1` 不是本期执行器。以后新增操作也必须绑定冻结输入、
先查目标、用不依赖 `basisCid` 的外部幂等键，并在证据不全或写入状态未知时停下。
