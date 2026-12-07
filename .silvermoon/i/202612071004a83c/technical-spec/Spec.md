# 核心设计

> 本文件是 `technical-spec`
> 阶段的核心设计模板（非机器强制），与同目录的
> [Supplemental.md](./Supplemental.md)（补充设计）配套使用。默认
> `consensus`：聚焦回答 `research-scope`
> 中标记为「用户关注」的问题并给出调研结果，提交后请用户重点审阅并接受。

## 用户关注的问题（调研结果）

<!-- 逐条回应 research-scope 中标记为 [x]（用户关注）的问题，给出调研结果与结论。 -->

### 本地发现与输出契约

- `silvermoon list-ideas [--repo <path>] [--json]`，拒绝位置参数及其他命令的选项。
  `--help` / `-h` 提供用途、选项与示例。沿用全局 stdout/stderr 和退出码约定。
- 以当前目录或相对当前目录解析的 `--repo` 为项目根，不搜索父目录，不要求 Git、
  config、hook 或 IPAB 状态；在载入内置清单或创建运行器之前返回。
- 只读取 `.silvermoon/i/` 直接子目录及其 `events.jsonl`，按 ID 字典序升序，
  不递归读取阶段文件，不执行每个 Idea 的 Check。
- JSON 为
  `{"ideas":[{"id":"202612071004a83c","alias":null,"abandoned":false}]}`。
  `id` 是可直接传给 `check-idea` 的完整目录 ID；`alias`
  是最后一次设置值或 null；
  `abandoned`
  由日志推导，支持 resume。全部 Idea 都列出；不宣称阶段或同步有效性。
- 人类输出为制表符分列的 `ID / ALIAS / STATUS`，别名空值显示 `-`，
  状态为 `active` 或 `abandoned`。脚本使用 JSON。

### 空值、错误与安全边界

- 所选根目录必须存在且为目录；缺少 `.silvermoon`、`i` 或空 `i` 是成功空列表。
  人类提示 `No Ideas found.`，JSON 为 `{"ideas":[]}`。
- `i` 的任何异常条目（包括非目录、无效 ID）、缺失日志、无效编码／规范／Schema
  或读取失败都令整体失败：退出 1，stderr 诊断，不输出部分结果。参数错误退出 2。
- 根目录规范化后逐层 lstat，拒绝
  `.silvermoon`、`i`、Idea 目录与日志上的链接及非正规对象，
  不跟随它们读取外部文件；沿用核心普通文件读取时的容量与并发修改校验。
  这是本地文件发现，不提供敌对进程并发改写路径时的原子快照保证。
- 不解析项目配置，不调用 Git、网络、IPAB，不写项目或日志；原有命令行为保持不变。

## 当前状态

材料与实现尚未提交／接受／同步；未获得 Git 写操作授权，未记录虚构 tree 或事件。
最终接受仍由用户完成。
