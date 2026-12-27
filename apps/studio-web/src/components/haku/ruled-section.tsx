import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/** The settings rows of settings-card, sized for a page whose lines run to its edges instead of for a card. */
const rows = "[&_[data-slot=settings-row]]:min-h-14 [&_[data-slot=settings-row]]:px-4 sm:[&_[data-slot=settings-row]]:px-6 lg:[&_[data-slot=settings-row]]:pe-10"
/** Lines up free content with those rows. */
export const ruledInset = "px-4 sm:px-6 lg:pe-10"

/** One group of settings on a page without cards: its name on the left, its rows on the right, under it on a narrow screen. */
export function RuledSection({ title, detail, columns, children }: {
  title: string
  detail?: ReactNode
  /** Two rows side by side, for a run of switches. */
  columns?: boolean
  children: ReactNode
}) {
  return <section aria-label={title} className="grid border-b border-haku-divider-subtle lg:grid-cols-[26rem_minmax(0,1fr)]">
    {/* Beside the rows, a name alone is as tall as one row (min-h-14), so a single row fills its section. */}
    <header className="border-haku-divider-subtle px-4 pt-6 max-lg:pb-1 sm:px-6 lg:border-e lg:px-10 lg:py-4.5">
      <h2 className="text-sm font-medium">{title}</h2>
      {detail && <p className="mt-1 text-sm text-haku-secondary">{detail}</p>}
    </header>
    <div className={cn("min-w-0 content-start divide-haku-divider-subtle", rows,
      columns ? "grid sm:grid-cols-2 [&>*]:-mb-px [&>*]:border-b [&>*]:border-haku-divider-subtle sm:[&>*:nth-child(odd)]:border-e overflow-hidden" : "divide-y")}>{children}</div>
  </section>
}
