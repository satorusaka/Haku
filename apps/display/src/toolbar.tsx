import { HakuIcon } from '@haku/renderer-react'
import { useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import { useHeading, type Heading } from './pager.tsx'
import { useToolbar } from './toolbar-state.ts'

// The display toolbar (ADR-029, HAK-414): previous, Home, page dots, Settings, next, floating at the bottom centre.
// It stays out of the way of the widgets under it:
// - a page change shows the page dots alone for a moment, and they never take a tap;
// - a swipe up from the bottom edge opens the whole toolbar, which closes after a few seconds or on the next tap
//   anywhere else, and that tap still reaches what it lands on;
// - keyboard use opens it, and keyboard focus keeps it open. A tapped button's focus doesn't.
// It keeps its own state, so showing and hiding it never re-renders the pages, which may be moving (HAK-846).
// On Settings and before any page is published it stays open, since it is the way out.

/** Shows the toolbar from outside it. */
export type ToolbarControls = { open(): void; dots(): void }

export function DisplayToolbar({ controls, swipeEnabled, live, heading, pages, onSettings, onMove, onHome, onOpenSettings }: {
  controls?: Ref<ToolbarControls>
  swipeEnabled: boolean
  live: boolean
  /** The position the pages are at or sliding to, over the published pages, then Settings. */
  heading: Heading
  pages: string[]
  onSettings: boolean
  onMove: (step: -1 | 1) => void
  onHome: () => void
  onOpenSettings: () => void
}) {
  const position = useHeading(heading)
  const toolbar = useToolbar({ pinned: !live || onSettings, swipeEnabled })
  const latest = useRef(toolbar)
  latest.current = toolbar
  useImperativeHandle(controls, () => ({ open: () => latest.current.open(), dots: () => latest.current.dots() }), [])
  // Every page change, however it came (a swipe, a key, Smart rotate, idle return), shows the dots.
  const shown = useRef(position)
  useEffect(() => {
    if (shown.current === position) return
    shown.current = position
    latest.current.dots()
  }, [position])
  const used = (action: () => void) => () => { action(); toolbar.open() }
  // The last shape shown, kept while the toolbar fades out so it doesn't change shape as it goes.
  const shape = useRef<'dots' | 'open'>('open')
  if (toolbar.mode !== 'hidden') shape.current = toolbar.mode
  // Appearing from hidden, it takes its shape at once and only fades in; the morph is for dots and the open bar.
  const previous = useRef(toolbar.mode)
  const appearing = previous.current === 'hidden' && toolbar.mode !== 'hidden'
  useEffect(() => {
    previous.current = toolbar.mode
    if (!appearing) return
    const frame = requestAnimationFrame(() => toolbar.nav.current?.removeAttribute('data-appearing'))
    return () => cancelAnimationFrame(frame)
  })
  return <nav ref={toolbar.nav} className="react-display-toolbar" data-mode={toolbar.mode} data-shape={shape.current} data-appearing={appearing || undefined} aria-label="Display controls"
    onFocus={event => { if (event.target.matches(':focus-visible')) toolbar.open() }}>
    {live && <button type="button" disabled={position <= 0} aria-label="Previous page" onClick={used(() => onMove(-1))}>
      <HakuIcon name="chevron_left" /></button>}
    {pages.length > 1 && <button type="button" aria-label="Home" onClick={used(onHome)}>
      {/* Fill marks where you are: Home on the first page, Settings on its page. */}
      <HakuIcon name="home" weight={position === 0 ? 'fill' : 'regular'} /></button>}
    {live && pages.length > 0 && <span className="react-display-dots" aria-hidden>
      {pages.map((id, at) => <span key={id} data-current={at === position || undefined} />)}
    </span>}
    <button type="button" aria-label="Settings" aria-pressed={onSettings} onClick={used(onOpenSettings)}>
      <HakuIcon name="settings" weight={onSettings ? 'fill' : 'regular'} /></button>
    {live && <button type="button" disabled={position >= pages.length} aria-label={position === pages.length - 1 ? 'Next: Settings' : 'Next page'}
      onClick={used(() => onMove(1))}><HakuIcon name="chevron_right" /></button>}
  </nav>
}
