/** The compiler's row table: one case per capability switch. */

import { describe, expect, it } from 'vitest'
import { compileRolePreset, roleIdOfPreset, rolePresetId } from '../src/compiler.ts'
import { seedRole } from '../src/defaults.ts'
import { TeamRoleId } from '../src/index.ts'
import type { TeamRoleCapabilities, TeamRoleRecord } from '../src/types.ts'

const DEVELOPER = TeamRoleId('developer')

const role = (capabilities: TeamRoleCapabilities): TeamRoleRecord => ({
  id: DEVELOPER,
  revision: 3,
  name: 'Developer',
  description: 'Implements the accepted design.',
  instructions: 'Implement the accepted design.',
  capabilities,
})

const rowIds = (capabilities: TeamRoleCapabilities): string[] =>
  compileRolePreset(role(capabilities)).plugins.map(row => row.id as string)

describe('role preset compilation', () => {
  it('names the preset after the role and keeps it out of the session roster', () => {
    const preset = compileRolePreset(role({ filesystem: 'readwrite', bash: true, web: true, skills: true }))
    expect(preset.id).toBe('role-developer')
    expect(preset.name).toBe('Developer')
    expect(preset.description).toBe('Implements the accepted design.')
    expect(preset.internal).toBe(true)
    expect(rolePresetId(role({ filesystem: 'none', bash: false, web: false, skills: false }))).toBe('role-developer')
  })

  it('carries the role instructions as the persona prefix', () => {
    const [persona] = compileRolePreset(role({ filesystem: 'none', bash: false, web: false, skills: false })).plugins
    expect(persona).toEqual({ id: 'persona', name: '@deepseek-ai/dsh-persona', config: { prefix: 'Implement the accepted design.' } })
  })

  it('keeps the shared base rows ahead of the capability rows', () => {
    expect(rowIds({ filesystem: 'none', bash: false, web: false, skills: false })).toEqual([
      'persona', 'agent-instructions', 'time-context', 'compaction', 'tool-todo', 'tool-subagent-control',
      'tool-fs', 'tool-fs-search', 'tool-bash', 'tool-pwsh',
    ])
  })

  it('isolates compaction from the surrounding composition', () => {
    const compaction = compileRolePreset(role({ filesystem: 'none', bash: false, web: false, skills: false }))
      .plugins.find(row => row.id === 'compaction')
    expect(compaction).toMatchObject({
      name: 'cordis:group',
      group: true,
      isolate: { compaction: true, toolResultPruner: true },
    })
    expect((compaction?.config as { id: string }[]).map(row => row.id)).toEqual(['compaction-basic', 'tool-result-pruner'])
  })

  it('closes write and edit for a read-only role and removes filesystem rows entirely for none', () => {
    const readOnly = compileRolePreset(role({ filesystem: 'read', bash: false, web: false, skills: false })).plugins
    const readFs = readOnly.find(row => row.id === 'tool-fs')
    expect(readFs).toMatchObject({ config: { write: false, edit: false } })
    expect(readFs?.disabled).toBeUndefined()
    expect(readOnly.find(row => row.id === 'tool-fs-search')?.disabled).toBeUndefined()

    const none = compileRolePreset(role({ filesystem: 'none', bash: false, web: false, skills: false })).plugins
    expect(none.find(row => row.id === 'tool-fs')).toMatchObject({ config: { write: false, edit: false }, disabled: true })
    expect(none.find(row => row.id === 'tool-fs-search')?.disabled).toBe(true)

    const readWrite = compileRolePreset(role({ filesystem: 'readwrite', bash: false, web: false, skills: false })).plugins
    expect(readWrite.find(row => row.id === 'tool-fs')).toEqual({ id: 'tool-fs', name: '@deepseek-ai/dsh-tool-fs' })
  })

  it('selects one shell tool per platform and disables both without the capability', () => {
    const shell = compileRolePreset(role({ filesystem: 'none', bash: true, web: false, skills: false })).plugins
    expect(shell.find(row => row.id === 'tool-bash')?.disabled).toEqual({ __jsExpr: "process.platform === 'win32'" })
    expect(shell.find(row => row.id === 'tool-pwsh')?.disabled).toEqual({ __jsExpr: "process.platform !== 'win32'" })

    const noShell = compileRolePreset(role({ filesystem: 'none', bash: false, web: false, skills: false })).plugins
    expect(noShell.find(row => row.id === 'tool-bash')?.disabled).toBe(true)
    expect(noShell.find(row => row.id === 'tool-pwsh')?.disabled).toBe(true)
  })

  it('adds web and skill rows only for a role that declares them', () => {
    const without = rowIds({ filesystem: 'none', bash: false, web: false, skills: false })
    expect(without).not.toContain('tool-web')
    expect(without).not.toContain('skill-filesystem')
    expect(without).not.toContain('tool-skill')

    const withFeatures = rowIds({ filesystem: 'none', bash: false, web: true, skills: true })
    expect(withFeatures.slice(-3)).toEqual(['tool-web', 'skill-filesystem', 'tool-skill'])
  })

  it('generates no row for the role model, which selects a model instead of composing a plugin', () => {
    const plugins = compileRolePreset(role({ filesystem: 'none', bash: false, web: false, skills: false, model: 'deepseek-v4' })).plugins
    expect(plugins.map(row => row.id)).toEqual(rowIds({ filesystem: 'none', bash: false, web: false, skills: false }))
    expect(JSON.stringify(plugins)).not.toContain('deepseek-v4')
  })

  it('is pure: the same record compiles to an equal row list', () => {
    const capabilities: TeamRoleCapabilities = { filesystem: 'read', bash: true, web: true, skills: true }
    expect(compileRolePreset(role(capabilities))).toEqual(compileRolePreset(role(capabilities)))
  })
})

describe('derived preset ids', () => {
  it('recovers the role id from a derived preset id', () => {
    expect(roleIdOfPreset('role-requirements')).toBe('requirements')
    expect(roleIdOfPreset('role-')).toBeUndefined()
    expect(roleIdOfPreset('standard')).toBeUndefined()
  })
})

describe('built-in roles', () => {
  it('ships four seeds that each compile to a usable preset', () => {
    expect(['requirements', 'designer', 'developer', 'tester'].map(id => seedRole(TeamRoleId(id))?.name)).toEqual([
      'Requirements analyst', 'Solution designer', 'Developer', 'Tester',
    ])
    for (const seed of [TeamRoleId('requirements'), TeamRoleId('designer'), TeamRoleId('developer'), TeamRoleId('tester')]) {
      const compiled = compileRolePreset(seedRole(seed) as TeamRoleRecord)
      expect(compiled.id).toBe(`role-${seed}`)
      expect(compiled.plugins.length).toBeGreaterThan(0)
    }
    expect(seedRole(TeamRoleId('missing'))).toBeUndefined()
  })

  it('gives only the implementing roles write access and a shell', () => {
    const capabilities = ['requirements', 'designer', 'developer', 'tester']
      .map(id => seedRole(TeamRoleId(id))?.capabilities)
    expect(capabilities).toEqual([
      { filesystem: 'read', bash: false, web: true, skills: true },
      { filesystem: 'read', bash: false, web: true, skills: true },
      { filesystem: 'readwrite', bash: true, web: true, skills: true },
      { filesystem: 'readwrite', bash: true, web: true, skills: true },
    ])
  })
})
