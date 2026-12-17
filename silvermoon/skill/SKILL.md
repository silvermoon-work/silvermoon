---
name: silvermoon
description: >-
  在 IPAB 体系下操作 Silvermoon 平级目录与 Check 驱动的提交／接受工作流，涵盖
  Idea 创建、自主提交与同步、主／子 Agent
  协作、阶段推进、事件日志追加与共识／委托接受纪律。
license: MIT
compatibility: >-
  Requires Node.js >=22.20.0, Git, and the self-contained silvermoon CLI
  (bundled IPAB local Swarm; works offline without any online Swarm).
---

# Silvermoon 工作流

Silvermoon 通过自包含的 `silvermoon` CLI（自带 IPAB 运行时、Check Runner、Check
Bundles、Idea 模板与本 Skill，离线可用，按需幂等同步至本机
`ipab://local/.silvermoon/...`），围绕 `.silvermoon/i/<id>/`
下的 7 个平级目录与只追加 `events.jsonl`，以 Check 驱动
`submit → accept → synchronization` 推进工作。

## 任务范围与停止条件

先确认用户意图属于以下哪类任务，再按对应停止条件结束；不要把创建任务自动扩展为完整生命周期，也不要将候选快照通过或创建完成冒充生命周期完成。

**默认“创建 Idea”包含整理 `requirements` 并追加 `submit`，不包含
`accept`，也不授权推进后续阶段。** 明确只要草案时不
`submit`；需求信息不足以评审时保存草案并报告待补信息，不提交空模板。CLI
`create-idea`
本身只生成文件，Agent 按任务授权接续校验、提交并同步，不因 CLI 只生成文件而停下来询问“是否提交”。

| 任务                         | 做到哪一步                                                                                                                                        | 停止条件                                                                                                                                                                                        |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 仅创建 Idea 草案             | 就绪检查 → 创建并写入已知材料 → 校验并本地提交 → 同步 `primary` → `check-idea <id> --json`                                                        | 前置检查通过，停在 `requirements` 的 `submit-missing`；报告完整 ID 与下一步，不要求退出 `0`                                                                                                     |
| 提交需求等待评审（默认创建） | 就绪检查 → 创建并写好需求 → 校验并本地提交材料 → 取真实 `requirements` tree → 追加并提交 `submit` → 集中同步 `primary` → `check-idea <id> --json` | 默认 `consensus` 下前置检查通过，`requirements` 为已同步的 `accept-missing`；展示需求等待用户明确接受，不要求退出 `0`（若生效模式已是 `delegated`，仍在需求已提交并同步后停止，不假称等待用户） |
| 推进完整生命周期             | 依次按“标准推进流程”清零首个归属阶段与阻塞                                                                                                        | **仅最新一次 `silvermoon check-idea <id>` 退出码为 `0` 时**才可宣告生命周期完成（自动校验全部 7 阶段已接受并同步 `primary`）；遇外部决策阻塞则报告并等待                                        |

## 授权与责任边界

- **任务级常规 Git 授权**：用户要求创建或推进 Idea，即授权在任务范围内执行差异检查、仅暂存任务相关改动、本地提交、普通推送及按项目既有流程集成（如 PR
  / 既定 family branch）并同步
  `primary`，无需逐次询问。用户明确的只读、不提交或不推送限制优先。
- **严禁越界操作**：保留无关修改，不夹带他人工作；不绕过项目检查、hooks（不用
  `--no-verify`）与分支保护；不执行
  `reset`、`clean`、`force-push`、重写共享历史、删除分支或擅改 `primary`
  配置。目标不明确、集成冲突需裁决或权限不足时，报告阻塞。
- **独立授权边界**：Git 授权**不等于**阶段接受、策略调整或运维授权。`consensus`
  接受、`setCheckpointAcceptance`（须逐项明确授权，提议 `mode: null`
  前须预览清除后实际继承结果）、`upgradeEventSchema`、`resume`、以及生产变更、发布、付费、破坏性操作和工具安装，均须各自取得明确授权。若推送会间接触发未授权发布或生产变更，先取得授权。
- **Check 的验证边界**：Check 只验证事件状态、真实 Git 目录 tree（`revision`
  / 直接
  `upstream`）、接受策略、历史与协议规范及同步状态；**不判断**测试、CI、报告、受测代码、部署或自然语言授权的真实性。`delegated`
  接受前须完成真实评审／测试／部署验证并保留证据；绝不将沉默、一般反馈、演示、未验证结果或 Git 提交推断为接受。
- **不轮询等待**：需要用户接受或外部决策时，报告当前阶段、阻塞、所需决策与恢复条件后停止，不重复轮询未变化的 Check 结果。

## 协作分工

- **主 Agent 协调与把关**：负责巡检 Check 状态、拆解任务、审核证据与接受边界，并向用户沟通进展与待决策事项；子任务声称完成不等于接受或真实验证。
- **按需委派 sub-agent**：可将有明确范围的调研、文档、实现、测试或修复委派给 sub-agent（交代目标 Idea／阶段、可写路径、验收标准与 Git 边界）；简单单步任务（如创建 Idea）可直接完成，无需强行委派。
- **共享状态串行**：避免多个 Agent 同时修改同一文件、追加同一 `events.jsonl`
  或操作共享 Git index／分支；事件追加与共享分支集成由主 Agent 串行协调。

## 前置条件与命令速查

1. **环境与配置**：需 Node.js `>=22.20.0`、Git 及已安装的 `silvermoon`（先查
   `silvermoon --version`；未安装则提示用户，不擅自全局安装）。项目根存在
   `.silvermoon/config.yaml`（`version: 2`、`primaryRepository`、`primaryBranch`，可选
   `preferredLanguage`、`checkpointAcceptance`）。
2. **`pre-commit` hook**：用
   `git rev-parse --path-format=absolute --git-path hooks` 定位 hooks 目录（尊重
   `core.hooksPath` 与 linked
   worktree），经授权写入或前置 fail-closed 片段（保留原有逻辑；非 Windows 赋执行权限）：

```sh
#!/bin/sh
# BEGIN Silvermoon check-changes
silvermoon check-changes --staged || exit $?
# END Silvermoon check-changes
```

3. **就绪与分支硬约束**：运行
   `silvermoon check-project`。检查要求：**当前为洁净 attached
   branch、upstream 指向配置 `primaryRepository` 的 `primaryBranch`、且 `HEAD`
   与观察到的 primary tip 完全相同**（topic branch 与 linked
   worktree 同理；仅推 topic 或跟踪同名远端 topic 不满足门禁）。若未满足，按
   `silvermoon inspect <outputCid> check/instructions/branch.md`
   的指引安全对齐，不绕过项目 PR／分支流程或重置历史。

```sh
silvermoon check-project [--repo <path>] [--state-dir <dir>] [--json]
silvermoon create-idea [<idea-id>] [--repo <path>] [--language <BCP-47>] [--at <iso>] [--state-dir <dir>]
silvermoon list-ideas [--repo <path>] [--json]
silvermoon check-idea <idea-id-or-alias> [--repo <path>] [--state-dir <dir>] [--json]
# <rev> 为 HEAD 或完整 commit ID；--commit 为 --snapshot HEAD 兼容别名；模式互斥
silvermoon check-changes [--worktree|--staged|--snapshot <rev>|--commit] [--allow-delete <id>...] [--repo <path>] [--state-dir <dir>] [--json]
silvermoon inspect <outputCid> [relativePath] [--state-dir <dir>] [--json]
```

- **发现与钻取**：用 `silvermoon list-ideas --json` 只读获取完整
  `id`（不代表 Check 通过，不要求先 Onboarding）。每次检查返回紧凑摘要、`Output CID`
  与精确的 `silvermoon inspect` 命令；需机器结果用 `--json` 或
  `inspect <cid> result.json`，需阶段指引按输出的 `inspect` 路径展开。
- **退出码与诊断分流**：`0` 通过，`1` 检查未通过或运行错误，`2`
  参数错误。`check-idea` 退出 `1`
  仅表示“生命周期未完全通过”，须看首个失败 checkpoint、Problem code 与
  `problems[].context.diagnostic`：
  - **非法／异常状态**（参数、Schema／格式／历史前缀、I/O、引擎、并发或权威不可用错误）：须修复或报告，绝不当作正常等待。
  - **正常未完成**（`submit-missing`、`submit-stale`、`synchronization-pending`
    或 branch 未同步）：按任务范围准备材料、重新提交或完成同步，不反复探测。
  - **接受边界**（`accept-missing` /
    `accept-insufficient-authority`）：仅在前置检查通过且无异常时判断——`consensus`
    下的 `accept-missing` 展示确切 revision 材料并等待用户；`delegated`
    需完成真实评审／验证；`accept-insufficient-authority`
    须按当前策略取得新的合法接受，不靠重试或擅改策略解除。

## 标准推进流程（单阶段通用）

`check-idea` 只校验**已提交的 `HEAD` 与 `primary`
同步状态**，按 7 阶段顺序推进：`requirements` → `research-scope` →
`technical-spec` → `test-scope` → `test-spec` → `implementation` →
`deployment`。归档的 `.silvermoon/ideas` 不会被读取；已 `abandon`
的 Idea 须经授权追加 `resume` 后继续。

每个阶段（含创建 Idea 时的 `requirements`）按以下顺序执行：

1. **编写材料**：在当前归属阶段目录更新主入口文档（前 5 阶段
   `Spec.md`／`Supplemental.md`，后 2 阶段 `Ledger.md`）及支撑文档。
2. **校验并本地提交材料**：运行 `silvermoon check-changes --worktree`
   校验工作区，暂存任务改动并本地提交（若 `pre-commit`
   hook 已校验同一暂存快照，无需手动重复 `--staged`）。此时无需单独推送或运行
   `check-idea`。
3. **读取真实 Git tree ID**：执行
   `git rev-parse HEAD:.silvermoon/i/<id>/<stage>` 获取目录完整真实
   `revision`；同法读取直接前置目录 tree 作为 `upstream`（`requirements` 为
   `null`）。绝不用 commit ID、缩写或手编哈希冒充。
4. **追加并提交 `submit`**：向 `.silvermoon/i/<id>/events.jsonl`
   末尾追加 canonical JCS `submit`
   事件，校验并本地提交。事件在阶段目录之外，不改变该目录 tree；若材料后续再改，须重取元组。
   - 推荐**两次本地提交、一次集中同步批次**（先提交材料取 tree，再提交事件）；这是清晰取证路径而非协议强制分 commit。若某
     `delegated` 阶段已完成真实评审或已取得明确用户接受，也可依次追加 `submit`
     与 `accept` 一并校验提交；需要用户决策时必须停下，绝不提前写 `accept`。
5. **集中同步至 `primary`**：将本批已授权本地提交按项目既有流程（如 PR / family
   branch）集成并同步至 `primary`；所有 hooks 与检查照常执行。
6. **观察与推进**：运行 `silvermoon check-idea <id> --json` 复查最新状态：
   - 达到任务停止条件或遇 `consensus` 等待时停止并报告；
   - 否则在获得有效接受后，向 `events.jsonl` 追加同元组 `accept`
     事件，校验、提交、同步并再次运行 `silvermoon check-idea <id>`，直至退出码为
     `0` 或遇外部决策阻塞。

## 7 阶段交付物与默认接受

每个 Idea 位于 `.silvermoon/i/<id>/`，含 `events.jsonl`
与 7 个平级目录；模板仅作主入口提示，标识符、字段名与目录路径保持原样。

| 阶段目录         | 名词标题   | 默认接受    | 交付物与验收要点                                                                                                                                                                                                   |
| ---------------- | ---------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `requirements`   | 需求规格   | `consensus` | `Spec.md`：背景、目标、范围与非目标、验收标准；对齐“做什么、不做什么、怎样算完成”。                                                                                                                                |
| `research-scope` | 调研范围   | `consensus` | `Spec.md`：**只列待调研关键问题表格**（含「用户关注」勾选列与问题，不写技术风险或结论）；请用户确认并补充关注问题。                                                                                                |
| `technical-spec` | 技术规格   | `consensus` | 拆为两篇：核心设计 `Spec.md`（用户关注问题）与补充设计 `Supplemental.md`（Agent 补充调研的其他必要问题）。                                                                                                         |
| `test-scope`     | 测试范围   | `consensus` | `Spec.md`：以「实现测试（自动化）」与「部署测试（端到端／手工）」为顶层标题，下用 BDD 树形分组，叶子**只列用例名和简短描述**。                                                                                     |
| `test-spec`      | 测试规格   | `delegated` | `Spec.md` 为索引，**每个用例单独建文件**（如 `cases/<case-id>.md`）写明前置条件、步骤与预期结果；默认由 Agent 真实评审后接受。                                                                                     |
| `implementation` | 实现交付物 | `delegated` | `Ledger.md`（台账）：实现改动、增删改测试用例清单及对应 commit、真实通过的本地测试或 CI 事实（不把说明塞进事件体）；验证含该 commit 的测试／CI 通过后方可 `delegate` 接受。                                        |
| `deployment`     | 部署交付物 | `consensus` | `Ledger.md`（台账）：部署版本、环境、自测结果与可核查证据。默认由用户亲手验证后 `user` 接受；经显式授权改为 `delegated` 后，Agent 可在真实验证实际部署并留证后以 `delegate` 接受（不自动授予生产／发布运维权限）。 |

## 事件日志与接受策略速查

CLI 不提供写事件子命令，须以只追加（append-only）方式直接编辑 `events.jsonl`：

- 首行唯一 `created` 由 `create-idea` 生成，严禁改写、删除、重排或截断历史字节。
- 后续事件须为 **canonical JCS UTF-8
  JSON**（严格 UTF-16 键序、无多余空格、单行、单个 LF `\n`
  结尾、无 BOM、`additionalProperties: false`），`at` 为严格毫秒级 UTC
  ISO-8601（`YYYY-MM-DDTHH:mm:ss.sssZ`）。写入后用 `check-changes` 校验。

常用 `submit` / `accept` 单行示例：

```jsonl
{"at":"2026-12-03T10:30:00.000Z","object":"requirements","revision":"<40-or-64-hex-tree-id>","type":"submit","upstream":null}
{"at":"2026-12-03T10:35:00.000Z","authority":"user","object":"requirements","revision":"<40-or-64-hex-tree-id>","type":"accept","upstream":null}
{"at":"2026-12-03T10:40:00.000Z","object":"research-scope","revision":"<40-or-64-hex-tree-id>","type":"submit","upstream":"<requirements-tree-id>"}
```

- **接受策略优先级**：Idea 级覆盖（`setCheckpointAcceptance`）> 项目配置基线（`.silvermoon/config.yaml`
  的 `checkpointAcceptance`，不支持 `null`）> 内置默认。`consensus` 仅认可
  `authority: "user"`，`delegated` 认可 `user` 或
  `delegate`，按日志行序逐事件判定且**不追溯**。
- **扩展参考**：其余事件（`setAlias`、`setLanguage`、`abandon`、`resume`、`setCheckpointAcceptance`、`upgradeEventSchema`）的完整 JCS 示例、字段约束、旧版 v1
  Idea 显式升级协议（D1）与逐事件策略归约细节（D2），按需阅读
  [references/events-and-policy.md](./references/events-and-policy.md)。
