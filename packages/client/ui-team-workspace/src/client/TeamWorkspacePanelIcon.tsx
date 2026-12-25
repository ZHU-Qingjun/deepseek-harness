/** Sidebar launcher glyph of the Agent Team workspace page. */
import { IconAgentsOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
// Type-only: declares the `sidebar.panellist` icon share this component receives.
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'

/**
 * Draw the Agent Team row icon: the page holds a team of agents, so it uses the
 * agents glyph the team surfaces share.
 * @param props - the sidebar's icon share: the requested size.
 * @returns the decorative icon element.
 */
export function TeamWorkspacePanelIcon({ size }: PropsRuntime<'sidebar.panellist'>) {
  return <IconAgentsOutlineRegular size={size} />
}
