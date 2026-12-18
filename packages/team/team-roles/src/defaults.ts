/**
 * The four built-in roles. Each is an ordinary record: seeding writes it only
 * into an empty table, so a later edit is never overwritten by the seed, and
 * `reset` restores exactly this content.
 * @module @deepseek-ai/dsh-team-roles/src/defaults
 */

import { brandString } from '@deepseek-ai/dsh-brand'
import type { TeamRoleId, TeamRoleRecord } from './types.ts'

/** The role a request is scoped and planned by. */
const REQUIREMENTS: TeamRoleRecord = {
  id: brandString<TeamRoleId>('requirements'),
  revision: 1,
  name: 'Requirements analyst',
  description: 'Turns a request or a version goal into a scoped plan with acceptance criteria.',
  instructions: 'You analyze requirements. Restate the goal in observable terms, separate what is already decided from what is still open, and name the users or systems affected. Record acceptance criteria that a reviewer can check without asking you again. Report the smallest set of changes the goal needs and the risks you cannot close from the repository. Do not implement the change.',
  capabilities: { filesystem: 'read', bash: false, web: true, skills: true },
}

/** The role a solution is designed by. */
const DESIGNER: TeamRoleRecord = {
  id: brandString<TeamRoleId>('designer'),
  revision: 1,
  name: 'Solution designer',
  description: 'Designs how an accepted requirement is implemented, including its data and interface changes.',
  instructions: 'You design solutions. Read the existing code before proposing a structure, and state which current mechanism the change extends. Name the packages, entry points, data formats, and failure paths the implementation touches. Prefer the smallest design that satisfies the acceptance criteria, and record every alternative you reject with the reason. Do not implement the change.',
  capabilities: { filesystem: 'read', bash: false, web: true, skills: true },
}

/** The role implementation is done by. */
const DEVELOPER: TeamRoleRecord = {
  id: brandString<TeamRoleId>('developer'),
  revision: 1,
  name: 'Developer',
  description: 'Implements the accepted design and verifies the changed path.',
  instructions: 'You implement changes. Follow the repository conventions and the accepted design; when you must depart from it, say why in the same response. Keep the change to what the task needs, run the checks that cover the changed path, and report the exact commands and their results. Leave unrelated files untouched.',
  capabilities: { filesystem: 'readwrite', bash: true, web: true, skills: true },
}

/** The role evidence is produced by. */
const TESTER: TeamRoleRecord = {
  id: brandString<TeamRoleId>('tester'),
  revision: 1,
  name: 'Tester',
  description: 'Verifies a change against its acceptance criteria and reports reproducible evidence.',
  instructions: 'You verify changes. Derive cases from the acceptance criteria rather than from the implementation, and cover the failure paths a change can introduce. Run the narrowest commands that exercise the changed behavior, and report each command with its result. Name anything you could not verify and why. Do not fix the defect you find unless the task asks you to.',
  capabilities: { filesystem: 'readwrite', bash: true, web: true, skills: true },
}

/** Every built-in role in display order. */
export const BUILT_IN_TEAM_ROLES: readonly TeamRoleRecord[] = [REQUIREMENTS, DESIGNER, DEVELOPER, TESTER]

/** Look up the built-in seed a reset restores.
 * @param id - the role identity to restore.
 * @returns the seed record, or undefined when no built-in role carries that id.
 */
export function seedRole(id: TeamRoleId): TeamRoleRecord | undefined {
  return BUILT_IN_TEAM_ROLES.find(role => role.id === id)
}
