// A list-like setting in its own collapsible section (ADR-035, amended 6 December 2026): the header names the setting and
// carries a short summary, so a closed section still says whether anything in it was changed. Studio remembers which
// sections are open for the session only: nothing is saved.
import { useState, type ReactNode } from "react"
import { ArrowRight01Icon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/collapsible"
import { cn } from "@/lib/utils"
import { fieldLabel } from "./setting-field"

const remembered = new Map<string, boolean>()

/** Forgets which sections were opened or closed, as a reload does. For tests. */
export function forgetSettingSections() { remembered.clear() }

export function SettingSection({ id, labelId, label, summary, defaultOpen, children }: {
  /** Which section this is, for remembering it across widgets and inspector remounts. */
  id: string
  labelId: string
  label: string
  summary?: ReactNode
  defaultOpen: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(() => remembered.get(id) ?? defaultOpen)
  const change = (next: boolean) => { remembered.set(id, next); setOpen(next) }
  return <Collapsible open={open} onOpenChange={change} render={<div role="group" aria-labelledby={labelId} className="grid grid-cols-1" />}>
    <CollapsibleTrigger className="group/section -mx-1 flex min-h-8 items-center gap-2 rounded-md px-1 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <StudioIcon icon={ArrowRight01Icon} aria-hidden
        className="size-4 shrink-0 text-haku-secondary transition-transform duration-200 group-data-[panel-open]/section:rotate-90 motion-reduce:transition-none" />
      <span id={labelId} className={cn(fieldLabel, "min-w-0 flex-1 wrap-anywhere")}>{label}</span>
      {summary !== undefined && summary !== null && <span className="ms-1 shrink-0 font-mono text-xs text-haku-secondary">{summary}</span>}
    </CollapsibleTrigger>
    <CollapsiblePanel>
      {/* Room for focus rings and a lifted row, which the panel's clipping would cut. */}
      <div className="-mx-1 grid grid-cols-1 gap-1.5 px-1 pt-1 pb-1">{children}</div>
    </CollapsiblePanel>
  </Collapsible>
}
