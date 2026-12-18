/**
 * The team-roles settings page, browser half: the four durable roles over the
 * Host's `teamRoles` Remote, on the Plugins page. Each card edits one record
 * at the revision it read, restores a built-in role, and retries a derived
 * preset that failed to mount. The page registers into `plugins.item` while
 * the Host serves that Remote.
 */

// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
// Type-only: the Plugins page's SlotMap merge (the 'plugins.item' entry).
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
// Type-only: the ctx.remote Context merge and the `teamRoles` namespace face.
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { TeamRolesPage } from './TeamRolesPage.tsx'
import { TeamRolesController, type TeamRolesInjected } from './team-roles-controller.ts'
import { en, ja, es, fr, de, ru, pt, zh, type TeamRolesLocaleKey } from './locales.ts'

export type { TeamRoleCardProps } from './TeamRoleCard.tsx'
export type {
  TeamRole, TeamRoleCapabilities, TeamRoleDraft, TeamRolesInjected, TeamRolesState, TeamRoleWriteOutcome,
} from './team-roles-controller.ts'
export type { TeamRolesLocaleKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Team-roles settings page copy. */
    'settings.teamRoles': TeamRolesLocaleKey
  }
}

/** Dictionary namespace owned by this page. */
export const NS = 'settings.teamRoles'

/** Required services (cordis fiber inject). */
export const inject = ['slots', 'locale', 'remote', 'remote.teamRoles']

/**
 * Mount the team-roles settings page while the Host serves its Remote.
 * @param ctx - the browser plugin context.
 */
export function apply(ctx: ClientContext): void {
  const t = ctx.locale.bind(NS)
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'ui-settings-team-roles: dictionaries')
  const controller = new TeamRolesController(ctx)
  const face: TeamRolesInjected = {
    hooks: { teamRoles: controller.state },
    reload: () => controller.load(),
    save: (role, draft) => controller.save(role, draft),
    reset: role => controller.reset(role),
    retryMount: role => controller.retryMount(role),
  }
  ctx.slots.inject('plugins.item', () => ctx.slots.register({
    name: 'plugins.item',
    id: 'team-roles',
    order: 12,
    label: () => t('title'),
    locale: NS,
    inject: () => face,
  }, TeamRolesPage))
}
