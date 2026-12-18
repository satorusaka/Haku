// The cover layer's React side (doc 29, HAK-262): draws the showing cover above the pages with the cover transition,
// and keeps a leaving cover until its fade ends.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { HakuIcon } from '@haku/renderer-react'
import { swipeCloses } from './cover-runtime.ts'

export type CoverMotion = 'full' | 'reduced' | 'off'

const css = `
/* The theme canvas under a cover (doc 35). A cover page draws its own wallpaper, theme canvas or backdrop above it. */
.cover-layer { position:absolute; inset:0; z-index:10; display:grid; place-items:center; background:var(--hd-canvas,#0b0c0e); color:var(--hd-text,#fff); }
.cover-layer[data-motion="full"] { transition: opacity var(--hv3-dur-move,280ms) var(--hv3-ease-out,cubic-bezier(.23,1,.32,1)), transform var(--hv3-dur-move,280ms) var(--hv3-ease-out,cubic-bezier(.23,1,.32,1)); }
.cover-layer[data-motion="reduced"] { transition: opacity var(--hv3-dur-move,280ms) linear; }
.cover-layer[data-motion="full"][data-phase="entering"] { opacity:0; transform: translateY(1%) scale(.98); }
.cover-layer[data-motion="reduced"][data-phase="entering"] { opacity:0; }
.cover-layer[data-phase="leaving"] { opacity:0; pointer-events:none; transition-duration: var(--hv3-dur-base,220ms); }
.cover-layer[data-motion="off"] { transition:none; }
/* The swipe zone (doc 35, HAK-383): the full width of the bottom 48 px. Its bar casts a soft shadow so it shows over
   any background. */
.cover-handle { all:unset; position:absolute; left:0; right:0; bottom:0; height:48px; display:grid; place-items:end center; padding-bottom:8px; box-sizing:border-box; cursor:grab; touch-action:none; z-index:2; zoom:var(--hd-zoom,1); }
.cover-handle::after { content:""; position:relative; width:200px; height:5px; border-radius:3px; background:#fffc; box-shadow:0 1px 6px #00000059, 0 0 1px #00000040; }
.cover-handle:focus-visible::after { background:#fff; outline:2px solid currentColor; outline-offset:4px; }
/* The in-use pill (doc 35): a normal event while someone is using the display, at the top centre over the pages. */
.cover-pill { all:unset; box-sizing:border-box; position:absolute; top:12px; left:50%; z-index:11; transform:translateX(-50%); max-width:min(560px,calc((100% - 32px) / var(--hd-zoom,1))); zoom:var(--hd-zoom,1);
  display:flex; align-items:center; gap:12px; padding:10px 20px 10px 12px; border-radius:999px; background:#16181cf2; color:#fff; cursor:pointer; touch-action:none;
  box-shadow:0 8px 24px #0006; font-family:'Google Sans Flex Variable',system-ui,sans-serif; }
.cover-pill[data-motion="full"] { animation: cover-pill-in var(--hv3-dur-move,280ms) var(--hv3-ease-out,cubic-bezier(.23,1,.32,1)); }
.cover-pill[data-motion="reduced"] { animation: cover-pill-fade var(--hv3-dur-move,280ms) linear; }
@keyframes cover-pill-in { from { opacity:0; transform:translate(-50%,-16px) scale(.96); } }
@keyframes cover-pill-fade { from { opacity:0; } }
.cover-pill-dot { flex:none; width:28px; height:28px; border-radius:50%; background:var(--hd-key,#4fd1c5); display:grid; place-items:center; color:#0b0c0e; }
.cover-pill-dot svg { fill:currentColor; }
.cover-pill-text { display:grid; min-width:0; }
.cover-pill-title { font-size:16px; line-height:1.25; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.cover-pill-source { font-size:13px; line-height:1.25; color:#ffffffa3; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.cover-pill:focus-visible { outline:2px solid #fff; outline-offset:3px; }
/* The plain built-in cover lies on the theme canvas in the display's type (doc 35). */
.plain-cover { zoom:var(--hd-zoom,1); display:grid; gap:12px; justify-items:center; text-align:center; color:var(--hd-text,#fff); font-family:'Google Sans Flex Variable',system-ui,sans-serif; }
.plain-cover h1 { margin:0; font-weight:300; font-size:48px; line-height:1.1; }
.plain-cover-kind { margin:0; font:500 13px/1 'Google Sans Code Variable',ui-monospace,monospace; letter-spacing:.08em; text-transform:uppercase; color:var(--hd-label,#ffffffa3); }
.plain-cover-detail { margin:0; font-size:20px; line-height:1.3; color:var(--hd-label,#ffffffa3); }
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
 * and rises slightly; reduced motion fades only, low power swaps at once.
 */
export function CoverLayer({ id, cover, motion }: { id: string | undefined; cover: ReactNode; motion: CoverMotion }) {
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
  return <>
    <style>{css}</style>
    {shown.map(item => <div key={item.id} className="cover-layer" data-cover={item.id} data-phase={item.phase} data-motion={motion}>
      {item.node}
    </div>)}
  </>
}

/**
 * The system swipe zone every dismissible cover gets (doc 29, doc 35): the full width of the bottom 48 px. The cover
 * follows the finger up; past a quarter of its height, or a flick, it closes, else it springs back. A tap does nothing,
 * so a stray touch near the bottom edge never closes it.
 * Reduced motion and low power don't follow the finger: the release decides and the cover fades. Horizontal swipes do
 * nothing. Screen readers and keyboards get a Close button.
 */
export function HandleBar({ onClose }: { onClose: () => void }) {
  const drag = useRef<{ x: number; y: number; at: number; dy: number; velocity: number; layer: HTMLElement | null; follow: boolean; vertical?: boolean } | undefined>(undefined)
  function move(dy: number) {
    const current = drag.current
    if (!current?.layer || !current.follow) return
    current.layer.style.transition = 'none'
    current.layer.style.transform = dy < 0 ? `translateY(${dy}px)` : ''
  }
  return <button type="button" className="cover-handle" aria-label="Close"
    onPointerDown={event => {
      const layer = event.currentTarget.closest<HTMLElement>('.cover-layer')
      drag.current = { x: event.clientX, y: event.clientY, at: event.timeStamp, dy: 0, velocity: 0, layer, follow: layer?.dataset.motion === 'full' }
      event.currentTarget.setPointerCapture(event.pointerId)
    }}
    onPointerMove={event => {
      const current = drag.current
      if (!current) return
      const dx = event.clientX - current.x, dy = event.clientY - current.y
      if (current.vertical === undefined && Math.hypot(dx, dy) > 8) current.vertical = Math.abs(dy) >= Math.abs(dx)
      if (!current.vertical) return
      const elapsed = Math.max(1, event.timeStamp - current.at)
      current.velocity = (dy - current.dy) / elapsed
      current.at = event.timeStamp
      current.dy = dy
      move(Math.min(0, dy))
    }}
    onPointerCancel={() => { move(0); drag.current = undefined }}
    onPointerUp={event => {
      const current = drag.current
      drag.current = undefined
      if (!current) return
      const dy = event.clientY - current.y, dx = event.clientX - current.x
      const height = current.layer?.clientHeight || window.innerHeight
      const closes = Math.hypot(dx, dy) >= 8 && current.vertical === true && swipeCloses(dy, height, current.velocity)
      if (current.layer && current.follow) {
        // Carry on up off the screen, or spring back to rest.
        const layer = current.layer
        layer.style.transition = 'transform var(--hv3-dur-move,280ms) var(--hv3-ease-out,cubic-bezier(.23,1,.32,1)), opacity var(--hv3-dur-base,220ms) linear'
        layer.style.transform = closes ? 'translateY(-100%)' : ''
        // After springing back, hand the layer's transitions back to its stylesheet.
        if (!closes) setTimeout(() => { layer.style.transition = '' }, 320)
      }
      if (closes) onClose()
    }}
    onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onClose() } }} />
}

/**
 * A normal event while someone is using the display (doc 35, HAK-383): a pill at the top centre instead of the full
 * cover. Tap it to open the cover; swipe it up to dismiss the occurrence.
 */
/** The pill's glyph per event kind; other kinds get a bell. */
const pillIcons: Record<string, string> = { 'media.playing': 'music_note', 'calendar.starting': 'calendar_today', 'safety.smoke': 'local_fire_department' }

export function CoverPill({ kind, title, source, motion, onOpen, onDismiss }: { kind: string; title: string; source: string; motion: CoverMotion; onOpen: () => void; onDismiss: () => void }) {
  const start = useRef<{ x: number; y: number } | undefined>(undefined)
  return <button type="button" className="cover-pill" data-motion={motion} aria-label={`${title}, ${source}. Open`}
    onPointerDown={event => { start.current = { x: event.clientX, y: event.clientY }; event.currentTarget.setPointerCapture(event.pointerId) }}
    onPointerMove={event => {
      const from = start.current
      if (!from || motion !== 'full') return
      const dy = Math.min(0, event.clientY - from.y)
      // The pill is drawn at the display zoom, so a finger's px are its px over the zoom.
      const zoom = Number(getComputedStyle(event.currentTarget).getPropertyValue('--hd-zoom')) || 1
      event.currentTarget.style.transform = `translate(-50%, ${dy / zoom}px)`
    }}
    onPointerUp={event => {
      const from = start.current
      start.current = undefined
      event.currentTarget.style.transform = ''
      if (!from) return
      const dx = event.clientX - from.x, dy = event.clientY - from.y
      if (Math.hypot(dx, dy) < 8) onOpen()
      else if (dy < -24 && Math.abs(dy) > Math.abs(dx)) onDismiss()
    }}
    onPointerCancel={event => { start.current = undefined; event.currentTarget.style.transform = '' }}>
    <span className="cover-pill-dot" aria-hidden><HakuIcon name={pillIcons[kind] ?? 'notifications'} width={18} height={18} /></span>
    <span className="cover-pill-text"><span className="cover-pill-title">{title}</span><span className="cover-pill-source">{source}</span></span>
  </button>
}
