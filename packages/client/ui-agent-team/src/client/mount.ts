/** Source-safe task-board browser registration. */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type { TeamProjection } from '@deepseek-ai/dsh-agent-team/client'
import type { SessionPanelActivityItem } from '@deepseek-ai/dsh-client-ui-session-panel/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-ui-model-selection/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { TeamDisableConfirmation, type TeamDisableConfirmationInjected, type TeamDisableRequest } from './TeamDisableConfirmation.tsx'
import { TeamModePane, TeamModeToggle, type TeamModePaneInjected } from './TeamModeToggle.tsx'
import { TeamModelIcon } from './TeamModelIcon.tsx'
import {
  matchesTaskFilter, teamActivities, teamTaskFilterOptions, TEAM_TASK_FILTERS, TeamTaskContent, type TeamTaskFilter,
} from './TeamBoard.tsx'
import { TeamCommandRow } from './TeamCommandRow.tsx'
import { en, ja, es, fr, de, ru, pt, NS, zh, type TeamKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Shared task-board copy. */
    'agent-team': TeamKey
  }
}

/** Required browser services for slots and localized copy. */
export const inject = ['slots', 'locale']

/**
 * Whether an option id names one of the shared-tasks filters.
 * @param id - option id read from the section's filter control.
 * @returns whether the id is a known filter choice.
 */
function isTeamTaskFilter(id: string): id is TeamTaskFilter {
  return id === 'all' || (TEAM_TASK_FILTERS as readonly string[]).includes(id)
}

/**
 * Register the task-board dictionaries, team-mode controls, the shared-tasks
 * activity source with its status filter, and its keyed expanded content slot.
 * @param ctx - Client Context carrying the injected locale and slot services.
 */
export function registerAgentTeamUi(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'client-ui-agent-team: dictionaries')
  const t = ctx.locale.bind(NS)
  // Role names of task owners, kept current with the connection: edits apply to presets mounted afterwards.
  const roleNames = createSnapshotStore<ReadonlyMap<string, string>>(new Map())
  // Status filter per Session, owned here so it survives the panel closing and reopening.
  const taskFilters = new Map<string, TeamTaskFilter>()
  const filterOf = (sessionId: SessionId): TeamTaskFilter => taskFilters.get(String(sessionId)) ?? 'all'
  ctx.inject(['remote', 'remote.teamRoles'], (scope) => {
    const refresh = async (): Promise<void> => {
      const response = await scope.remote.teamRoles.list()
      if (!response.ok) return
      roleNames.set(new Map(response.value.map(role => [role.presetId, role.name])))
    }
    scope.effect(() => {
      void refresh()
      return scope.on('connection/reset', () => { void refresh() })
    }, 'client-ui-agent-team: role names')
  })
  ctx.slots.inject('conversation.chat.commandview', () => ctx.slots.register({
    name: 'conversation.chat.commandview', key: 'team', locale: NS,
  }, TeamCommandRow))
  ctx.inject(['remote', 'remote.agentTeams'], (scope) => {
    scope.slots.inject('shell.overlay', function* () {
      const disableRequest = createSnapshotStore<TeamDisableRequest | null>(null)
      const selectTeamMode = async (sessionId: SessionId, enabled: boolean): Promise<string | null> => {
        const response = await scope.remote.agentTeams.setEnabled(sessionId, enabled)
        return response.ok ? null : response.error.message
      }
      yield () => { disableRequest.set(null) }
      yield scope.slots.register({
        name: 'shell.overlay', id: 'agent-team.disable', locale: NS,
        inject: (): TeamDisableConfirmationInjected => ({
          hooks: { disableRequest },
          cancelDisable: (sessionId) => {
            if (disableRequest.getSnapshot()?.sessionId === sessionId) disableRequest.set(null)
          },
          disableTeam: sessionId => selectTeamMode(sessionId, false),
        }),
      }, TeamDisableConfirmation)
      yield scope.slots.inject('conversation.input.model.teamIcon', () => scope.slots.register({
        name: 'conversation.input.model.teamIcon',
      }, TeamModelIcon))
      yield scope.slots.inject('conversation.input.model.options', () => scope.slots.register({
        name: 'conversation.input.model.options',
        id: 'agent-team',
        locale: NS,
      }, TeamModeToggle))
      yield scope.slots.inject('conversation.input.model.pane', () => scope.slots.register({
        name: 'conversation.input.model.pane', key: 'agent-team', locale: NS,
        inject: (sessionId): TeamModePaneInjected => ({
          selectTeamMode: enabled => selectTeamMode(sessionId, enabled),
          requestDisableConfirmation: () => { disableRequest.set({ sessionId }) },
        }),
      }, TeamModePane))
    })
  })
  ctx.inject(['sessions', 'sessionPanelActivities'], (scope) => {
    scope.effect(() => scope.sessionPanelActivities.register({
      id: 'shared-tasks',
      // After subagents (200) and sidechat (220), before background jobs (300).
      order: 250,
      showOnIsland: false,
      title: () => t('tasks'),
      filter: sessionId => ({
        label: t('filter.label'),
        options: teamTaskFilterOptions(t),
        selected: filterOf(sessionId),
        onChange: (optionId) => {
          if (!isTeamTaskFilter(optionId)) return
          taskFilters.set(String(sessionId), optionId)
        },
        matches: (item) => {
          const selected = filterOf(sessionId)
          if (selected === 'all') return true
          const team = scope.sessions.list.getSnapshot().projectionsBySession[sessionId]?.values.agentTeam
          return matchesTaskFilter(team?.tasks.find(task => task.id === item.id)?.status, selected)
        },
      }),
      observe: (sessionId) => {
        let cachedTeam: TeamProjection | undefined
        let cachedRoles: ReadonlyMap<string, string> | undefined
        let cachedRevision = -1
        let cached: readonly SessionPanelActivityItem[] = []
        return {
          getSnapshot: () => {
            const team = scope.sessions.list.getSnapshot().projectionsBySession[sessionId]?.values.agentTeam
            const roles = roleNames.getSnapshot()
            const revision = ctx.locale.getSnapshot().revision
            if (team !== cachedTeam || roles !== cachedRoles || revision !== cachedRevision) {
              cachedTeam = team
              cachedRoles = roles
              cachedRevision = revision
              cached = teamActivities(team, t, { roleName: presetId => roles.get(presetId) })
            }
            return cached
          },
          subscribe: (listener) => {
            const offs = [scope.sessions.list.subscribe(listener), roleNames.subscribe(listener), ctx.locale.subscribe(listener)]
            return () => {
              for (const off of offs) off()
            }
          },
        }
      },
    }), 'client-ui-agent-team: activity')
  })
  ctx.slots.inject('conversation.session.panel.activity.item.content', () => ctx.slots.register({
    name: 'conversation.session.panel.activity.item.content',
    key: 'shared-tasks',
    locale: NS,
    inject: () => ({ hooks: { roleNames } }),
  }, TeamTaskContent))
}
