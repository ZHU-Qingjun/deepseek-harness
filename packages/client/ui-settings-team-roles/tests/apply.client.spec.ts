/** What the browser half registers, when, and that it all leaves with the fiber. */

import { Context } from '@deepseek-ai/cordis'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { resolveSlotLabel } from '@deepseek-ai/dsh-client-ui-slots/client'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { TestRemote } from '@deepseek-ai/dsh-client-test-runtime'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { apply, inject, NS } from '../src/client/index.ts'
import type { TeamRole, TeamRolesInjected } from '../src/client/index.ts'
import { apply as hostApply } from '../src/index.ts'

/** One role as the Host reports it. */
function role(overrides: Partial<TeamRole> = {}): TeamRole {
  return {
    id: 'developer' as TeamRole['id'],
    revision: 1,
    name: 'Developer',
    description: 'Implements changes',
    instructions: 'Build it',
    capabilities: { filesystem: 'readwrite', bash: true, web: false, skills: true },
    presetId: 'role-developer',
    ...overrides,
  }
}

/**
 * @param servesRemote - whether the Host serves the `teamRoles` Remote this plugin injects.
 */
async function setup(servesRemote: boolean) {
  const ctx = new Context()
  onTestFinished(() => { void ctx.fiber.dispose() })
  const locale = new LocaleRuntime(ctx)
  locale.setLocale('zh')
  ctx.provide('locale', locale)
  await ctx.plugin(SlotRegistry).await()
  ctx.slots.register({
    name: 'root',
    children: {
      'main': { kind: 'keyed', scope: 'root' },
      'sidebar.panellist': { kind: 'list', scope: 'root' },
      // Declared so the case can prove the row left the customizable panel list.
      'sidebar.panellist.fixed': { kind: 'list', scope: 'root' },
    },
  } as never, () => null)
  const list = vi.fn<() => Promise<unknown>>(() => Promise.resolve({ ok: true, value: [role()] }))
  const update = vi.fn<(...args: unknown[]) => Promise<unknown>>(() => Promise.resolve({ ok: true, value: role({ revision: 2 }) }))
  const reset = vi.fn<(...args: unknown[]) => Promise<unknown>>(() => Promise.resolve({ ok: true, value: role() }))
  const retryPreset = vi.fn<(...args: unknown[]) => Promise<unknown>>(() => Promise.resolve({ ok: true, value: role() }))
  new TestRemote(ctx, servesRemote ? { teamRoles: { list, update, reset, retryPreset } } : {})
  const fiber = ctx.plugin({ inject: [...inject], apply })
  return { ctx, fiber, list, update, reset, retryPreset }
}

/** The bench whose Host serves the Remote, so the plugin activates. */
async function bench() {
  const b = await setup(true)
  await b.fiber.await()
  const row = () => b.ctx.slots.entries('sidebar.panellist.fixed').find(candidate => candidate.locale === NS)
  const page = () => b.ctx.slots.entries('main').find(candidate => candidate.options.key === 'team-roles')
  await vi.waitFor(() => { expect(row()).toBeDefined() })
  return { ...b, row, page }
}

describe('team-roles panel apply', () => {
  it('keeps the host Loader entry inert', () => {
    expect(hostApply).not.toThrow()
  })

  it('declares the services it uses', () => {
    expect(inject).toEqual(['slots', 'locale', 'remote', 'remote.teamRoles'])
  })

  it('registers one fixed sidebar launcher under the panel id and its page title', async () => {
    const { row } = await bench()
    expect(row()!.options).toMatchObject({ id: 'team-roles' })
    expect(resolveSlotLabel(row()!.options.label)).toBe('团队角色')
    expect(row()!.locale).toBe(NS)
  })

  it('registers the main entry that row selects under the same id', async () => {
    const { ctx } = await bench()
    expect(ctx.slots.entries('main').map(entry => entry.options.key)).toEqual(['team-roles'])
  })

  it('leaves no entry in the customizable panel list it came from', async () => {
    const { ctx } = await bench()
    expect(ctx.slots.entries('sidebar.panellist')).toEqual([])
  })

  it('registers nothing while the Host serves no teamRoles Remote', async () => {
    const { ctx, fiber } = await setup(false)
    // Cordis leaves the fiber pending on the unmet `remote.teamRoles` injection.
    expect(fiber.state).toBe(0)
    expect(ctx.slots.entries('sidebar.panellist.fixed')).toEqual([])
    expect(ctx.slots.entries('main')).toEqual([])
  })

  it('reads the roles and folds each write outcome back into the panel state', async () => {
    const b = await bench()
    const face = (b.page()!.inject as () => TeamRolesInjected & Record<string, unknown>)()
    expect(Object.keys(face.hooks)).toEqual(['teamRoles'])
    await face.reload()
    expect(b.list).toHaveBeenCalledOnce()
    expect(face.hooks.teamRoles.getSnapshot()).toMatchObject({ status: 'ready', roles: [{ id: 'developer' }] })

    const [stored] = face.hooks.teamRoles.getSnapshot().roles
    const draft = {
      name: 'Dev',
      description: 'Writes the change',
      instructions: 'Build it well',
      capabilities: { filesystem: 'read' as const, bash: false, web: true, skills: true },
    }
    await expect(face.save(stored!, draft)).resolves.toBe('saved')
    expect(b.update).toHaveBeenCalledWith('developer', { expectedRevision: 1, ...draft })
    expect(face.hooks.teamRoles.getSnapshot()).toMatchObject({ roles: [{ revision: 2 }] })

    b.update.mockResolvedValueOnce({ ok: false, error: { code: 'TEAM_ROLE_STALE_REVISION', message: 'moved' } })
    await expect(face.save(stored!, draft)).resolves.toBe('stale')
    expect(face.hooks.teamRoles.getSnapshot()).toMatchObject({ stale: 'developer' })

    // A confirmation refusal comes back as the capabilities the Host computed, never as a failure.
    b.update.mockResolvedValueOnce({
      ok: false,
      error: { code: 'team-roles/confirmation-required', message: 'confirm', details: { added: ['bash'], confirmed: [] } },
    })
    await expect(face.save(stored!, draft)).resolves.toEqual({ next: 'confirm', added: ['bash'] })
    expect(face.hooks.teamRoles.getSnapshot().failure).toBeUndefined()

    // The confirmed list reaches the request, and a confirmed write commits.
    await expect(face.save(stored!, draft, ['bash'])).resolves.toBe('saved')
    expect(b.update).toHaveBeenLastCalledWith('developer', {
      expectedRevision: 1, ...draft, confirmAddedCapabilities: ['bash'],
    })
    expect(b.update.mock.calls[0]![1]).not.toHaveProperty('confirmAddedCapabilities')

    b.reset.mockResolvedValueOnce({
      ok: false,
      error: { code: 'team-roles/confirmation-required', message: 'confirm', details: { added: ['readwrite', 'bash'], confirmed: [] } },
    })
    await expect(face.reset(stored!)).resolves.toEqual({ next: 'confirm', added: ['readwrite', 'bash'] })
    await expect(face.reset(stored!, ['readwrite', 'bash'])).resolves.toBe('saved')
    expect(b.reset).toHaveBeenLastCalledWith('developer', {
      expectedRevision: 1, confirmAddedCapabilities: ['readwrite', 'bash'],
    })
    expect(b.reset.mock.calls[0]![1]).not.toHaveProperty('confirmAddedCapabilities')

    // A refusal whose details name no valid capability is reported as a plain failure.
    b.reset.mockResolvedValueOnce({
      ok: false,
      error: { code: 'team-roles/confirmation-required', message: 'confirm', details: { added: [] } },
    })
    await expect(face.reset(stored!)).resolves.toBe('failed')

    b.reset.mockResolvedValueOnce({ ok: false, error: { code: 'gateway/internal', message: 'no storage' } })
    await expect(face.reset(stored!)).resolves.toBe('failed')
    expect(face.hooks.teamRoles.getSnapshot()).toMatchObject({ failure: { role: 'developer', message: 'no storage' } })

    await face.retryMount(stored!)
    expect(b.retryPreset).toHaveBeenCalledWith('developer')

    // A retry that names a role the Host no longer holds reads the list again.
    b.retryPreset.mockResolvedValueOnce({ ok: true, value: undefined })
    await face.retryMount(stored!)
    expect(b.list).toHaveBeenCalledTimes(2)
    await b.fiber.dispose()
    expect(b.row()).toBeUndefined()
    expect(b.page()).toBeUndefined()
  })
})
