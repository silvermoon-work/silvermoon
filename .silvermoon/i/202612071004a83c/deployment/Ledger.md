# 部署记录（Ledger）

> 本文件是 `deployment`
> 阶段的主入口台账模板（非机器强制），用于记录“部署了哪些东西、验了哪些东西”，可按需调整或在本目录增设支撑文档。默认
> `consensus`：先在既有运维授权下由 Agent
> 自测实际部署结果，提交后由用户亲手操作验证并明确接受，再记录 `deployment` 的
> `accept`（`authority: "user"`）。Check 不会判断部署报告或运行结果的真实性。

## 部署内容（部署了哪些东西）

仅当前 Windows 工作区本地构建的 `silvermoon/cli/dist/main.js`；
没有部署远端、发布 npm、替换全局 CLI 或产生新 commit。
已安装 CLI 0.5.0-rc.2 未改动，验收必须使用下述构建入口。

## Agent 自测记录（验了哪些东西）

新增构建产物自动化测试通过：复制不含 `builtins` 的运行目录，
用 Node 执行 `list-ideas --repo <fixture> --json`，得到精确 ID／null
alias／false abandoned，
无 stderr、无新增 IPAB 状态。当前仓库直接运行人类／JSON／帮助三条命令均退出 0，
显示 `202612071004a83c`，alias 为 null、abandoned 为 false；
三条命令前后全部 `.silvermoon` 文件 SHA-256 列表一致。
既有完整 CLI 离线资产测试的超时限制详见 implementation 台账，未伪称通过。

## 用户验收指引

在仓库根执行（使用项目 Node）：

```powershell
node .\silvermoon\cli\dist\main.js list-ideas
node .\silvermoon\cli\dist\main.js list-ideas --repo . --json
node .\silvermoon\cli\dist\main.js list-ideas --help
```

预期列出 `202612071004a83c`，JSON 为
`{"ideas":[{"id":"202612071004a83c","alias":null,"abandoned":false}]}`；
无项目或事件写入。详细用例见 `../test-spec/cases/TC-04.md`。
用户尚未亲手验收或接受；生命周期未提交／接受／同步，
最终接受不能从 Agent 自测或测试通过推断。
