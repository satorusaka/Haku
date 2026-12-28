import { useEffect, type ReactNode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './coss.css'
import './site.css'

/** Starts a page of text. A build has its HTML in the file already; in development the page starts empty. */
export function mount(page: ReactNode) {
  const app = document.getElementById('app')!
  if (app.firstElementChild) hydrateRoot(app, page)
  else createRoot(app).render(page)
}
/** A browser puts a page back where it was before its widgets give it its length, so the page does it once they have. The same goes for a link to a part of it. */
function Placed({ children }: { children: ReactNode }) {
  useEffect(() => {
    history.scrollRestoration = 'manual'
    const key = 'scroll ' + location.pathname,
      [visit] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
    if (visit && visit.type !== 'navigate')
      requestAnimationFrame(() => scrollTo({ top: Number(sessionStorage.getItem(key)), behavior: 'instant' }))
    // The widgets take their sizes in the first frame.
    else if (location.hash)
      requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' })))
    const keep = () => sessionStorage.setItem(key, String(scrollY))
    addEventListener('pagehide', keep)
    return () => removeEventListener('pagehide', keep)
  }, [])
  return children
}
/**
 * Starts a page of widgets, drawn afresh over the prerendered one rather than hydrated: the look and the widgets' sizes
 * depend on the browser.
 */
export const draw = (page: ReactNode) => createRoot(document.getElementById('app')!).render(<Placed>{page}</Placed>)
/** What the build or the Worker put in this page for it to show. */
export const given = () => JSON.parse(document.getElementById('data')!.textContent!)
