---
description: "dsh web 客户端侧边栏中的智能体团队工作区：团队、团队助理、职能成员、Agent Flow 与团队规范。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-team-workspace

[English](README.md) | 中文

## 概述

在侧边栏选择**智能体团队**即可创建并配置团队：统筹工作的团队助理、它派发工作的职能成员、按顺序驱动这些成员的可复用 Agent Flow，以及每位成员都需遵守的团队规范。Host 提供 `teamWorkspaces` Remote 时该入口才出现。团队工作区存储的是配置；共享任务板与队友对话仍在各自的包中。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

页面在左侧栏列出所有存储的团队，并展示所选团队的标题、目标与四个标签页：**任务**、**成员**、**Agent Flow** 和**团队规范**。没有任何团队时，页面提供创建表单，询问团队名称与目标；创建团队的同时也会分配一名团队助理。

**成员**标签页先显示团队助理，再显示职能成员列表，并提供**打开团队助理对话**：首次点击会在第一个工作区的目录中创建 Session，将其链接到团队并打开对话；之后点击会重新打开已链接的对话。已链接的团队会在按钮旁显示**团队助理对话**状态。成员卡片展示成员名称、标记（团队助理或职能成员）、身份预设、职责说明，以及设置后的带教导师。打开卡片会显示其资料：名称、职责说明、身份预设、导师、模型偏好、以逗号分隔的技能白名单和写入权限开关。团队助理不能被移除。保存时若他人已移动修订号，页面会显示过期提示与重新加载按钮，抽屉保留编辑内容以便再次保存。

**Agent Flow** 标签页为每条流程显示一张卡片：触发方式（手动运行，或读者设定的 cron 表达式）、流程说明和按顺序排列的步骤，每一步都指明负责成员以及执行前是否需要人工确认。卡片中的编辑器可修改流程名称、说明、触发方式和步骤，包括增删步骤；编辑器中新增的步骤默认使用成员列表的第一位成员，保存触发方式时会注册或清除它的 Host 定时任务。运行中的步骤在**标记完成**旁有一个产物输入框：以逗号分隔的路径会合并进该步骤的产物，而**任务**标签页会列出每次运行产出的不重复路径。

**团队规范**标签页编辑团队每位成员都遵守的规则。保存规范与其他写入一样，按页面读到的修订号做 compare-and-set。

**任务**标签页按最新优先列出团队的流程运行记录，每条带状态与已完成步骤数，并说明团队任务板所在位置：在对话中开启智能体团队协作后，团队助理拆分出的任务会写入共享任务板，并在该对话的 Session 面板中显示。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

Host 部分是一个空的 `apply`，仅用于让该包在 Loader 中占一行，以便客户端模块系统为浏览器部分提供服务。浏览器部分把 `TeamWorkspacePage` 注册为键为 `team-workspace` 的 `main` 面板，并把选择它的启动入口注册到侧边栏的 `sidebar.panellist.fixed` 列表，且仅在 `remote.teamWorkspaces` 存在时注册：侧边栏会在面板列表及其 More 菜单之后、工作区浏览器之前渲染该列表，因此启动入口始终显示、无法取消固定，也不会进入 More 菜单。页面状态由 `TeamWorkspaceController` 持有：一次 `teamWorkspaces/list` 读取填充团队列表，创建、更新、成员与流程写入会把返回的工作区折回同一状态。每次写入都携带页面读到的修订号，因此 Host 会以 `TEAM_WORKSPACE_STALE_REVISION` 拒绝过期编辑，页面转而要求重新加载而不是覆盖。每个表单各自持有草稿，创建表单与成员抽屉会在保存进行中保留输入文本。

| 文件 | 职责 |
|---|---|
| [`src/client/index.ts`](src/client/index.ts) | 字典、main 面板注册与侧边栏启动入口 |
| [`src/client/team-workspace-controller.ts`](src/client/team-workspace-controller.ts) | Remote 读写、状态与注入接口 |
| [`src/client/TeamWorkspacePage.tsx`](src/client/TeamWorkspacePage.tsx) | 页面：团队列表、空状态与所选团队主体 |
| [`src/client/TeamWorkspaceBody.tsx`](src/client/TeamWorkspaceBody.tsx) | 标题、标签行与当前标签页的面板 |
| [`src/client/TeamMembersPanel.tsx`](src/client/TeamMembersPanel.tsx) | 成员列表、添加成员表单与成员卡片 |
| [`src/client/TeamMemberDock.tsx`](src/client/TeamMemberDock.tsx) | 成员资料抽屉 |
| [`src/client/TeamFlowsPanel.tsx`](src/client/TeamFlowsPanel.tsx) | 流程卡片、步骤列表与流程编辑器 |
| [`src/client/TeamNormsPanel.tsx`](src/client/TeamNormsPanel.tsx) | 团队规范编辑器 |
| [`src/client/locales.ts`](src/client/locales.ts) | 八种语言的页面文案 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [团队工作区服务](../../team/team-workspace/README.zh.md) — 本页面读写的 Host 记录与 Remote。
- [团队角色面板](../ui-settings-team-roles/README.zh.md) — 成员运行所依据的内置身份预设。
- [共享任务板](../ui-agent-team/README.zh.md) — 任务标签页指向的团队任务板。

-----

<a id="model-experience"></a>
## 模型体验

无：本浏览器页面不注册任何面向模型的输入，它编辑的工作区用于配置团队，而向这些成员派发工作的模型工具属于各自的包。

#### KV 缓存影响

无直接影响；本页面不添加模型可见输入。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- **没有自动执行步骤** — 页面可以开始一次运行，并由你确认或标记每一步；把步骤派发给对应成员尚未在此实现。
- **没有计划投递** — 流程的定时触发方式只保存读者设置的 cron；向计划服务注册该计划尚未在此实现。
- **只有团队助理有链接对话** — 团队助理通过工作区记录链接到一个 Session；职能成员仍通过其 Session 的 Subagent 树运行，而不是页面创建的对话。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者上下文 — 点击展开</summary>

无。

</details>
