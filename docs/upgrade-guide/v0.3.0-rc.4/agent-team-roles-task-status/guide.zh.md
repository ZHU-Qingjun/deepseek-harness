---
kind: upgrade-guide
description: "新增的 `team-roles` 包存储持久团队角色并由它们派生内部 `role-<id>` Agent preset；任务板在 `team/task` 版本 3 上新增阻塞与失败状态；`tool-team-roles` 新增仅 Lead 可用的角色派发与 `team-lead` preset；`tool-ask-user` 新增默认仅根可调的调用规则。"
---

# 团队角色派生内部 Agent preset

[English](guide.md) | 中文

## 变更

- `@deepseek-ai/dsh-team-roles` 存储四个内置角色（`requirements`、`designer`、`developer`、`tester`），各自带说明、能力开关和可选模型。每条记录编译为内部 Agent preset `role-<id>`；Session 的 preset 名册会省略内部 preset。
- `team/task` 记录升为版本 3，`agentTeam` 投影升为状态版本 8。版本 2 记录仍可读取；更早的检查点从日志重建。没有降级路径。
- 任务 action 新增 `block`、`unblock`、`fail` 与 `retry`。`block` 必填 `reason`，并接受 `external` 或 `waiting-input`；`waiting-approval` 只由审批等待写入。`retry` 仅限 Lead，把失败任务转回 pending 并清除 owner。只有 completed 任务满足依赖。
- 任务视图新增 `ownerRole`、`blockedKind`、`blockedReason` 与 `failure`；`ownerRole` 仅作展示，从不作为鉴权依据。`autoBlockOnApproval`（默认 `false`，由 `web-app` bundle 开启）在审批或提问等待期间把进行中的任务标记为 `waiting-approval`。
- `@deepseek-ai/dsh-tool-team-roles` 为已启用 Team 树的所有成员新增 `list_team_roles`，并只对根 Lead 提供 `delegate_to_role`。派发以 `role-<id>` 启动一个全新的队友，并创建或改派它的共享任务。`base` bundle 在 `team-roles` 之后挂载该行。
- `web-app` bundle 新增第六个 preset `team-lead`：标准工具集、Lead persona，以及新 `TEAM_LEAD_POLICY` 顺序上的固定 `team:lead-policy` 段落，并复制到 `sdk-preset`。
- `@deepseek-ai/dsh-tool-ask-user` 新增 `rootOnly`，默认 `true`。来源为 subagent 的调用方会在任何问题发出前失败，并被告知经由它的 Lead 转达问题。`rootOnly: false` 放行调用，而 `ctx.userQuestions` 仍以 `DELEGATED_CALLER` 拒绝存活的子级。
- `delegate_to_role` 仅在角色声明 `capabilities.model` 时接受 `model`，并以 `agentOptions.model` 传入子代理。
- `@deepseek-ai/dsh-client-ui-settings-team-roles` 在侧栏新增独立的**团队角色**入口，位于新增的 `sidebar.panellist.fixed` 区域（面板列表与工作区区域之间），编辑只影响新会话与新派发；共享任务新增按会话保留的状态筛选与按角色显示的负责人，失败任务改记为失败。

受影响范围：编写 preset 或角色组合的 profile，渲染名册或任务视图的客户端，以及依赖子代理调用 `ask_user_question` 的部署。

## 迁移

1. 运行 `pnpm install`；基于正式发布 `base` bundle 的 profile 无需修改。
2. 自定义 profile 在 Team 相关行之后挂载 `@deepseek-ai/dsh-team-roles`；需要角色派发时再加上 `@deepseek-ai/dsh-tool-team-roles` 和本地 `spawn` 提供方。
3. 从其他来源读取 preset 的客户端省略 `internal: true` 的 preset，处理 `blocked` 与 `failed`，并把四个新视图字段视为可选。
4. 没有已存储的 Session 需要迁移：更早的检查点重新折叠。
5. 不希望标注等待的部署设置 `autoBlockOnApproval: false`。
6. 设置 `rootOnly: false` 可恢复 `ask_user_question` 之前的放行行为。
7. 正式发布的 `web-app` bundle 已挂载团队角色入口；自定义客户端 bundle 需加上 `@deepseek-ai/dsh-client-ui-settings-team-roles`，由它注册 `sidebar.panellist.fixed` 入口与 `team-roles` 主面板。替换侧栏外壳的实现在渲染 `sidebar.panellist` 时也必须渲染 `sidebar.panellist.fixed`，否则该入口会消失。`ctx.teamRoles` 本身仍只有 Remote。
