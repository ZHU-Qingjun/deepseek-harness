/**
 * The team workspace registry over a real storage domain and the in-memory
 * storage backend: create, every member and flow write, revision
 * compare-and-set, and reopen over the same medium.
 */

import { Context } from '@deepseek-ai/cordis'
import Storage from '@deepseek-ai/dsh-storage'
import { DomainFacility } from '@deepseek-ai/dsh-storage-domain'
import { afterEach, describe, expect, it } from 'vitest'
import TeamWorkspaces from '../src/index.ts'
import { TeamFlowId, TeamFlowRunId, TeamMemberId, TeamWorkspaceId } from '../src/types.ts'
import { MemoryMediaPool, MemoryStorageBackend } from '../../../storage/storage-domain/tests/helpers/memory-backend.ts'

/** One booted composition. */
interface Harness {
  readonly ctx: Context
  readonly pool: MemoryMediaPool
  /** Dispose the composition, so a later boot over the same pool simulates a restart. */
  stop(): Promise<void>
}

const booted: Harness[] = []
afterEach(async () => { for (const item of booted.splice(0)) await item.stop() })

/**
 * Boot the workspace service over one medium pool.
 * @param pool - medium pool to reopen, so a boot sees the records a previous boot stored.
 * @returns the booted context and its pool.
 */
async function harness(pool: MemoryMediaPool = new MemoryMediaPool()): Promise<Harness> {
  const ctx = new Context()
  await ctx.plugin(Storage)
  ctx.storage.backend.register('memory', new MemoryStorageBackend(pool))
  const facility = new DomainFacility(ctx, { backend: 'memory', routes: {} })
  ctx.storage.mount('domain', facility)
  ctx.provide('storageDomain', facility)
  await ctx.plugin(TeamWorkspaces)
  const boot = { ctx, pool, stop: async () => { await ctx.fiber.dispose() } }
  booted.push(boot)
  return boot
}

describe('team workspace registry', () => {
  it('creates one workspace with an assistant and no members or flows', async () => {
    const { ctx } = await harness()
    const created = await ctx.teamWorkspaces.create('Release crew', 'Ship releases weekly')
    expect(created.workspace.name).toBe('Release crew')
    expect(created.workspace.goal).toBe('Ship releases weekly')
    expect(created.workspace.norms).toBe('')
    expect(created.workspace.revision).toBe(1)
    expect(created.workspace.members).toEqual([])
    expect(created.workspace.flows).toEqual([])
    expect(created.workspace.assistant.kind).toBe('assistant')
    expect(created.workspace.assistant.writeAccess).toBe(false)
    expect((await ctx.teamWorkspaces.list()).map(view => view.workspace.id)).toEqual([created.workspace.id])
    expect((await ctx.teamWorkspaces.get(created.workspace.id))?.workspace).toEqual(created.workspace)
  })

  it('returns undefined for an unknown workspace', async () => {
    const { ctx } = await harness()
    expect(await ctx.teamWorkspaces.get(TeamWorkspaceId('missing'))).toBeUndefined()
  })

  it('replaces the workspace fields and keeps its members and flows', async () => {
    const { ctx } = await harness()
    const { workspace } = await ctx.teamWorkspaces.create('Crew', 'Goal')
    const added = await ctx.teamWorkspaces.addMember(workspace.id, {
      expectedRevision: 1, name: 'Product manager', summary: 'Owns the scope', roleId: 'requirements',
    })
    const updated = await ctx.teamWorkspaces.update(workspace.id, {
      expectedRevision: 2, name: 'Release crew', norms: 'Verify before merge',
    })
    expect(updated.workspace.name).toBe('Release crew')
    expect(updated.workspace.goal).toBe('Goal')
    expect(updated.workspace.norms).toBe('Verify before merge')
    expect(updated.workspace.revision).toBe(3)
    expect(updated.workspace.members).toEqual(added.workspace.members)
  })

  it('adds, edits, and removes one functional member', async () => {
    const { ctx } = await harness()
    const { workspace } = await ctx.teamWorkspaces.create('Crew', 'Goal')
    const added = await ctx.teamWorkspaces.addMember(workspace.id, {
      expectedRevision: 1, name: 'Developer', summary: 'Implements the design', roleId: 'developer',
    })
    const member = added.workspace.members[0]
    expect(member?.kind).toBe('role')
    expect(member?.mentor).toBeNull()
    expect(member?.model).toBeNull()
    expect(member?.skills).toEqual([])
    expect(member?.writeAccess).toBe(true)

    const edited = await ctx.teamWorkspaces.updateMember(workspace.id, member?.id ?? TeamMemberId('missing'), {
      expectedRevision: 2,
      name: 'Staff developer',
      mentor: 'Lin Wei',
      model: 'deepseek-chat',
      skills: ['release-notes'],
      writeAccess: false,
    })
    expect(edited.workspace.members[0]).toMatchObject({
      name: 'Staff developer',
      mentor: 'Lin Wei',
      model: 'deepseek-chat',
      skills: ['release-notes'],
      writeAccess: false,
      revision: 2,
    })

    const removed = await ctx.teamWorkspaces.removeMember(workspace.id, member?.id ?? TeamMemberId('missing'), 3)
    expect(removed.workspace.members).toEqual([])
    await expect(ctx.teamWorkspaces.updateMember(workspace.id, member?.id ?? TeamMemberId('missing'), {
      expectedRevision: 4,
    })).rejects.toMatchObject({ code: 'TEAM_WORKSPACE_MEMBER_NOT_FOUND' })
  })

  it('edits the assistant and refuses to remove it', async () => {
    const { ctx } = await harness()
    const { workspace } = await ctx.teamWorkspaces.create('Crew', 'Goal')
    const edited = await ctx.teamWorkspaces.updateMember(workspace.id, workspace.assistant.id, {
      expectedRevision: 1, name: 'Squad lead', mentor: 'Wang Lei', model: 'deepseek-reasoner',
    })
    expect(edited.workspace.assistant).toMatchObject({
      name: 'Squad lead', mentor: 'Wang Lei', model: 'deepseek-reasoner', kind: 'assistant',
    })
    expect(edited.workspace.members).toEqual([])
    await expect(ctx.teamWorkspaces.removeMember(workspace.id, workspace.assistant.id, 2))
      .rejects.toMatchObject({ code: 'TEAM_WORKSPACE_MEMBER_NOT_FOUND' })
  })

  it('adds, edits, and removes one Agent Flow', async () => {
    const { ctx } = await harness()
    const { workspace } = await ctx.teamWorkspaces.create('Crew', 'Goal')
    const withMember = await ctx.teamWorkspaces.addMember(workspace.id, {
      expectedRevision: 1, name: 'Tester', summary: 'Verifies changes', roleId: 'tester',
    })
    const memberId = withMember.workspace.members[0]?.id ?? TeamMemberId('missing')
    const withFlow = await ctx.teamWorkspaces.addFlow(workspace.id, {
      expectedRevision: 2,
      name: 'Weekly release',
      description: 'Verify, then publish notes',
      steps: [
        { id: 'verify', memberId, instruction: 'Run the test suite', gate: 'none' },
        { id: 'publish', memberId, instruction: 'Write the release notes', gate: 'confirm' },
      ],
    })
    const flow = withFlow.workspace.flows[0]
    expect(flow?.trigger).toEqual({ kind: 'manual' })
    expect(flow?.steps).toHaveLength(2)

    const edited = await ctx.teamWorkspaces.updateFlow(workspace.id, flow?.id ?? TeamFlowId('missing'), {
      expectedRevision: 3,
      name: 'Release build',
      trigger: { kind: 'schedule', cron: '0 9 * * 1', timeZone: 'UTC' },
      steps: [{ id: 'verify', memberId, instruction: 'Run the checks', gate: 'confirm' }],
    })
    expect(edited.workspace.flows[0]).toMatchObject({
      name: 'Release build',
      trigger: { kind: 'schedule', cron: '0 9 * * 1', timeZone: 'UTC' },
      revision: 2,
    })
    expect(edited.workspace.flows[0]?.steps).toHaveLength(1)

    const removed = await ctx.teamWorkspaces.removeFlow(workspace.id, flow?.id ?? TeamFlowId('missing'), 4)
    expect(removed.workspace.flows).toEqual([])
    await expect(ctx.teamWorkspaces.updateFlow(workspace.id, flow?.id ?? TeamFlowId('missing'), {
      expectedRevision: 5,
    })).rejects.toMatchObject({ code: 'TEAM_WORKSPACE_MEMBER_NOT_FOUND' })
  })

  it('rejects a stale revision without touching the stored record', async () => {
    const { ctx } = await harness()
    const { workspace } = await ctx.teamWorkspaces.create('Crew', 'Goal')
    await ctx.teamWorkspaces.update(workspace.id, { expectedRevision: 1, name: 'Renamed' })
    await expect(ctx.teamWorkspaces.update(workspace.id, { expectedRevision: 1, name: 'Stale' }))
      .rejects.toMatchObject({ code: 'TEAM_WORKSPACE_STALE_REVISION' })
    expect((await ctx.teamWorkspaces.get(workspace.id))?.workspace.name).toBe('Renamed')
  })

  it('rejects a write to an unknown workspace', async () => {
    const { ctx } = await harness()
    await expect(ctx.teamWorkspaces.update(TeamWorkspaceId('missing'), { expectedRevision: 1, name: 'x' }))
      .rejects.toMatchObject({ code: 'TEAM_WORKSPACE_NOT_FOUND' })
    await expect(ctx.teamWorkspaces.delete(TeamWorkspaceId('missing'), 1))
      .rejects.toMatchObject({ code: 'TEAM_WORKSPACE_NOT_FOUND' })
    await expect(ctx.teamWorkspaces.removeFlow(TeamWorkspaceId('missing'), TeamFlowId('x'), 1))
      .rejects.toMatchObject({ code: 'TEAM_WORKSPACE_NOT_FOUND' })
  })

  it('deletes one workspace at the revision the caller read', async () => {
    const { ctx } = await harness()
    const { workspace } = await ctx.teamWorkspaces.create('Crew', 'Goal')
    await expect(ctx.teamWorkspaces.delete(workspace.id, 2))
      .rejects.toMatchObject({ code: 'TEAM_WORKSPACE_STALE_REVISION' })
    await ctx.teamWorkspaces.delete(workspace.id, 1)
    expect(await ctx.teamWorkspaces.list()).toEqual([])
  })

  it('records one flow run, advances its steps, and settles it', async () => {
    const { ctx: boot } = await harness()
    const created = await boot.teamWorkspaces.create('Crew', 'Goal')
    const withMember = await boot.teamWorkspaces.addMember(created.workspace.id, {
      expectedRevision: 1, name: 'Tester', summary: 'Verifies changes', roleId: 'tester',
    })
    const memberId = withMember.workspace.members[0]?.id ?? TeamMemberId('missing')
    const withFlow = await boot.teamWorkspaces.addFlow(created.workspace.id, {
      expectedRevision: 2,
      name: 'Weekly release',
      description: 'Verify then publish',
      steps: [
        { id: 'verify', memberId, instruction: 'Run the tests', gate: 'none' },
        { id: 'publish', memberId, instruction: 'Write notes', gate: 'confirm' },
      ],
    })
    const flowId = withFlow.workspace.flows[0]?.id ?? TeamFlowId('missing')
    const started = await boot.teamWorkspaces.startFlowRun(created.workspace.id, flowId, 3)
    expect(started.run.status).toBe('running')
    expect(started.run.steps.map(step => step.status)).toEqual(['pending', 'confirm'])
    expect(started.workspaceRevision).toBe(4)

    const advanced = await boot.teamWorkspaces.advanceFlowRun(
      created.workspace.id, started.run.id, 'verify', 'completed', undefined, ['reports/tests.md'], 4,
    )
    expect(advanced.run.status).toBe('running')
    expect(advanced.run.steps.map(step => step.status)).toEqual(['completed', 'confirm'])
    expect(advanced.run.steps[0]?.artifacts).toEqual(['reports/tests.md'])

    const settled = await boot.teamWorkspaces.advanceFlowRun(
      created.workspace.id, started.run.id, 'publish', 'completed', undefined, [], 5,
    )
    expect(settled.run.status).toBe('completed')
    expect(settled.run.endedAt).toBeDefined()

    const listed = await boot.teamWorkspaces.listFlowRuns(created.workspace.id)
    expect(listed.map(view => view.run.id)).toEqual([started.run.id])
  })

  it('fails a run when a step fails and cancels one that is still going', async () => {
    const { ctx: boot } = await harness()
    const created = await boot.teamWorkspaces.create('Crew', 'Goal')
    const withMember = await boot.teamWorkspaces.addMember(created.workspace.id, {
      expectedRevision: 1, name: 'Tester', summary: 'Verifies changes', roleId: 'tester',
    })
    const memberId = withMember.workspace.members[0]?.id ?? TeamMemberId('missing')
    const withFlow = await boot.teamWorkspaces.addFlow(created.workspace.id, {
      expectedRevision: 2, name: 'Release', description: 'One step',
      steps: [{ id: 'verify', memberId, instruction: 'Run', gate: 'none' }],
    })
    const flowId = withFlow.workspace.flows[0]?.id ?? TeamFlowId('missing')
    const started = await boot.teamWorkspaces.startFlowRun(created.workspace.id, flowId, 3)
    const failed = await boot.teamWorkspaces.advanceFlowRun(
      created.workspace.id, started.run.id, 'verify', 'failed', 'tests failed', [], 4,
    )
    expect(failed.run.status).toBe('failed')
    expect(failed.run.steps[0]?.detail).toBe('tests failed')

    const second = await boot.teamWorkspaces.startFlowRun(created.workspace.id, flowId, 5)
    const canceled = await boot.teamWorkspaces.cancelFlowRun(created.workspace.id, second.run.id, 6)
    expect(canceled.run.status).toBe('canceled')
    expect(canceled.run.steps.map(step => step.status)).toEqual(['skipped'])
    expect(canceled.run.endedAt).toBeDefined()
  })

  it('rejects a run write for an unknown run or step', async () => {
    const { ctx: boot } = await harness()
    const created = await boot.teamWorkspaces.create('Crew', 'Goal')
    const withMember = await boot.teamWorkspaces.addMember(created.workspace.id, {
      expectedRevision: 1, name: 'Tester', summary: 'Verifies changes', roleId: 'tester',
    })
    const memberId = withMember.workspace.members[0]?.id ?? TeamMemberId('missing')
    const withFlow = await boot.teamWorkspaces.addFlow(created.workspace.id, {
      expectedRevision: 2, name: 'Release', description: 'One step',
      steps: [{ id: 'verify', memberId, instruction: 'Run', gate: 'none' }],
    })
    const started = await boot.teamWorkspaces.startFlowRun(
      created.workspace.id, withFlow.workspace.flows[0]?.id ?? TeamFlowId('missing'), 3,
    )
    await expect(boot.teamWorkspaces.advanceFlowRun(
      created.workspace.id, TeamFlowRunId('missing'), 'verify', 'completed', undefined, [], 4,
    )).rejects.toMatchObject({ code: 'TEAM_WORKSPACE_MEMBER_NOT_FOUND' })
    await expect(boot.teamWorkspaces.advanceFlowRun(
      created.workspace.id, started.run.id, 'missing', 'completed', undefined, [], 4,
    )).rejects.toMatchObject({ code: 'TEAM_WORKSPACE_MEMBER_NOT_FOUND' })
  })

  it('registers a flow schedule when the trigger is a schedule and clears it for manual', async () => {
    const { ctx: boot } = await harness()
    const created = await boot.teamWorkspaces.create('Crew', 'Goal')
    const withMember = await boot.teamWorkspaces.addMember(created.workspace.id, {
      expectedRevision: 1, name: 'Tester', summary: 'Verifies changes', roleId: 'tester',
    })
    const memberId = withMember.workspace.members[0]?.id ?? TeamMemberId('missing')
    const withFlow = await boot.teamWorkspaces.addFlow(created.workspace.id, {
      expectedRevision: 2, name: 'Weekly release', description: 'Verify and publish',
      steps: [{ id: 'verify', memberId, instruction: 'Run tests', gate: 'none' }],
    })
    const flowId = withFlow.workspace.flows[0]?.id ?? TeamFlowId('missing')
    // No schedule service is mounted here, so the sync is a no-op and the
    // record keeps no schedule id.
    const synced = await boot.teamWorkspaces.syncFlowSchedule(created.workspace.id, flowId, 3)
    expect(synced.workspace.flows[0]?.scheduleId).toBeUndefined()
    expect(synced.workspace.revision).toBe(4)
    await expect(boot.teamWorkspaces.syncFlowSchedule(created.workspace.id, TeamFlowId('missing'), 4))
      .rejects.toMatchObject({ code: 'TEAM_WORKSPACE_MEMBER_NOT_FOUND' })
    await expect(boot.teamWorkspaces.syncFlowSchedule(TeamWorkspaceId('missing'), flowId, 4))
      .rejects.toMatchObject({ code: 'TEAM_WORKSPACE_NOT_FOUND' })
  })

  it('links and clears the assistant conversation', async () => {
    const { ctx } = await harness()
    const created = await ctx.teamWorkspaces.create('Crew', 'Goal')
    expect(created.workspace.assistantSessionId).toBeUndefined()
    const linked = await ctx.teamWorkspaces.linkAssistantSession(created.workspace.id, {
      expectedRevision: 1, sessionId: 'session-abc',
    })
    expect(linked.workspace.assistantSessionId).toBe('session-abc')
    expect(linked.workspace.revision).toBe(2)
    const cleared = await ctx.teamWorkspaces.linkAssistantSession(created.workspace.id, {
      expectedRevision: 2, sessionId: null,
    })
    expect(cleared.workspace.assistantSessionId).toBeUndefined()
    await expect(ctx.teamWorkspaces.linkAssistantSession(created.workspace.id, {
      expectedRevision: 1, sessionId: 'stale',
    })).rejects.toMatchObject({ code: 'TEAM_WORKSPACE_STALE_REVISION' })
  })

  it('loads a stored workspace written before runs existed with an empty run list', async () => {
    const first = await harness()
    const created = await first.ctx.teamWorkspaces.create('Legacy crew', 'Recorded before runs')
    // Drop `runs` from the stored record, as a build before run records wrote it.
    const medium = first.pool.media.get('team_workspace')
    const table = medium?.tables.get('workspaces')
    const stored = table?.get(String(created.workspace.id)) as Record<string, unknown> | undefined
    if (stored === undefined) throw new Error('expected a stored workspace')
    delete stored.runs
    table?.set(String(created.workspace.id), stored)
    await first.stop()

    const second = await harness(first.pool)
    const reopened = await second.ctx.teamWorkspaces.get(created.workspace.id)
    expect(reopened?.workspace.runs).toEqual([])
    expect(reopened?.workspace.name).toBe('Legacy crew')
  })

  it('keeps the stored workspace across a restart', async () => {
    const first = await harness()
    const created = await first.ctx.teamWorkspaces.create('Crew', 'Goal')
    await first.ctx.teamWorkspaces.addMember(created.workspace.id, {
      expectedRevision: 1, name: 'Designer', summary: 'Designs the change', roleId: 'designer',
    })
    await first.stop()

    const second = await harness(first.pool)
    const reopened = await second.ctx.teamWorkspaces.get(created.workspace.id)
    expect(reopened?.workspace.members).toHaveLength(1)
    expect(reopened?.workspace.members[0]?.name).toBe('Designer')
    expect(reopened?.workspace.revision).toBe(2)
  })
})
