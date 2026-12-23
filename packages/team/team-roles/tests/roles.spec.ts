/** Role records: seeding, restart, compare-and-set edits, derived presets, reset, and recovery. */

import { afterEach, describe, expect, it } from 'vitest'
import {
  TEAM_ROLE_CONFIRMATION_REQUIRED, TEAM_ROLE_NOT_FOUND, TEAM_ROLE_RECORD_INVALID, TEAM_ROLE_STALE_REVISION,
  TeamRoleId,
} from '../src/index.ts'
import { BUILT_IN_TEAM_ROLES } from '../src/defaults.ts'
import { harness, rowModules, type Harness } from './harness.ts'

const booted: Harness[] = []
afterEach(async () => { for (const item of booted.splice(0)) await item.stop() })

async function boot(options: Parameters<typeof harness>[0] = {}): Promise<Harness> {
  const item = await harness(options)
  booted.push(item)
  return item
}

const DEVELOPER = TeamRoleId('developer')
const REQUIREMENTS = TeamRoleId('requirements')

/** The stored record of one role, read through the memory medium. */
function stored(pool: Harness['pool'], id: string): Record<string, unknown> | undefined {
  return pool.media.get('team_roles')?.tables.get('roles')?.get(id) as Record<string, unknown> | undefined
}

describe('seeding', () => {
  it('writes the four built-in roles on first use and derives one preset each', async () => {
    const { ctx } = await boot()
    const roles = await ctx.teamRoles.list()
    expect(roles.map(role => role.id)).toEqual(['designer', 'developer', 'requirements', 'tester'])
    expect(roles.map(role => role.presetId)).toEqual(['role-designer', 'role-developer', 'role-requirements', 'role-tester'])
    expect(roles.map(role => role.revision)).toEqual([1, 1, 1, 1])
    expect(roles.map(role => role.broken)).toEqual([undefined, undefined, undefined, undefined])
    for (const role of roles) {
      expect((await ctx.agentPresets.resolve(role.presetId)).broken).toBeUndefined()
    }
    expect(await ctx.teamRoles.ready('role-developer')).toBe(true)
  })

  it('never overwrites an edited record when the composition restarts', async () => {
    const first = await boot()
    await first.ctx.teamRoles.update(DEVELOPER, { expectedRevision: 1, name: 'Implementer' })
    await first.stop()

    const second = await boot({ pool: first.pool })
    const developer = (await second.ctx.teamRoles.list()).find(role => role.id === 'developer')
    expect(developer?.name).toBe('Implementer')
    expect(developer?.revision).toBe(2)
    expect(stored(second.pool, 'developer')?.name).toBe('Implementer')
  })

  it('rejects a stored record whose id contradicts its key', async () => {
    const first = await boot()
    const record = stored(first.pool, 'developer') as Record<string, unknown>
    first.pool.media.get('team_roles')?.tables.get('roles')?.set('developer', { ...record, id: 'designer' })
    await first.stop()

    await expect(harness({ pool: first.pool })).rejects.toMatchObject({ code: TEAM_ROLE_RECORD_INVALID })
  })

  it('rejects an illegal capability word at open instead of compiling it', async () => {
    const first = await boot()
    const record = stored(first.pool, 'developer') as Record<string, unknown>
    const capabilities = { ...(record.capabilities as Record<string, unknown>), filesystem: 'superuser' }
    first.pool.media.get('team_roles')?.tables.get('roles')?.set('developer', { ...record, capabilities })
    await first.stop()

    await expect(harness({ pool: first.pool })).rejects.toThrow(/does not match its schema/)
  })
})

describe('edits', () => {
  it('replaces the submitted fields only and increments the revision', async () => {
    const { ctx } = await boot()
    const updated = await ctx.teamRoles.update(DEVELOPER, {
      expectedRevision: 1,
      description: 'Implements and verifies.',
      capabilities: { filesystem: 'read', bash: false, web: false, skills: false },
    })
    expect(updated).toMatchObject({
      id: 'developer',
      revision: 2,
      description: 'Implements and verifies.',
      capabilities: { filesystem: 'read', bash: false, web: false, skills: false },
    })
    expect(updated.name).toBe('Developer')
    expect(updated.instructions).toBe(BUILT_IN_TEAM_ROLES[2]?.instructions)
    expect(updated.presetId).toBe('role-developer')
  })

  it('admits one of two edits submitted with the same revision', async () => {
    const { ctx } = await boot()
    const results = await Promise.allSettled([
      ctx.teamRoles.update(DEVELOPER, { expectedRevision: 1, name: 'First' }),
      ctx.teamRoles.update(DEVELOPER, { expectedRevision: 1, name: 'Second' }),
    ])
    const fulfilled = results.filter(result => result.status === 'fulfilled')
    const rejected = results.filter(result => result.status === 'rejected')
    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({ code: TEAM_ROLE_STALE_REVISION })
    const developer = (await ctx.teamRoles.list()).find(role => role.id === 'developer')
    expect(developer?.revision).toBe(2)
    expect(['First', 'Second']).toContain(developer?.name)
  })

  it('rejects an edit of an unknown role and a stale revision', async () => {
    const { ctx } = await boot()
    await expect(ctx.teamRoles.update(TeamRoleId('missing'), { expectedRevision: 1 }))
      .rejects.toMatchObject({ code: TEAM_ROLE_NOT_FOUND })
    await expect(ctx.teamRoles.update(DEVELOPER, { expectedRevision: 9 }))
      .rejects.toMatchObject({ code: TEAM_ROLE_STALE_REVISION })
    await expect(ctx.teamRoles.update(DEVELOPER, { expectedRevision: 9 })).rejects.toThrow(/revision 1/)
  })

  it('derives the preset from the edited record', async () => {
    const { ctx } = await boot()
    await ctx.teamRoles.update(REQUIREMENTS, { expectedRevision: 1, instructions: 'Scope the work.' })
    const prompt = await ctx.systemPrompt.assemble()
    // The global assembly carries no preset scope; the derived preset is read through its declaration instead.
    expect(prompt.sections.map(section => section.name)).toContain('team:roles')
    const document = await ctx.agentPresets.readDocument('role-requirements')
    expect(document.content).toContain('Scope the work.')
  })
})

describe('mount failures', () => {
  it('keeps the record and reports a preset that cannot mount, then recovers on retry', async () => {
    const rows = rowModules('@deepseek-ai/dsh-tool-web')
    const { ctx } = await boot({ rows })
    const broken = await ctx.teamRoles.list()
    expect(broken).toHaveLength(4)
    for (const role of broken) expect(role.broken).toContain('@deepseek-ai/dsh-tool-web')
    expect(await ctx.teamRoles.ready('role-developer')).toBe(false)

    rows.set('@deepseek-ai/dsh-tool-web', { name: 'row-fixture', apply(): void {} })
    const recovered = await ctx.teamRoles.retryPreset(DEVELOPER)
    expect(recovered?.broken).toBeUndefined()
    expect(await ctx.teamRoles.ready('role-developer')).toBe(true)
  })

  it('tolerates a retry for a role that no longer exists', async () => {
    const { ctx } = await boot()
    expect(await ctx.teamRoles.retryPreset(TeamRoleId('missing'))).toBeUndefined()
    expect(await ctx.teamRoles.ready('role-missing')).toBe(false)
    expect(await ctx.teamRoles.ready('standard')).toBe(false)
  })

  it('reports a duplicate preset id and remounts once the holder releases it', async () => {
    let release: (() => Promise<void>) | undefined
    const { ctx } = await boot({
      prepare: async (prepared) => { release = await prepared.agentPresets.register({ id: 'role-developer', plugins: [] }) },
    })
    const broken = await ctx.teamRoles.list()
    const developer = broken.find(role => role.id === 'developer')
    expect(developer?.broken).toContain('role-developer')
    expect(broken.filter(role => role.broken !== undefined)).toHaveLength(1)

    await release?.()
    expect((await ctx.teamRoles.retryPreset(DEVELOPER))?.broken).toBeUndefined()
    expect(await ctx.teamRoles.ready('role-developer')).toBe(true)
  })
})

describe('reset', () => {
  it('restores the built-in content under a compare-and-set precondition', async () => {
    const { ctx } = await boot()
    await ctx.teamRoles.update(DEVELOPER, {
      expectedRevision: 1, name: 'Implementer', instructions: 'Different.',
      capabilities: { filesystem: 'none', bash: false, web: false, skills: false },
    })
    const restored = await ctx.teamRoles.reset(DEVELOPER, {
      expectedRevision: 2,
      confirmAddedCapabilities: ['readwrite', 'bash', 'web'],
    })
    expect(restored).toMatchObject({ name: 'Developer', revision: 3 })
    expect(restored.instructions).toBe(BUILT_IN_TEAM_ROLES[2]?.instructions)
    expect(restored.capabilities).toEqual(BUILT_IN_TEAM_ROLES[2]?.capabilities)
    await expect(ctx.teamRoles.reset(DEVELOPER, { expectedRevision: 2 }))
      .rejects.toMatchObject({ code: TEAM_ROLE_STALE_REVISION })
  })

  it('rejects a reset for a role with no built-in seed', async () => {
    const { ctx } = await boot()
    await expect(ctx.teamRoles.reset(TeamRoleId('missing'), { expectedRevision: 1 }))
      .rejects.toMatchObject({ code: TEAM_ROLE_NOT_FOUND })
    await expect(ctx.teamRoles.reset(TeamRoleId('missing'), { expectedRevision: 1 })).rejects.toThrow(/no built-in seed/)
  })
})

describe('dangerous capability confirmation', () => {
  const NARROW = { filesystem: 'read', bash: false, web: false, skills: true } as const
  const WIDE = { filesystem: 'readwrite', bash: true, web: true, skills: true } as const

  /** One booted composition with `developer` narrowed to no dangerous capability. */
  async function narrowDeveloper(): Promise<Harness> {
    const item = await boot()
    await item.ctx.teamRoles.update(DEVELOPER, { expectedRevision: 1, capabilities: NARROW })
    return item
  }

  it('refuses an edit that adds a dangerous capability without the confirmation, naming what it adds', async () => {
    const item = await narrowDeveloper()
    const rejected = await item.ctx.teamRoles.update(DEVELOPER, {
      expectedRevision: 2,
      capabilities: { ...NARROW, bash: true },
    }).then(() => undefined, (error: unknown) => error)
    expect(rejected).toMatchObject({
      code: TEAM_ROLE_CONFIRMATION_REQUIRED,
      details: { added: ['bash'], confirmed: [] },
    })
    expect((rejected as Error).message).toContain('bash')
    expect(stored(item.pool, 'developer')).toMatchObject({ revision: 2, capabilities: NARROW })
  })

  it('accepts the edit when the confirmation names exactly the added capabilities', async () => {
    const item = await narrowDeveloper()
    const updated = await item.ctx.teamRoles.update(DEVELOPER, {
      expectedRevision: 2,
      capabilities: WIDE,
      confirmAddedCapabilities: ['readwrite', 'bash', 'web'],
    })
    expect(updated).toMatchObject({ revision: 3, capabilities: WIDE })
    expect(updated.broken).toBeUndefined()
  })

  it('names every added capability in its details when none or only some are confirmed', async () => {
    const item = await narrowDeveloper()
    const none = await item.ctx.teamRoles.update(DEVELOPER, { expectedRevision: 2, capabilities: WIDE })
      .then(() => undefined, (error: unknown) => error)
    expect(none).toMatchObject({
      code: TEAM_ROLE_CONFIRMATION_REQUIRED,
      details: { added: ['readwrite', 'bash', 'web'], confirmed: [] },
    })
    const partial = await item.ctx.teamRoles.update(DEVELOPER, {
      expectedRevision: 2, capabilities: WIDE, confirmAddedCapabilities: ['bash'],
    }).then(() => undefined, (error: unknown) => error)
    expect(partial).toMatchObject({
      code: TEAM_ROLE_CONFIRMATION_REQUIRED,
      details: { added: ['readwrite', 'bash', 'web'], confirmed: ['bash'] },
    })
    expect(stored(item.pool, 'developer')).toMatchObject({ revision: 2 })
  })

  it('accepts a list naming a capability the edit did not add, a duplicate, or a stale list only as a refusal', async () => {
    const item = await narrowDeveloper()
    const extra = await item.ctx.teamRoles.update(DEVELOPER, {
      expectedRevision: 2,
      capabilities: { ...NARROW, bash: true },
      confirmAddedCapabilities: ['bash', 'web'],
    }).then(() => undefined, (error: unknown) => error)
    expect(extra).toMatchObject({ code: TEAM_ROLE_CONFIRMATION_REQUIRED })
    const duplicate = await item.ctx.teamRoles.update(DEVELOPER, {
      expectedRevision: 2,
      capabilities: { ...NARROW, bash: true },
      confirmAddedCapabilities: ['bash', 'bash'],
    }).then(() => undefined, (error: unknown) => error)
    expect(duplicate).toMatchObject({ code: TEAM_ROLE_CONFIRMATION_REQUIRED })
    const stale = await item.ctx.teamRoles.update(DEVELOPER, {
      expectedRevision: 2,
      capabilities: NARROW,
      confirmAddedCapabilities: ['bash'],
    }).then(() => undefined, (error: unknown) => error)
    expect(stale).toMatchObject({ code: TEAM_ROLE_CONFIRMATION_REQUIRED, details: { added: [], confirmed: ['bash'] } })
    expect(stored(item.pool, 'developer')).toMatchObject({ revision: 2 })
  })

  it('accepts edits that lower or keep the dangerous set and edits that change text only', async () => {
    const { ctx, pool } = await boot()
    // Keeping every dangerous capability and changing text needs no confirmation.
    const kept = await ctx.teamRoles.update(DEVELOPER, {
      expectedRevision: 1, name: 'Implementer', description: 'Implements.', instructions: 'Do it.',
    })
    expect(kept.revision).toBe(2)
    // Lowering each switch needs no confirmation either.
    const lowered = await ctx.teamRoles.update(DEVELOPER, { expectedRevision: 2, capabilities: NARROW })
    expect(lowered).toMatchObject({ revision: 3, capabilities: NARROW })
    // `skills` and `model` are not dangerous, so granting them needs none.
    const nonDangerous = await ctx.teamRoles.update(DEVELOPER, {
      expectedRevision: 3,
      capabilities: { ...NARROW, skills: false, model: 'fast' },
    })
    expect(nonDangerous).toMatchObject({ revision: 4, capabilities: { ...NARROW, skills: false, model: 'fast' } })
    expect(stored(pool, 'developer')).toMatchObject({ revision: 4 })
  })

  it('covers reset: restoring a seed that widens the set needs the confirmation, narrowing does not', async () => {
    const item = await narrowDeveloper()
    const refused = await item.ctx.teamRoles.reset(DEVELOPER, { expectedRevision: 2 })
      .then(() => undefined, (error: unknown) => error)
    expect(refused).toMatchObject({
      code: TEAM_ROLE_CONFIRMATION_REQUIRED,
      details: { added: ['readwrite', 'bash', 'web'], confirmed: [] },
    })
    expect(stored(item.pool, 'developer')).toMatchObject({ revision: 2, capabilities: NARROW })

    const restored = await item.ctx.teamRoles.reset(DEVELOPER, {
      expectedRevision: 2, confirmAddedCapabilities: ['readwrite', 'bash', 'web'],
    })
    expect(restored).toMatchObject({ revision: 3, capabilities: WIDE })

    // A second reset keeps the seed's set, so no confirmation is needed.
    const kept = await item.ctx.teamRoles.reset(DEVELOPER, { expectedRevision: 3 })
    expect(kept.revision).toBe(4)
  })
})

describe('model-facing section', () => {
  it('states the role mechanism in a fixed prompt section', async () => {
    const { ctx } = await boot()
    const section = (await ctx.systemPrompt.assemble()).sections.find(row => row.name === 'team:roles')
    expect(section?.text).toContain('The built-in roles are requirements, designer, developer, and tester.')
  })
})
