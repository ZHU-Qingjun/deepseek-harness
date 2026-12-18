/**
 * Model-facing role delegation behavior: tree-wide catalog visibility, Lead-only
 * delegation, shared-task binding, capability gates, and the no-half-start
 * guarantees for an unknown role or a broken derived preset.
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { executeToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import { ToolStep } from '@deepseek-ai/dsh-tools/pipeline'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { ToolCallId } from '@deepseek-ai/dsh-llm'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { scopeOf } from '@deepseek-ai/dsh-scope'
import { brandString } from '@deepseek-ai/dsh-brand'
import { TeamTaskId } from '../../agent-team/src/index.ts'
import { TeamRoleId } from '../../team-roles/src/index.ts'
import { rowModules } from '../../team-roles/tests/harness.ts'
import * as leadPolicy from '../src/lead-policy.ts'
import { roleToolHarness, type RoleToolHarness } from './harness.ts'

const SIGNAL = new AbortController().signal
const ROLE_TOOLS = ['delegate_to_role', 'list_team_roles']
const booted: RoleToolHarness[] = []
let callNumber = 0

afterEach(async () => { for (const item of booted.splice(0)) await item.stop() })

async function setup(options: Parameters<typeof roleToolHarness>[0] = {}): Promise<RoleToolHarness> {
  const boot = await roleToolHarness(options)
  booted.push(boot)
  return boot
}

async function execute(
  ctx: RoleToolHarness['ctx'],
  agent: Agent | undefined,
  name: string,
  args: unknown,
) {
  return await executeToolFixture(ctx, {
    callId: brandString<ToolCallId>(`role-call-${++callNumber}`),
    name,
    arguments: args,
    signal: SIGNAL,
    ...agent === undefined ? {} : { agent, toolStep: ToolStep.capture(ctx.tools, agent) },
  })
}

function text(result: Awaited<ReturnType<typeof execute>>): string {
  return result.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('')
}

interface DelegationValue {
  readonly started: boolean
  readonly name?: string
  readonly role: string
  readonly taskId: string
}

function valueOf(result: Awaited<ReturnType<typeof execute>>): DelegationValue {
  const value = result.value
  if (typeof value !== 'object' || value === null || Array.isArray(value)
    || typeof value.role !== 'string' || typeof value.taskId !== 'string') {
    throw new Error('delegation result is not an object with a role and task id')
  }
  return {
    started: value.started === true,
    role: value.role,
    taskId: value.taskId,
    ...typeof value.name === 'string' ? { name: value.name } : {},
  }
}

async function assembly(ctx: RoleToolHarness['ctx'], agent: Agent) {
  const scope = scopeOf(agent.ctx)
  if (scope === undefined) throw new Error('expected Agent scope')
  return await ctx.systemPrompt.assemble({ scope, agent, toolStep: ToolStep.capture(ctx.tools, agent) })
}

async function roleTools(ctx: RoleToolHarness['ctx'], agent: Agent): Promise<string[]> {
  return (await assembly(ctx, agent)).tools.map(schema => schema.name).filter(name => ROLE_TOOLS.includes(name)).sort()
}

async function waitRunning(ctx: RoleToolHarness['ctx'], id: SessionId): Promise<Agent> {
  return await vi.waitFor(() => {
    const child = ctx.agents.get(id)
    expect(child?.status).toBe('running')
    return child!
  }, { timeout: 5_000 })
}

/** Start one continuable child of the Lead that stays running. */
async function spawnWorker(boot: RoleToolHarness): Promise<Agent> {
  const activation = await boot.ctx.subagents.startActivation({
    provider: 'spawn',
    label: 'worker',
    prompt: [{ type: 'text', text: 'stay running' }],
    parent: boot.lead,
    signal: SIGNAL,
    delivery: 'parent',
  })
  return await waitRunning(boot.ctx, activation.childId)
}

describe('dsh-tool-team-roles', () => {
  it('shows the catalog tree-wide and adds delegation only for the Lead', async () => {
    const boot = await setup()
    expect(await roleTools(boot.ctx, boot.lead)).toEqual(ROLE_TOOLS)
    const child = await spawnWorker(boot)
    expect(await roleTools(boot.ctx, child)).toEqual(['list_team_roles'])
    const listed = await execute(boot.ctx, child, 'list_team_roles', {})
    expect(JSON.parse(text(listed))).toMatchObject({
      roles: [
        { id: 'designer', builtin: true, order: 0 },
        { id: 'developer', builtin: true, order: 1 },
        { id: 'requirements', builtin: true, order: 2 },
        { id: 'tester', builtin: true, order: 3 },
      ],
    })
  })

  it('hides role tools while Team mode is off', async () => {
    const boot = await setup({ enabled: false })
    expect(await roleTools(boot.ctx, boot.lead)).toEqual([])
  })

  it('refuses delegation from a child agent', async () => {
    const boot = await setup()
    const child = await spawnWorker(boot)
    const result = await execute(boot.ctx, child, 'delegate_to_role', {
      role: 'developer',
      brief: 'Implement the task.',
    })
    expect(result).toMatchObject({ isError: true })
    expect(boot.ctx.agentTeams.listTasks(boot.lead)).toEqual([])
  })

  it('creates and binds a shared task to the started role agent', async () => {
    const boot = await setup()
    const result = await execute(boot.ctx, boot.lead, 'delegate_to_role', {
      role: 'developer',
      brief: 'Implement the approved design.',
    })
    const value = valueOf(result)
    expect(value).toMatchObject({ started: true, role: 'developer' })
    expect(value.name).toMatch(/^agent-\d+$/)
    const task = boot.ctx.agentTeams.getTask(boot.lead, TeamTaskId(value.taskId))
    expect(task).toMatchObject({ status: 'in_progress', ownerName: value.name, revision: 2 })
    const child = await waitRunning(boot.ctx, task.ownerId as SessionId)
    expect(boot.ctx.agentPresets.composedPreset(child.ctx)).toBe('role-developer')
    expect(result).toMatchObject({ meta: { kind: 'activation', role: 'developer', taskId: value.taskId } })
  })

  it('reassigns an existing task instead of creating another', async () => {
    const boot = await setup()
    const existing = await boot.ctx.agentTeams.createTask(boot.lead, {
      subject: 'Implement the approved design.',
      description: 'Complete the implementation and run its checks.',
    })
    const result = await execute(boot.ctx, boot.lead, 'delegate_to_role', {
      role: 'developer',
      brief: 'Implement the approved design.',
      task_id: existing.id,
    })
    const value = valueOf(result)
    expect(value).toMatchObject({ started: true, taskId: existing.id })
    expect(boot.ctx.agentTeams.listTasks(boot.lead)).toHaveLength(1)
    expect(boot.ctx.agentTeams.getTask(boot.lead, existing.id)).toMatchObject({
      status: 'in_progress',
      ownerName: value.name,
      revision: existing.revision + 1,
    })
  })

  it('records a blocked task and starts no agent', async () => {
    const boot = await setup()
    const blocker = await boot.ctx.agentTeams.createTask(boot.lead, {
      subject: 'Design first.',
      description: 'The design must complete before implementation.',
    })
    const result = await execute(boot.ctx, boot.lead, 'delegate_to_role', {
      role: 'developer',
      brief: 'Implement the approved design.',
      blocked_by: [blocker.id],
    })
    expect(valueOf(result)).toMatchObject({ started: false, role: 'developer' })
    expect(boot.ctx.agentTeams.listTasks(boot.lead)).toHaveLength(2)
    expect(boot.ctx.agents.list()).toEqual([boot.lead])
  })

  it('allows a model for a role that declares one and passes it to the child', async () => {
    const boot = await setup()
    const developer = (await boot.ctx.teamRoles.list()).find(role => role.id === 'developer')!
    await boot.ctx.teamRoles.update(TeamRoleId('developer'), {
      expectedRevision: developer.revision,
      capabilities: { ...developer.capabilities, model: 'role-default' },
    })
    const result = await execute(boot.ctx, boot.lead, 'delegate_to_role', {
      role: 'developer',
      brief: 'Implement the approved design.',
      model: 'role-chosen',
    })
    const value = valueOf(result)
    const task = boot.ctx.agentTeams.getTask(boot.lead, TeamTaskId(value.taskId))
    const child = await waitRunning(boot.ctx, task.ownerId as SessionId)
    expect(child.model.current()).toMatchObject({ provider: 'mock', model: 'role-chosen' })
  })

  it('rejects a model for a role that declares none', async () => {
    const boot = await setup()
    const result = await execute(boot.ctx, boot.lead, 'delegate_to_role', {
      role: 'requirements',
      brief: 'Scope the request.',
      model: 'role-chosen',
    })
    expect(result).toMatchObject({ isError: true, error: { info: { code: 'TEAM_ROLE_MODEL_DENIED' } } })
    expect(boot.ctx.agentTeams.listTasks(boot.lead)).toEqual([])
  })

  it('starts nothing for an unknown role', async () => {
    const boot = await setup()
    const result = await execute(boot.ctx, boot.lead, 'delegate_to_role', {
      role: 'architect',
      brief: 'Design the change.',
    })
    expect(result).toMatchObject({ isError: true, error: { info: { code: 'TEAM_ROLE_NOT_FOUND' } } })
    expect(boot.ctx.agentTeams.listTasks(boot.lead)).toEqual([])
    expect(boot.ctx.agents.list()).toEqual([boot.lead])
  })

  it('starts nothing when the role preset is broken', async () => {
    const boot = await setup({ rows: rowModules('@deepseek-ai/dsh-tool-fs') })
    const result = await execute(boot.ctx, boot.lead, 'delegate_to_role', {
      role: 'developer',
      brief: 'Implement the approved design.',
    })
    expect(result).toMatchObject({ isError: true, error: { info: { code: 'TEAM_ROLE_PRESET_UNAVAILABLE' } } })
    expect(boot.ctx.agentTeams.listTasks(boot.lead)).toEqual([])
    expect(boot.ctx.agents.list()).toEqual([boot.lead])
  })

  it('registers the fixed Lead guidance after the Team policy', async () => {
    const boot = await setup()
    await boot.ctx.plugin(leadPolicy)
    const sections = (await assembly(boot.ctx, boot.lead)).sections
    const policy = sections.find(section => section.name === 'team:lead-policy')
    expect(policy?.text).toContain('list_team_roles')
    expect(policy?.text).toContain('waiting-input')
    expect(boot.ctx.systemPrompt.getSectionOrder('TEAM_LEAD_POLICY'))
      .toBeGreaterThan(boot.ctx.systemPrompt.getSectionOrder('TEAM_POLICY'))
  })
})
