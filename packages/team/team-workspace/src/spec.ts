/**
 * The team workspace domain declaration: the stored record schema and the
 * `defineDomain` spec the registry opens. The strict zod schema validates the
 * shipped format at the durability boundary.
 * @module @deepseek-ai/dsh-team-workspace/src/spec
 */

import { z } from 'zod'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import type {
  TeamFlowId, TeamFlowRunId, TeamMemberId, TeamWorkspaceId, TeamWorkspaceRecord,
} from './types.ts'

/** Workspace id schema at the durable boundary; branding has no runtime representation. */
const workspaceId = z.string().min(1).transform(value => value as TeamWorkspaceId)

/** Member id schema at the durable boundary. */
const memberId = z.string().min(1).transform(value => value as TeamMemberId)

/** Flow id schema at the durable boundary. */
const flowId = z.string().min(1).transform(value => value as TeamFlowId)

/**
 * Durable form of one flow trigger. Both kinds keep the flow's steps and its
 * human check gates; a manual trigger simply runs only when a person asks.
 */
export const teamFlowTrigger = z.union([
  z.object({ kind: z.literal('manual') }).strict(),
  z.object({ kind: z.literal('schedule'), cron: z.string().min(1), timeZone: z.string().min(1).default('UTC') }).strict(),
])

/** Durable form of one flow step. */
export const teamFlowStep = z.object({
  id: z.string().min(1),
  memberId,
  instruction: z.string(),
  gate: z.enum(['none', 'confirm']),
}).strict()

/** Validated flow-run id. */
const flowRunId = z.string().min(1).transform(value => value as TeamFlowRunId)

/** Durable form of one flow run step. */
export const teamFlowRunStep = z.object({
  stepId: z.string().min(1),
  memberId,
  instruction: z.string(),
  gate: z.enum(['none', 'confirm']),
  status: z.enum(['pending', 'confirm', 'running', 'completed', 'failed', 'skipped']),
  detail: z.string().optional(),
  artifacts: z.array(z.string()).default([]),
}).strict()

/** Durable form of one recorded flow run. */
export const teamFlowRun = z.object({
  id: flowRunId,
  flowId,
  flowName: z.string().min(1),
  status: z.enum(['running', 'completed', 'failed', 'canceled']),
  startedAt: z.number().int().nonnegative(),
  endedAt: z.number().int().nonnegative().optional(),
  steps: z.array(teamFlowRunStep),
}).strict()

/** Durable form of one reusable Agent Flow record. */
export const teamFlowRecord = z.object({
  id: flowId,
  revision: z.number().int().positive(),
  name: z.string().min(1),
  description: z.string(),
  trigger: teamFlowTrigger,
  steps: z.array(teamFlowStep),
  scheduleId: z.string().min(1).optional(),
}).strict()

/** Durable form of one team member record. */
export const teamMemberRecord = z.object({
  id: memberId,
  revision: z.number().int().positive(),
  name: z.string().min(1),
  kind: z.enum(['assistant', 'role']),
  summary: z.string(),
  roleId: z.string().min(1),
  mentor: z.string().nullable(),
  model: z.string().nullable(),
  skills: z.array(z.string()),
  writeAccess: z.boolean(),
}).strict()

/**
 * Durable form of one team workspace. `strict()` rejects unknown fields, which
 * keeps a record written by a newer format from loading as a silently
 * truncated workspace.
 */
export const teamWorkspaceRecord = z.object({
  id: workspaceId,
  revision: z.number().int().positive(),
  name: z.string().min(1),
  goal: z.string(),
  norms: z.string(),
  assistant: teamMemberRecord,
  members: z.array(teamMemberRecord),
  flows: z.array(teamFlowRecord),
  runs: z.array(teamFlowRun).default([]),
  assistantSessionId: z.string().min(1).optional(),
}).strict() as z.ZodType<TeamWorkspaceRecord>

/**
 * The team workspace domain: one `workspaces` table keyed by workspace id. The
 * registry opens this through `ctx.storageDomain`.
 */
export const teamWorkspaceDomainSpec = defineDomain({
  name: 'team_workspace',
  version: 1,
  tables: { workspaces: domainTable<TeamWorkspaceId, TeamWorkspaceRecord>(teamWorkspaceRecord) },
})
