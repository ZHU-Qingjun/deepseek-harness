---
description: "dsh Web 客户端的 CueFlow 面板：一个侧栏入口和一个主面板，按变更流顺序把工作区文件列为预测的变更点。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-cue-flow

[English](README.md) | 中文

## 概述

CueFlow 是仿照 Trae CN 的 CueFlow 视图做的面板。它位于侧栏固定入口区，点击后打开主面板，把主视图当前 Session 的工作区文件按顺序列为变更点，每行一个，并带有当前变更点、单点采纳与全部采纳工具栏。

面板通过 `workspaceFiles` Remote 读取工作区根，不写入任何文件。变更点由列出的文件名推导，不是真实 Cue-Pro 模型预测的注释或修改建议。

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

打开侧栏的 **CueFlow** 入口。面板显示预测变更流摘要、当前步骤和每个变更点。点击行或其序号可切换当前点，**采纳** 或 **拒绝** 标记为已处理，**采纳全部** 一次处理所有点；**上一个** 与 **下一个** 在当前点之间循环移动；**刷新** 会重新列出工作区根。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节——点击展开</summary>

- `src/client/index.ts` 在 `sidebar.panellist.fixed` 注册侧栏行，并在 `main` 键控插槽的 `cue-flow` 键下注册主面板。
- `src/client/flow-controller.ts` 持有快照状态存储、从工作区列表推导变更点，并保存采纳、拒绝和导航动作。
- `src/client/CueFlowPage.tsx` 使用宿主主题 token 和语言字典渲染面板。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [ui-sidebar](../ui-sidebar/README.zh.md)——导航外壳与它的 `sidebar.panellist.fixed` 入口列表。
- [ui-layout](../ui-layout/README.zh.md)——布局所有者，其 `main` 键控 slot 渲染被选中的面板。

-----

<a id="model-experience"></a>
## 模型体验

无：本包只是浏览器侧面板，不注册任何模型面。

#### KV 缓存影响

无；本包既不装配也不发送提供方请求。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- 每个变更点对应一个列出的文件名，而不是 diff；采纳只在本地标记为已处理，不会写文件。
- 列表只在刷新面板时读取，不会随每次工作区变更更新。
- 没有注册键盘命令打开面板，请使用侧栏入口。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文——点击展开</summary>

无。

</details>
