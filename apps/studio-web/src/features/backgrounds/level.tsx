import { useState } from "react"
import { Slider } from "@/components/ui/slider"
import { cn } from "@/lib/utils"

/** A background's slider. It saves once let go. */
export function Level({ label, min, max, step, value, readOnly, inline, className, format, onCommit, onDraft }: {
  label: string; min: number; max: number; step: number; value: number; readOnly?: boolean; inline?: boolean; className?: string
  format: (value: number) => string; onCommit: (value: number) => void
  /** The value while dragging, for a live preview, and null once it is committed. */
  onDraft?: (value: number | null) => void
}) {
  const [draft, setLocalDraft] = useState<number | null>(null)
  const setDraft = (next: number | null) => { setLocalDraft(next); onDraft?.(next) }
  const shown = draft ?? value
  const first = (next: number | readonly number[]) => typeof next === "number" ? next : next[0]!
  if (inline) return <div className={cn("flex w-56 items-center gap-3", className)}>
    <Slider getAriaLabel={() => label} min={min} max={max} step={step} value={shown} disabled={readOnly} className="flex-1 **:data-[slot=slider-control]:min-w-0"
      onValueChange={next => setDraft(first(next))}
      onValueCommitted={next => { const committed = first(next); setDraft(null); if (committed !== value) onCommit(committed) }} />
    <span className="w-9 text-end font-mono text-xs tabular-nums">{format(shown)}</span>
  </div>
  return <div className="grid gap-2">
    <div className="flex items-center justify-between text-sm"><span>{label}</span><span className="font-mono text-xs tabular-nums">{format(shown)}</span></div>
    <Slider getAriaLabel={() => label} min={min} max={max} step={step} value={shown} disabled={readOnly}
      onValueChange={next => setDraft(first(next))}
      onValueCommitted={next => { const committed = first(next); setDraft(null); if (committed !== value) onCommit(committed) }} />
  </div>
}
