---
description: "持久的智能体团队工作区：团队助理、职能成员、Agent Flow 与团队规范。"
kind: "package-reference"
---

# @deepseek-ai/dsh-team-workspace

[English](README.md) | 中文

## 概述

`dsh-team-workspace` 为每个智能体团队工作区存储一条持久记录：负责统筹其他成员的团队助理、它派发工作的职能成员、按顺序驱动这些成员的可复用 Agent Flow、每位成员都需遵守的团队规范，以及这些流程的运行记录。`ctx.teamWorkspaces` 服务通过 `workspace` Remote 读写这些记录，每次写入都按工作区修订号做 compare-and-set。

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

工作区保存读者在智能体团队界面中搭建的团队配置。团队助理是该工作区唯一的交互入口，无法被删除。职能成员携带它运行的身份预设、带教它的导师、模型偏好、技能白名单和写入权限开关。流程列出按顺序排列的步骤，每一步指定一位成员，并说明执行前是否需要人工确认；流程的触发方式为手动，或由读者设定的定时计划。`syncFlowSchedule` 把该定时计划注册到 `ctx.schedule`——由它按 cron 向团队助理对话发送提示——并在触发方式改为手动时清除；流程保存该定时任务 id，以便后续编辑清除同一任务。Agent Flow 的步骤可以记录它产出的产物路径：`advanceFlowRun` 把传入的路径合并进该步骤的 `artifacts`，一次运行产出的不重复路径就是它的交付物，而该字段出现之前存储的工作区加载时不含产物。工作区还可以链接到团队助理工作的对话：`linkAssistantSession` 设置或清除该 Session 引用，而该字段出现之前存储的工作区加载时不含该链接。运行记录一次流程执行：每一步初始为待执行，带确认点的步骤初始为等待确认，推进或取消一次运行会更新步骤状态，并在没有剩余步骤时结束运行。

每次写入都声明调用者读到的修订号。过期的修订号会以 `TEAM_WORKSPACE_STALE_REVISION` 拒绝写入，因此两个界面同时编辑一个工作区时不会彼此静默覆盖。新增成员或流程时，服务在内部生成身份并返回提交后的工作区，调用者从存储的记录中读取新 id，而不是自行预测。

服务在打开时会校验每条存储记录的 id 与其存储键是否一致；`id` 与键不一致的记录会以 `TEAM_WORKSPACE_RECORD_INVALID` 拒绝打开，而不会作为被误读的工作区载入。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

注册表在 `[Service.init]` 打开 `team_workspace` 存储域，并保存一张以工作区 id 为键的 `workspaces` 表。每次修改都读取存储记录、校验调用者预期的修订号、从该记录派生替换内容，并在存储域的更新链上提交下一修订号，因此过期写入不会改动存储记录及其修订号。生成的 id 使用会检查记录现有 id 的种子，因此写入不会与工作区已有的成员或流程冲突。

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `teamWorkspaces` 服务及其 Remote 方法 |
| [`src/spec.ts`](src/spec.ts) | 存储记录 schema 与存储域声明 |
| [`src/types.ts`](src/types.ts) | 公开身份、记录与请求值 |
| [`src/error.ts`](src/error.ts) | 类型化失败及其稳定错误码 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [团队相关包](../README.zh.md) — 任务板、身份预设与面向模型的工具。
- [Web 智能体功能界面](../../client/AGENTS.md) — 读取本 Remote 的客户端部分。

-----

<a id="model-experience"></a>
## 模型体验

无：本包不注册任何面向模型的输入，它存储的工作区描述的是使用者配置的团队，而向这些成员派发工作的模型工具属于各自的包。

#### KV 缓存影响

无直接影响；本包不注册提示词段落，也不添加模型可见输入。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- **没有自动执行步骤** — 运行记录会记录每一步的状态，由人来确认或标记每一步；把步骤派发给对应成员的子代理派发尚未在此实现。
- **计划注册需要已挂载的计划服务** — 当 `ctx.schedule` 存在时，`syncFlowSchedule` 为流程的 `schedule` 触发方式注册定时任务，并在改为手动时清除；没有该服务时，流程只保留已保存的触发方式，不注册任务。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者上下文 — 点击展开</summary>

无。

</details>
