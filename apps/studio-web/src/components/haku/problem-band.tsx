import { AlertCircleIcon } from "@hugeicons/core-free-icons"
import type { ReactNode } from "react"
import { StudioIcon } from "./icon"

/** Across the top of a page while the thing it shows is broken: what is wrong, why, and the one way to fix it. */
export function ProblemBand({ title, reason, children }: { title: string; reason?: string; children?: ReactNode }) {
  return <div role="alert" className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-haku-divider-subtle bg-destructive/6 px-4 py-4 sm:px-6 lg:px-10">
    <StudioIcon icon={AlertCircleIcon} aria-hidden className="size-5 shrink-0 text-destructive-foreground" />
    <div className="min-w-0 flex-1 basis-56"><p className="text-sm font-medium">{title}</p>
      {reason && <p className="wrap-anywhere text-sm text-haku-secondary">{reason}</p>}</div>
    {children}
  </div>
}
