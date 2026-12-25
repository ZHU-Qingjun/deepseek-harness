/** The team norms tab: the rules every member of the team follows. */
import { useState, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { TeamWorkspaceDraft, TeamWorkspaceRecord, TeamWriteOutcome } from './team-workspace-controller.ts'
import type { NS } from './locales.ts'
import css from './TeamNormsPanel.module.css'

/** Props of the norms tab. */
export interface TeamNormsPanelProps extends PropsLocale<typeof NS> {
  /** The team whose norms show. */
  readonly workspace: TeamWorkspaceRecord
  /** Whether a write is in flight. */
  readonly saving: boolean
  /** Save the workspace's own fields, including its norms. */
  readonly saveWorkspace: (draft: TeamWorkspaceDraft) => Promise<TeamWriteOutcome>
  /** Read the workspace list again after a stale write. */
  readonly reloadWorkspaces: () => void
}

/**
 * Render the norms tab: a text area of the team's rules with a save press.
 * @param props - the team, the save callback, and the copy.
 * @returns the norms tab element tree.
 */
export function TeamNormsPanel(props: TeamNormsPanelProps): ReactNode {
  const { workspace, saving, saveWorkspace, reloadWorkspaces, t } = props
  const [norms, setNorms] = useState(workspace.norms)
  const [problem, setProblem] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const submit = (event: { preventDefault: () => void }): void => {
    event.preventDefault()
    setProblem(null)
    setNotice(null)
    void saveWorkspace({ norms }).then((outcome) => {
      if (outcome === 'saved') setNotice(t('normsSaved'))
      else if (outcome === 'stale') setProblem(t('workspaceFailed', { message: t('reload') }))
      else setProblem(t('normsFailed', { message: outcome.failed }))
    })
  }
  return (
    <div className={css.section} data-team-norms-panel="">
      <p className={css.description}>{t('normsDescription')}</p>
      <form className={css.form} onSubmit={submit}>
        <textarea
          className={css.textarea}
          value={norms}
          placeholder={t('normsPlaceholder')}
          aria-label={t('normsTitle')}
          rows={12}
          onChange={(event) => { setNorms(event.target.value) }}
        />
        {problem !== null && (
          <p className={css.problem} role="alert">
            {problem}
            <Button variant="ghost" type="button" onClick={reloadWorkspaces}>{t('reload')}</Button>
          </p>
        )}
        {notice !== null && <p className={css.notice}>{notice}</p>}
        <div className={css.actions}>
          <Button variant="primary" type="submit" disabled={saving}>
            {saving ? t('normsSaving') : t('normsSave')}
          </Button>
        </div>
      </form>
    </div>
  )
}
