/** The members tab: the team assistant and the functional roster, with one member's profile drawer. */
import { useCallback, useState, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { TeamMemberDock } from './TeamMemberDock.tsx'
import type {
  TeamMemberDraft, TeamMemberRecord, TeamWorkspaceDraft, TeamWorkspaceRecord, TeamWriteOutcome,
} from './team-workspace-controller.ts'
import type { NS } from './locales.ts'
import css from './TeamMembersPanel.module.css'

/** Props of the members tab. */
export interface TeamMembersPanelProps extends PropsLocale<typeof NS> {
  /** The team whose roster shows. */
  readonly workspace: TeamWorkspaceRecord
  /** Whether a write is in flight. */
  readonly saving: boolean
  /** Add one member. */
  readonly addMember: (name: string, summary: string, roleId: string) => Promise<TeamWriteOutcome>
  /** Edit one member. */
  readonly updateMember: (memberId: string, draft: TeamMemberDraft) => Promise<TeamWriteOutcome>
  /** Remove one member. */
  readonly removeMember: (memberId: string) => Promise<TeamWriteOutcome>
  /** Read the workspace list again after a stale write. */
  readonly reloadWorkspaces: () => void
  /** Save the workspace's own fields. */
  readonly saveWorkspace: (draft: TeamWorkspaceDraft) => Promise<TeamWriteOutcome>
  /**
   * Open the conversation the team assistant works in, creating and linking
   * one when the workspace holds no link.
   */
  readonly openAssistantConversation: (
    workspaceId: string, linked: string | null,
  ) => Promise<'saved' | { failed: string }>
}

/** The built-in role presets a new member may run as, in display order. */
const ROLE_PRESETS = ['requirements', 'designer', 'developer', 'tester'] as const

/** Copy key for one role preset. */
function roleKey(roleId: string): 'roleRequirements' | 'roleDesigner' | 'roleDeveloper' | 'roleTester' | undefined {
  return roleId === 'requirements' ? 'roleRequirements'
    : roleId === 'designer' ? 'roleDesigner'
      : roleId === 'developer' ? 'roleDeveloper'
        : roleId === 'tester' ? 'roleTester' : undefined
}

/**
 * Render the team assistant card, the functional roster, and the add-member
 * form; one open member shows its profile drawer over the list.
 * @param props - the roster, the selected member state, and the write actions.
 * @returns the members tab element tree.
 */
export function TeamMembersPanel(props: TeamMembersPanelProps): ReactNode {
  const { workspace, saving, updateMember, removeMember, reloadWorkspaces, t } = props
  const [openId, setOpenId] = useState<string | null>(null)
  const [linkProblem, setLinkProblem] = useState<string | null>(null)
  const openAssistant = useCallback((): void => {
    setLinkProblem(null)
    void props.openAssistantConversation(String(workspace.id), workspace.assistantSessionId ?? null)
      .then((outcome) => {
        if (outcome !== 'saved') setLinkProblem(outcome.failed)
      })
  }, [props, workspace.assistantSessionId, workspace.id])
  const openMember = useCallback((member: TeamMemberRecord): void => { setOpenId(String(member.id)) }, [])
  const allMembers: readonly TeamMemberRecord[] = [workspace.assistant, ...workspace.members]
  const opened = openId === null ? undefined : allMembers.find(member => String(member.id) === openId)
  const closeDock = useCallback((): void => { setOpenId(null) }, [])
  const openedId = opened === undefined ? undefined : String(opened.id)
  const saveOpened = useCallback(async (draft: TeamMemberDraft): Promise<TeamWriteOutcome> => {
    if (openedId === undefined) return { failed: 'no member is open' }
    const outcome = await updateMember(openedId, draft)
    if (outcome === 'saved') setOpenId(null)
    return outcome
  }, [openedId, updateMember])
  const removeOpened = useCallback(async (): Promise<TeamWriteOutcome> => {
    if (openedId === undefined) return { failed: 'no member is open' }
    const outcome = await removeMember(openedId)
    if (outcome === 'saved') setOpenId(null)
    return outcome
  }, [openedId, removeMember])

  return (
    <div className={css.section} data-team-members-panel="">
      <p className={css.description}>{t('membersDescription')}</p>
      <h2 className={css.groupTitle}>{t('assistantTitle')}</h2>
      <MemberCard member={workspace.assistant} isAssistant openMember={openMember} t={t} />
      <div className={css.assistantRow}>
        <Button
          variant="outline"
          type="button"
          data-team-assistant-open=""
          onClick={openAssistant}
        >
          {t('assistantOpenConversation')}
        </Button>
        {workspace.assistantSessionId !== undefined && (
          <span className={css.assistantLinked}>{t('assistantTitleLink')}</span>
        )}
        {linkProblem !== null && <p className={css.problem} role="alert">{linkProblem}</p>}
      </div>
      <h2 className={css.groupTitle}>{t('membersTitle')}</h2>
      {workspace.members.length === 0
        ? <p className={css.empty}>{t('membersEmpty')}</p>
        : (
          <ul className={css.list}>
            {workspace.members.map(member => (
              <li key={String(member.id)}>
                <MemberCard member={member} isAssistant={false} openMember={openMember} t={t} />
              </li>
            ))}
          </ul>
        )}
      <AddMemberForm saving={saving} addMember={props.addMember} t={t} />
      {opened !== undefined && (
        <TeamMemberDock
          key={String(opened.id)}
          member={opened}
          isAssistant={opened.kind === 'assistant'}
          saving={saving}
          onClose={closeDock}
          onSave={saveOpened}
          onRemove={opened.kind === 'assistant' ? undefined : removeOpened}
          onReload={reloadWorkspaces}
          t={t}
        />
      )}
    </div>
  )
}

/** Props of one member card. */
interface MemberCardProps extends PropsLocale<typeof NS> {
  /** The member the card shows. */
  readonly member: TeamMemberRecord
  /** Whether this card shows the team assistant. */
  readonly isAssistant: boolean
  /** Open the member's profile drawer. */
  readonly openMember: (member: TeamMemberRecord) => void
}

/** One member as a card: name, badge, role, and summary, pressing it opens its drawer. */
function MemberCard({ member, isAssistant, openMember, t }: MemberCardProps): ReactNode {
  const role = roleKey(member.roleId)
  return (
    <button
      type="button"
      className={css.card}
      aria-label={`${t('openMember')}: ${member.name}`}
      data-team-member-card={String(member.id)}
      onClick={() => { openMember(member) }}
    >
      <span className={css.cardHead}>
        <span className={css.avatar} aria-hidden="true">{member.name.slice(0, 1)}</span>
        <span className={css.cardIdent}>
          <span className={css.cardName}>{member.name}</span>
          <span className={css.badge}>{t(isAssistant ? 'assistantBadge' : 'memberBadge')}</span>
        </span>
        <span className={css.cardRole}>{role === undefined ? member.roleId : t(role)}</span>
      </span>
      <span className={css.cardSummary}>{member.summary}</span>
      {member.mentor !== null && <span className={css.cardMentor}>{t('memberMentor')}: {member.mentor}</span>}
    </button>
  )
}

/** Props of the add-member form. */
interface AddMemberFormProps extends PropsLocale<typeof NS> {
  /** Whether a write is in flight. */
  readonly saving: boolean
  /** Add one member. */
  readonly addMember: (name: string, summary: string, roleId: string) => Promise<TeamWriteOutcome>
}

/** The roster's add form: name, summary, role preset, then one add press. */
function AddMemberForm({ saving, addMember, t }: AddMemberFormProps): ReactNode {
  const [name, setName] = useState('')
  const [summary, setSummary] = useState('')
  const [roleId, setRoleId] = useState<string>('developer')
  const [problem, setProblem] = useState<string | null>(null)
  const submit = (event: { preventDefault: () => void }): void => {
    event.preventDefault()
    if (name.trim() === '') return
    setProblem(null)
    void addMember(name.trim(), summary.trim(), roleId).then((outcome) => {
      if (outcome === 'saved') {
        setName('')
        setSummary('')
      } else {
        setProblem(outcome === 'stale' ? t('memberStale') : outcome.failed)
      }
    })
  }
  return (
    <form className={css.addForm} onSubmit={submit} data-team-add-member="">
      <h3 className={css.addTitle}>{t('addMember')}</h3>
      <label className={css.field}>
        <span className={css.fieldLabel}>{t('addMemberName')}</span>
        <input
          className={css.input}
          value={name}
          placeholder={t('addMemberNamePlaceholder')}
          onChange={(event) => { setName(event.target.value) }}
        />
      </label>
      <label className={css.field}>
        <span className={css.fieldLabel}>{t('addMemberSummary')}</span>
        <input
          className={css.input}
          value={summary}
          placeholder={t('addMemberSummaryPlaceholder')}
          onChange={(event) => { setSummary(event.target.value) }}
        />
      </label>
      <label className={css.field}>
        <span className={css.fieldLabel}>{t('addMemberRole')}</span>
        <select
          className={css.input}
          value={roleId}
          onChange={(event) => { setRoleId(event.target.value) }}
        >
          {ROLE_PRESETS.map(preset => (
            <option key={preset} value={preset}>{t(roleKey(preset) ?? 'memberRole')}</option>
          ))}
        </select>
      </label>
      {problem !== null && <p className={css.problem} role="alert">{problem}</p>}
      <Button variant="primary" type="submit" disabled={saving || name.trim() === ''}>{t('addMemberSubmit')}</Button>
    </form>
  )
}
