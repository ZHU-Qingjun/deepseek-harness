/**
 * CueFlow panel, browser half: a sidebar launcher and a main panel that show
 * the predicted change points of the workspace in flow order.
 */

// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
// Type-only: declares the `sidebar.panellist.fixed` row list this panel registers into.
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
// Type-only: keys the main panel the sidebar row selects.
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { CueFlowIcon } from './CueFlowIcon.tsx'
import { CueFlowPage } from './CueFlowPage.tsx'
import { createCueFlowStore, cueFlowActions, type CueFlowInjected } from './flow-controller.ts'
import { en, ja, es, fr, de, ru, pt, zh, NS, type CueFlowKey } from './locales.ts'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { CueFlowState } from './flow-controller.ts'

export type { ChangePoint, CueFlowState, CueFlowInjected } from './flow-controller.ts'
export type { CueFlowKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** CueFlow panel copy. */
    'cueFlow': CueFlowKey
  }
}

/** Panel id shared by the sidebar row and the main entry the row selects. */
const PANEL_ID = 'cue-flow' as MainPanelId

/** Required services (cordis fiber inject). */
export const inject = ['slots', 'locale', 'sessions', 'remote', 'remote.workspaceFiles']

/**
 * Mount the CueFlow sidebar launcher and its main panel.
 * @param ctx - the browser plugin context.
 */
export function apply(ctx: ClientContext): void {
  const t = ctx.locale.bind(NS)
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'ui-cue-flow: dictionaries')
  const store: SnapshotStore<CueFlowState> = createCueFlowStore()
  const face: CueFlowInjected = {
    hooks: { cueFlow: store },
    ...cueFlowActions(store, ctx),
  }
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: NS,
    inject: () => face,
  }, CueFlowPage))
  ctx.slots.inject('sidebar.panellist.fixed', () => ctx.slots.register({
    name: 'sidebar.panellist.fixed',
    id: PANEL_ID,
    locale: NS,
    label: () => t('panel'),
  }, CueFlowIcon))
}
