/**
 * REAL-composition proof for the built-in roles: the four seeds compile to
 * presets that mount through the real preset registry over the real plugin
 * modules, so a row whose required Config is missing surfaces as `broken`
 * rather than passing against a fixture.
 */

import { afterEach, describe, expect, it } from 'vitest'
import * as AgentInstructions from '@deepseek-ai/dsh-agent-instructions'
import CompactionBasic from '@deepseek-ai/dsh-compaction-basic'
import ToolResultPruner from '@deepseek-ai/dsh-compaction-tool-result-pruner'
import * as Persona from '@deepseek-ai/dsh-persona'
import * as SkillFilesystem from '@deepseek-ai/dsh-skill-filesystem'
import * as ToolBash from '@deepseek-ai/dsh-tool-bash'
import * as ToolFs from '@deepseek-ai/dsh-tool-fs'
import * as ToolFsSearch from '@deepseek-ai/dsh-tool-fs-search'
import * as ToolPwsh from '@deepseek-ai/dsh-tool-pwsh'
import * as ToolSkill from '@deepseek-ai/dsh-tool-skill'
import * as ToolSubagentControl from '@deepseek-ai/dsh-tool-subagent-control'
import * as ToolTodo from '@deepseek-ai/dsh-tool-todo'
import * as ToolWeb from '@deepseek-ai/dsh-tool-web'
import * as TimeContext from '@deepseek-ai/dsh-time-context'
import { harness, type Harness } from './harness.ts'

/** Every module name the compiler emits, served by the real plugin. */
const REAL_ROWS: ReadonlyMap<string, unknown> = new Map<string, unknown>([
  ['@deepseek-ai/dsh-persona', Persona],
  ['@deepseek-ai/dsh-agent-instructions', AgentInstructions],
  ['@deepseek-ai/dsh-time-context', TimeContext],
  ['@deepseek-ai/dsh-compaction-basic', CompactionBasic],
  ['@deepseek-ai/dsh-compaction-tool-result-pruner', ToolResultPruner],
  ['@deepseek-ai/dsh-tool-todo', ToolTodo],
  ['@deepseek-ai/dsh-tool-subagent-control', ToolSubagentControl],
  ['@deepseek-ai/dsh-tool-fs', ToolFs],
  ['@deepseek-ai/dsh-tool-fs-search', ToolFsSearch],
  ['@deepseek-ai/dsh-tool-bash', ToolBash],
  ['@deepseek-ai/dsh-tool-pwsh', ToolPwsh],
  ['@deepseek-ai/dsh-tool-web', ToolWeb],
  ['@deepseek-ai/dsh-skill-filesystem', SkillFilesystem],
  ['@deepseek-ai/dsh-tool-skill', ToolSkill],
])

const ROLES: readonly string[] = ['requirements', 'designer', 'developer', 'tester']

let started: Harness | undefined

afterEach(async () => {
  await started?.stop()
  started = undefined
})

describe('role presets in a real composition', () => {
  it('mounts every built-in role through the real plugin modules without a broken preset', async () => {
    started = await harness({
      rows: new Map(REAL_ROWS),
      // Services the role rows inject but that this composition does not run; each
      // stub only satisfies the injection so the row activates and its Config is checked.
      prepare: async (ctx) => {
        ctx.provide('fs', {
          resolve: async () => ({}),
          processPath: () => process.cwd(),
          processPathFromHostPath: (path: string) => path,
          writeBytes: async () => ({}),
        } as never)
        ctx.provide('workingDirectory', { ensure: async () => process.cwd() } as never)
        ctx.provide('skills', { registerProvider: () => () => {} } as never)
        for (const name of ['shell', 'shellEnv', 'subprocess', 'web', 'tokenMeter', 'subagents'] as const) {
          ctx.provide(name, {} as never)
        }
      },
    })

    const roster = await started.ctx.teamRoles.list()
    expect(roster.map(role => role.id).sort()).toEqual([...ROLES].sort())
    expect(roster.filter(role => role.broken !== undefined)).toEqual([])

    const presets = await started.ctx.agentPresets.list()
    for (const role of ROLES) {
      expect(presets.find(preset => preset.id === `role-${role}`)?.broken).toBeUndefined()
    }
  })
})
