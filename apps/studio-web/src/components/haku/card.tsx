import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

type CardProps = {
  title: ReactNode
  description?: ReactNode
  /** One action at the right of the header, such as a ghost "Manage" button. */
  action?: ReactNode
  children?: ReactNode
  footer?: ReactNode
  className?: string
  /** Heading level for the title, so the page outline stays correct. */
  headingLevel?: 2 | 3
}

/** Haku DS · Studio / Card: header row (title + optional action), divider, body of key-value rows or a list. */
export function Card({ title, description, action, children, footer, className, headingLevel = 2 }: CardProps) {
  const Heading = headingLevel === 2 ? "h2" : "h3"
  return (
    <section className={cn("min-w-0 overflow-hidden rounded-lg border border-border-default bg-surface-panel", className)}>
      <header className="flex items-start justify-between gap-4 border-b border-border-default px-4 py-3">
        <div className="min-w-0">
          <Heading className="line-clamp-2 text-studio-subheading text-text-primary">{title}</Heading>
          {description ? <p className="mt-0.5 text-studio-small text-text-secondary">{description}</p> : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </header>
      {children}
      {footer ? <div className="flex flex-wrap items-center gap-2 border-t border-border-default px-4 py-3">{footer}</div> : null}
    </section>
  )
}
