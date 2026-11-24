import type { ReactNode } from "react"
import { Link } from "react-router"

import { cn } from "@/lib/utils"

type MobileListRowProps = {
  title: ReactNode
  /** One line of supporting detail ("Kitchen · 800 × 480 · Published"). */
  meta?: ReactNode
  /** Where the row leads. */
  to: string
  /** A status Badge. */
  status?: ReactNode
  /** The row ⋮ menu. */
  actions?: ReactNode
  className?: string
}

/** Haku DS · Studio / Mobile list row: name, status and ⋮. Replaces tables below 768 px. */
export function MobileListRow({ title, meta, to, status, actions, className }: MobileListRowProps) {
  return (
    <li className={cn("relative flex min-h-16 items-center gap-3 border-b border-border-default px-4 py-3", className)}>
      <Link to={to} className="min-w-0 flex-1 rounded-sm focus-ring before:absolute before:inset-0 before:content-['']">
        <span className="block truncate text-text-primary">{title}</span>
        {meta ? <span className="mt-0.5 block truncate text-studio-small text-text-secondary">{meta}</span> : null}
      </Link>
      {status ? <span className="relative shrink-0">{status}</span> : null}
      {actions ? <span className="relative shrink-0">{actions}</span> : null}
    </li>
  )
}
