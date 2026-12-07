# 补充设计

> 本文件是 `technical-spec` 阶段的补充设计模板（非机器强制），与同目录的
> [Spec.md](./Spec.md)（核心设计）配套使用，用于记录 Agent
> 认为有必要调研、但不在用户关注范围内的其他问题调研结果。

## 其他补充问题（调研结果）

<!-- 逐条回应 research-scope 中标记为 [ ]（非用户关注但 Agent 认为有必要调研）的问题，给出调研结果与结论。 -->

### 复用核心与自包含交付

核心新增 `listIdeas`，复用 `validIdeaId`、严格 UTF-8 `text`、
`parseFlatEvents`（含 v1/v2 信任 Schema 和日志生命周期校验）、`flatHistory`、
`absent`、`regular` 和 `readRegular`，避免另写宽松解析器。
不调用会扫描全部材料或要求 Git/config 的 `readProject`。

CLI 已将私有 core 作为开发依赖，不能把它直接留作已发布 CLI 的运行依赖。
构建使用现有 TypeScript 编译器将 core 编入 `dist/core`（源码内联映射），
把 CLI 的该运行时导入指向本地 `core/list-ideas.js`；无新增依赖或框架。
构建产物测试复制不含 `builtins` 的运行目录，验证无需清单与 IPAB 状态。

目录链接测试使用 Windows junction（非 Windows 使用目录符号链接），
不依赖 Windows 文件符号链接权限。日志位置同样拒绝链接；
阶段目录链接不遍历，也不在此命令中校验。
