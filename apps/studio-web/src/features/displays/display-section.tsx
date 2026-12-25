import type { ReactNode } from "react"
import { Card } from "@/components/ui/card"

export const factLabel = "font-mono text-[11px] tracking-[0.1em] text-haku-tertiary uppercase"

/** One titled panel of a display's page. */
export function DisplaySection({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return <Card render={<section aria-label={title} />} className="gap-0 overflow-hidden py-0">
    <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-haku-divider-subtle px-4 py-2.5">
      <h2 className="text-[15px] font-medium">{title}</h2>{aside}
    </div>
    {children}
  </Card>
}
