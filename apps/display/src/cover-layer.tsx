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
`

/** How long a phase lasts, so a leaving cover is unmounted even when no transition event fires (hidden tab, low power). */
const duration = (motion: CoverMotion, phase: 'entering' | 'leaving') => motion === 'off' ? 0 : phase === 'entering' ? 280 : 220

/**
 * Renders `cover` (keyed by `id`) over the pages. When `id` changes the old cover fades out while the new one fades in
 * and rises slightly; reduced motion fades only, low power swaps at once.
 */
export function CoverLayer({ id, cover, motion, onTouch }: {
  id: string | undefined; cover: ReactNode; motion: CoverMotion
  /** A touch on the cover. Return true when it was used up (waking the screen saver). */
  onTouch?: () => boolean
}) {
  const [shown, setShown] = useState<{ id: string; node: ReactNode; phase: 'entering' | 'shown' | 'leaving' }[]>([])
  useEffect(() => {
    setShown(list => {
      const others = list.filter(item => item.id !== id).map(item => ({ ...item, phase: 'leaving' as const }))
      const kept = list.find(item => item.id === id)
      return id === undefined ? others : [...others, kept ? { ...kept, node: cover } : { id, node: cover, phase: motion === 'off' ? 'shown' as const : 'entering' as const }]
    })
  }, [id, cover, motion])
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
  return <>
    <style>{css}</style>
    {shown.map(item => <div key={item.id} className="cover-layer" data-cover={item.id} data-phase={item.phase} data-motion={motion}
      onPointerDownCapture={event => {
        if (item.phase === 'leaving' || !onTouch?.()) return
        event.stopPropagation()
        event.preventDefault()
        swallow.current = performance.now() + 600
      }}>
      {item.node}
    </div>)}
  </>
}
