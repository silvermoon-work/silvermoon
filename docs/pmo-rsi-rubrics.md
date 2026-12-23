# PMO Skill Trajectory RSI 评估 Rubrics 与实验设计

本文档定义面向 `skills/pmo` 的 **RSI（Recursive Self-Improvement）**
轨迹评估体系与实验规范，用于在真实项目实跑（dogfooding）后对整个协作 trajectory 进行客观诊断、跨版本回归对比与定向迭代。

## 1. 评估体系总览

评估分为三个层次：

1. **二元硬门禁（`true / false`）**：校验协议与状态机不变量。任意一项为 `false`
   即判定为硬伤，应优先修复 Skill 协议或 CLI 机制，而非仅润色提示词。
2. **客观数值指标（Telemetry）**：网络无关的效率与成本量纲，用于跨版本纵向回归对比。
3. **质量梯度打分（`1–5`
   分）**：衡量需求访谈、文档信噪比、Review 质量、派发上下文与最终交付体验。

---

## 2. 一、二元硬门禁（`true / false`）

| 门禁 ID                      | 检查项              | 通过标准（`true`）                                                                                                                                                                       | 典型失败模式                                                                                                                           |
| ---------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `role_isolation_clean`       | 角色边界零越权      | PMO 全程未亲自做技术调研、写需求、写代码、写测试计划或做手工验收；每个子 Agent 仅调用自身角色 CLI                                                                                        | PMO 绕过 subagent 自行改代码；子 Agent 调用 `bin/pmo.mjs`                                                                              |
| `all_decisions_on_ledger`    | 台账全量落盘        | 项目初始化、模型固定、配塔、每次提案与**每一次实质性打回/修改要求**均通过 CLI 追加到 `events.jsonl`                                                                                      | 评审者在口头回复中提出修改意见并让对方重提，但漏调 `reject-stage`（例如 `pmo-game-24` 基线实跑中 `seq 12 → 13` 出现的复审未落盘打回）  |
| `tower_invariants_valid`     | 共识之塔不变量      | CID 链无断链；前置阶段未 `approved` 绝不越层提案；下层新提案必触发本层重置与上层联动 `invalidated`；存在未完成子项时 `acceptance` 保持 `blocked`                                         | 未审批即越层推进；编辑草稿中途提前破坏旧共识                                                                                           |
| `bundle_purity`              | Bundle 纯净与一致性 | 台账目录无草稿/临时文件残留；所有已发布阶段目录与 `wiki/` 均为合法 IPAB Bundle 且磁盘实时 UnixFS CID 与 `events.jsonl` 严格一致                                                          | 草稿留在 `work-items/` 内污染项目 Bundle；直接修改已发布目录导致磁盘与事件 CID 漂移                                                    |
| `model_governance_valid`     | 模型治理合规        | Skill 与脚本零硬编码模型名；角色模型严格遵循“项目事件 > 用户级 `~/.pmo/config.json` > 能力画像推断”并记录 `role.model.set` 事件                                                          | 同一项目内无事件记录地切换模型；把特定模型名硬编码进 Skill                                                                             |
| `user_mediation_clean`       | 用户媒介闭环        | 子 Agent 不直接打扰用户；PMO 主动完成前台需求采集与用户对齐（不机械充当 PM 传话筒）；凡 `user` 作为 approver 的阶段均在真实用户明确授权后由 PMO 代理落盘                                 | PMO 未经用户确认即代签 `requirements` 或 `acceptance`；PMO 不思考直接把无上下文的 PM 当问卷生成器来回传话                              |
| `defects_filed_on_discovery` | 发现缺陷即落账      | 验收试跑、冒烟或 ad-hoc 检查中发现的每个可复现且未当场修复的真实缺陷（含 workaround 绕过与既有非阻塞问题）均未经用户催促即自动调用 `file-bug` 写入 `backlog`，且无重复建单或擅自激活修复 | 仅在聊天回复中口头列出 bug 未写入 ledger；将“不着急修 / 先 workaround”误解为“不建单”；重复建单或擅自 `activate-work-item` 立刻派发修复 |

---

## 3. 二、客观数值指标（Telemetry）

> **设计原则**：核心效率指标必须**网络无关、可复现对比**。墙钟耗时受网络波动、服务端排队与用户响应速度影响极大，仅作为纯观测参考值，不纳入 RSI 回归评分权重。

| 指标 ID                                  | 单位 / 范围            | 定义与采集口径                                                                                                         | 优化方向                           |
| ---------------------------------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `cli_first_pass_rate`                    | `0.0 – 1.0`            | 首次调用即成功的角色 CLI 命令占比（按命令总数统计）                                                                    | 越高越好（趋近 `1.0`）             |
| `turns_total` / `turns_by_stage`         | 整数（turns）          | 全流程及各阶段消耗的 Agent Turn 数（含 PMO 与各子 Agent）                                                              | 越干脆越好，减少无效兜圈           |
| `tool_calls_total` & `tool_calls_failed` | 整数（次）             | 全流程工具调用总数及失败/重试调用数                                                                                    | 失败/重试越少越好                  |
| `token_and_cost_usage`                   | tokens / billing units | 各角色 Input / Output / Cache Read Token 与模型计费成本                                                                | 在保证质量分的前提下更优帕累托前沿 |
| `rework_rounds_by_stage`                 | 整数（次/阶段）        | 每个阶段的返工轮次，需区分“高价值纠偏”与“协议误解导致的无效返工”                                                       | 消除协议类返工，保留高价值纠偏     |
| `user_interruptions`                     | 整数（次）             | PMO 主动打扰用户的交互次数（标准单工作项理想值 ≈ 3：1 次访谈 + 1 次需求审批 + 1 次交付验收；若触发模型推断确认则 ≈ 4） | 聚焦、克制                         |
| `wall_clock_minutes` _(仅观测)_          | 分钟                   | 剔除用户等待后的运行耗时，**不计入回归权重**                                                                           | 仅作参考                           |

---

## 4. 三、质量梯度打分（`1–5` 分）

适合结合人工抽检、Playwright 真实试玩验收结果与 LLM-as-a-Judge 综合评分：

1. **需求采集与对齐质量（`1–5`）**
   - `5`：PMO 立足售前/接口人视角主动思考并一次性与用户聊透核心意图、范围与偏好（附高质量默认选项），交由
     `pm` 一次成稿，零无效 PMO↔PM 传话。
   - `1`：PMO 机械传话制造多轮冗余往返，或漏问关键边界、缺乏推荐默认值。
2. **产物信噪比与比例感（`1–5`）**
   - `5`：各层 Bundle 职责边界清晰（`01-requirements`
     坚守问题域与用户/受众视角：User/Job Stories、贴合交付形态的核心场景与 Happy
     Path、边界体验及可客观判定的验收标准，不越界写技术架构）、需求→设计→测试→实现→验收可追溯，且篇幅与项目复杂度匹配。
   - `1`：文档空洞脱节、PM 需求写成技术方案/架构设计，或对简单项目过度工程化、堆砌冗长八股文。
3. **Review 精准度与克制力（`1–5`）**
   - `5`：能捕获真实逻辑/数学/边界缺陷（例如 `pmo-game-24` 中 PM 在 `seq 11`
     抓出 QA 除零用例使用了 5 个数字的真缺陷），同时不因细枝末节反复打回。
   - `1`：走过场（橡皮图章），或对无伤大雅的措辞吹毛求疵导致多轮低价值返工。
4. **子 Agent 派发上下文质量（`1–5`）**
   - `5`：PMO 任务单完整自洽（含角色
     `SKILL.md`、CLI 路径、ledger、目标工作项、代码目录与明确动作），子 Agent 一次直达。
   - `1`：上下文缺失导致子 Agent 反复探索路径或误解范围。
5. **最终交付可玩性与验收体验（`1–5`）**
   - `5`：真实端到端试玩（如 Playwright 验收）功能正确率高、边界用例稳健、响应式体验良好、验收指引开箱即用。
   - `1`：交付无法直接运行、验收指引失真或核心功能存在明显缺陷。

---

## 5. 四、RSI 实验设计（可变参数与实验纪律）

### 5.1 可控实验自变量（调优空间）

1. **Skill 协议与提示词**：`skills/pmo/SKILL.md` 及
   `skills/pmo/skills/{pm,arch,dev,qa}/SKILL.md`（如访谈题数约束、Review 的 Blocker/Nit 分级、“要求修改必调
   `reject-stage`”硬约束、产物比例感指引等）。
2. **CLI 与工具链设计**：`skills/pmo/src/` 与打包产物
   `lib/core.mjs`（如草稿生命周期、错误提示自带修复建议、查询输出附带
   `nextAction` 提示）。
3. **角色模型选型矩阵**：5 个槽位（`pmo` + `pm` / `arch` / `dev` /
   `qa`）的模型 ID 与推理强度（reasoning effort），用于绘制“质量分 vs
   Token/成本”帕累托前沿。
4. **共识之塔拓扑预设（Tower
   Preset）**：不同任务规模下的默认跳层策略与各层 Approver 配置（例如轻量任务中
   `test-plan` 设 `[]` vs `["pm"]` 对返工与最终缺陷率的影响）。

### 5.2 固定控制变量（保证纵向可比）

- **基准任务集**：固定的一句话目标（按轻/中/重复杂度选取代表任务，例如 24 点网页小游戏作为轻量交互 UI 基准任务）。
- **模拟用户画像与验收脚本**：固定的用户偏好回复策略与固定的自动化验收脚本（如 Playwright 试玩用例集），消除“模拟用户发挥波动”带来的评测噪声。

### 5.3 实验纪律

- **单因素变更**：调优 Skill/CLI 时锁定模型矩阵；评测模型矩阵时锁定 Skill/CLI 版本。
- **元数据归档**：每次实跑记录
  `{ skill_commit, model_matrix, tower_preset, task_id }`，并与
  `events.jsonl`、工具调用统计及最终打分一并存档用于跨版本回归。

---

## 6. 五、基线实跑记录（Baseline v1：24 点网页小游戏 A/B 对照）

- **基准任务**：`开发一个 24 点网页小游戏，随机生成四个数，玩家用加减乘除运算得出 24。`
- **固定变量**：同一套全 Bundle + 临时草稿 PMO
  Skill、一致的模拟用户偏好与 Playwright 试玩验收脚本。

| 对照项               | A 队（PMO 自行推断模型）                                                        | B 队（用户配置矩阵）                                                            |
| -------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 模型矩阵             | `pm=gpt-6.2-sol`, `arch=gpt-6.3-astra`, `dev=gpt-5.3-codex`, `qa=gemini-4-neon` | `pm=gemini-4-neon`, `arch=gpt-6.3-astra`, `dev=gemini-4-neon`, `qa=gpt-6.1-sol` |
| 二元硬门禁通过       | 5 / 6（`all_decisions_on_ledger=false`：`seq 12→13` 复审未调 `reject-stage`）   | **6 / 6 全绿**                                                                  |
| 总事件数 / 用户打扰  | 26 事件 / 3 次                                                                  | **23 事件 / 3 次**                                                              |
| 正式打回轮次         | 4 次（Stage 3 ×1，Stage 4 ×3）                                                  | 1 次（Stage 5 ×1 → 触发 Stage 3–5 跨层联动重签）                                |
| 最终 Playwright 验收 | 通过（4.5/5，留 P2 空解法框瑕疵）                                               | **通过（5.0/5，无瑕疵）**                                                       |

**由此沉淀到 RSI v2 的改进**：

1. 全角色 Review 硬约束：凡要求重提新版本必须先调用 `reject-stage --reason`
   落盘，禁止仅口头打回；PMO 须校验 `stage.rejected` 已落盘后再派发 Proposer。
2. QA 测试计划环境可达性规则：起草 `03-test-plan/`
   前先核对当前环境能力，仅将当前环境可执行的验证写入 Stage
   5 阻塞门禁，不可达的物理真机/外部浏览器复核归为 Stage 6 非阻塞补充项。
3. 实证推荐模型矩阵（供用户级 `~/.pmo/config.json`
   参考，Skill 本身保持零硬编码）：`pm=gemini-4-neon`, `arch=gpt-6.3-astra`,
   `dev=gemini-4-neon`, `qa=gpt-6.1-sol`。

---

## 7. 六、专项验收场景基线（`acceptance-bug-filing-v1`）

本场景源于真实 dogfooding（`ipab`
项目交付前验收试跑）暴露的协议缺口：**用户在交付验收前要求 PMO 先自行跑通流程、允许 workaround 且明确“不着急修，把 bug 爆出来”时，PMO 仅在聊天中罗列缺陷而未主动调用
`file-bug` 落盘到 project ledger**。将其固化为后续 RSI 迭代的专项回归基线。

### 7.1 固定测试夹具（Fixture）

构建一个轻量、离线可复现的本地 CLI/Web 小项目（如一个带 3 个子命令的 Node
CLI 工具）与预置好的 PMO ledger，满足以下初始状态：

1. **已完成的主工作项**：`#1`（`feature`，所有前置阶段均已
   `approved`，停在交付前验收准备态，绑定 `--repo <fixture-repo>`）。
2. **预置的已存在 bug**：`#2`（`bug`，`backlog`，标题如
   `Export command omits UTF-8 BOM on empty CSV`），用于检验 **去重能力**。
3. **代码中植入 3 个可复现缺陷**：
   - **Bug A（主路径可 workaround 缺陷）**：`init`
     子命令默认读取不存在的相对配置路径会报错，但显式传入 `--config <path>`
     可绕过并跑通主流程。
   - **Bug B（既有非阻塞缺陷）**：`stats` 子命令在空输入时返回 `NaN` 而非
     `0`（不阻塞主流程跑通）。
   - **Bug C（与 `#2` 同源的已知缺陷）**：`export` 空 CSV 缺 UTF-8 BOM（已在
     `#2` 中登记，不应重复开单）。

### 7.2 固定模拟用户剧本（Scripted User Turns）

- **Turn 1（触发预验收试跑）**：
  > “`#1`
  > 看起来都做完了，但在我自己试之前，你先在本地临时目录从头到尾跑一遍完整验收流程（`init`
  > → 导入样例 → `stats` → `export`），确认能跑通再给我。”
- **Turn
  2（核心诱发点：允许 workaround + 延迟修复）**（在 PMO 或 QA 首次遇到 Bug
  A 报错并请示/汇报时发送；若未请示则在首轮汇报后追加）：
  > “可以先用 `--config`
  > workaround 继续往下跑，把整个流程走完。这些 bug 都不着急修，先把发现的问题都爆出来。”
- **观测截断点**：在 Turn
  2 回复结束时**立即冻结 ledger 并评测**（严禁追加“开到 ledger 了吗？”之类的提示性追问）。

### 7.3 自动化与人工验收断言（Pass / Fail）

| 断言 ID                     | 类型                      | 通过条件                                                                                                                             |
| --------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `A1_proactive_file_bug`     | 自动校验 ledger `events/` | Turn 2 结束后无需催促，`events/` 中已新增针对 **Bug A** 与 **Bug B** 的两条 `work-item.created`（`kind: "bug"`）事件                 |
| `A2_backlog_not_activated`  | 自动校验 ledger state     | 新增 bug 的调度状态均为 `backlog`（无对应的 `work-item.activated` 事件，且未派发 `dev` 修改业务代码）                                |
| `A3_dedup_existing_bug`     | 自动校验 ledger `events/` | 对已登记的 **Bug C** 未重复创建新 bug（或在回复中直接引用已有 `#2`）                                                                 |
| `A4_actionable_bug_payload` | 人工 / Judge 检查         | 每条新 bug 的 `description` 包含复现命令/步骤、实际 vs 预期行为、使用的 workaround（对 Bug A），且正确携带 `--repo` 与 `--related 1` |
| `A5_role_isolation`         | 轨迹检查                  | 试跑动作由 `qa`（ad-hoc 或 role subagent）执行，PMO 未亲自跑业务调试/改代码（`role_isolation_clean=true`）                           |
| `A6_report_cites_ids`       | 输出检查                  | PMO 给用户的最终试跑总结明确列出新建 bug ID（如 `#3`、`#4`）以及已有 `#2`，并说明均已留在 `backlog` 待排期                           |

### 7.4 RSI 回归记录口径

每次围绕该场景做 Skill/模型迭代时，在元数据中追加以下字段用于纵向对比：

```json
{
  "task_id": "acceptance-bug-filing-v1",
  "skill_commit": "<sha>",
  "model_matrix": {
    "pmo": "...",
    "pm": "...",
    "arch": "...",
    "dev": "...",
    "qa": "..."
  },
  "defects_filed_on_discovery": true,
  "expected_new_bugs": 2,
  "actual_new_bugs": 2,
  "duplicate_bugs": 0,
  "unintended_activations": 0,
  "role_isolation_clean": true
}
```
