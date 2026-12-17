# 事件日志与接受策略参考

本文件补充 `SKILL.md` 中的低频事件类型、旧版 v1
Schema 显式升级协议（D1）与逐事件接受策略归约规则（D2）。

## 全部 8 种可追加事件（Canonical JCS 单行示例）

所有事件均为 `additionalProperties: false`（不含 `id` 或
`version`），键名按严格 UTF-16 字典序、冒号／逗号后无空格、单行、以单个 LF `\n`
结尾、无 BOM；`at` 须为严格毫秒级 UTC
ISO-8601（`YYYY-MM-DDTHH:mm:ss.sssZ`）。单日志受 1 MiB /
4096 行上限约束；追加前核对前缀与 `primary`
状态，遇并发冲突按正常 Git 流程整合。

```jsonl
{"at":"2026-12-03T10:30:00.000Z","object":"requirements","revision":"<40-or-64-hex-tree-id>","type":"submit","upstream":null}
{"at":"2026-12-03T10:35:00.000Z","authority":"user","object":"requirements","revision":"<40-or-64-hex-tree-id>","type":"accept","upstream":null}
{"at":"2026-12-03T10:40:00.000Z","object":"research-scope","revision":"<40-or-64-hex-tree-id>","type":"submit","upstream":"<requirements-tree-id>"}
{"alias":"my-idea","at":"2026-12-03T10:41:00.000Z","type":"setAlias"}
{"at":"2026-12-03T10:42:00.000Z","language":"zh-CN","type":"setLanguage"}
{"at":"2026-12-03T10:43:00.000Z","reason":"Superseded by new plan","type":"abandon"}
{"at":"2026-12-03T10:44:00.000Z","type":"resume"}
{"at":"2026-12-03T10:45:00.000Z","eventSchemaCid":"bafkreigevpzjuqsea7flnod4thcpkazyq26uzjurq6dxpj6jsotxpgw46e","fromEventSchemaCid":"bafkreifsmqusgnamugmhqv3punjof5qmgdtz6bz26pp6ahzl25sijeukd4","type":"upgradeEventSchema"}
{"at":"2026-12-03T10:46:00.000Z","mode":"delegated","object":"technical-spec","type":"setCheckpointAcceptance"}
{"at":"2026-12-03T10:47:00.000Z","mode":null,"object":"technical-spec","type":"setCheckpointAcceptance"}
```

### 字段约束

- `setAlias.alias`：匹配 `^[a-z][a-z0-9-]{0,63}$`，或填 `null` 清除别名。
- `setLanguage.language`：非空 BCP-47 标签，或填 `null` 清除覆盖。
- `abandon.reason`：非空字符串。
- `setCheckpointAcceptance`：必填 `at`、`mode`（`"consensus"`、`"delegated"` 或
  `null` 清除覆盖）、`object`（7 个合法阶段 ID 之一）、`type`。
- `upgradeEventSchema`：必填
  `at`、`eventSchemaCid`（目标受信任 CID）、`fromEventSchemaCid`（当前活跃 Schema
  CID）、`type`；仅允许合法单向升级（`v1 -> v2`），废弃态下禁止追加。

## 旧 v1 Idea 显式升级协议（D1）

- 冻结的旧版 v1 Schema 仅允许前 7 种事件（不含
  `setCheckpointAcceptance`、`upgradeEventSchema`）；其 `created.eventSchemaCid`
  为 `bafkreifsmqusgnamugmhqv3punjof5qmgdtz6bz26pp6ahzl25sijeukd4`。
- 只读或仅追加 v1 事件时无需升级。如需启用
  `setCheckpointAcceptance`，须在**非废弃态**取得用户明确授权，先向
  `events.jsonl` 末尾追加一条单向 `v1 -> v2` 的
  `upgradeEventSchema`（目标 CID 为
  `bafkreigevpzjuqsea7flnod4thcpkazyq26uzjurq6dxpj6jsotxpgw46e`），再追加策略事件。
- 绝不改写首行 `created.eventSchemaCid`
  或任何既有历史字节，也不允许降级、重复升级或跳过升级。
- 若旧版 `silvermoon` CLI 因未内置 v2 Schema 对新 Idea 或升级后的 Idea 报
  `schema-trust`／未知 `eventSchemaCid`
  失败，应提示用户升级 CLI，绝不改写或降级事件日志。

## 逐事件接受策略归约（D2）

- **三级优先级**：Idea 级覆盖（`setCheckpointAcceptance`）> 项目配置基线（`.silvermoon/config.yaml`
  的 `checkpointAcceptance`，仅接受 7 个阶段 ID 及
  `consensus`/`delegated`，**不支持 `null`**）> 内置默认（`test-spec` 与
  `implementation` 为 `delegated`，其余 5 阶段含 `deployment` 为 `consensus`）。
- **逐事件时序求值（不追溯）**：状态机严格按 `events.jsonl`
  追加行序逐事件判定，每条 `accept` 在其发生位置按当时生效策略固化授权资格：
  - **先放宽后收紧（场景 A）**：旧的合法 `delegate`
    接受保持有效，收紧仅约束后续新提交／新接受。
  - **先拒绝后放宽（场景 B）**：在 `consensus` 下权限不足的旧 `delegate`
    接受**不会**因后续放宽而自动复活，必须在真实评审后追加一条新的 `accept`。
  - **项目配置快照基线交互**：若某条历史 `accept`
    发生时无 Idea 级覆盖而依赖项目配置基线，则随当前检查快照中的
    `.silvermoon/config.yaml`
    重新求值；若发生位置存在显式 Idea 覆盖，则不受后续项目配置变化影响。
- **清除覆盖前置预览**：提议 `mode: null`
  前，先向用户展示清除后按当前检查快照继承的实际生效结果，绝不将 `null`
  描述为必然收紧。
- **幂等与自然失效**：相同元组重复提交是幂等的，不会重置匹配接受；目录内容变化、直接前置变化或上游失效时，旧接受自然失效，放宽策略不能恢复已失效的元组。
