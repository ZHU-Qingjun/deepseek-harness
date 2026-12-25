/** Typed team workspace failures. */

import { HarnessError } from '@deepseek-ai/dsh-error'

/** Stable failure raised by the team workspace domain. */
export class TeamWorkspaceError extends HarnessError {
  /**
   * @param message - actionable description naming the workspace and the rejected value.
   * @param code - stable machine-routable failure class.
   * @param options - underlying cause, when one failure wraps another.
   */
  constructor(message: string, code: string, options?: ErrorOptions) {
    super(message, code, options)
    this.name = 'TeamWorkspaceError'
  }
}

/** A write named a revision the stored workspace no longer holds. */
export const TEAM_WORKSPACE_STALE_REVISION = 'TEAM_WORKSPACE_STALE_REVISION'

/** No stored workspace carries the requested identity. */
export const TEAM_WORKSPACE_NOT_FOUND = 'TEAM_WORKSPACE_NOT_FOUND'

/** No member or flow of the workspace carries the requested identity. */
export const TEAM_WORKSPACE_MEMBER_NOT_FOUND = 'TEAM_WORKSPACE_MEMBER_NOT_FOUND'

/** A stored record contradicts the domain it loads from. */
export const TEAM_WORKSPACE_RECORD_INVALID = 'TEAM_WORKSPACE_RECORD_INVALID'
