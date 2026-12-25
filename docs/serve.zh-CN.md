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

## 四个只读接口

| GET 路径                     | 成功响应                                                                                                                 |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `/api/health`                | `{"ok":true}`；只说明 HTTP 进程可达                                                                                      |
| `/api/projects`              | `{"ok":true,"projects":[{"slug":"demo"}]}`；按 slug 排序，未发现项目时为 `[]`                                            |
| `/api/projects/:slug/status` | `{"ok":true,"slug":"demo","latestSeq":21,"runner":{"status":"stopped","running":false,"paused":true,"diagnostic":null}}` |
| `/api/events`                | `text/event-stream`；所有可发现项目的实时通知                                                                            |

`latestSeq` 是最新**完整**账本记录；未换行的半行不计入。Runner 状态可为
`running`、`stopped`、`stale` 或 `unknown`，相应 `running` 为 `true`、`false`、
`false` 或 `null`。`paused` 独立于进程状态。这是本机采样，不是启动许可，也
不是跨文件原子快照。

错误是 `{"ok":false,"error":{"code":"…"}}`：`400 INVALID_REQUEST`（路径或
framing 无效）、`401 UNAUTHORIZED`（凭据缺失或错误）、`403 FORBIDDEN`
（Host 或 Origin 不允许）、`404 NOT_FOUND`（项目或入口不存在）、
`405 METHOD_NOT_ALLOWED`（不是 GET）、`503 PROJECT_UNAVAILABLE`（项目不可读、
维护中或账本异常）、`503 DISCOVERY_UNAVAILABLE`（项目根不可枚举）、
`503 BUSY`（SSE 已达 64 个连接）或 `500 INTERNAL_ERROR`（内部错误）。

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
curl -fsS -N -H "@$header" "$base/api/events"
```

在两路 SSE 均看到 `: ready` 后，另开终端，在同一临时配置下运行
`silvermoon create-task --project 中文项目 --title '监控测试活动'`，两路流都应收到
`ledger`。SSE 每 15 秒发送 `: keepalive`；`ledger` 给出 `{slug,seq}`，
`runner` 给出 `{slug,latestSeq,runner}`，`project` 通知项目新增、移除、不可用和
恢复，`discovery` 通知项目根可用性变化。这些通知用于触发刷新，不含历史
事件正文。原生浏览器 `EventSource` 不能自定义 `Authorization` 头；带凭据时
用 `curl -N` 或可设置该头的 `fetch` 流客户端。

断开一路流，在断线期间再追加一个测试任务。重连后**先等 `: ready`**，再用
独立请求重查项目列表和 `status`，确认 `latestSeq` 已追上；刷新期间收到通知
就再刷新一次。再追加一个测试任务，确认重连流收到新 `ledger`。不补发离线
事件，也不使用 `Last-Event-ID`。测试结束后停止服务和客户端，删除该临时
测试目录及凭据文件。

## 获准第二台 Tailnet 设备验证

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
列表 slug 查询状态，以及接收实时 SSE。按本机步骤复测断线期间的账本推进、
重连后的状态和新活动。记录地址类型、结果和脱敏证据；缺设备、操作者或
ACL 授权时，部署验证为 **BLOCKED**，不要用本机测试替代。
