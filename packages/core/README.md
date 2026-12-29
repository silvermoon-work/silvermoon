# Silvermoon Core

`@silvermoon-work/core`
是私有工作区包。它以一份 Squad 逻辑快照为输入，对请求做确定性裁决；现有
`silvermoon` CLI 不加载本包，CLI 及账本格式不变。

```ts
import {
  apply,
  applyBatch,
  decodeState,
  encodeState,
  initial,
  query,
} from "@silvermoon-work/core";

const generation = "00000000-0000-4000-8000-000000000001";
const envelope = {
  actor: { kind: "assistant" },
  expectedGeneration: generation,
} as const;
const empty = initial(generation);
if (!empty.ok) throw new Error(empty.code);

const created = apply(empty.value, {
  ...envelope,
  action: { type: "task.create", taskId: "demo" },
});
if (!created.ok) throw new Error(created.code);

const updated = applyBatch(created.state, {
  ...envelope,
  actions: [{ type: "task.setTitle", taskId: "demo", title: "示例任务" }],
});
if (!updated.ok) throw new Error(updated.code);

const encoded = encodeState(updated.state);
if (!encoded.ok) throw new Error(encoded.code);
const restored = decodeState(encoded.value);
if (!restored.ok) throw new Error(restored.code);

const answer = query(restored.value, { type: "task", taskId: "demo" });
if (!answer.ok) throw new Error(answer.code);
console.log(answer.value.status, answer.value.actions); // backlog, []
```

包根 `.` 是唯一代码入口，同时导出
`State`、`Actor`、`Action`、`Envelope`、`Write`、`Batch`、`Query`、`Answer<Q>`、各模型和结果类型；`./package.json`
提供元数据。`encode*`/`decode*` 同时支持
`State`、`Write`、`Batch`、`Query`。文本要求合法 JSON，不接受重复键或孤立代理项。输出是按 UTF-16 码元排序键的紧凑 JSON，数组保序；不是 IPAB 的 CID 序列化。输入字节的严格 UTF-8 解码由调用方完成。对象入口不读取 getter 或调用
`toJSON`；不把任意 JS `Proxy` 当作安全边界。

成功写入返回 `{ ok: true, state }`；初始化、查询与编解码返回
`{ ok: true, value }`。失败统一返回
`{ ok: false, code, path?, index? }`，不含可提交状态。`path` 是 JSON
Pointer；`index` 是批内首个失败项的零基下标。合法但旧的 `expectedGeneration`
优先拒绝为 `STALE`，不解释其中的动作；空批也验证世代。每步成功消耗一个
`rev`，一次批处理只交付最终状态。失败不消耗任何版本。

查询支持
`task`（生命周期、工作项和 Gate）、`stage`（阶段和待处理 Gate）、`submission`（历史票及结果）和
`canApply`（带具体请求的只读裁决）。安灯与依赖可同时显示；等待 Ledger
Gate 不阻止当前阶段提交，Ledger 不是签收工作项。`canApply`
不执行写入；写入前仍须用最新快照重新裁决。

## 动作、错误与不变量

[Issue #7 封板 §5.1–5.2][design] 实列 30 种动作；下表也对应 cultivation Task
#7 验收验证规约 §2 的 01–30 行。后缀均与所在族名以 `.` 拼接。

| 规约行 | 动作族            | 动作后缀                                                                                                                               |
| ------ | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 01–02  | `squad`           | `setName`、`setDescription`                                                                                                            |
| 03–04  | `bulletin`        | `post`、`remove`                                                                                                                       |
| 05–09  | `tag`             | `create`、`setDescription`、`attach`、`detach`、`remove`                                                                               |
| 10–19  | `task`            | `create`、`setTitle`、`setDescription`、`setPriority`、`setWorkspace`、`activate`、`deactivate`、`close`、`raiseAndon`、`resolveAndon` |
| 20     | `task.directive`  | `post`                                                                                                                                 |
| 21–27  | `task.stage`      | `insert`、`remove`、`setContract`、`setProposer`、`addGate`、`removeGate`、`reopen`                                                    |
| 28–30  | `task.submission` | `propose`、`review`、`check`                                                                                                           |

| 失败类别         | 错误码                                                                                                                                               |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| 文法、对象和快照 | `INVALID_JSON`、`DUPLICATE_KEY`、`INVALID_SHAPE`、`INVALID_STATE`                                                                                    |
| 参数、权限与版本 | `INVALID_ID`、`INVALID_TEXT`、`INVALID_PATH`、`INVALID_VALUE`、`INVALID_ARTIFACT_PATH`、`FORBIDDEN`、`UNSUPPORTED`、`STALE`、`REV_EXHAUSTED`         |
| 对象和生命周期   | `NOT_FOUND`、`ALREADY_EXISTS`、`TERMINAL`、`NOT_ACTIVE`、`NOT_BACKLOG`、`TITLE_REQUIRED`、`STAGES_REQUIRED`、`LAST_STAGE`                            |
| 阶段、安灯与门禁 | `ANDON_ACTIVE`、`ANDON_NOT_FOUND`、`NOT_CURRENT_STAGE`、`SUBMISSION_ACTIVE`、`WRONG_GATE_KIND`、`ALREADY_ATTESTED`、`SELF_REFERENCE`、`LEDGER_CYCLE` |

Core 加载时检查单快照约束，跨步性质通过独立前后态断言验证。编号对应 Task
#7 规约 §3：

| 编号 | 保证与证据                                                                                          |
| ---- | --------------------------------------------------------------------------------------------------- |
| I01  | 所有成功步共享唯一发生版本；失败不消耗版本。                                                        |
| I02  | 世代绑定单条与批次；回滚快照复用数字版本仍拒绝旧请求。                                              |
| I03  | 输入不变，结果确定；批次等价逐步运行直到首错，不产出中间状态。                                      |
| I04  | Task 终态冻结；公告与标签在外部，标签成员唯一且目标存在。                                           |
| I05  | 各命名空间 ID 唯一且规范；合法提交目录槽位不放行真实元数据路径。                                    |
| I06  | 公告、指示及关闭记录的版本和引用符合状态约束。                                                      |
| I07  | 当前阶段与连续共识前缀一致；安灯与暂停阻止派生。                                                    |
| I08  | 活跃指针唯一，仅绑定当前阶段现役末版。                                                              |
| I09  | 提交 ID、路径、历史链和保留规则；删阶段才移除其历史。                                               |
| I10  | 正票并行合并，负票立即失败；重复、迟到与不匹配通道拒绝。                                            |
| I11  | 失效撤活跃资格；后缀失效撤共识、保留仍存在阶段的历史。                                              |
| I12  | 安灯竞争基于任务锁，解除比较安灯版本，锚点按动作规则维护。                                          |
| I13  | 非终态等待图无环，终态传播到不动点且不反向失效。                                                    |
| I14  | 根一致性与 CAS 发布完全由 Runtime/IPAB 负责。                                                       |
| I15  | Core 验证数据形状、重复键及状态，拒绝损坏输入；可信文件解析、冻结、验真与信任由 Runtime/IPAB 负责。 |

## 模块与验证

`model` 定义数据、选择器、门禁和不变量；`codec`
在边界严格解析并重建独占数据；`apply` 按序裁决并更新候选；`query`
复用只读裁决和选择器。生产源码不依赖宿主 API 或旧 CLI。在本切片中，CID 是受限的 UnixFS
CIDv1 摘要**形状**，不计算或验证内容；世代来自调用方。认证、资源冻结、对象/签名信任、会话失效、全历史世代唯一性、回滚执行和 CAS 发布均不在 Core 内实现。`user-direct`
仍为预留，合法匹配的请求返回 `UNSUPPORTED`。

本包通过生产入口运行 Task
#7 的定向契约、深度 5 有界搜索、512 张五任务 DAG 独立判定与至少 6000 条状态化序列；另测文本与对象边界、查询、深度及真实 tarball。工程命令（在仓库根执行）：

```sh
pnpm --filter @silvermoon-work/core check
pnpm --filter @silvermoon-work/core test-mutations
pnpm --filter @silvermoon-work/core check-consumer
```

后两条用于变异和独立消费者验证；先完成 `build` 或
`check`。需要按 fast-check 的失败信息重放时，将 `CORE_REPLAY` 设成
`次数,种子,收缩路径` 后运行 `test`。开发时可用 `build` 后接 `test`、`typecheck`
或 `test-coverage`；覆盖配置包括全部构建模块，检查全局行、语句、函数和分支门槛。

[design]:
  https://github.com/silvermoon-work/silvermoon/issues/7#issuecomment-8157255268
