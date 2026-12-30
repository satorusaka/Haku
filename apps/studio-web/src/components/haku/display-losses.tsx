import type { V1DisplayLoss } from "@haku/contracts"
import { Alert02Icon } from "@hugeicons/core-free-icons"
import type { ReactNode } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { StudioIcon } from "./icon"

// What displays lose when an extension is removed or a connection retired, shown before the Owner confirms (HAK-643).

/** "3 widgets", or false for none. */
export const counted = (count: number, one: string) => count > 0 && `${count} ${one}${count === 1 ? "" : "s"}`

/** "2 widgets and 1 complication", or nothing when there are none. */
export const amount = (widgets: number, complications: number) =>
  [counted(widgets, "widget"), counted(complications, "complication")].filter(Boolean).join(" and ")

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex min-h-12 items-center gap-3 py-2 text-sm">
    <dt className="w-28 shrink-0 text-haku-secondary">{label}</dt><dd className="min-w-0 wrap-anywhere">{children}</dd>
  </div>
}

/** Each display with how much it loses. */
export function LossesFact({ displays }: { displays: V1DisplayLoss[] }) {
  return <Fact label="Used by">{displays.length ? <ul className="grid gap-1">
    {displays.map(display => <li key={display.id}>{display.name} <span className="text-haku-secondary">
      · {[amount(display.widgetCount, display.complicationCount), display.photoBackground && "background"].filter(Boolean).join(", ")}</span></li>)}
  </ul> : "No displays"}</Fact>
}

export function LossesWarning({ displays, also, className }: { displays: V1DisplayLoss[]; also?: string | false; className?: string }) {
  const losing = displays.filter(display => display.widgetCount || display.complicationCount)
  const total = (key: "widgetCount" | "complicationCount") => losing.reduce((sum, display) => sum + display[key], 0)
  const lost = amount(total("widgetCount"), total("complicationCount"))
  const lines = [
    lost && `${lost} will be removed from ${losing.length === 1 ? losing[0]!.name : `${losing.length} displays`}.`,
    displays.some(display => display.photoBackground) && "Backgrounds with its photos will be cleared.",
    also,
  ].filter(line => typeof line === "string" && line)
  if (!lines.length) return null
  return <Alert variant="warning" className={className}>
    <StudioIcon icon={Alert02Icon} aria-hidden />
    <AlertTitle>{lines[0]}</AlertTitle>
    {lines.length > 1 && <AlertDescription>{lines.slice(1).join(" ")}</AlertDescription>}
  </Alert>
}
