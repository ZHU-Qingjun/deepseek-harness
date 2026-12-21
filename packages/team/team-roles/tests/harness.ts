/**
 * Composition for the team role tests: the real preset registry over a real
 * Loader, a real Agent registry and loop for Agents that join a role preset,
 * and an in-memory storage medium that survives a simulated restart.
 *
 * The Loader import table serves the compiler's row names, so a role preset
 * mounts without the whole deployment: `persona` registers its instructions as
 * a scoped prompt section, and the remaining rows activate as empty plugins.
 * Omitting a name from the table makes that row fail to import.
 */

import { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import Group from '@deepseek-ai/cordis-plugin-group'
import LlmRuntime from '@deepseek-ai/dsh-llm'
import SessionStore from '@deepseek-ai/dsh-session-store'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import AgentPresets from '@deepseek-ai/dsh-agent-preset-registry'
import Storage from '@deepseek-ai/dsh-storage'
import { DomainFacility } from '@deepseek-ai/dsh-storage-domain'
import TeamRoles from '../src/index.ts'
import { MemoryMediaPool, MemoryStorageBackend } from '../../../storage/storage-domain/tests/helpers/memory-backend.ts'

/** Row module name of the persona row's stand-in. */
const PERSONA_ROW = '@deepseek-ai/dsh-persona'

/** Row names the compiler emits, each served by a stand-in module. */
const ROW_NAMES: readonly string[] = [
  PERSONA_ROW,
  '@deepseek-ai/dsh-agent-instructions',
  '@deepseek-ai/dsh-time-context',
  '@deepseek-ai/dsh-compaction-basic',
  '@deepseek-ai/dsh-compaction-tool-result-pruner',
  '@deepseek-ai/dsh-tool-todo',
  '@deepseek-ai/dsh-tool-subagent-control',
  '@deepseek-ai/dsh-tool-fs',
  '@deepseek-ai/dsh-tool-fs-search',
  '@deepseek-ai/dsh-tool-bash',
  '@deepseek-ai/dsh-tool-pwsh',
  '@deepseek-ai/dsh-tool-web',
  '@deepseek-ai/dsh-skill-filesystem',
  '@deepseek-ai/dsh-tool-skill',
]

/** An empty row: importing it and activating it always succeeds. */
const emptyRow = { name: 'row-fixture', apply(): void {} }

/** The persona row's stand-in: its configured prefix becomes a scoped prompt section. */
const personaRow = {
  name: 'row-fixture',
  inject: ['systemPrompt'],
  apply(ctx: Context, config: { prefix: string }): void {
    ctx.systemPrompt.section({ name: 'fixture:persona', order: 10, text: config.prefix, interpolate: false })
  },
}

/**
 * Loader import table for the compiled rows.
 * @param omit - a row name to leave out, so its preset cannot mount.
 * @returns specifier → module namespace.
 */
export function rowModules(omit?: string): Map<string, unknown> {
  const modules = new Map<string, unknown>()
  for (const name of ROW_NAMES) {
    if (name === omit) continue
    modules.set(name, name === PERSONA_ROW ? personaRow : emptyRow)
  }
  return modules
}

/** One booted composition. */
export interface Harness {
  readonly ctx: Context
  readonly pool: MemoryMediaPool
  /** Dispose the composition, so a later boot over the same pool simulates a restart. */
  stop(): Promise<void>
}

/** Boot options. */
export interface HarnessOptions {
  /** Medium pool to reopen, so a boot sees the records a previous boot stored. */
  pool?: MemoryMediaPool
  /** Loader import table for the compiled rows. */
  rows?: Map<string, unknown>
  /** Run after the preset registry exists and before team roles load. */
  prepare?: (ctx: Context) => Promise<void>
}

/**
 * Boot the role composition.
 * @param options - a medium pool to reopen, a row table to substitute, and work to run before team roles load.
 * @returns the booted context and its medium pool.
 */
export async function harness(options: HarnessOptions = {}): Promise<Harness> {
  const pool = options.pool ?? new MemoryMediaPool()
  const ctx = new Context()
  ctx.baseUrl = new URL('./fixtures/', import.meta.url).href
  await ctx.plugin(Loader)
  ctx.loader.builtins.group = Group
  const modules = options.rows ?? rowModules()
  // Node exposes no way to construct a ModuleLoader, and the Loader only calls `import`.
  ctx.loader.internal = {
    version: 'v2',
    import(specifier: string) {
      const found = modules.get(specifier)
      if (found === undefined) return Promise.reject(new Error(`unexpected Loader import: ${specifier}`))
      return Promise.resolve(found)
    },
  } as never

  await ctx.plugin(LlmRuntime)
  await ctx.plugin(SessionStore)
  await ctx.plugin(PersistedSessionDataService)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt, { personaPrefix: '' })
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeToolRegistry)
  await ctx.plugin(AgentRegistry)
  await ctx.plugin(AgentLoop, {})
  await ctx.plugin(AgentPresets, { default: 'standard' })
  await ctx.plugin(Storage)
  ctx.storage.backend.register('memory', new MemoryStorageBackend(pool))
  const facility = new DomainFacility(ctx, { backend: 'memory', routes: {} })
  ctx.storage.mount('domain', facility)
  ctx.provide('storageDomain', facility)
  await options.prepare?.(ctx)
  await ctx.plugin(TeamRoles)
  return { ctx, pool, stop: async () => { await ctx.fiber.dispose() } }
}

/**
 * Create one live Agent bound to a preset revision.
 * @param ctx - booted composition.
 * @param id - Session id for the new Agent.
 * @param presetId - preset the Agent joins.
 * @returns the created Agent.
 */
export async function agentOn(ctx: Context, id: string, presetId: string) {
  const handle = await ctx.agents.create({
    sessionId: brandString<SessionId>(id),
    setup: async (agentCtx: Context) => { await ctx.agentPresets.mount(agentCtx, presetId) },
  })
  return handle.agent
}
