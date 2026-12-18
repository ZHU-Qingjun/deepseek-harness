/** Suspend an owner's in-progress task while it waits for an approval or a user answer. */

import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-user-approval/types'
import type {} from '@deepseek-ai/dsh-user-questions/types'
import { TeamError } from './error.ts'
import type { TeamTaskBoard } from './task-board.ts'
import type { TeamTaskId, TeamTaskView } from './types.ts'

/** Wait transition selectable by the hook: entering records the reason it awaits. */
type TeamWait = { action: 'wait-block'; reason: string } | { action: 'wait-clear' }

/**
 * Approval and question waits recorded as `blocked` task revisions. The wait
 * enters at the front of both answerer waterfalls and delegates through
 * `next()`; every failure is logged, so a wait never decides a request.
 */
export class TeamWaitBlock {
  /**
   * @param ctx - context carrying Agent discovery and the logger.
   * @param tasks - task board performing the wait transitions.
   */
  constructor(
    private readonly ctx: Context,
    private readonly tasks: TeamTaskBoard,
  ) {}

  /** Register both wait waterfalls for every Agent. */
  register(): void {
    this.ctx.on(
      'approval/request',
      (request, next) => this.around(request.agent, `Waiting for ${request.toolName} approval`, next),
      { global: true, prepend: true },
    )
    this.ctx.on(
      'user-questions/request',
      (request, next) => this.around(request.agent, 'Waiting for a user answer', next),
      { global: true, prepend: true },
    )
  }

  /** Delegate one wait with the waiting owner's tasks blocked, then restore them. */
  private async around<T>(agent: Agent | undefined, reason: string, run: () => Promise<T>): Promise<T> {
    const marks = agent === undefined ? [] : await this.begin(agent, reason)
    try {
      return await run()
    } finally {
      if (agent !== undefined) await this.release(agent, marks)
    }
  }

  /** Block every in-progress task the waiting Agent owns. */
  private async begin(agent: Agent, reason: string): Promise<TeamTaskId[]> {
    const marks: TeamTaskId[] = []
    for (const task of this.inProgress(agent)) {
      if (await this.blocked(agent, task.id, { action: 'wait-block', reason })) marks.push(task.id)
    }
    return marks
  }

  /** Restore the tasks this wait blocked, leaving any other state untouched. */
  private async release(agent: Agent, marks: readonly TeamTaskId[]): Promise<void> {
    for (const id of marks) await this.blocked(agent, id, { action: 'wait-clear' })
  }

  /** Owned in-progress tasks, or none when the Agent has no live Team to report to. */
  private inProgress(agent: Agent): readonly TeamTaskView[] {
    try {
      return this.tasks.list(this.ctx.subagents.rootOf(agent))
        .filter(task => task.ownerId === agent.id && task.status === 'in_progress')
    } catch (error: unknown) {
      this.ctx.logger.warn(`agent-team: reading the waiting owner's tasks failed: ${String(error)}`)
      return []
    }
  }

  /**
   * Apply one wait transition and report whether it committed.
   * @param agent - exact waiting owner.
   * @param taskId - task observed as in progress or blocked.
   * @param wait - wait transition to apply.
   * @returns whether the task committed the transition.
   */
  private async blocked(agent: Agent, taskId: TeamTaskId, wait: TeamWait): Promise<boolean> {
    try {
      return await this.attempt(agent, taskId, wait)
    } catch (error: unknown) {
      // A wait never decides a request: report the failed annotation and continue.
      this.ctx.logger.warn(`agent-team: ${wait.action} for task "${taskId}" failed: ${String(error)}`)
      return false
    }
  }

  /** One wait transition, retried once after a concurrent task revision. */
  private async attempt(agent: Agent, taskId: TeamTaskId, wait: TeamWait): Promise<boolean> {
    const root = this.ctx.subagents.rootOf(agent)
    const transition = async (): Promise<boolean> =>
      await this.tasks.waitTransition(agent, root, {
        taskId,
        expectedRevision: this.tasks.get(root, taskId).revision,
        ...wait,
      }) !== undefined
    try {
      return await transition()
    } catch (error: unknown) {
      if (!(error instanceof TeamError) || error.code !== 'TEAM_TASK_STALE_REVISION') throw error
      return await transition()
    }
  }
}
