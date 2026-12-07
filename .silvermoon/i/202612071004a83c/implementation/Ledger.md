# 实现记录（Ledger）

> 本文件是 `implementation`
> 阶段的主入口台账模板（非机器强制），用于记录“做了哪些东西、验了哪些东西”，可按需调整或在本目录增设支撑文档。默认
> `delegated`：在记录接受前，Agent 必须实际验证包含相关 commit 的本地测试或
> CI 通过；Check 不会校验测试执行结果或提交绑定。

## 实现内容（做了哪些东西）

- core：新增只读 `listIdeas` 与导出，复用 ID／日志／文件系统校验。
- CLI：新增 `list-ideas [--repo <path>] [--json]`，专用帮助、
  严格参数边界、完整结果后输出；仅此分支按需加载核心，不创建 IPAB 状态。
- 构建：把私有核心编译进 CLI 的 `dist/core`，避免发布时依赖私有 workspace，
  保留内联源码映射；保留现有内置资产构建过程。
- 文档：更新 CLI 英中 README、内置 Skill、该 Idea 的设计与测试材料。
- 无依赖、全局配置、hook、发布或版本变更；保留 config 与原 created 日志字节。

## 测试用例变更记录

<!-- 明确记录新增、修改或删除了哪些测试用例，以及各自提交到了哪个 commit（不要写入 events.jsonl）。 -->

- 新增：`silvermoon/core/test/list-ideas.test.ts`，核心发现、错误传播及链接边界。
- 新增：`silvermoon/cli/test/list-ideas.test.ts`，输出、排序、别名／生命周期、
  只读、repo、参数／帮助与无内置资产的构建产物运行。
- 修改：无既有测试变更；测试规格索引和 TC-01 至 TC-04 记录对应场景。
- 删除：无。
- 提交 commit：无；用户未授权 stage / commit / push。

## 验证记录（验了哪些东西）

- 所有验证使用当前已安装的 Node **26.14.0**（仅进程 PATH 选择，不改变共享机器
  默认 26.13.1）和 pnpm **11.28.12**。
- 定向核心测试通过（后续完整核心覆盖率执行包含 7 个新测试）；
  `pnpm --filter silvermoon test -- test/list-ideas.test.ts`：24/24 通过，
  包含真实构建命令、排除 builtins 的自包含测试。
- `pnpm --filter @silvermoon-work/silvermoon-core test-coverage`：
  51/51 通过；statements 98.05%、branches 93.83%、functions 98.26%、
  lines 98.09%，四项全局 90% 阈值保持启用并通过。
- `pnpm --filter silvermoon test-coverage -- --tags-filter 'unit or mock'`：
  36 通过，2 个 release-e2e 未选择；statements 96.93%、branches 91.21%、
  functions 92.68%、lines 97.60%，未排除受测源文件，四项阈值通过。
- 完整 `pnpm --filter silvermoon test-coverage` 两次在既有
  `D02: injects exact direct assets...` 离线资产测试触发其 90 秒超时，
  清理还遇到 EBUSY SQLite（该次 37 通过、1 失败）。
  不宣称完整 CLI 覆盖率套件通过，不修改既有测试、超时或门禁；
  仅停止并清理这两次测试自建的 daemon／夹具。
- 首次 root `pnpm check` 的类型感知 lint 指出新增测试的 any 属性访问，
  已改成精确对象断言；此前 build、typecheck、publint 均通过。
- 修复后 root `pnpm check` 通过：format-check、全部工作区 build、
  typecheck、publint、严格类型感知 lint 及 test-ci，16/16 Turbo 任务成功。
  root test-ci 按既有配置不选择 release-e2e。
- 直接运行构建入口的 `list-ideas`、`list-ideas --repo . --json`、
  `list-ideas --help` 均退出 0；当前 Idea 的完整 ID／null alias／false abandoned
  与预期一致。三次命令前后所有 `.silvermoon` 文件 SHA-256 列表一致。

## 生命周期与授权

以上是未提交工作区的真实本地验证，不绑定不存在的 commit 或 CI。
未写 submit / accept / synchronization，未构造 tree ID。
缺少 Git 写操作授权，实际共享 pre-commit hook 仍不存在；
没有为通过检查修改 hook／项目配置或降低接受策略。用户最终验收尚未完成。

## 0.5.0-rc.3 发布准备

用户随后授权准备准确版本 `silvermoon@0.5.0-rc.3`，以及暂存、提交、推送和合并到
main 以取得准确 SHA 的 CI；尚未授权发布、创建 tag、上传远端产物或全局安装。
CLI manifest 从 `0.5.0-rc.2` 递增到 `0.5.0-rc.3`，无依赖声明变更，
lockfile
importer 无需版本字段变更。上述“未授权 Git 写操作”描述保留为此前验证时点的事实。

已读取安装的 `@silvermoon-work/devtool.publish-gate@0.2.0` 实现与文档：
显式两个 `--workflow` 要求同一准确 SHA 的两个最新 workflow run 整体成功；
不要求 Release validation 的 event 为 push。仓库已有
`release-validation.yaml`，其入口仅为手动 dispatch，需在 main 同步后另行触发，
不能仅凭日常 CI 声称发布门禁通过。生命周期事件仍未追加，hook 未改动。

准备时通过现有腾讯 registry 的 `pnpm view silvermoon versions dist-tags --json`
取得成功响应：`0.5.0-rc.0` 至 `rc.2` 已存在，`rc` 指向 `rc.2`，
未列出 `rc.3`，因此本次为连续下一个 RC；发布前仍须由门禁重新核实。
npmx.dev 包页面两次返回 HTTP 429，未把请求失败当作版本不存在的证据。
远端未发现 `silvermoon@0.5.0*` tags。

版本变更后的 root `pnpm check` 成功，包含 build、publint、typecheck、lint 与
test-ci。随后定向 CLI 测试 24/24 通过。使用 `pnpm pack`
只生成并检查本地 tarball：版本准确，包含 `dist/core/list-ideas.js` 与源码映射、
`dist/builtins/skill.silvermoon.car` 和内置清单，运行依赖无私有 core 包；
检查后已删除本地 tarball。未调用 publish。
