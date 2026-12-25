/**
 * State and Remote calls of the Agent Team workspace: one list read, one
 * compare-and-set write per member, flow, or workspace field, and the reload a
 * stale revision demands. The Host owns the records; this controller carries
 * only what a page shows and submits.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
// Type-only: the ctx.remote Context merge and the `teamWorkspaces` namespace face.
import type {} from '@deepseek-ai/dsh-api-remotes/client'

/** The `teamWorkspaces` Remote as this client package calls it. */
type TeamWorkspacesRemote = ClientContext['remote']['teamWorkspaces']

/** Value of one accepted Remote call. */
type Accepted<T> = T extends { readonly ok: true; readonly value: infer V } ? V : never

/** One workspace as the Remote returns it: the stored record and when it last changed. */
export type TeamWorkspaceView = Accepted<Awaited<ReturnType<TeamWorkspacesRemote['list']>>>[number]

/** One workspace record. */
export type TeamWorkspaceRecord = TeamWorkspaceView['workspace']

/** One team member: the assistant or a functional member. */
export type TeamMemberRecord = TeamWorkspaceRecord['members'][number]

/** One reusable Agent Flow. */
export type TeamFlowRecord = TeamWorkspaceRecord['flows'][number]

/** One flow step. */
export type TeamFlowStep = TeamFlowRecord['steps'][number]

/** One recorded run of a flow. */
export type TeamFlowRun = TeamWorkspaceRecord['runs'][number]

/** One step's recorded outcome inside a run. */
export type TeamFlowRunStep = TeamFlowRun['steps'][number]

/** One run with the workspace revision it was recorded under. */
export type TeamFlowRunView = Accepted<Awaited<ReturnType<TeamWorkspacesRemote['listFlowRuns']>>>[number]

/** One flow trigger. */
export type TeamFlowTrigger = TeamFlowRecord['trigger']

/** Outcome of one submitted write. */
export type TeamWriteOutcome =
  /** The Host committed the write and the controller holds the returned workspace. */
  | 'saved'
  /** Another writer moved the workspace's revision; the page asks for a reload. */
  | 'stale'
  /** The write failed for another reason; the page shows the Host's message. */
  | { readonly failed: string }

/** What the page shows. */
export interface TeamWorkspaceState {
  /** Whether the page holds a workspace list yet. */
  readonly status: 'loading' | 'ready' | 'error'
  /** Every workspace the Host serves, in its id order. */
  readonly workspaces: readonly TeamWorkspaceView[]
  /** Which workspace the page shows; absent when the list is empty. */
  readonly selectedId: string | null
  /** Why the last whole-page read failed, while `status` is `error`. */
  readonly error?: string | undefined
  /** Whether an operation is in flight, so the page can disable its controls. */
  readonly saving: boolean
}

/** Fields one workspace write submits. */
export interface TeamWorkspaceDraft {
  /** Replacement team name. */
  readonly name?: string
  /** Replacement team goal sentence. */
  readonly goal?: string
  /** Replacement team norms. */
  readonly norms?: string
}

/** Fields one member write submits. */
export interface TeamMemberDraft {
  /** Replacement display name. */
  readonly name?: string
  /** Replacement summary sentence. */
  readonly summary?: string
  /** Replacement role preset id. */
  readonly roleId?: string
  /** Replacement mentor, or null to clear it. */
  readonly mentor?: string | null
  /** Replacement model preference, or null to follow the deployment default. */
  readonly model?: string | null
  /** Replacement skill allowlist. */
  readonly skills?: readonly string[]
  /** Replacement write-access switch. */
  readonly writeAccess?: boolean
}

/** Fields one flow write submits. */
export interface TeamFlowDraft {
  /** Replacement flow name. */
  readonly name?: string
  /** Replacement description. */
  readonly description?: string
  /** Replacement trigger. */
  readonly trigger?: TeamFlowTrigger
  /** Replacement ordered steps. */
  readonly steps?: readonly TeamFlowStep[]
}

/** State snapshot shape built into the store. */
function emptyState(): TeamWorkspaceState {
  return { status: 'loading', workspaces: [], selectedId: null, saving: false }
}

/** Arrange the next state after one accepted write. */
function withWorkspace(state: TeamWorkspaceState, view: TeamWorkspaceView): TeamWorkspaceState {
  const next = state.workspaces.map(candidate => (candidate.workspace.id === view.workspace.id ? view : candidate))
  return { ...state, workspaces: next, saving: false }
}

/**
 * Bridge between the Host's `teamWorkspaces` Remote and the workspace page.
 * The controller owns the list and the selected workspace; a write returns its
 * outcome so the page can report a stale revision or a Host failure where the
 * edit happened.
 */
export class TeamWorkspaceController {
  private readonly store: SnapshotStore<TeamWorkspaceState>
  /** Serial row of accepted workspaces by id, so a write can find its revision. */
  private readonly views = new Map<string, TeamWorkspaceView>()

  /**
   * @param ctx - Client Context carrying the injected `remote` service.
   */
  constructor(private readonly ctx: ClientContext) {
    this.store = createSnapshotStore<TeamWorkspaceState>(emptyState())
  }

  /** The page's state store. */
  get state(): SnapshotStore<TeamWorkspaceState> {
    return this.store
  }

  /** Read every workspace from the Host and keep the current selection when it still exists. */
  async load(): Promise<void> {
    this.store.set({ ...this.store.getSnapshot(), status: 'loading' })
    const response = await this.ctx.remote.teamWorkspaces.list()
    if (!response.ok) {
      this.store.set({ ...emptyState(), status: 'error', error: response.error.message })
      return
    }
    this.views.clear()
    for (const view of response.value) this.views.set(String(view.workspace.id), view)
    const current = this.store.getSnapshot()
    const selected = response.value.some(view => String(view.workspace.id) === current.selectedId)
      ? current.selectedId
      : response.value[0] === undefined ? null : String(response.value[0].workspace.id)
    this.store.set({
      status: 'ready',
      workspaces: response.value,
      selectedId: selected,
      saving: false,
    })
  }

  /**
   * Select one workspace for the page to show.
   * @param id - workspace identity, or null to clear the selection.
   */
  select(id: string | null): void {
    this.store.set({ ...this.store.getSnapshot(), selectedId: id })
  }

  /**
   * Create one workspace and select it.
   * @param name - display name of the new team.
   * @param goal - one sentence describing what the team is for.
   * @returns the write outcome.
   */
  async create(name: string, goal: string): Promise<TeamWriteOutcome> {
    this.store.set({ ...this.store.getSnapshot(), saving: true })
    const response = await this.ctx.remote.teamWorkspaces.create(name, goal)
    if (!response.ok) {
      this.store.set({ ...this.store.getSnapshot(), saving: false })
      return { failed: response.error.message }
    }
    const view = response.value
    this.views.set(String(view.workspace.id), view)
    this.store.set({
      ...this.store.getSnapshot(),
      saving: false,
      workspaces: [...this.store.getSnapshot().workspaces.filter(candidate => candidate.workspace.id !== view.workspace.id), view],
      selectedId: String(view.workspace.id),
    })
    return 'saved'
  }

  /**
   * Replace the selected workspace's own fields.
   * @param draft - the replacement fields.
   * @returns the write outcome.
   */
  async saveWorkspace(draft: TeamWorkspaceDraft): Promise<TeamWriteOutcome> {
    const view = this.selected()
    if (view === undefined) return { failed: 'no workspace is selected' }
    return this.commit(
      () => this.ctx.remote.teamWorkspaces.update(view.workspace.id, { ...draft, expectedRevision: view.workspace.revision }),
      view.workspace.revision,
    )
  }

  /**
   * Add one functional member to the selected workspace.
   * @param name - display name of the new member.
   * @param summary - one sentence on what the member does.
   * @param roleId - role preset the member runs as.
   * @returns the write outcome.
   */
  async addMember(name: string, summary: string, roleId: string): Promise<TeamWriteOutcome> {
    const view = this.selected()
    if (view === undefined) return { failed: 'no workspace is selected' }
    return this.commit(
      () => this.ctx.remote.teamWorkspaces.addMember(view.workspace.id, {
        expectedRevision: view.workspace.revision, name, summary, roleId,
      }),
      view.workspace.revision,
    )
  }

  /**
   * Replace the submitted fields of one member of the selected workspace.
   * @param memberId - the member to edit.
   * @param draft - the replacement fields.
   * @returns the write outcome.
   */
  async updateMember(memberId: string, draft: TeamMemberDraft): Promise<TeamWriteOutcome> {
    const view = this.selected()
    if (view === undefined) return { failed: 'no workspace is selected' }
    return this.commit(
      () => this.ctx.remote.teamWorkspaces.updateMember(
        view.workspace.id,
        memberId as TeamMemberRecord['id'],
        { ...draft, expectedRevision: view.workspace.revision },
      ),
      view.workspace.revision,
    )
  }

  /**
   * Remove one functional member from the selected workspace.
   * @param memberId - the member to remove.
   * @returns the write outcome.
   */
  async removeMember(memberId: string): Promise<TeamWriteOutcome> {
    const view = this.selected()
    if (view === undefined) return { failed: 'no workspace is selected' }
    return this.commit(
      () => this.ctx.remote.teamWorkspaces.removeMember(
        view.workspace.id,
        memberId as TeamMemberRecord['id'],
        view.workspace.revision,
      ),
      view.workspace.revision,
    )
  }

  /**
   * Add one Agent Flow to the selected workspace.
   * @param name - flow name.
   * @param description - what the flow repeatedly does.
   * @returns the write outcome.
   */
  async addFlow(name: string, description: string): Promise<TeamWriteOutcome> {
    const view = this.selected()
    if (view === undefined) return { failed: 'no workspace is selected' }
    return this.commit(
      () => this.ctx.remote.teamWorkspaces.addFlow(view.workspace.id, {
        expectedRevision: view.workspace.revision, name, description, steps: [],
      }),
      view.workspace.revision,
    )
  }

  /**
   * Replace the submitted fields of one flow of the selected workspace.
   * @param flowId - the flow to edit.
   * @param draft - the replacement fields.
   * @returns the write outcome.
   */
  async updateFlow(flowId: string, draft: TeamFlowDraft): Promise<TeamWriteOutcome> {
    const view = this.selected()
    if (view === undefined) return { failed: 'no workspace is selected' }
    return this.commit(
      () => this.ctx.remote.teamWorkspaces.updateFlow(
        view.workspace.id,
        flowId as TeamFlowRecord['id'],
        { ...draft, expectedRevision: view.workspace.revision },
      ),
      view.workspace.revision,
    )
  }

  /**
   * Remove one flow from the selected workspace.
   * @param flowId - the flow to remove.
   * @returns the write outcome.
   */
  async removeFlow(flowId: string): Promise<TeamWriteOutcome> {
    const view = this.selected()
    if (view === undefined) return { failed: 'no workspace is selected' }
    return this.commit(
      () => this.ctx.remote.teamWorkspaces.removeFlow(
        view.workspace.id,
        flowId as TeamFlowRecord['id'],
        view.workspace.revision,
      ),
      view.workspace.revision,
    )
  }

  /**
   * Start one recorded run of a flow in the selected workspace.
   * @param flowId - the flow to run.
   * @returns the write outcome.
   */
  async startFlowRun(flowId: string): Promise<TeamWriteOutcome> {
    const view = this.selected()
    if (view === undefined) return { failed: 'no workspace is selected' }
    const response = await this.ctx.remote.teamWorkspaces.startFlowRun(
      view.workspace.id,
      flowId as TeamFlowRecord['id'],
      view.workspace.revision,
    )
    return this.adoptRunResponse(response)
  }

  /**
   * Record one step's outcome in a run and settle the run when it finishes.
   * @param runId - the run to advance.
   * @param stepId - the step that settled.
   * @param status - what the step reached.
   * @param detail - why it failed; absent otherwise.
   * @returns the write outcome.
   */
  async advanceFlowRun(
    runId: string, stepId: string, status: TeamFlowRunStep['status'], detail?: string, artifacts: readonly string[] = [],
  ): Promise<TeamWriteOutcome> {
    const view = this.selected()
    if (view === undefined) return { failed: 'no workspace is selected' }
    const response = await this.ctx.remote.teamWorkspaces.advanceFlowRun(
      view.workspace.id,
      runId as TeamFlowRun['id'],
      stepId,
      status,
      detail,
      artifacts,
      view.workspace.revision,
    )
    return this.adoptRunResponse(response)
  }

  /**
   * Stop one run that is still going.
   * @param runId - the run to cancel.
   * @returns the write outcome.
   */
  async cancelFlowRun(runId: string): Promise<TeamWriteOutcome> {
    const view = this.selected()
    if (view === undefined) return { failed: 'no workspace is selected' }
    const response = await this.ctx.remote.teamWorkspaces.cancelFlowRun(
      view.workspace.id,
      runId as TeamFlowRun['id'],
      view.workspace.revision,
    )
    return this.adoptRunResponse(response)
  }

  /**
   * Point the selected workspace at the conversation where its team assistant
   * works, or clear that link.
   * @param sessionId - Session identity to link, or null to clear the link.
   * @returns the write outcome.
   */
  async linkAssistantSession(sessionId: string | null): Promise<TeamWriteOutcome> {
    const view = this.selected()
    if (view === undefined) return { failed: 'no workspace is selected' }
    return this.commit(
      () => this.ctx.remote.teamWorkspaces.linkAssistantSession(view.workspace.id, {
        expectedRevision: view.workspace.revision, sessionId,
      }),
      view.workspace.revision,
    )
  }

  /**
   * Register or clear the Host schedule for one flow's trigger in the selected
   * workspace.
   * @param flowId - the flow whose schedule to sync.
   * @returns the write outcome.
   */
  async syncFlowSchedule(flowId: string): Promise<TeamWriteOutcome> {
    const view = this.selected()
    if (view === undefined) return { failed: 'no workspace is selected' }
    return this.commit(
      () => this.ctx.remote.teamWorkspaces.syncFlowSchedule(
        view.workspace.id,
        flowId as TeamFlowRecord['id'],
        view.workspace.revision,
      ),
      view.workspace.revision,
    )
  }

  /**
   * Read every recorded run of the selected workspace.
   * @returns the runs, newest first.
   */
  async listFlowRuns(): Promise<readonly TeamFlowRunView[]> {
    const view = this.selected()
    if (view === undefined) return []
    const response = await this.ctx.remote.teamWorkspaces.listFlowRuns(view.workspace.id)
    return response.ok ? response.value : []
  }

  /**
   * Fold a run response into the page's workspace state: the run carries the
   * workspace revision it committed under, so the page re-reads the workspace
   * once that revision moves past the one it holds.
   * @param response - the Remote result.
   * @param expected - revision the call was built at.
   * @returns the write outcome.
   */
  private async adoptRunResponse(
    response: { ok: true; value: TeamFlowRunView } | { ok: false; error: { message: string; code?: string } },
  ): Promise<TeamWriteOutcome> {
    this.store.set({ ...this.store.getSnapshot(), saving: true })
    if (!response.ok) {
      this.store.set({ ...this.store.getSnapshot(), saving: false })
      if (response.error.code === 'TEAM_WORKSPACE_STALE_REVISION') return 'stale'
      return { failed: response.error.message }
    }
    // The run update committed at a new workspace revision; re-read so the
    // page's revision matches what the Host now holds before the next write.
    const view = this.selected()
    if (view !== undefined) {
      const read = await this.ctx.remote.teamWorkspaces.get(view.workspace.id)
      if (read.ok && read.value !== undefined) {
        this.views.set(String(read.value.workspace.id), read.value)
        this.store.set({ ...withWorkspace(this.store.getSnapshot(), read.value), saving: false })
        return 'saved'
      }
    }
    this.store.set({ ...this.store.getSnapshot(), saving: false })
    return 'saved'
  }

  /** The workspace the page currently shows. */
  private selected(): TeamWorkspaceView | undefined {
    const id = this.store.getSnapshot().selectedId
    return id === null ? undefined : this.views.get(id)
  }

  /**
   * Run one write, report whether it committed, and keep the returned workspace
   * when it did. A stale revision reports `stale` instead of the Host message so
   * the page can ask for a reload.
   * @param call - the Remote call, which reads the current revision.
   * @param expected - revision the call was built at.
   * @returns the write outcome.
   */
  private async commit(
    call: () => Promise<{ ok: true; value: TeamWorkspaceView } | { ok: false; error: { message: string; code?: string } }>,
    expected: number,
  ): Promise<TeamWriteOutcome> {
    this.store.set({ ...this.store.getSnapshot(), saving: true })
    const response = await call()
    if (!response.ok) {
      this.store.set({ ...this.store.getSnapshot(), saving: false })
      if (response.error.code === 'TEAM_WORKSPACE_STALE_REVISION' && expected >= 0) return 'stale'
      return { failed: response.error.message }
    }
    this.views.set(String(response.value.workspace.id), response.value)
    this.store.set(withWorkspace(this.store.getSnapshot(), response.value))
    return 'saved'
  }
}

/** The selected workspace view, or undefined when none is selected. */
export function selectedWorkspace(state: TeamWorkspaceState): TeamWorkspaceView | undefined {
  return state.workspaces.find(view => String(view.workspace.id) === state.selectedId)
}

/** Injected callbacks and state the team workspace page reads. */
export interface TeamWorkspaceInjected {
  /** Workspace-list state, bound as `useTeamWorkspace`. */
  readonly hooks: { readonly teamWorkspace: SnapshotStore<TeamWorkspaceState> }
  /** Read every workspace again, as the page's own retry does. */
  readonly reload: () => Promise<void>
  /** Select one workspace the page shows. */
  readonly selectWorkspace: (id: string) => void
  /** Create one workspace and select it. */
  readonly create: (name: string, goal: string) => Promise<TeamWriteOutcome>
  /** Replace the selected workspace's own fields. */
  readonly saveWorkspace: (draft: TeamWorkspaceDraft) => Promise<TeamWriteOutcome>
  /** Add one functional member to the selected workspace. */
  readonly addMember: (name: string, summary: string, roleId: string) => Promise<TeamWriteOutcome>
  /** Replace the submitted fields of one member of the selected workspace. */
  readonly updateMember: (memberId: string, draft: TeamMemberDraft) => Promise<TeamWriteOutcome>
  /** Remove one functional member from the selected workspace. */
  readonly removeMember: (memberId: string) => Promise<TeamWriteOutcome>
  /** Add one Agent Flow to the selected workspace. */
  readonly addFlow: (name: string, description: string) => Promise<TeamWriteOutcome>
  /** Replace the submitted fields of one flow of the selected workspace. */
  readonly updateFlow: (flowId: string, draft: TeamFlowDraft) => Promise<TeamWriteOutcome>
  /** Remove one flow from the selected workspace. */
  readonly removeFlow: (flowId: string) => Promise<TeamWriteOutcome>
  /** Start one recorded run of a flow in the selected workspace. */
  readonly startFlowRun: (flowId: string) => Promise<TeamWriteOutcome>
  /** Record one step's outcome in a run. */
  readonly advanceFlowRun: (
    runId: string, stepId: string, status: TeamFlowRunStep['status'], detail?: string, artifacts?: readonly string[],
  ) => Promise<TeamWriteOutcome>
  /** Stop one run that is still going. */
  readonly cancelFlowRun: (runId: string) => Promise<TeamWriteOutcome>
  /** Register or clear the Host schedule for one flow's trigger. */
  readonly syncFlowSchedule: (flowId: string) => Promise<TeamWriteOutcome>
  /** Read every recorded run of the selected workspace. */
  readonly listFlowRuns: () => Promise<readonly TeamFlowRunView[]>
  /** Point the selected workspace at its assistant conversation, or clear the link. */
  readonly linkAssistantSession: (sessionId: string | null) => Promise<TeamWriteOutcome>
  /**
   * Open the conversation the team assistant works in, creating and linking
   * one when the workspace holds no link.
   * @param workspaceId - the workspace that owns the conversation.
   * @param linked - Session identity already linked to the workspace, if any.
   * @returns the write outcome, or a failure message.
   */
  readonly openAssistantConversation: (
    workspaceId: string, linked: string | null,
  ) => Promise<'saved' | { failed: string }>
  /** Return to the ordinary conversation, so the team board there is reachable. */
  readonly openChat: () => void
}
