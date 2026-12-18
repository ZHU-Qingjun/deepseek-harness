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
  readonly blockedBy: TeamTaskId[]
  readonly writeScopes: string[]
}
```

`pending` is unstarted or released, `in_progress` carries an owner, `completed` satisfies blockers, and `deleted` is a retained tombstone. Views expose `ownerId`, readiness, and advisory write-scope overlap without changing the durable snapshot.

<a id="task-status-transitions"></a>

## Task status transitions

Every mutation is one compare-and-set on `revision`, and each action has one admitted transition. `claim` moves a ready `pending` task to `in_progress` under the caller and refuses a task another member owns; `release` returns an `in_progress` task the caller owns to `pending` without an owner; `complete` moves an `in_progress` task the caller owns to `completed`, which satisfies its dependents; `reopen` returns a `completed` task to `pending` without an owner; `reassign` lets only the Lead replace or clear the owner of a `pending` or `in_progress` task; `delete` refuses while a live task still names the task in `blockedBy`. A task is ready when every `blockedBy` target is `completed`; readiness and write-scope warnings are derived for the view and never stored.

<a id="roles"></a>

## Roles

A team role is a durable record, and the preset its agent runs under is derived from it. The [`team-roles` package](../../packages/team/team-roles/README.md) owns the `team_roles` domain — version 1, one `roles` table keyed by role id — and the `ctx.teamRoles` service. A record holds `id`, `revision`, `name`, `description`, `instructions`, and the capability switches `filesystem`, `bash`, `web`, `skills`, and `model`. The built-in roles are `requirements`, `designer`, `developer`, and `tester`. A missing built-in role is seeded once at startup, an edited record is never replaced by its seed, and `reset` writes the seed content back under the same compare-and-set rule. An edit or reset that names a stored revision other than the current one fails with `TEAM_ROLE_STALE_REVISION` before anything is written.

Each record compiles into the agent preset `role-<id>`: the role instructions as the persona prefix, agent instructions, time context, compaction, todo tracking, subagent controls, and the filesystem, shell, web, and skill rows its switches select. The preset carries `internal: true`, so a Session's preset roster omits it while `resolve` and `readDocument` still read its composition. The session roster therefore offers only presets a person selects.

An edit replaces the preset revision inside that role's serial slot: the previous revision unmounts and the compiled next revision mounts. An agent that already joined a revision keeps it, so a running teammate is unaffected by a later edit while the next teammate started after the edit uses the new instructions. `ctx.teamRoles.ready(presetId)` waits for an in-flight remount and reports whether the preset is usable, so a dispatcher mounts after the edit settles instead of racing it. A preset that cannot mount leaves the committed record in place, reports the failure as `broken` on that role's view, and mounts again on `retryPreset`.

<a id="format-generations"></a>

## Format generations

`team/task` records carry `version: 2`, and the `agentTeam` projection carries state version 7. A stored projection row of an earlier state version is folded from the Session log again instead of read in place, and a committed event generation is never rewritten or deleted. A later generation reserves `team/task` version 3 for a task bound to a role beside `agentTeam` state version 8: version 2 records stay readable by the readers that decode them, only a new mutation writes a version 3 record, and a checkpoint written under state version 7 is rebuilt from the log rather than migrated in place. No downgrade path exists between the generations. The [proposal](../../.agents/notes/proposed/architecture/2026-12-18-team-task-v3-checkpoint-format.md) owns the compatibility rule and the rebuild behavior.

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
 * @throws {@link TeamRoleError} `TEAM_ROLE_NOT_FOUND` for an unknown role and `TEAM_ROLE_STALE_REVISION` for a stale precondition.
 */
@Remote('update') update(teamRole: TeamRoleId, request: TeamRoleUpdate): Promise<TeamRoleView>

/**
 * Restore one built-in role's seed content and remount its preset. A stale
 * revision rejects the reset before anything is written.
 * @param teamRole - the role to restore.
 * @param request - revision the caller read.
 * @returns the restored record beside its remounted preset state.
 * @throws {@link TeamRoleError} `TEAM_ROLE_NOT_FOUND` without a built-in seed, `TEAM_ROLE_STALE_REVISION` when the precondition is stale.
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
<!-- END GENERATED cordis-surface -->
