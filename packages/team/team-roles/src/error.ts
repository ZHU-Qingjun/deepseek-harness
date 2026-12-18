/** Typed team role failures. */

import { HarnessError } from '@deepseek-ai/dsh-error'

/** Stable failure raised by the team role domain. */
export class TeamRoleError extends HarnessError {
  /**
   * @param message - actionable description naming the role and the rejected value.
   * @param code - stable machine-routable failure class.
   * @param options - underlying cause, when one failure wraps another.
   */
  constructor(message: string, code: string, options?: ErrorOptions) {
    super(message, code, options)
    this.name = 'TeamRoleError'
  }
}

/** An edit or reset named a revision the stored record no longer holds. */
export const TEAM_ROLE_STALE_REVISION = 'TEAM_ROLE_STALE_REVISION'

/** No stored or built-in role carries the requested identity. */
export const TEAM_ROLE_NOT_FOUND = 'TEAM_ROLE_NOT_FOUND'

/** A stored record contradicts the domain it loads from. */
export const TEAM_ROLE_RECORD_INVALID = 'TEAM_ROLE_RECORD_INVALID'
