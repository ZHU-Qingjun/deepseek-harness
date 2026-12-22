/** The team-roles panel: every durable role, what its agents may do, and the state of its derived preset. */
import { useCallback, useEffect, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { GlobalStandardProps, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { TeamRoleCard } from './TeamRoleCard.tsx'
import { BUILT_IN_ROLE_IDS } from './builtin-roles.ts'
import type { TeamRolesInjected } from './team-roles-controller.ts'
import type { NS } from './locales.ts'
import css from './TeamRolesPage.module.css'

/**
 * Full props of the team-roles panel. The panel renders no global standard
 * prop, so they are omitted here and remain unused by any rendering of it.
 */
export type TeamRolesPageProps =
  Omit<PropsRuntime<'main'>, keyof GlobalStandardProps>
  & PropsLocale<typeof NS>
  & InjectFace<TeamRolesInjected>

/**
 * Render the team-roles panel: its heading, the note that edits apply to new
 * work, the four role cards, and the read progress or failure of the panel.
 * @param props - copy, panel state, and write actions.
 * @returns the panel element tree.
 */
export function TeamRolesPage(props: TeamRolesPageProps): ReactNode {
  const { t, reload, save, reset, retryMount } = props
  const state = props.useTeamRoles(snapshot => snapshot)
  const reloadRoles = useCallback((): void => { void reload() }, [reload])
  useEffect(() => { void reload() }, [reload])
  const roles = (): ReactNode => {
    if (state.status === 'loading') return <p className={css.notice}>{t('loading')}</p>
    if (state.status === 'error') {
      return (
        <p className={css.problem} role="alert" data-team-roles-load-error="">
          {t('loadFailed', { message: state.error ?? '' })}
          <Button variant="outline" onClick={reloadRoles}>{t('reload')}</Button>
        </p>
      )
    }
    return (
      <>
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
      </>
    )
  }
  return (
    <section className={css.panel} aria-label={t('title')} data-team-roles-page="">
      <div className={css.scroll} data-team-roles-scroll="">
        <div className={css.content}>
          <header className={css.heading}>
            <h1>{t('title')}</h1>
            <p className={css.description}>{t('description')}</p>
          </header>
          {roles()}
        </div>
      </div>
    </section>
  )
}
