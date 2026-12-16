// The cover layer's React side (doc 29, HAK-262): draws the showing cover above the pages with the cover transition,
// keeps a leaving cover until its fade ends, and stops the touch that wakes the screen saver from reaching the page.
import { useEffect, useRef, useState, type ReactNode } from 'react'

export type CoverMotion = 'full' | 'reduced' | 'off'

const css = `
.cover-layer { position:absolute; inset:0; z-index:10; display:grid; place-items:center; background:var(--cover-backdrop,#101113); }
.cover-layer[data-motion="full"] { transition: opacity var(--hv3-dur-move,280ms) var(--hv3-ease-out,cubic-bezier(.23,1,.32,1)), transform var(--hv3-dur-move,280ms) var(--hv3-ease-out,cubic-bezier(.23,1,.32,1)); }
.cover-layer[data-motion="reduced"] { transition: opacity var(--hv3-dur-move,280ms) linear; }
.cover-layer[data-motion="full"][data-phase="entering"] { opacity:0; transform: translateY(1%) scale(.98); }
.cover-layer[data-motion="reduced"][data-phase="entering"] { opacity:0; }
.cover-layer[data-phase="leaving"] { opacity:0; pointer-events:none; transition-duration: var(--hv3-dur-base,220ms); }
.cover-layer[data-motion="off"] { transition:none; }
/* The screen saver stays mounted and laid out while it waits, so opening it is only a fade (the Pi froze ~250 ms
   mounting it on entry). Visibility flips at the start of a fade in and at the end of a fade out. */
.cover-layer[data-phase="standby"] { opacity:0; visibility:hidden; pointer-events:none; transition-property:opacity,transform,visibility; transition-duration:var(--hv3-dur-base,220ms); }
.cover-layer[data-motion="full"][data-phase="standby"] { transform: translateY(1%) scale(.98); }
.cover-layer[data-phase="standby"][data-motion="off"] { transition:none; }
.cover-handle { all:unset; position:absolute; left:50%; bottom:0; transform:translateX(-50%); width:200px; height:44px; display:grid; place-items:center; cursor:pointer; touch-action:none; }
.cover-handle::before { content:""; width:134px; height:5px; border-radius:3px; background:currentColor; opacity:.55; }
.cover-handle:focus-visible::before { opacity:1; outline:2px solid currentColor; outline-offset:4px; }
.plain-cover { display:grid; gap:12px; justify-items:center; text-align:center; color:#e8eaee; }
.plain-cover h1 { margin:0; font:300 48px/1.1 system-ui; }
.plain-cover-kind { margin:0; font:500 13px/1 ui-monospace,monospace; letter-spacing:.08em; text-transform:uppercase; opacity:.6; }
.plain-cover-detail { margin:0; font:400 20px/1.3 system-ui; opacity:.8; }
/* An alarm (HAK-264) fills the layer in a steady warning red; no pulsing, so it reads at a glance without strobing. */
.cover-layer:has(.plain-cover[data-critical]) { background:#7a1712; }
.plain-cover[data-critical] { color:#fff; }
.plain-cover[data-critical] .plain-cover-kind { opacity:.85; }
.plain-cover[data-critical] h1 { font-weight:500; font-size:64px; }
`

/** How long a phase lasts, so a leaving cover is unmounted even when no transition event fires (hidden tab, low power). */
const duration = (motion: CoverMotion, phase: 'entering' | 'leaving') => motion === 'off' ? 0 : phase === 'entering' ? 280 : 220

/**
 * Renders `cover` (keyed by `id`) over the pages. When `id` changes the old cover fades out while the new one fades in
 * and rises slightly; reduced motion fades only, low power swaps at once. `standby` is a cover kept mounted but hidden
 * (the screen saver): it shows, with the same fade, while `id` is its id.
 */
export function CoverLayer({ id, cover, motion, onTouch, standby }: {
  id: string | undefined; cover: ReactNode; motion: CoverMotion
  standby?: { id: string; node: ReactNode }
  /** A touch on the cover. Return true when it was used up (waking the screen saver). */
  onTouch?: () => boolean
}) {
  const [shown, setShown] = useState<{ id: string; node: ReactNode; phase: 'entering' | 'shown' | 'leaving' }[]>([])
  const standing = standby !== undefined && id === standby.id
  const coverId = standing ? undefined : id
  useEffect(() => {
    const id = coverId
    setShown(list => {
      const others = list.filter(item => item.id !== id).map(item => ({ ...item, phase: 'leaving' as const }))
      const kept = list.find(item => item.id === id)
      return id === undefined ? others : [...others, kept ? { ...kept, node: cover } : { id, node: cover, phase: motion === 'off' ? 'shown' as const : 'entering' as const }]
    })
  }, [coverId, cover, motion])
  useEffect(() => {
    // Let the entering frame paint before moving to shown, then drop leaving covers after their fade.
    const frame = requestAnimationFrame(() => requestAnimationFrame(() =>
      setShown(list => list.some(item => item.phase === 'entering') ? list.map(item => item.phase === 'entering' ? { ...item, phase: 'shown' } : item) : list)))
    const leaving = shown.some(item => item.phase === 'leaving')
    const timer = leaving ? setTimeout(() => setShown(list => list.filter(item => item.phase !== 'leaving')), duration(motion, 'leaving') + 50) : undefined
    return () => { cancelAnimationFrame(frame); if (timer) clearTimeout(timer) }
  }, [shown, motion])
  // The touch that wakes the screen saver ends here: its click must not reach the page that is revealed under it.
  const swallow = useRef(0)
  useEffect(() => {
    function stop(event: Event) {
      if (performance.now() < swallow.current) { event.stopPropagation(); event.preventDefault() }
    }
    window.addEventListener('click', stop, true)
    window.addEventListener('pointerup', stop, true)
    return () => { window.removeEventListener('click', stop, true); window.removeEventListener('pointerup', stop, true) }
  }, [])
  const touched = (leaving: boolean) => (event: { stopPropagation(): void; preventDefault(): void }) => {
    if (leaving || !onTouch?.()) return
    event.stopPropagation()
    event.preventDefault()
    swallow.current = performance.now() + 600
  }
  return <>
    <style>{css}</style>
    {standby && <div key={`standby:${standby.id}`} className="cover-layer" data-cover={standing ? standby.id : undefined}
      data-phase={standing ? 'shown' : 'standby'} data-motion={motion} aria-hidden={standing ? undefined : true} inert={!standing}
      onPointerDownCapture={touched(!standing)}>
      {standby.node}
    </div>}
    {shown.map(item => <div key={item.id} className="cover-layer" data-cover={item.id} data-phase={item.phase} data-motion={motion}
      onPointerDownCapture={touched(item.phase === 'leaving')}>
      {item.node}
    </div>)}
  </>
}

/**
 * The system handle bar every dismissible cover gets (doc 29): tap it or swipe up from it to close. Screen readers and
 * keyboards get a Close button. Critical covers and the screen saver don't show it.
 */
export function HandleBar({ onClose }: { onClose: () => void }) {
  const start = useRef<number | undefined>(undefined)
  return <button type="button" className="cover-handle" aria-label="Close"
    onPointerDown={event => { start.current = event.clientY; event.currentTarget.setPointerCapture(event.pointerId) }}
    onPointerUp={event => {
      const from = start.current
      start.current = undefined
      // A tap or an upward swipe closes; a drag down does nothing.
      if (from === undefined || event.clientY - from < 12) onClose()
    }}
    onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onClose() } }} />
}
