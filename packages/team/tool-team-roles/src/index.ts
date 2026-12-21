/**
 * Model-facing team role catalog and Lead-only delegation to a role's derived
 * Agent preset. The catalog names what this deployment can run; delegation
 * starts one fresh teammate under `role-<id>` and binds it to a shared task.
 * @see [Agent team roles](../../../../docs/subsystems/agent-team.md#roles)
 * @module @deepseek-ai/dsh-tool-team-roles
 */

import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { HarnessError } from '@deepseek-ai/dsh-error'
import { SubagentError } from '@deepseek-ai/dsh-subagent'
import type { SubagentActivation } from '@deepseek-ai/dsh-subagent'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { TEAM_ROLE_NOT_FOUND, TeamRoleError } from '@deepseek-ai/dsh-team-roles'
import type { TeamRoleView } from '@deepseek-ai/dsh-team-roles'
import type { TeamTaskId, TeamTaskView } from '@deepseek-ai/dsh-agent-team'
import { defineTool, ToolArgsError, ToolContextUnavailableError } from '@deepseek-ai/dsh-tools'
import { AgentToolRegistry } from '@deepseek-ai/dsh-tools/pipeline'
import { brandString } from '@deepseek-ai/dsh-brand'

/** Cordis plugin name. */
export const name = 'tool-team-roles'
/** Services required by the role delegation tools. */
export const inject = ['agentTeams', 'agents', 'subagents', 'systemPrompt', 'teamRoles', 'tools']

/** Deployment choices for role delegation. */
export interface Config {
  /** `ctx.subagents` provider that starts role agents; defaults to `spawn`. */
  provider?: string
}

/** Loader schema for the role delegation tools. */
export const Config: z<Config> = z.object({
  provider: z.string().min(1).default('spawn'),
})

/** A role's derived preset is absent or cannot compose an agent. */
export const TEAM_ROLE_PRESET_UNAVAILABLE = 'TEAM_ROLE_PRESET_UNAVAILABLE'
/** A delegation supplied a model for a role that declares no model capability. */
export const TEAM_ROLE_MODEL_DENIED = 'TEAM_ROLE_MODEL_DENIED'

/** Names the Lead tool set adds beside the tree-wide role catalog. */
const LEAD_TOOL_NAMES: readonly string[] = ['list_team_roles', 'delegate_to_role']
/** Names every enabled tree member sees. */
const CATALOG_TOOL_NAMES: readonly string[] = ['list_team_roles']

/** One role in the model-facing catalog. */
const ROLE_ROW_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    id: { type: 'string', required: true },
    name: { type: 'string', required: true },
    description: { type: 'string', required: true },
    capabilities: {
      type: 'object',
      required: true,
      additionalProperties: false,
      properties: {
        filesystem: { type: 'string', required: true, enum: ['none', 'read', 'readwrite'] },
        bash: { type: 'boolean', required: true },
        web: { type: 'boolean', required: true },
        skills: { type: 'boolean', required: true },
        model: { type: 'string' },
      },
    },
    builtin: { type: 'boolean', required: true },
    order: { type: 'integer', required: true },
  },
} as const

const CATALOG_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    roles: { type: 'array', required: true, items: ROLE_ROW_SCHEMA },
  },
} as const

const DELEGATION_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    started: { type: 'boolean', required: true },
    role: { type: 'string', required: true },
    taskId: { type: 'string', required: true },
    name: { type: 'string' },
  },
} as const

/** The four role ids the shipped deployment seeds. */
const BUILT_IN_ROLE_IDS: ReadonlySet<string> = new Set(['requirements', 'designer', 'developer', 'tester'])

/** Recover the caller of a role tool; only an Agent-less direct batch lacks one. */
function callingAgent(agent: Agent | undefined, toolName: string): Agent {
  if (agent === undefined) throw new ToolContextUnavailableError(`${toolName} requires a calling Agent`)
  return agent
}

/** One-line task subject derived from the brief. */
function subjectOf(brief: string): string {
  const firstLine = brief.trim().split('\n')[0]?.trim() ?? ''
  if (firstLine.length === 0) throw new ToolArgsError(['brief must contain the delegated task text'])
  return firstLine.slice(0, 200)
}

/** Turn an activation or binding failure into an error that names the task outcome. */
function withTaskOutcome(error: unknown, taskId: TeamTaskId, outcome: string): Error {
  const reason = error instanceof Error ? error.message : String(error)
  const code = error instanceof HarnessError ? error.code : 'TEAM_ROLE_ACTIVATION_FAILED'
  return new TeamRoleError(`${reason}; team task '${taskId}' ${outcome}`, code, { cause: error })
}

/**
 * Register the role catalog and Lead-only delegation tools selected by each
 * caller's root Session mode. The catalog is visible to every member of an
 * enabled tree; delegation is visible only to its root. A root mode change
 * reaches every descendant, and a child that loses its live root loses both.
 * @param ctx - context carrying Team, role, subagent, tool, and prompt services.
 * @param config - the subagent provider that starts role agents.
 */
export function apply(ctx: Context, config: Config = {}): void {
  const providerName = config.provider ?? 'spawn'
  const isLead = (agent: Agent): boolean => {
    try {
      return ctx.subagents.rootOf(agent) === agent
    } catch (error: unknown) {
      if (error instanceof SubagentError && error.code === 'UNAUTHORIZED') return false
      throw error
    }
  }
  const toolNames = (agent: Agent): readonly string[] => {
    try {
      if (!ctx.agentTeams.isEnabled(agent)) return []
    } catch (error: unknown) {
      if (error instanceof SubagentError && error.code === 'UNAUTHORIZED') {
        // An independently resumed child has no active root to supply Team mode.
        return []
      }
      throw error
    }
    return isLead(agent) ? LEAD_TOOL_NAMES : CATALOG_TOOL_NAMES
  }
  const tools = new AgentToolRegistry()
  const refresh = (agent: Agent): void => { tools.set(agent, toolNames(agent)) }
  const refreshAll = (): void => { for (const agent of ctx.agents.list()) refresh(agent) }
  ctx.on('agent/created', ({ agent }) => { refresh(agent) })
  ctx.on('subagent/start', ({ id }) => {
    const child = ctx.agents.get(id)
    if (child !== undefined) refresh(child)
  })
  ctx.on('session/event', (_session, event) => { if (event.type === 'team/mode') refreshAll() }, { global: true })
  ctx.on('agent/disposed', refreshAll)
  const teamEnabled = (agent: Agent | undefined): boolean => agent !== undefined && toolNames(agent).length > 0

  const roleOf = async (roleId: string): Promise<TeamRoleView> => {
    const role = (await ctx.teamRoles.list()).find(candidate => candidate.id === roleId)
    if (role === undefined) {
      throw new TeamRoleError(
        `unknown team role '${roleId}'; list_team_roles returns the roles this deployment can run`,
        TEAM_ROLE_NOT_FOUND,
      )
    }
    return role
  }
  const assertPresetUsable = async (role: TeamRoleView): Promise<void> => {
    if (role.broken !== undefined) {
      throw new TeamRoleError(
        `team role '${role.id}' cannot start an agent: ${role.broken}`,
        TEAM_ROLE_PRESET_UNAVAILABLE,
      )
    }
    if (!await ctx.teamRoles.ready(role.presetId)) {
      throw new TeamRoleError(
        `team role '${role.id}' has no usable preset '${role.presetId}'`,
        TEAM_ROLE_PRESET_UNAVAILABLE,
      )
    }
  }
  const assertProviderUsable = (role: TeamRoleView): void => {
    const provider = ctx.subagents.getProvider(providerName)
    if (provider === undefined) {
      throw new TeamRoleError(
        `subagent provider '${providerName}' is not registered, so team role '${role.id}' cannot start`,
        TEAM_ROLE_PRESET_UNAVAILABLE,
      )
    }
    if (!provider.capabilities.agentPreset || provider.inheritsParentContext) {
      throw new TeamRoleError(
        `subagent provider '${providerName}' cannot start team role '${role.id}' under its own preset`,
        TEAM_ROLE_PRESET_UNAVAILABLE,
      )
    }
  }
  const modelOf = (role: TeamRoleView, requested: string | undefined): string | undefined => {
    if (requested !== undefined && role.capabilities.model === undefined) {
      throw new TeamRoleError(
        `team role '${role.id}' declares no model capability; delegate without 'model' or give the role a model`,
        TEAM_ROLE_MODEL_DENIED,
      )
    }
    return requested ?? role.capabilities.model
  }
  const assertReady = (caller: Agent, task: TeamTaskView): boolean => {
    const tasks = ctx.agentTeams.listTasks(caller)
    return task.blockedBy.every(id => tasks.find(candidate => candidate.id === id)?.status === 'completed')
  }
  const bind = async (caller: Agent, task: TeamTaskView, childId: SessionId, signal: AbortSignal):
  Promise<TeamTaskView> => await ctx.agentTeams.updateTask(caller, {
    taskId: task.id,
    expectedRevision: task.revision,
    action: 'reassign',
    owner: childId,
  }, signal)

  ctx.effect(() => tools.register(defineTool({
    name: 'list_team_roles',
    host: 'independent',
    description: 'List the team roles this deployment can run. Each row carries the role id, name, description, '
      + 'capability switches, whether it is built in, and its catalog order. Use the id with delegate_to_role.',
    parameters: {},
    output: {
      schema: CATALOG_OUTPUT_SCHEMA,
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    // The catalog reads the stored records without appending to any Session log.
    isConcurrencySafe: () => true,
    async execute(_args, exec) {
      const caller = callingAgent(exec.agent, 'list_team_roles')
      if (!teamEnabled(caller)) {
        throw new TeamRoleError('enable Agent Teams for this Session before listing team roles', 'TEAM_DISABLED')
      }
      const roles = await ctx.teamRoles.list()
      return {
        roles: roles.map((role, order) => ({
          id: role.id,
          name: role.name,
          description: role.description,
          capabilities: {
            filesystem: role.capabilities.filesystem,
            bash: role.capabilities.bash,
            web: role.capabilities.web,
            skills: role.capabilities.skills,
            ...role.capabilities.model === undefined ? {} : { model: role.capabilities.model },
          },
          builtin: BUILT_IN_ROLE_IDS.has(role.id),
          order,
        })),
      }
    },
  })), 'tool-team-roles.list_team_roles')

  ctx.effect(() => tools.register(defineTool({
    name: 'delegate_to_role',
    host: 'independent',
    description: 'Delegate one task to a named team role. Only the root Lead may call this. The role agent starts as '
      + 'a fresh single-level teammate under that role\'s preset: it cannot start agents of its own and cannot call '
      + 'ask_user_question. When it needs a user decision it reports the question to you, and you ask the user and '
      + 'then reply. Without task_id the call records a pending shared task and binds it to the new agent; with '
      + 'task_id it reassigns that task. A task whose blockers are not completed is recorded and starts no agent, '
      + 'so call again with its task_id after they complete. A failed start leaves the task pending and reports why.',
    parameters: {
      role: { type: 'string', required: true, description: 'Role id from list_team_roles.' },
      brief: {
        type: 'string',
        required: true,
        description: 'The complete, self-contained task for the role agent, including acceptance criteria and the files it may change.',
      },
      task_id: { type: 'string', description: 'Existing shared task to reassign instead of creating one.' },
      blocked_by: { type: 'array', items: { type: 'string' }, description: 'Task ids that must complete before a new task can start.' },
      write_scopes: {
        type: 'array',
        items: { type: 'string' },
        description: 'Advisory file or directory prefixes the new task writes, relative to the workspace root; no absolute paths or ".." segments.',
      },
      model: {
        type: 'string',
        description: 'Model id for this delegation. Allowed only when the role declares a model capability; it overrides the role\'s model for this agent.',
      },
    },
    output: {
      schema: DELEGATION_OUTPUT_SCHEMA,
      render: (_args, value) => [{
        type: 'text',
        text: value.started
          ? `started ${value.role} agent ${String(value.name)} for team task ${value.taskId}`
          : `recorded team task ${value.taskId} for ${value.role} without starting an agent`,
      }],
      presentationMeta: (_args, value) => ({
        kind: 'activation',
        role: value.role,
        taskId: value.taskId,
        ...value.name === undefined ? {} : { name: value.name },
      }),
    },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const caller = callingAgent(exec.agent, 'delegate_to_role')
      if (!teamEnabled(caller)) {
        throw new TeamRoleError('enable Agent Teams for this Session before delegating to a role', 'TEAM_DISABLED')
      }
      if (!isLead(caller)) {
        throw new TeamRoleError('only the root Lead can delegate to a team role', 'TEAM_LEAD_REQUIRED')
      }
      const role = await roleOf(args.role)
      await assertPresetUsable(role)
      assertProviderUsable(role)
      const model = modelOf(role, args.model)
      let task: TeamTaskView
      let outcome = 'remains pending'
      if (args.task_id === undefined) {
        task = await ctx.agentTeams.createTask(caller, {
          subject: subjectOf(args.brief),
          description: args.brief,
          ...args.blocked_by === undefined ? {} : { blockedBy: args.blocked_by.map(brandString<TeamTaskId>) },
          ...args.write_scopes === undefined ? {} : { writeScopes: args.write_scopes },
        }, exec.signal)
        if (!assertReady(caller, task)) {
          return { started: false as const, role: role.id, taskId: task.id }
        }
      } else {
        task = ctx.agentTeams.getTask(caller, brandString<TeamTaskId>(args.task_id))
        outcome = 'is unchanged'
        if (task.status === 'deleted') throw new TeamRoleError(`team task '${task.id}' is deleted`, 'TEAM_TASK_DELETED')
        if (task.status !== 'pending' && task.status !== 'in_progress') {
          throw new TeamRoleError(
            `team task '${task.id}' is ${task.status}; delegate requires a pending or in-progress task`,
            'TEAM_TASK_INVALID_TRANSITION',
          )
        }
        if (!assertReady(caller, task)) {
          throw new TeamRoleError(`team task '${task.id}' has unfinished dependencies`, 'TEAM_TASK_BLOCKED')
        }
      }
      let activation: SubagentActivation
      try {
        activation = await ctx.subagents.startActivation({
          provider: providerName,
          agentPreset: role.presetId,
          label: role.name,
          prompt: [{ type: 'text', text: args.brief }],
          parent: caller,
          signal: exec.signal,
          delivery: 'parent',
          ...model === undefined ? {} : { agentOptions: { model } },
        })
      } catch (error: unknown) {
        throw withTaskOutcome(error, task.id, outcome)
      }
      let bound: TeamTaskView
      try {
        bound = await bind(caller, task, activation.childId, exec.signal)
      } catch (error: unknown) {
        await activation.dispose().catch((disposeError: unknown) => {
          ctx.logger.warn('delegate_to_role: could not stop unbound agent %s: %s', activation.name, String(disposeError))
        })
        throw withTaskOutcome(error, task.id, `${outcome} by the agent that was stopped`)
      }
      return { started: true as const, name: activation.name, role: role.id, taskId: bound.id }
    },
    presentCall: args => ({ card: 'generic', title: `Delegate to ${args.role}`, rawInput: args }),
  })), 'tool-team-roles.delegate_to_role')

  ctx.tools.include(tools)
  // Agents created before this plugin loaded receive no creation event.
  refreshAll()
}
