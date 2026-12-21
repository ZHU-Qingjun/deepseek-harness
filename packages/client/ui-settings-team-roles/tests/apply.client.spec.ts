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

async function bench() {
  const ctx = new Context()
  onTestFinished(() => { void ctx.fiber.dispose() })
  const locale = new LocaleRuntime(ctx)
  locale.setLocale('zh')
  ctx.provide('locale', locale)
  await ctx.plugin(SlotRegistry).await()
  ctx.slots.register({
    name: 'root',
    children: { 'plugins.item': { kind: 'list', scope: 'root' } },
  } as never, () => null)
  const list = vi.fn<() => Promise<unknown>>(() => Promise.resolve({ ok: true, value: [role()] }))
  const update = vi.fn<(...args: unknown[]) => Promise<unknown>>(() => Promise.resolve({ ok: true, value: role({ revision: 2 }) }))
  const reset = vi.fn<(...args: unknown[]) => Promise<unknown>>(() => Promise.resolve({ ok: true, value: role() }))
  const retryPreset = vi.fn<(...args: unknown[]) => Promise<unknown>>(() => Promise.resolve({ ok: true, value: role() }))
  new TestRemote(ctx, { teamRoles: { list, update, reset, retryPreset } })
  const fiber = ctx.plugin({ inject: [...inject], apply })
  await fiber.await()
  const entry = () => ctx.slots.entries('plugins.item').find(candidate => candidate.locale === NS)
  await vi.waitFor(() => { expect(entry()).toBeDefined() })
  return { ctx, fiber, entry, list, update, reset, retryPreset }
}

describe('team-roles settings apply', () => {
  it('keeps the host Loader entry inert', () => {
    expect(hostApply).not.toThrow()
  })

  it('declares the services it uses', () => {
    expect(inject).toEqual(['slots', 'locale', 'remote', 'remote.teamRoles'])
  })

  it('registers the page with its id, order, and localized label once the Host serves the Remote', async () => {
    const { entry } = await bench()
    expect(entry()!.options).toMatchObject({ id: 'team-roles', order: 12 })
    expect(resolveSlotLabel(entry()!.options.label)).toBe('团队角色')
    expect(entry()!.locale).toBe(NS)
  })

  it('reads the roles and folds each write outcome back into the page state', async () => {
    const b = await bench()
    const face = (b.entry()!.inject as () => TeamRolesInjected & Record<string, unknown>)()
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
    expect(b.entry()).toBeUndefined()
  })
})
