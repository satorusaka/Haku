import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons"
import { useEffect, useId, useRef, useState, type ReactNode } from "react"
import { Link } from "react-router"
import { StudioIcon } from "@/components/haku/icon"
import { TextSkeleton } from "@/components/haku/loading"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

export type Trend = { values: number[]; max: number }

/** A title whose link covers the whole cell around it, which must be `group relative isolate`. */
export function CellTitle({ to, children }: { to?: string; children: string }) {
  return <div className="flex items-center justify-between gap-3">
    <h2 className="text-sm font-medium">{to
      ? <Link to={to} className="outline-none after:absolute after:inset-0 after:z-10 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset">{children}</Link>
      : children}</h2>
    {to && <StudioIcon icon={ArrowRight01Icon} aria-hidden className="size-4 shrink-0 text-haku-tertiary transition-colors group-hover:text-foreground" />}
  </div>
}

/** One topic of the Overview: its answer in the left column, the detail beside it out to the canvas edge. */
export function Band({ title, to, value, detail, warn, trend, loading, className, children }: {
  title: string
  /** Where the whole left cell leads. */
  to?: string
  value?: string
  detail?: string
  warn?: boolean
  /** False keeps no room for one while loading. */
  trend?: Trend | false
  /** Its number, detail and trend are on their way, or only its detail. */
  loading?: boolean | "detail"
  className?: string
  children: ReactNode
}) {
  return <section aria-label={title} className="grid border-b border-haku-divider-subtle md:grid-cols-[15rem_minmax(0,1fr)]">
    <header className={cn("group relative isolate flex min-w-0 flex-col border-haku-divider-subtle md:border-e", to && "transition-colors hover:bg-haku-raised")}>
      <div className={cn("px-4 pt-4 sm:px-6 md:pt-6 lg:ps-10", !trend && !(loading === true && trend !== false) && "md:pb-6")}>
        <CellTitle to={to}>{title}</CellTitle>
        {loading === true && value === undefined && <TextSkeleton line="mt-2 font-mono text-3xl" className="w-24" />}
        {value !== undefined && <p className="mt-2 font-mono text-3xl tabular-nums">{value}</p>}
        {loading && !detail && <TextSkeleton line="mt-1 text-xs" className="w-28" />}
        {detail && <p className={cn("mt-1 text-xs", warn ? "text-warning-foreground" : "text-haku-secondary")}>{detail}</p>}
      </div>
      {loading === true && trend === undefined && <div aria-hidden className={trendBox}><Skeleton className="h-full rounded-lg" /></div>}
      {trend && <QuietTrend {...trend} warn={warn} />}
    </header>
    <div className={cn("min-w-0", className)}>{children}</div>
  </section>
}

const trendBox = "relative mx-4 mt-6 mb-5 h-12 text-haku-tertiary sm:mx-6 md:mt-auto md:mb-6 md:h-20 lg:ms-10"

/** A faint trend along the bottom of the left column. It has no axis, and only the dot at its end, now, has colour. */
function QuietTrend({ values, max, warn }: Trend & { warn?: boolean }) {
  const fill = useId()
  if (values.length < 2) return null
  const y = (value: number) => 100 - 100 * Math.min(1, value / (max || 1))
  const line = values.map((value, index) => index ? `H${100 * index / (values.length - 1)}V${y(value)}` : `M0 ${y(value)}`).join("")
  return <div aria-hidden className={trendBox}>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
      <defs><linearGradient id={fill} x1="0" x2="0" y1="0" y2="1">
        <stop offset="0%" stopColor="currentColor" stopOpacity={0.12} /><stop offset="100%" stopColor="currentColor" stopOpacity={0} />
      </linearGradient></defs>
      <path d={`${line}V100H0Z`} fill={`url(#${fill})`} />
      <path d={line} fill="none" stroke="currentColor" strokeOpacity={0.55} strokeWidth={1.25} vectorEffect="non-scaling-stroke" />
    </svg>
    <span className={cn("absolute right-0 size-1.5 translate-x-1/2 -translate-y-1/2 rounded-full", warn ? "bg-warning" : "bg-haku-positive")}
      style={{ top: `${y(values.at(-1)!)}%` }} />
  </div>
}

/** A row that fades out on whichever side has more, with a button to move there. Touch screens swipe instead. */
export function ScrollRow({ label, children }: { label: string; children: ReactNode }) {
  const row = useRef<HTMLUListElement>(null)
  const [more, setMore] = useState({ start: false, end: false })
  useEffect(() => {
    const list = row.current!
    const update = () => setMore(previous => {
      const next = { start: list.scrollLeft > 4, end: list.scrollLeft + list.clientWidth < list.scrollWidth - 4 }
      return next.start === previous.start && next.end === previous.end ? previous : next
    })
    // Watches the items too: the row itself stays the same size when they change.
    const observer = new ResizeObserver(update)
    observer.observe(list)
    for (const item of list.children) observer.observe(item)
    list.addEventListener("scroll", update, { passive: true })
    return () => { observer.disconnect(); list.removeEventListener("scroll", update) }
  }, [children])
  const move = (direction: 1 | -1) => row.current!.scrollBy({
    left: direction * row.current!.clientWidth * 0.7,
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
  })
  const fade = `linear-gradient(to right, ${more.start ? "transparent, #000 var(--fade)" : "#000, #000"}, ${more.end ? "#000 calc(100% - var(--fade)), transparent" : "#000"})`
  // Level with the middle of the previews: the row's padding, the bezel and half a preview down.
  const button = "absolute top-[calc(1.5rem+7px+6.5rem)] z-10 -translate-y-1/2 rounded-full bg-background! shadow-md pointer-coarse:hidden"
  return <div className="relative">
    <ul ref={row} aria-label={label} style={{ maskImage: more.start || more.end ? fade : undefined }}
      className="flex gap-6 overflow-x-auto px-4 py-6 [--fade:3rem] [scrollbar-width:none] sm:gap-10 sm:px-6 sm:[--fade:9rem] lg:pe-10">{children}</ul>
    {more.start && <Button variant="outline" size="icon" aria-label={`Previous ${label.toLowerCase()}`} className={cn(button, "left-4")}
      onClick={() => move(-1)}><StudioIcon icon={ArrowLeft01Icon} aria-hidden /></Button>}
    {more.end && <Button variant="outline" size="icon" aria-label={`More ${label.toLowerCase()}`} className={cn(button, "right-4")}
      onClick={() => move(1)}><StudioIcon icon={ArrowRight01Icon} aria-hidden /></Button>}
  </div>
}
