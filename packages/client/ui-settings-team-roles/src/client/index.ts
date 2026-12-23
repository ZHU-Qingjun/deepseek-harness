/**
 * The team-roles panel, browser half: the four durable roles over the Host's
 * `teamRoles` Remote, as a first-level sidebar entry of its own. Each card
 * edits one record at the revision it read, restores a built-in role, and
 * retries a derived preset that failed to mount. The panel registers while the
 * Host serves that Remote.
 */

// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
// Type-only: declares the `sidebar.panellist` row list this panel registers into.
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
// Type-only: keys the main panel the sidebar row selects.
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
// Type-only: pulls the ctx.remote Context merge and the `teamRoles` namespace face.
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { TeamRolesPage } from './TeamRolesPage.tsx'
import { TeamRolesPanelIcon } from './TeamRolesPanelIcon.tsx'
import { TeamRolesController, type TeamRolesInjected } from './team-roles-controller.ts'
import { en, ja, es, fr, de, ru, pt, zh, type TeamRolesLocaleKey } from './locales.ts'

export type { TeamRoleCardProps } from './TeamRoleCard.tsx'
export type {
  TeamRole, TeamRoleCapabilities, TeamRoleDraft, TeamRolesInjected, TeamRolesState, TeamRoleWriteOutcome,
} from './team-roles-controller.ts'
export type { TeamRolesLocaleKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Team-roles panel copy. */
    'settings.teamRoles': TeamRolesLocaleKey
  }
}

/** Dictionary namespace owned by this panel. */
export const NS = 'settings.teamRoles'

/**
 * Panel id shared by the sidebar row and the main entry the row selects: the
 * layout finds a main entry by this key, so the two registrations must name
 * the same id.
 */
const PANEL_ID = 'team-roles' as MainPanelId

/** Required services (cordis fiber inject). */
export const inject = ['slots', 'locale', 'remote', 'remote.teamRoles']

/**
 * Mount the team-roles panel while the Host serves its Remote.
 * @param ctx - the browser plugin context.
 */
export function apply(ctx: ClientContext): void {
  const t = ctx.locale.bind(NS)
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'ui-settings-team-roles: dictionaries')
  const controller = new TeamRolesController(ctx)
  const face: TeamRolesInjected = {
    hooks: { teamRoles: controller.state },
    reload: () => controller.load(),
    save: (role, draft, confirmed) => controller.save(role, draft, confirmed),
    reset: (role, confirmed) => controller.reset(role, confirmed),
    retryMount: role => controller.retryMount(role),
  }
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: NS,
    inject: () => face,
  }, TeamRolesPage))
  // The fixed launcher region sits after the panel list and its More menu and
  // before the workspace browser, so this row is visible without customizing
  // the panel list.
  ctx.slots.inject('sidebar.panellist.fixed', () => ctx.slots.register({
    name: 'sidebar.panellist.fixed',
    id: PANEL_ID,
    locale: NS,
    label: () => t('title'),
  }, TeamRolesPanelIcon))
}
