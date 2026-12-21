/**
 * REAL composition: Agents join a derived preset revision through the real
 * preset registry and Loader, an edit mounts a new revision, and an Agent that
 * already started keeps the instructions it joined.
 */

import { afterEach, expect, it } from 'vitest'
import { assembleContextFor } from '@deepseek-ai/dsh-agent'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { TeamRoleId } from '../src/index.ts'
import { BUILT_IN_TEAM_ROLES } from '../src/defaults.ts'
import { agentOn, harness, type Harness } from './harness.ts'

const booted: Harness[] = []
afterEach(async () => { for (const item of booted.splice(0)) await item.stop() })

/** The persona text one Agent's scope resolves. */
async function persona(ctx: Harness['ctx'], agent: Agent): Promise<string | undefined> {
  const sections = (await ctx.systemPrompt.assemble(assembleContextFor(agent))).sections
  return sections.find(section => section.name === 'fixture:persona')?.text
}

it('keeps a running Agent on the revision it joined and mounts the edit for later Agents', async () => {
  const boot = await harness()
  booted.push(boot)
  const { ctx } = boot
  const original = BUILT_IN_TEAM_ROLES[2]?.instructions as string

  const first = await agentOn(ctx, 'first', 'role-developer')
  expect(ctx.agentPresets.composedPreset(first.ctx)).toBe('role-developer')
  expect(await persona(ctx, first)).toBe(original)
  expect(ctx.agentPresets.inspectCompositions(first.ctx).map(row => row.id)).toEqual(['role-developer'])

  const updated = await ctx.teamRoles.update(TeamRoleId('developer'), {
    expectedRevision: 1,
    instructions: 'Implement only what the accepted design names.',
  })
  expect(updated.revision).toBe(2)
  expect(await ctx.teamRoles.ready(updated.presetId)).toBe(true)

  // The replaced revision stays mounted for the Agent that joined it.
  expect(ctx.agentPresets.inspectCompositions()).toHaveLength(5)
  expect(await persona(ctx, first)).toBe(original)

  const second = await agentOn(ctx, 'second', 'role-developer')
  expect(await persona(ctx, second)).toBe('Implement only what the accepted design names.')
  expect(await persona(ctx, first)).toBe(original)

  // A reset returns the role to its seed and remounts that content for new Agents.
  await ctx.teamRoles.reset(TeamRoleId('developer'), { expectedRevision: 2 })
  const third = await agentOn(ctx, 'third', 'role-developer')
  expect(await persona(ctx, third)).toBe(original)
  expect(await persona(ctx, second)).toBe('Implement only what the accepted design names.')
})
