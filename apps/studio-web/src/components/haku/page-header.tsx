import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

type PageHeaderProps = {
  title: ReactNode
  /** One line under the title. */
  description?: ReactNode
  /** "Learn more" link shown after the description. */
  learnMoreHref?: string
  /** Mono-free supporting line for detail pages ("Landscape · 800 × 480 · 10 × 6 · Kitchen"). */
  meta?: ReactNode
  /** Breadcrumb shown above the title; on desktop the top bar carries it instead. */
  breadcrumb?: ReactNode
  actions?: ReactNode
  className?: string
}

/** Haku DS · Studio / Page header: crumb → title (two lines at most) → description with Learn more → actions right. */
export function PageHeader({ title, description, learnMoreHref, meta, breadcrumb, actions, className }: PageHeaderProps) {
  return (
    <header className={cn("flex flex-col gap-4 md:flex-row md:items-start md:justify-between md:gap-8", className)}>
      <div className="min-w-0">
        {breadcrumb ? <div className="mb-2 text-studio-small text-text-secondary">{breadcrumb}</div> : null}
        <h1 className="line-clamp-2 text-studio-title text-text-primary">{title}</h1>
        {meta ? <p className="mt-1 truncate text-text-secondary">{meta}</p> : null}
        {description ? (
          <p className="mt-1.5 text-text-secondary">
            {description}
            {learnMoreHref ? (
              <>
                {" "}
                <a
                  href={learnMoreHref}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-sm text-accent-text underline decoration-1 underline-offset-4 focus-ring"
                >
                  Learn more
                </a>
              </>
            ) : null}
          </p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2 md:justify-end">{actions}</div> : null}
    </header>
  )
}
