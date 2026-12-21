/**
 * Compile one role record into the `role-<id>` preset. The function is pure:
 * the same record yields the same row list, so a caller can compare revisions
 * before remounting a preset.
 * @module @deepseek-ai/dsh-team-roles/src/compiler
 */

import type { JsExpr } from '@deepseek-ai/cordis-plugin-loader'
import type { PresetDefinition } from '@deepseek-ai/dsh-agent-preset-registry'
import type { TeamRoleRecord } from './types.ts'

/**
 * Preset id a role's derived preset carries.
 * @param role - the role record to name.
 * @returns the derived preset id, `role-<id>`.
 */
export function rolePresetId(role: TeamRoleRecord): string {
  return `role-${role.id}`
}

/**
 * Recover the role id from a derived preset id.
 * @param presetId - a preset id, such as `role-developer`.
 * @returns the role id, or undefined when the id is not a derived role preset.
 */
export function roleIdOfPreset(presetId: string): string | undefined {
  const prefix = 'role-'
  return presetId.startsWith(prefix) && presetId.length > prefix.length ? presetId.slice(prefix.length) : undefined
}

/**
 * One generated row. The Loader accepts `isolate` on a group row, while the
 * entry type that `PresetDefinition.plugins` uses declares only identity,
 * config, group, and disabled, so this row type carries the extra option.
 */
interface RolePresetRow {
  readonly id: string
  readonly name: string
  readonly config?: unknown
  readonly group?: boolean
  readonly isolate?: Readonly<Record<string, true>>
  readonly disabled?: boolean | JsExpr
}

/** Disable a row only on Windows, where the platform selects the shell tool. */
const WINDOWS_ONLY: JsExpr = { __jsExpr: "process.platform !== 'win32'" }

/** Disable a row only off Windows. */
const POSIX_ONLY: JsExpr = { __jsExpr: "process.platform === 'win32'" }

/**
 * Values the reference presets pass to rows whose Config has required fields,
 * copied from `packages/bundle/web-app/presets/standard.patch.yml` so a role
 * agent reads instructions, samples over-cap glob results, and tracks parallel
 * todos exactly as the shipped standard agent does.
 */
const AGENT_INSTRUCTIONS_MAX_BYTES = 65536
const FS_SEARCH_SAMPLE_OVER_CAP_RESULTS = false
const TODO_ALLOW_PARALLEL_IN_PROGRESS = true

/**
 * Compile a role into its preset.
 *
 * The base rows give every role agent the same context: the role instructions
 * as the persona prefix, repository instructions, time context, compaction,
 * todo tracking, and subagent controls. Capability switches then add filesystem,
 * shell, web, and skill rows. `capabilities.model` generates no row: it selects
 * a model for the agent rather than composing a plugin.
 * @param role - the stored role record to compile.
 * @returns a definition the preset registry accepts; the same record always yields the same rows.
 */
export function compileRolePreset(role: TeamRoleRecord): PresetDefinition {
  const { capabilities } = role
  const rows: RolePresetRow[] = [
    { id: 'persona', name: '@deepseek-ai/dsh-persona', config: { prefix: role.instructions } },
    {
      id: 'agent-instructions',
      name: '@deepseek-ai/dsh-agent-instructions',
      config: { maxBytes: AGENT_INSTRUCTIONS_MAX_BYTES },
    },
    { id: 'time-context', name: '@deepseek-ai/dsh-time-context' },
    {
      id: 'compaction',
      name: 'cordis:group',
      group: true,
      isolate: { compaction: true, toolResultPruner: true },
      config: [
        { id: 'compaction-basic', name: '@deepseek-ai/dsh-compaction-basic' },
        { id: 'tool-result-pruner', name: '@deepseek-ai/dsh-compaction-tool-result-pruner' },
      ],
    },
    {
      id: 'tool-todo',
      name: '@deepseek-ai/dsh-tool-todo',
      config: { allowParallelInProgress: TODO_ALLOW_PARALLEL_IN_PROGRESS },
    },
    { id: 'tool-subagent-control', name: '@deepseek-ai/dsh-tool-subagent-control' },
  ]

  const readsFiles = capabilities.filesystem !== 'none'
  rows.push({
    id: 'tool-fs',
    name: '@deepseek-ai/dsh-tool-fs',
    // A read-only role keeps the read tools and closes the two mutating tools.
    ...(capabilities.filesystem === 'readwrite' ? {} : { config: { write: false, edit: false } }),
    ...(readsFiles ? {} : { disabled: true }),
  })
  rows.push({
    id: 'tool-fs-search',
    name: '@deepseek-ai/dsh-tool-fs-search',
    config: { sampleOverCapGlobResults: FS_SEARCH_SAMPLE_OVER_CAP_RESULTS },
    ...(readsFiles ? {} : { disabled: true }),
  })

  rows.push({
    id: 'tool-bash',
    name: '@deepseek-ai/dsh-tool-bash',
    ...(capabilities.bash ? { disabled: POSIX_ONLY } : { disabled: true }),
  })
  rows.push({
    id: 'tool-pwsh',
    name: '@deepseek-ai/dsh-tool-pwsh',
    ...(capabilities.bash ? { disabled: WINDOWS_ONLY } : { disabled: true }),
  })

  if (capabilities.web) rows.push({ id: 'tool-web', name: '@deepseek-ai/dsh-tool-web' })

  if (capabilities.skills) {
    rows.push({ id: 'skill-filesystem', name: '@deepseek-ai/dsh-skill-filesystem' })
    rows.push({ id: 'tool-skill', name: '@deepseek-ai/dsh-tool-skill' })
  }

  return {
    id: rolePresetId(role),
    name: role.name,
    description: role.description,
    internal: true,
    plugins: rows,
  }
}
