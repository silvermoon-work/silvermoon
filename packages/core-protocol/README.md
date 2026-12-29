# Silvermoon Core ABI 0.1.0

本包定义语言无关的进程内调用契约，不包含状态机实现、RPC 服务或 IPAB 客户端。
实现声明支持的 ABI 版本。每个实例绑定一个 Squad 和一个 Host 连接；方法参数不重复传入
Squad、根 CID、版本、方法名或请求 ID。不同实例可以共享 Host。

## 调用约定

使用 [JSON Schema Draft 7](schema.json) 的 `#/definitions/<名称>` 校验。
方法由调用方选择，不做 JSON-RPC 封装。成功直接返回 JSON 值；失败走语言绑定的独立错误通道，
传递 `Error`，不把错误当作成功结果。同步或异步不影响语义。

| 方法    | 参数定义                                                     | 成功结果                                             |
| ------- | ------------------------------------------------------------ | ---------------------------------------------------- |
| `query` | `Query`                                                      | 按 `type` 选择 `<type>Result`，如 `task.getResult`   |
| `apply` | `Apply`：`actor`、`expectedGeneration`、`action`             | `ApplyResult`，即 `null`                             |
| `batch` | `Batch`：非空 `operations`，含写入才携带同一对身份与世代字段 | `BatchResult`，仅含按查询顺序排列的答案，纯写为 `[]` |

例如下面是 `batch` 的**参数本身**。成功返回
`[{"id":"release","description":"","taskIds":[]}]`。

```json
{
  "actor": { "kind": "assistant" },
  "expectedGeneration": "11111111-1111-4111-8111-111111111111",
  "operations": [
    { "kind": "apply", "action": { "type": "tag.create", "tagId": "release" } },
    { "kind": "query", "query": { "type": "tag.get", "tagId": "release" } }
  ]
}
```

`QueryResult` 只是结果类型的并集。实现还必须逐项匹配对应的查询类型和答案数量。
输入必须能无损表示为 UTF-8
JSON；拒绝重复键、未知协议字段、非有限数值和超出安全范围的整数。
版本号范围为 0 至 9007199254740991，禁止回绕。对象键次序无意义，数组次序有意义。
`Digest` 仅做词法检查，可信调用层还须核验真实 CID、冻结内容和路径边界。

## 查询面

L1 只读当前 Squad 内的相对路径，分隔符为 `/`，不解析 URI。`stat`、`list`
用空串表示根；
`list` 按 Host 顺序分页，`next` 为下一页的 `after` 或
`null`，翻页须基于同一快照。
`read`
返回标准带填充 Base64 编码的文件字节。禁止绝对路径、空路径段、点段、盘符、
反斜杠及越界链接。与交付物引用不同，原始读取可以访问 `task.json` 等元数据。

L2 的 `squad.get` 读取当前小队。以下每种客体都有 `get` 与 `list`：
`bulletin`、`tag`、`task`、`task.directive`、`task.stage`、`task.stage.gate`、
`task.stage.submission`。`list` 只提供父级 ID，`get` 另需本级 ID。
阶段按契约顺序，公告、指示、提交按版本升序，其他集合按 ASCII ID 升序。
空集合返回 `[]`，目标或父级不存在则 `NOT_FOUND`。签收记录按 `gateId` 索引在
`Submission.attestations`
中，不是独立客体。暂不定义通用投影语言、L3 或调度策略。

## 状态转换和权限

下表按客体列出所有 Action 的动词。默认只允许 `assistant`；身份由可信调用层认证，
不能把外部 JSON 的声明视为授权。Schema 约束结构；身份、路径解析、引用存在性、
版本和业务不变量由实现裁决。

| 客体                    | 动词                                                             | 规则及例外                                                                                                          |
| ----------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `squad`                 | `setName`、`setDescription`                                      | 只改变小队元数据                                                                                                    |
| `bulletin`              | `post`、`remove`                                                 | 新 ID 为 `bul-<rev>`，不使任务失效                                                                                  |
| `tag`                   | `create`、`setDescription`、`attach`、`detach`、`remove`         | 外部索引，关联和解除幂等；Worker 也可关联终态或非终态任务                                                           |
| `task`                  | `create`、`setTitle`、`setDescription`                           | Worker 也可执行；创建空白 backlog，默认 normal、无工作区；改描述使在途提交失效                                      |
| `task`                  | `setPriority`、`setWorkspace`、`activate`、`deactivate`、`close` | 激活须有标题和阶段；暂停、换工作区使在途提交失效；关闭清除安灯并记录原因与处置，引用须存在且非自身                  |
| `task`                  | `raiseAndon`、`resolveAndon`                                     | 仅 Worker 或 Runner 可在当前阶段按 `expectedTaskRev` 停线；Assistant 按 `expectedAndonRev` 复线并作废停线前在途提交 |
| `task.directive`        | `post`                                                           | 只追加 `dir-<rev>`，使在途提交失效                                                                                  |
| `task.stage`            | `insert`、`remove`、`setContract`、`setProposer`、`reopen`       | 默认末尾插入；插删使下游失效，其余使本阶段及下游失效；删除连同门禁和提交，active 不可删空                           |
| `task.stage.gate`       | `add`、`remove`                                                  | 添加使本阶段及下游失效；删除保留活跃提交与已有签收，重新判定共识                                                    |
| `task.stage.submission` | `propose`                                                        | 仅指定 Worker 提案，检查 `expectedTaskRev`，无活跃提交才能新建，提交 ID 为本步版本，前驱为该阶段上一轮              |
| `task.stage.submission` | `review`、`check`                                                | 前者仅匹配角色的 Worker 或代用户确认的 Assistant，后者仅 Check；必须匹配活跃提交及未签收的同类门禁                  |

终态 `completed`、`closed` 禁止任何 `task.*`
写入。仅 active、无安灯任务的首个未共识阶段
可提交或签收。提交路径 `tasks/<taskId>/stages/<stageId>/sub-<rev>/`
与摘要由可信层生成，
不接受 Worker 自报。驳回或机检失败立即将该轮置为 `failed` 并释放活跃位置。
失效清除受影响阶段的共识和活跃指针，旧有效提交记为
`superseded`。迟到签收不能转移到新提交。

Ledger
Gate 只等待其他任务的不可逆终态，新增时拒绝依赖环；不被接受的终态不可满足。
每步对 active、无安灯、非空阶段的任务派生共识：当前活跃提交的全部门禁满足（含零门禁）
则本轮 `consensual`，全部阶段达成共识则任务
`completed`。按任务 ID 升序传播终态依赖至
不动点，使用同一版本。激活和复线也要重新判定。

## 事务与错误

单次调用固定一个快照。批次不能嵌套或引用此前答案。依次执行，每步写入令小队版本加一，
查询不消耗版本，读取前序变更并冻结当时答案。任务创建时用该步版本初始化
`task.rev`；
改变描述、工作区、暂停、停复线、追加指示、修改阶段、加门禁、提案或否决时刷新它。
改标题、优先级、删门禁、正向签收不刷新它；签收锁定
`submissionId`。任务内容变化更新
`updatedAtRev`。同批任一步失败均不发布，也不返回中间答案。

纯读无需提交。写入只有最终 CAS 成功才可见。明确冲突只能在同世代从头重算，丢弃上轮答案，
不得改写调用方的逻辑前置条件。响应丢失属于结果未知，先核实，不能当作失败重放。

| 错误码                                        | 含义                                           |
| --------------------------------------------- | ---------------------------------------------- |
| `INVALID_ARGUMENT`、`FORBIDDEN`               | 非法输入、主体无权执行                         |
| `NOT_FOUND`、`ALREADY_EXISTS`                 | 目标缺失、身份重复                             |
| `STALE`、`TERMINAL`、`INVALID_STATE`、`CYCLE` | 逻辑版本失配、终态写入、其他不合法转换、依赖环 |
| `REV_OVERFLOW`、`CORRUPT_STATE`               | 版本耗尽、状态损坏；禁止发布                   |
| `STORAGE_ERROR`、`CONFLICT`、`COMMIT_UNKNOWN` | 存储失败、明确未提交的冲突、提交结果未知       |

`message` 供人阅读，不作为匹配依据。批内步骤失败附从零开始的
`index`，不是查询序号。
整批或单次调用错误不带步骤号。

## 一致性与维护

[向量](vectors.json) 的 `method`
仅用于测试驱动分派，不进入请求。每例从独立的空 Squad
开始，`initial`、`final` 是 `squad.get`
的值，其他集合应保持为空。比较成功值或错误码及
步骤号，再比较最终状态。当前仓库检查向量与 Schema 的一致性；执行状态转换需另接 Core。

在仓库根目录修改 `scripts/lib/core-protocol.mjs`，执行
`node scripts/lib/core-protocol.mjs` 重新生成标准 JSON，再用
`node --test test/core-protocol.test.mjs`
验证。其他语言直接消费 JSON 文件，不依赖生成器。
