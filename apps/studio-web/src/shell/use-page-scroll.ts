import { useEffect, useLayoutEffect, useRef } from "react"
import { NavigationType, useLocation, useNavigationType } from "react-router"

const storage = "haku.studio.scroll"
let saved: Record<string, number> | undefined
function positions() {
  if (saved) return saved
  try { return saved = JSON.parse(sessionStorage.getItem(storage) ?? "{}") as Record<string, number> } catch { return saved = {} }
}

/**
 * A new page starts at its top; Back, Forward and a reload return to where it was. Changing a filter or tab keeps the
 * address's page, so it keeps the scroll too.
 */
export function usePageScroll() {
  const { key, pathname } = useLocation()
  const action = useNavigationType()
  const shown = useRef<string>(undefined)

  useEffect(() => {
    const before = history.scrollRestoration
    history.scrollRestoration = "manual"
    const keep = () => { try { sessionStorage.setItem(storage, JSON.stringify(positions())) } catch { /* Optional. */ } }
    window.addEventListener("pagehide", keep)
    return () => { history.scrollRestoration = before; window.removeEventListener("pagehide", keep) }
  }, [])

  useLayoutEffect(() => {
    const samePage = shown.current === pathname
    shown.current = pathname
    if (action === NavigationType.Pop) window.scrollTo(0, positions()[key] ?? 0)
    else if (!samePage) window.scrollTo(0, 0)
    const record = () => { positions()[key] = window.scrollY }
    window.addEventListener("scroll", record, { passive: true })
    return () => window.removeEventListener("scroll", record)
  }, [key, pathname, action])
}
