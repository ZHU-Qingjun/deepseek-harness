---
description: "dsh Web 客户端侧栏上的团队角色面板：内置角色、它们的指令与能力开关，以及每个角色派生的预设。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-settings-team-roles

[English](README.md) | 中文

## 概述

在侧栏选择**团队角色**，即可查看这个部署运行的全部角色，编辑某个角色的名称、描述、指令与能力开关，恢复内置角色，并重试挂载失败的派生预设。编辑只对之后启动的成员生效；运行中的成员保留启动时的定义。入口只在 Host 服务 `teamRoles` Remote 期间存在。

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

每张角色卡展示名称、描述、能力标签、**内置**标记，以及派生预设无法组合出智能体时的诊断信息。**编辑**打开表单：名称、描述、指令、文件访问（无、只读、读写）、Shell 命令、联网检索、技能，以及可选模型。保存时若新增危险能力——读写文件、Shell 命令或联网检索——页面先要求明确确认。内置角色的**恢复默认**会先弹出确认框再丢弃编辑。角色预设无法组合期间显示**重试挂载**。若别人已经推进了该角色的版本，保存会显示过期提示，点**重新加载**重新读取角色。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节——点击展开</summary>

宿主半侧是一个空的 `apply`，只为让本包占一条 Loader 行，客户端模块系统据此送出浏览器半侧。浏览器半侧在 `remote.teamRoles` 存在期间把 `TeamRolesPage` 注册为以 `team-roles` 为键的 `main` 面板，并把选中它的入口注册进侧栏的 `sidebar.panellist.fixed` 列表：侧栏把该列表渲染在自己的区域里，位置在面板列表与其「更多」按钮之后、工作区浏览器之前，因此这个入口始终显示、不能取消固定，也不会出现在「更多」菜单里。页面状态放在 `TeamRolesController`：一次 `teamRoles/list` 读取填满各张卡片，`teamRoles/update`、`teamRoles/reset`、`teamRoles/retryPreset` 的结果回写到同一份状态。写入携带页面读到的版本，Host 因此能以 `TEAM_ROLE_STALE_REVISION` 拒绝过期编辑，卡片改为提示重新加载而不是覆盖。每张卡片自己持有草稿表单、风险确认与恢复确认。内置角色 id 写在 `builtin-roles.ts` 里，因为客户端包不得依赖 Host 包。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [ui-sidebar](../ui-sidebar/README.zh.md)——导航外壳、它的 `sidebar.panellist` 与 `sidebar.panellist.fixed` 列表，以及夹在两者之间的「更多」按钮。
- [ui-layout](../ui-layout/README.zh.md)——布局所有者，其 `main` 键控 slot 渲染被选中的面板。
- [team-roles](../../team/team-roles/README.zh.md)——Host 侧的角色注册表、角色记录，以及由记录派生的预设。
- [ui-primitives](../ui-primitives/README.zh.md)——本页渲染的按钮、输入框、开关与确认对话框。

-----

<a id="model-experience"></a>
## 模型体验

间接地，通过它编辑的记录所派生的 preset：角色指令会成为此后派发给该角色的每个成员的人格前缀。

#### KV 缓存影响

无；本包既不组装也不发送提供方请求。修改角色指令会改变之后以该角色启动的成员的前缀，从而使该成员的缓存从首个请求起失效。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- **任务行上的角色名随连接刷新**——共享任务与子智能体界面每个连接只读一次角色目录，因此改名要等到重连后才在那里生效。
- **不支持新建与删除**——页面编辑四个播种角色；新增角色仍是 Host 侧操作。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文——点击展开</summary>

无。

</details>
