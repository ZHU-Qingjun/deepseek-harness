/** CueFlow controller: listing-derived points, navigation, and acceptance state. */
import { describe, expect, it } from 'vitest'
import { createCueFlowStore, cueFlowActions, pointsFromListing } from '../src/client/flow-controller.ts'

const listing = [
  { name: 'src', type: 'directory' as const },
  { name: 'README.md', type: 'file' as const },
  { name: 'package.json', type: 'file' as const },
]

describe('CueFlow controller', () => {
  it('derives pending change points from the file entries of a listing', () => {
    const points = pointsFromListing(listing)
    expect(points.map(point => point.path)).toEqual(['README.md', 'package.json'])
    expect(points.every(point => point.status === undefined)).toBe(true)
  })

  it('starts on the first point and navigates with wrap-around', () => {
    const store = createCueFlowStore()
    const actions = cueFlowActions(store, {} as never)
    store.update((draft) => { draft.points = pointsFromListing(listing) })
    expect(store.getSnapshot().current).toBe(0)
    actions.move(-1)
    expect(store.getSnapshot().current).toBe(1)
    actions.move(1)
    expect(store.getSnapshot().current).toBe(0)
  })

  it('marks one point processed and accepts every point at once', () => {
    const store = createCueFlowStore()
    const actions = cueFlowActions(store, {} as never)
    store.update((draft) => { draft.points = pointsFromListing(listing) })
    const [first] = store.getSnapshot().points
    actions.accept(first!.id)
    expect(store.getSnapshot().points[0]!.status).toBe('processed')
    actions.acceptAll()
    expect(store.getSnapshot().points.every(point => point.status === 'processed')).toBe(true)
  })

  it('reports a missing session when the panel asks for a flow without one', () => {
    const store = createCueFlowStore()
    const ctx = { sessions: { list: { getSnapshot: () => ({ byId: {} }) } } } as never
    const actions = cueFlowActions(store, ctx)
    actions.refresh()
    expect(store.getSnapshot()).toMatchObject({ analyzing: false, points: [], current: 0 })
    expect(store.getSnapshot().error).toBeTruthy()
  })
})
