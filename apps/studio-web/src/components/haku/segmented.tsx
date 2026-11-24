import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { cn } from "@/lib/utils"

type SegmentedProps<T extends string> = {
  value: T
  onValueChange: (value: T) => void
  options: ReadonlyArray<{ value: T; label: string }>
  label: string
  className?: string
}

/** Haku DS · Studio / Segmented (2–4 options): Live | Draft, Landscape | Portrait, view switches. */
export function Segmented<T extends string>({ value, onValueChange, options, label, className }: SegmentedProps<T>) {
  return (
    <ToggleGroup
      aria-label={label}
      spacing={0}
      value={[value]}
      onValueChange={next => {
        const picked = next[0] as T | undefined
        if (picked) onValueChange(picked)
      }}
      className={cn("rounded-md border border-border-default bg-control-field p-0.5", className)}
    >
      {options.map(option => (
        <ToggleGroupItem
          key={option.value}
          value={option.value}
          size="sm"
          className="rounded-sm! border border-transparent px-3 text-text-secondary data-pressed:border-border-strong data-pressed:bg-surface-raised data-pressed:text-text-primary"
        >
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
