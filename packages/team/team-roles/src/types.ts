/**
 * Public type vocabulary of durable team roles: the `TeamRoleId` brand, the
 * capability switches a role compiles into a preset, the stored record, and
 * the client view. Types only — the `TeamRoleId` factory lives in `index.ts`.
 * @module @deepseek-ai/dsh-team-roles/src/types
 */

import { brandString } from '@deepseek-ai/dsh-brand'
import type { Branded } from '@deepseek-ai/dsh-brand'

/** Identifies one durable team role; also the suffix of its derived preset id. */
export type TeamRoleId = Branded<'TeamRoleId'>

/**
 * Brand a string as a {@link TeamRoleId}.
 * @param id - raw role id, such as `developer`.
 * @returns the same string, branded at compile time.
 */
export function TeamRoleId(id: string): TeamRoleId {
  return brandString<TeamRoleId>(id)
}

/** Filesystem reach a role's agent receives. */
export type TeamRoleFilesystem = 'none' | 'read' | 'readwrite'

/**
 * Capability switches a role compiles into its preset. Each switch decides
 * which tool rows the derived preset carries; `model` selects the model the
 * agent requests and generates no plugin row.
 */
export interface TeamRoleCapabilities {
  /** `none` removes filesystem tools, `read` keeps read and search, `readwrite` adds write and edit. */
  readonly filesystem: TeamRoleFilesystem
  /** Whether shell command tools are available on their platform. */
  readonly bash: boolean
  /** Whether web search and fetch tools are available. */
  readonly web: boolean
  /** Whether the agent reads skill catalogs and skill files. */
  readonly skills: boolean
  /** Model id the role requests; absent keeps the deployment default. */
  readonly model?: string
}

/** A capability whose grant widens what an agent of the role can change. */
export type TeamRoleDangerousCapability = 'readwrite' | 'bash' | 'web'

/**
 * The dangerous capabilities a capability set grants: `readwrite` files,
 * shell commands, and web access. `skills` and `model` stay out because a
 * skill catalog grants no mutation and a model choice changes no reach.
 * @param capabilities - the switches a record carries or would carry.
 * @returns the dangerous capabilities, in a stable order.
 */
export function teamRoleDangerousCapabilities(capabilities: TeamRoleCapabilities): TeamRoleDangerousCapability[] {
  const dangerous: TeamRoleDangerousCapability[] = []
  if (capabilities.filesystem === 'readwrite') dangerous.push('readwrite')
  if (capabilities.bash) dangerous.push('bash')
  if (capabilities.web) dangerous.push('web')
  return dangerous
}

/**
 * The dangerous capabilities one capability set grants that another does not.
 * @param stored - the switches the stored record holds.
 * @param committed - the switches the write would commit.
 * @returns the capabilities the write adds, in a stable order.
 */
export function addedDangerousCapabilities(
  stored: TeamRoleCapabilities,
  committed: TeamRoleCapabilities,
): TeamRoleDangerousCapability[] {
  const before = teamRoleDangerousCapabilities(stored)
  return teamRoleDangerousCapabilities(committed).filter(capability => !before.includes(capability))
}

/** One stored role: the single source a `role-<id>` preset is derived from. */
export interface TeamRoleRecord {
  /** Stable identity; the stored key repeats it so a moved record cannot be misread. */
  readonly id: TeamRoleId
  /** Compare-and-set generation; every accepted edit increments it by one. */
  readonly revision: number
  /** Display name carried into the derived preset. */
  readonly name: string
  /** One sentence on what the role does, carried into the derived preset. */
  readonly description: string
  /** Role instructions; the derived preset's persona prefix. */
  readonly instructions: string
  /** Tool capabilities the derived preset selects. */
  readonly capabilities: TeamRoleCapabilities
}

/** One role as a client reads it, beside the preset derived from it. */
export interface TeamRoleView extends TeamRoleRecord {
  /** Preset id derived from this role: `role-<id>`. */
  readonly presetId: string
  /** Why the derived preset cannot compose an agent; absent when it can. */
  readonly broken?: string
}

/** Field-level replacement submitted with the revision it expects. */
export interface TeamRoleUpdate {
  /** Revision the caller read; a different stored revision rejects the edit. */
  readonly expectedRevision: number
  /** Replacement display name; omitted keeps the stored name. */
  readonly name?: string
  /** Replacement description; omitted keeps the stored description. */
  readonly description?: string
  /** Replacement instructions; omitted keeps the stored instructions. */
  readonly instructions?: string
  /** Replacement capability switches; omitted keeps the stored switches. */
  readonly capabilities?: TeamRoleCapabilities
  /** Dangerous capabilities the caller confirms this edit adds; absent when it adds none. */
  readonly confirmAddedCapabilities?: readonly TeamRoleDangerousCapability[]
}

/** Compare-and-set precondition of a reset to the built-in seed. */
export interface TeamRoleReset {
  /** Revision the caller read; a different stored revision rejects the reset. */
  readonly expectedRevision: number
  /** Dangerous capabilities the caller confirms this reset adds; absent when it adds none. */
  readonly confirmAddedCapabilities?: readonly TeamRoleDangerousCapability[]
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** A role write would add dangerous capabilities the request did not name in `confirmAddedCapabilities`. */
    'team-roles/confirmation-required': {
      /** Dangerous capabilities the write adds, which the request had to name exactly. */
      readonly added: readonly TeamRoleDangerousCapability[]
      /** Dangerous capabilities the request named, in the order it named them; empty when it named none. */
      readonly confirmed: readonly TeamRoleDangerousCapability[]
    }
  }
}
