/**
 * Root-only admission shared by the blocking and timed `ask_user_question`
 * tools. A delegated agent must surface its question through its Lead, which
 * owns the conversation with the person.
 * @module @deepseek-ai/dsh-tool-ask-user/src/root-only
 */

import type { ToolExecution } from '@deepseek-ai/dsh-tools'
import { ToolContextUnavailableError } from '@deepseek-ai/dsh-tools'

/** Guidance a refused delegated caller receives. */
const ROOT_ONLY_MESSAGE = 'ask_user_question is available only to the root agent. A delegated agent must include '
  + 'the unresolved question or decision in its final result; the Team Lead asks the user, then unblocks the shared '
  + 'task and sends the answer back.'

/**
 * Refuse a call from a delegated agent.
 * @param exec - execution context whose calling agent decides admission.
 * @throws {@link ToolContextUnavailableError} when the caller has subagent origin.
 */
export function assertRootCaller(exec: Pick<ToolExecution, 'agent'>): void {
  if (exec.agent?.session.header.origin === 'subagent') throw new ToolContextUnavailableError(ROOT_ONLY_MESSAGE)
}
