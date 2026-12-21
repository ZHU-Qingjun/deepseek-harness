/** Shared tasks activity projection and keyed Session panel slot views. */
import type { ReactNode } from 'react'
import type { TeamProjection, TeamTaskView } from '@deepseek-ai/dsh-agent-team/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {
  SessionPanelActivityFilterOption, SessionPanelActivityItem, SessionPanelActivityItemStatus,
} from '@deepseek-ai/dsh-client-ui-session-panel/client'
import type {
  InjectFace, PropsLocale, PropsRuntime, TranslateNS,
} from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { NS, TeamKey } from './locales.ts'
import css from './TeamBoard.module.css'

type VisibleTask = TeamTaskView & { status: Exclude<TeamTaskView['status'], 'deleted'> }

/** Synthetic activity id used when the team projection reports a board failure. */
const TEAM_FAILURE_ACTIVITY_ID = '__team_failure__'

/** Status choices the shared-tasks section filter offers, in display order. */
export const TEAM_TASK_FILTERS = ['pending', 'in_progress', 'completed', 'failed', 'blocked'] as const

/** One shared-tasks filter choice, or `all` for every task. */
export type TeamTaskFilter = 'all' | (typeof TEAM_TASK_FILTERS)[number]

const statusKeys = {
  pending: 'status.pending', in_progress: 'status.in_progress', completed: 'status.completed',
  blocked: 'status.blocked', failed: 'status.failed',
} satisfies Record<VisibleTask['status'], TeamKey>

const activityStatuses = {
  pending: 'waiting', in_progress: 'running', completed: 'done', blocked: 'waiting', failed: 'failed',
} satisfies Record<VisibleTask['status'], SessionPanelActivityItemStatus>

const filterLabels = {
  pending: 'status.pending', in_progress: 'status.in_progress', completed: 'status.completed',
  failed: 'status.failed', blocked: 'status.blocked',
} satisfies Record<(typeof TEAM_TASK_FILTERS)[number], TeamKey>

const blockedKindKeys = {
  external: 'blockedKind.external',
  'waiting-approval': 'blockedKind.waitingApproval',
  'waiting-input': 'blockedKind.waitingInput',
} satisfies Record<NonNullable<TeamTaskView['blockedKind']>, TeamKey>

function visibleTasks(team: TeamProjection): VisibleTask[] {
  return team.tasks.filter((task): task is VisibleTask => task.status !== 'deleted')
}

/**
 * Name the agent that owns one task: the role its composed preset names, else
 * the agent name, else its Session id, else the unowned label.
 * @param task - task whose owner to name.
 * @param roleName - resolves a composed preset id, such as `role-developer`, to its role name.
 * @param t - `agent-team` dictionary translator.
 * @returns the owner label the row and its details show.
 */
export function ownerLabel(
  task: TeamTaskView,
  roleName: ((presetId: string) => string | undefined) | undefined,
  t: TranslateNS<typeof NS>,
): string {
  const role = task.ownerRole === undefined ? undefined : roleName?.(task.ownerRole)
  return role ?? task.ownerName ?? task.ownerId ?? t('unowned')
}

/** Localized status line naming how a blocked task waits. */
function blockedLabel(task: VisibleTask, t: TranslateNS<typeof NS>): string {
  const kind = task.blockedKind
  return kind === undefined ? t('status.blocked') : t(blockedKindKeys[kind])
}

/** Localized status line for a task row: dependency blocking, an explicit block, or its status. */
function statusLabel(task: VisibleTask, t: TranslateNS<typeof NS>): string {
  if (task.status === 'blocked') return blockedLabel(task, t)
  if (task.status === 'pending' && !task.ready) return t('blocked')
  return t(statusKeys[task.status])
}

/** Lines explaining why a task is blocked or failed, empty for another status. */
function reasonLines(task: VisibleTask, t: TranslateNS<typeof NS>): string[] {
  if (task.status === 'blocked' && task.blockedReason !== undefined) return [t('blocked.reason', { reason: task.blockedReason })]
  if (task.status === 'failed' && task.failure !== undefined) return [t('failed.reason', { failure: task.failure })]
  return []
}

/** Optional callbacks the activity projection reads live state through. */
export interface TeamActivitiesOptions {
  /** Resolves a composed preset id to its role name; an unmapped id falls back to the owner name. */
  readonly roleName?: ((presetId: string) => string | undefined) | undefined
}

/**
 * Project one Session's `agentTeam` projection into `SessionPanelActivityItem` rows.
 * Pending and blocked tasks both report `waiting`; failed tasks report `failed`.
 * Shared tasks carry no state-change timestamp on the projection, so each row
 * sets `time: null` and the panel omits elapsed/relative times.
 * @param team - the Session's `agentTeam` projection, or undefined.
 * @param t - `agent-team` dictionary translator.
 * @param options - live role-name resolution for task owners.
 * @returns activity items, or an empty array while the team is disabled or empty.
 */
export function teamActivities(
  team: TeamProjection | undefined,
  t: TranslateNS<typeof NS>,
  options: TeamActivitiesOptions = {},
): SessionPanelActivityItem[] {
  if (!team?.enabled) return []
  const rows: SessionPanelActivityItem[] = visibleTasks(team).map((task): SessionPanelActivityItem => {
    const owner = ownerLabel(task, options.roleName, t)
    return {
      id: task.id,
      status: activityStatuses[task.status],
      text: task.subject,
      time: null,
      action: { kind: 'expand' },
      details: {
        title: task.subject,
        statusText: statusLabel(task, t),
        description: [
          t('hover.owner', { name: owner }),
          ...reasonLines(task, t),
          ...task.description ? [task.description] : [],
        ],
      },
    }
  })
  if (team.failure !== undefined) {
    const message = t('failure', { message: team.failure })
    rows.push({
      id: TEAM_FAILURE_ACTIVITY_ID,
      status: 'attention',
      text: message,
      time: null,
      details: { title: message },
    })
  }
  return rows
}

/**
 * Filter choices the shared-tasks section offers, in panel order.
 * @param t - `agent-team` dictionary translator.
 * @returns `all` followed by each task status, each with its localized label.
 */
export function teamTaskFilterOptions(t: TranslateNS<typeof NS>): readonly SessionPanelActivityFilterOption[] {
  return [
    { id: 'all', label: t('filter.all') },
    ...TEAM_TASK_FILTERS.map(status => ({ id: status, label: t(filterLabels[status]) })),
  ]
}

/**
 * Whether one activity row belongs to the selected shared-tasks filter.
 * @param status - status of the projected task the row shows, absent when the board no longer holds it.
 * @param selected - filter choice in effect.
 * @returns whether the row is listed under that choice.
 */
export function matchesTaskFilter(status: TeamTaskView['status'] | undefined, selected: TeamTaskFilter): boolean {
  if (selected === 'all') return true
  return status === selected
}

/** Role-name lookups the task views bind from the plugin. */
export interface TeamBoardInjected {
  /** Current role names by derived preset id, bound as `useRoleNames`. */
  readonly hooks: { readonly roleNames: ObservableSnapshot<ReadonlyMap<string, string>> }
}

/** Full props of the shared-tasks expanded item content slot. */
export type TeamTaskContentProps =
  PropsRuntime<'conversation.session.panel.activity.item.content'>
  & PropsLocale<typeof NS>
  & InjectFace<TeamBoardInjected>

/**
 * Render one expanded shared task's description, reason, and owner line.
 * @param props - activity item id, projection hook, role names, and copy.
 * @returns the expanded task details, or null when absent.
 */
export function TeamTaskContent({ itemId, useProjection, useRoleNames, t }: TeamTaskContentProps): ReactNode {
  const team = useProjection('agentTeam')
  const roleNames = useRoleNames(names => names)
  const task = team?.enabled === true
    ? visibleTasks(team).find(candidate => candidate.id === itemId)
    : undefined
  if (task === undefined) return null
  const owner = ownerLabel(task, role => roleNames.get(role), t)
  return (
    <div className={css.details} data-team-task-details="">
      {reasonLines(task, t).map(line => (
        <p key={line} className={css.reason} data-team-task-reason="">{line}</p>
      ))}
      {task.description && <p className={css.description}>{task.description}</p>}
      <p className={css.owner} data-team-task-owner="">
        <span className={css.ownerLabel}>{t('owner')}: </span>
        <Tooltip label={owner} onlyWhenClipped delayMs={500} portal side="top">
          <span className={css.ownerValue}>{owner}</span>
        </Tooltip>
      </p>
    </div>
  )
}
