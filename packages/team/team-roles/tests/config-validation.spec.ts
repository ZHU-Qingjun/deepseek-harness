/**
 * Every row the compiler emits carries the configuration its plugin requires.
 * Each case feeds the compiled row to the plugin's own Config schema, so a
 * required field the shipped standard preset supplies cannot go missing here.
 */

import { describe, expect, it } from 'vitest'
import * as AgentInstructions from '@deepseek-ai/dsh-agent-instructions'
import CompactionBasic from '@deepseek-ai/dsh-compaction-basic'
import ToolResultPruner from '@deepseek-ai/dsh-compaction-tool-result-pruner'
import * as Persona from '@deepseek-ai/dsh-persona'
import * as ToolFs from '@deepseek-ai/dsh-tool-fs'
import * as ToolFsSearch from '@deepseek-ai/dsh-tool-fs-search'
import * as ToolBash from '@deepseek-ai/dsh-tool-bash'
import * as ToolPwsh from '@deepseek-ai/dsh-tool-pwsh'
import * as ToolSkill from '@deepseek-ai/dsh-tool-skill'
import * as ToolSubagentControl from '@deepseek-ai/dsh-tool-subagent-control'
import * as ToolTodo from '@deepseek-ai/dsh-tool-todo'
import * as ToolWeb from '@deepseek-ai/dsh-tool-web'
import * as SkillFilesystem from '@deepseek-ai/dsh-skill-filesystem'
import * as TimeContext from '@deepseek-ai/dsh-time-context'
import { compileRolePreset } from '../src/compiler.ts'
import { seedRole } from '../src/defaults.ts'
import { TeamRoleId } from '../src/index.ts'
import type { TeamRoleRecord } from '../src/types.ts'

/** One compiled row, group children included. */
interface CompiledRow {
  readonly id: string
  readonly name: string
  readonly config?: unknown
  readonly group?: boolean
}

/** The Config schema of one plugin, invoked the way the Loader invokes it. */
type Validator = (config: unknown) => unknown

const validators: ReadonlyMap<string, Validator> = new Map<string, Validator>([
  ['@deepseek-ai/dsh-persona', config => Persona.Config(config as Persona.Config)],
  ['@deepseek-ai/dsh-agent-instructions', config => AgentInstructions.Config(config as AgentInstructions.Config)],
  ['@deepseek-ai/dsh-time-context', config => TimeContext.Config(config as TimeContext.Config)],
  ['@deepseek-ai/dsh-compaction-basic', config => CompactionBasic.Config(config as Parameters<typeof CompactionBasic.Config>[0])],
  ['@deepseek-ai/dsh-compaction-tool-result-pruner', config => ToolResultPruner.Config(config as Parameters<typeof ToolResultPruner.Config>[0])],
  ['@deepseek-ai/dsh-tool-todo', config => ToolTodo.Config(config as ToolTodo.Config)],
  ['@deepseek-ai/dsh-tool-subagent-control', config => ToolSubagentControl.Config(config as ToolSubagentControl.Config)],
  ['@deepseek-ai/dsh-tool-fs', config => ToolFs.Config(config as ToolFs.Config)],
  ['@deepseek-ai/dsh-tool-fs-search', config => ToolFsSearch.Config(config as ToolFsSearch.Config)],
  ['@deepseek-ai/dsh-tool-bash', config => ToolBash.Config(config as ToolBash.Config)],
  ['@deepseek-ai/dsh-tool-pwsh', config => ToolPwsh.Config(config as ToolPwsh.Config)],
  ['@deepseek-ai/dsh-tool-web', config => ToolWeb.Config(config as ToolWeb.Config)],
  ['@deepseek-ai/dsh-skill-filesystem', config => SkillFilesystem.Config(config as SkillFilesystem.Config)],
  ['@deepseek-ai/dsh-tool-skill', config => ToolSkill.Config(config as ToolSkill.Config)],
])

/** Every plugin a compiled role can name; a group row names `cordis:group` instead. */
const COMPILED_NAMES: readonly string[] = [...validators.keys()]

const ROLES: readonly string[] = ['requirements', 'designer', 'developer', 'tester']

/**
 * Flatten a compiled preset into the rows whose configuration a plugin validates.
 * @param role - built-in role id to compile.
 * @returns the preset's rows with group children spliced after their group.
 */
function rowsOf(role: string): CompiledRow[] {
  const record = seedRole(TeamRoleId(role)) as TeamRoleRecord
  const rows = compileRolePreset(record).plugins as unknown as CompiledRow[]
  return rows.flatMap((row) => {
    if (row.group !== true) return [row]
    const children = row.config as CompiledRow[]
    return [row, ...children]
  })
}

describe('compiled role rows validate against their plugin Config', () => {
  it.each(ROLES)('%s compiles only rows this test validates', (role) => {
    const names = rowsOf(role).map(row => row.name)
    expect(names.filter(name => name !== 'cordis:group').sort()).toEqual([...COMPILED_NAMES].sort())
  })

  it.each(ROLES)('%s passes every row through its plugin schema', (role) => {
    for (const row of rowsOf(role)) {
      if (row.group === true) continue
      const validate = validators.get(row.name)
      expect(validate, `no Config validator for ${row.name}`).toBeDefined()
      expect(() => validate?.(row.config), `${row.id} (${row.name})`).not.toThrow()
    }
  })

  it('keeps the required values the shipped standard preset passes', () => {
    const row = (id: string) => rowsOf('developer').find(candidate => candidate.id === id)
    expect(row('agent-instructions')?.config).toEqual({ maxBytes: 65536 })
    expect(row('tool-fs-search')?.config).toEqual({ sampleOverCapGlobResults: false })
    expect(row('tool-todo')?.config).toEqual({ allowParallelInProgress: true })
  })

  it('rejects a row whose required value is removed', () => {
    expect(() => ToolTodo.Config({} as ToolTodo.Config)).toThrow()
    expect(() => ToolFsSearch.Config({} as ToolFsSearch.Config)).toThrow()
    expect(() => AgentInstructions.Config({} as AgentInstructions.Config)).toThrow()
  })
})
