<p align="center">
  <img src="./assets/silvermoon.svg" width="960" alt="Silvermoon，项目的器灵">
</p>

<p align="center">
  <a href="./README.md">English</a> | 简体中文
</p>

# Silvermoon（银月）

> 道友也不想自己的本命项目没有器灵吧？

## 快速开始

### 安装与初始化

Silvermoon 需要 Node.js `>=22.20.0`，并能通过 Git 访问仓库的 primary branch。
`silvermoon` CLI 是自包含壳层：内置 IPAB 运行时、独立的 Check Runner（非 Check
Viewer）、全部 Silvermoon Check Bundles、Idea 模板与 Agent Skill，基于本机内置
`local` Swarm
（`ipab://local/.silvermoon/...`）按需幂等运行，完全离线可用、不依赖任何在线
Swarm。

检查通过本机 IPAB Daemon Session 执行。Silvermoon 等待该次会话的准确结果，
并在执行后删除临时 JSON 输入文件，不会打开浏览器。

Runner 继续使用 `ipab://local/.silvermoon/apps/check`。升级时，仅当旧 Viewer
映射仍匹配 `silvermoon-injected.json`
中的所有权记录，Silvermoon 才会条件更新该映射。
用户已修改映射或缺少所有权记录时，保留原映射；检查仍通过内置 Runner 的固定 CID
离线执行。

全局安装 Silvermoon：

```sh
npm install --global silvermoon
silvermoon --version
```

在项目根目录创建 `.silvermoon/config.yaml`：

```yaml
version: 2
primaryRepository: owner/repo
primaryBranch: main
# preferredLanguage: zh-CN
# checkpointAcceptance:
#   test-spec: delegated
#   implementation: delegated
```

配置 fail-closed 的 `pre-commit` hook（保留仓库原有 hook 逻辑）：

```sh
#!/bin/sh
# BEGIN Silvermoon check-changes
silvermoon check-changes --staged || exit $?
# END Silvermoon check-changes
```

### 常用命令

```sh
# 检查项目就绪度（本地配置与 hook 前置预检，洁净与 primary 同步后置）
silvermoon check-project

# 在 .silvermoon/i/<id> 下创建新的平级目录 Idea
silvermoon create-idea

# 发现本地 Idea（包含未提交的 Idea）
silvermoon list-ideas
silvermoon list-ideas --repo . --json

# 按 7 个阶段推进指定 Idea
silvermoon check-idea <idea-id>

# 校验暂存区、工作区或指定提交的变更合法性
silvermoon check-changes --staged
silvermoon check-changes --worktree
silvermoon check-changes --snapshot HEAD

# 按 UnixFS 相对路径无状态按需查看 Result Bundle 详情或阶段指引
silvermoon inspect <output-cid>
silvermoon inspect <output-cid> check/instructions/branch.md
```

每次检查都会落盘一个不可变的 IPAB Result Bundle（包含 `result.json` 与链接的
`check/` 原始规格和指引），终端仅输出紧凑摘要、`Output CID` 与精确的
`silvermoon inspect <cid> <relativePath>`
展开命令，方便 Agent 按需钻取而不淹没上下文。

### Agent 自主推进与协作

Silvermoon Skill 将用户的创建／推进 Idea 请求视为任务范围内常规暂存、提交、
推送及按既有流程集成 family branch／同步 `primary` 的授权，无需逐次确认；
用户明确的只读、不提交或不推送限制优先。`create-idea` CLI 本身仍只生成文件，
由 Agent 接续校验、提交与同步，不改变命令的写入边界。

默认**创建 Idea** 包含编写 requirements、本地提交后用
`git rev-parse HEAD:.silvermoon/i/<id>/requirements` 取真实 tree、追加并提交
`submit`，再集中走一次项目同步流程；明确**仅草案**时不 `submit`。两者均不代表
用户接受或推进后续阶段。`check-idea` 对未完成阶段同样退出 `1`，须看 `--json`
诊断（草案停在 `submit-missing`，待评审停在 `consensus` 下的
`accept-missing`），
仅完整生命周期任务以最新 `check-idea` 退出 `0` 为完成判据。

`check-changes --snapshot <rev>` 校验 `HEAD` 或完整 commit
ID（相对其第一父提交；
`--commit` 为 `--snapshot HEAD` 兼容别名；默认 `--worktree`，`--staged`
仅读暂存区，
模式互斥），不要求阶段接受或 `primary` 同步。

主 Agent 负责 loop 巡检、委派、monitoring、review 与用户沟通，将调研、文档、
实现、测试和修复的细节迭代交给 sub-agent，核查证据后继续推进，直到完成或真正阻塞。
共识接受、策略调整、发布、生产变更与破坏性操作等仍需各自的明确授权；
不得夹带无关改动、绕过分支保护或用推送间接触发未授权发布。

### 列出 Idea

`silvermoon list-ideas [--repo <path>] [--json]`
只读取所选项目根目录的 `.silvermoon/i/`（默认当前目录，不向父目录搜索）。
无需 Git 历史、项目配置、hook、IPAB 状态或网络，也不写入任何文件。
结果按 ID 升序列出全部 Idea，包括已放弃的 Idea。
终端表格包含完整 ID、最新别名（未设置时为 `-`）以及日志状态
`active` /
`abandoned`。这些只是本地日志事实，不代表阶段接受、项目就绪或同步状态。
可将完整 ID 直接传给 `silvermoon check-idea <id>`。

稳定 JSON 契约：

```json
{
  "ideas": [{ "id": "202612071004a83c", "alias": null, "abandoned": false }]
}
```

缺少 `.silvermoon`、`i` 或 `i` 为空时成功输出 `No Ideas found.`
（JSON 为 `{"ideas":[]}`）。
所选根目录不存在或无效、`i` 下出现异常条目、ID 无效、
事件日志缺失／格式错误／Schema 不受信任或读取失败时，退出码为 `1`，
错误写入 stderr，不输出部分结果。
拒绝 `.silvermoon`、`i`、Idea 目录及 `events.jsonl`
上的链接，不跟随它们读取外部文件；
不遍历或校验阶段文件。
参数错误退出 `2`，成功退出 `0`。脚本应使用 `--json`，不要解析终端表格。
运行 `silvermoon list-ideas --help` 查看示例。

## 为什么需要 Silvermoon

长期运行的 Agent 工作，往往让人背负太多看不见的状态：总得有人记住最初想做什么、
代码是否仍与任务一致，以及最新的事实究竟留在哪次对话、哪台机器上。
Silvermoon 把这些变成项目自身的一部分。

它让人不必时刻盯守，只在真正属于人的决策点回来：批准需求与边界、确认技术与测试范围，
以及在现世亲自验证并接受部署结果。在这些边界之间，Agent 可以查阅仓库事实，
推进优先级最高的安全行动。

它也不允许一张脱离代码的任务卡自行宣告成功。状态由真实 Git 目录树（`revision`
与直接前置 `upstream`）和只追加的 `events.jsonl`
共同派生，因此产物或直接前置一旦改变，
依赖旧 revision 的结论自然失效。这些事实存在 Git 里，工作便能跨设备、跨 session、
跨 Agent、跨托管平台延续下去。

## 项目的器灵

<table>
  <tr>
    <td width="160" align="center" valign="top">
      <img src="./assets/silvermoon-mascot.png" width="160" alt="项目器灵银月的全身立绘">
    </td>
    <td valign="top">
      Silvermoon 得名于《凡人修仙传》中的银月。
      她是灵界银月狼族玲珑公主分裂出的两道元神之一；流落人界后成为狼首玉如意的器灵，
      又在漫长的岁月里失去部分记忆，从此自称银月，后来才成为韩立青竹蜂云剑的器灵。
      <br><br>
      这个意象与本项目相合：Silvermoon 不属于某位操作者，也不属于某次对话。
      它与项目产物共存，理解它们的状态，并帮每位同行者看清下一步。
      人物小传只是灵感来源，不是使用这道工具的门槛。
    </td>
  </tr>
</table>

观看《凡人修仙传》：

- YouTube：[第 150 话：外海风云 26](https://www.youtube.com/watch?v=GJgezoCBIHM "《凡人修仙传》第 150 话：外海风云 26")
- 哔哩哔哩：[第 150 话：外海风云 26](https://www.bilibili.com/bangumi/play/ep1231558 "《凡人修仙传》第 150 话：外海风云 26")

## 从理想到现实

项目不只是一张任务列表，也不是一份对话记录。
它是理想穿过 `.silvermoon/i/<id>/`
下 7 个平级阶段、由真实 Git 目录树护航落进现实的过程：

1. `requirements`（需求规格）
2. `research-scope`（调研范围）
3. `technical-spec`（技术规格）
4. `test-scope`（测试范围）
5. `test-spec`（测试规格，默认 `delegated`）
6. `implementation`（实现交付物，默认 `delegated`）
7. `deployment`（部署交付物，默认 `consensus`；经用户显式授权调整为
   `delegated` 后，Agent 可在真实验证部署结果并保留证据后以 `delegate`
   接受，独立运维授权边界保持不变）

> 道心立志，内景化形，现世求真。

每个阶段都围绕真实 Git tree 元组依次推进 `submit → accept → synchronization`。
接受策略按「单 Idea 覆盖（`setCheckpointAcceptance`）> 项目配置
（`.silvermoon/config.yaml`）> 内置默认」三级优先级生效，并按日志追加顺序逐事件判定（不追溯历史接受）。
既有 v1 Idea 保持首行 `created.eventSchemaCid` 与历史字节前缀不可变，需显式追加
`upgradeEventSchema` 后方可启用单 Idea 策略覆盖。若旧版 `silvermoon` CLI
遇到新版 `eventSchemaCid` 或 `upgradeEventSchema` / `setCheckpointAcceptance`
时明确报错失败，请由用户显式升级 `silvermoon` CLI，
Silvermoon 绝不自动安装或自动改写旧 Idea。
人负责共识拍板与策略授权，Agent 负责持续推进、仓库卫生与委托验证。
上下文属于项目，而不属于某次转瞬即逝的对话。

## 图片版权声明

本项目使用的银月（Silvermoon）形象，均为基于《凡人修仙传》动画二次生成的 AI 图片。
原角色与动画的相关权利归各自版权方所有，这些图片不在本项目 MIT
License 的授权范围内。
若版权方认为其中任何图片构成侵权，请联系作者，作者会替换相关图片。
