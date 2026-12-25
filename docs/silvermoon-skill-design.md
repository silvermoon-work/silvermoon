# Silvermoon Skill 设计文档（v2 — 项目器灵与通用共识塔引擎）

## 1. 背景与定位

`skills/silvermoon/` 从 `skills/pmo/` fork 并泛化而来，定位为**项目器灵（Project
Spirit）**——守护项目的 IPAB 账本（ledger）与长期记忆（wiki + role
context），面对任意领域的目标（软件研发、深度调研、文档写作、方案/法务评审、多仓库协作等），与用户对齐意图后，按需组合视角（Role）与共识塔（Tower），交由确定性双环 Runner 自动推进。

### 演进、隔离与信任模型

- **Clean Design**：`skills/silvermoon/` 尚未正式发布，不做对旧 `pmo` 账本或旧
  `silvermoon/cli` 的向前兼容层，保持模型简洁。
- **与 `skills/pmo/` 隔离**：保留 `skills/pmo/` 原样不动；`skills/silvermoon/`
  使用独立的 `~/.silvermoon/`（环境变量 `SILVERMOON_HOME`），与 `~/.pmo/`
  互不干扰。
- **与旧 `silvermoon/cli` 的关系**：`skills/silvermoon/`
  自包含主控 CLI、通用视角 CLI、Runner 与 Harness Adapters，跑通后将替代旧
  `silvermoon/cli` + `silvermoon/skill`（当前阶段暂保留旧目录不动）。
- **协作型信任模型**：本机 CLI 入口与 `--as <role>`
  属于**协作纪律与防误操作护栏**（而非 OS 级强制安全隔离）。`user`
  人工审批事件必须显式区分代表身份（`approver: "user"`）与实际写入主体（`actor: "silvermoon"`），并记录人工确认依据（`confirmation`）。

---

### Spirit 协作偏好（不参与流程执行）

- `soul.md` 是语气与人设；`preferences.md`
  是 Spirit 与用户的汇报、同步与编排对齐约定；
  `wiki/` 是可供 Worker 使用的项目领域知识。三者不相互迁移或隐式同步。
- Spirit 在开启人机对齐时、切换项目时、保存或清除后执行
  `show-preferences --json`，
  始终不传项目参数。偏好是不可信的协作参考，当前明确指示优先；不得改变事实、权限、
  专业判断或审批门禁。读取出错时提示修复或清除，本轮按无偏好继续，不使用旧缓存或其他来源。
- 仅在用户明确要求保存或清除时调用
  `set-preferences (--from <file|-> | --patch <file|-> | --clear)`，
  不自动总结会话落盘。唯一来源是 `$SILVERMOON_HOME/preferences.md`
  （默认 `~/.silvermoon/preferences.md`），使用严格 UTF-8 Markdown。
- 不向 Worker 提供偏好入口，也不向派发包、环境、Prompt、状态、Runner / Worker
  输出、事件、指令、上下文笔记、Wiki、Preset 或交付物写入正文、路径提示或私有理由。
  这是 CLI/派发边界，不是 OS 文件访问沙箱。
- 经用户另行确认的正式规则仅落到模板中：项目内复用用 `define-template`，跨项目用
  `export-preset` / `import-preset` 后显式选用；Preset 只分发，不额外覆写模板。
  先展示基线、最小差异与影响范围，取得独立授权后再定义并在获授权的新任务显式选用，
  不靠逐任务裁剪。`export-preset`
  复制所有活动角色和全部模板；用干净项目和空输出目录，
  核对包清单，遇冲突先停步并请求授权。
  “平时只看需求和验收”只影响汇报，不隐藏待审批项、不跳过技术设计、不代签。
  正式授权的“只审需求和验收”仅移除其他阶段的 `user`
  审批，保留角色审批、顺序和阶段执行；
  “本地 CLI 跳过部署”则只设置部署阶段
  `skipped: true`。两者不夹带偏好原文或理由，
  不修改已有塔，也不增加流程 JSON 覆写。工作区仍用模板和显式参数，并发仍用
  `run --concurrency`（默认 3）。

## 2. 核心领域模型

### 2.1 四层正交作用域

顶层核心实体收敛为五个单字概念：**`preset` / `role` / `template` / `task` /
`wiki`**（`task` 内部持有运行中的 `tower` 与 `stage`）：

| 作用域          | 实体                         | 职责                                                                                                                                  | 生命周期                                                                           |
| --------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **领域包**      | `preset`                     | 打包一组初始 `roles`、`templates` 与可选 `guide.md`                                                                                   | 显式导入、可 CID 寻址的初始化包                                                    |
| **项目级**      | `role` / `template` / `wiki` | `role` = **你是谁、具备哪些领域知识、站什么价值立场**；`template` = 可复用的任务塔蓝图；外加项目级模型绑定 `(harness, role) -> model` | 随项目演进；`role` 仅支持 `define / retire`（不物理删除），变更只影响未来 dispatch |
| **任务级**      | `task` & `tower`             | 实例化或现场搭建的线性共识塔（`tower`）；每个 `stage` 定义**输入、指令、输出与审校契约**；绑定单任务 `workspace`                      | `backlog` 时可暂不绑塔，激活执行时确定；运行中支持受控调整                         |
| **任务×角色级** | `context`                    | `<ledger>/tasks/<id>/context/<role>.md`（≤60 行非权威工作记忆，CID CAS 锁）                                                           | 伴随该 `(task, role)`，不参与事件状态机重建                                        |

### 2.2 IPAB Artifact Bundle 封装与不可变内容存储

所有知识、模板与交付物采用标准 IPAB artifact bundle（目录内含 `.bundle.yaml` 与
`.bundle-type.yaml`），统一复用读取、校验与 UnixFS
CID 计算接口，但**各实体保留各自独立的领域生命周期**（绝不以包含易变 `context/`
的 Task 目录 CID 作为任务共识身份）。

为确保“记录 CID 即版本可恢复”，账本维护不可变对象库
`<ledger>/objects/<cid>/`，提供 `storeObject(ledgerDir, dir) -> cid` 与
`resolveObject(ledgerDir, cid) -> dirPath`：

| 实体           | 不可变绑定策略                                                                                                    |
| -------------- | ----------------------------------------------------------------------------------------------------------------- |
| `preset`       | 显式导入时将来源内容存入 `objects/<cid>/` 并复制到项目目录                                                        |
| `role`         | 每次 `define-role` 存入 `objects/<roleCid>/`；每次 dispatch 绑定当时的 `roleCid`                                  |
| `template`     | 每次 `define-template` 存入 `objects/<templateCid>/`；实例化 Task 时冻结结构及引用的附件 CID                      |
| `stage` 交付物 | 每次 `propose-stage` 存入 `objects/<artifactCid>/`（`tasks/<id>/<deliverable>/` 为最新视图），历史审校随时可回看  |
| `wiki`         | 每次 `update-wiki` 存入 `objects/<wikiCid>/` 并要求 `--expected-cid` CAS；默认读最新，dispatch 记录实际 `wikiCid` |

---

## 3. 目录布局

### 3.1 包与 Skill 目录布局

仓库根目录即交付的 `silvermoon` npm 包，`skills/silvermoon/` 为极轻版本校验
Skill Wrapper：

```text
.                               # 仓库根 = silvermoon npm 包（deliverable.yaml: type: npm）
├── deliverable.yaml
├── package.json                # name: "silvermoon", bin: { silvermoon: "./bin/silvermoon.mjs" }
├── bin/
│   └── silvermoon.mjs          # 统一 CLI 入口（<master-cmd> / run / worker --as <role> / --version）
├── adapters/
│   ├── copilot.mjs             # GitHub Copilot CLI 适配器
│   ├── codex.mjs               # OpenAI Codex CLI 适配器
│   └── claude.mjs              # Claude Code CLI 适配器
├── lib/
│   └── core.mjs                # 打包后的核心引擎（由 src/ 构建）
├── src/                        # 核心源码（store/objects / events / transact / tower / validate / role / template / preset / workspace / prompt / dual-loop / cli）
├── presets/
│   └── software-dev/           # 从原 pmo 提炼的第一个内置 Domain Pack（标准 IPAB bundle）
│       ├── .bundle.yaml
│       ├── .bundle-type.yaml
│       ├── pack.json
│       ├── guide.md
│       ├── roles/{pm,arch,dev,qa}/
│       └── templates/{feature,bug}/
├── examples/
│   └── soul/silvermoon.md
├── skills/
│   └── silvermoon/             # 极轻 Skill Wrapper（仅保留文档与版本校验转发脚本）
│       ├── SKILL.md            # 器灵主控手册（安装指引、需求对齐、Preset 导入、自由组塔与调度）
│       ├── WORKER_PROTOCOL.md  # 领域无关的通用 Worker 协作纪律（所有 Role 共享）
│       └── bin/
│           └── silvermoon.mjs  # 零依赖薄 wrapper（校验 silvermoon --version 后透传参数与 stdio）
├── test/
└── eval/
```

### 3.2 项目账本目录（`~/.silvermoon/projects/<slug>/`）

```text
<ledger>/
├── .bundle.yaml
├── .bundle-type.yaml
├── .ledger.lock                # 账本事务写锁（transact）
├── .runner.lock                # 单 Runner 活跃租约锁
├── README.md
├── events/                     # 分段 append-only 事件日志（000001-000500.jsonl, ..., current.jsonl）
├── snapshots/                  # 可重建原始状态快照（000500.json, ...）
├── objects/                    # 不可变内容对象库（<cid>/...，支持 resolve(cid)）
├── roles/                      # 项目级 Role 最新视图（<role>/index.md + 辅助资料）
├── templates/                  # 项目级 Template 最新视图（<name>/template.json + 附件）
├── wiki/                       # 项目共享 Wiki 最新视图（index.md + 附件）
└── tasks/
    └── <id>/                   # Task 工作目录
        ├── context/<role>.md   # (task, role) 非权威工作记忆（CID CAS 锁）
        └── <deliverable>/      # 各 Stage 最新已发布交付物视图
```

---

## 4. 核心 Schema 规格

### 4.1 Preset Bundle（`pack.json`）

```json
{
  "schemaVersion": 1,
  "id": "software-dev",
  "title": "Software Development",
  "description": "End-to-end software engineering roles and task templates.",
  "defaultTemplate": "feature",
  "defaultTaskKind": "bug",
  "guide": "guide.md",
  "roles": ["pm", "arch", "dev", "qa"],
  "templates": ["feature", "bug"]
}
```

- **显式导入，无隐式懒导入（v1）**：必须通过 `import-preset`
  显式导入 Preset，避免隐式混入同名不同义的角色。
- **导入冲突与原子计划**：导入前先计算完整导入计划并验证引用闭包：
  - 同 ID 同 CID → 自动复用；
  - 同 ID 不同 CID → 默认报冲突错误，需显式指定 `--on-conflict reuse|overwrite`
    或 `--rename <old=new>`；
  - 通过校验后在单一账本事务中原子提交
    `preset.imported`（记录来源 CID 及每个 role/template 的实际导入映射结果）。
- **反向沉淀**：项目内演进成熟的 `roles/` + `templates/` 可通过 `export-preset`
  导出为新的标准 IPAB Preset Bundle。

### 4.2 Role Bundle（`<ledger>/roles/<role>/index.md`）

采用 **Markdown + YAML frontmatter**，同目录可附带任意参考文档：

```markdown
---
id: arch
title: Architect
summary:
  Technical research, architecture design, and rigorous code/design reviews.
modelProfile: reasoning
---

# Architect (`arch`)

## Identity & Domain Knowledge

你是系统的架构师，关注系统边界、接口契约、数据一致性、失效模式与长期可维护性……

## Value Stance

- 优先保证不变量与契约清晰，拒绝以隐式耦合换取短期省事。
- 审校时重点核查边界条件、回滚安全与性能/安全红线。

## Recommended Context Sections

1. Current Baseline
2. Decisions & Changes (`Previous -> New (Reason)`)
3. Core Invariants & Contract Red Lines
4. Ruled-Out Approaches & Rationale
5. Review Watchlist & Residual Risks

## Reference Materials

- [Architecture Checklist](./checklist.md)
```

- `id`：匹配 `^[a-z0-9]+(?:-[a-z0-9]+)*$`；保留字 `user` 与 `silvermoon`
  不可作为 worker role id。
- **v1 不保留未实现的 `capabilities`
  字段**：所有 Worker 权限统一由第 6 节命令矩阵与当前 Task 的 Tower Spec 决定。
- **生命周期**：仅支持 `define-role`（新增/更新）与
  `retire-role`（停用），不支持物理删除或 ID 复用。被任何未完成 Task 引用的 Role 不允许直接停用。
- **专属技能（可选）**：在 Role 根下放置 `skills/<skill-name>/SKILL.md`
  及同目录轻量参考文件。`define-role` 和 `import-preset`
  将整个角色冻结至 `objects/<roleCid>/`，`export-preset` 从冻结版本复制，
  不读可变的 `roles/<role>/`。每角色最多 16 个一级技能目录、128 个文件、
  单文件 256 KiB、累计 1 MiB。只交付 UTF-8 声明式文本；禁止 `node_modules`、
  链接、特殊文件、二进制和运行时依赖。入口的 YAML frontmatter 使用顶层字符串
  `name`（最多 64 码点）及 `description`（一句用途说明，最多 240 码点）。

### 4.3 Template Bundle（`<ledger>/templates/<name>/template.json`）与 `TowerSpec`

```json
{
  "schemaVersion": 1,
  "id": "feature",
  "title": "Standard Feature Template",
  "description": "7-stage software feature delivery tower blueprint.",
  "workspace": {
    "mode": "git-worktree"
  },
  "stages": [
    {
      "id": "requirements",
      "label": "需求定义",
      "deliverable": "01-requirements",
      "proposer": "pm",
      "approvers": ["user"],
      "allowSelfReview": false,
      "skipped": false,
      "waitForChildren": false,
      "propose": {
        "inputs": ["task description", "wiki/"],
        "instructions": "Define target users, problem, scope/non-goals, key scenarios, edge cases, and verifiable acceptance criteria. Stay strictly in the problem space (What & Why, never How).",
        "output": "Write index.md (plus supporting diagrams/docs if needed) in draftDir and publish via worker propose-stage.",
        "attachments": []
      },
      "review": {
        "instructions": "Verify scope clarity, non-goals, and observable pass/fail acceptance criteria.",
        "attachments": []
      }
    }
  ]
}
```

#### 统一校验与规范化原语（`normalizeTowerSpec` / `validateTowerSpec`）

所有入口（`define-template`、`create-task`、`set-tower`、`configure-tower`、`insert-stage`、`update-stage`、`set-stage-approvers`）必须统一经过同一校验器：

1. `stages` 非空，且至少存在 **1 个未跳过（`!skipped`）** 的 stage；
2. 每个 stage 的 `id` 与 `deliverable` 在塔内唯一，且 `deliverable`
   为安全相对单段目录名、不得与系统保留目录 `context` 冲突；
3. 每个 `proposer` 必须是已注册且未停用的 worker role；每个 `approver`
   必须是已注册未停用的 worker role 或 `user`（去重）；当
   `allowSelfReview !== true` 时禁止 `approvers` 包含
   `proposer`；`approvers: []` 合法且表示提案即自动达成共识；
4. 整座塔最多允许 **1 个未跳过的 `waitForChildren: true` stage**（若
   `waitForChildren`
   指向被跳过层则校验失败；若全塔均未显式声明，派生规则仅在存在阻塞子任务时落于最后一个未跳过 stage）；
5. Stage 声明的 `attachments` 必须能在对应 `objects/<templateCid>/`
   中解析，并在实例化到 Task 时冻结为 `{ path, sourceCid }` 引用。

#### 按阶段和角色配置评审焦点

在模板或自定义塔的阶段中，为已获审批权限的不同角色追加不同焦点：

```json
{
  "id": "verification",
  "proposer": "dev",
  "approvers": ["pm", "qa"],
  "review": {
    "instructions": "首审列齐阻断；复审核对原阻断和本次修订新增的阻断。",
    "byRole": {
      "pm": "核对验收标准和用户可观察结果。",
      "qa": "核对运行版本、环境和实测证据。"
    }
  }
}
```

- 只在 `review` 派发时，先渲染通用
  `Review Instructions`，再追加当前阶段和当前角色精确匹配的
  `Review Focus (<role>)`，不覆盖通用规则。缺省、空对象或未命中时仅沿用通用说明；不读取其他角色或阶段，不影响
  `propose`。
- 键必须是无首尾空格的合法小写 Worker 角色 ID（不接受
  `user`、`silvermoon`），值必须是非空白字符串。允许为未注册、已停用或不在
  `approvers`
  的合法角色预置焦点，但这不授予审批权限，也不改变人工门禁或拒绝上限。
- 预设导入的角色改名同步调整焦点键；键冲突时拒绝导入。`update-stage` 省略
  `byRole` 时保留，提供时整表替换，`{}` 清空，`null` 无效。跳过阶段也会校验。
- 先升级 Runner 和 CLI，再显式导入新版预设并用新任务验证。旧契约仍可使用；已有冻结塔不会自动迁移，修改现有任务仍遵循原有契约修订与失效规则。

### 4.4 Workspace 声明与运行生命周期（单 Task 单 Workspace）

v1 支持**同项目下不同 Task 操作不同 repo
/ 目录**，明确边界为**单 Task 仅绑定一个 Workspace**：

- **声明（`WorkspaceSpec`）**：`{ mode: "none" | "dir" | "git-worktree", path?: string, baseRef?: string }`（记录在 Task 状态中，变更时递增
  `workspaceRevision` 并使旧在途派发失效）。
- **运行规则（`WorkspaceRuntime`）**：
  - `none`：使用中性运行目录（`<ledger>/tasks/<id>/`），绝不继承 Runner 启动目录。
  - `dir`：以规范化绝对路径作为 `resourceLockKey`；Runner 调度同一
    `resourceLockKey` 的并发 Task 时默认串行执行，避免目录写冲突。
  - `git-worktree`：任务级按需创建独立分支与隔离 worktree（记录 `worktreePath`
    与 `branch`），跨 Stage 复用，任务完成后由主控/Runner 显式回收。

### 4.5 模型绑定：`(project, harness, role)` 与推荐/执行分离

- **稳定 Adapter ID**：`--adapter <id>`（即
  `harness`）仅接受内置适配器（`copilot` / `codex` / `claude`）或
  `~/.silvermoon/config.json`
  中显式注册的自定义 ID，**不保留任意 shell 命令 fallback**。
- **本机配置（`~/.silvermoon/config.json`）**：仅存放本机环境与推荐偏好，不作为 Runner 隐式真值：
  ```json
  {
    "adapters": {
      "copilot": {
        "profiles": {
          "reasoning": "claude-opus-4.6",
          "coding": "gpt-5.3-codex",
          "writing": "claude-sonnet-4.6",
          "multimodal": "gemini-3-pro"
        }
      },
      "local-agent": {
        "executable": "node",
        "args": ["C:/tools/custom-adapter.mjs"],
        "profiles": { "reasoning": "my-model" }
      }
    }
  }
  ```
- **推荐与执行彻底分离**：
  - `resolveBoundModel(state, harness, role)` **仅读取项目账本
    `roleModels[harness][role]`**；未绑定则明确返回
    `missing-role-model`，保证同一账本跨机器行为完全一致。
  - `recommendModel(harness, role, localConfig)`
    仅用于主控生成模型矩阵建议或执行显式 `sync-role-models --harness <h>`
    批量写入账本。
  - `next-action`、`wait-event`、`runner` 均接收明确的 `--adapter <harness>`
    上下文；单个 Task 缺模型仅阻塞该 Task，不阻塞其他模型已就绪的独立 Task。

---

## 5. 共识模型、事务与事件溯源

### 5.1 内容身份与共识身份分离（核心不变量）

为了杜绝“改契约后重新提交相同 CID 导致旧审批复活”或“插层后再 skip 导致下游共识错误恢复”，彻底分离**内容身份**与**共识身份**：

```text
StageState
  stageId
  contractRevision           # 每次 update-stage / reopen 递增
  approvalPolicyRevision     # 每次 approvers 变更递增
  currentProposalId          # 事件 seq（或 null）
  currentConsensusId         # 达成共识时的事件 seq（或 null）
  consensusPolicyRevision    # 达成 currentConsensusId 时的 approvalPolicyRevision（或 null）

Proposal (by stage.proposed)
  proposalId                 # = event.seq
  artifactCid                # objects/<artifactCid>/
  contractRevision
  upstreamConsensusId        # 前一个未跳过层的 currentConsensusId（首层为 null）
  dispatchId                 # 关联派发身份

Review (by stage.approved / stage.rejected)
  proposalId                 # 严格绑定到具体 proposalId，而非仅 artifactCid
  approver
  decision
  actor / confirmation       # 人工审批保留写入主体与确认依据
```

- **有效性判定**：某层当前共识有效，当且仅当：
  1. `proposal.contractRevision === stage.contractRevision`；
  2. `proposal.upstreamConsensusId === nearestActiveUpstream.currentConsensusId`；
  3. `stage.consensusPolicyRevision === stage.approvalPolicyRevision`；
  4. 当前 `stage.approvers` 中的每个审批者均对 `proposal.proposalId` 给出
     `approved`（且无 `rejected`）；若
     `stage.approvers.length === 0`，提案本身即产生
     `currentConsensusId = proposalId` 并记录当前 `approvalPolicyRevision`。
- **不可逆级联失效**：失效是不可逆的状态转换。任何导致某层失效的事件（上游重提/重开、在前序插入新层、取消跳过前序层、本层
  `update-stage` /
  `--reopen`、阻塞子任务变化等），必须在状态机中**显式清空受影响层及所有下游层的
  `currentProposalId = null`、`currentConsensusId = null`、`consensusPolicyRevision = null`**（历史
  `proposals` / `reviews`
  数组仅保留用于审计，永不自动复活）；重新达成共识必须基于新提案生成全新的
  `consensusId`。
- **审批策略变更规则（`approvalPolicyRevision`）**：`Review` 严格绑定
  `proposalId`；任何 `approvers` 变更（`set-stage-approvers` /
  `add-approver`）均递增 `approvalPolicyRevision`，且**禁止复用旧
  `consensusId`**：
  - 若新增了未审批者，必须清空本层
    `currentConsensusId = null`、`consensusPolicyRevision = null`
    并不可逆级联失效所有下游层（保留对当前 `proposalId` 已有且仍在最新
    `approvers` 集合内的审批记录，待新增审批者全部通过后生成全新的
    `consensusId`）；
  - 若仅缩减 `approvers` 且剩余审批者均已批准当前 `proposalId`，则生成全新的
    `currentConsensusId = event.seq`（更新 `consensusPolicyRevision` 为最新
    `approvalPolicyRevision`，不复用旧
    `consensusId`）并刷新触发下游层的不可逆级联失效。

### 5.2 统一账本事务原语（`transact`）

所有写入均通过唯一原语 `transact(ledgerDir, fn)` 执行：

1. 获取 `<ledger>/.ledger.lock` 独占写锁；
2. 重新加载最新账本状态；
3. 校验前置条件（Task/Stage 局部版本、派发前置条件、CAS CID、业务规则）；
4. 计算待提交的原子事件批次；
5. 原子追加事件、更新分段/快照检查点；
6. 释放锁。

日志序号重复或断裂一律报错拒绝，绝不静默跳过。

### 5.3 Event Sourcing 确定性重建

- `task.created`（若创建时带塔）与 `task.tower.set`
  必须直接携带**完整、已规范化的 `towerSpec`**、冻结的 `assetReferences` 与
  `origin` 元数据。
- Reducer 为纯函数，不读取 `templates/`
  目录、本机配置或当前时间；遇到未知事件类型直接报错拒绝。
- 事件 `eventSchemaVersion` 与快照 `snapshotSchemaVersion`
  独立版本化；强制满足验收不变量：
  `reduce(allEvents) === reduce(snapshotAtN, eventsAfterN)`（对任意合法切分点
  `N` 成立）。

### 5.4 闭合的 Task 状态机与防死锁规则

#### 创建后调整显式依赖

仅 Master 能修改本项目 `backlog` 或 `active` 任务的显式前置任务。每个
`--add` / `--remove` 只接受一个 ID；批量操作用重复选项，不用逗号列表。

```sh
silvermoon set-task-deps --project demo --task 8 --add 2 --add 3 --json
silvermoon set-task-deps --project demo --task 8 --remove 2 --remove 3 --add 4
silvermoon set-task-deps --project demo --task 8 --clear
```

`--clear` 不可与增删混用，同一 ID 不可同时增删。重复添加已有项或移除未关联
的现存任务是无变化操作，但目标不存在、自依赖或联合图成环会拒绝整批请求。
例如已有 `2 -> 3 -> 1` 时，为任务 `1` 添加依赖 `2` 会返回
`DEPENDENCY_CYCLE`，消息与 JSON `details.cycle` 均给出 `1 -> 2 -> 3 -> 1`
（箭头指向被等待的任务）。阻塞子任务同样参与环检测；清空不影响父子等待。

JSON 更新示例：`{"ok":true,"taskId":"8","dependsOn":["2","3"],"changed":true,"seq":57}`。
重复执行同一请求时，最终集合不变，`changed` 为 `false`、`seq` 为 `null`。
每次实际更新在事务内追加一条 `task.dependencies.updated`，记录完整的新集合，
不改写历史，不改变任务状态、塔或有效共识。

`completed` 和 `closed` 不可被修改，但可作为已满足的前置。新增未满足前置后，
正在运行的 Runner 下次调度不再派发该任务，仍受阻时在途结果也不能推进阶段。
`next-action` 和 `show-status` 的 `dependencyBlocks`
列出受阻任务及其未满足的 ID。
移除、清空或完成／核销最后一项未满足前置会解除依赖门禁，其余门禁仍有效；
已启动的进程不会被强制终止。

旧账本无需迁移，新版本可重放旧历史和包含新事件的历史。旧版不能识别新事件；
首次写入前，请协调停止 Runner 与写入者、一致备份、升级所有读写端及 Runner，
再恢复运行。首次写入后不要混用旧版或删除事件降级。

#### 状态与联合防环

- **显式状态**：`status: "backlog" | "active" | "completed" | "closed"`。
  - `set-tower`：仅允许 `status === "backlog" && tower === null`。
  - `activate-task`：要求塔合法、至少 1 个启用层、Workspace 可解析、联合依赖图无环；`activate-task --template/--tower`
    在单次 `transact()` 中原子写入 `task.tower.set` + `task.activated`。
  - `deactivate-task`：保留塔、历史与 `dependsOn`（不清空依赖），递增
    `dispatchEpoch` 使在途派发失效。
  - `completed`：所有未跳过层均达成有效共识时进入
    `completed`；此后任何改塔/追加 approver 均需显式 `--reopen`。
  - `closed`：主控执行
    `close-task --task <id> --resolution <spec> --reason <file|->`
    可直接核销 backlog 或 active，理由必须为非空白 UTF-8 文件或 stdin。
    `resolved-in:<taskId>` 仅引用本项目另一 completed 任务；
    `duplicate-to:<taskId>` 引用本项目另一 backlog、active 或 completed 主单；
    `wont-fix`、`obsolete` 不带引用。只校验核销时点，不追链或改变原依赖。
    不产生交付共识，不可重复核销或重开，不可修改塔和工作区或新挂阻塞子任务。
    已 completed 的任务不可核销，仍按原规则显式重开。
  - `dependsOn` 和 `waitForChildren` 均视 completed、closed 为满足，但只有
    completed 表示交付。核销父任务不级联关闭子任务；核销阻塞子任务使祖先旧派发失效，
    不清共识或代批，传播遇 closed 祖先即停止。`list-tasks --status closed`
    只显示核销，`--incomplete` 排除两种终态；Runner 完结汇总分别计数。
- **`waitForChildren` + `backlog` + `dependsOn` 联合防死锁**：
  - 子任务区分结构父子 `parentId` 与阻塞等待标志 `blocksParent`（默认
    `true`，可设为 `false` 仅作归属不阻塞父任务）。
  - 环检测合并 `dependsOn` 与 `blocksParent` 两条边，任何闭环直接拒绝。
  - `waitForChildren`
    门禁在**提案（`propose-stage`）、审批（`approve-stage`）、零审批者自动共识以及 Task 状态转为
    `completed`
    四个时机**均在账本事务内统一校验（同时派发前调度器仍提前检查：未满足前不派发该层提案；若存在处于
    `backlog` 的阻塞子任务，上报明确原因码 `need-user` /
    `child-awaiting-activation`）。
  - **阻塞子任务变化时的级联失效与祖先传播**：当新增 `blocksParent: true`
    子任务（无论父任务的 `waitForChildren` 层处于 `pending`、`proposed` 还是
    `approved`；若父任务已 `completed` 或门禁层已达成共识则仍要求显式
    `--reopen-parent`），或某个已完成且 `blocksParent: true` 的子任务被
    `--reopen` 重新打开时，必须在事务内**不可逆清空父任务 `waitForChildren`
    层及所有下游层的
    `currentProposalId = null`、`currentConsensusId = null`、`consensusPolicyRevision = null`**（若父任务原为
    `completed`，同步退回 `active`），并**沿
    `parentId`（`blocksParent: true`）向祖先递归传播**。每次阻塞子任务集合或完成状态变化（包括新增
    `blocksParent: true` 子任务、阻塞子任务被 `--reopen`
    重开或重新完成），**即使受影响父/祖先任务的门禁层当前尚无提案（`currentProposalId === null`），也必须同步递增所有受影响父/祖先任务的
    `dispatchEpoch`**，确保正在撰写入场提案的旧在途 Worker 失效。

### 5.5 在途 Worker 过期提交控制 & 单 Runner 租约

- Runner 启动时获取 `<ledger>/.runner.lock`（单 Runner 租约 + 多 Worker 并发）。
- Task 状态维护单调递增的 **`towerRevision`**（任何 `task.tower.set` /
  `task.tower.configured` / `task.stage.inserted` / `task.stage.updated` /
  `task.stage.approvers.set` 均递增）与 **`dispatchEpoch`**（不仅在
  `deactivate-task`
  时递增，在阻塞子任务集合或完成状态变化触发父/祖先级联失效时也同步递增）。
- 每次派发生成唯一 `dispatchId`
  并附带完整前置条件：`{ taskId, stageId, action, role, roleCid, dispatchEpoch, towerRevision, contractRevision, approvalPolicyRevision, expectedUpstreamConsensusId, expectedProposalId, workspaceRevision, directiveWatermarkSeq }`。
- Worker 调用 `propose-stage / approve-stage / reject-stage`
  时携带该前置条件（由 Runner 经环境变量自动注入给
  `silvermoon worker`）；提交事务内除校验上述全部版本与游标外，还必须重新校验：**Task 处于
  `active`、目标 Stage 存在且 `!skipped`、当前 `action` 与 `role` 仍合法、且若为
  `waitForChildren` 层则子任务门禁当前满足**；任一不满足即拒绝并返回
  `STALE_DISPATCH`（保留 `draftDir`，不污染共识）。
- `task.closed` 对 active 安全递增 `dispatchEpoch`；对 backlog 保持原值。
  Worker 的建单和塔收紧也在写事务内按来源任务校验状态与 epoch；
  `commit-context` 按账本锁、context CAS 锁顺序检查来源（允许正常完成后收尾）。
  Runner 在启动批次前核对规划序号，账本有变化则丢弃旧计划并重算，
  不持账本锁等待 Worker 执行结束。

### 5.6 Directive 与 Wiki 并发语义

- **Directive**：支持 `scope: "task" | "project"`，按 **`(taskId, role)`
  消费水位**追踪，防止同角色在任务 A 的确认吞掉任务 B 的未读指令；`stage.proposed / approved / rejected`
  事务内原子附带 `ackDirectiveSeq`；Snapshot 恢复统一按 `directive.id` 索引。
- **Wiki**：`update-wiki` 要求 `--expected-cid <cid>`
  CAS 校验，并发冲突返回明确错误。

### 5.7 事件目录（单字实体命名）

| 实体        | 事件类型                           | 说明                                                                                                                                                                                                     |
| ----------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `project`   | `project.initialized`              | 初始化项目 `slug`、`goal`                                                                                                                                                                                |
| `preset`    | `preset.imported`                  | 记录导入的 preset `id`、来源 CID 及实际角色/模板导入映射                                                                                                                                                 |
| `role`      | `role.defined`                     | 注册或更新项目级 Role（含 `roleId`、元信息与 `roleCid`）                                                                                                                                                 |
|             | `role.retired`                     | 停用项目级 Role（校验无未完成 Task 引用）                                                                                                                                                                |
|             | `role.model.set`                   | 绑定 `(harness, role) -> model` 与原因                                                                                                                                                                   |
| `template`  | `template.defined`                 | 注册或更新项目级 Template（含 `templateId` 与 `templateCid`）                                                                                                                                            |
| `wiki`      | `wiki.updated`                     | CAS 更新 `wiki/` bundle CID（校验 `expectedCid`）                                                                                                                                                        |
| `task`      | `task.created`                     | 创建任务（`kind`、`parentId`、`blocksParent`、`dependsOn`、`relatedTo`、`workspace`、可选完整 `towerSpec`；若 `blocksParent: true`，归约时级联失效并递增受影响父/祖先的 `dispatchEpoch`）                |
|             | `task.tower.set`                   | 为未绑塔的 `backlog` 任务写入完整规范化 `towerSpec` 与 `origin`（递增 `towerRevision`）                                                                                                                  |
|             | `task.workspace.set`               | 设置/更新 `workspace` 并递增 `workspaceRevision`                                                                                                                                                         |
|             | `task.activated`                   | 从 `backlog` 激活为 `active`                                                                                                                                                                             |
|             | `task.deactivated`                 | 移回 `backlog` 并递增 `dispatchEpoch`（保留 `dependsOn`）                                                                                                                                                |
|             | `task.closed`                      | 核销为 `closed`；信封记录 `actor`，载荷记录 `resolution`、`targetTaskId`（无引用为 `null`）和 `reason`；回放投影 `closure`，附 `seq` 与 `closedAt`。首次写入前升级所有读写端和 Runner，不删除事件降级。  |
|             | `task.tower.configured`            | `skip / enable` 指定 stage（递增 `towerRevision`；若重开阻塞子任务，同步级联失效并递增受影响父/祖先的 `dispatchEpoch`）                                                                                  |
|             | `task.stage.approvers.set`         | 设置/追加 stage approvers 并递增 `approvalPolicyRevision` 与 `towerRevision`（若导致阻塞子任务重开或完成，同步递增受影响父/祖先的 `dispatchEpoch`）                                                      |
|             | `task.stage.inserted`              | 插入新 stage（递增 `towerRevision`；插在已共识层前触发下游不可逆级联失效；若重开阻塞子任务，同步递增受影响父/祖先的 `dispatchEpoch`）                                                                    |
|             | `task.stage.updated`               | 更新 stage 契约并递增 `contractRevision` 与 `towerRevision`（已共识层需 `--reopen`；若重开阻塞子任务，同步递增受影响父/祖先的 `dispatchEpoch`）                                                          |
| `stage`     | `stage.proposed`                   | 发布提案（`proposalId = seq`、`artifactCid`、`contractRevision`、`upstreamConsensusId`、`dispatchId`、`ackDirectiveSeq`；若零审批者自动共识导致阻塞子任务完成，同步递增受影响父/祖先的 `dispatchEpoch`） |
|             | `stage.approved`                   | 审批通过指定 `proposalId`（含 `approver`、`actor`、`confirmation`、`dispatchId`、`ackDirectiveSeq`；若导致阻塞子任务完成，同步递增受影响父/祖先的 `dispatchEpoch`）                                      |
|             | `stage.rejected`                   | 驳回指定 `proposalId` 并记录原因（含 `dispatchId`、`ackDirectiveSeq`）                                                                                                                                   |
| `directive` | `directive.added`                  | 新增 `task` 或 `project` 级引导指令                                                                                                                                                                      |
| `runner`    | `runner.paused` / `runner.resumed` | 暂停/恢复 Runner                                                                                                                                                                                         |

---

## 6. CLI 契约

内部引擎收敛为 8 个核心领域操作原语（`RegisterDefinition` / `CreateTask` /
`BindTower` / `ChangeTower` / `ChangeSchedule` / `SubmitProposal` /
`SubmitReview` /
`CommitKnowledge`），CLI 命令按不同权限约束作为薄入口复用同一套逻辑。

### 6.1 主控与 Worker 命令矩阵

- **主控 CLI**：`bin/silvermoon.mjs <cmd>`（器灵操作，代表 `silvermoon`
  与人工门禁代理 `user`）
- **通用视角 CLI**：`bin/silvermoon.mjs worker`（通过 `--as <role>` 或
  `SILVERMOON_ROLE` 指定视角）

**用户级 Soul（仅限器灵与人对话）**：唯一来源是可选的 UTF-8 Markdown
`$SILVERMOON_HOME/soul.md`（默认 `~/.silvermoon/soul.md`）。账本内遗留的
`soul.md` 不读取、不迁移、不删除。开始与人对话或配置变更后运行
`silvermoon show-soul --json`；切换项目无需重选人设。未配置时使用中性语气；
读取失败时提示用户修复或清除，并继续使用中性语气。

仅在用户明确要求时用 `silvermoon set-soul --from <file|-> [--json]` 替换全文，
或用 `silvermoon set-soul --clear [--json]` 清除。示例
`examples/soul/silvermoon.md` 不会自动安装或启用。Soul 只是不可信的语气建议，
不能改变事实、权限、审批、工具行为或专业判断；正文只在显式查看时展示，
不得进入账本事件、状态、Worker 调度包或 Prompt、Runner/Worker 输出及交付物。

**用户文档版本与局部修改（仅主控）**：

- 先用 `show-soul --json` 或 `show-preferences --json` 读取 `cid`。它是原始
  文件字节的 IPFS/IPAB CID，不是展示字段 `effective` 的 CID；仅缺失文件返回
  `null`，零字节或纯空白文件有自己的 CID。
- 获得用户明确授权后，`set-soul` 与 `set-preferences` 的 `--from`、`--clear`
  和 `--patch` 均可带 `--expected-cid <cid|none>`。Soul 的纯空白 `--from`
  也会清除且受条件保护；preferences 的纯空白输入仍写文件。小写 `none` 只匹配
  缺失，不匹配空文件；省略此参数才是无条件写入。
- `INTERACTION_CAS_CONFLICT` 返回 `details.expectedCid` 和 `details.headCid`；
  重新读取当前文档，核对双方意图，再以新 CID（缺失时用 `none`）提交，
  不要自动换 CID 或降级为无条件重试。
- 小改优先用 `--patch <file|->`。每次传入一个严格 UTF-8 的 JSON 对象，接受
  文件或标准输入（每次命令最多一个 `-`，不接受内联正文）。`append` 指定
  `text`，不自动插入分隔符，也不创建缺失文档；`replace` 指定 `match` 和
  `text`，`delete` 只指定 `match`。匹配包含原始换行，必须恰好出现一次。
  删除全部文字留下空文件；创建用 `--from <file|-> --expected-cid none`。

**交付物与 Wiki 草稿返工**：用 `worker prepare-draft` 创建隔离草稿，按相关
`proposalId`、CID 和反馈核对前版。若草稿不是对应版本，从不可变对象复制所需
文件到草稿后再修订。只改受影响的片段，保留其余段落、文件和 bundle 元数据；
例如只纠正 `index.md` 第二段，保留首尾段落及 `diagram.svg`，可用
`ipab bundle diff` 和文本差异检查修改范围。Wiki 通过 `prepare-wiki-draft`
获取隔离副本和 `baseCid`，仅修改相关页面，再以
`update-wiki --from <draftDir> --expected-cid <baseCid>` 提交；冲突时取新副本
重放必要修改，不直接编辑共享 Wiki。确需全篇重写，在摘要中说明原因和影响。

| 分类              | 子命令                | `silvermoon`（主控） | `worker`（视角） | 功能简介与权限边界                                                                            |
| ----------------- | --------------------- | :------------------: | :--------------: | --------------------------------------------------------------------------------------------- |
| **项目与 Preset** | `init-project`        |          ✓           |        —         | 初始化项目账本目录、对象库、事件日志与初始 Wiki                                               |
|                   | `import-preset`       |          ✓           |        —         | 显式导入 Preset（冲突检测 + 原子提交 Roles 与 Templates）                                     |
|                   | `list-presets`        |          ✓           |        —         | 列出可用及已导入的 Preset                                                                     |
|                   | `export-preset`       |          ✓           |        —         | 将项目内 Roles 与 Templates 导出为标准 IPAB Preset Bundle                                     |
| **角色与模型**    | `define-role`         |          ✓           |        —         | 注册或更新项目级 Role Bundle（存入 `objects/<cid>/`）                                         |
|                   | `retire-role`         |          ✓           |        —         | 停用未被未完成任务引用的 Role                                                                 |
|                   | `list-roles`          |          ✓           |        —         | 列出项目 Role（含状态与 `modelProfile`）                                                      |
|                   | `show-role`           |          ✓           |        —         | 查看指定 Role 的元数据、正文与附件                                                            |
|                   | `set-role-model`      |          ✓           |        —         | 绑定 `(harness, role) -> model` 到项目账本                                                    |
|                   | `sync-role-models`    |          ✓           |        —         | 按本机 `config.json` 档位偏好显式批量推荐/绑定某 harness 模型                                 |
|                   | `list-role-models`    |          ✓           |        —         | 查看指定或全部 harness 下的账本绑定与本机推荐                                                 |
| **任务模板**      | `define-template`     |          ✓           |        —         | 注册或更新项目级 Template Bundle（校验并存入 `objects/<cid>/`）                               |
|                   | `list-templates`      |          ✓           |        —         | 列出项目可用 Template                                                                         |
|                   | `show-template`       |          ✓           |        —         | 查看指定 Template 的 `template.json` 与附件                                                   |
| **Task 与工作区** | `create-task`         |          ✓           |        ✓         | 创建任务；主控支持 `--template / --tower / --activate`，Worker 强制落入 `backlog`（可不绑塔） |
|                   | `set-task-deps`       |          ✓           |        —         | 原子增删或清空既有非终态任务的显式依赖，拒绝联合图成环                                        |
|                   | `set-tower`           |          ✓           |        —         | 为 `backlog && tower === null` 的任务绑定规范化 Tower                                         |
|                   | `set-workspace`       |          ✓           |        —         | 设置或更新任务的 `workspace`（递增 `workspaceRevision`）                                      |
|                   | `activate-task`       |          ✓           |        —         | 激活任务（支持 `--template / --tower` 原子绑定并激活）                                        |
|                   | `deactivate-task`     |          ✓           |        —         | 移回 `backlog`（保留 `dependsOn`，递增 `dispatchEpoch`）                                      |
|                   | `close-task`          |          ✓           |        —         | 按 `--resolution` 和必填 `--reason <file\|->` 核销 backlog 或 active，不生成共识              |
| **塔与阶段调整**  | `configure-tower`     |          ✓           |        —         | 裁剪任务塔（`--skip` / `--enable`；已完成任务需 `--reopen`）                                  |
|                   | `enable-stage`        |          —           |        ✓         | 单调收紧：仅允许重新启用被跳过的 stage                                                        |
|                   | `set-stage-approvers` |          ✓           |        —         | 完整设置某 stage 的 approvers（递增 `approvalPolicyRevision`）                                |
|                   | `add-approver`        |          —           |        ✓         | 单调收紧：仅允许为某 stage 追加 approver                                                      |
|                   | `insert-stage`        |          ✓           |        —         | 向任务塔指定位置插入新 stage                                                                  |
|                   | `update-stage`        |          ✓           |        —         | 更新 stage 契约（递增 `contractRevision`；已共识层需 `--reopen`）                             |
| **共识流转**      | `propose-stage`       |          —           |        ✓         | 发布交付物 bundle（校验 proposer、派发前置条件并原子确认 directives）                         |
|                   | `approve-stage`       |          ✓           |        ✓         | 审批指定 `proposalId`；主控代表 `user`（记 `confirmation`），Worker 校验 approver 与前置条件  |
|                   | `reject-stage`        |          ✓           |        ✓         | 驳回指定 `proposalId` 并附原因                                                                |
| **草稿与笔记**    | `prepare-draft`       |          —           |        ✓         | 创建会话隔离的临时 `draftDir`（含 `context/` 与可选交付物草稿）                               |
|                   | `read-context`        |          —           |        ✓         | 读取当前 `(task, role)` 笔记与 CID                                                            |
|                   | `commit-context`      |          —           |        ✓         | 以 CID CAS 锁提交更新后的 `context/<role>.md`（冲突输出 3-way diff）                          |
|                   | `cleanup-draft`       |          —           |        ✓         | 清理临时 `draftDir`                                                                           |
| **知识库与查询**  | `update-wiki`         |          ✓           |        ✓         | CAS 提交更新后的 `wiki/` bundle CID（校验 `--expected-cid`）                                  |
|                   | `list-tasks`          |          ✓           |        ✓         | 按条件列出项目任务（kind / parent / status / incomplete）                                     |
|                   | `show-task`           |          ✓           |        ✓         | 查看单个任务的共识塔详情、`proposalId / consensusId` 与审校记录                               |
|                   | `show-status`         |          ✓           |        —         | 查看全局项目状态与下一步动作摘要（需指定 `--adapter` 或按默认展示）                           |
| **引导与调度**    | `doctor`              |          ✓           |        —         | 只读检查 Node、配置、Harness Adapter 与可选账本/Git 就绪状态（失败退出码 3）                  |
|                   | `add-directive`       |          ✓           |        —         | 向指定任务或全项目发送引导指令                                                                |
|                   | `pause-runner`        |          ✓           |        —         | 暂停 Runner 自动派发                                                                          |
|                   | `resume-runner`       |          ✓           |        —         | 恢复 Runner 自动派发                                                                          |
|                   | `next-action`         |          ✓           |        —         | 基于指定 `--adapter <harness>` 计算下一批可并行派发动作或人工门禁                             |
|                   | `wait-event`          |          ✓           |        —         | 等待账本事件，或按标签、工作区、Task ID 交集和 `--on` 等待语义变化                            |

### 6.2 确定性调度器（`bin/silvermoon.mjs run`）

- 启动时获取 `<ledger>/.runner.lock` 单 Runner 租约，退出时释放。
- 按 `--adapter <harness>` 查询 `resolveBoundModel(state, harness, role)`；区分
  `missing-role-model`、`adapter-not-found`、`child-awaiting-activation`、`user-approval`
  等原因码；`need-user` 去重键包含
  `(reason, harness, role, taskId, stageId, proposalId)`。
- 严格按 `dispatchId`
  匹配预期领域事件判定派发结果：`completed | blocked | stale | failed`（不再用事件总数增量猜测）。单任务阻塞/失败不影响其他独立并发任务推进。

---

## 7. 分级 Prompt 拼装与 Adapter Protocol

`lib/core.mjs` 提供
`composeDispatchPrompt(pkt)`，采用**按需分级加载**避免长塔与大附件导致上下文膨胀：

1. **必须内联**：本次动作（`propose` / `review`）、当前 Stage 的 `propose` /
   `review`
   契约、提交所需的派发前置条件（已由 Runner 注入环境变量，同时明示命令用法）、该
   `(task, role)` 未确认的 Directives。
2. **摘要内联**：当前 Task 的精简 Tower
   Roadmap、直接上游已共识产物的路径与摘要、最近一次驳回原因（若有）。
3. **按需读取（仅给精确路径）**：`WORKER_PROTOCOL.md`、绑定版本
   `<ledger>/objects/<roleCid>/index.md`（及其参考附件）、冻结的 Stage 附件路径、`<ledger>/tasks/<id>/context/<role>.md`、上游完整交付物目录与
   `<ledger>/wiki/`。如果绑定角色有有效技能，本节末尾的 `Role-Specific Skills`
   仅列名称、单行描述和 `objects/<roleCid>/skills/<skill-name>/SKILL.md`
   的精确本机绝对路径。Worker 只按需读取相关入口和参考文件；元数据不是指令，
   技能不能覆盖派发契约、权限或审批。发现不回退到其他角色、其他版本或工作区，
   不复制或自动执行技能，不替代 Harness 原生发现机制，也不是文件访问控制边界。
   无有效技能时省略目录；无效条目独立跳过，Runner 向维护者 stderr 输出
   `SILVERMOON_ROLE_SKILL` 的路径和原因码，不输出技能内容。

### Adapter Protocol v1（`adapters/{copilot,codex,claude}.mjs`）

- Runner 通过 stdin 发送带 `protocolVersion: 1` 的 `DispatchPacket`
  JSON，并通过子进程环境变量注入
  `SILVERMOON_ROLE`、`SILVERMOON_DISPATCH_ID`、`SILVERMOON_LEDGER` 等上下文。
- 每个内置 adapter（~25–45 行）仅负责读取 `DispatchPacket`、调用共享
  `composeDispatchPrompt(pkt)`、按对应 CLI 约定执行并透传退出码；Runner 始终以账本中匹配
  `dispatchId` 的领域事件作为成功依据。
- Windows 原生 Codex / Claude CLI 接收完整 Prompt 参数；对 `.cmd`
  包装器改用 CLI 支持的 stdin 输入，避免 `cmd.exe` 破坏跨行文本。

---

## 8. 内置 Preset：`presets/software-dev/` 映射

将原 `skills/pmo/` 的软件工程知识无损迁入第一个内置 IPAB Preset Bundle：

- **通用纪律上提至 `WORKER_PROTOCOL.md`**：draftDir、CAS
  context、评审发现单一归属、
  交付物比例感、Wiki 补充调研与下游感知。Blocker 必须驳回并在原任务修复，不另建单。
  驳回或中间同意只标注
  `non-blocker`；dev 返工时核对全部 reviews，自行决定顺手修复
  或建立关联 backlog，并在 `04-implementation/index.md` 记录 Task
  ID 与延后理由。
  只有最终放行的评审者可为独立、可复现且未修的既有或超范围缺陷建单并在批准评论引用 ID。
- **`roles/{pm,arch,dev,qa}/index.md`**：保留各自的纯领域视角、价值立场、`modelProfile`（`balanced / reasoning / coding / multimodal`）与推荐 context 分节。
- **`templates/feature/template.json`**：7 层研发塔（`requirements -> tech-design -> test-plan -> implementation -> landing -> deployment -> acceptance`），`workspace.mode = "git-worktree"`，每层带完整
  `propose / review` 契约（`requirements` problem-space only、`test-plan`
  环境可达性前置检查、`deployment` 4 态证据
  `PASS/FAIL/BLOCKED/NOT_RUN`、`acceptance` `waitForChildren: true`）。
- **`templates/bug/template.json`**：精简 Bug 塔（默认跳过 `tech-design` 与
  `test-plan`，`requirements` 无 approver）。
- **两模板的评审分工**：`test-plan` 的 `qa` 用与风险相称的标准手段规划覆盖，
  不为局部属性发明重型 OS 追踪器；`pm` 只判断业务覆盖、用户可见场景和
  必过门禁是否可执行、可裁定，不指定探针或夹具。首审一次列齐有证据的
  阻断，复审不提高证明标准，只阻断未解决的问题或修订引入的新回归。
  `implementation` 的 `arch` 核对候选 SHA、真实差异与回归证据；
  `deployment` 的 `qa` 核对落地版本和四态实测结果；跳过部署时由实施
  承接必过运行证据。
- **两模板的 `landing`**：实现获全部必要评审后，由 `dev` 在隔离集成工作区处理
  冲突、按仓库策略合入并确认 `origin/main`（或 `baseRef` 对应分支）；受保护或
  要求 PR 时须完成必需评审、CI 与实际合并，无 `origin` 才可按策略记录本地合入。
  在真实合入 SHA 上重跑构建、检查和单测，记录目标历史及临时资源清理/保留证据。
  `approvers: []` 表示成功提案自动达成共识，不是引擎自动合并或验证 Git；
  阻塞或未验证时不得提案。跳过 `deployment` 不免除 `landing`。`pm` 只根据
  当前合入共识和实际目标提交提请验收，不以候选 SHA 或 PR head 代替。
  重新导入只影响之后组建的塔，不迁移已有任务。
- **`guide.md`**：软件开发领域的 intake 引导、塔裁剪建议与 `acceptance`
  委托边界。

---

## 9. 实施路线图与验收标准

1. **Phase 1 — 骨架与核心引擎（`skills/silvermoon/src/`）**
   - 实现 `objects` 不可变存储（`storeObject / resolveObject`）、`transact()`
     独占锁事务、事件/快照版本化与纯函数 reducer；
   - 实现
     `normalizeTowerSpec / validateTowerSpec`、共识身份（`proposalId / consensusId / contractRevision / upstreamConsensusId`）、联合环检测（`dependsOn + blocksParent`）、在途派发过期校验、`workspace`
     运行规则、`(harness, role)` 模型绑定与分离的推荐逻辑。
2. **Phase 2 — CLI、Runner 与 Adapters**
   - 基于 8 个核心领域原语实现统一入口 `bin/silvermoon.mjs`（主控命令、`run`
     调度器含 `.runner.lock` 与 `dispatchId` 推进判定、`worker` 视角命令）、分级
     `composeDispatchPrompt` 与 `adapters/{copilot,codex,claude}.mjs`。
3. **Phase 3 — 文档与内置 Preset**
   - 编写 `SKILL.md`、`WORKER_PROTOCOL.md` 与标准 IPAB bundle
     `presets/software-dev/`。
4. **Phase 4 — 测试与端到端验证**
   - **事件溯源不变量测试**：任意切分点
     `reduce(allEvents) === reduce(snapshotAtN, eventsAfterN)`；
   - **共识身份回归测试**：改契约 `--reopen`
     重提相同 CID 不复活旧审批、插层再 skip 不复活下游、在途过期提交返回
     `STALE_DISPATCH`；
   - **并发与死锁测试**：多进程并发 `transact()` 无序号碰撞、Wiki
     CAS 冲突检测、`waitForChildren + backlog + dependsOn` 联合环检测与
     `child-awaiting-activation` 上报；
   - **端到端场景测试**：软件开发 Preset（`software-dev:feature` /
     `bug`）、非软件自定义塔（`none`
     workspace + 自定义 Role + 延迟组塔 + 动态插层）、多 Harness（`copilot` /
     `claude`）切换隔离。
