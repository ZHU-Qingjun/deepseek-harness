# Agent Teams

[English](agent-team.md) | 中文

共享任务板、模型工具和 host 适配器共享的类型。[包 README](../../packages/team/agent-team/README.zh.md)负责协调语义；本页记录 [`packages/team/agent-team/src/types.ts`](../../packages/team/agent-team/src/types.ts) 中的持久化和客户端可见形式。

## 身份与历史名册

`TeamId` 品牌化根 `SessionId`；`TeamTaskId` 使用 `task-<n>`。`TeamMessageId` 和名册记录为历史解码保留。subagent 运行时解析树，并发现任意深度的有效任务所有者；历史名册条目不授予权限。

```ts type-equiv
/** Historical roster value written by earlier Team builds on every teammate lifecycle change. */
interface TeamMemberSnapshot {
  readonly id: SessionId
  readonly name: string
  readonly description: string
  readonly provider: string
  readonly context: 'fresh' | 'fork'
  readonly phase: TeamMemberPhase
  readonly error?: string
}
```

历史记录保留其记录的 `provisioning`、`active` 或 `failed` 阶段。当前轮次活动属于普通 subagent 发现和 Session 状态，与任务完成相互独立。

## 消息与历史 mailbox

成员交换普通 [subagent 消息](subagent.zh.md)，保留真实发送方 Session id。任务变更不会结束收件箱等待、添加收件箱消息或启动空闲 agent。需要 agent 处理任务更新时，发送明确消息。下列历史邮箱类型保持可读；Team 绝不投递其待处理记录。

```ts type-equiv
/** One peer message recorded by the historical Team mailbox. */
interface TeamMessageSnapshot {
  readonly id: TeamMessageId
  readonly senderId: SessionId
  readonly senderName: string
  readonly targetId: SessionId
  readonly content: ContentBlock[]
}
```

历史 `team-message` source 保留旧消息 id 与发送者归属；客户端用它们展示消息标题和图标。

```ts type-equiv
/** Source recorded by a target Session for one historical Team mailbox delivery. */
interface TeamMessageSource {
  readonly kind: 'team-message'
  readonly teamId: TeamId
  readonly messageId: TeamMessageId
  readonly senderId: SessionId
  readonly senderName: string
}
```

## 共享任务 DAG

每条 task event 都存储完整快照。`revision` 是 compare-and-set 值，每次变更递增 1。`blockedBy` edge 必须指向未删除任务，并维持无环图。`writeScopes` 是规范化的提示性路径前缀，不是锁。

```ts type-equiv
/** Whole durable task snapshot; every mutation increments {@link revision}. */
interface TeamTaskSnapshot {
  readonly id: TeamTaskId
  readonly revision: number
  readonly subject: string
  readonly description: string
  readonly status: TeamTaskStatus
  readonly ownerId?: SessionId
  /** Immutable agent path captured at assignment; absent on unnamed historical owners. */
  readonly ownerName?: string
  /** Composed Agent preset of the owner at assignment; advisory, never an authorization input. */
  readonly ownerRole?: string
  /** Present exactly while {@link status} is `blocked`. */
  readonly blockedKind?: TeamTaskBlockKind
  /** Why the task is blocked; present exactly while {@link status} is `blocked`. */
  readonly blockedReason?: string
  /** Why the task failed; present exactly while {@link status} is `failed`. */
  readonly failure?: string
  readonly blockedBy: TeamTaskId[]
  readonly writeScopes: string[]
}
```

`pending` 表示未开始或已释放，`in_progress` 携带负责人，`blocked` 记录一种 `blockedKind` 与它等待的原因，`failed` 记录尝试终止的原因，`completed` 满足依赖，`deleted` 是保留的墓碑记录。`blockedKind` 为 `external`、`waiting-approval` 或 `waiting-input`；任务变更只能请求 `external` 与 `waiting-input`，因为 `waiting-approval` 属于[审批等待](#approval-waits)。`ownerRole` 在可观测时记录赋值时负责人的组合 Agent preset；它只是展示用的提示信息，从不参与鉴权。视图提供 `ownerId`、就绪性和写入范围重叠提示，不改变持久快照。

<a id="task-status-transitions"></a>

## 任务状态迁移

每次变更都是对 `revision` 的一次 compare-and-set，每个 action 只有一条被接受的迁移。`claim` 把就绪的 `pending` 任务转为由调用方持有的 `in_progress`，并拒绝其他成员持有的任务；`release` 把调用方持有的 `in_progress` 任务转回不带负责人的 `pending`；`complete` 把调用方持有的 `in_progress` 任务转为 `completed`，从而满足其依赖方；`reopen` 把 `completed` 任务转回不带负责人的 `pending`；`reassign` 只允许 Lead 替换或清除 `pending` 或 `in_progress` 任务的负责人；`delete` 在仍有未删除任务在 `blockedBy` 中指明该任务时拒绝。`fail` 把 `in_progress` 任务连同必填原因转为 `failed`；`block` 把 `pending` 或 `in_progress` 任务挂起为 `blocked`；`unblock` 把 `blocked` 任务交回原负责人并回到 `in_progress`；`retry` 只允许 Lead 把 `failed` 任务转回不带负责人和失败原因的 `pending`。负责人或 Lead 可以 fail、block 与 unblock；`retry` 仅限 Lead。每条离开 `blocked` 或 `failed` 的迁移都会清除只有这些状态才携带的标注。当每个 `blockedBy` 目标都是 `completed` 时任务就绪——其他状态都不满足依赖；就绪性和写入范围告警只为视图推导，从不存储。

<a id="approval-waits"></a>

## 审批等待

启用 `autoBlockOnApproval` 后，等待方 Agent 正在进行的任务在 `approval/request` 或 `user-questions/request` 挂起期间被记录为 `blocked`，`blockedKind` 为 `waiting-approval`。该监听器是全局的，并以 `prepend` 注册，因此被阻塞的修订先于任何其他监听器看到请求而存在；它总是调用 `next()`：任务状态从不决定是否询问人。请求落定后——无论得到决定、被取消、返回 `'unavailable'`，还是抛出——任务回到同一负责人的 `in_progress`，因为任务仍由该负责人持有。在等待提交前已发生变化的任务保持不动，因此并发的完成、改派或删除不会被覆盖；过期的修订会针对重新读取的修订重试一次。任何失败都只记录为警告，从不改变应答。只有当等待方 Agent 就是负责人、且任务为 `in_progress` 时才标记；该开关默认为 false，此时不写入任何事件。[Agent Note](../../.agents/notes/implemented/architecture/2026-12-18-team-task-wait-block.zh.md)负责这一定位与容纳决策。

<a id="roles"></a>

## 角色

团队角色是一条持久记录，其 agent 所运行的 preset 由它派生。[`team-roles` 包](../../packages/team/team-roles/README.zh.md)拥有 `team_roles` 域（版本 1，一张以角色 id 为键的 `roles` 表）和 `ctx.teamRoles` 服务。记录包含 `id`、`revision`、`name`、`description`、`instructions`，以及能力开关 `filesystem`、`bash`、`web`、`skills` 和 `model`。内置角色为 `requirements`、`designer`、`developer` 和 `tester`。缺失的内置角色在启动时写入一次，已被编辑的记录不会被种子覆盖，`reset` 在同样的 compare-and-set 规则下写回种子内容。编辑或重置所指的修订与当前存储的修订不一致时，在写入任何内容之前以 `TEAM_ROLE_STALE_REVISION` 失败。新增危险能力——`filesystem: 'readwrite'`、`bash: true` 或 `web: true`——的写入必须在 `confirmAddedCapabilities` 中恰好列出新增的能力，否则以 `team-roles/confirmation-required` 失败且不写入任何内容。该决策由[Agent Note](../../.agents/notes/implemented/feature/2026-12-18-role-danger-capability-confirmation.zh.md)负责。

每条记录编译为 agent preset `role-<id>`：角色说明作为 persona 前缀，加上 agent instructions、时间上下文、压缩、待办跟踪、subagent 控制，以及其开关所选择的文件系统、shell、web 和 skill 行。该 preset 带有 `internal: true`，因此 Session 的 preset 名册会省略它，而 `resolve` 与 `readDocument` 仍可读取其组合。Session 名册因此只提供由人选择的 preset。

编辑在角色的串行槽内替换 preset 修订：上一修订卸载，编译出的下一修订挂载。已经加入某个修订的 agent 保留该修订，因此正在运行的队友不受后续编辑影响，而编辑之后启动的下一个队友使用新的说明。`ctx.teamRoles.ready(presetId)` 等待进行中的重挂载并报告该 preset 是否可用，派发方因此可以在编辑落定之后挂载，而不与之竞争。无法挂载的 preset 保留已提交的记录，在该角色的视图上以 `broken` 报告失败，并在 `retryPreset` 时再次挂载。

<a id="role-delegation"></a>

## 角色派发

[`tool-team-roles` 包](../../packages/team/tool-team-roles/README.zh.md)把角色记录变成队友。团队模式开启时，`list_team_roles` 对根子代理树的所有成员可见，`delegate_to_role` 只对根 Lead 可见。模式关闭后两个工具都会被移除；与模式切换竞争的调用以 `TEAM_DISABLED` 失败，而不会触碰任务板。目录按角色返回一行紧凑记录（`id`、`name`、`description`、`capabilities`、`builtin`、`order`），只读取记录，不向 Session 日志追加内容。

`delegate_to_role` 在写入任何内容之前校验角色、可用 preset、配置的子代理提供方和模型能力。传入 `model` 要求角色声明 `capabilities.model`；调用省略时以角色自身的模型为默认值，解析后的模型以 `agentOptions.model` 进入子代理。未提供 `task_id` 时，调用记录一个 pending 任务——subject 取 brief 第一行，description 取完整 brief，并带上提交的 `blocked_by` 与 `write_scopes`——然后用 `agentPreset: role-<id>` 启动角色代理，并把任务改派给子代理。提供 `task_id` 时，先读取任务，要求其为 `pending` 或 `in_progress`，启动子代理后按读取到的 revision 改派。依赖未全部 `completed` 的任务会被记录（新建）或拒绝（既有），且不启动代理。激活失败时任务保持不变；改派失败时会在错误返回前停止那一个子代理，因此不会留下已启动却没有任务的代理。失败保留可路由的 code：`TEAM_ROLE_NOT_FOUND`、`TEAM_ROLE_PRESET_UNAVAILABLE`、`TEAM_ROLE_MODEL_DENIED`、`TEAM_LEAD_REQUIRED`，以及子代理自身的 code，例如 `ACTIVATION_LIMIT_REACHED`。

`team-lead` Agent preset 挂载本包的 `./lead-policy` 条目，它在 Team policy 与角色目录之间、以 `TEAM_LEAD_POLICY` 顺序注册一个固定的 `team:lead-policy` 段落。文本固定了派发顺序（需求、设计、开发、测试）、并行边界（写入范围不相交；有顺序的工作用依赖）、最终答复前不得留下未完成的必需任务、`failed`（重试、改派或说明）与 `blocked` 任务的处理，以及 waiting-input 闭环：owner 以 `waiting-input` 阻塞并给 Lead 发消息，Lead 询问用户，然后解除阻塞并把答案回传。只有 Lead 可以 `retry`，它把任务恢复为 pending 并清除 owner。

<a id="format-generations"></a>

## 格式代次

`team/task` 记录携带 `version: 3`，`agentTeam` 投影携带状态版本 8。版本 3 携带 blocked 与 failed 标注；版本 2 记录两者皆无，仍可读取，而每次新的变更都写入版本 3。早于当前状态版本的已存储投影行会从 Session 日志重新折叠，而不是就地读取，因此状态版本 7 的检查点被重建而不是迁移；已提交的事件代次永不被重写或删除。这些代次之间没有降级路径。[Agent Note](../../.agents/notes/implemented/architecture/2026-12-18-team-task-status-v3.zh.md)负责兼容规则和重建行为。

<a id="web-projection"></a>

## Web 投影

`agentTeam.enabled` 提供根 Session 保存的选择。新 Session 默认为 false；`team/mode` 记录显式选择。历史任务在显式选择前视为开启。仅根可调用 `setEnabled`；后代共享该模式。Web 菜单通过 `remote.agentTeams.setEnabled` 调用同一方法，Gateway 将根 Session id 解析为其存活 Agent。模式写入先立即生效，再等待刷盘。Team 工具提供方依据已记录的选择更新整棵树的工具；提示词提供方在求值时读取选择。任务修改在排队操作开始时检查当前模式；已获准的修改可继续完成。模式变更不会结束收件箱等待。刷盘失败时已追加的选择仍然生效；重试相同选择会再次刷盘，不重复追加事件。

根 Session 通过 `SessionProjectionMap.agentTeam` 发布未删除任务视图。`failure` 在最后有效状态旁报告被拒绝的持久化任务或模式记录。历史名册与邮箱记录不参与投影。视图以 Session id 标识每个负责人；任务面板和任务工具显示负责人的 agent 名称，负责人没有名称时显示其 Session id。

```ts type-equiv
/** Runtime-enriched task view returned to tools and hosts. */
interface TeamTaskView {
  readonly id: TeamTaskId
  readonly revision: number
  readonly subject: string
  readonly description: string
  readonly status: TeamTaskStatus
  readonly blockedBy: TeamTaskId[]
  readonly writeScopes: string[]
  readonly ownerId?: SessionId
  /** Immutable agent path captured at assignment; absent on unnamed historical owners. */
  readonly ownerName?: string
  /** Composed Agent preset of the owner at assignment; advisory, never an authorization input. */
  readonly ownerRole?: string
  /** Present exactly while {@link status} is `blocked`. */
  readonly blockedKind?: TeamTaskBlockKind
  /** Why the task is blocked; present exactly while {@link status} is `blocked`. */
  readonly blockedReason?: string
  /** Why the task failed; present exactly while {@link status} is `failed`. */
  readonly failure?: string
  readonly ready: boolean
  readonly writeScopeWarnings: string[]
}
```

```ts type-equiv
/**
 * Durable Team state published to browser clients through the Lead Session's
 * `agentTeam` projection. `failure` names the first rejected persisted Team
 * record; tasks then stay at the last valid state.
 */
interface TeamProjection {
  readonly enabled: boolean
  readonly tasks: TeamTaskView[]
  readonly failure?: string
}
```

## 回放

`agentTeam` 投影按 `TeamId` 重放任务记录，并重放 Session 自身的模式选择。subagent 发现负责当前树成员关系，不将继承目录作为权限来源。Session 事件的 `seq` 和 `time` 负责排序和时间。已提交的持久化代次保持不变。[包 README](../../packages/team/agent-team/README.zh.md)定义任务操作和限制。

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.zh.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxagentteams--teamservice"></a>

### `ctx.agentTeams` — `TeamService`

Agent Teams service backed by the exact live Lead Session log.

```ts cordis-catalog
/**
 * Read the Team selection shared by the caller's subagent tree.
 * @param caller - exact live root or descendant.
 * @returns whether Team tools and guidance are enabled.
 */
isEnabled(caller: Agent): boolean

/**
 * Save a root Session's Team selection without stopping children or deleting tasks.
 * The selection takes effect before awaiting persistence. The Team tool provider updates the
 * tree's tools from the logged selection; prompt providers read the selection when evaluated. Task mutations
 * check the current mode when their queued operation starts; admitted operations finish.
 * @param agent - exact live root whose tree receives the selection.
 * @param enabled - selected Team mode.
 * @param signal - cancellation checked before changing the selection.
 * @returns fulfillment after the selection flushes.
 * @throws when called by a descendant or persistence fails. An appended selection remains active;
 * retrying the same selection flushes without a duplicate event.
 */
@Remote async setEnabled(agent: Agent, enabled: boolean, signal?: AbortSignal): Promise<void>

/**
 * Create one unowned pending task in the Team Lead log.
 * @param caller - exact live Team member creating the task.
 * @param request - task text, blockers, and advisory write scopes.
 * @param signal - cancellation before the task event is appended; omitted means no cancellation.
 * @returns the revision-one task view.
 * @throws TEAM_TASK_PERSISTENCE_UNCONFIRMED when the task is visible but durability is unknown; read it before retrying.
 */
async createTask(caller: Agent, request: CreateTeamTaskRequest, signal?: AbortSignal): Promise<TeamTaskView>

/**
 * Return one task, including a deleted tombstone.
 * @param caller - exact live Team member reading the task.
 * @param id - Team-local task identity.
 * @returns the latest task value and derived readiness diagnostics.
 */
getTask(caller: Agent, id: TeamTaskId): TeamTaskView

/**
 * List current non-deleted tasks in numeric creation order.
 * @param caller - exact live Team member reading the board.
 * @returns detached current task views.
 */
listTasks(caller: Agent): TeamTaskView[]

/**
 * Compare-and-set one authorized task transition.
 * @param caller - exact live Team member authorizing the mutation.
 * @param request - task identity, expected revision, action, and action fields.
 * @param signal - cancellation before the task event is appended; omitted means no cancellation.
 * @returns the committed next task revision.
 * @throws TEAM_TASK_PERSISTENCE_UNCONFIRMED when the task is visible but durability is unknown; read it before retrying.
 */
async updateTask(caller: Agent, request: UpdateTeamTaskRequest, signal?: AbortSignal): Promise<TeamTaskView>
```

Types: [Agent](core.zh.md)

Source: [`packages/team/agent-team/src/index.ts`](../../packages/team/agent-team/src/index.ts)

<a id="ctxteamroles--teamroleregistry"></a>

### `ctx.teamRoles` — `TeamRoleRegistry`

Durable team role registry. Startup opens the `team_roles` domain, rejects a stored record whose id contradicts its key, seeds each missing built-in role, and mounts one derived preset per record. Edits compare-and-set the record, then replace that role's preset inside its own serial slot.

```ts cordis-catalog
/**
 * Every role with the state of its derived preset.
 * @returns roles in id order, each naming its preset and any activation failure.
 */
@Remote('list') list(): Promise<TeamRoleView[]>

/**
 * Replace the submitted fields of one role and remount its preset. A stale
 * revision rejects the edit before anything is written.
 * @param teamRole - the role to edit.
 * @param request - revision the caller read, plus the fields to replace.
 * @returns the committed record beside its remounted preset state.
 * @throws {@link TeamRoleError} `TEAM_ROLE_NOT_FOUND` for an unknown role and
 * `TEAM_ROLE_STALE_REVISION` for a stale precondition; `RemoteError`
 * `team-roles/confirmation-required` when the edit adds dangerous
 * capabilities the request did not name exactly.
 */
@Remote('update') update(teamRole: TeamRoleId, request: TeamRoleUpdate): Promise<TeamRoleView>

/**
 * Restore one built-in role's seed content and remount its preset. A stale
 * revision rejects the reset before anything is written. Restoring a seed
 * that grants more than the stored record needs the same confirmation as an
 * edit that adds those capabilities.
 * @param teamRole - the role to restore.
 * @param request - revision the caller read, plus any confirmed dangerous capabilities.
 * @returns the restored record beside its remounted preset state.
 * @throws {@link TeamRoleError} `TEAM_ROLE_NOT_FOUND` without a built-in
 * seed, `TEAM_ROLE_STALE_REVISION` when the precondition is stale;
 * `RemoteError` `team-roles/confirmation-required` when the reset adds
 * dangerous capabilities the request did not name exactly.
 */
@Remote('reset') reset(teamRole: TeamRoleId, request: TeamRoleReset): Promise<TeamRoleView>

/**
 * Remount one role's preset without changing the record, for a preset whose
 * activation failed or whose revision was lost.
 * @param teamRole - the role whose preset is remounted.
 * @returns the current role and remounted state, or undefined when the role is gone.
 */
@Remote('retryPreset') retryPreset(teamRole: TeamRoleId): Promise<TeamRoleView | undefined>

/**
 * Wait for a role's in-flight preset remount and report whether its preset is
 * currently usable, so a dispatcher can mount after an edit settles.
 * @param presetId - a derived preset id, such as `role-developer`.
 * @returns whether that preset is mounted without an activation failure; false for any other id.
 */
async ready(presetId: string): Promise<boolean>
```

Source: [`packages/team/team-roles/src/index.ts`](../../packages/team/team-roles/src/index.ts)

<a id="ctxteamworkspaces--teamworkspaceregistry"></a>

### `ctx.teamWorkspaces` — `TeamWorkspaceRegistry`

Durable team workspace registry. Each workspace is one record holding the assistant, the functional members, the flows, and the norms; every write is a compare-and-set on the workspace revision, so a stale caller is rejected before anything is stored.

```ts cordis-catalog
/**
 * Every stored workspace, in id order.
 * @returns each workspace beside the time it last changed.
 */
@Remote('list') list(): Promise<TeamWorkspaceView[]>

/**
 * Read one workspace.
 * @param workspaceId - the workspace to read.
 * @returns the workspace and the time it last changed.
 * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown workspace.
 */
@Remote('get') get(workspaceId: TeamWorkspaceId): Promise<TeamWorkspaceView | undefined>

/**
 * Create one workspace with a team assistant and no functional members or flows yet.
 * @param name - display name of the new team.
 * @param goal - one sentence describing what the team is for.
 * @returns the created workspace under its new identity.
 */
@Remote('create') async create(name: string, goal: string): Promise<TeamWorkspaceView>

/**
 * Replace the workspace's own fields, keeping its members and flows.
 * @param workspaceId - the workspace to edit.
 * @param draft - revision the caller read, plus the fields to replace.
 * @returns the committed workspace.
 * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
 * workspace and `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
 */
@Remote('update') update(workspaceId: TeamWorkspaceId, draft: TeamWorkspaceDraft): Promise<TeamWorkspaceView>

/**
 * Add one functional member to a workspace's roster.
 * @param workspaceId - the workspace to add to.
 * @param add - revision the caller read and the new member's name, summary, and role.
 * @returns the committed workspace.
 * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
 * workspace and `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
 */
@Remote('addMember') addMember(workspaceId: TeamWorkspaceId, add: TeamMemberDraftAdd): Promise<TeamWorkspaceView>

/**
 * Replace the submitted fields of one member, assistant or functional.
 * @param workspaceId - the workspace holding the member.
 * @param memberId - the member to edit.
 * @param draft - revision the caller read, plus the fields to replace.
 * @returns the committed workspace.
 * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
 * workspace, `TEAM_WORKSPACE_MEMBER_NOT_FOUND` for an unknown member, and
 * `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
 */
@Remote('updateMember') updateMember(workspaceId: TeamWorkspaceId, memberId: TeamMemberId, draft: TeamMemberDraft): Promise<TeamWorkspaceView>

/**
 * Remove one functional member from a workspace. The assistant cannot be removed.
 * @param workspaceId - the workspace to remove from.
 * @param memberId - the member to remove.
 * @param expectedRevision - revision the caller read.
 * @returns the committed workspace.
 * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
 * workspace, `TEAM_WORKSPACE_MEMBER_NOT_FOUND` for an unknown member, and
 * `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
 */
@Remote('removeMember') removeMember(workspaceId: TeamWorkspaceId, memberId: TeamMemberId, expectedRevision: number): Promise<TeamWorkspaceView>

/**
 * Add one reusable Agent Flow to a workspace.
 * @param workspaceId - the workspace to add to.
 * @param add - revision the caller read and the flow's name, description, and ordered steps.
 * @returns the committed workspace.
 * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
 * workspace and `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
 */
@Remote('addFlow') addFlow(workspaceId: TeamWorkspaceId, add: TeamFlowDraftAdd): Promise<TeamWorkspaceView>

/**
 * Replace the submitted fields of one Agent Flow.
 * @param workspaceId - the workspace holding the flow.
 * @param flowId - the flow to edit.
 * @param draft - revision the caller read, plus the fields to replace.
 * @returns the committed workspace.
 * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
 * workspace, `TEAM_WORKSPACE_MEMBER_NOT_FOUND` for an unknown flow, and
 * `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
 */
@Remote('updateFlow') updateFlow(workspaceId: TeamWorkspaceId, flowId: TeamFlowId, draft: TeamFlowDraft): Promise<TeamWorkspaceView>

/**
 * Register or clear the Host schedule that runs one flow on its trigger. A
 * scheduled flow registers a schedule task that prompts the team assistant
 * conversation; a manual flow clears a schedule it previously registered.
 * The schedule id is stored on the flow so a later edit clears the same task.
 * @param workspaceId - the workspace holding the flow.
 * @param flowId - the flow whose schedule to sync.
 * @param expectedRevision - revision the caller read.
 * @returns the committed workspace.
 * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
 * workspace, `TEAM_WORKSPACE_MEMBER_NOT_FOUND` for an unknown flow, and
 * `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
 */
@Remote('syncFlowSchedule') async syncFlowSchedule(workspaceId: TeamWorkspaceId, flowId: TeamFlowId, expectedRevision: number): Promise<TeamWorkspaceView>

/**
 * Remove one Agent Flow from a workspace.
 * @param workspaceId - the workspace to remove from.
 * @param flowId - the flow to remove.
 * @param expectedRevision - revision the caller read.
 * @returns the committed workspace.
 * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
 * workspace, `TEAM_WORKSPACE_MEMBER_NOT_FOUND` for an unknown flow, and
 * `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
 */
@Remote('removeFlow') removeFlow(workspaceId: TeamWorkspaceId, flowId: TeamFlowId, expectedRevision: number): Promise<TeamWorkspaceView>

/**
 * Start one recorded run of a flow: every step begins pending, and a step
 * with a confirm gate begins waiting for a person. The run is a record of
 * what the flow did; a runner advances it step by step.
 * @param workspaceId - the workspace holding the flow.
 * @param flowId - the flow to run.
 * @param expectedRevision - revision the caller read.
 * @returns the settled workspace and the run just started.
 * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
 * workspace, `TEAM_WORKSPACE_MEMBER_NOT_FOUND` for an unknown flow, and
 * `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
 */
@Remote('startFlowRun') async startFlowRun(workspaceId: TeamWorkspaceId, flowId: TeamFlowId, expectedRevision: number): Promise<TeamFlowRunView>

/**
 * Record one step's outcome in a run and settle the run when no step remains.
 * @param workspaceId - the workspace holding the run.
 * @param runId - the run to advance.
 * @param stepId - the step that settled.
 * @param status - what the step reached.
 * @param detail - why the step failed or was skipped; absent otherwise.
 * @param artifacts - paths the step produced, merged into the step's artifacts.
 * @param expectedRevision - revision the caller read.
 * @returns the settled workspace and the updated run.
 * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
 * workspace, `TEAM_WORKSPACE_MEMBER_NOT_FOUND` for an unknown run or step, and
 * `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
 */
@Remote('advanceFlowRun') async advanceFlowRun( workspaceId: TeamWorkspaceId, runId: TeamFlowRunId, stepId: string, status: TeamFlowRunStep['status'], detail: string | undefined, artifacts: readonly string[], expectedRevision: number, ): Promise<TeamFlowRunView>

/**
 * Stop one run that is still going.
 * @param workspaceId - the workspace holding the run.
 * @param runId - the run to cancel.
 * @param expectedRevision - revision the caller read.
 * @returns the settled workspace and the canceled run.
 * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
 * workspace, `TEAM_WORKSPACE_MEMBER_NOT_FOUND` for an unknown run, and
 * `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
 */
@Remote('cancelFlowRun') async cancelFlowRun(workspaceId: TeamWorkspaceId, runId: TeamFlowRunId, expectedRevision: number): Promise<TeamFlowRunView>

/**
 * Read every recorded run of one workspace, newest first.
 * @param workspaceId - the workspace whose runs to read.
 * @returns the workspace's runs, newest first, and its current revision.
 */
@Remote('listFlowRuns') listFlowRuns(workspaceId: TeamWorkspaceId): Promise<TeamFlowRunView[]>

/**
 * Point a workspace at the conversation where its team assistant works, or
 * clear that link. The link is only a reference; the Session is an ordinary
 * conversation owned by the Session controller.
 * @param workspaceId - the workspace to edit.
 * @param link - revision the caller read and the Session identity to link or clear.
 * @returns the committed workspace.
 * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
 * workspace and `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
 */
@Remote('linkAssistantSession') linkAssistantSession(workspaceId: TeamWorkspaceId, link: TeamWorkspaceAssistantLink): Promise<TeamWorkspaceView>

/**
 * Delete one workspace and everything it holds.
 * @param workspaceId - the workspace to delete.
 * @param expectedRevision - revision the caller read.
 * @returns nothing once the record is gone.
 * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
 * workspace and `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
 */
@Remote('delete') async delete(workspaceId: TeamWorkspaceId, expectedRevision: number): Promise<void>
```

Source: [`packages/team/team-workspace/src/index.ts`](../../packages/team/team-workspace/src/index.ts)
<!-- END GENERATED cordis-surface -->
