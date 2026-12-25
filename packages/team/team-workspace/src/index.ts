/**
 * Agent Team workspaces (`ctx.teamWorkspaces`): the team assistant, its
 * functional members, the reusable Agent Flows, and the norms that every
 * member follows. One durable record holds a whole workspace, and every write
 * replaces a sub-record at the revision the caller read.
 * @module @deepseek-ai/dsh-team-workspace
 */

import { Context, Service } from '@deepseek-ai/cordis'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type { KvTable } from '@deepseek-ai/dsh-storage-domain'
// Type-only: declares the optional `schedule` service Context merge this plugin uses when present.
import type {} from '@deepseek-ai/dsh-schedule'
import { teamWorkspaceDomainSpec } from './spec.ts'
import {
  TEAM_WORKSPACE_MEMBER_NOT_FOUND, TEAM_WORKSPACE_NOT_FOUND, TEAM_WORKSPACE_RECORD_INVALID,
  TEAM_WORKSPACE_STALE_REVISION, TeamWorkspaceError,
} from './error.ts'
import {
  TeamFlowId, TeamFlowRunId, TeamMemberId, TeamWorkspaceId,
  type TeamFlowDraft, type TeamFlowDraftAdd, type TeamFlowRecord, type TeamFlowRun, type TeamFlowRunStep,
  type TeamFlowRunView, type TeamMemberDraft, type TeamWorkspaceAssistantLink,
  type TeamMemberDraftAdd, type TeamMemberRecord, type TeamWorkspaceDraft, type TeamWorkspaceRecord,
  type TeamWorkspaceView,
} from './types.ts'

export {
  TEAM_WORKSPACE_MEMBER_NOT_FOUND, TEAM_WORKSPACE_NOT_FOUND, TEAM_WORKSPACE_RECORD_INVALID,
  TEAM_WORKSPACE_STALE_REVISION, TeamWorkspaceError,
} from './error.ts'
export {
  teamFlowRecord, teamFlowRun, teamFlowRunStep, teamFlowStep, teamFlowTrigger, teamMemberRecord,
  teamWorkspaceDomainSpec, teamWorkspaceRecord,
} from './spec.ts'
export { TeamFlowId, TeamFlowRunId, TeamMemberId, TeamWorkspaceId } from './types.ts'
export type * from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    teamWorkspaces: TeamWorkspaceRegistry
  }
}

/** Fields one workspace write commits, derived from the stored record. */
interface WorkspaceContent {
  readonly name: string
  readonly goal: string
  readonly norms: string
  readonly assistant: TeamMemberRecord
  readonly members: readonly TeamMemberRecord[]
  readonly flows: readonly TeamFlowRecord[]
  readonly runs: readonly TeamFlowRun[]
  readonly assistantSessionId?: string
}

/** Compare-and-set rejection reused by every write transaction. */
function staleRevision(id: string, current: number, expected: number): TeamWorkspaceError {
  return new TeamWorkspaceError(
    `team workspace '${id}' is at revision ${String(current)}; the request expects ${String(expected)}`,
    TEAM_WORKSPACE_STALE_REVISION,
  )
}

/** One generated identity that no stored record already carries. */
function generateId(taken: (id: string) => boolean): string {
  let candidate = ''
  do {
    candidate = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
  } while (taken(candidate))
  return candidate
}

/** A fresh member's fields, with the defaults a new member starts on. */
function newMember(id: TeamMemberId, add: TeamMemberDraftAdd): TeamMemberRecord {
  return {
    id,
    revision: 1,
    name: add.name,
    kind: 'role',
    summary: add.summary,
    roleId: add.roleId,
    mentor: null,
    model: null,
    skills: [],
    writeAccess: true,
  }
}

/**
 * Durable team workspace registry. Each workspace is one record holding the
 * assistant, the functional members, the flows, and the norms; every write is
 * a compare-and-set on the workspace revision, so a stale caller is rejected
 * before anything is stored.
 */
export class TeamWorkspaceRegistry extends TypertRemoteService {
  static inject = ['storageDomain']

  private table?: KvTable<TeamWorkspaceId, TeamWorkspaceRecord>

  /**
   * @param ctx - owning plugin context; the storage domain attaches to it.
   */
  constructor(ctx: Context) {
    super(ctx, 'teamWorkspaces')
  }

  /** Open the domain and reject a stored record whose id contradicts its key. */
  protected async [Service.init](): Promise<void> {
    const domain = await this.ctx.storageDomain.open(teamWorkspaceDomainSpec)
    this.ctx.effect(() => () => domain.close(), 'team-workspace.domainClose')
    this.table = domain.table('workspaces')
    this.validateRecords()
  }

  /**
   * Every stored workspace, in id order.
   * @returns each workspace beside the time it last changed.
   */
  @Remote('list')
  list(): Promise<TeamWorkspaceView[]> {
    const rows = [...this.requireTable().entries()].sort(([left], [right]) => String(left).localeCompare(String(right)))
    return Promise.resolve(rows.map(([, record]) => ({ workspace: record, updatedAt: Date.now() })))
  }

  /**
   * Read one workspace.
   * @param workspaceId - the workspace to read.
   * @returns the workspace and the time it last changed.
   * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown workspace.
   */
  @Remote('get')
  get(workspaceId: TeamWorkspaceId): Promise<TeamWorkspaceView | undefined> {
    const record = this.requireTable().get(workspaceId)
    return Promise.resolve(record === undefined ? undefined : { workspace: record, updatedAt: Date.now() })
  }

  /**
   * Create one workspace with a team assistant and no functional members or flows yet.
   * @param name - display name of the new team.
   * @param goal - one sentence describing what the team is for.
   * @returns the created workspace under its new identity.
   */
  @Remote('create')
  async create(name: string, goal: string): Promise<TeamWorkspaceView> {
    const table = this.requireTable()
    const id = TeamWorkspaceId(generateId(candidate => table.get(TeamWorkspaceId(candidate)) !== undefined))
    const assistantId = TeamMemberId(generateId(candidate => candidate === String(id)))
    const record: TeamWorkspaceRecord = {
      id,
      revision: 1,
      name,
      goal,
      norms: '',
      assistant: {
        id: assistantId,
        revision: 1,
        name: 'Team assistant',
        kind: 'assistant',
        summary: 'Coordinates the team, splits work, and reports back to you.',
        roleId: 'requirements',
        mentor: null,
        model: null,
        skills: [],
        writeAccess: false,
      },
      members: [],
      flows: [],
      runs: [],
    }
    await table.put(id, record)
    return { workspace: record, updatedAt: Date.now() }
  }

  /**
   * Replace the workspace's own fields, keeping its members and flows.
   * @param workspaceId - the workspace to edit.
   * @param draft - revision the caller read, plus the fields to replace.
   * @returns the committed workspace.
   * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
   * workspace and `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
   */
  @Remote('update')
  update(workspaceId: TeamWorkspaceId, draft: TeamWorkspaceDraft): Promise<TeamWorkspaceView> {
    return this.write(workspaceId, draft.expectedRevision, current => ({
      ...current,
      name: draft.name ?? current.name,
      goal: draft.goal ?? current.goal,
      norms: draft.norms ?? current.norms,
    }))
  }

  /**
   * Add one functional member to a workspace's roster.
   * @param workspaceId - the workspace to add to.
   * @param add - revision the caller read and the new member's name, summary, and role.
   * @returns the committed workspace.
   * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
   * workspace and `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
   */
  @Remote('addMember')
  addMember(workspaceId: TeamWorkspaceId, add: TeamMemberDraftAdd): Promise<TeamWorkspaceView> {
    return this.write(workspaceId, add.expectedRevision, (current) => {
      const taken = new Set<string>([String(current.assistant.id), ...current.members.map(member => String(member.id))])
      const member = newMember(TeamMemberId(generateId(candidate => taken.has(candidate))), add)
      return { ...current, members: [...current.members, member] }
    })
  }

  /**
   * Replace the submitted fields of one member, assistant or functional.
   * @param workspaceId - the workspace holding the member.
   * @param memberId - the member to edit.
   * @param draft - revision the caller read, plus the fields to replace.
   * @returns the committed workspace.
   * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
   * workspace, `TEAM_WORKSPACE_MEMBER_NOT_FOUND` for an unknown member, and
   * `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
   */
  @Remote('updateMember')
  updateMember(workspaceId: TeamWorkspaceId, memberId: TeamMemberId, draft: TeamMemberDraft): Promise<TeamWorkspaceView> {
    return this.write(workspaceId, draft.expectedRevision, (current) => {
      const replace = (member: TeamMemberRecord): TeamMemberRecord => ({
        ...member,
        revision: member.revision + 1,
        name: draft.name ?? member.name,
        summary: draft.summary ?? member.summary,
        roleId: draft.roleId ?? member.roleId,
        mentor: draft.mentor === undefined ? member.mentor : draft.mentor,
        model: draft.model === undefined ? member.model : draft.model,
        skills: draft.skills ?? member.skills,
        writeAccess: draft.writeAccess ?? member.writeAccess,
      })
      if (current.assistant.id === memberId) {
        return { ...current, assistant: replace(current.assistant) }
      }
      if (!current.members.some(member => member.id === memberId)) {
        throw new TeamWorkspaceError(`team workspace '${workspaceId}' has no member '${memberId}'`, TEAM_WORKSPACE_MEMBER_NOT_FOUND)
      }
      return {
        ...current,
        members: current.members.map(member => (member.id === memberId ? replace(member) : member)),
      }
    })
  }

  /**
   * Remove one functional member from a workspace. The assistant cannot be removed.
   * @param workspaceId - the workspace to remove from.
   * @param memberId - the member to remove.
   * @param expectedRevision - revision the caller read.
   * @returns the committed workspace.
   * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
   * workspace, `TEAM_WORKSPACE_MEMBER_NOT_FOUND` for an unknown member, and
   * `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
   */
  @Remote('removeMember')
  removeMember(workspaceId: TeamWorkspaceId, memberId: TeamMemberId, expectedRevision: number): Promise<TeamWorkspaceView> {
    return this.write(workspaceId, expectedRevision, (current) => {
      if (current.assistant.id === memberId) {
        throw new TeamWorkspaceError('the team assistant cannot be removed', TEAM_WORKSPACE_MEMBER_NOT_FOUND)
      }
      if (!current.members.some(member => member.id === memberId)) {
        throw new TeamWorkspaceError(`team workspace '${workspaceId}' has no member '${memberId}'`, TEAM_WORKSPACE_MEMBER_NOT_FOUND)
      }
      return { ...current, members: current.members.filter(member => member.id !== memberId) }
    })
  }

  /**
   * Add one reusable Agent Flow to a workspace.
   * @param workspaceId - the workspace to add to.
   * @param add - revision the caller read and the flow's name, description, and ordered steps.
   * @returns the committed workspace.
   * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
   * workspace and `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
   */
  @Remote('addFlow')
  addFlow(workspaceId: TeamWorkspaceId, add: TeamFlowDraftAdd): Promise<TeamWorkspaceView> {
    return this.write(workspaceId, add.expectedRevision, (current) => {
      const taken = new Set(current.flows.map(flow => String(flow.id)))
      const flow: TeamFlowRecord = {
        id: TeamFlowId(generateId(candidate => taken.has(candidate))),
        revision: 1,
        name: add.name,
        description: add.description,
        trigger: { kind: 'manual' },
        steps: add.steps,
      }
      return { ...current, flows: [...current.flows, flow] }
    })
  }

  /**
   * Replace the submitted fields of one Agent Flow.
   * @param workspaceId - the workspace holding the flow.
   * @param flowId - the flow to edit.
   * @param draft - revision the caller read, plus the fields to replace.
   * @returns the committed workspace.
   * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
   * workspace, `TEAM_WORKSPACE_MEMBER_NOT_FOUND` for an unknown flow, and
   * `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
   */
  @Remote('updateFlow')
  updateFlow(workspaceId: TeamWorkspaceId, flowId: TeamFlowId, draft: TeamFlowDraft): Promise<TeamWorkspaceView> {
    return this.write(workspaceId, draft.expectedRevision, (current) => {
      if (!current.flows.some(flow => flow.id === flowId)) {
        throw new TeamWorkspaceError(`team workspace '${workspaceId}' has no flow '${flowId}'`, TEAM_WORKSPACE_MEMBER_NOT_FOUND)
      }
      return {
        ...current,
        flows: current.flows.map(flow => (flow.id === flowId
          ? {
            ...flow,
            revision: flow.revision + 1,
            name: draft.name ?? flow.name,
            description: draft.description ?? flow.description,
            trigger: draft.trigger ?? flow.trigger,
            steps: draft.steps ?? flow.steps,
          }
          : flow)),
      }
    })
  }

  /**
   * Register or clear the Host schedule that runs one flow on its trigger. A
   * scheduled flow registers a schedule task that prompts the team assistant
   * conversation; a manual flow clears a schedule it previously registered.
   * The schedule id is stored on the flow so a later edit clears the same task.
   * @param workspaceId - the workspace holding the flow.
   * @param flowId - the flow whose schedule to sync.
   * @param expectedRevision - revision the caller read.
   * @returns the committed workspace.
   * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
   * workspace, `TEAM_WORKSPACE_MEMBER_NOT_FOUND` for an unknown flow, and
   * `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
   */
  @Remote('syncFlowSchedule')
  async syncFlowSchedule(workspaceId: TeamWorkspaceId, flowId: TeamFlowId, expectedRevision: number): Promise<TeamWorkspaceView> {
    const view = this.requireTable().get(workspaceId)
    if (view === undefined) {
      throw new TeamWorkspaceError(`unknown team workspace '${workspaceId}'`, TEAM_WORKSPACE_NOT_FOUND)
    }
    const flow = view.flows.find(candidate => candidate.id === flowId)
    if (flow === undefined) {
      throw new TeamWorkspaceError(`team workspace '${workspaceId}' has no flow '${flowId}'`, TEAM_WORKSPACE_MEMBER_NOT_FOUND)
    }
    const schedule = this.ctx.get('schedule')
    if (schedule === undefined) return this.write(workspaceId, expectedRevision, current => current)
    if (flow.scheduleId !== undefined) {
      await schedule.edit({ id: flow.scheduleId as never, action: 'delete' }).catch(() => undefined)
    }
    let scheduleId: string | undefined
    if (flow.trigger.kind === 'schedule') {
      const created = await schedule.create({
        title: `Team flow: ${flow.name}`,
        prompt: `Run the Agent Flow "${flow.name}" for this team: ${flow.description || 'follow its recorded steps'}. The flow records each step\'s outcome.`,
        timing: { kind: 'cron', cron: { expression: flow.trigger.cron, time_zone: flow.trigger.timeZone } },
        ...view.assistantSessionId === undefined
          ? { target: { kind: 'new_once' } }
          : { target: { kind: 'session', sessionId: view.assistantSessionId as never } },
      })
      scheduleId = String(created.id)
    }
    return this.write(workspaceId, expectedRevision, current => ({
      ...current,
      flows: current.flows.map((candidate) => {
        if (candidate.id !== flowId) return candidate
        const { scheduleId: _previous, ...rest } = candidate
        return scheduleId === undefined ? rest : { ...rest, scheduleId }
      }),
    }))
  }

  /**
   * Remove one Agent Flow from a workspace.
   * @param workspaceId - the workspace to remove from.
   * @param flowId - the flow to remove.
   * @param expectedRevision - revision the caller read.
   * @returns the committed workspace.
   * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
   * workspace, `TEAM_WORKSPACE_MEMBER_NOT_FOUND` for an unknown flow, and
   * `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
   */
  @Remote('removeFlow')
  removeFlow(workspaceId: TeamWorkspaceId, flowId: TeamFlowId, expectedRevision: number): Promise<TeamWorkspaceView> {
    return this.write(workspaceId, expectedRevision, (current) => {
      if (!current.flows.some(flow => flow.id === flowId)) {
        throw new TeamWorkspaceError(`team workspace '${workspaceId}' has no flow '${flowId}'`, TEAM_WORKSPACE_MEMBER_NOT_FOUND)
      }
      return { ...current, flows: current.flows.filter(flow => flow.id !== flowId) }
    })
  }

  /**
   * Start one recorded run of a flow: every step begins pending, and a step
   * with a confirm gate begins waiting for a person. The run is a record of
   * what the flow did; a runner advances it step by step.
   * @param workspaceId - the workspace holding the flow.
   * @param flowId - the flow to run.
   * @param expectedRevision - revision the caller read.
   * @returns the settled workspace and the run just started.
   * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
   * workspace, `TEAM_WORKSPACE_MEMBER_NOT_FOUND` for an unknown flow, and
   * `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
   */
  @Remote('startFlowRun')
  async startFlowRun(workspaceId: TeamWorkspaceId, flowId: TeamFlowId, expectedRevision: number): Promise<TeamFlowRunView> {
    const flowRuns = new Map<string, TeamFlowRun>()
    const view = await this.write(workspaceId, expectedRevision, (current) => {
      const flow = current.flows.find(candidate => candidate.id === flowId)
      if (flow === undefined) {
        throw new TeamWorkspaceError(`team workspace '${workspaceId}' has no flow '${flowId}'`, TEAM_WORKSPACE_MEMBER_NOT_FOUND)
      }
      const run: TeamFlowRun = {
        id: TeamFlowRunId(generateId(candidate => candidate === String(current.id))),
        flowId: flow.id,
        flowName: flow.name,
        status: 'running',
        startedAt: Date.now(),
        steps: flow.steps.map(step => ({
          stepId: step.id,
          memberId: step.memberId,
          instruction: step.instruction,
          gate: step.gate,
          status: step.gate === 'confirm' ? 'confirm' : 'pending',
          artifacts: [],
        })),
      }
      flowRuns.set(String(run.id), run)
      return { ...current, runs: [...current.runs, run] }
    })
    const run = flowRuns.get(String(view.workspace.runs.at(-1)?.id))
    if (run === undefined) throw new TeamWorkspaceError('the started flow run was not stored', TEAM_WORKSPACE_RECORD_INVALID)
    return { run, workspaceRevision: view.workspace.revision }
  }

  /**
   * Record one step's outcome in a run and settle the run when no step remains.
   * @param workspaceId - the workspace holding the run.
   * @param runId - the run to advance.
   * @param stepId - the step that settled.
   * @param status - what the step reached.
   * @param detail - why the step failed or was skipped; absent otherwise.
   * @param artifacts - paths the step produced, merged into the step's artifacts.
   * @param expectedRevision - revision the caller read.
   * @returns the settled workspace and the updated run.
   * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
   * workspace, `TEAM_WORKSPACE_MEMBER_NOT_FOUND` for an unknown run or step, and
   * `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
   */
  @Remote('advanceFlowRun')
  async advanceFlowRun(
    workspaceId: TeamWorkspaceId,
    runId: TeamFlowRunId,
    stepId: string,
    status: TeamFlowRunStep['status'],
    detail: string | undefined,
    artifacts: readonly string[],
    expectedRevision: number,
  ): Promise<TeamFlowRunView> {
    let updated: TeamFlowRun | undefined
    const view = await this.write(workspaceId, expectedRevision, (current) => {
      const index = current.runs.findIndex(run => run.id === runId)
      if (index < 0) {
        throw new TeamWorkspaceError(`team workspace '${workspaceId}' has no run '${runId}'`, TEAM_WORKSPACE_MEMBER_NOT_FOUND)
      }
      const run = current.runs[index] as TeamFlowRun
      if (!run.steps.some(step => step.stepId === stepId)) {
        throw new TeamWorkspaceError(`flow run '${runId}' has no step '${stepId}'`, TEAM_WORKSPACE_MEMBER_NOT_FOUND)
      }
      const steps = run.steps.map(step => (step.stepId === stepId
        ? {
          ...step,
          status,
          ...detail === undefined ? {} : { detail },
          ...artifacts.length === 0 ? {} : { artifacts: [...new Set([...step.artifacts, ...artifacts])] },
        }
        : step))
      const settled = steps.every(step => step.status === 'completed' || step.status === 'failed' || step.status === 'skipped')
      const failed = steps.some(step => step.status === 'failed')
      const next: TeamFlowRun = {
        ...run,
        steps,
        status: settled ? (failed ? 'failed' : 'completed') : run.status,
        ...settled ? { endedAt: Date.now() } : {},
      }
      updated = next
      return { ...current, runs: current.runs.map((candidate, at) => (at === index ? next : candidate)) }
    })
    if (updated === undefined) throw new TeamWorkspaceError('the advanced flow run was not stored', TEAM_WORKSPACE_RECORD_INVALID)
    return { run: updated, workspaceRevision: view.workspace.revision }
  }

  /**
   * Stop one run that is still going.
   * @param workspaceId - the workspace holding the run.
   * @param runId - the run to cancel.
   * @param expectedRevision - revision the caller read.
   * @returns the settled workspace and the canceled run.
   * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
   * workspace, `TEAM_WORKSPACE_MEMBER_NOT_FOUND` for an unknown run, and
   * `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
   */
  @Remote('cancelFlowRun')
  async cancelFlowRun(workspaceId: TeamWorkspaceId, runId: TeamFlowRunId, expectedRevision: number): Promise<TeamFlowRunView> {
    let updated: TeamFlowRun | undefined
    const view = await this.write(workspaceId, expectedRevision, (current) => {
      const index = current.runs.findIndex(run => run.id === runId)
      if (index < 0) {
        throw new TeamWorkspaceError(`team workspace '${workspaceId}' has no run '${runId}'`, TEAM_WORKSPACE_MEMBER_NOT_FOUND)
      }
      const run = current.runs[index] as TeamFlowRun
      const next: TeamFlowRun = {
        ...run,
        status: 'canceled',
        endedAt: Date.now(),
        steps: run.steps.map(step => (step.status === 'completed' || step.status === 'failed' || step.status === 'skipped'
          ? step
          : { ...step, status: 'skipped' as const, detail: 'run canceled' })),
      }
      updated = next
      return { ...current, runs: current.runs.map((candidate, at) => (at === index ? next : candidate)) }
    })
    if (updated === undefined) throw new TeamWorkspaceError('the canceled flow run was not stored', TEAM_WORKSPACE_RECORD_INVALID)
    return { run: updated, workspaceRevision: view.workspace.revision }
  }

  /**
   * Read every recorded run of one workspace, newest first.
   * @param workspaceId - the workspace whose runs to read.
   * @returns the workspace's runs, newest first, and its current revision.
   */
  @Remote('listFlowRuns')
  listFlowRuns(workspaceId: TeamWorkspaceId): Promise<TeamFlowRunView[]> {
    const record = this.requireTable().get(workspaceId)
    if (record === undefined) return Promise.resolve([])
    return Promise.resolve(record.runs
      .slice()
      .reverse()
      .map(run => ({ run, workspaceRevision: record.revision })))
  }

  /**
   * Point a workspace at the conversation where its team assistant works, or
   * clear that link. The link is only a reference; the Session is an ordinary
   * conversation owned by the Session controller.
   * @param workspaceId - the workspace to edit.
   * @param link - revision the caller read and the Session identity to link or clear.
   * @returns the committed workspace.
   * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
   * workspace and `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
   */
  @Remote('linkAssistantSession')
  linkAssistantSession(workspaceId: TeamWorkspaceId, link: TeamWorkspaceAssistantLink): Promise<TeamWorkspaceView> {
    return this.write(workspaceId, link.expectedRevision, (current) => {
      const next: WorkspaceContent = {
        name: current.name,
        goal: current.goal,
        norms: current.norms,
        assistant: current.assistant,
        members: current.members,
        flows: current.flows,
        runs: current.runs,
        ...link.sessionId === null ? {} : { assistantSessionId: link.sessionId },
      }
      return next
    })
  }

  /**
   * Delete one workspace and everything it holds.
   * @param workspaceId - the workspace to delete.
   * @param expectedRevision - revision the caller read.
   * @returns nothing once the record is gone.
   * @throws {@link TeamWorkspaceError} `TEAM_WORKSPACE_NOT_FOUND` for an unknown
   * workspace and `TEAM_WORKSPACE_STALE_REVISION` for a stale precondition.
   */
  @Remote('delete')
  async delete(workspaceId: TeamWorkspaceId, expectedRevision: number): Promise<void> {
    const table = this.requireTable()
    const stored = table.get(workspaceId)
    if (stored === undefined) {
      throw new TeamWorkspaceError(`unknown team workspace '${workspaceId}'`, TEAM_WORKSPACE_NOT_FOUND)
    }
    if (stored.revision !== expectedRevision) {
      throw staleRevision(String(workspaceId), stored.revision, expectedRevision)
    }
    await table.delete(workspaceId)
  }

  /** Reject a stored record whose id contradicts its key. */
  private validateRecords(): void {
    for (const [key, record] of this.requireTable().entries()) {
      if (record.id !== key) {
        throw new TeamWorkspaceError(
          `stored team workspace '${key}' declares id '${record.id}'`,
          TEAM_WORKSPACE_RECORD_INVALID,
        )
      }
    }
  }

  /**
   * Compare-and-set one workspace record. The revision check runs on the
   * storage domain's update chain, so a stale write leaves the stored record
   * and its revision as they were.
   * @param workspaceId - workspace identity.
   * @param expectedRevision - revision the caller read.
   * @param next - the replacement content, derived from the stored record.
   * @returns the committed workspace.
   */
  private async write(
    workspaceId: TeamWorkspaceId,
    expectedRevision: number,
    next: (current: TeamWorkspaceRecord) => WorkspaceContent,
  ): Promise<TeamWorkspaceView> {
    const table = this.requireTable()
    if (table.get(workspaceId) === undefined) {
      throw new TeamWorkspaceError(`unknown team workspace '${workspaceId}'`, TEAM_WORKSPACE_NOT_FOUND)
    }
    const committed = await table.update(workspaceId, (stored) => {
      if (stored.revision !== expectedRevision) {
        throw staleRevision(String(workspaceId), stored.revision, expectedRevision)
      }
      return {
        ...next(stored),
        id: stored.id,
        revision: stored.revision + 1,
      }
    })
    return { workspace: committed, updatedAt: Date.now() }
  }

  /* v8 ignore next 3 -- a Service method cannot run before [Service.init] assigns the table. */
  private requireTable(): KvTable<TeamWorkspaceId, TeamWorkspaceRecord> {
    if (this.table === undefined) throw /* plain-error: unreachable readiness invariant. */ new Error('team workspace registry is not started yet')
    return this.table
  }
}

export default TeamWorkspaceRegistry
