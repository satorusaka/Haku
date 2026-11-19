import type { DisplayFrame, PublishedDisplay, WidgetState } from '@haku/contracts'

export type StateFrame = Extract<DisplayFrame, { type: 'display.state' }>
export type DisplayView = { config: PublishedDisplay; widgets: WidgetState[] }

export function staleWidgets(widgets: WidgetState[]): WidgetState[] {
  return widgets.map(({ instanceId, light }) => ({
    instanceId, powerAllowed: false,
    light: light.report ? { availability: 'stale', report: light.report } : { availability: 'unavailable', report: null },
  }))
}

export function revisionSync(options: {
  displayId: string
  load: (id: string, signal: AbortSignal) => Promise<PublishedDisplay>
  apply: (view: DisplayView | null) => void
  loading: () => void
  failed: () => void
}) {
  let configuration: PublishedDisplay | undefined
  let announcement: StateFrame | undefined
  let pending: { id: string; abort: AbortController } | undefined
  function stop() {
    announcement = undefined
    pending?.abort.abort()
    pending = undefined
  }

  return {
    seed(config?: PublishedDisplay) { configuration = config },
    stop,
    receive(state: StateFrame) {
      announcement = state
      const id = state.revisionId
      if (pending && pending.id !== id) {
        pending.abort.abort()
        pending = undefined
      }
      if (id === null) {
        configuration = undefined
        options.apply(null)
        return
      }
      if (configuration?.revisionId === id) {
        options.apply({ config: configuration, widgets: state.widgets })
        return
      }
      if (pending?.id === id) return
      options.loading()
      const requested = { id, abort: new AbortController() }
      pending = requested
      void options.load(id, requested.abort.signal).then((fetched) => {
        if (pending !== requested || announcement?.revisionId !== id) return
        pending = undefined
        if (fetched.revisionId !== id || fetched.displayId !== options.displayId) {
          options.failed()
          return
        }
        configuration = fetched
        options.apply({ config: fetched, widgets: announcement.widgets })
      }).catch(() => {
        if (pending !== requested) return
        pending = undefined
        options.failed()
      })
    },
  }
}
