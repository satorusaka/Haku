import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

export function StatusBadge({ children, tone = "neutral" }: {
  children: ReactNode
  tone?: "neutral" | "positive" | "warning" | "danger" | "info"
}) {
  return (
    <span className="inline-flex max-w-full shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[4px] border border-haku-divider bg-haku-raised px-1.5 py-0.5 font-mono text-[11px] leading-[14px] tracking-[0.1em] text-haku-secondary uppercase">
      <span aria-hidden className={cn("h-2.5 w-0.5 shrink-0 rounded-full", {
        "bg-haku-tertiary": tone === "neutral",
        "bg-haku-positive": tone === "positive",
        "bg-warning": tone === "warning",
        "bg-info": tone === "info",
        "bg-destructive": tone === "danger",
      })} />
      {children}
    </span>
  )
}
