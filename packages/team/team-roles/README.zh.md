---
description: "定义持久的团队角色，以及由它们派生的 role-<id> Agent preset。"
kind: "package-reference"
---

# @deepseek-ai/dsh-team-roles

[English](README.md) | 中文

## 概述

`dsh-team-roles` 存储团队助理派发工作所依据的角色——内置 `requirements`、`designer`、`developer`、`tester`——并把每条存储记录编译成其 agent 运行的 Agent preset `role-<id>`。角色只需编辑一次，该角色之后启动的每个队友都以新的说明和工具能力开始，而已经在运行的 agent 保留其加入时的修订。记录按 `revision` 做 compare-and-set，因此两个并发编辑不会彼此静默覆盖。派生的 preset 是内部的：它们从不出现在供人选择的 preset 选择器中。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与后续工作](#known-limitations-and-deferred-work)
- [开发者说明](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

在已经提供存储后端、preset 注册表和系统提示词服务的组合中挂载这一行；正式发布的 base bundle 会在 `tool-agent-team` 之后挂载它。

### 何时选择它

当 agent 应当是说明与能力由部署方拥有的专家、而不是所有人共用一个 preset 时，选择它。本包拥有角色记录和由它们派生的 preset；列出角色与按角色派发的工具位于 [`tool-team-roles`](../tool-team-roles/README.zh.md)，任务指向谁仍由 Lead 决定。没有本包时，Session 直接从名册中选择任意 preset，也不存在任何角色记录。

### 最小配置

```yaml
- id: team-roles
  name: '@deepseek-ai/dsh-team-roles'
```

插件没有任何配置字段；每个值都存放在存储的记录中，并通过服务编辑。本包从自己的 manifest 解析它所编译的插件行，因此挂载它的组合不需要为 `dsh-persona`、`dsh-tool-fs` 或其他被编译的插件再写行。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节——点击展开</summary>

启动时打开 `team_roles` 域（版本 1，一张以 `TeamRoleId` 为键的 `roles` 表），拒绝 `id` 与其键矛盾的存储记录，写入每个缺失的内置角色，并为每条记录挂载一个派生 preset。记录是唯一真相：没有任何路径直接编辑 preset，也没有 preset 会活得比编译它的记录更久。

编辑或重置是一次事务。在角色的串行槽内，记录先按 `revision` 做 compare-and-set 写入——`expectedRevision` 不符时以 `TEAM_ROLE_STALE_REVISION` 失败且不写入任何内容——之后才替换编译出的 preset：上一修订卸载，新修订挂载，并记录其激活诊断。挂载失败不会回滚记录；角色视图在此期间报告 `broken`，直到 `retryPreset` 重新挂载。`ready(presetId)` 等待进行中的重挂载，派发方因此在编辑落定后挂载。

扩大权限范围的写入必须带上人的确认。在提交记录之前，服务会比较存储记录与本次写入将要提交的记录的 dangerous 能力集合：该集合为 `filesystem: 'readwrite'`、`bash: true` 与 `web: true`。`skills` 与 `model` 不在其中，因为读取技能目录不带来变更、模型选择也不改变可达范围。当集合变大时，`update` 与 `reset` 要求 `confirmAddedCapabilities` 恰好列出新增的能力——缺失列表、多写一个名字、重复的名字或过期对话框的列表都会以 `team-roles/confirmation-required`（一个 `RemoteError`，details 携带 `added` 与 `confirmed`）失败，且记录的 `revision` 保持不变。降低或保持该集合、或只改 `name`、`description`、`instructions`，都无需确认。导出常量 `TEAM_ROLE_CONFIRMATION_REQUIRED` 正是这个 wire code 的名字。规则在服务端，客户端对话框只是调用方之一：Host 调用方或将来的模型工具都无法在不列出新增能力的情况下扩大范围。

编译器是记录的纯函数。基础行为每个角色 agent 提供相同的上下文——角色说明作为 persona 前缀、agent instructions、时间上下文、压缩、待办跟踪、subagent 控制——能力开关选择其余的行。

| 源码 | 职责 |
| --- | --- |
| [`src/index.ts`](src/index.ts) | `TeamRoleRegistry` 服务、编辑事务、preset 重挂载 |
| [`src/spec.ts`](src/spec.ts) | `team_roles` 域与严格记录 schema |
| [`src/compiler.ts`](src/compiler.ts) | 记录到 `PresetDefinition` 的行 |
| [`src/defaults.ts`](src/defaults.ts) | 四个内置角色与种子查找 |
| [`src/types.ts`](src/types.ts) | 品牌化的角色 id、记录、能力开关和客户端视图 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [Agent Teams 子系统](../../../docs/subsystems/agent-team.zh.md#roles) — 角色与共享任务板的关系。
- [Preset 注册表](../../preset/agent-preset-registry/README.zh.md) — 挂载、修订与内部 preset 的名册规则。
- [团队分组](../README.zh.md) — 团队组合所挂载的包。

-----

<a id="model-experience"></a>
## 模型体验

### 角色提示词节

#### 模型看到的内容

组合挂载本包的每个 Session 都会读到固定的 `team:roles` 提示词节：内置角色名称、每个角色携带自己的说明并选择自己的文件系统、shell、web 与 skill 范围，以及角色 agent 保留其启动时的定义。该节不包含任何记录内容，因此编辑角色改变的是 agent 的 persona 和工具，而不是这段文字。

#### Token 影响

一段约 70 个词的固定提示词节，在该部署的每个 Session 中完全相同；此外还有角色 agent 的 persona 前缀中的角色说明。

#### KV Cache 影响

该节属于可复用的请求前缀，并在各轮之间保持不变；一次编辑只改变下一个角色 agent 的 persona。

## 已知限制与后续工作

<a id="known-limitations-and-deferred-work"></a>

这些限制描述部署目前还无法用角色完成的事情，以及当前行为在哪里停止。

- **没有角色编辑工具**——模型可以列出并派发到角色，但不能创建、编辑或重置角色；只有 Host 调用方能访问该服务，而正式组合未暴露此类命令。
- **没有任务声明角色**——任务记录不要求角色，也不存在自动派发；Lead 在派发时用 `delegate_to_role` 选择角色。
- **没有删除**——记录可以更新和重置但不能移除；一条私有删除路径留给将来拥有该操作的功能。
- **编辑不会迁移运行中的 agent**——agent 在生命周期内保留它加入时的修订，因此操作者需要等队友完成，编辑才能到达它。
- **模型选择只在派发时生效**——`capabilities.model` 不生成插件行；[`delegate_to_role`](../tool-team-roles/README.zh.md)把它作为子代理的初始模型，并且只在声明该能力时接受覆盖。
- **挂载失败只报告不修复**——无法挂载的 preset 保留已提交的记录，并持续报告 `broken`，直到调用 `retryPreset`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者的工作上下文——点击展开</summary>

编译出的行指向本包声明为依赖的插件包，因为 Loader 从本包所在位置解析它们。因此向编译出的 preset 增加一行就要在这里增加一个依赖，而 base bundle 只保留一个 `team-roles` 挂载。

</details>
