# 用 `silvermoon serve` 监控本机或 Tailnet 项目

```text
silvermoon serve [--host <ip>] [--port <n>] [--token <file|->]
```

默认只监听 `127.0.0.1:8787`，在前台运行，按 Ctrl-C 停止。`--host` 接受
IPv4 或 IPv6 字面量（不带方括号、区号），`--port` 接受 1–65535。只有绑定
成功后才报告监听地址；绑定失败不会改用其他地址。IPv6 地址在客户端 URL
中用方括号包裹。服务独立于 Runner，只读取配置的 `dataDir/projects`，不接受
`--project`、`--ledger`，也不使用 `SILVERMOON_LEDGER`。不会启动、停止或恢复
Runner，不会写入或修复账本。

**安全边界：** 默认没有认证，只应在可信本机使用。跨设备时显式绑定主机的
Tailnet IP、配置 Bearer Token，并限制 Tailnet ACL 只允许获准设备访问该端口。
这不是公网服务：HTTP 本身不加密，服务不提供 TLS；不要转发到公网或不可信网络。
`0.0.0.0` 或 `::` 不等于只绑定 Tailnet。请求用实际监听 IP，回环也可用
`localhost`；浏览器跨源请求不开放。Token 用权限 `0600` 的文件（Windows 请用
等效文件 ACL），也可用 `--token -` 通过 stdin 读到 EOF。凭据最多 4096 字节，
只能有一个可选的末尾 LF/CRLF；不应放进 URL、日志或命令参数。轮换凭据需重启。

## v4 只读协议

所有接口均为 HTTP/1.1 `GET`，配置 Token 时每个请求（含健康检查和 SSE 握手）
均须带 `Authorization: Bearer <token>`。仅项目历史接口接受查询参数。

| 路径                         | 成功响应                                                                |
| ---------------------------- | ----------------------------------------------------------------------- |
| `/api/health`                | `{"ok":true,"service":"silvermoon","protocolVersion":4}`                |
| `/api/projects`              | `{"ok":true,"projects":[{"slug":"demo"}]}`；按 slug 排序，无项目为 `[]` |
| `/api/projects/:slug/status` | 权威快照，见下例；目录有该 slug 不代表快照可读                          |
| `/api/projects/:slug/events` | 当前代的近期事件或游标补齐分页                                          |
| `/api/events`                | `text/event-stream`；所有可发现项目的实时刷新提示                       |

v4 客户端必须校验健康响应的服务标识及版本、各接口必需字段及其类型。只有
`ok: true` 的旧服务、缺数组或类型不符不是空项目；不可达、不可读、不兼容也
应分别显示。可忽略未知字段；v4 保留 `ok`、项目、Runner 和现有 SSE 字段，
新增机械提案状态、来源和治理停线；客户端不得把 v2 或 v3 当作 v4 使用。旧账本的项目状态返回
`503 PROJECT_UNAVAILABLE`，
不影响其他项目；切换见[升级说明](stage-recovery.zh-CN.md#升级)。

项目根仍可枚举时，已列出的合法项目候选即使暂时无法检查（例如目录权限
不足），也保留其 slug；该项目的 `status` 和 `events` 返回
`503 PROJECT_UNAVAILABLE`。已订阅的项目发出 `unavailable`，恢复时发出
`recovered`，不应当成 `removed` 或空项目。

### 权威快照

阶段的 `mechanical.state` 为 `unconfigured`、`ready`、`running`、`proposed`、
`fallback` 或 `blocked`；`attemptSeq` 为首次占用的事件号（未知时为 `null`）。
`proposalSource` 为 `mechanical`、`llm` 或 `null`。历史和 SSE 保留提案来源及
机械尝试关联。治理停线的 `kind` 是 `mechanical-governance` 或
`mechanical-internal`。诊断、观测正文、目标参数和信任材料不进入 HTTP/SSE。

```json
{
  "ok": true,
  "slug": "demo",
  "historyId": "28c8ecf0-088f-42ea-94b3-d0261730ff86",
  "latestSeq": 3,
  "runner": {
    "status": "stopped",
    "running": false,
    "paused": false,
    "diagnostic": null
  },
  "executions": [],
  "gateScope": { "adapter": null, "modelChecks": "unknown" },
  "tasks": [
    {
      "id": "1",
      "title": "导出报表",
      "kind": "task",
      "status": "active",
      "priority": "high",
      "tags": ["api"],
      "parentId": null,
      "dependsOn": [],
      "completedAt": null,
      "completedSeq": null,
      "currentStageId": "design",
      "stages": [
        {
          "stageId": "design",
          "label": "设计",
          "status": "proposed",
          "skipped": false,
          "proposer": "arch",
          "approvers": ["user"],
          "currentProposalId": 3,
          "basisCid": "bafkreihgzuc5ngtaiomsphnym6riyawic2tanhmf6tnc3qv7bomhm52mki",
          "mechanical": { "state": "unconfigured", "attemptSeq": null },
          "proposalSource": "llm",
          "andonSeq": null
        }
      ]
    }
  ],
  "tags": ["api"],
  "needUserItems": [
    {
      "id": "[\"user-approval\",\"1\",\"design\",3,\"user\",null,null]",
      "reason": "user-approval",
      "message": "等待用户审批",
      "taskId": "1",
      "stageId": "design",
      "proposalId": 3,
      "role": "user"
    }
  ],
  "recentEvents": [
    {
      "seq": 1,
      "ts": "2026-12-01T09:00:00.000Z",
      "type": "project.initialized",
      "actor": "silvermoon",
      "taskId": null,
      "stageId": null
    },
    {
      "seq": 2,
      "ts": "2026-12-01T09:10:00.000Z",
      "type": "task.created",
      "actor": "silvermoon",
      "taskId": "1",
      "stageId": null
    },
    {
      "seq": 3,
      "ts": "2026-12-01T10:00:00.000Z",
      "type": "stage.proposed",
      "actor": null,
      "taskId": "1",
      "stageId": "design"
    }
  ]
}
```

所有账本字段来自同一个完整记录前缀。未换行半行（含截断 UTF-8）不推进
`latestSeq`；已结束但损坏的记录使项目不可读，不静默跳过。`tasks` 包含全部
`backlog`、`active`、`completed`、`closed`；非完成项先按任务 ID 排序，完成项按
完成时间、完成序号降序，再按任务 ID 升序。关闭不是完成；非完成项的完成时间
与序号为 `null`。ID 是字符串，无关联/无塔为 `[]`。`waitModel:2`
项目不再使用父子关系，`parentId:null` 只是 v2 兼容占位。
每项的 `priority` 是同一账本前缀的有效优先级，取 `urgent`、`high`、`normal`
或 `low`。未指定初始值（包括历史任务）为 `normal`，改级后返回最新值。
`task.priority.set` 的事件摘要包含改级任务的 `taskId`，`stageId` 为 `null`，
不含优先级值；收到 SSE `ledger` 通知后重读快照。
早期 v2 服务可能不返回该字段；缺失表示服务未提供，不等于任务优先级为 `normal`。
任务 `tags` 是当前标签的升序数组，普通标签和属性型标签（如 `domain:ipab`）
都是完整字符串。每个任务同键至多一个值；`key:` 是 CLI 清除指令，
不会出现在快照中。`task.tags.updated` 通过历史页和 SSE `ledger`
提供公开摘要（含任务 ID、序号，不含内部差量）；收到通知后重读快照。

项目 `tags` 是所有任务当前标签的去重升序并集，包含 `completed` 和 `closed`
任务。
仅 Master 可用 `tag-task` 为任意状态的任务增删标签；同时使用 `--add` 与
`--remove` 可替换标签，逐项移除现有标签可清空。更新不改变生命周期或交付记录。
不再被任何任务使用的标签才会从项目 `tags` 中消失。

首次写入属性标签前，停止 Runner 和其他写入，备份一致账本并确认可恢复，再统一
升级所有读写端（含 serve、Worker、归档恢复工具）及 Runner。旧版无法重放
含属性标签的历史，清除当前值也不能降级。旧账本另须遵守
[安灯升级说明](stage-recovery.zh-CN.md#升级)。

阶段按塔顺序，
状态为 `pending|checking|blocked|proposed|rejected|approved|skipped`；其中
`checking` 表示等待 Check，`blocked`
表示 Check 异常停线。无当前阶段、无 label 或
无有效提案时，对应字段为 `null`。阶段进度只计有效 `approved`，分母排除跳过项，
零分母不显示为已完成。

Runner 状态可为
`running`、`stopped`、`stale` 或 `unknown`，相应 `running` 为 `true`、`false`、
`false` 或 `null`。`paused` 独立且应优先显示；仅未暂停、运行且诊断为空的
实例计入确认运行。`diagnostic` 为 `null` 或固定诊断码；异常不是节点离线。
锁是同次请求的本机观测，不是启动许可，也不是与账本跨文件原子更新。

`executions` 是同次请求确认的在途派发完整集合，不是任务状态或占槽计数。
有在途 Worker 时，示例字段如下（快照摘录）：

```json
{
  "executions": [
    {
      "taskId": "52",
      "stageId": "design",
      "role": "arch",
      "action": "propose"
    },
    {
      "taskId": "7",
      "stageId": "implementation",
      "role": "qa",
      "action": "review"
    }
  ]
}
```

每次派发一项，按 `taskId`、`stageId`、`role`、`action` 依次作字符串升序排序，
保留重复项。`taskId` 是正十进制字符串，按端点、`slug`、`historyId` 隔离后与
`tasks[].id`
关联。阶段和角色是派发时的值，不用当前塔覆盖；若暂时找不到对应任务，
不要自行造任务。

- 数组中至少一项即确认该任务在途；确认数组中最后一项消失表示不再执行，
  不代表成功。`[]` 确认无在途；缺席的 `active`
  任务不一定在等槽，也可能在等审批。
- Runner 确认适配器启动后才加入（内置适配器回执；自定义适配器已接收派发包），
  进程退出即移除，不等槽位释放。暂停或缩容不移除仍在执行的 Worker。
- `null`
  表示无法确认（如旧 Runner、锁过期、观测损坏或初始观测发布失败），撤销确认标记而非确认结束。
  恢复发布后，以最新集合为准，不补报期间的变化。
  字段缺失表示旧版 v2 服务不支持；`503` 或 `404` 也不得当作 `[]`。

每个任务的 `blocked` 与生命周期正交；`blockers` 是挡住推进的原因，`gates`
还包含不妨碍独立 Worker 的待审批或缺模型项。`dependencies` 逐项给出
`at`（`null` 为整任务）、`taskId`、`stageId`（`null` 为终态）、`satisfied`、
`scope`（`current|future|passed|terminal`）和 `reasonCode`。勿把后续门禁
显示成当前阻塞。`dependsOn` 仅兼容整任务依赖。`resolution:"auto"` 表示等
前置条件自动达成；`"action"` 指明需操作，不用一概重开阶段。

门禁不受 UI 筛选或并发槽限制。仅 `user-approval` 计审批红点；
`andon`、`dispatch-stalled`、`missing-role-model`、`max-rejections`、
不可达的 `dependency`、`no-active-tasks` 另行展示。空项目及全终态无
`no-active-tasks`。人工门禁按 `id` 去重排序，
没有关联时字段为 `null`；`message` 是固定提示，不是私有阻塞原因。可信运行锁
提供 `gateScope.adapter`，此时 `modelChecks:"evaluated"`；否则为
`{adapter:null,modelChecks:"unknown"}`，不能据此断言无配置阻塞。`gateScope`
还报告有效 `maxRejections` 及 `maxRejectionsSource`。

阶段的 `basisCid` 是输入标识，不是可下载制品；跳过阶段为 `null`。当前停线通过
`andonSeq` 关联来源事件（熔断为第二次 `stage.dispatch.failed`）；无停线时为
`null`。安灯门禁还报告 `basisCid`、`action`、`kind` 和 `andonSeq`。
`stage.andon`、`stage.retried`、定向指令、配置变更及关闭等都以安全事件摘要
通知。历史安灯不代表当前停线；基座变更后读取快照确认清灯，不等待单独解除事件。
HTTP/SSE 不发送安灯理由、指令正文、路径或原始错误。

收到 `ledger`、`gates` 或 `runner` 通知均应将项目快照标脏并重读，不只刷新
事件的 `taskId`。前置任务结束可使没有自身事件的等待方解锁；`gates` 只是
项目失效通知，不添加虚拟事件或序号。同一序号的调度上下文变化也可刷新。

### 历史窗口与 SSE

三处事件摘要完全相同：`seq`、UTC `ts`、`type`、`actor`、`taskId`、`stageId`。
未登记的 actor 和不适用的归属为 `null`，不省略该事件；快照含最近 20 条，
均按 seq 升序。可查询最近 1,000 条：

- 无 `afterSeq`：取最后 `limit` 条（新基线）。有 `afterSeq=n`：从 `n+1` 起
  取至多 `limit` 条。`limit` 默认 20，范围 1–100；`afterSeq` 为非负安全整数，
  可为 0。不接受负号、前导零、重复或未知参数。
- 续传同时带上旧 `historyId`（规范 UUID）。只传数字表示查询当前代，使用前
  仍须核对代号。`firstAvailableSeq` 是窗口底部，`nextAfterSeq` 是本页末尾
  （空页为原游标），`hasMore` 表示本页水位还没追平。
- 代号不匹配或游标超前返回 `409 HISTORY_RESET`；游标早于窗口前一条返回
  `410 HISTORY_EXPIRED`。丢弃旧连续性、标出缺口、重读快照，不能当补齐成功。
  服务重启、项目移除或更换、有效账本前缀被替换也会换代；正常追加、半行和封段不会。

例如
`GET /api/projects/demo/events?afterSeq=2&limit=1&historyId=28c8ecf0-088f-42ea-94b3-d0261730ff86`：

```json
{
  "ok": true,
  "slug": "demo",
  "historyId": "28c8ecf0-088f-42ea-94b3-d0261730ff86",
  "latestSeq": 3,
  "firstAvailableSeq": 1,
  "nextAfterSeq": 3,
  "hasMore": false,
  "events": [
    {
      "seq": 3,
      "ts": "2026-12-01T10:00:00.000Z",
      "type": "stage.proposed",
      "actor": null,
      "taskId": "1",
      "stageId": "design"
    }
  ]
}
```

```text
: ready

event: ledger
data: {"slug":"demo","seq":3,"historyId":"28c8ecf0-088f-42ea-94b3-d0261730ff86","event":{"seq":3,"ts":"2026-12-01T10:00:00.000Z","type":"stage.proposed","actor":null,"taskId":"1","stageId":"design"}}

event: gates
data: {"slug":"demo","historyId":"28c8ecf0-088f-42ea-94b3-d0261730ff86","latestSeq":3}

event: execution
data: {"slug":"demo","historyId":"28c8ecf0-088f-42ea-94b3-d0261730ff86","latestSeq":3,"taskIds":["52"],"known":true}

event: execution
data: {"slug":"demo","historyId":"28c8ecf0-088f-42ea-94b3-d0261730ff86","latestSeq":3,"taskIds":["7"],"known":false}

: keepalive
```

`runner {slug,latestSeq,runner}` 和 `gates {slug,historyId,latestSeq}`
也可能在账本
水位不变时发出；重读 `status`，不把 SSE 当任务/门禁补丁。`project {slug,state}`
有 `added|removed|unavailable|recovered`，换代通知 `removed` 再 `added`；
`discovery {available}` 通知目录可用性。默认每 15 秒一次 `: keepalive`，不含
调度或网络延迟；客户端超时建议留两周期以上余量。慢连接可能主动断开，不提供
`Last-Event-ID` 重播。

`execution` 使整个项目的执行视图失效，不是补丁。`known` 仅表示新采样是数组还是
未知；`taskIds` 是去重、按字符串排序的受影响 ID 提示，可为超集或空数组；完整帧
会超过 8 KiB 时用 `taskIds:null`，表示复核整个项目。`execution` 不带 SSE `id`，
不推进 `latestSeq`、历史游标或 `recentEvents`；同水位的多帧不能按 seq 去重。
v4 客户端可忽略未知字段和命名事件。健康本机上，稳定变化自启动确认、首次退出或
失信可检测起通常在 1 秒内可读且写出通知；仅靠租约过期时为最后续租后 60 秒加
1 秒。不包含网络、客户端重读及渲染，不保证捕获两次采样间完整消失的短态。

每个端点独立订阅。`: ready` 是订阅就绪而非历史边界；此后读目录和各项目状态，
请求期间有通知就标脏并重读。首次用 `recentEvents` 与 `latestSeq` 建基线；
重连用前一次的**连续消费**游标分页追到至少新快照水位，不先把游标改成新水位。
实时帧与补齐页按 `(端点, slug, historyId, seq)` 去重，不能跨缺口推进游标。
源失败时标记过期、从实时合计排除；成功快照整组替换任务/门禁，不累加计数。
筛选仅影响展开视图。原生浏览器 `EventSource` 无法自定义鉴权头，带凭据请
使用 `curl -N` 或能设置该头的 `fetch` 流客户端。

执行视图按项目单飞重读：收到 `execution` 立即撤销旧确认并标脏；读中再收到通知，
完成后再读，避免安装已失效的结果。断线、心跳超时或项目/目录不可用时，从失效起
将执行态标为未知，不能保留旧确认或当作无在途。重连等 `: ready` 后重读，恢复/
换代也重建基线；丢弃旧连接代次的响应。临时 HTTP 失败保持未知并退避重试，直到取得
新成功快照才整组替换。只有账本历史使用原游标补齐，执行态不回放。

错误是 `{"ok":false,"error":{"code":"…"}}`：`400 INVALID_REQUEST`（路径或
查询参数、framing 无效）、`401 UNAUTHORIZED`（凭据缺失或错误）、`403 FORBIDDEN`
（Host 或 Origin 不允许）、`404 NOT_FOUND`（项目或入口不存在）、
`405 METHOD_NOT_ALLOWED`（不是 GET）、`503 PROJECT_UNAVAILABLE`（项目不可读、
维护中或账本异常）、`503 DISCOVERY_UNAVAILABLE`（项目根不可枚举）、
`503 BUSY`（SSE 已达 64 个连接）或 `500 INTERNAL_ERROR`（内部错误）。
服务不返回原事件正文、描述、评审/指令、日志、模型值、路径、锁凭据或请求头。
标题、标签、阶段 label、种类和标识是对获准设备公开的元数据；不要把秘密写入
这些字段。客户端应按纯文本渲染。

## 本机实操

以下示例用 POSIX shell，在运行 `silvermoon` 的主机上创建独立临时配置和项目，
不影响已有账本。不安装 CLI 时可在构建后用 `node bin/silvermoon.mjs` 替换
`silvermoon`。先在终端 A 运行：

```sh
export SILVERMOON_HOME="$(mktemp -d)"
unset SILVERMOON_LEDGER
umask 077
printf '%s\n' '临时监控测试' | silvermoon init-project --slug 中文项目 --goal -
openssl rand -hex 32 > "$SILVERMOON_HOME/serve.token"
{ printf 'Authorization: Bearer '; cat "$SILVERMOON_HOME/serve.token"; } \
  > "$SILVERMOON_HOME/serve.header"
silvermoon serve --token "$SILVERMOON_HOME/serve.token"
# 或在停止上面的服务后：silvermoon serve --token - < "$SILVERMOON_HOME/serve.token"
```

在终端 B、C 中令 `SILVERMOON_HOME` 指向同一临时目录，再运行：

```sh
base=http://127.0.0.1:8787
header="$SILVERMOON_HOME/serve.header"
curl -sS -o /dev/null -w '%{http_code}\n' "$base/api/health"  # 401
curl -fsS -H "@$header" "$base/api/health"
curl -fsS -H "@$header" "$base/api/projects"
# 使用列表返回的实际 slug；中文必须编码为一个 URL 路径段。
slug="$(node -p 'encodeURIComponent(process.argv[1])' '中文项目')"
curl -fsS -H "@$header" "$base/api/projects/$slug/status"
curl -fsS -H "@$header" "$base/api/projects/$slug/events?limit=3"
curl -fsS -N -H "@$header" "$base/api/events"
```

在两路 SSE 均看到 `: ready` 后，另开终端，在同一临时配置下运行
`silvermoon create-task --project 中文项目 --title '监控测试活动'`，两路流都应收到
`ledger`。断开一路流，在断线期间再追加一个测试任务。重连后**先等 `: ready`**，
再独立查项目列表和 `status`，按上次已消费的 `historyId`/seq 查询项目 `events`
并补齐断线活动。再追加一个任务，确认重连流收到新 `ledger` 且快照可重读。
测试结束后停止服务和客户端，删除临时测试目录及凭据文件。

## 获准 Tailnet 多设备验证

先确认第二台设备、操作者与 ACL 已获授权。保持主机只绑定回环时，从第二台
设备向主机 Tailnet IP 请求 `/api/health`，应连接失败；不能把本机请求自身的
Tailnet IP 当成跨设备测试。然后在主机停止回环服务，以同一临时项目启动：

```sh
silvermoon serve --host "$TAILNET_IP" --port 8787 \
  --token "$SILVERMOON_HOME/serve.token"
```

通过获准的保密渠道把临时凭据交给第二台设备，存放在权限为 `0600` 的请求头
文件。将上述 `base` 换为主机的 Tailnet URL（IPv6 用方括号），从第二台设备
验证：无凭据和错误凭据均返回 `401`；正确凭据可访问 health、项目列表、用
列表 slug 查询状态和历史，以及接收实时 SSE。按本机步骤复测断线期间的账本
推进、重连后的补齐和新活动。

#20 / #38 部署验收还需由同一客户端同时消费本机回环与两台获准 Tailnet 设备的
三个独立服务。无 Token 只在可信回环验证；两台远端各用独立 Token 和 ACL。
构造同 slug、同任务号、同 seq，分别验证来源发现、计数、刷新和故障隔离。
区分账本追加与锁单变记录发布时延；后者重读同一 `latestSeq` 并核对新 Runner 或
门禁状态。缺设备、操作者或 ACL 授权时，部署验证为 **BLOCKED**，不要用回环
三实例替代。
