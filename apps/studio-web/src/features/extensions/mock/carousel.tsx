// THROWAWAY MOCK. A strip of widgets that drifts by itself until someone takes over.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons"
import { referenceProfile } from "@haku/contracts"
import type { WidgetManifest } from "@haku/contracts/widgets"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { tileEnvironment } from "@/features/editor/catalog"
import { WidgetThumbnail } from "@/features/editor/widget-picker"
import { cn } from "@/lib/utils"

export type Slide = { widget: WidgetManifest; cols: number; rows: number; caption?: ReactNode }
const gap = 28, speed = 24 // px a second

export function Carousel({ slides, className, label }: { slides: Slide[]; className?: string; label: string }) {
  const box = useRef<HTMLDivElement>(null), track = useRef<HTMLUListElement>(null), drift = useRef<Animation>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [taken, setTaken] = useState(false)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry!.contentRect.width, height: entry!.contentRect.height }))
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])
  // One scale for every slide, from the tallest, so the widgets keep their relative sizes and fill the height.
  const env = slides.map(slide => tileEnvironment(referenceProfile, slide.cols, slide.rows))
  const captions = slides.some(slide => slide.caption) ? 34 : 0
  const scale = Math.min(1.5, Math.max(0.3, (size.height - captions) / Math.max(...env.map(item => item.height))))
  const loop = env.reduce((sum, item) => sum + item.width * scale + gap, 0)
  const loops = size.width > 0 && loop > size.width
  const copies = loops ? 3 : 1

  useEffect(() => {
    if (!loops || taken || matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const animation = track.current!.animate([{ transform: `translateX(${-loop}px)` }, { transform: "translateX(0)" }], { duration: loop / speed * 1000, iterations: Infinity })
    drift.current = animation
    // Only a strip on screen moves.
    const observer = new IntersectionObserver(([entry]) => entry!.isIntersecting ? animation.play() : animation.pause())
    observer.observe(box.current!)
    return () => { observer.disconnect(); animation.cancel() }
  }, [loops, taken, loop])

  /** Hands the strip to the person where it is: the drift's offset becomes scroll position. */
  function take() {
    if (taken || !loops) return
    const x = new DOMMatrix(getComputedStyle(track.current!).transform).m41
    drift.current?.cancel()
    box.current!.scrollLeft += -x
    setTaken(true)
  }
  function wrap() {
    const list = box.current!
    if (!taken) return
    if (list.scrollLeft < loop * 0.4) list.scrollLeft += loop
    else if (list.scrollLeft > loop * 1.6) list.scrollLeft -= loop
  }
  function move(direction: 1 | -1) {
    take()
    const list = box.current!, middle = list.scrollLeft + list.clientWidth / 2
    const centres = [...track.current!.children].map(item => (item as HTMLElement).offsetLeft + (item as HTMLElement).offsetWidth / 2)
    const next = direction > 0 ? centres.find(centre => centre > middle + 8) : centres.findLast(centre => centre < middle - 8)
    if (next !== undefined) list.scrollBy({ left: next - middle, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })
  }
  const fade = loops ? "linear-gradient(to right, transparent, #000 var(--fade), #000 calc(100% - var(--fade)), transparent)" : undefined
  const arrow = "absolute top-1/2 z-10 -translate-y-1/2 rounded-full bg-background! shadow-md pointer-coarse:hidden"
  return <div role="group" aria-label={label} className={cn("relative min-w-0 [--fade:min(22%,14rem)]", className)}>
    <div ref={box} onWheel={event => { if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) take() }} onPointerDown={take} onFocus={take} onScrollEnd={wrap}
      style={{ maskImage: fade }} className={cn("h-full overflow-y-hidden [scrollbar-width:none]", loops ? "overflow-x-auto" : "overflow-x-hidden")}>
      <ul ref={track} className={cn("flex h-full w-max items-center", !loops && "min-w-full justify-center")} style={{ gap }}>
        {size.height > 0 && Array.from({ length: copies }, (_, copy) => slides.map((slide, index) =>
          <li key={`${copy}-${index}`} aria-hidden={copy > 0 || undefined} className="grid shrink-0 gap-2.5">
            <WidgetThumbnail entry={{ id: slide.widget.key, key: slide.widget.key, title: slide.widget.title, manifest: slide.widget }} scale={scale} footprint={slide} />
            {slide.caption && <span className="h-6 truncate text-xs leading-6 text-haku-secondary" style={{ maxWidth: env[index]!.width * scale }}>{slide.caption}</span>}
          </li>))}
      </ul>
    </div>
    {loops && <><Button variant="outline" size="icon" aria-label="Previous widget" className={cn(arrow, "left-4")} onClick={() => move(-1)}><StudioIcon icon={ArrowLeft01Icon} aria-hidden /></Button>
      <Button variant="outline" size="icon" aria-label="Next widget" className={cn(arrow, "right-4")} onClick={() => move(1)}><StudioIcon icon={ArrowRight01Icon} aria-hidden /></Button></>}
  </div>
}
