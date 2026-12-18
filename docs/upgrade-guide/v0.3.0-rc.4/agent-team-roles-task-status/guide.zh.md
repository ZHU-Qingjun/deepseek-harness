---
kind: upgrade-guide
description: "新增的 `team-roles` 包存储持久团队角色并由它们派生内部 `role-<id>` Agent preset，新增一段模型可见的提示词节和一个 `internal` preset 标记。"
---

# 团队角色派生内部 Agent preset

[English](guide.md) | 中文

## 变更

新包 `@deepseek-ai/dsh-team-roles` 拥有团队助理派发工作所依据的角色。它注册 Cordis 服务 `ctx.teamRoles`，打开存储域 `team_roles`（版本 1，一张 `roles` 表），并在该域首次为空时写入四个内置角色——`requirements`、`designer`、`developer`、`tester`。已存在的角色记录永远不会被种子覆盖。

每条记录编译为 Agent preset `role-<id>`。该 preset 把角色说明作为 persona 前缀，并根据记录的能力开关选择文件系统、shell、web 和 skill 工具。编辑和重置按 `revision` 做 compare-and-set：过期的请求以 `TEAM_ROLE_STALE_REVISION` 失败且不写入任何内容，已经加入某个修订的 Agent 保留该修订。

其他对外可感知的变更：

- 正式发布的 `base` bundle 紧跟 `tool-agent-team` 挂载 `team-roles` 行，因此基于该 bundle 的 profile 的每个 Session 都会读到一段新的固定 `team:roles` 提示词节（约 70 个词），系统提示词也新增 `TEAM_ROLES` 节顺序。
- `PresetDefinition` 接受 `internal?: boolean`，`@deepseek-ai/dsh-agent-preset` 接受同名的配置字段。标记为内部的 preset 会从供人选择 Session preset 的 Remote `list` 名册中省略；`resolve`、`read`、`mount` 与组成清单仍可访问它。
- 本次发布不改变 Session 格式：`team/task` 记录仍为版本 2，`agentTeam` 投影仍为状态版本 7。没有任何已存储的 Session、检查点或任务记录需要迁移。

受影响范围：编写 preset 组合或渲染 preset 名册的 profile 与补丁，以及自行提供 base bundle 补丁替代品的部署。

## 迁移

1. 运行 `pnpm install`，然后启动 `dsh`，确认它没有报告缺失插件。基于正式发布的 `base` bundle 构建的 profile 无需修改。
2. 自行组合插件列表、而不给正式发布的 bundle 打补丁的 profile，如果希望获得角色 preset，应在 Team 相关行之后挂载 `@deepseek-ai/dsh-team-roles`。本包从自己的 manifest 解析它所编译的插件行，因此这些行不需要额外配置。
3. 渲染 preset 名册的客户端无需改动。若它从其他来源读取 preset，在提供 Session preset 时应过滤掉声明 `internal: true` 的 preset。
4. 目前还没有编辑角色的入口：`ctx.teamRoles.update`、`reset`、`retryPreset` 与 `list` 是 Remote 方法，尚未随附 UI。在该 UI 上线之前需要修改角色的部署必须直接调用该服务。
