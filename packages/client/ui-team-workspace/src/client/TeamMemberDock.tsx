/** One member's profile drawer: mentor, model preference, skills, and tool access. */
import { useCallback, useState, type ReactNode } from 'react'
import { Button, IconCloseOutlineRegular, Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { TeamMemberDraft, TeamMemberRecord, TeamWriteOutcome } from './team-workspace-controller.ts'
import type { NS } from './locales.ts'
import css from './TeamMemberDock.module.css'

/** Props of one member's profile drawer. */
export interface TeamMemberDockProps extends PropsLocale<typeof NS> {
  /** The member the drawer edits. */
  readonly member: TeamMemberRecord
  /** Whether this member is the team assistant. */
  readonly isAssistant: boolean
  /** Whether a write is in flight. */
  readonly saving: boolean
  /** Close the drawer without saving. */
  readonly onClose: () => void
  /** Save the edited fields; resolves to the write outcome. */
  readonly onSave: (draft: TeamMemberDraft) => Promise<TeamWriteOutcome>
  /** Remove the member; absent for the assistant. */
  readonly onRemove?: (() => Promise<TeamWriteOutcome>) | undefined
  /** Read the workspace list again after a stale write. */
  readonly onReload: () => void
}

/** The built-in role presets this drawer offers. */
const ROLE_PRESETS = ['requirements', 'designer', 'developer', 'tester'] as const

/**
 * Render one member's badge: its editable profile, the tool access switch,
 * and the save or remove action that commits at the revision the page read.
 * @param props - the member, the write callbacks, and the copy.
 * @returns the drawer element tree.
 */
export function TeamMemberDock(props: TeamMemberDockProps): ReactNode {
  const { member, isAssistant, saving, onClose, onSave, onRemove, onReload, t } = props
  const [name, setName] = useState(member.name)
  const [summary, setSummary] = useState(member.summary)
  const [roleId, setRoleId] = useState(member.roleId)
  const [mentor, setMentor] = useState(member.mentor ?? '')
  const [model, setModel] = useState(member.model ?? '')
  const [skills, setSkills] = useState(member.skills.join(', '))
  const [writeAccess, setWriteAccess] = useState(member.writeAccess)
  const [problem, setProblem] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const remove = useCallback((): void => {
    if (onRemove === undefined) return
    setProblem(null)
    void onRemove().then((outcome) => {
      if (outcome === 'stale') setProblem(t('memberStale'))
      else if (outcome !== 'saved') setProblem(t('memberFailed', { message: outcome.failed }))
    })
  }, [onRemove, t])

  const submit = (event: { preventDefault: () => void }): void => {
    event.preventDefault()
    if (name.trim() === '') return
    setProblem(null)
    setNotice(null)
    const draft: TeamMemberDraft = {
      name: name.trim(),
      summary: summary.trim(),
      roleId,
      mentor: mentor.trim() === '' ? null : mentor.trim(),
      model: model.trim() === '' ? null : model.trim(),
      skills: skills.split(',').map(entry => entry.trim()).filter(entry => entry !== ''),
      writeAccess,
    }
    void onSave(draft).then((outcome) => {
      if (outcome === 'saved') setNotice(t('memberSaved'))
      else if (outcome === 'stale') setProblem(t('memberStale'))
      else setProblem(t('memberFailed', { message: outcome.failed }))
    })
  }

  return (
    <aside className={css.dock} aria-label={t('openMember')} data-team-member-dock={String(member.id)}>
      <header className={css.head}>
        <span className={css.avatar} aria-hidden="true">{member.name.slice(0, 1)}</span>
        <span className={css.ident}>
          <span className={css.name}>{member.name}</span>
          <span className={css.badge}>{t(isAssistant ? 'assistantBadge' : 'memberBadge')}</span>
        </span>
        <button
          type="button"
          className={css.close}
          aria-label={t('closeMember')}
          title={t('closeMember')}
          onClick={onClose}
        >
          <IconCloseOutlineRegular aria-hidden="true" />
        </button>
      </header>
      <form className={css.form} onSubmit={submit} data-team-member-form="">
        <label className={css.field}>
          <span className={css.fieldLabel}>{t('memberName')}</span>
          <input className={css.input} value={name} onChange={(event) => { setName(event.target.value) }} />
        </label>
        <label className={css.field}>
          <span className={css.fieldLabel}>{t('memberSummary')}</span>
          <input className={css.input} value={summary} onChange={(event) => { setSummary(event.target.value) }} />
        </label>
        <label className={css.field}>
          <span className={css.fieldLabel}>{t('memberRole')}</span>
          <select className={css.input} value={roleId} onChange={(event) => { setRoleId(event.target.value) }}>
            {ROLE_PRESETS.map(preset => (
              <option key={preset} value={preset}>{preset}</option>
            ))}
          </select>
        </label>
        <label className={css.field}>
          <span className={css.fieldLabel}>{t('memberMentor')}</span>
          <input
            className={css.input}
            value={mentor}
            placeholder={t('memberMentorPlaceholder')}
            onChange={(event) => { setMentor(event.target.value) }}
          />
        </label>
        <label className={css.field}>
          <span className={css.fieldLabel}>{t('memberModel')}</span>
          <input
            className={css.input}
            value={model}
            placeholder={t('memberModelPlaceholder')}
            onChange={(event) => { setModel(event.target.value) }}
          />
        </label>
        <label className={css.field}>
          <span className={css.fieldLabel}>{t('memberSkills')}</span>
          <input
            className={css.input}
            value={skills}
            placeholder={t('memberSkillsPlaceholder')}
            onChange={(event) => { setSkills(event.target.value) }}
          />
        </label>
        <div className={css.switchRow}>
          <span className={css.fieldLabel}>{t('memberTools')}</span>
          <Switch
            checked={writeAccess}
            onChange={setWriteAccess}
            label={t('memberWriteAccess')}
          />
          <span className={css.switchLabel}>{t('memberWriteAccess')}</span>
        </div>
        {problem !== null && <p className={css.problem} role="alert">{problem}</p>}
        {notice !== null && <p className={css.notice}>{notice}</p>}
        <div className={css.actions}>
          <Button variant="primary" type="submit" disabled={saving || name.trim() === ''}>
            {saving ? t('memberSaving') : t('memberSave')}
          </Button>
          {onRemove === undefined
            ? <p className={css.assistantNote}>{t('memberRemoveAssistant')}</p>
            : (
              <Button
                variant="outline"
                type="button"
                disabled={saving}
                onClick={remove}
              >
                {t('memberRemove')}
              </Button>
            )}
        </div>
        {problem !== null && <Button variant="ghost" type="button" onClick={onReload}>{t('reload')}</Button>}
      </form>
    </aside>
  )
}
