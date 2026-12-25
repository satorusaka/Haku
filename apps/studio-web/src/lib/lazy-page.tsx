import { lazy, useState, type ComponentType } from "react"

export type LazyPage = ComponentType & {
  /** Downloads the page's code ahead of the click. */
  preload: () => Promise<unknown>
}

/**
 * A page in its own code file. Once its code is here (`preload`) it renders at once: React's own `lazy` would still
 * show the loading fallback for a moment, even with nothing left to wait for.
 */
export function lazyPage(load: () => Promise<ComponentType>): LazyPage {
  let loaded: ComponentType | undefined
  let loading: Promise<{ default: ComponentType }> | undefined
  const start = () => loading ??= load().then(
    component => ({ default: loaded = component }),
    (error: unknown) => { loading = undefined; throw error },
  )
  const Waiting = lazy(start)
  function Page() {
    // Kept for as long as the page is open, so it isn't rebuilt when its code arrives.
    const [Component] = useState<ComponentType>(() => loaded ?? Waiting)
    return <Component />
  }
  return Object.assign(Page, { preload: start })
}
