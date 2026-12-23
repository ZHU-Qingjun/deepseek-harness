/** One team role's card: its current definition, its derived preset state, and its edit form. */
import { useCallback, useId, useState, type ChangeEvent, type ReactNode } from 'react'
import {
  Button, Input, Modal, RiskConfirmation, SegmentedControl, Switch, Tag,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { NS, TeamRolesLocaleKey } from './locales.ts'
import {
  type TeamRole, type TeamRoleCapabilities, type TeamRoleDangerousCapability, type TeamRoleDraft,
  type TeamRolesState, type TeamRoleWriteOutcome,
} from './team-roles-controller.ts'
import css from './TeamRoleCard.module.css'

/** Capabilities a card confirms before it saves them for the first time. */
type DangerousCapability = TeamRoleDangerousCapability

/** What a pending risk confirmation authorizes: one edit draft or one reset. */
interface PendingConfirmation {
  /** Whether the confirmed write is the edit form's save or the restore action. */
  readonly kind: 'save' | 'reset'
  /** Capabilities the person is asked to confirm. */
  readonly capabilities: readonly DangerousCapability[]
}

/** Locale key naming each filesystem capability on a card's tag row. */
const FILESYSTEM_LABELS: Readonly<Record<TeamRoleCapabilities['filesystem'], TeamRolesLocaleKey>> = {
  none: 'fs.none',
  read: 'fs.read',
  readwrite: 'fs.readwrite',
}

/**
 * Compare capability switches with the stored ones.
 * @param stored - the switches the record holds.
 * @param draft - the switches the form would save.
 * @returns the capabilities the draft grants that the record does not.
 */
export function newlyDangerous(stored: TeamRoleCapabilities, draft: TeamRoleCapabilities): DangerousCapability[] {
  const granted: DangerousCapability[] = []
  if (draft.filesystem === 'readwrite' && stored.filesystem !== 'readwrite') granted.push('readwrite')
  if (draft.bash && !stored.bash) granted.push('bash')
  if (draft.web && !stored.web) granted.push('web')
  return granted
}

/**
 * Copy one role's stored fields into an editable draft.
 * @param role - the role as the page read it.
 * @returns a draft the form edits.
 */
export function draftOf(role: TeamRole): TeamRoleDraft {
  return {
    name: role.name,
    description: role.description,
    instructions: role.instructions,
    capabilities: { ...role.capabilities },
  }
}

/** Drop the model override when the field is cleared, instead of storing an empty id. */
function capabilitiesWithModel(capabilities: TeamRoleCapabilities, text: string): TeamRoleCapabilities {
  const model = text.trim()
  if (model !== '') return { ...capabilities, model }
  const { model: _model, ...rest } = capabilities
  return rest
}

/** Props of one role card. */
export interface TeamRoleCardProps {
  /** The role as the page read it. */
  readonly role: TeamRole
  /** Page state the card reports its busy, stale, and failure state from. */
  readonly state: TeamRolesState
  /** Whether a built-in seed defines this role, so it can be restored. */
  readonly builtin: boolean
  /** Submit edited fields. */
  readonly save: (
    role: TeamRole, draft: TeamRoleDraft, confirmed?: readonly TeamRoleDangerousCapability[],
  ) => Promise<TeamRoleWriteOutcome>
  /** Restore the built-in seed content. */
  readonly reset: (role: TeamRole, confirmed?: readonly TeamRoleDangerousCapability[]) => Promise<TeamRoleWriteOutcome>
  /** Mount the derived preset again. */
  readonly retryMount: (role: TeamRole) => Promise<void>
  /** Read every role again after a stale revision. */
  readonly reload: () => Promise<void>
  /** `agent-team` roles dictionary translator. */
  readonly t: TranslateNS<typeof NS>
}

/**
 * Render one role: its definition, capability tags, preset diagnostics, and
 * the edit form with the confirmations a dangerous grant and a restore need.
 * @param props - the role, page state, write actions, and copy.
 * @returns the role card.
 */
export function TeamRoleCard({ role, state, builtin, save, reset, retryMount, reload, t }: TeamRoleCardProps): ReactNode {
  const id = useId()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<TeamRoleDraft>(() => draftOf(role))
  const [pending, setPending] = useState<PendingConfirmation | undefined>(undefined)
  const [acknowledged, setAcknowledged] = useState(false)
  const [confirmingReset, setConfirmingReset] = useState(false)
  const roleId = String(role.id)
  const busy = state.busy === roleId
  const stale = state.stale === roleId
  const failure = state.failure?.role === roleId ? state.failure.message : undefined

  const beginEdit = useCallback((): void => {
    setDraft(draftOf(role))
    setEditing(true)
  }, [role])

  const cancelEdit = useCallback((): void => {
    setEditing(false)
    setPending(undefined)
    setAcknowledged(false)
  }, [])

  const onChangeName = useCallback((event: ChangeEvent<HTMLInputElement>): void => {
    const value = event.target.value
    setDraft(current => ({ ...current, name: value }))
  }, [])

  const onChangeDescription = useCallback((event: ChangeEvent<HTMLInputElement>): void => {
    const value = event.target.value
    setDraft(current => ({ ...current, description: value }))
  }, [])

  const onChangeInstructions = useCallback((event: ChangeEvent<HTMLTextAreaElement>): void => {
    const value = event.target.value
    setDraft(current => ({ ...current, instructions: value }))
  }, [])

  const onChangeModel = useCallback((event: ChangeEvent<HTMLInputElement>): void => {
    const value = event.target.value
    setDraft(current => ({ ...current, capabilities: capabilitiesWithModel(current.capabilities, value) }))
  }, [])

  const onFilesystem = useCallback((filesystem: TeamRoleCapabilities['filesystem']): void => {
    setDraft(current => ({ ...current, capabilities: { ...current.capabilities, filesystem } }))
  }, [])

  const onBash = useCallback((bash: boolean): void => {
    setDraft(current => ({ ...current, capabilities: { ...current.capabilities, bash } }))
  }, [])

  const onWeb = useCallback((web: boolean): void => {
    setDraft(current => ({ ...current, capabilities: { ...current.capabilities, web } }))
  }, [])

  const onSkills = useCallback((skills: boolean): void => {
    setDraft(current => ({ ...current, capabilities: { ...current.capabilities, skills } }))
  }, [])

  /**
   * Fold one write outcome: an accepted write leaves the form, and a refusal
   * that names added capabilities asks the person to confirm them.
   * @param kind - which write the outcome belongs to.
   * @param outcome - what the controller reported.
   */
  const applyOutcome = useCallback((kind: 'save' | 'reset', outcome: TeamRoleWriteOutcome): void => {
    if (outcome === 'saved') {
      setEditing(false)
      return
    }
    if (typeof outcome === 'object') {
      setAcknowledged(false)
      setPending({ kind, capabilities: outcome.added })
    }
  }, [])

  /**
   * Submit one edit with the capabilities the person confirmed; absent keeps
   * the request free of a confirmation list.
   * @param confirmed - capabilities the pending confirmation authorized.
   */
  const submitEdit = useCallback((confirmed: readonly DangerousCapability[] | undefined): void => {
    setPending(undefined)
    setAcknowledged(false)
    void save(role, draft, confirmed).then((outcome) => { applyOutcome('save', outcome) })
  }, [applyOutcome, draft, role, save])

  const onSubmit = useCallback((event: { preventDefault: () => void }): void => {
    event.preventDefault()
    const dangerous = newlyDangerous(role.capabilities, draft.capabilities)
    if (dangerous.length === 0) {
      submitEdit(undefined)
      return
    }
    setAcknowledged(false)
    setPending({ kind: 'save', capabilities: dangerous })
  }, [draft.capabilities, role.capabilities, submitEdit])

  const closePending = useCallback((): void => {
    setPending(undefined)
    setAcknowledged(false)
  }, [])

  const confirmPending = useCallback((): void => {
    if (pending === undefined) return
    if (pending.kind === 'reset') {
      setPending(undefined)
      setAcknowledged(false)
      void reset(role, pending.capabilities).then((outcome) => { applyOutcome('reset', outcome) })
      return
    }
    submitEdit(pending.capabilities)
  }, [applyOutcome, pending, reset, role, submitEdit])

  const openReset = useCallback((): void => { setConfirmingReset(true) }, [])
  const closeReset = useCallback((): void => { setConfirmingReset(false) }, [])

  const confirmReset = useCallback((): void => {
    setConfirmingReset(false)
    // The seed's capabilities belong to the Host; a reset that widens reach
    // comes back as a confirmation refusal naming exactly what it adds.
    void reset(role).then((outcome) => { applyOutcome('reset', outcome) })
  }, [applyOutcome, reset, role])

  const retry = useCallback((): void => { void retryMount(role) }, [retryMount, role])
  const reloadRoles = useCallback((): void => { void reload() }, [reload])

  const name = editing ? draft.name : role.name
  const description = editing ? draft.description : role.description
  const capabilities = editing ? draft.capabilities : role.capabilities
  const filesystemLabel = t(FILESYSTEM_LABELS[capabilities.filesystem])

  return (
    <section className={css.card} data-team-role={roleId}>
      <header className={css.head}>
        <h3 className={css.name}>{name}</h3>
        {builtin && <Tag tone="outline" className={css.badge}>{t('builtin')}</Tag>}
        {role.broken !== undefined && (
          <Tag tone="danger" className={css.badge}>{t('brokenBadge')}</Tag>
        )}
      </header>
      <p className={css.description}>{description}</p>
      <ul className={css.capabilities} data-team-role-capabilities="">
        <li><Tag tone="quiet">{filesystemLabel}</Tag></li>
        {capabilities.bash && <li><Tag tone="quiet">{t('capability.bash')}</Tag></li>}
        {capabilities.web && <li><Tag tone="quiet">{t('capability.web')}</Tag></li>}
        {capabilities.skills && <li><Tag tone="quiet">{t('capability.skills')}</Tag></li>}
        {capabilities.model !== undefined && (
          <li><Tag tone="quiet">{t('capability.model', { model: capabilities.model })}</Tag></li>
        )}
      </ul>
      {role.broken !== undefined && (
        <p className={css.problem} role="alert" data-team-role-broken="">
          {t('broken', { message: role.broken })}
        </p>
      )}
      {stale && (
        <p className={css.problem} role="alert" data-team-role-stale="">
          {t('stale')}
        </p>
      )}
      {failure !== undefined && (
        <p className={css.problem} role="alert" data-team-role-failure="">{t('writeFailed', { message: failure })}</p>
      )}

      {editing && (
        <form className={css.form} onSubmit={onSubmit}>
          <label className={css.field} htmlFor={`${id}-name`}>
            <span className={css.fieldLabel}>{t('field.name')}</span>
            <Input id={`${id}-name`} value={draft.name} onChange={onChangeName} />
          </label>
          <label className={css.field} htmlFor={`${id}-description`}>
            <span className={css.fieldLabel}>{t('field.description')}</span>
            <Input id={`${id}-description`} value={draft.description} onChange={onChangeDescription} />
          </label>
          <label className={css.field} htmlFor={`${id}-instructions`}>
            <span className={css.fieldLabel}>{t('field.instructions')}</span>
            <textarea
              id={`${id}-instructions`}
              className={css.instructions}
              value={draft.instructions}
              rows={6}
              onChange={onChangeInstructions}
            />
          </label>
          <div className={css.field}>
            <span className={css.fieldLabel}>{t('field.filesystem')}</span>
            <SegmentedControl
              id={`${id}-filesystem`}
              value={draft.capabilities.filesystem}
              label={t('field.filesystem')}
              options={[
                { value: 'none', label: t('fs.none') },
                { value: 'read', label: t('fs.read') },
                { value: 'readwrite', label: t('fs.readwrite') },
              ]}
              onChange={onFilesystem}
            />
          </div>
          <div className={css.toggles}>
            <span className={css.toggle}>
              <Switch checked={draft.capabilities.bash} label={t('field.bash')} onChange={onBash} />
              <span>{t('field.bash')}</span>
            </span>
            <span className={css.toggle}>
              <Switch checked={draft.capabilities.web} label={t('field.web')} onChange={onWeb} />
              <span>{t('field.web')}</span>
            </span>
            <span className={css.toggle}>
              <Switch checked={draft.capabilities.skills} label={t('field.skills')} onChange={onSkills} />
              <span>{t('field.skills')}</span>
            </span>
          </div>
          <label className={css.field} htmlFor={`${id}-model`}>
            <span className={css.fieldLabel}>{t('field.model')}</span>
            <Input
              id={`${id}-model`}
              value={draft.capabilities.model ?? ''}
              placeholder={t('field.modelPlaceholder')}
              onChange={onChangeModel}
            />
          </label>
          <div className={css.actions}>
            <Button variant="outline" onClick={cancelEdit}>{t('cancel')}</Button>
            <Button variant="primary" type="submit" disabled={busy || stale}>
              {busy ? t('saving') : t('save')}
            </Button>
          </div>
        </form>
      )}
      {!editing && (
        <div className={css.actions}>
          <Button variant="outline" onClick={beginEdit} disabled={stale}>{t('edit')}</Button>
          {builtin && (
            <Button variant="outline" onClick={openReset} disabled={busy || stale}>{t('restore')}</Button>
          )}
          {role.broken !== undefined && (
            <Button variant="outline" onClick={retry} disabled={busy}>{t('retryMount')}</Button>
          )}
          {stale && <Button variant="primary" onClick={reloadRoles}>{t('reload')}</Button>}
        </div>
      )}

      <RiskConfirmation
        open={pending !== undefined}
        title={t('risk.title')}
        description={t('risk.body', {
          name: pending?.kind === 'reset' ? role.name : draft.name,
          capabilities: (pending?.capabilities ?? []).map(capability => t(`risk.capability.${capability}`)).join(t('risk.separator')),
        })}
        acknowledgeLabel={t('risk.acknowledge')}
        cancelLabel={t('cancel')}
        closeLabel={t('cancel')}
        confirmLabel={t('risk.confirm')}
        acknowledged={acknowledged}
        disabled={busy}
        onAcknowledgedChange={setAcknowledged}
        onCancel={closePending}
        onConfirm={confirmPending}
      />
      <Modal
        open={confirmingReset}
        onClose={closeReset}
        title={t('restoreTitle')}
        closeLabel={t('cancel')}
        footer={(
          <>
            <Button variant="outline" onClick={closeReset}>{t('cancel')}</Button>
            <Button variant="primary" disabled={busy} onClick={confirmReset}>{t('restoreConfirm')}</Button>
          </>
        )}
      >
        <p className={css.description}>{t('restoreBody', { name: role.name })}</p>
      </Modal>
    </section>
  )
}
