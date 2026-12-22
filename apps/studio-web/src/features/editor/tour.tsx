import { useEffect, useRef, useState, type CSSProperties } from "react"
import { Button } from "@/components/ui/button"

type Rect = { left: number; top: number; width: number; height: number }
/** What to ring, cut to the part that shows when it scrolls inside something. */
type Step = { find: string; within?: string; title: string; text: string; side: "inside" | "top" | "left" | "bottom" }

/** The editor's quick tour (HAK-533): four things to know before the first publish. The page stays usable under it. */
const steps = [
  { find: ".display-bezel-screen", within: ".editor-canvas-column", title: "This is your page", text: "Drag a widget to move it. Pull its corner to resize.", side: "inside" },
  { find: "[aria-label='Canvas tools']", title: "Add more here", text: "Widgets, and more pages to swipe between.", side: "top" },
  { find: "aside[aria-label$='inspector']", title: "Change how it looks", text: "Select a widget to pick its device, style and size.", side: "left" },
  { find: "[data-tour='publish']", title: "Put it on the screen", text: "Nothing changes on the screen until you publish.", side: "bottom" },
] satisfies Step[] as Step[]

const seenKey = "haku.editor-tour"
export const tourSeen = () => { try { return localStorage.getItem(seenKey) !== null } catch { return false } }
const markSeen = () => { try { localStorage.setItem(seenKey, "1") } catch { /* Private browsing: it may show again. */ } }

const width = 288, gap = 16, pad = 6
const clamp = (value: number, high: number) => Math.max(12, Math.min(value, high))
function beside(rect: Rect, side: Step["side"]): CSSProperties {
  const right = innerWidth - width - 12
  switch (side) {
    case "top": return { left: clamp(rect.left + rect.width / 2 - width / 2, right), bottom: innerHeight - rect.top + gap }
    case "bottom": return { left: clamp((rect.left + rect.width) - width, right), top: (rect.top + rect.height) + gap }
    case "left": return { left: clamp(rect.left - width - gap, right), top: rect.top + 72 }
    case "inside": return { left: clamp((rect.left + rect.width) - width - 24, right), top: clamp((rect.top + rect.height) - 190, innerHeight - 240) }
  }
}

function targetOf({ find, within }: Step): Rect | null {
  const target = document.querySelector(find)?.getBoundingClientRect()
  if (!target) return null
  const frame = within ? document.querySelector(within)?.getBoundingClientRect() ?? target : target
  const left = Math.max(target.left, frame.left), top = Math.max(target.top, frame.top)
  return { left, top, width: Math.min(target.right, frame.right) - left, height: Math.min(target.bottom, frame.bottom) - top }
}

export function EditorTour({ onEnd }: { onEnd: () => void }) {
  const [index, setIndex] = useState(0)
  const [rect, setRect] = useState<Rect | null>(null)
  const card = useRef<HTMLElement>(null)
  const step = steps[index]!
  const placed = rect !== null
  // The canvas moves with zoom, selection and window size, so the ring keeps following its target.
  useEffect(() => {
    let frame = 0
    const follow = () => {
      const next = targetOf(step)
      setRect(current => current && next && current.left === next.left && current.top === next.top && current.width === next.width && current.height === next.height ? current : next)
      frame = requestAnimationFrame(follow)
    }
    follow()
    return () => cancelAnimationFrame(frame)
  }, [step])
  useEffect(() => { if (placed) card.current?.focus() }, [index, placed])
  function end() { markSeen(); onEnd() }
  if (!rect) return null
  // Something cut off by its frame is ringed inside it.
  const inset = step.within ? -2 : pad
  const last = index === steps.length - 1
  return <>
    <div aria-hidden className="pointer-events-none fixed z-40 rounded-2xl outline-2 outline-cta transition-all duration-300 motion-reduce:transition-none"
      style={{ left: rect.left - inset, top: rect.top - inset, width: rect.width + inset * 2, height: rect.height + inset * 2, boxShadow: "0 0 0 200vmax rgb(0 0 0 / 45%)" }} />
    <section ref={card} role="dialog" aria-label={step.title} tabIndex={-1} onKeyDown={event => { if (event.key === "Escape") end() }}
      className="fixed z-50 grid gap-1 rounded-xl border border-haku-divider bg-popover p-4 text-sm text-popover-foreground shadow-xl outline-none" style={{ width, ...beside(rect, step.side) }}>
      <h2 className="text-base">{step.title}</h2>
      <p className="text-haku-secondary">{step.text}</p>
      <div className="mt-3 flex items-center gap-2">
        <span className="me-auto font-mono text-xs text-haku-tertiary">{index + 1} / {steps.length}</span>
        {!last && <Button variant="ghost" size="sm" onClick={end}>Skip</Button>}
        <Button variant="jade" size="sm" onClick={() => last ? end() : setIndex(index + 1)}>{last ? "Got it" : "Next"}</Button>
      </div>
    </section>
  </>
}
