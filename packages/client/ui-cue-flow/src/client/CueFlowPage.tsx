/** The CueFlow panel: predicted change points in flow order, with the current point highlighted. */
import type { ReactNode } from 'react'
import type { GlobalStandardProps, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { CueFlowInjected } from './flow-controller.ts'
import type { NS } from './locales.ts'
import css from './CueFlowPage.module.css'

/** Full props of the CueFlow panel. */
export type CueFlowPageProps =
  Omit<PropsRuntime<'main'>, keyof GlobalStandardProps>
  & PropsLocale<typeof NS>
  & InjectFace<CueFlowInjected>

/**
 * Render the CueFlow panel: its heading, the derived flow summary, the
 * toolbar, and every change point in flow order.
 * @param props - copy and the panel's change-flow state and actions.
 * @returns the panel element tree.
 */
export function CueFlowPage(props: CueFlowPageProps): ReactNode {
  const { t, refresh, accept, reject, acceptAll, move, select } = props
  const state = props.useCueFlow(snapshot => snapshot)
  const total = state.points.length
  const pending = state.points.filter(point => point.status !== 'processed').length

  return (
    <section className={css.panel} aria-label={t('title')} data-cue-flow-page="">
      <div className={css.scroll}>
        <div className={css.content}>
          <header className={css.heading}>
            <h1>{t('title')}</h1>
            <p className={css.description}>{t('description')}</p>
          </header>

          <div className={css.toolbar}>
            {state.analyzing
              ? <p className={css.summary} role="status">{t('analyzing')}</p>
              : <p className={css.summary}>
                {total === 0 ? t('emptySummary') : t('summary', { count: total })}
              </p>}
            <button type="button" className={css.secondary} onClick={refresh}>{t('refresh')}</button>
            <button
              type="button"
              className={css.primary}
              disabled={pending === 0}
              onClick={acceptAll}
            >
              {t('acceptAll')}
            </button>
          </div>

          {state.error !== undefined && (
            <p className={css.problem} role="alert" data-cue-flow-error="">
              {t('loadFailed', { message: state.error })}
            </p>
          )}

          {total === 0
            ? <p className={css.empty}>{t('emptyList')}</p>
            : (
              <>
                <p className={css.progress} role="status">
                  {t('step', { index: state.current + 1, total })}
                </p>
                <ol className={css.list}>
                  {state.points.map((point, index) => {
                    const processed = point.status === 'processed'
                    return (
                      <li key={point.id}>
                        <div
                          className={css.item}
                          aria-current={index === state.current}
                          data-status={processed ? 'processed' : 'pending'}
                          onClick={() => { select(index) }}
                        >
                          <button
                            type="button"
                            className={css.index}
                            aria-current={index === state.current ? 'true' : undefined}
                            aria-label={point.summary}
                            onClick={() => { select(index) }}
                          >
                            {index + 1}
                          </button>
                          <span className={css.body}>
                            <span className={css.file}>{point.path}</span>
                            <span className={css.text}>{point.summary}</span>
                            <span className={css.actions}>
                              <button
                                type="button"
                                className={css.primary}
                                disabled={processed}
                                onClick={(event) => { event.stopPropagation(); accept(point.id) }}
                              >
                                {t('accept')}
                              </button>
                              <button
                                type="button"
                                className={css.secondary}
                                disabled={processed}
                                onClick={(event) => { event.stopPropagation(); reject(point.id) }}
                              >
                                {t('reject')}
                              </button>
                            </span>
                          </span>
                          <span className={css.state}>{processed ? t('processed') : t('pending')}</span>
                        </div>
                      </li>
                    )
                  })}
                </ol>
                <div className={css.actions}>
                  <button type="button" className={css.secondary} onClick={() => { move(-1) }} aria-label={t('jumpPrev')}>
                    {t('jumpPrev')}
                  </button>
                  <button type="button" className={css.secondary} onClick={() => { move(1) }} aria-label={t('jumpNext')}>
                    {t('jumpNext')}
                  </button>

                </div>
              </>
            )}
        </div>
      </div>
    </section>
  )
}
