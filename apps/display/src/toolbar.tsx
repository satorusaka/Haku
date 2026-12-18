import { HakuIcon } from '@haku/renderer-react'
import type { useToolbar } from './toolbar-state.ts'

// The display toolbar (ADR-029, HAK-414): previous, Home, page dots, Settings, next, floating at the bottom centre.
// It stays out of the way of the widgets under it:
// - a page change shows the page dots alone for a moment, and they never take a tap;
// - a swipe up from the bottom edge opens the whole toolbar, which closes after a few seconds or on the next tap
//   anywhere else, and that tap still reaches what it lands on;
// - keyboard use opens it, and keyboard focus keeps it open. A tapped button's focus doesn't.
// On Settings and before any page is published it stays open, since it is the way out.

export function DisplayToolbar({ toolbar, live, position, pages, onSettings, onMove, onHome, onOpenSettings }: {
  toolbar: ReturnType<typeof useToolbar>
  live: boolean
  /** The current position over the published pages, then Settings. */
  position: number
  pages: string[]
  onSettings: boolean
  onMove: (step: -1 | 1) => void
  onHome: () => void
  onOpenSettings: () => void
}) {
  const used = (action: () => void) => () => { action(); toolbar.open() }
  return <nav ref={toolbar.nav} className="react-display-toolbar" data-mode={toolbar.mode} aria-label="Display controls"
    onFocus={event => { if (event.target.matches(':focus-visible')) toolbar.open() }}>
    {live && <button type="button" disabled={position <= 0} aria-label="Previous page" onClick={used(() => onMove(-1))}>
      <HakuIcon name="chevron_left" /></button>}
    {pages.length > 1 && <button type="button" aria-label="Home" onClick={used(onHome)}>
      {/* Fill marks where you are: Home on the first page, Settings on its page. */}
      <HakuIcon name="home" weight={position === 0 && !onSettings ? 'fill' : 'regular'} /></button>}
    {live && pages.length > 0 && <span className="react-display-dots" aria-hidden>
      {pages.map((id, at) => <span key={id} data-current={at === position || undefined} />)}
    </span>}
    <button type="button" aria-label="Settings" aria-pressed={onSettings} onClick={used(onOpenSettings)}>
      <HakuIcon name="settings" weight={onSettings ? 'fill' : 'regular'} /></button>
    {live && <button type="button" disabled={position >= pages.length} aria-label={position === pages.length - 1 ? 'Next: Settings' : 'Next page'}
      onClick={used(() => onMove(1))}><HakuIcon name="chevron_right" /></button>}
  </nav>
}
