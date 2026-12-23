/** Sidebar launcher glyph of the CueFlow panel. */
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'

/**
 * Draw the CueFlow row icon: a flow of change points.
 * @param props - the sidebar's icon share: the requested edge.
 * @returns the decorative icon element.
 */
export function CueFlowIcon({ size }: PropsRuntime<'sidebar.panellist'>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 3.5h4.2a2.3 2.3 0 0 1 2.3 2.3v.4" />
      <path d="M3 12.5h4.2a2.3 2.3 0 0 0 2.3-2.3v-.4" />
      <path d="M9.5 6.2h2.2a1.8 1.8 0 0 1 1.8 1.8v0a1.8 1.8 0 0 1-1.8 1.8H9.5" />
      <circle cx="3" cy="3.5" r="1.2" />
      <circle cx="3" cy="12.5" r="1.2" />
    </svg>
  )
}
