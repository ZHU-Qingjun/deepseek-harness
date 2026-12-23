/**
 * State and Remote calls of the team-roles settings page: one read of every
 * role, one compare-and-set write per card, and the reload a stale revision
 * demands. The Host owns the records and the presets derived from them; this
 * controller only carries what a card shows and submits.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
// Type-only: the ctx.remote Context merge and the `teamRoles` namespace face.
import type {} from '@deepseek-ai/dsh-api-remotes/client'

/** The `teamRoles` Remote as this client package calls it. */
type TeamRolesRemote = ClientContext['remote']['teamRoles']

/** Value of one accepted Remote call. */
type Accepted<T> = T extends { readonly ok: true; readonly value: infer V } ? V : never

/** One role as the Remote returns it: the stored record beside its derived preset state. */
export type TeamRole = Accepted<Awaited<ReturnType<TeamRolesRemote['list']>>>[number]

/** Filesystem reach one role grants its agents. */
export type TeamRoleFilesystem = TeamRole['capabilities']['filesystem']

/** Capability switches one card edits. */
export type TeamRoleCapabilities = TeamRole['capabilities']

/** Capabilities whose grant the Host requires a person to confirm. */
export type TeamRoleDangerousCapability = 'readwrite' | 'bash' | 'web'

/** Field values one card submits, replacing the stored record at its read revision. */
export interface TeamRoleDraft {
  /** Display name carried into the derived preset. */
  readonly name: string
  /** One sentence on what the role does. */
  readonly description: string
  /** Role instructions, the derived preset's persona prefix. */
  readonly instructions: string
  /** Capability switches the derived preset selects. */
  readonly capabilities: TeamRoleCapabilities
}

/** Outcome of one submitted write. */
export type TeamRoleWriteOutcome =
  /** The Host committed the write and the page holds the returned role. */
  | 'saved'
  /** Another writer moved the record's revision; the card asks for a reload. */
  | 'stale'
  /** The Host refused a widening write until the person confirms `added`. */
  | { readonly next: 'confirm'; readonly added: readonly TeamRoleDangerousCapability[] }
  /** The write failed for another reason; the page shows the Host's message. */
  | 'failed'

/** What the page shows. */
export interface TeamRolesState {
  /** Whether the page holds a role list yet. */
  readonly status: 'loading' | 'ready' | 'error'
  /** Every role the Host serves, in its id order. */
  readonly roles: readonly TeamRole[]
  /** Why the last whole-page read failed, while `status` is `error`. */
  readonly error?: string | undefined
  /** Role whose write is in flight. */
  readonly busy?: string | undefined
  /** Role whose stored revision moved since the page read it. */
  readonly stale?: string | undefined
  /** Why the last write failed, naming the role it belongs to. */
  readonly failure?: { readonly role: string; readonly message: string } | undefined
}

/** Business face of the page, bound by the renderer. */
export interface TeamRolesInjected {
  /** Role-list state, bound as `useTeamRoles`. */
  readonly hooks: { readonly teamRoles: SnapshotStore<TeamRolesState> }
  /** Read every role again, as the page's own retry and a stale card do. */
  readonly reload: () => Promise<void>
  /**
   * Submit one role's edited fields at the revision the page read.
   * @param role - the role as the page read it.
   * @param draft - the submitted field values.
   * @param confirmed - dangerous capabilities the person confirmed for this edit; absent when none were confirmed.
   * @returns what became of the write.
   */
  readonly save: (
    role: TeamRole, draft: TeamRoleDraft, confirmed?: readonly TeamRoleDangerousCapability[],
  ) => Promise<TeamRoleWriteOutcome>
  /**
   * Restore a built-in role's seed content at the revision the page read.
   * @param role - the role as the page read it.
   * @param confirmed - dangerous capabilities the person confirmed for this reset; absent when none were confirmed.
   * @returns what became of the write.
   */
  readonly reset: (role: TeamRole, confirmed?: readonly TeamRoleDangerousCapability[]) => Promise<TeamRoleWriteOutcome>
  /**
   * Mount one role's derived preset again without changing its record.
   * @param role - the role whose preset is remounted.
   */
  readonly retryMount: (role: TeamRole) => Promise<void>
}

/** Stable code the Host reports for a write against a moved revision. */
const STALE_REVISION = 'TEAM_ROLE_STALE_REVISION'

/** Wire code the Host reports when a write adds dangerous capabilities the request did not name. */
const CONFIRMATION_REQUIRED = 'team-roles/confirmation-required'

/**
 * Read the code of a rejected Remote call.
 * @param error - the failure the Remote reported.
 * @returns the stable code, or an empty string when the failure names none.
 */
function failureCode(error: { readonly code?: string }): string {
  return error.code ?? ''
}

/**
 * Read the capabilities a confirmation refusal names.
 * @param error - the failure the Remote reported under {@link CONFIRMATION_REQUIRED}.
 * @returns the added capabilities the Host computed, or undefined when the failure carries none.
 */
function addedCapabilities(error: { readonly details?: unknown }): readonly TeamRoleDangerousCapability[] | undefined {
  const details = error.details
  if (typeof details !== 'object' || details === null) return undefined
  const added = (details as { readonly added?: unknown }).added
  if (!Array.isArray(added) || !added.every(item => item === 'readwrite' || item === 'bash' || item === 'web')) {
    return undefined
  }
  return added as readonly TeamRoleDangerousCapability[]
}

/** Owner of the page's role list and its Remote calls. */
export class TeamRolesController {
  /** What the page shows; identity-stable between changes. */
  readonly state: SnapshotStore<TeamRolesState> = createSnapshotStore<TeamRolesState>({ status: 'loading', roles: [] })

  /**
   * @param ctx - browser context carrying the `teamRoles` Remote.
   */
  constructor(private readonly ctx: ClientContext) {}

  /**
   * Read every role, replacing the list the page holds.
   */
  async load(): Promise<void> {
    const response = await this.ctx.remote.teamRoles.list()
    if (!response.ok) {
      this.state.set({ status: 'error', roles: this.state.getSnapshot().roles, error: response.error.message })
      return
    }
    this.state.set({ status: 'ready', roles: response.value })
  }

  /**
   * Submit one role's fields and fold the outcome into the page state.
   * @param role - the role as the page read it.
   * @param draft - the submitted field values.
   * @param confirmed - dangerous capabilities the person confirmed for this edit; absent when none were confirmed.
   * @returns what became of the write.
   */
  async save(
    role: TeamRole, draft: TeamRoleDraft, confirmed?: readonly TeamRoleDangerousCapability[],
  ): Promise<TeamRoleWriteOutcome> {
    this.begin(role)
    const response = await this.ctx.remote.teamRoles.update(role.id, {
      expectedRevision: role.revision,
      name: draft.name,
      description: draft.description,
      instructions: draft.instructions,
      capabilities: draft.capabilities,
      ...confirmed === undefined ? {} : { confirmAddedCapabilities: confirmed },
    })
    return this.settle(role, response)
  }

  /**
   * Restore one built-in role and fold the outcome into the page state.
   * @param role - the role as the page read it.
   * @param confirmed - dangerous capabilities the person confirmed for this reset; absent when none were confirmed.
   * @returns what became of the write.
   */
  async reset(
    role: TeamRole, confirmed?: readonly TeamRoleDangerousCapability[],
  ): Promise<TeamRoleWriteOutcome> {
    this.begin(role)
    const response = await this.ctx.remote.teamRoles.reset(role.id, {
      expectedRevision: role.revision,
      ...confirmed === undefined ? {} : { confirmAddedCapabilities: confirmed },
    })
    return this.settle(role, response)
  }

  /**
   * Mount one role's derived preset again and adopt the reported state.
   * @param role - the role whose preset is remounted.
   */
  async retryMount(role: TeamRole): Promise<void> {
    this.begin(role)
    const response = await this.ctx.remote.teamRoles.retryPreset(role.id)
    if (!response.ok) {
      this.fail(role, response.error.message)
      return
    }
    const retried = response.value
    if (retried === undefined) {
      await this.load()
      return
    }
    this.replace(retried)
  }

  /** Mark one role busy and clear the previous failure it carried. */
  private begin(role: TeamRole): void {
    const current = this.state.getSnapshot()
    this.state.set({
      status: current.status,
      roles: current.roles,
      ...current.error === undefined ? {} : { error: current.error },
      busy: String(role.id),
    })
  }

  /** Adopt a committed role from one write, or report a stale revision, a needed confirmation, or a failure. */
  private settle(role: TeamRole, response: Awaited<ReturnType<TeamRolesRemote['update']>>): TeamRoleWriteOutcome {
    if (!response.ok) {
      if (failureCode(response.error) === STALE_REVISION) {
        const current = this.state.getSnapshot()
        this.state.set({ status: current.status, roles: current.roles, stale: String(role.id) })
        return 'stale'
      }
      if (failureCode(response.error) === CONFIRMATION_REQUIRED) {
        const added = addedCapabilities(response.error)
        if (added !== undefined && added.length > 0) return { next: 'confirm', added }
      }
      this.fail(role, response.error.message)
      return 'failed'
    }
    this.replace(response.value)
    return 'saved'
  }

  /** Report one write failure against its role. */
  private fail(role: TeamRole, message: string): void {
    const current = this.state.getSnapshot()
    this.state.set({
      status: current.status,
      roles: current.roles,
      ...current.error === undefined ? {} : { error: current.error },
      failure: { role: String(role.id), message },
    })
  }

  /** Replace one role with the state its write returned. */
  private replace(role: TeamRole): void {
    const current = this.state.getSnapshot()
    this.state.set({
      status: 'ready',
      roles: current.roles.map(candidate => candidate.id === role.id ? role : candidate),
    })
  }
}
