/**
 * The team role domain declaration: the stored record schema and the
 * `defineDomain` spec the registry opens. The strict zod schema validates the
 * shipped format at the durability boundary, so an illegal capability word
 * rejects the open instead of reaching the compiler.
 * @module @deepseek-ai/dsh-team-roles/src/spec
 */

import { z } from 'zod'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import type { TeamRoleId, TeamRoleRecord } from './types.ts'

/** Role id schema at the durable boundary; branding has no runtime representation. */
const teamRoleId = z.string().min(1).transform(value => value as TeamRoleId)

/**
 * Durable shape of one role's capability switches. `model` stays absent when
 * the role requests the deployment default; an empty string is not a model id.
 */
export const teamRoleCapabilities = z.object({
  filesystem: z.enum(['none', 'read', 'readwrite']),
  bash: z.boolean(),
  web: z.boolean(),
  skills: z.boolean(),
  model: z.string().min(1).optional(),
}).strict()

/**
 * Durable shape of one team role record. Every accepted edit rewrites the whole
 * record with the next `revision`, so a stored record is one complete
 * generation. `strict()` rejects unknown fields, which keeps a record written
 * by a newer shape from loading as a silently truncated role.
 */
export const teamRoleRecord = z.object({
  id: teamRoleId,
  revision: z.number().int().positive(),
  name: z.string().min(1),
  description: z.string(),
  instructions: z.string().min(1),
  capabilities: teamRoleCapabilities,
}).strict() as z.ZodType<TeamRoleRecord>

/**
 * The team role domain: one `roles` table keyed by {@link TeamRoleId}. The
 * registry opens this through `ctx.storageDomain`; the spec object is the
 * single source of the domain's identity, version, and record schema.
 */
export const teamRoleDomainSpec = defineDomain({
  name: 'team_roles',
  version: 1,
  tables: { roles: domainTable<TeamRoleId, TeamRoleRecord>(teamRoleRecord) },
})
