// @vitest-environment jsdom
/** The CueFlow panel: header, summary, change points, and the current point. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { CueFlowPage, type CueFlowPageProps } from '../src/client/CueFlowPage.tsx'
// Type-only: loads the client entry whose LocaleNamespaceMap merge types the page's `t` seat.
import type {} from '../src/client/index.ts'
import { createCueFlowStore, cueFlowActions, pointsFromListing } from '../src/client/flow-controller.ts'
import { zh } from '../src/client/locales.ts'

afterEach(() => { cleanup() })

const t = makeTranslate(zh) as CueFlowPageProps['t']

const listing = [
  { name: 'a.ts', type: 'file' as const },
  { name: 'b.ts', type: 'file' as const },
  { name: 'c.ts', type: 'file' as const },
]

function renderPage() {
  const store = createCueFlowStore()
  store.update((draft) => { draft.points = pointsFromListing(listing) })
  const injected = { hooks: { cueFlow: store }, ...cueFlowActions(store, {} as never) }
  const props = {
    t,
    ...injected,
    useCueFlow: bindSnapshotSelector(store),
  } as CueFlowPageProps
  render(<CueFlowPage {...props} />)
  return { store }
}

describe('CueFlowPage', () => {
  it('shows the heading, summary, flow step, and every change point', () => {
    renderPage()
    expect(screen.getByRole('heading', { name: zh.title })).toBeTruthy()
    expect(screen.getByText(zh.description)).toBeTruthy()
    expect(screen.getByText(zh.summary.replace('{count}', '3'))).toBeTruthy()
    expect(screen.getByText(zh.step.replace('{index}', '1').replace('{total}', '3'))).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /[abc]\.ts/ }).length).toBe(3)
  })

  it('opens the next change point when its row is clicked', () => {
    const { store } = renderPage()
    fireEvent.click(screen.getAllByRole('button', { name: /b\.ts/ })[0]!)
    expect(store.getSnapshot().current).toBe(1)
  })

  it('accepts one change point from its row', () => {
    const { store } = renderPage()
    fireEvent.click(screen.getAllByRole('button', { name: zh.accept })[0]!)
    expect(store.getSnapshot().points[0]!.status).toBe('processed')
  })

  it('accepts every point from the toolbar', () => {
    const { store } = renderPage()
    fireEvent.click(screen.getByRole('button', { name: zh.acceptAll }))
    expect(store.getSnapshot().points.every(point => point.status === 'processed')).toBe(true)
  })

  it('shows an empty flow when there are no points', () => {
    const store = createSnapshotStore({ analyzing: false, points: [], current: 0 })
    const injected = { hooks: { cueFlow: store }, ...cueFlowActions(store, {} as never) }
    render(<CueFlowPage {...{ t, ...injected, useCueFlow: bindSnapshotSelector(store) }} />)
    expect(screen.getByText(zh.emptyList)).toBeTruthy()
  })
})
