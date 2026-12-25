# Agent Teams

English | [中文](agent-team.zh.md)

Types shared by the shared task board, model tools, and host adapters. The [package README](../../packages/team/agent-team/README.md) owns coordination semantics; this page records durable and client-visible forms from [`packages/team/agent-team/src/types.ts`](../../packages/team/agent-team/src/types.ts).

## Identity and historical roster

`TeamId` brands the root `SessionId`; `TeamTaskId` uses `task-<n>`. `TeamMessageId` and roster records remain for historical decoding. The subagent runtime resolves the tree and discovers eligible task owners at arbitrary depth; historical roster entries grant no authority.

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

Historical records retain their recorded `provisioning`, `active`, or `failed` phase. Current turn activity belongs to ordinary subagent discovery and Session status, independently of task completion.

## Messages and historical mailbox

Members exchange ordinary [subagent messages](subagent.md), retaining the real sender Session id. Task changes do not end inbox waits, add inbox messages, or start idle agents. Send an explicit message when an agent needs to act on a task update. The following historical mailbox types remain readable; Team never delivers their pending records.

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

Historical `team-message` sources retain the old message id and sender attribution; the client uses them for the message title and icon.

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

## Shared task DAG

Every task event stores a complete snapshot. `revision` is the compare-and-set value and increments by one per mutation. `blockedBy` edges must name non-deleted tasks and keep the graph acyclic. `writeScopes` are normalized advisory path prefixes rather than locks.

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

`pending` is unstarted or released, `in_progress` carries an owner, `blocked` records one `blockedKind` with the reason it waits, `failed` records why its attempt stopped, `completed` satisfies blockers, and `deleted` is a retained tombstone. `blockedKind` is `external`, `waiting-approval`, or `waiting-input`; a task mutation may request only `external` and `waiting-input`, because `waiting-approval` belongs to the [approval wait](#approval-waits). `ownerRole` records the owner's composed Agent preset when it is observable at assignment; it is advisory display data and never an authorization input. Views expose `ownerId`, readiness, and advisory write-scope overlap without changing the durable snapshot.

<a id="task-status-transitions"></a>

## Task status transitions

Every mutation is one compare-and-set on `revision`, and each action has one admitted transition. `claim` moves a ready `pending` task to `in_progress` under the caller and refuses a task another member owns; `release` returns an `in_progress` task the caller owns to `pending` without an owner; `complete` moves an `in_progress` task the caller owns to `completed`, which satisfies its dependents; `reopen` returns a `completed` task to `pending` without an owner; `reassign` lets only the Lead replace or clear the owner of a `pending` or `in_progress` task; `delete` refuses while a live task still names the task in `blockedBy`. `fail` moves an `in_progress` task to `failed` with the required reason; `block` parks a `pending` or `in_progress` task as `blocked`; `unblock` returns a `blocked` task to `in_progress` for its existing owner; `retry` lets only the Lead return a `failed` task to `pending` without an owner or failure. The owner or the Lead may fail, block, and unblock; `retry` is Lead-only. Every transition that leaves `blocked` or `failed` drops the annotations those states carry. A task is ready when every `blockedBy` target is `completed` — no other status satisfies a dependency; readiness and write-scope warnings are derived for the view and never stored.

<a id="approval-waits"></a>

## Approval waits

With `autoBlockOnApproval` enabled, the waiting owner's in-progress tasks are recorded as `blocked` with `blockedKind: 'waiting-approval'` for the duration of a pending `approval/request` or `user-questions/request`. The listener is global and registered with `prepend`, so the blocked revision exists before any other listener observes the request, and it always calls `next()`: a task state never decides whether a person is asked. When the request settles — with a decision, a cancellation, an `'unavailable'` outcome, or a throw — the task returns to `in_progress` under the same owner, because the owner still holds it. A task that changed before the wait committed is left alone, so a concurrent completion, reassignment, or deletion is not overwritten; a stale revision is retried once against the freshly read revision. Every failure is logged at warning level and never changes the answer. The task is only marked while the waiting Agent is the owner and the task is `in_progress`; the flag defaults to false and writes nothing. The [Agent Note](../../.agents/notes/implemented/architecture/2026-12-18-team-task-wait-block.md) owns that placement and containment decision.

<a id="roles"></a>

## Roles

A team role is a durable record, and the preset its agent runs under is derived from it. The [`team-roles` package](../../packages/team/team-roles/README.md) owns the `team_roles` domain — version 1, one `roles` table keyed by role id — and the `ctx.teamRoles` service. A record holds `id`, `revision`, `name`, `description`, `instructions`, and the capability switches `filesystem`, `bash`, `web`, `skills`, and `model`. The built-in roles are `requirements`, `designer`, `developer`, and `tester`. A missing built-in role is seeded once at startup, an edited record is never replaced by its seed, and `reset` writes the seed content back under the same compare-and-set rule. An edit or reset that names a stored revision other than the current one fails with `TEAM_ROLE_STALE_REVISION` before anything is written. A write that adds a dangerous capability — `filesystem: 'readwrite'`, `bash: true`, or `web: true` — must name exactly the added capabilities in `confirmAddedCapabilities`; otherwise it fails with `team-roles/confirmation-required` and writes nothing. The [Agent Note](../../.agents/notes/implemented/feature/2026-12-18-role-danger-capability-confirmation.md) owns that decision.

Each record compiles into the agent preset `role-<id>`: the role instructions as the persona prefix, agent instructions, time context, compaction, todo tracking, subagent controls, and the filesystem, shell, web, and skill rows its switches select. The preset carries `internal: true`, so a Session's preset roster omits it while `resolve` and `readDocument` still read its composition. The session roster therefore offers only presets a person selects.

An edit replaces the preset revision inside that role's serial slot: the previous revision unmounts and the compiled next revision mounts. An agent that already joined a revision keeps it, so a running teammate is unaffected by a later edit while the next teammate started after the edit uses the new instructions. `ctx.teamRoles.ready(presetId)` waits for an in-flight remount and reports whether the preset is usable, so a dispatcher mounts after the edit settles instead of racing it. A preset that cannot mount leaves the committed record in place, reports the failure as `broken` on that role's view, and mounts again on `retryPreset`.

<a id="role-delegation"></a>

## Role delegation

The [`tool-team-roles` package](../../packages/team/tool-team-roles/README.md) turns a role record into a teammate. While Team mode is enabled, `list_team_roles` is visible to every member of the root's subagent tree and `delegate_to_role` is visible only to the root Lead. Both tools are removed when the mode turns off; a call that races the change fails with `TEAM_DISABLED` instead of touching the board. The catalog returns one compact row per role (`id`, `name`, `description`, `capabilities`, `builtin`, `order`) and reads the records without appending to a Session log.

`delegate_to_role` validates the role, its usable preset, the configured subagent provider, and the model capability before it writes anything. A supplied `model` requires the role to declare `capabilities.model`; the role's model is the default when the call omits it, and the resolved model enters the child as `agentOptions.model`. Without `task_id`, the call records a pending task — subject from the brief's first line, description from the whole brief, plus submitted `blocked_by` and `write_scopes` — then starts the role agent under `agentPreset: role-<id>` and reassigns the task to the child. With `task_id`, it reads the task, requires `pending` or `in_progress`, starts the child, and reassigns at the revision it read. A task whose blockers are not all `completed` is recorded (new) or rejected (existing) and starts no agent. A failed activation leaves the task unchanged; a failed reassignment stops that exact child before the error returns, so no started agent survives without its task. Failures keep routable codes: `TEAM_ROLE_NOT_FOUND`, `TEAM_ROLE_PRESET_UNAVAILABLE`, `TEAM_ROLE_MODEL_DENIED`, `TEAM_LEAD_REQUIRED`, and the subagent's own code such as `ACTIVATION_LIMIT_REACHED`.

The `team-lead` Agent preset mounts the package's `./lead-policy` entry, which registers one fixed `team:lead-policy` section at the `TEAM_LEAD_POLICY` order between the Team policy and the role catalog. The text fixes the dispatch order (requirements, designer, developer, tester), the parallel boundary (disjoint write scopes; dependencies for ordered work), the rule that no required task may be unfinished at the final answer, the handling of `failed` (retry, reassign, or explain) and `blocked` tasks, and the waiting-input loop: an owner blocks with `waiting-input` and messages the Lead, the Lead asks the user, then unblocks and sends the answer back. Only the Lead may `retry`, which returns the task to pending and clears its owner.

<a id="format-generations"></a>

## Format generations

`team/task` records carry `version: 3`, and the `agentTeam` projection carries state version 8. Version 3 carries the blocked and failed annotations; version 2 records carry neither and stay readable, and every new mutation writes version 3. A stored projection row of an earlier state version is folded from the Session log again instead of read in place, so a state version 7 checkpoint is rebuilt rather than migrated, and a committed event generation is never rewritten or deleted. No downgrade path exists between the generations. The [Agent Note](../../.agents/notes/implemented/architecture/2026-12-18-team-task-status-v3.md) owns the compatibility rule and the rebuild behavior.

<a id="web-projection"></a>

## Web projection

`agentTeam.enabled` exposes the root Session’s saved selection. New Sessions default to false; `team/mode` records explicit selections. Historical tasks imply enabled until an explicit selection. Only the root can call `setEnabled`; descendants share that mode. The Web menu calls the same method through `remote.agentTeams.setEnabled`, with the root Session id resolved to its live Agent by the Gateway. Mode writes take effect before awaiting persistence. The Team tool provider updates the tree's tools from the logged selection; prompt providers read the selection when evaluated. Task mutations check the current mode when their queued operation starts; admitted mutations may finish. Mode changes do not end inbox waits. A failed flush leaves the appended selection active; retrying the same selection flushes it without a duplicate event.

The root Session publishes non-deleted task views through `SessionProjectionMap.agentTeam`. `failure` reports a rejected persisted task or mode record beside the last valid state. Historical roster and mailbox records are not projected. Views identify every owner by its Session id; the task panel and task tools display the owner's agent name, or the Session id when the owner has no name.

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

## Replay

The `agentTeam` projection replays task records selected by `TeamId` and the Session’s own mode selections. Subagent discovery owns current tree membership and ignores inherited catalog authority. Session event `seq` and `time` own ordering and timing. Committed durable generations are preserved. The [package README](../../packages/team/agent-team/README.md) defines task operations and limits.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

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

Types: [Agent](core.md)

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
