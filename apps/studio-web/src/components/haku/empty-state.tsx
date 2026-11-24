import type { ReactNode } from "react"
import type { IconSvgElement } from "@hugeicons/react"
import { Alert02Icon, Search01Icon } from "@hugeicons/core-free-icons"

import { Icon } from "@/components/icon"
import { cn } from "@/lib/utils"

type EmptyStateProps = {
  /** Empty: nothing exists yet. No results: filters hide everything. Error: loading failed. */
  variant?: "empty" | "no-results" | "error"
  icon?: IconSvgElement
  title: ReactNode
  /** One short line: the reason, and for errors what was (not) lost. */
  description: ReactNode
  /** One primary action. */
  action?: ReactNode
  className?: string
  headingLevel?: 2 | 3
}

const defaultIcons = { "no-results": Search01Icon, error: Alert02Icon } as const

/** Haku DS · Studio / Empty state: icon tile, title, one-line reason, one action. */
export function EmptyState({ variant = "empty", icon, title, description, action, className, headingLevel = 2 }: EmptyStateProps) {
  const Heading = headingLevel === 2 ? "h2" : "h3"
  const glyph = icon ?? (variant === "empty" ? undefined : defaultIcons[variant])
  return (
    <div
      role={variant === "error" ? "alert" : undefined}
      className={cn("mx-auto flex max-w-sm flex-col items-center px-4 py-12 text-center", className)}
    >
      {glyph ? (
        <span className="grid size-9 place-items-center rounded-md border border-border-default bg-surface-panel text-text-secondary">
          <Icon icon={glyph} size={20} />
        </span>
      ) : null}
      <Heading className="mt-4 line-clamp-2 text-studio-subheading text-text-primary">{title}</Heading>
      <p className="mt-1 text-text-secondary">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  )
}
