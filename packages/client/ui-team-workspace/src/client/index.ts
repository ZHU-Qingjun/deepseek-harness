/**
 * The Agent Team workspace, browser half: a first-level sidebar entry that
 * opens the team page over the Host's `teamWorkspaces` Remote. Each workspace
 * edits one record at the revision it read, and the page keeps the team
 * assistant, its functional members, its Agent Flows, and the team norms.
 * The page registers while the Host serves that Remote.
 */

// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
// Type-only: declares the `sidebar.panellist.fixed` row list this page registers into.
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
// Type-only: keys the main panel the sidebar row selects.
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
// Type-only: pulls the ctx.remote Context merge and the `teamWorkspaces` namespace face.
import type {} from '@deepseek-ai/dsh-api-remotes/client'
// Type-only: declares the `sessions` service the assistant conversation opens through.
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
// Type-only: declares the `workspaces` and `uiWorkspace` services the page navigates with.
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { TeamWorkspacePage } from './TeamWorkspacePage.tsx'
import { TeamWorkspacePanelIcon } from './TeamWorkspacePanelIcon.tsx'
import { TeamWorkspaceController, type TeamWorkspaceInjected } from './team-workspace-controller.ts'
import { de, en, es, fr, ja, NS, pt, ru, zh } from './locales.ts'

export type { TeamWorkspaceKey } from './locales.ts'

/**
 * Panel id shared by the sidebar row and the main entry the row selects: the
 * layout finds a main entry by this key, so the two registrations must name
 * the same id.
 */
const PANEL_ID = 'team-workspace' as MainPanelId

/** Required services (cordis fiber inject). */
export const inject = [
  'slots', 'locale', 'remote', 'remote.teamWorkspaces', 'sessions', 'workspaces', 'uiWorkspace',
]

/**
 * Mount the Agent Team workspace page while the Host serves its Remote.
 * @param ctx - the browser plugin context.
 */
export function apply(ctx: ClientContext): void {
  const t = ctx.locale.bind(NS)
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'ui-team-workspace: dictionaries')
  const controller = new TeamWorkspaceController(ctx)
  const openChat = (): void => { ctx.layout.selectPanel(null) }
  /**
   * Open the conversation the team assistant works in: create one in the
   * active Workspace's directory when the workspace holds no link, then link
   * the Session to the workspace and select it.
   * @param workspaceId - the team workspace that owns the conversation.
   * @param linked - Session identity already linked to the workspace, if any.
   * @returns the write outcome, or a failure message.
   */
  const openAssistantConversation = async (
    workspaceId: string, linked: string | null,
  ): Promise<'saved' | { failed: string }> => {
    controller.select(workspaceId)
    let sessionId = linked as SessionId | null
    if (sessionId === null) {
      const directory = ctx.workspaces.list.getSnapshot().items[0]
      if (directory === undefined) return { failed: t('assistantNoWorkspace') }
      sessionId = await ctx.sessions.create({ workspaceId: directory.workspaceId })
      const link = await controller.linkAssistantSession(String(sessionId))
      if (link !== 'saved') return typeof link === 'string' ? { failed: t('assistantLinkStale') } : link
    }
    ctx.uiWorkspace.openSession(sessionId)
    return 'saved'
  }
  const face: TeamWorkspaceInjected = {
    hooks: { teamWorkspace: controller.state },
    reload: () => controller.load(),
    selectWorkspace: (id) => { controller.select(id) },
    create: (name, goal) => controller.create(name, goal),
    saveWorkspace: draft => controller.saveWorkspace(draft),
    addMember: (name, summary, roleId) => controller.addMember(name, summary, roleId),
    updateMember: (memberId, draft) => controller.updateMember(memberId, draft),
    removeMember: memberId => controller.removeMember(memberId),
    addFlow: (name, description) => controller.addFlow(name, description),
    updateFlow: (flowId, draft) => controller.updateFlow(flowId, draft),
    removeFlow: flowId => controller.removeFlow(flowId),
    startFlowRun: flowId => controller.startFlowRun(flowId),
    advanceFlowRun: (runId, stepId, status, detail, artifacts) => controller.advanceFlowRun(runId, stepId, status, detail, artifacts),
    cancelFlowRun: runId => controller.cancelFlowRun(runId),
    listFlowRuns: () => controller.listFlowRuns(),
    syncFlowSchedule: flowId => controller.syncFlowSchedule(flowId),
    linkAssistantSession: sessionId => controller.linkAssistantSession(sessionId),
    openAssistantConversation: (workspaceId, linked) => openAssistantConversation(workspaceId, linked),
    openChat,
  }
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: NS,
    inject: () => face,
  }, TeamWorkspacePage))
  // The fixed launcher region sits after the panel list and its More menu and
  // before the workspace browser, so this row is visible without customizing
  // the panel list.
  ctx.slots.inject('sidebar.panellist.fixed', () => ctx.slots.register({
    name: 'sidebar.panellist.fixed',
    id: PANEL_ID,
    locale: NS,
    label: () => t('title'),
  }, TeamWorkspacePanelIcon))
}
