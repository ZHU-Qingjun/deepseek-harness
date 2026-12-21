---
description: "暴露团队角色目录，让根 Lead 把工作派发给角色的派生 preset，并给 Lead 固定的派发指引。"
kind: "package-reference"
---

# @deepseek-ai/dsh-tool-team-roles

[English](README.md) | 中文

## 概述

`dsh-tool-team-roles` 把 [`dsh-team-roles`](../team-roles/README.zh.md) 中持久化的角色接到模型工作上。`list_team_roles` 展示部署可运行的全部角色，`delegate_to_role` 以角色的 `role-<id>` preset 启动一个全新的队友，并把它绑定到共享任务。两个工具只在团队模式开启时存在：目录对树内所有成员可见，派发只属于根 Lead。该包还提供固定的 `team:lead-policy` 提示词段落，由 `team-lead` preset 挂载，使 Lead 读到同一份关于派发顺序、并行边界和未解决任务结果的约定。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延后工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

在已经提供 `ctx.teamRoles`、`ctx.agentTeams`、`ctx.subagents` 和本地子代理提供方的组合中挂载一次工具；随附的 base bundle 在 `team-roles` 之后挂载本行。Lead 指引是独立的一行，供 `team-lead` preset 使用：

```yaml
- id: team-lead
  name: '@deepseek-ai/dsh-tool-team-roles/lead-policy'
```

默认提供方是 `spawn`。部署若要换到别处启动角色代理，把 `provider` 设为另一个已注册、支持 `agentPreset` 且不继承父对话的提供方。

### `list_team_roles`

按目录顺序返回一个紧凑 JSON 对象 `{ roles: [...] }`。每行包含 `id`、`name`、`description`、`capabilities`（`filesystem`、`bash`、`web`、`skills`，以及角色声明时的 `model`）、`builtin` 和 `order`。该工具对已启用树内的所有成员可见，只读取存储记录，不向任何 Session 日志追加内容。

### `delegate_to_role`

只有已启用树的根 Lead 能看到或调用该工具。

| 字段 | 含义 |
|---|---|
| `role` | `list_team_roles` 返回的角色 id |
| `brief` | 完整任务文本；新任务的 subject 取第一行 |
| `task_id` | 要改派的既有 pending 或 in_progress 任务，而不是新建任务 |
| `blocked_by` | 新任务开始前必须完成的依赖任务 id |
| `write_scopes` | 新任务的建议性工作区相对写入前缀 |
| `model` | 本次派发的模型 id；仅当角色声明了 model 能力时接受 |

未提供 `task_id` 时，调用会记录一个 pending 共享任务（subject 取 brief 第一行，description 取完整 brief，并带上提交的依赖与写入范围），随后启动角色代理，再把该任务改派给子代理，使其进入 `in_progress`。提供 `task_id` 时，先读取该任务，在子代理启动后改派。依赖未全部 `completed` 的任务会被记录但不启动代理；依赖完成后用它的 `task_id` 再次调用。启动失败时任务保持不变，错误中带有任务 id。

错误给出结果并保留可路由的 code：未知 id 为 `TEAM_ROLE_NOT_FOUND`，preset 缺失或损坏、提供方不可用为 `TEAM_ROLE_PRESET_UNAVAILABLE`，角色不允许的模型为 `TEAM_ROLE_MODEL_DENIED`，非根调用者为 `TEAM_LEAD_REQUIRED`，启动被拒时为 `ACTIVATION_LIMIT_REACHED` 或其他子代理失败。失败调用不会留下已启动却没有任务的代理：改派失败的子代理会在错误返回前停止。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部——点击展开</summary>

插件持有一个 `AgentToolRegistry`，与 Team 任务工具相同的动态逐 Agent 集合。在 `agent/created`、`subagent/start`、`team/mode` 事件和 `agent/disposed` 时重新计算每个存活 Agent 的工具名：已启用树的所有成员得到目录，根得到两个工具，团队模式关闭时不提供任何工具。调用工具时仍会检查当前模式，因此与模式切换竞争的调用会以 `TEAM_DISABLED` 失败，而不会触碰任务板。

派发在写入前完成校验：角色存在，preset 没有 `broken` 且 `ctx.teamRoles.ready(presetId)` 确认在途重挂载已经结束，提供方支持独立 preset。随后检查模型规则：传入 `model` 要求角色的 `capabilities.model` 存在，调用省略时使用角色自身的模型。只有这些通过后才会创建或读取任务。新任务从任务板检查就绪状态，未完成的依赖会返回 `{ started: false, role, taskId }` 且不启动激活。既有任务必须是 `pending` 或 `in_progress` 且就绪；终态会在任何代理启动前被拒绝。

激活传入 `agentPreset: role.presetId`、以角色显示名作为 label、brief 作为 prompt，并把解析后的模型作为 `agentOptions.model`。子代理不继承父对话。发布后，任务在读取到的 revision 上改派给 `activation.childId`；revision 过期、取消或发现失败都会在错误返回前停止这一次激活，因此调用方不会拿到没有任务的已启动代理。

`lead-policy` 是第二个 Cordis 插件。它在 `TEAM_LEAD_POLICY` 顺序上注册一个固定的 `team:lead-policy` 段落，紧跟 Team policy、位于角色目录段落之前。文本覆盖派发顺序、并行边界、最终答复前不得留下未完成的必需任务、`failed` 与 `blocked` 任务的处理，以及经由 Lead 的 waiting-input 闭环。

| 源文件 | 作用 |
| --- | --- |
| [`src/index.ts`](src/index.ts) | 工具注册、逐 Agent 门控与派发事务 |
| [`src/lead-policy.ts`](src/lead-policy.ts) | 固定 Lead 指引及其提示词段落 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [Agent Teams 子系统](../../../docs/subsystems/agent-team.zh.md#roles) — 角色记录、preset 派生与任务转移。
- [团队角色](../team-roles/README.zh.md) — 持久记录及其派生 preset。
- [Team 分组](../README.zh.md) — 团队组合挂载的包。

-----

<a id="model-experience"></a>
## 模型体验

### 角色目录与派发工具

#### 模型看到什么

目录工具的描述说明角色行携带什么。派发描述说明仅根可用、单层限制、角色代理不能启动代理、角色代理不能调用 `ask_user_question`、任务如何创建或改派，以及被阻塞或启动失败时留下什么。调用任一工具会返回目录行或派发结果；被拒绝的调用返回带 code 的错误文本。

#### Token 影响

目录结果每个角色一行 JSON，受部署的角色数量约束。两个工具 schema 出现在已启用树的每次请求中，派发结果给出角色、任务与子代理。

#### KV Cache 影响

团队模式开启时，目录与两个工具 schema 位于可复用请求前缀中。切换模式会改变该前缀；启动角色代理会按该角色当时的 revision 组合新前缀。

### Lead 指引段落

#### 模型看到什么

`team-lead` preset 增加约 200 词的固定指引：读取目录；按需求、设计、开发、测试派发；并行独立工作；必需任务未完成时不得答复；失败任务要重试、改派或说明；阻塞任务要与用户解决；waiting-input 问题要经 Lead 转达。

#### Token 影响

该段落在部署的每个 `team-lead` Session 中完全一致。

#### KV Cache 影响

该段落对 preset 稳定，位于可复用请求前缀中。编辑角色不会改变它。

## 已知限制与延后工作

<a id="known-limitations-and-deferred-work"></a>

- **只有一层** — 角色代理以自己的角色 preset 启动，该 preset 不包含本工具，因此不能再次派发。需要二层专家的 Lead 要在自己的树内完成该工作。
- **每次派发由 Lead 决定** — 任务没有声明所需角色，也没有自动派发；Lead 读取任务板后决定。
- **就绪是启动门槛** — 依赖未完成的新任务会被记录但不启动代理；依赖完成后 Lead 必须带 `task_id` 再次调用。
- **模型是角色能力** — 角色未声明模型能力时，派发不能为其选择模型，因为角色记录是该能力的来源。
- **没有角色 UI** — 本包不增加页面、筛选或角色标签；Host 调用方直接使用 `ctx.teamRoles`。
- **改派是唯一绑定方式** — 工具不会代子代理 claim 任务；Lead 的改派记录 owner，因此不要期待角色代理持有它从未发起的 claim。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文——点击展开</summary>

工具包依赖 `dsh-team-roles` 提供记录类型与错误类，依赖 `dsh-subagent` 提供激活约定。它不导入 Agent loop。提示词顺序名 `TEAM_LEAD_POLICY` 位于 `dsh-system-prompt`，因此即使部署不挂载本包，也仍然只有一张顺序表。

</details>
