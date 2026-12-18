import { withGroupMembers } from '@haku/contracts'
import type { V1DisplayStreamFrame as V1DisplayStreamFrame, V1RuntimeSnapshot as V1RuntimeSnapshot } from '@haku/contracts'

type SyncFrame = Extract<V1DisplayStreamFrame, { type: 'sync' }>
type StateFrame = Extract<V1DisplayStreamFrame, { type: 'state' }>
type Pending = { revisionId: string; version: number; abort: AbortController; state?: StateFrame }

/** A state frame's drawings join the ones already loaded (HAK-300), so the cached snapshot keeps them all. */
function withIcons(base: { icons?: V1RuntimeSnapshot['icons'] } | undefined, frame: StateFrame) {
  const icons = { ...base?.icons, ...frame.icons }
  return Object.keys(icons).length ? { icons } : {}
}

type WidgetState = V1RuntimeSnapshot['widgets'][number]

/**
 * The widget states in `next`, with each one that is the same as before swapped for the earlier object. A state frame
 * carries every widget on the display, usually with one or two changed: keeping the rest identical lets their tiles skip
 * rendering, where a whole new set re-rendered every tile on each frame (200 ms and more on a kiosk).
 */
export function shareUnchanged(previous: readonly WidgetState[] | undefined, next: WidgetState[]): WidgetState[] {
  if (!previous?.length) return next
  const before = new Map(previous.map(widget => [widget.instanceId, widget]))
  let same = previous.length === next.length
  const shared = next.map((widget, index) => {
    const old = before.get(widget.instanceId)
    const kept = old && (old === widget || JSON.stringify(old) === JSON.stringify(widget)) ? old : widget
    if (kept !== previous[index]) same = false
    return kept
  })
  return same ? previous as WidgetState[] : shared
}

export function v1Sync(options: {
  load: (revisionId: string, signal: AbortSignal) => Promise<V1RuntimeSnapshot>
  /** `fresh` is false when only a state frame's widgets changed: the rest, Smart rotate navigation included, is as last loaded. */
  apply: (snapshot: V1RuntimeSnapshot | null, fresh: boolean) => void
  loading: () => void
  failed: (error?: unknown) => void
}) {
  let pending: Pending | undefined
  let current: V1RuntimeSnapshot | undefined

  function cancelLoad() {
    pending?.abort.abort()
    pending = undefined
  }

  // Snapshots and state frames carry each group's members once; the widgets on screen get them in their inputs.
  function apply(snapshot: V1RuntimeSnapshot, fresh: boolean) {
    const next = withGroupMembers(snapshot)
    current = { ...next, widgets: shareUnchanged(current?.widgets, next.widgets) }
    options.apply(current, fresh)
  }

  return {
    stop() {
      cancelLoad()
      current = undefined
    },
    receive(frame: SyncFrame | StateFrame) {
      if (frame.type === 'state') {
        if (pending) {
          if (pending.revisionId === frame.revisionId && (!pending.state || pending.state.projectionVersion < frame.projectionVersion)) {
            // A frame that wins over an earlier one keeps that one's drawings too.
            pending.state = { ...frame, ...withIcons(pending.state, frame) }
          }
        } else if (current?.revisionId === frame.revisionId && current.projectionVersion < frame.projectionVersion) {
          apply({ ...current, projectionVersion: frame.projectionVersion, widgets: frame.widgets, members: frame.members, ...withIcons(current, frame) }, false)
        }
        return
      }

      cancelLoad()
      if (!frame.revisionId) {
        current = undefined
        options.apply(null, true)
        return
      }
      const version = current?.revisionId === frame.revisionId
        ? Math.max(current.projectionVersion, frame.projectionVersion)
        : frame.projectionVersion
      const loading: Pending = { revisionId: frame.revisionId, version, abort: new AbortController() }
      pending = loading
      // A sync for the revision on screen (leaving a Smart rotate page ends the rotation) reloads quietly: the widgets
      // keep their state and nothing is marked loading until the snapshot arrives.
      if (current?.revisionId !== frame.revisionId) options.loading()
      void options.load(loading.revisionId, loading.abort.signal).then(snapshot => {
        if (pending !== loading) return
        pending = undefined
        if (snapshot.revisionId !== loading.revisionId) {
          options.failed()
          return
        }
        const state = loading.state
        const complete = state && state.projectionVersion > snapshot.projectionVersion
          ? { ...snapshot, projectionVersion: state.projectionVersion, widgets: state.widgets, members: state.members, ...withIcons(snapshot, state) }
          : snapshot
        if (complete.projectionVersion < loading.version) {
          options.failed()
          return
        }
        apply(complete, true)
      }).catch(error => {
        if (pending !== loading) return
        pending = undefined
        options.failed(error)
      })
    },
  }
}
