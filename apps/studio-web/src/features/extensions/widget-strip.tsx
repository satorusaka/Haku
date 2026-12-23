import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons"
import { referenceProfile } from "@haku/contracts"
import type { WidgetManifest, WidgetRegistry } from "@haku/contracts/widgets"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { defaultFootprint, footprintsFor, isFullPageWidget, tileEnvironment, type CatalogEntry } from "@/features/editor/catalog"
import { WidgetRegistryContext } from "@/features/editor/registry"
import { WidgetThumbnail } from "@/features/editor/widget-picker"
import { cn } from "@/lib/utils"

type Slide = { entry: CatalogEntry; size?: { cols: number; rows: number }; width: number; height: number; label: string }
const gap = 28
const pixelsPerSecond = 24
const captionHeight = 34
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches

function slide(widget: WidgetManifest, wide: boolean): Slide | null {
  const entry: CatalogEntry = { id: widget.key, key: widget.key, title: widget.title, manifest: widget }
  if (isFullPageWidget(entry)) {
    // WidgetThumbnail draws a Full Page widget at 0.4 of the scale it's given.
    const { width, height } = tileEnvironment(referenceProfile, 0, 0)
    return wide ? null : { entry, width: width * 0.4, height: height * 0.4, label: "Full Page" }
  }
  const sizes = footprintsFor(entry)
  const usual = defaultFootprint(sizes)
  const size = wide ? sizes.find(({ cols, rows }) => cols === 4 && rows === 2) : usual
  if (!size || (wide && size.cols === usual.cols && size.rows === usual.rows)) return null
  const { width, height } = tileEnvironment(referenceProfile, size.cols, size.rows)
  return { entry, size, width, height, label: `${size.cols}×${size.rows}` }
}

/**
 * An extension's widgets in a strip that drifts from left to right until someone takes over: an arrow, a drag, a
 * sideways scroll or keyboard focus stops the drift for good. Widgets that already fit stand still in the middle.
 */
export function WidgetStrip({ widgets, registry, className }: { widgets: WidgetManifest[]; registry?: WidgetRegistry; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLUListElement>(null)
  const drift = useRef<Animation>(null)
  const [room, setRoom] = useState({ width: 0, height: 0 })
  const [taken, setTaken] = useState(false)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setRoom({ width: entry!.contentRect.width, height: entry!.contentRect.height }))
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])
  const slides = [false, true].flatMap(wide => widgets.flatMap(widget => slide(widget, wide) ?? []))
  // One scale for every slide, so the widgets keep their sizes next to each other and the tallest fills the height.
  const scale = Math.min(1.5, Math.max(0.3, (room.height - captionHeight) / Math.max(1, ...slides.map(item => item.height))))
  const loop = slides.reduce((sum, item) => sum + item.width * scale + gap, 0)
  const loops = room.width > 0 && loop > room.width

  useEffect(() => {
    if (!loops || taken || calm()) return
    const animation = track.current!.animate([{ transform: `translateX(${-loop}px)` }, { transform: "translateX(0)" }],
      { duration: loop / pixelsPerSecond * 1000, iterations: Infinity })
    drift.current = animation
    // Only a strip on screen moves.
    const observer = new IntersectionObserver(([entry]) => entry!.isIntersecting ? animation.play() : animation.pause())
    observer.observe(box.current!)
    return () => { observer.disconnect(); animation.cancel() }
  }, [loops, taken, loop])

  /** Hands the strip over where it is: the drift's offset becomes the scroll position. */
  function take() {
    if (taken || !loops) return
    const offset = new DOMMatrix(getComputedStyle(track.current!).transform).m41
    drift.current?.cancel()
    box.current!.scrollLeft += -offset
    setTaken(true)
  }
  /** Back to the middle copy, so the strip never ends. */
  function wrap() {
    const list = box.current!
    if (!taken) return
    if (list.scrollLeft < loop * 0.4) list.scrollLeft += loop
    else if (list.scrollLeft > loop * 1.6) list.scrollLeft -= loop
  }
  function move(direction: 1 | -1) {
    take()
    const list = box.current!
    const middle = list.scrollLeft + list.clientWidth / 2
    const centres = [...track.current!.children].map(item => (item as HTMLElement).offsetLeft + (item as HTMLElement).offsetWidth / 2)
    const next = direction > 0 ? centres.find(centre => centre > middle + 8) : centres.findLast(centre => centre < middle - 8)
    if (next !== undefined) list.scrollBy({ left: next - middle, behavior: calm() ? "auto" : "smooth" })
  }
  const arrow = "absolute top-1/2 z-10 -translate-y-1/2 rounded-full bg-background! shadow-md"
  return <WidgetRegistryContext.Provider value={registry}>
    <div className={cn("relative min-w-0 [--fade:min(22%,14rem)]", className)}>
      <div ref={box} onWheel={event => { if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) take() }} onPointerDown={take} onFocus={take} onScrollEnd={wrap}
        style={loops ? { maskImage: "linear-gradient(to right, transparent, #000 var(--fade), #000 calc(100% - var(--fade)), transparent)" } : undefined}
        className={cn("h-full overflow-y-hidden [scrollbar-width:none]", loops ? "overflow-x-auto" : "overflow-x-hidden")}>
        <ul ref={track} aria-label="Widget previews" className={cn("flex h-full w-max items-center", !loops && "min-w-full justify-center")} style={{ gap }}>
          {room.height > 0 && Array.from({ length: loops ? 3 : 1 }, (_, copy) => slides.map((item, index) =>
            <li key={`${copy}-${index}`} aria-hidden={copy > 0 || undefined} className="grid shrink-0 gap-2.5">
              <WidgetThumbnail entry={item.entry} scale={scale} footprint={item.size} />
              <span className="h-6 truncate text-xs leading-6 text-haku-secondary" style={{ maxWidth: item.width * scale }}>
                <span className="text-foreground">{item.entry.title}</span> · {item.label}
              </span>
            </li>))}
        </ul>
      </div>
      {loops && <>
        <Button variant="outline" size="icon" aria-label="Previous widget" className={cn(arrow, "left-4")} onClick={() => move(-1)}><StudioIcon icon={ArrowLeft01Icon} aria-hidden /></Button>
        <Button variant="outline" size="icon" aria-label="Next widget" className={cn(arrow, "right-4")} onClick={() => move(1)}><StudioIcon icon={ArrowRight01Icon} aria-hidden /></Button>
      </>}
    </div>
  </WidgetRegistryContext.Provider>
}
