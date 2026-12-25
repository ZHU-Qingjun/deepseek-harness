/** Public identities and durable records of a durable Agent Team workspace. */

import type { Branded } from '@deepseek-ai/dsh-brand'

/** Identifies one Agent Team workspace. */
export type TeamWorkspaceId = Branded<'TeamWorkspaceId'>

/**
 * Brand a generated workspace id.
 * @param id - Workspace identity.
 * @returns the same string branded as a workspace identity.
 */
export function TeamWorkspaceId(id: string): TeamWorkspaceId {
  return id as TeamWorkspaceId
}

/** Identifies one member of a workspace: the team assistant or a functional agent. */
export type TeamMemberId = Branded<'TeamMemberId'>

/**
 * Brand a generated member id.
 * @param id - Member identity.
 * @returns the same string branded as a member identity.
 */
export function TeamMemberId(id: string): TeamMemberId {
  return id as TeamMemberId
}

/** Identifies one reusable Agent Flow in a workspace. */
export type TeamFlowId = Branded<'TeamFlowId'>

/**
 * Brand a generated flow id.
 * @param id - Flow identity.
 * @returns the same string branded as a flow identity.
 */
export function TeamFlowId(id: string): TeamFlowId {
  return id as TeamFlowId
}

/** One member's kind: the team assistant coordinates, a functional agent does the work. */
export type TeamMemberKind = 'assistant' | 'role'

/**
 * How a flow starts: only when a person runs it, or on a schedule the reader
 * sets. Both keep the flow's steps and its human check gates.
 */
export type TeamFlowTrigger = { readonly kind: 'manual' } | { readonly kind: 'schedule'; readonly cron: string; readonly timeZone: string }

/** One human check point a flow step waits for before the step runs. */
export type TeamFlowGate = 'none' | 'confirm'

/**
 * One step of an Agent Flow: which member handles it and whether a person
 * confirms it first. `memberId` names a member of the same workspace.
 */
export interface TeamFlowStep {
  /** Step identity within the flow, stable across reorderings. */
  readonly id: string
  /** Member handling the step. */
  readonly memberId: TeamMemberId
  /** What the step produces or checks, in the reader's words. */
  readonly instruction: string
  /** Whether the step waits for a person before it runs. */
  readonly gate: TeamFlowGate
}

/**
 * One reusable coordination workflow: the members who handle each step, in
 * order, and where a person confirms before a step runs.
 */
export interface TeamFlowRecord {
  readonly id: TeamFlowId
  readonly revision: number
  readonly name: string
  readonly description: string
  readonly trigger: TeamFlowTrigger
  readonly steps: readonly TeamFlowStep[]
  /** Host schedule registered for this flow's scheduled trigger; absent when none is registered. */
  readonly scheduleId?: string
}

/**
 * One member of a team: its role definition, the mentor who trains it, model
 * preference, and the skills and tools it may use.
 */
export interface TeamMemberRecord {
  readonly id: TeamMemberId
  readonly revision: number
  /** Display name shown in the roster and on task cards. */
  readonly name: string
  readonly kind: TeamMemberKind
  /** One sentence stating the member's job. */
  readonly summary: string
  /** The `role-<id>` preset this member runs as. */
  readonly roleId: string
  /** Person training this member; absent when nobody mentors it. */
  readonly mentor: string | null
  /** Model preference of this member; absent when it follows the deployment default. */
  readonly model: string | null
  /** Skill ids this member may use; empty means every deployment skill. */
  readonly skills: readonly string[]
  /** Whether this member may edit files and run commands. */
  readonly writeAccess: boolean
}

/**
 * One durable Agent Team workspace: the assistant that coordinates it, its
 * functional members, its reusable flows, and the norms every member follows.
 */
export interface TeamWorkspaceRecord {
  readonly id: TeamWorkspaceId
  readonly revision: number
  /** Display name of the team. */
  readonly name: string
  /** One sentence describing what this team is for. */
  readonly goal: string
  /** Team norms every member follows, as the reader wrote them. */
  readonly norms: string
  /** The team assistant, who coordinates the others and speaks to the reader. */
  readonly assistant: TeamMemberRecord
  /** Functional members, in roster order. */
  readonly members: readonly TeamMemberRecord[]
  /** Reusable Agent Flows, in whiteboard order. */
  readonly flows: readonly TeamFlowRecord[]
  /** Recorded flow runs, newest last. */
  readonly runs: readonly TeamFlowRun[]
  /**
   * The conversation where the team assistant works for this team, absent
   * until a reader opens one. The Session is an ordinary conversation; the
   * workspace only remembers which one belongs to the team.
   */
  readonly assistantSessionId?: string
}

/** Field replacement that points a workspace at its assistant conversation. */
export interface TeamWorkspaceAssistantLink {
  /** Revision the caller read; a different stored revision rejects the write. */
  readonly expectedRevision: number
  /** Session identity to link, or null to clear the link. */
  readonly sessionId: string | null
}

/** One workspace's roster and flows plus when it last changed. */
export interface TeamWorkspaceView {
  /** The stored workspace. */
  readonly workspace: TeamWorkspaceRecord
  /** Epoch milliseconds of the last accepted write. */
  readonly updatedAt: number
}

/** Lifecycle of one recorded flow run. */
export type TeamFlowRunStatus = 'running' | 'completed' | 'failed' | 'canceled'

/** Lifecycle of one step inside a recorded flow run. */
export type TeamFlowRunStepStatus = 'pending' | 'confirm' | 'running' | 'completed' | 'failed' | 'skipped'

/** One step's recorded outcome inside a flow run. */
export interface TeamFlowRunStep {
  /** The flow step this record belongs to. */
  readonly stepId: string
  /** Member handling the step at the time it ran. */
  readonly memberId: TeamMemberId
  /** The instruction the step carried. */
  readonly instruction: string
  /** Whether a person had to confirm the step. */
  readonly gate: TeamFlowGate
  readonly status: TeamFlowRunStepStatus
  /** Why the step failed or was skipped; absent otherwise. */
  readonly detail?: string
  /** Paths the step produced or pointed at, as the reader recorded them. */
  readonly artifacts: readonly string[]
}

/** One recorded run of an Agent Flow: the ordered steps it reached and where each stopped. */
export interface TeamFlowRun {
  readonly id: TeamFlowRunId
  readonly flowId: TeamFlowId
  readonly flowName: string
  readonly status: TeamFlowRunStatus
  /** Epoch milliseconds the run started. */
  readonly startedAt: number
  /** Epoch milliseconds the run settled; absent while it runs. */
  readonly endedAt?: number
  /** The steps as they stood when the run settled or was last observed. */
  readonly steps: readonly TeamFlowRunStep[]
}

/** Identifies one recorded flow run. */
export type TeamFlowRunId = Branded<'TeamFlowRunId'>

/**
 * Brand a generated flow run id.
 * @param id - Run identity.
 * @returns the same string branded as a flow run identity.
 */
export function TeamFlowRunId(id: string): TeamFlowRunId {
  return id as TeamFlowRunId
}

/** A run and the workspace revision it was recorded under. */
export interface TeamFlowRunView {
  readonly run: TeamFlowRun
  /** Revision of the workspace after the run record was committed. */
  readonly workspaceRevision: number
}

/** Fields one workspace write may replace; omitted fields keep their stored value. */
export interface TeamWorkspaceDraft {
  /** Revision the caller read; a different stored revision rejects the write. */
  readonly expectedRevision: number
  /** Replacement display name. */
  readonly name?: string
  /** Replacement goal sentence. */
  readonly goal?: string
  /** Replacement team norms. */
  readonly norms?: string
}

/** One member write's replacement fields, keyed by the member it changes. */
export interface TeamMemberDraft {
  /** Revision the caller read. */
  readonly expectedRevision: number
  /** Replacement display name. */
  readonly name?: string
  /** Replacement summary sentence. */
  readonly summary?: string
  /** Replacement role preset id. */
  readonly roleId?: string
  /** Replacement mentor, or null to clear it. */
  readonly mentor?: string | null
  /** Replacement model preference, or null to follow the deployment default. */
  readonly model?: string | null
  /** Replacement skill allowlist. */
  readonly skills?: readonly string[]
  /** Replacement write-access switch. */
  readonly writeAccess?: boolean
}

/** Fields one new member carries when added to a workspace. */
export interface TeamMemberDraftAdd {
  /** Revision the caller read. */
  readonly expectedRevision: number
  /** Display name of the new member. */
  readonly name: string
  /** One sentence stating the member's job. */
  readonly summary: string
  /** Role preset the new member runs as. */
  readonly roleId: string
}

/** Fields one flow write may replace; omitted fields keep their stored value. */
export interface TeamFlowDraft {
  /** Revision the caller read. */
  readonly expectedRevision: number
  /** Replacement flow name. */
  readonly name?: string
  /** Replacement description. */
  readonly description?: string
  /** Replacement trigger. */
  readonly trigger?: TeamFlowTrigger
  /** Replacement ordered steps. */
  readonly steps?: readonly TeamFlowStep[]
}

/** Fields one new flow carries when added to a workspace. */
export interface TeamFlowDraftAdd {
  /** Revision the caller read. */
  readonly expectedRevision: number
  /** Flow name. */
  readonly name: string
  /** Description of what the flow repeatedly does. */
  readonly description: string
  /** Ordered steps of the flow. */
  readonly steps: readonly TeamFlowStep[]
}

/** One newly created workspace, returned with the id it was stored under. */
export interface TeamWorkspaceCreated {
  /** The stored workspace. */
  readonly workspace: TeamWorkspaceRecord
  /** Epoch milliseconds of the write. */
  readonly updatedAt: number
}
