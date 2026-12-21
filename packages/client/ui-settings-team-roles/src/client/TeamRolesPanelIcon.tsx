/** Sidebar launcher glyph of the team-roles panel. */
import { IconUsersOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
// Type-only: declares the `sidebar.panellist` icon share this component receives.
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'

/**
 * Draw the team-roles row icon: the role catalog is a set of members, so it
 * shares the users glyph the team surfaces use.
 * @param props - the sidebar's icon share: the requested edge and whether the panel is selected.
 * @returns the decorative icon element.
 */
export function TeamRolesPanelIcon({ size }: PropsRuntime<'sidebar.panellist'>) {
  return <IconUsersOutlineRegular size={size} />
}
