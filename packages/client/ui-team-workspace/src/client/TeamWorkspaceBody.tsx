/** One team's body: the tab row and the selected tab's panel. */
import type { ReactNode } from 'react'
import { IconChecklistOutlineRegular, IconUsersOutlineRegular, IconAgentsOutlineRegular, IconShieldOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { TeamFlowsPanel } from './TeamFlowsPanel.tsx'
import { TeamMembersPanel } from './TeamMembersPanel.tsx'
import { TeamNormsPanel } from './TeamNormsPanel.tsx'
import type {
  TeamFlowDraft, TeamMemberDraft, TeamWorkspaceDraft, TeamWorkspaceInjected, TeamWorkspaceRecord, TeamWriteOutcome,
} from './team-workspace-controller.ts'
import type { NS } from './locales.ts'
import css from './TeamWorkspaceBody.module.css'

/** The tabs one team's body offers. */
export type TeamTab = 'tasks' | 'members' | 'flows' | 'norms'

/** Props of one team's body. */
export interface TeamWorkspaceBodyProps extends PropsLocale<typeof NS> {
  /** The team the body shows. */
  readonly workspace: TeamWorkspaceRecord
  /** The active tab. */
  readonly tab: TeamTab
  /** Change the active tab. */
  readonly setTab: (tab: TeamTab) => void
  /** Whether a write is in flight. */
  readonly saving: boolean
  /** Save one workspace's own fields. */
  readonly saveWorkspace: TeamWorkspaceInjected['saveWorkspace']
  /** Open the conversation the team assistant works in. */
  readonly openAssistantConversation: TeamWorkspaceInjected['openAssistantConversation']
  /** Add one member. */
  readonly addMember: TeamWorkspaceInjected['addMember']
  /** Edit one member. */
  readonly updateMember: TeamWorkspaceInjected['updateMember']
  /** Remove one member. */
  readonly removeMember: TeamWorkspaceInjected['removeMember']
  /** Add one flow. */
  readonly addFlow: TeamWorkspaceInjected['addFlow']
  /** Edit one flow. */
  readonly updateFlow: TeamWorkspaceInjected['updateFlow']
  /** Remove one flow. */
  readonly removeFlow: TeamWorkspaceInjected['removeFlow']
  /** Register or clear the Host schedule for one flow's trigger. */
  readonly syncFlowSchedule: TeamWorkspaceInjected['syncFlowSchedule']
  /** Start one recorded run of a flow. */
  readonly startFlowRun: TeamWorkspaceInjected['startFlowRun']
  /** Record one step's outcome in a run. */
  readonly advanceFlowRun: TeamWorkspaceInjected['advanceFlowRun']
  /** Stop one run that is still going. */
  readonly cancelFlowRun: TeamWorkspaceInjected['cancelFlowRun']
  /** Read the workspace list again after a stale write. */
  readonly reloadWorkspaces: () => void
}

/** One tab's label key, icon, and order. */
const TABS: readonly { id: TeamTab; labelKey: 'navTasks' | 'navMembers' | 'navFlows' | 'navNorms'; Icon: typeof IconUsersOutlineRegular }[] = [
  { id: 'tasks', labelKey: 'navTasks', Icon: IconChecklistOutlineRegular },
  { id: 'members', labelKey: 'navMembers', Icon: IconUsersOutlineRegular },
  { id: 'flows', labelKey: 'navFlows', Icon: IconAgentsOutlineRegular },
  { id: 'norms', labelKey: 'navNorms', Icon: IconShieldOutlineRegular },
]

/**
 * Render one team: its heading, the tab row, and the panel the active tab selects.
 * @param props - the team, the active tab, and the write actions.
 * @returns the body element tree.
 */
export function TeamWorkspaceBody(props: TeamWorkspaceBodyProps): ReactNode {
  const { workspace, tab, setTab, t } = props
  return (
    <div className={css.body} data-team-workspace-body="">
      <header className={css.head}>
        <h1 className={css.title}>{workspace.name}</h1>
        {workspace.goal !== '' && <p className={css.goal}>{workspace.goal}</p>}
      </header>
      <div className={css.tabs} role="tablist" aria-label={t('title')}>
        {TABS.map(({ id, labelKey, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={tab === id ? css.tabActive : css.tab}
            data-team-workspace-tab={id}
            onClick={() => { setTab(id) }}
          >
            <Icon aria-hidden="true" />
            {t(labelKey)}
          </button>
        ))}
      </div>
      <div className={css.panel} role="tabpanel">
        {tab === 'tasks' && <TeamTasksPanel workspace={workspace} t={t} />}
        {tab === 'members' && (
          <TeamMembersPanel
            workspace={workspace}
            saving={props.saving}
            addMember={props.addMember}
            updateMember={props.updateMember}
            removeMember={props.removeMember}
            reloadWorkspaces={props.reloadWorkspaces}
            saveWorkspace={props.saveWorkspace}
            openAssistantConversation={props.openAssistantConversation}
            t={t}
          />
        )}
        {tab === 'flows' && (
          <TeamFlowsPanel
            workspace={workspace}
            saving={props.saving}
            addFlow={props.addFlow}
            updateFlow={props.updateFlow}
            removeFlow={props.removeFlow}
            reloadWorkspaces={props.reloadWorkspaces}
            syncFlowSchedule={props.syncFlowSchedule}
            startFlowRun={props.startFlowRun}
            advanceFlowRun={props.advanceFlowRun}
            cancelFlowRun={props.cancelFlowRun}
            t={t}
          />
        )}
        {tab === 'norms' && (
          <TeamNormsPanel
            workspace={workspace}
            saving={props.saving}
            saveWorkspace={props.saveWorkspace}
            reloadWorkspaces={props.reloadWorkspaces}
            t={t}
          />
        )}
      </div>
    </div>
  )
}

/** The tasks tab: the team's recorded work and how to reach the Session board. */
function TeamTasksPanel({ workspace, t }: {
  /** The team whose recorded work shows. */
  readonly workspace: TeamWorkspaceRecord
  /** The page's copy. */
  readonly t: TeamWorkspaceBodyProps['t']
}): ReactNode {
  return (
    <div className={css.section} data-team-workspace-tasks="">
      <p className={css.sectionDescription}>{t('tasksDescription')}</p>
      <p className={css.hint}>{t('tasksHint')}</p>
      {workspace.runs.length > 0 && (
        <section className={css.runs} aria-label={t('tasksRuns')} data-team-tasks-runs="">
          <h2 className={css.groupTitle}>{t('tasksRuns')}</h2>
          <ul className={css.runList}>
            {workspace.runs.slice().reverse().map(run => (
              <li key={String(run.id)} className={css.runRow} data-team-task-run={String(run.id)}>
                <span className={css.runName}>{run.flowName}</span>
                <span className={css.runStatus} data-run-status={run.status}>
                  {t(runStatusKey(run.status))}
                </span>
                <span className={css.runMeta}>
                  {run.steps.filter(step => step.status === 'completed').length}/{run.steps.length}
                </span>
                {runArtifacts(run).length > 0 && (
                  <span className={css.runArtifacts} data-team-task-artifacts="">
                    {runArtifacts(run).join(' · ')}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

/**
 * Every artifact path one run's steps recorded, in step order.
 * @param run - the run to read.
 * @returns the distinct artifact paths.
 */
function runArtifacts(run: TeamWorkspaceRecord['runs'][number]): string[] {
  return [...new Set(run.steps.flatMap(step => step.artifacts))]
}

/** Copy key for one run's status. */
function runStatusKey(status: TeamWorkspaceRecord['runs'][number]['status']): 'flowRunStatusRunning' | 'flowRunStatusCompleted' | 'flowRunStatusFailed' | 'flowRunStatusCanceled' {
  switch (status) {
    case 'running': return 'flowRunStatusRunning'
    case 'completed': return 'flowRunStatusCompleted'
    case 'failed': return 'flowRunStatusFailed'
    case 'canceled': return 'flowRunStatusCanceled'
  }
}

/** Outcome a panel reports after a write, so the page shows it where the edit happened. */
export type { TeamWriteOutcome, TeamFlowDraft, TeamMemberDraft, TeamWorkspaceDraft }
