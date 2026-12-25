import { useLayoutEffect, useState, type CSSProperties, type ReactNode } from "react"
import { ArrowUp02Icon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"

/** How long a page may take before its placeholders show. A quicker page goes straight to its content. */
const quietMs = 150

let shown = 0
let startedAt = 0
let endedAt = -Infinity

/**
 * When this wait began. A page's code and then its data are one wait: the placeholders that take over from others
 * carry on from them instead of fading in again.
 */
function useWaitStart() {
  const [start] = useState(() => shown > 0 || performance.now() - endedAt < 100 ? startedAt : performance.now())
  useLayoutEffect(() => {
    shown++
    startedAt = start
    return () => { shown--; endedAt = performance.now() }
  }, [start])
  return start
}

/** Placeholders for content on its way, read out as "Loading …". They fade in once the wait is long enough to notice. */
export function Loading({ label, className, style, children }: { label: string; className?: string; style?: CSSProperties; children: ReactNode }) {
  const start = useWaitStart()
  const [animationDelay] = useState(() => `${Math.round(start + quietMs - performance.now())}ms`)
  return <div role="status" style={{ ...style, animationDelay }}
    className={cn("animate-appear [animation-fill-mode:backwards] motion-reduce:[animation-duration:1ms] motion-reduce:[&_[data-slot=skeleton]]:animate-none", className)}>
    <span className="sr-only">Loading {label}…</span>
    <div aria-hidden inert className="contents">{children}</div>
  </div>
}

/** A line of text on its way. As tall as the line it stands for, whatever the text size around it. */
export function TextSkeleton({ className, line }: { /** The bar, such as its width. */ className?: string; /** The line around it. */ line?: string }) {
  return <div className={cn("flex h-[1lh] items-center", line)}><Skeleton className={cn("h-[0.7em] w-24 max-w-full", className)} /></div>
}

/** Rows get fainter down the list, because how many there are isn't known yet. */
export const fainter = (index: number, count: number): CSSProperties => ({ opacity: 1 - index / (count + 1) })
export const times = <T,>(count: number, draw: (index: number) => T) => Array.from({ length: count }, (_, index) => draw(index))
/** A different width for each row, the same on every visit. */
const nameWidths = ["w-32", "w-44", "w-28", "w-36", "w-24", "w-40"]
export const nameWidth = (index: number) => nameWidths[index % nameWidths.length]

const columnLabel = "font-mono text-xs font-normal tracking-[0.1em] text-haku-tertiary uppercase"

export type SkeletonColumn = {
  label?: string
  /** The header cell, such as its width. */
  className?: string
  /** The label is a button that sorts. */
  sorts?: boolean
  /** Each cell; a short bar when left out. */
  cell?: (index: number) => ReactNode
  cellClassName?: string
}

/** A table on its way: its real header over rows of placeholders. */
export function TableSkeleton({ columns, rows = 6, fixed, className, rowClassName = "[&_td]:h-14" }: {
  columns: SkeletonColumn[]
  rows?: number
  fixed?: boolean
  className?: string
  rowClassName?: string
}) {
  return <Table render={<div className={className} />} className={cn("border-separate border-spacing-0 border-t border-haku-divider-subtle text-left", fixed && "table-fixed")}>
    <TableHeader className="bg-haku-raised [&_th]:h-14 [&_th]:border-b [&_th]:border-haku-divider-subtle"><TableRow>
      {columns.map(({ label, className, sorts }, index) => <TableHead key={index} scope="col" className={cn(columnLabel, className)}>{sorts
        ? <Button variant="ghost" size="sm" className={cn("-ms-2.5", columnLabel)}>{label} <StudioIcon icon={ArrowUp02Icon} aria-hidden /></Button> : label}</TableHead>)}
    </TableRow></TableHeader>
    <TableBody className={cn("[&_td]:border-b [&_td]:border-haku-divider-subtle", rowClassName)}>
      {times(rows, row => <TableRow key={row}>
        {columns.map(({ cell, cellClassName }, index) => <TableCell key={index} className={cellClassName}>
          <div style={fainter(row, rows)}>{cell ? cell(row) : <TextSkeleton className="w-16" />}</div>
        </TableCell>)}
      </TableRow>)}
    </TableBody>
  </Table>
}

/** The same list on a phone, where each row is a small card: a name, what's at its end, and a line under them. */
export function CardListSkeleton({ rows = 6, avatar, note, lineClassName }: {
  rows?: number; avatar?: boolean; /** A second line under the name. */ note?: boolean; lineClassName?: string
}) {
  return <div className="divide-y border-y border-haku-divider-subtle md:hidden">
    {times(rows, index => <div key={index} data-skeleton-row className="px-4 py-3 text-sm sm:px-6"><div style={fainter(index, rows)} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2">
      <div className="flex min-w-0 gap-3">
        {avatar && <Skeleton className="size-8 shrink-0 rounded-full" />}
        <div><TextSkeleton className={nameWidth(index)} />{note && <TextSkeleton line="text-xs" />}</div>
      </div>
      <div className="flex items-center gap-2"><BadgeSkeleton /><IconButtonSkeleton /></div>
      <TextSkeleton line={cn("col-span-full text-xs", lineClassName)} className="w-40" />
    </div></div>)}
  </div>
}

export const BadgeSkeleton = ({ className }: { className?: string }) => <Skeleton className={cn("h-5 w-18 rounded-[5px]", className)} />
/** As large as Studio's buttons. */
export const ButtonSkeleton = ({ className }: { className?: string }) => <Skeleton className={cn("h-9 w-24 rounded-lg sm:h-8", className)} />
export const IconButtonSkeleton = ({ className }: { className?: string }) => <Skeleton className={cn("size-9 rounded-lg sm:size-8", className)} />
