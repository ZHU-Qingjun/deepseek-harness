/** The team-roles page: every durable role, what its agents may do, and the state of its derived preset. */
import { useCallback, useEffect, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { GlobalStandardProps, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import { TeamRoleCard } from './TeamRoleCard.tsx'
import { BUILT_IN_ROLE_IDS } from './builtin-roles.ts'
import type { TeamRolesInjected } from './team-roles-controller.ts'
import type { NS } from './locales.ts'
import css from './TeamRolesPage.module.css'

/**
 * Full props of the team-roles page. The page renders no global standard prop,
 * so they are omitted here and remain unused by any rendering of this page.
 */
export type TeamRolesPageProps =
  Omit<PropsRuntime<'plugins.item'>, keyof GlobalStandardProps>
  & PropsLocale<typeof NS>
  & InjectFace<TeamRolesInjected>

/**
 * Render the team-roles page: the note that edits apply to new work, the four
 * role cards, and the read progress or failure of the page.
 * @param props - the view asked for, copy, page state, and write actions.
 * @returns the one-liner for the plugin card, or the page itself.
 */
export function TeamRolesPage(props: TeamRolesPageProps): ReactNode {
  const { t, view, reload, save, reset, retryMount } = props
  const state = props.useTeamRoles(snapshot => snapshot)
  const reloadRoles = useCallback((): void => { void reload() }, [reload])
  useEffect(() => { void reload() }, [reload])
  if (view === 'summary') return t('description')
  if (state.status !== 'ready') {
    return (
      <div className={css.page} data-team-roles-page="">
        {state.status === 'loading'
          ? <p className={css.notice}>{t('loading')}</p>
          : (
            <p className={css.problem} role="alert" data-team-roles-load-error="">
              {t('loadFailed', { message: state.error ?? '' })}
              <Button variant="outline" onClick={reloadRoles}>{t('reload')}</Button>
            </p>
          )}
      </div>
    )
  }
  return (
    <div className={css.page} data-team-roles-page="">
      <p className={css.note} data-team-roles-note="">{t('note')}</p>
      <div className={css.cards}>
        {state.roles.map(role => (
          <TeamRoleCard
            key={String(role.id)}
            role={role}
            state={state}
            builtin={BUILT_IN_ROLE_IDS.has(String(role.id))}
            save={save}
            reset={reset}
            retryMount={retryMount}
            reload={reload}
            t={t}
          />
        ))}
      </div>
    </div>
  )
}
