/** The Agent Flows tab: each flow's ordered steps, human check gates, and trigger. */
import { useCallback, useState, type ReactNode } from 'react'
import { Button, IconPlusOutlineRegular, IconTrashOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {
  TeamFlowDraft, TeamFlowRecord, TeamFlowRun, TeamFlowStep, TeamFlowTrigger, TeamMemberRecord, TeamWorkspaceRecord, TeamWriteOutcome,
} from './team-workspace-controller.ts'
import type { NS } from './locales.ts'
import css from './TeamFlowsPanel.module.css'

/** Props of the flows tab. */
export interface TeamFlowsPanelProps extends PropsLocale<typeof NS> {
  /** The team whose flows show. */
  readonly workspace: TeamWorkspaceRecord
  /** Whether a write is in flight. */
  readonly saving: boolean
  /** Add one flow. */
  readonly addFlow: (name: string, description: string) => Promise<TeamWriteOutcome>
  /** Edit one flow. */
  readonly updateFlow: (flowId: string, draft: TeamFlowDraft) => Promise<TeamWriteOutcome>
  /** Remove one flow. */
  readonly removeFlow: (flowId: string) => Promise<TeamWriteOutcome>
  /** Read the workspace list again after a stale write. */
  readonly reloadWorkspaces: () => void
  /** Register or clear the Host schedule for one flow's trigger. */
  readonly syncFlowSchedule: (flowId: string) => Promise<TeamWriteOutcome>
  /** Start one recorded run of a flow. */
  readonly startFlowRun: (flowId: string) => Promise<TeamWriteOutcome>
  /** Record one step's outcome in a run. */
  readonly advanceFlowRun: (
    runId: string, stepId: string, status: 'confirm' | 'running' | 'completed' | 'failed', detail?: string,
    artifacts?: readonly string[],
  ) => Promise<TeamWriteOutcome>
  /** Stop one run that is still going. */
  readonly cancelFlowRun: (runId: string) => Promise<TeamWriteOutcome>
}

/** Members one flow may name as a step's owner. */
function flowMembers(workspace: TeamWorkspaceRecord): readonly TeamMemberRecord[] {
  return [workspace.assistant, ...workspace.members]
}

/**
 * Render the flows tab: one card per Agent Flow with its steps and trigger, and
 * the form that adds another flow.
 * @param props - the flows, the write actions, and the copy.
 * @returns the flows tab element tree.
 */
export function TeamFlowsPanel(props: TeamFlowsPanelProps): ReactNode {
  const { workspace, t } = props
  return (
    <div className={css.section} data-team-flows-panel="">
      <p className={css.description}>{t('flowsDescription')}</p>
      {workspace.flows.length === 0
        ? <p className={css.empty}>{t('flowsEmpty')}</p>
        : (
          <ul className={css.list}>
            {workspace.flows.map(flow => (
              <li key={String(flow.id)}>
                <FlowCard
                  flow={flow}
                  workspace={workspace}
                  saving={props.saving}
                  updateFlow={props.updateFlow}
                  removeFlow={props.removeFlow}
                  reloadWorkspaces={props.reloadWorkspaces}
                  syncFlowSchedule={props.syncFlowSchedule}
                  startFlowRun={props.startFlowRun}
                  advanceFlowRun={props.advanceFlowRun}
                  cancelFlowRun={props.cancelFlowRun}
                  t={t}
                />
              </li>
            ))}
          </ul>
        )}
      <AddFlowForm saving={props.saving} addFlow={props.addFlow} t={t} />
    </div>
  )
}

/** Props of one flow card. */
interface FlowCardProps extends PropsLocale<typeof NS> {
  /** The flow the card shows. */
  readonly flow: TeamFlowRecord
  /** The team, for the member names its steps name. */
  readonly workspace: TeamWorkspaceRecord
  /** Whether a write is in flight. */
  readonly saving: boolean
  /** Edit the flow. */
  readonly updateFlow: (flowId: string, draft: TeamFlowDraft) => Promise<TeamWriteOutcome>
  /** Remove the flow. */
  readonly removeFlow: (flowId: string) => Promise<TeamWriteOutcome>
  /** Read the workspace list again after a stale write. */
  readonly reloadWorkspaces: () => void
  /** Register or clear the Host schedule for one flow's trigger. */
  readonly syncFlowSchedule: (flowId: string) => Promise<TeamWriteOutcome>
  /** Start one recorded run of the flow. */
  readonly startFlowRun: (flowId: string) => Promise<TeamWriteOutcome>
  /** Record one step's outcome in a run. */
  readonly advanceFlowRun: (
    runId: string, stepId: string, status: 'confirm' | 'running' | 'completed' | 'failed', detail?: string,
    artifacts?: readonly string[],
  ) => Promise<TeamWriteOutcome>
  /** Stop one run that is still going. */
  readonly cancelFlowRun: (runId: string) => Promise<TeamWriteOutcome>
}

/** One flow at a glance: its trigger, the ordered steps, its runs, and the edit controls. */
function FlowCard({
  flow, workspace, saving, updateFlow, removeFlow, reloadWorkspaces, syncFlowSchedule, startFlowRun, advanceFlowRun,
  cancelFlowRun, t,
}: FlowCardProps): ReactNode {
  const [editing, setEditing] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const members = flowMembers(workspace)
  const memberName = (id: string): string => members.find(member => String(member.id) === id)?.name ?? t('flowNoMember')
  const trigger = flow.trigger.kind === 'manual'
    ? t('flowTriggerManual')
    : `${t('flowTriggerSchedule')} · ${flow.trigger.cron}`
  const runFlow = useCallback((): void => {
    setProblem(null)
    void startFlowRun(String(flow.id)).then((outcome) => {
      if (outcome === 'stale') setProblem(t('flowRunStale'))
      else if (outcome !== 'saved') setProblem(t('flowRunFailed', { message: typeof outcome === 'string' ? outcome : outcome.failed }))
    })
  }, [flow.id, startFlowRun, t])

  return (
    <article className={css.card} data-team-flow-card={String(flow.id)}>
      <header className={css.cardHead}>
        <h3 className={css.cardTitle}>{flow.name}</h3>
        <span className={css.trigger}>{trigger}</span>
        <button
          type="button"
          className={css.iconButton}
          aria-label={`${t('flowRemove')}: ${flow.name}`}
          title={t('flowRemove')}
          disabled={saving}
          onClick={() => {
            setProblem(null)
            void removeFlow(String(flow.id)).then((outcome) => {
              if (outcome === 'stale') setProblem(t('flowStale'))
              else if (outcome !== 'saved') setProblem(t('flowFailed', { message: outcome.failed }))
            })
          }}
        >
          <IconTrashOutlineRegular aria-hidden="true" />
        </button>
      </header>
      {flow.description !== '' && <p className={css.cardDescription}>{flow.description}</p>}
      {flow.steps.length === 0
        ? <p className={css.empty}>{t('flowStepsEmpty')}</p>
        : (
          <ol className={css.steps}>
            {flow.steps.map(step => (
              <li key={step.id} className={css.step} data-team-flow-step={step.id}>
                <span className={css.stepMember}>{memberName(String(step.memberId))}</span>
                <span className={css.stepInstruction}>{step.instruction}</span>
                <span className={step.gate === 'confirm' ? css.gate : css.gateNone}>
                  {t(step.gate === 'confirm' ? 'stepGateConfirm' : 'stepGateNone')}
                </span>
              </li>
            ))}
          </ol>
        )}
      <div className={css.flowActions}>
        <Button
          variant="outline"
          type="button"
          disabled={saving || flow.steps.length === 0}
          data-team-flow-run={String(flow.id)}
          onClick={runFlow}
        >
          {t('flowsRun')}
        </Button>
      </div>
      {problem !== null && (
        <p className={css.problem} role="alert">
          {problem}
          <Button variant="ghost" type="button" onClick={reloadWorkspaces}>{t('reload')}</Button>
        </p>
      )}
      <FlowRuns
        runs={workspace.runs.filter(run => run.flowId === flow.id)}
        saving={saving}
        advanceFlowRun={advanceFlowRun}
        cancelFlowRun={cancelFlowRun}
        onError={setProblem}
        t={t}
      />
      <button type="button" className={css.editToggle} data-team-flow-edit={String(flow.id)} onClick={() => { setEditing(!editing) }}>
        {t('flowSave')}
      </button>
      {editing && (
        <FlowEditor
          flow={flow}
          members={members}
          saving={saving}
          updateFlow={updateFlow}
          onError={setProblem}
          syncSchedule={syncFlowSchedule}
          t={t}
        />
      )}
    </article>
  )
}

/** Props of one flow's editor. */
interface FlowEditorProps extends PropsLocale<typeof NS> {
  /** The flow the editor edits. */
  readonly flow: TeamFlowRecord
  /** Members a step may name. */
  readonly members: readonly TeamMemberRecord[]
  /** Whether a write is in flight. */
  readonly saving: boolean
  /** Edit the flow. */
  readonly updateFlow: (flowId: string, draft: TeamFlowDraft) => Promise<TeamWriteOutcome>
  /** Report a write failure where the editor sits. */
  readonly onError: (message: string | null) => void
  /** Register or clear the Host schedule for this flow's trigger. */
  readonly syncSchedule: (flowId: string) => Promise<TeamWriteOutcome>
}

/** Mutable draft of one flow step, so a new step gets its id before it is stored. */
interface StepDraft {
  readonly id: string
  readonly memberId: string
  readonly instruction: string
  readonly gate: TeamFlowStep['gate']
}

/** A step identity unique within one draft. */
function nextStepId(steps: readonly StepDraft[]): string {
  const taken = new Set(steps.map(step => step.id))
  let index = steps.length + 1
  while (taken.has(`step-${String(index)}`)) index += 1
  return `step-${String(index)}`
}

/** A run-step button carrying the run, step, and next status it applies. */
type RunStepButtonEvent = {
  readonly currentTarget: {
    readonly dataset: {
      readonly runId?: string
      readonly stepId?: string
      readonly nextStatus?: string
      readonly detail?: string
    }
    /** The nearest run record, which holds this step's artifact input. */
    closest(selector: string): { getAttribute(name: string): string | null } | null
  }
}

/** A run cancel button carrying the run it cancels. */
type RunCancelButtonEvent = {
  readonly currentTarget: { readonly dataset: { readonly runId?: string } }
}

/** Props of the runs list one flow shows. */
interface FlowRunsProps extends PropsLocale<typeof NS> {
  /** Recorded runs that belong to this flow, oldest first. */
  readonly runs: readonly TeamFlowRun[]
  /** Whether a write is in flight. */
  readonly saving: boolean
  /** Record one step's outcome in a run. */
  readonly advanceFlowRun: (
    runId: string, stepId: string, status: 'confirm' | 'running' | 'completed' | 'failed', detail?: string,
    artifacts?: readonly string[],
  ) => Promise<TeamWriteOutcome>
  /** Stop one run that is still going. */
  readonly cancelFlowRun: (runId: string) => Promise<TeamWriteOutcome>
  /** Report a write failure where the run list sits. */
  readonly onError: (message: string | null) => void
}

/** Copy key for one run's status. */
function runStatusLabel(t: FlowRunsProps['t'], status: string): string {
  switch (status) {
    case 'running': return t('flowRunStatusRunning')
    case 'completed': return t('flowRunStatusCompleted')
    case 'failed': return t('flowRunStatusFailed')
    case 'canceled': return t('flowRunStatusCanceled')
    default: return status
  }
}

/** Copy key for one run step's status. */
function runStepLabel(t: FlowRunsProps['t'], status: string): string {
  switch (status) {
    case 'confirm': return t('flowRunStepConfirm')
    case 'running': return t('flowRunStepRunning')
    case 'pending': return t('flowRunStepPending')
    case 'completed': return t('flowRunStepCompleted')
    case 'failed': return t('flowRunStepUpdateFailed')
    case 'skipped': return t('flowRunStepSkipped')
    default: return status
  }
}

/**
 * Render one flow's recorded runs, newest first: each run's status and steps,
 * with the actions that confirm, complete, fail, or cancel it.
 * @param props - the flow, the run actions, and the copy.
 * @returns the runs list element tree.
 */
function FlowRuns({ runs, saving, advanceFlowRun, cancelFlowRun, onError, t }: FlowRunsProps): ReactNode {
  const cancelRun = useCallback((event: RunCancelButtonEvent): void => {
    const runId = event.currentTarget.dataset.runId
    if (runId === undefined) return
    onError(null)
    void cancelFlowRun(runId).then((outcome) => {
      if (outcome === 'stale') onError(t('flowRunStale'))
      else if (outcome !== 'saved') onError(t('flowRunStepUpdateFailed', { message: typeof outcome === 'string' ? outcome : outcome.failed }))
    })
  }, [cancelFlowRun, onError, t])
  const advanceStep = useCallback((event: RunStepButtonEvent): void => {
    const { runId, stepId, nextStatus, detail } = event.currentTarget.dataset
    if (runId === undefined || stepId === undefined || nextStatus === undefined) return
    const recordId = event.currentTarget.closest('[data-team-flow-run-record]')
      ?.getAttribute('data-team-flow-run-record') ?? ''
    const artifactInput = document.querySelector(
      `[data-team-flow-run-record="${recordId}"] [data-run-artifact-input="${stepId}"]`,
    ) as HTMLInputElement | null
    const artifacts = (artifactInput?.value ?? '').split(',').map(entry => entry.trim()).filter(entry => entry !== '')
    onError(null)
    void advanceFlowRun(runId, stepId, nextStatus as 'confirm' | 'running' | 'completed' | 'failed', detail, artifacts).then((outcome) => {
      if (outcome === 'stale') onError(t('flowRunStale'))
      else if (outcome !== 'saved') onError(t('flowRunStepUpdateFailed', { message: typeof outcome === 'string' ? outcome : outcome.failed }))
    })
  }, [advanceFlowRun, onError, t])
  if (runs.length === 0) return null
  return (
    <section className={css.runs} aria-label={t('flowsRuns')} data-team-flow-runs="">
      <h4 className={css.runsTitle}>{t('flowsRuns')}</h4>
      <ul className={css.runList}>
        {runs.slice().reverse().map(run => (
          <li key={String(run.id)} className={css.run} data-team-flow-run-record={String(run.id)}>
            <span className={css.runHead}>
              <span className={css.runStatus} data-run-status={run.status}>{runStatusLabel(t, run.status)}</span>
              {run.status === 'running' && (
                <Button
                  variant="ghost"
                  type="button"
                  disabled={saving}
                  data-run-id={String(run.id)}
                  onClick={cancelRun}
                >
                  {t('flowRunCancel')}
                </Button>
              )}
            </span>
            <ol className={css.runSteps}>
              {run.steps.map(step => (
                <li key={step.stepId} className={css.runStep} data-run-step-status={step.status}>
                  <span className={css.runStepStatus}>{runStepLabel(t, step.status)}</span>
                  <span className={css.runStepInstruction}>{step.instruction}</span>
                  {step.artifacts.length > 0 && (
                    <span className={css.runStepArtifacts} data-run-step-artifacts="">
                      {step.artifacts.join(' · ')}
                    </span>
                  )}
                  {step.detail !== undefined && <span className={css.runStepDetail}>{step.detail}</span>}
                  {step.status === 'confirm' && run.status === 'running' && (
                    <Button
                      variant="ghost"
                      type="button"
                      disabled={saving}
                      data-run-id={String(run.id)}
                      data-step-id={step.stepId}
                      data-next-status="running"
                      onClick={advanceStep}
                    >
                      {t('flowRunStepConfirmAction')}
                    </Button>
                  )}
                  {(step.status === 'running' || step.status === 'pending') && run.status === 'running' && (
                    <>
                      <Button
                        variant="ghost"
                        type="button"
                        disabled={saving}
                        data-run-id={String(run.id)}
                        data-step-id={step.stepId}
                        data-next-status="completed"
                        onClick={advanceStep}
                      >
                        {t('flowRunStepCompleteAction')}
                      </Button>
                      <input
                        className={css.runArtifactInput}
                        type="text"
                        aria-label={t('flowRunStepArtifacts')}
                        placeholder={t('flowRunStepArtifactsPlaceholder')}
                        data-run-artifact-input={step.stepId}
                      />
                      <Button
                        variant="ghost"
                        type="button"
                        disabled={saving}
                        data-run-id={String(run.id)}
                        data-step-id={step.stepId}
                        data-next-status="failed"
                        data-detail={t('flowRunStepFailReason')}
                        onClick={advanceStep}
                      >
                        {t('flowRunStepFailAction')}
                      </Button>
                    </>
                  )}
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * Render one flow's editor: name, description, trigger, and the ordered steps.
 * @param props - the flow, the members, and the write callback.
 * @returns the editor element tree.
 */
function FlowEditor({ flow, members, saving, updateFlow, onError, syncSchedule, t }: FlowEditorProps): ReactNode {
  const [name, setName] = useState(flow.name)
  const [description, setDescription] = useState(flow.description)
  const [trigger, setTrigger] = useState<TeamFlowTrigger>(flow.trigger)
  const [steps, setSteps] = useState<readonly StepDraft[]>(() =>
    flow.steps.map(step => ({ id: step.id, memberId: String(step.memberId), instruction: step.instruction, gate: step.gate })))
  const [notice, setNotice] = useState<string | null>(null)

  const removeStep = useCallback((event: { currentTarget: { dataset: { stepId?: string } } }): void => {
    const id = event.currentTarget.dataset.stepId
    if (id === undefined) return
    setSteps(current => current.filter(candidate => candidate.id !== id))
  }, [])
  const addStep = useCallback((): void => {
    setSteps(current => [...current, {
      id: nextStepId(current), memberId: members[0] === undefined ? '' : String(members[0].id), instruction: '', gate: 'none',
    }])
  }, [members])

  const save = useCallback((): void => {
    setNotice(null)
    onError(null)
    void updateFlow(String(flow.id), {
      name: name.trim() === '' ? flow.name : name.trim(),
      description: description.trim(),
      trigger,
      steps: steps.map(step => ({
        id: step.id,
        memberId: step.memberId as TeamMemberRecord['id'],
        instruction: step.instruction,
        gate: step.gate,
      })),
    }).then(async (outcome) => {
      if (outcome !== 'saved') {
        if (outcome === 'stale') onError(t('flowStale'))
        else onError(t('flowFailed', { message: outcome.failed }))
        return
      }
      // A saved trigger may have become a schedule, so register or clear the Host task.
      const synced = await syncSchedule(String(flow.id))
      if (synced === 'stale') onError(t('flowStale'))
      else if (synced !== 'saved') onError(t('flowFailed', { message: synced.failed }))
      else setNotice(t('flowSaved'))
    })
  }, [description, flow.id, name, onError, steps, syncSchedule, t, trigger, updateFlow])

  const updateStep = (id: string, patch: Partial<StepDraft>): void => {
    setSteps(current => current.map(step => (step.id === id ? { ...step, ...patch } : step)))
  }

  return (
    <div className={css.editor} data-team-flow-editor="">
      <label className={css.field}>
        <span className={css.fieldLabel}>{t('addFlowName')}</span>
        <input className={css.input} value={name} onChange={(event) => { setName(event.target.value) }} />
      </label>
      <label className={css.field}>
        <span className={css.fieldLabel}>{t('addFlowDescription')}</span>
        <input className={css.input} value={description} onChange={(event) => { setDescription(event.target.value) }} />
      </label>
      <div className={css.field}>
        <span className={css.fieldLabel}>{t('flowTrigger')}</span>
        <select
          className={css.input}
          value={trigger.kind}
          onChange={(event) => {
            setTrigger(event.target.value === 'schedule'
              ? {
                kind: 'schedule',
                cron: trigger.kind === 'schedule' ? trigger.cron : '',
                timeZone: trigger.kind === 'schedule' ? trigger.timeZone : 'UTC',
              }
              : { kind: 'manual' })
          }}
        >
          <option value="manual">{t('flowTriggerManual')}</option>
          <option value="schedule">{t('flowTriggerSchedule')}</option>
        </select>
        {trigger.kind === 'schedule' && (
          <input
            className={css.input}
            value={trigger.cron}
            placeholder={t('flowTriggerCronPlaceholder')}
            aria-label={t('flowTriggerCron')}
            onChange={(event) => {
              setTrigger({
                kind: 'schedule',
                cron: event.target.value,
                timeZone: trigger.timeZone,
              })
            }}
          />
        )}
      </div>
      <div className={css.steps} data-team-flow-steps="">
        {steps.map(step => (
          <div key={step.id} className={css.stepRow} data-team-flow-step-row={step.id}>
            <select
              className={css.input}
              value={step.memberId}
              aria-label={t('stepMember')}
              onChange={(event) => { updateStep(step.id, { memberId: event.target.value }) }}
            >
              <option value="">{t('stepMemberPlaceholder')}</option>
              {members.map(member => (
                <option key={String(member.id)} value={String(member.id)}>{member.name}</option>
              ))}
            </select>
            <input
              className={css.input}
              value={step.instruction}
              placeholder={t('stepInstructionPlaceholder')}
              aria-label={t('stepInstruction')}
              onChange={(event) => { updateStep(step.id, { instruction: event.target.value }) }}
            />
            <select
              className={css.input}
              value={step.gate}
              aria-label={t('stepGate')}
              onChange={(event) => { updateStep(step.id, { gate: event.target.value === 'confirm' ? 'confirm' : 'none' }) }}
            >
              <option value="none">{t('stepGateNone')}</option>
              <option value="confirm">{t('stepGateConfirm')}</option>
            </select>
            <button
              type="button"
              className={css.iconButton}
              aria-label={t('flowRemoveStep')}
              title={t('flowRemoveStep')}
              data-step-id={step.id}
              onClick={removeStep}
            >
              <IconTrashOutlineRegular aria-hidden="true" />
            </button>
          </div>
        ))}
        <Button
          variant="outline"
          type="button"
          onClick={addStep}
        >
          <IconPlusOutlineRegular aria-hidden="true" />
          {t('addStep')}
        </Button>
      </div>
      {notice !== null && <p className={css.notice}>{notice}</p>}
      <Button variant="primary" type="button" data-team-flow-save="" disabled={saving} onClick={save}>
        {saving ? t('flowSaving') : t('flowSave')}
      </Button>
    </div>
  )
}

/** Props of the add-flow form. */
interface AddFlowFormProps extends PropsLocale<typeof NS> {
  /** Whether a write is in flight. */
  readonly saving: boolean
  /** Add one flow. */
  readonly addFlow: (name: string, description: string) => Promise<TeamWriteOutcome>
}

/** The flows tab's add form: a name and description, then one add press. */
function AddFlowForm({ saving, addFlow, t }: AddFlowFormProps): ReactNode {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const submit = (event: { preventDefault: () => void }): void => {
    event.preventDefault()
    if (name.trim() === '') return
    setProblem(null)
    void addFlow(name.trim(), description.trim()).then((outcome) => {
      if (outcome === 'saved') {
        setName('')
        setDescription('')
      } else {
        setProblem(outcome === 'stale' ? t('flowStale') : t('flowFailed', { message: outcome.failed }))
      }
    })
  }
  return (
    <form className={css.addForm} onSubmit={submit} data-team-add-flow="">
      <h3 className={css.addTitle}>{t('addFlow')}</h3>
      <label className={css.field}>
        <span className={css.fieldLabel}>{t('addFlowName')}</span>
        <input
          className={css.input}
          value={name}
          placeholder={t('addFlowNamePlaceholder')}
          onChange={(event) => { setName(event.target.value) }}
        />
      </label>
      <label className={css.field}>
        <span className={css.fieldLabel}>{t('addFlowDescription')}</span>
        <input
          className={css.input}
          value={description}
          placeholder={t('addFlowDescriptionPlaceholder')}
          onChange={(event) => { setDescription(event.target.value) }}
        />
      </label>
      {problem !== null && <p className={css.problem} role="alert">{problem}</p>}
      <Button variant="primary" type="submit" disabled={saving || name.trim() === ''}>{t('addFlowSubmit')}</Button>
    </form>
  )
}
