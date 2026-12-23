/**
 * Durable team roles (`ctx.teamRoles`): the four built-in roles, the stored
 * records a deployment edits, and the `role-<id>` Agent presets derived from
 * them. The record is the single source; a preset is a derived execution
 * carrier that a session's agent joins at the revision current when it started.
 * @see [Agent team roles](../../../../docs/subsystems/agent-team.md#roles)
 * @module @deepseek-ai/dsh-team-roles
 */

import { Context, Service } from '@deepseek-ai/cordis'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type { KvTable } from '@deepseek-ai/dsh-storage-domain'
import type {} from '@deepseek-ai/dsh-system-prompt'
import { BUILT_IN_TEAM_ROLES, seedRole } from './defaults.ts'
import { compileRolePreset, roleIdOfPreset, rolePresetId } from './compiler.ts'
import { TEAM_ROLE_CONFIRMATION_REQUIRED, TEAM_ROLE_NOT_FOUND, TEAM_ROLE_RECORD_INVALID, TEAM_ROLE_STALE_REVISION, TeamRoleError } from './error.ts'
import { teamRoleDomainSpec } from './spec.ts'
import { addedDangerousCapabilities } from './types.ts'
import type {
  TeamRoleCapabilities, TeamRoleDangerousCapability, TeamRoleId, TeamRoleRecord, TeamRoleReset, TeamRoleUpdate,
  TeamRoleView,
} from './types.ts'

export { BUILT_IN_TEAM_ROLES, seedRole } from './defaults.ts'
export { compileRolePreset, roleIdOfPreset, rolePresetId } from './compiler.ts'
export { TEAM_ROLE_CONFIRMATION_REQUIRED, TEAM_ROLE_NOT_FOUND, TEAM_ROLE_RECORD_INVALID, TEAM_ROLE_STALE_REVISION, TeamRoleError } from './error.ts'
export { teamRoleCapabilities, teamRoleDomainSpec, teamRoleRecord } from './spec.ts'
export type * from './types.ts'
export { addedDangerousCapabilities, TeamRoleId, teamRoleDangerousCapabilities } from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    teamRoles: TeamRoleRegistry
  }
}

/**
 * Model-facing statement of what a team role is. Fixed text: the section
 * describes the mechanism, while the role catalog belongs to the tools that
 * dispatch work.
 */
const TEAM_ROLES_PROMPT = 'Team roles define the specialists this deployment can run. The built-in roles are requirements, designer, developer, and tester. Each role carries its own instructions and selects what its agent may do: read-only or read-write files, shell commands, web access, and skills. An agent keeps the role definition it started with; later edits apply to agents started afterwards.'

/** One role's derived preset state. */
interface RoleMount {
  /** Unregisters the mounted preset revision; absent until registration succeeds. */
  unregister?: () => Promise<void>
  /** Why the mounted revision cannot compose an agent; absent while it can. */
  broken?: string | undefined
}

/** Compare-and-set rejection reused by edit and reset transactions. */
function staleRevision(id: string, current: number, expected: number): TeamRoleError {
  return new TeamRoleError(
    `team role '${id}' is at revision ${String(current)}; the request expects ${String(expected)}`,
    TEAM_ROLE_STALE_REVISION,
  )
}

/**
 * Refuse a write that adds dangerous capabilities the request did not name
 * exactly. A missing list, an extra name, a duplicate, or a stale dialog's
 * list all fail with `team-roles/confirmation-required`, whose details carry
 * the computed `added` set beside what the request named.
 * @param id - the role being written.
 * @param stored - the capability switches the stored record holds.
 * @param committed - the capability switches the write would commit.
 * @param confirmed - capabilities the request named, or undefined when it named none.
 */
function assertConfirmation(
  id: string,
  stored: TeamRoleCapabilities,
  committed: TeamRoleCapabilities,
  confirmed: readonly TeamRoleDangerousCapability[] | undefined,
): void {
  const added = addedDangerousCapabilities(stored, committed)
  const named = confirmed ?? []
  const unique = new Set(named)
  const exact = unique.size === named.length && named.length === added.length
    && added.every(capability => unique.has(capability))
  if (exact) return
  throw new RemoteError(
    TEAM_ROLE_CONFIRMATION_REQUIRED,
    `team role '${id}' adds dangerous capabilities [${added.join(', ')}]; `
      + `the request confirms [${named.join(', ')}]`,
    { added, confirmed: named },
  )
}

/**
 * Durable team role registry. Startup opens the `team_roles` domain, rejects a
 * stored record whose id contradicts its key, seeds each missing built-in role,
 * and mounts one derived preset per record. Edits compare-and-set the record,
 * then replace that role's preset inside its own serial slot.
 */
export class TeamRoleRegistry extends TypertRemoteService {
  static inject = ['storageDomain', 'agentPresets', 'systemPrompt']

  private table?: KvTable<TeamRoleId, TeamRoleRecord>
  /** Derived preset of each role, keyed by role id. */
  private readonly mounts = new Map<string, RoleMount>()
  /** Per-role serial slot; an edit and the remount it causes settle before the next edit of that role. */
  private readonly slots = new Map<string, Promise<void>>()

  /**
   * @param ctx - owning plugin context; the domain and prompt section attach to it.
   */
  constructor(ctx: Context) {
    super(ctx, 'teamRoles')
  }

  /** Open the domain, seed missing built-in roles, mount every preset, and publish the prompt section. */
  protected async [Service.init](): Promise<void> {
    const domain = await this.ctx.storageDomain.open(teamRoleDomainSpec)
    this.ctx.effect(() => () => domain.close(), 'team-roles.domainClose')
    this.table = domain.table('roles')
    this.validateRecords()
    for (const seed of BUILT_IN_TEAM_ROLES) {
      if (this.requireTable().get(seed.id) === undefined) await this.requireTable().put(seed.id, seed)
    }
    for (const [, record] of this.requireTable().entries()) await this.remount(record)
    this.ctx.systemPrompt.section({
      name: 'team:roles',
      order: this.ctx.systemPrompt.getSectionOrder('TEAM_ROLES'),
      text: TEAM_ROLES_PROMPT,
    })
  }

  /**
   * Every role with the state of its derived preset.
   * @returns roles in id order, each naming its preset and any activation failure.
   */
  @Remote('list')
  list(): Promise<TeamRoleView[]> {
    const rows = [...this.requireTable().entries()].sort(([left], [right]) => String(left).localeCompare(String(right)))
    return Promise.resolve(rows.map(([, record]) => this.viewOf(record)))
  }

  /**
   * Replace the submitted fields of one role and remount its preset. A stale
   * revision rejects the edit before anything is written.
   * @param teamRole - the role to edit.
   * @param request - revision the caller read, plus the fields to replace.
   * @returns the committed record beside its remounted preset state.
   * @throws {@link TeamRoleError} `TEAM_ROLE_NOT_FOUND` for an unknown role and
   * `TEAM_ROLE_STALE_REVISION` for a stale precondition; `RemoteError`
   * `team-roles/confirmation-required` when the edit adds dangerous
   * capabilities the request did not name exactly.
   */
  @Remote('update')
  update(teamRole: TeamRoleId, request: TeamRoleUpdate): Promise<TeamRoleView> {
    return this.serial(teamRole, async () => {
      const record = await this.writeRole(teamRole, request.expectedRevision, current => ({
        ...current,
        name: request.name ?? current.name,
        description: request.description ?? current.description,
        instructions: request.instructions ?? current.instructions,
        capabilities: request.capabilities ?? current.capabilities,
      }), request.confirmAddedCapabilities)
      await this.remount(record)
      return this.viewOf(record)
    })
  }

  /**
   * Restore one built-in role's seed content and remount its preset. A stale
   * revision rejects the reset before anything is written. Restoring a seed
   * that grants more than the stored record needs the same confirmation as an
   * edit that adds those capabilities.
   * @param teamRole - the role to restore.
   * @param request - revision the caller read, plus any confirmed dangerous capabilities.
   * @returns the restored record beside its remounted preset state.
   * @throws {@link TeamRoleError} `TEAM_ROLE_NOT_FOUND` without a built-in
   * seed, `TEAM_ROLE_STALE_REVISION` when the precondition is stale;
   * `RemoteError` `team-roles/confirmation-required` when the reset adds
   * dangerous capabilities the request did not name exactly.
   */
  @Remote('reset')
  reset(teamRole: TeamRoleId, request: TeamRoleReset): Promise<TeamRoleView> {
    return this.serial(teamRole, async () => {
      const seed = seedRole(teamRole)
      if (seed === undefined) {
        throw new TeamRoleError(`no built-in seed defines team role '${teamRole}'`, TEAM_ROLE_NOT_FOUND)
      }
      const record = await this.writeRole(teamRole, request.expectedRevision, () => seed, request.confirmAddedCapabilities)
      await this.remount(record)
      return this.viewOf(record)
    })
  }

  /**
   * Remount one role's preset without changing the record, for a preset whose
   * activation failed or whose revision was lost.
   * @param teamRole - the role whose preset is remounted.
   * @returns the current role and remounted state, or undefined when the role is gone.
   */
  @Remote('retryPreset')
  retryPreset(teamRole: TeamRoleId): Promise<TeamRoleView | undefined> {
    return this.serial(teamRole, async () => {
      const record = this.requireTable().get(teamRole)
      if (record === undefined) {
        // A retry may name a role removed since the failure it retries.
        await this.remove(teamRole)
        return undefined
      }
      await this.remount(record)
      return this.viewOf(record)
    })
  }

  /**
   * Wait for a role's in-flight preset remount and report whether its preset is
   * currently usable, so a dispatcher can mount after an edit settles.
   * @param presetId - a derived preset id, such as `role-developer`.
   * @returns whether that preset is mounted without an activation failure; false for any other id.
   */
  async ready(presetId: string): Promise<boolean> {
    const roleId = roleIdOfPreset(presetId)
    if (roleId === undefined) return false
    await this.slots.get(roleId)
    const mount = this.mounts.get(roleId)
    return mount?.unregister !== undefined && mount.broken === undefined
  }

  /** Reject a stored record whose id contradicts its key. */
  private validateRecords(): void {
    for (const [key, record] of this.requireTable().entries()) {
      if (record.id !== key) {
        throw new TeamRoleError(
          `stored team role '${key}' declares id '${record.id}'`,
          TEAM_ROLE_RECORD_INVALID,
        )
      }
    }
  }

  /**
   * Compare-and-set one record inside the role's serial slot. The revision and
   * the dangerous-capability confirmation both run on the domain's write
   * chain, so a rejected write leaves the stored record and its revision as
   * they were.
   * @param teamRole - role identity.
   * @param expectedRevision - revision the caller read.
   * @param next - the replacement content, derived from the stored record at its slot.
   * @param confirmed - dangerous capabilities the request named, or undefined when it named none.
   * @returns the committed record.
   */
  private async writeRole(
    teamRole: TeamRoleId,
    expectedRevision: number,
    next: (current: TeamRoleRecord) => Omit<TeamRoleRecord, 'id' | 'revision'>,
    confirmed: readonly TeamRoleDangerousCapability[] | undefined,
  ): Promise<TeamRoleRecord> {
    const table = this.requireTable()
    if (table.get(teamRole) === undefined) {
      throw new TeamRoleError(`unknown team role '${teamRole}'`, TEAM_ROLE_NOT_FOUND)
    }
    // The revision check runs on the domain's write chain, so a write this slot does not perform still rejects a stale edit.
    return table.update(teamRole, (stored) => {
      if (stored.revision !== expectedRevision) {
        throw staleRevision(teamRole, stored.revision, expectedRevision)
      }
      const content = next(stored)
      assertConfirmation(teamRole, stored.capabilities, content.capabilities, confirmed)
      return {
        ...content,
        id: stored.id,
        revision: stored.revision + 1,
      }
    })
  }

  /**
   * Replace one role's preset with the one its current record compiles to.
   * A mount failure is contained: the record stays as committed and the failure
   * is reported through {@link list} until `retryPreset` succeeds.
   * @param record - the record to compile; the caller has already stored it.
   */
  private async remount(record: TeamRoleRecord): Promise<void> {
    const teamRole = String(record.id)
    const previous = this.mounts.get(teamRole)
    if (previous?.unregister !== undefined) await previous.unregister()
    const mount: RoleMount = {}
    this.mounts.set(teamRole, mount)
    try {
      mount.unregister = await this.ctx.agentPresets.register(compileRolePreset(record))
    } catch (error: unknown) {
      mount.broken = describe(error)
      this.ctx.logger.warn(`team role '${teamRole}': derived preset mount failed: ${mount.broken}`)
      return
    }
    mount.broken = await this.probe(rolePresetId(record))
  }

  /**
   * Ask the preset registry to audit one mounted revision.
   * @param presetId - derived preset id.
   * @returns its activation diagnostic, or the rejection that prevented the read.
   */
  /* v8 ignore start -- register() surfaces activation failures directly, so a probe never sees a rejection. */
  private async probe(presetId: string): Promise<string | undefined> {
    try {
      const preset = await this.ctx.agentPresets.resolve(presetId)
      return preset.broken
    } catch (error: unknown) {
      return describe(error)
    }
  }
  /* v8 ignore stop */

  /** Drop one role's derived preset without touching its record. */
  private async remove(teamRole: string): Promise<void> {
    const mount = this.mounts.get(teamRole)
    this.mounts.delete(teamRole)
    /* v8 ignore next 3 -- remove() runs only for a role whose preset failed to mount, which never unregisters. */
    if (mount?.unregister !== undefined) await mount.unregister()
  }

  /** Run one role's operation after that role's previous operation settles. */
  private serial<T>(teamRole: string, operation: () => Promise<T>): Promise<T> {
    const result = (this.slots.get(teamRole) ?? Promise.resolve()).then(operation)
    const guard = result.then(() => {}, () => {})
    this.slots.set(teamRole, guard)
    void guard.then(() => {
      if (this.slots.get(teamRole) === guard) this.slots.delete(teamRole)
    })
    return result
  }

  /** Compose one role's recorded fields with its derived preset state. */
  private viewOf(record: TeamRoleRecord): TeamRoleView {
    const mount = this.mounts.get(String(record.id))
    return {
      ...record,
      presetId: rolePresetId(record),
      ...(mount?.broken === undefined ? {} : { broken: mount.broken }),
    }
  }

  /* v8 ignore next 3 -- a Service method cannot run before [Service.init] assigns the table. */
  private requireTable(): KvTable<TeamRoleId, TeamRoleRecord> {
    if (this.table === undefined) throw /* plain-error: unreachable readiness invariant. */ new Error('team role registry is not started yet')
    return this.table
  }
}

/** One thrown value as a single diagnostic line. */
function describe(error: unknown): string {
  /* v8 ignore next -- a thrown Error carries the actionable text; a foreign plugin's non-Error value is stringified as-is. */
  return error instanceof Error ? error.message : String(error)
}

export default TeamRoleRegistry
