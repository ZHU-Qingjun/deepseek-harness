/**
 * Change-flow state of the CueFlow panel: predicted change points from the
 * workspace files of the Session the view is showing, the point the view is
 * positioned on, and the actions that accept or reject them.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
// Type-only: the ctx.remote Context merge and the `workspaceFiles` namespace face.
import type {} from '@deepseek-ai/dsh-api-remotes/client'

/** One predicted change point, as the flow lists it. */
export interface ChangePoint {
  /** Stable identity of this point within the flow. */
  readonly id: string
  /** Workspace-relative path of the changed file. */
  readonly path: string
  /** One-sentence description of the change. */
  readonly summary: string
  /** Whether the point has been accepted or rejected. */
  status?: 'pending' | 'processed'
}

/** What the CueFlow panel shows. */
export interface CueFlowState {
  /** Whether the flow is being derived from the workspace. */
  analyzing: boolean
  /** Change points in flow order. */
  points: ChangePoint[]
  /** Index of the point the view is positioned on. */
  current: number
  /** Why the last derivation failed, while it has failed. */
  error?: string
}

/** Business face of the panel, bound by the renderer. */
export interface CueFlowInjected {
  /** Change-flow state, bound as `useCueFlow`. */
  readonly hooks: { readonly cueFlow: SnapshotStore<CueFlowState> }
  /** Re-derive the flow. */
  readonly refresh: () => void
  /** Accept one change point. */
  readonly accept: (id: string) => void
  /** Reject one change point. */
  readonly reject: (id: string) => void
  /** Accept every pending change point. */
  readonly acceptAll: () => void
  /** Move the current position by one point; wraps at both ends. */
  readonly move: (delta: 1 | -1) => void
  /** Move the current position to one point. */
  readonly select: (index: number) => void
}

/** How many listed workspace files one derivation reads. */
const MAX_FILES = 12

/** Wrap one index into the flow so navigation never leaves it. */
function wrap(index: number, length: number): number {
  if (length === 0) return 0
  return ((index % length) + length) % length
}

/**
 * Build change points from one directory listing: one pending point per listed
 * file, in listing order. The entry name both identifies and summarizes the
 * point; no file content is read.
 * @param entries - one directory listing's direct children.
 * @returns change points for the entries that are files.
 */
export function pointsFromListing(
  entries: readonly { readonly name: string; readonly type: 'file' | 'directory' | 'other' }[],
): ChangePoint[] {
  return entries
    .filter(entry => entry.type === 'file')
    .slice(0, MAX_FILES)
    .map(entry => ({
      id: `file-${entry.name}`,
      path: entry.name,
      summary: entry.name,
    }))
}

/**
 * Create the state store behind the panel.
 * @returns the snapshot store the panel injection binds.
 */
export function createCueFlowStore(): SnapshotStore<CueFlowState> {
  return createSnapshotStore<CueFlowState>({
    analyzing: false,
    points: [],
    current: 0,
  })
}

/**
 * Find the Session the main view currently shows, as a sidebar row would.
 * @param ctx - the browser plugin context.
 * @returns the main-view Session id, or undefined when no Session is shown.
 */
function mainSession(ctx: ClientContext): string | undefined {
  const state = ctx.sessions.list.getSnapshot()
  return Object.values(state.byId).find(session => (session.retainedBy.mainView ?? 0) > 0)?.id
}

/**
 * Bind the panel's actions to its store. Refreshing derives the flow from the
 * listed workspace root of the main-view Session; the other actions only move
 * the local review state.
 * @param state - the snapshot store the panel renders.
 * @param ctx - the browser plugin context, for the Remote and Session services.
 * @returns the injected action face.
 */
export function cueFlowActions(
  state: SnapshotStore<CueFlowState>,
  ctx: ClientContext,
): Omit<CueFlowInjected, 'hooks'> {
  const refresh = (): void => {
    state.update((draft) => { draft.analyzing = true; delete draft.error })
    const sessionId = mainSession(ctx)
    if (sessionId === undefined) {
      state.update((draft) => {
        draft.analyzing = false
        draft.points = []
        draft.current = 0
        draft.error = 'not in a session'
      })
      return
    }
    void ctx.remote.workspaceFiles.list(sessionId as SessionId, '.').then((result) => {
      if (!result.ok) {
        state.update((draft) => {
          draft.analyzing = false
          draft.error = result.error.message
        })
        return
      }
      state.update((draft) => {
        draft.analyzing = false
        draft.points = pointsFromListing(result.value.entries)
        draft.current = wrap(draft.current, draft.points.length)
        delete draft.error
      })
    }).catch((error: unknown) => {
      state.update((draft) => {
        draft.analyzing = false
        draft.error = error instanceof Error ? error.message : String(error)
      })
    })
  }
  return {
    refresh,
    accept: (id) => {
      state.update((draft) => {
        const point = draft.points.find(candidate => candidate.id === id)
        if (point !== undefined) point.status = 'processed'
      })
    },
    reject: (id) => {
      state.update((draft) => {
        const point = draft.points.find(candidate => candidate.id === id)
        if (point !== undefined) point.status = 'processed'
      })
    },
    acceptAll: () => {
      state.update((draft) => {
        for (const point of draft.points) point.status = 'processed'
      })
    },
    move: (delta) => {
      state.update((draft) => { draft.current = wrap(draft.current + delta, draft.points.length) })
    },
    select: (index) => {
      state.update((draft) => { draft.current = wrap(index, draft.points.length) })
    },
  }
}
