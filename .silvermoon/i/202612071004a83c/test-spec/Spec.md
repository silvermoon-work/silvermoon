# 测试规格（索引）

> 本文件是 `test-spec`
> 阶段的测试用例索引模板（非机器强制），每条测试用例请单独建立一个文件（例如
> `cases/<case-id>.md`，参考
> [cases/TC-01.md](./cases/TC-01.md)），在各自文件内写明前置条件、操作步骤与预期结果。默认
> `delegated`：允许 Agent 在真实评审后完成接受，但仍须依次记录 `submit` 与
> `accept`；若项目配置为 `consensus`，则由用户接受。

## 公共测试环境与前置条件

使用项目指定 Node 26.14.0 与 pnpm 11.28.12；依赖已安装，先构建 core 与 CLI。
测试夹具位于项目 `.test-work` 下并清理，不要求项目 config 或 Git 提交。
测试文件：`silvermoon/core/test/list-ideas.test.ts` 与
`silvermoon/cli/test/list-ideas.test.ts`。工作流事件未提交／接受，不以测试通过替代接受。

## 实现测试（自动化）

<!-- 承接 test-scope 的分组结构，逐条链接到独立用例文件。 -->

- [TC-01：本地发现与只读](./cases/TC-01.md)
- [TC-02：错误与路径边界](./cases/TC-02.md)
- [TC-03：CLI 与自包含构建](./cases/TC-03.md)

## 部署测试（端到端／手工）

- [TC-04：用户最终验收](./cases/TC-04.md)
