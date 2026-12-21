/**
 * Composition for the team role tool tests: the team-roles harness (real
 * preset registry, Loader stand-ins for compiled rows, durable role records)
 * extended with persistence, a subagent tree, the Team board, and the role
 * tools. Role agents start as real in-process children under their derived
 * preset.
 */

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { SessionId } from '@deepseek-ai/dsh-session'
import * as JsonlSessionPersistence from '@deepseek-ai/dsh-session-persistence-jsonl'
import SessionQueryEngine from '@deepseek-ai/dsh-session-query'
import SubagentService from '@deepseek-ai/dsh-subagent'
import * as SubagentSpawn from '@deepseek-ai/dsh-subagent-spawn-in-process'
import TeamService from '../../agent-team/src/index.ts'
import * as toolTeamRoles from '../src/index.ts'
import { harness, rowModules, type Harness } from '../../team-roles/tests/harness.ts'
import { mountWorkingDirectoryFixture } from '../../../subagent/subagent/tests/working-directory-fixture.ts'
import { MockAdapter } from '../../../core/agent-loop/tests/mock-adapter.ts'

/** Session query implementation whose search faces are outside these tests. */
class TestSessionQuery extends SessionQueryEngine {
  override searchSessions(): Promise<never> {
    return Promise.reject(new Error('session search is not configured in this test'))
  }

  override searchEvents(): Promise<never> {
    return Promise.reject(new Error('event search is not configured in this test'))
  }
}

/** One booted composition. */
export interface RoleToolHarness extends Harness {
  /** The Lead Agent, created before Team mode is enabled. */
  readonly lead: Agent
  /** Temporary session-persistence root. */
  readonly root: string
  /** Mock model adapter serving the Lead and every role child. */
  readonly adapter: MockAdapter
}

/** Boot options. */
export interface RoleToolHarnessOptions {
  /** Loader import table for the compiled role rows. */
  readonly rows?: Map<string, unknown>
  /** Whether the Lead's Session starts with Team mode enabled. */
  readonly enabled?: boolean
  /** Model script consumed by the Lead and its children. */
  readonly script?: ConstructorParameters<typeof MockAdapter>[0]
}

/**
 * Boot the role tool composition.
 * @param options - row table, Team mode, and the mock model script.
 * @returns the booted context, its Lead, and its cleanup handle.
 */
export async function roleToolHarness(options: RoleToolHarnessOptions = {}): Promise<RoleToolHarness> {
  const root = mkdtempSync(join(tmpdir(), 'dsh-tool-team-roles-'))
  const boot = await harness({
    rows: options.rows ?? rowModules(),
    prepare: async (ctx: Context) => {
      await mountWorkingDirectoryFixture(ctx)
      await ctx.plugin(JsonlSessionPersistence, { root })
      await ctx.plugin(TestSessionQuery)
      await ctx.plugin(SubagentService)
      await ctx.plugin(SubagentSpawn, { providerName: 'spawn' })
      await ctx.plugin(TeamService)
    },
  })
  const { ctx } = boot
  const adapter = new MockAdapter(options.script ?? ['hang'])
  ctx.llm.registerAdapter(['mock'], adapter)
  await ctx.plugin(toolTeamRoles)
  const lead = await ctx.agentLoop.create(brandString<SessionId>('tool-team-roles-lead'), {
    provider: 'mock',
    model: 'mock',
  })
  if (options.enabled !== false) await ctx.agentTeams.setEnabled(lead, true)
  return {
    ...boot,
    lead,
    root,
    adapter,
    stop: async () => {
      await boot.stop()
      rmSync(root, { recursive: true, force: true })
    },
  }
}
