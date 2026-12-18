import { useEffect, useRef, useState, type ReactNode } from "react"
import { cn } from "@/lib/utils"

/** Holds a native colour picker's value while it is dragged, and saves once it settles, so a drag makes one change. */
export function useSettledColor(value: string, onChange: (value: string) => void) {
  const [draft, setDraft] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return {
    shown: draft ?? value,
    pick(raw: string) {
      const next = raw.toLowerCase()
      setDraft(next)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => { setDraft(null); if (next !== value) onChange(next) }, 400)
    },
  }
}

/**
 * A round swatch that opens the browser's colour picker. Coss has no colour picker, so this wraps the native one.
 * `placeholder` is drawn while the colour isn't one of the caller's own (a dashed "+" before any custom colour).
 */
export function ColorInput({ label, value, onChange, disabled, placeholder, selected, className }: {
  label: string
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  /** Shown instead of the colour, on a dashed outline. */
  placeholder?: ReactNode
  /** Draws the selection ring, when this custom colour is the chosen one in a swatch picker. */
  selected?: boolean
  className?: string
}) {
  const { shown, pick } = useSettledColor(value, onChange)
  return <label title={label} className={cn(
    "relative grid size-7 shrink-0 place-items-center rounded-full border text-haku-secondary has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-background",
    placeholder ? "border-dashed border-haku-secondary" : "border-black/10 dark:border-white/15",
    disabled ? "cursor-not-allowed opacity-64" : "cursor-pointer",
    selected && "ring-2 ring-foreground ring-offset-2 ring-offset-background",
    className,
  )} style={placeholder ? undefined : { backgroundColor: shown }}>
    {placeholder && <span aria-hidden>{placeholder}</span>}
    <input type="color" aria-label={label} disabled={disabled} value={shown}
      className="absolute inset-0 size-full cursor-[inherit] opacity-0" onChange={event => pick(event.target.value)} />
  </label>
}
