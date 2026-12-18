---
kind: upgrade-guide
description: "新增的 `team-roles` 包存储持久团队角色并由它们派生内部 `role-<id>` Agent preset，新增一段模型可见的提示词节和一个 `internal` preset 标记；任务板在 `team/task` 版本 3 上新增阻塞与失败任务，并加入由配置开关控制的审批等待。"
---

# 团队角色派生内部 Agent preset

[English](guide.md) | 中文

## 变更

新包 `@deepseek-ai/dsh-team-roles` 拥有团队助理派发工作所依据的角色。它注册 Cordis 服务 `ctx.teamRoles`，打开存储域 `team_roles`（版本 1，一张 `roles` 表），并在该域首次为空时写入四个内置角色——`requirements`、`designer`、`developer`、`tester`。已存在的记录永远不会被种子覆盖。

每条记录编译为 Agent preset `role-<id>`：角色说明作为 persona 前缀，工具由其能力开关选择。编辑和重置按 `revision` 做 compare-and-set：过期的请求以 `TEAM_ROLE_STALE_REVISION` 失败且不写入任何内容，Agent 保留它已加入的修订。

- `base` bundle 紧跟 `tool-agent-team` 挂载 `team-roles` 行，因此每个 Session 都会读到一段固定的 `team:roles` 提示词节（约 70 个词），系统提示词也新增 `TEAM_ROLES` 节顺序。`PresetDefinition` 与 `@deepseek-ai/dsh-agent-preset` 接受 `internal?: boolean`；Session 的 preset 名册会省略内部 preset。
- `team/task` 记录升为版本 3，`agentTeam` 投影升为状态版本 8。版本 2 记录仍可读取，且折叠时不带标注；更早的检查点从日志重建而不是就地迁移。没有降级路径：旧构建会在未知记录版本处停止。
- 任务 action 新增 `block`、`unblock`、`fail` 与 `retry`。`block` 必填 `reason`，并接受 `external`（默认）或 `waiting-input` 的 `blocked_kind`；`waiting-approval` 只由审批等待写入。`retry` 仅限 Lead，把失败任务转回 pending。只有 completed 任务满足依赖。
- 任务视图新增 `ownerRole`、`blockedKind`、`blockedReason` 与 `failure`；`ownerRole` 在可观测时记录负责人的组合 Agent preset，仅作展示，从不作为鉴权依据。
- `autoBlockOnApproval`（默认 `false`）在负责人的 `approval/request` 或 `user-questions/request` 挂起期间，把其进行中的任务以 `waiting-approval` 标记为阻塞，并在之后交回进行中。正式发布的 `web-app` bundle 会开启它。

受影响范围：编写 preset 组合或渲染 preset 名册的 profile，替换 base bundle 补丁的部署，以及读取 `agentTeam` 任务视图或调用 `team_task_update` 的客户端。

## 迁移

1. 运行 `pnpm install`，然后启动 `dsh`，确认它没有报告缺失插件。基于正式发布的 `base` bundle 构建的 profile 无需修改。
2. 自行组合插件列表的 profile 在 Team 相关行之后挂载 `@deepseek-ai/dsh-team-roles`。本包从自己的 manifest 解析它所编译的插件行。
3. 从其他来源读取 preset 的客户端，在提供 Session preset 时过滤掉声明 `internal: true` 的 preset。
4. 没有已存储的 Session 需要迁移：更早的检查点从日志重新折叠，本次发布此前写下的任务记录保持原样。
5. 按任务状态分支的客户端要处理 `blocked` 与 `failed`，并把四个新视图字段视为可选。
6. 不希望标注等待的部署可在补丁中设置 `autoBlockOnApproval: false`。正式发布的 `web-app` bundle 会开启它，因此任务板应把等待中的任务显示为阻塞而不是进行中。
7. `ctx.teamRoles.update`、`reset`、`retryPreset` 与 `list` 是 Remote 方法，尚未随附 UI；修改角色需直接调用该服务。
