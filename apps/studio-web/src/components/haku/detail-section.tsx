import type { ReactNode } from "react"
import { Card, CardFooter, CardHeader, CardPanel, CardTitle } from "@/components/ui/card"
import { cn } from "@/lib/utils"

const sectionLabel = "font-mono text-xs tracking-[0.1em] text-haku-tertiary uppercase"

export function DetailSection({ title, compact, children, footer }: {
  title: string
  compact?: boolean
  children: ReactNode
  footer?: ReactNode
}) {
  if (compact) {
    return (
      <section>
        <h2 className={cn(sectionLabel, "mb-2")}>{title}</h2>
        {children}
        {footer && <div className="mt-3">{footer}</div>}
      </section>
    )
  }
  return (
    <Card render={<section />}>
      <CardHeader className="border-b border-haku-divider-subtle px-4 py-4">
        <CardTitle render={<h2 />}>{title}</CardTitle>
      </CardHeader>
      <CardPanel className="p-0">{children}</CardPanel>
      {footer && <CardFooter className="border-t border-haku-divider-subtle p-4">{footer}</CardFooter>}
    </Card>
  )
}

/** A label and its value. `stack` is for a value with several parts (a status, a note, buttons): they stack in the
 *  value column under the label, and on a phone under the label itself. */
export function DetailRow({ label, children, meta, mono, stack }: {
  label: ReactNode
  children: ReactNode
  meta?: string
  mono?: boolean
  stack?: boolean
}) {
  if (stack) return (
    <div className="grid min-h-11 gap-x-3 gap-y-2 border-b border-haku-divider-subtle px-4 py-3 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)] sm:last:border-b-0">
      <dt className="text-xs text-haku-secondary sm:pt-1">{label}</dt>
      <dd className="grid min-w-0 justify-items-start gap-2">{children}</dd>
    </div>
  )
  return (
    <div className="grid min-h-11 grid-cols-[min(9rem,44%)_minmax(0,1fr)] items-center gap-x-3 border-b border-haku-divider-subtle px-4 py-2 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)] sm:last:border-b-0">
      <dt className="text-xs text-haku-secondary">{label}</dt>
      <dd className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <div className={cn("min-w-0 wrap-anywhere", mono && "font-mono text-xs")}>{children}</div>
        {meta && <span className="text-xs text-haku-secondary">{meta}</span>}
      </dd>
    </div>
  )
}
