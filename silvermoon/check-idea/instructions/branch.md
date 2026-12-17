你需要让仓库的 Silvermoon
primary 配置与当前分支的跟踪、同步关系满足下列 Rules。需要集成并发历史时采用获授权的普通 Git 操作并保留双方历史，不擅自移动分支或更改 primary 来绕过检查。
topic branch 与 linked
worktree 也必须跟踪配置 primary 的远端分支，不能跟踪同名远端
topic；检查时工作区须洁净，HEAD 须等于观察到的 primary tip，而非仅包含它。
修改跟踪前确认项目约定与目标；topic 推送显式指定目标，不用 `push -u` 改回跟踪
topic，也不依赖裸 push。仍按项目既有 PR／family branch 流程集成到 primary，
再同步检查分支；只推 topic 不满足此门禁，约定冲突时报告阻塞。
若 squash／rebase 集成后原 topic 不能快进到 primary tip，保留原分支历史，
在另一个跟踪 primary 且 tip 对齐的 attached worktree 用 `--repo <path>` 检查，
不重置或改写原 topic。
Check 本身只观察、不执行 Git 操作。用户要求创建或推进 Idea 时，Agent 按 Silvermoon
Skill 的任务授权主动执行范围内的普通提交、推送及既定 family branch／primary
同步，无需逐次询问；用户明确的只读或不推送限制优先。不绕过分支保护，不重写共享历史。
远端不可用、目标不明确或观察不确定时明确报告，不将本地旧快照冒充远端最新事实。
