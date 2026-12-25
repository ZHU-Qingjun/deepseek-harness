/** The Agent Team workspace page: members, Agent Flows, and team norms for one team. */
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Button, IconChevronLeftOutlineRegular, IconPlusOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { GlobalStandardProps, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { TeamWorkspaceBody, type TeamTab } from './TeamWorkspaceBody.tsx'
import type { TeamWorkspaceInjected } from './team-workspace-controller.ts'
import type { NS } from './locales.ts'
import css from './TeamWorkspacePage.module.css'

/**
 * Full props of the team workspace page: the main slot's standard props, the
 * injected workspace controller face, and its copy.
 */
export type TeamWorkspacePageProps =
  Omit<PropsRuntime<'main'>, keyof GlobalStandardProps>
  & PropsLocale<typeof NS>
  & InjectFace<TeamWorkspaceInjected>

/**
 * Render the Agent Team workspace: an empty state, the workspace navigation
 * list, and the selected workspace's members, flows, and norms.
 * @param props - copy, workspace state, and write actions.
 * @returns the page element tree.
 */
export function TeamWorkspacePage(props: TeamWorkspacePageProps): ReactNode {
  const { t, reload, selectWorkspace, openChat } = props
  const state = props.useTeamWorkspace(snapshot => snapshot)
  const [tab, setTab] = useState<TeamTab>('members')
  const reloadWorkspaces = useCallback((): void => { void reload() }, [reload])
  useEffect(() => { void reload() }, [reload])

  if (state.status === 'loading' && state.workspaces.length === 0) {
    return (
      <section className={css.panel} aria-label={t('title')} data-team-workspace-page="">
        <p className={css.notice} data-team-workspace-loading="">{t('loading')}</p>
      </section>
    )
  }

  if (state.status === 'error') {
    return (
      <section className={css.panel} aria-label={t('title')} data-team-workspace-page="">
        <p className={css.problem} role="alert" data-team-workspace-error="">
          {t('loadFailed', { message: state.error ?? '' })}
          <Button variant="outline" onClick={reloadWorkspaces}>{t('reload')}</Button>
        </p>
      </section>
    )
  }

  if (state.workspaces.length === 0) {
    return (
      <section className={css.panel} aria-label={t('title')} data-team-workspace-page="">
        <div className={css.empty}>
          <h1 className={css.emptyTitle}>{t('emptyTitle')}</h1>
          <p className={css.emptyDescription}>{t('emptyDescription')}</p>
          <CreateTeamForm t={t} create={props.create} />
        </div>
      </section>
    )
  }

  const current = state.workspaces.find(view => String(view.workspace.id) === state.selectedId) ?? state.workspaces[0]

  return (
    <section className={css.panel} aria-label={t('title')} data-team-workspace-page="">
      <nav className={css.sidebar} aria-label={t('navLabel')} data-team-workspace-nav="">
        <header className={css.sidebarHead}>
          <span className={css.sidebarTitle}>{t('title')}</span>
          <button
            type="button"
            className={css.iconButton}
            aria-label={t('createTitle')}
            title={t('createTitle')}
            onClick={() => { setTab('members') }}
          >
            <IconPlusOutlineRegular aria-hidden="true" />
          </button>
        </header>
        <ul className={css.workspaceList}>
          {state.workspaces.map((view) => {
            const isActive = view.workspace.id === current?.workspace.id
            return (
              <li key={String(view.workspace.id)}>
                <button
                  type="button"
                  className={isActive ? css.workspaceRowActive : css.workspaceRow}
                  aria-current={isActive ? 'true' : undefined}
                  data-team-workspace-row=""
                  onClick={() => { selectWorkspace(String(view.workspace.id)) }}
                >
                  <span className={css.workspaceName}>{view.workspace.name}</span>
                  <span className={css.workspaceMeta}>
                    {t('membersTitle')} {view.workspace.members.length + 1} · {t('navFlows')} {view.workspace.flows.length}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
        <div className={css.sidebarFoot}>
          <Button variant="outline" onClick={openChat}>
            <IconChevronLeftOutlineRegular aria-hidden="true" />
            {t('tasksOpenChat')}
          </Button>
        </div>
      </nav>
      <div className={css.body}>
        {current !== undefined && (
          <TeamWorkspaceBody
            key={String(current.workspace.id)}
            workspace={current.workspace}
            tab={tab}
            setTab={setTab}
            t={t}
            saveWorkspace={props.saveWorkspace}
            openAssistantConversation={props.openAssistantConversation}
            addMember={props.addMember}
            updateMember={props.updateMember}
            removeMember={props.removeMember}
            addFlow={props.addFlow}
            updateFlow={props.updateFlow}
            removeFlow={props.removeFlow}
            syncFlowSchedule={props.syncFlowSchedule}
            startFlowRun={props.startFlowRun}
            advanceFlowRun={props.advanceFlowRun}
            cancelFlowRun={props.cancelFlowRun}
            reloadWorkspaces={reloadWorkspaces}
            saving={state.saving}
          />
        )}
      </div>
    </section>
  )
}

/** Fields the page's create form submits. */
interface CreateTeamFormProps {
  /** The page's copy. */
  readonly t: TeamWorkspacePageProps['t']
  /** Create one workspace and select it. */
  readonly create: TeamWorkspaceInjected['create']
}

/** The empty state's form: a team name and goal, then one create press. */
function CreateTeamForm({ t, create }: CreateTeamFormProps): ReactNode {
  const [name, setName] = useState('')
  const [goal, setGoal] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const submit = (event: { preventDefault: () => void }): void => {
    event.preventDefault()
    if (name.trim() === '') return
    setProblem(null)
    void create(name.trim(), goal.trim()).then((outcome) => {
      if (outcome !== 'saved') setProblem(outcome === 'stale' ? t('memberStale') : outcome.failed)
    })
  }
  return (
    <form className={css.createForm} onSubmit={submit} data-team-workspace-create="">
      <label className={css.field}>
        <span className={css.fieldLabel}>{t('createName')}</span>
        <input
          className={css.input}
          value={name}
          placeholder={t('createNamePlaceholder')}
          onChange={(event) => { setName(event.target.value) }}
        />
      </label>
      <label className={css.field}>
        <span className={css.fieldLabel}>{t('createGoal')}</span>
        <input
          className={css.input}
          value={goal}
          placeholder={t('createGoalPlaceholder')}
          onChange={(event) => { setGoal(event.target.value) }}
        />
      </label>
      {problem !== null && <p className={css.problem} role="alert">{problem}</p>}
      <Button variant="primary" type="submit" disabled={name.trim() === ''}>{t('createSubmit')}</Button>
    </form>
  )
}
