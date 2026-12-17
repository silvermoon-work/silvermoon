完成 `requirements/Spec.md` 及支撑材料：明确目标结果、范围与验收标准。`Spec.md`
是主入口提示，而非机器强制的模板要求。

`submit-missing` 是尚未提交需求，不是运行故障；仅草案任务可在校验、提交并同步后
停在此处。默认创建任务需准备可评审的需求并追加 `submit`：可先本地提交材料，
用 `git rev-parse HEAD:.silvermoon/i/<id>/requirements` 读取真实 tree，
再追加并本地提交事件，最后集中按项目门禁同步 primary，无需中间推送。
默认 `consensus` 下的 `accept-missing` 表示等待用户明确接受；展示材料并停止，
不要轮询、推断接受或把创建任务扩展到后续阶段。`FAIL`／退出 1 此时表示生命周期未完成，
并非应反复修复的异常；数据、历史、I/O 或运行错误仍须单独处理。

追加最小化的 `submit` 事件 `{at, type, object, revision, upstream}`；`accept` 在
此基础上增加 `authority=user|delegate`，且必须匹配完全相同的元组。默认仅
`test-spec` 和 `implementation` 为 `delegated`，其余阶段均为 `consensus`。
`consensus` 只认可 `user`，`delegated` 认可 `user` 或 `delegate`，绝不推断接受。

Check 只观察事件状态、当前 `revision`、直接 `upstream`、策略、历史与同步，不判断
测试、CI、报告、完整性、受测代码、部署真实性或声明的 commit/路径绑定。按普通 Git
流程同步材料与事件并保留完整历史；文件夹或前置阶段发生变更后需重新提交，不做回滚。

将下方占位符替换为最新观察到的完整 ID 与规范 UTC 时间：

```json
{
  "at": "<UTC>",
  "type": "submit",
  "object": "requirements",
  "revision": "<requirements-folder-tree>",
  "upstream": null
}
```

仅在获得实际授权的接受后，追加相同元组的 `accept` 事件：

```json
{
  "at": "<UTC>",
  "type": "accept",
  "object": "requirements",
  "revision": "<requirements-folder-tree>",
  "upstream": null,
  "authority": "user"
}
```

示例中的 `authority`
按默认策略填写；实际执行须遵循当前阶段生效策略（Idea 覆盖 > 项目配置 > 内置默认）与真实接受来源。
