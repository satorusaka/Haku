import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

/** Haku DS · Studio / Key-value row list. Rows are divided by a 1 px inner rule. */
export function KeyValueList({ className, children }: { className?: string; children: ReactNode }) {
  return <dl className={cn("divide-y divide-border-default", className)}>{children}</dl>
}

type KeyValueRowProps = {
  label: ReactNode
  children: ReactNode
  /** Optional supporting text after the value, such as "Last seen just now". */
  meta?: ReactNode
  /** Mono values (IDs, URLs, profiles) use Geist Mono. */
  mono?: boolean
  className?: string
}

/**
 * Label (Text/Secondary) · value (Text, Mono or a Badge) · optional meta. 44 high, 16 px insets.
 * Labels truncate on one line; values never wrap.
 */
export function KeyValueRow({ label, children, meta, mono = false, className }: KeyValueRowProps) {
  return (
    <div className={cn("grid min-h-11 grid-cols-[minmax(6rem,2fr)_5fr] items-center gap-4 px-4 py-2", className)}>
      <dt className="truncate text-text-secondary">{label}</dt>
      <dd className="flex min-w-0 items-center gap-3">
        <span className={cn("min-w-0 truncate whitespace-nowrap text-text-primary", mono && "font-mono text-studio-code")}>
          {children}
        </span>
        {meta ? <span className="min-w-0 truncate text-studio-small text-text-tertiary">{meta}</span> : null}
      </dd>
    </div>
  )
}
