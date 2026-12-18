import type { ReactNode } from "react"
import { RadioGroup, RadioPrimitive } from "@/components/ui/radio-group"
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control"
import { cn } from "@/lib/utils"

export type ChoiceSegment<T extends string> = { value: T; label: ReactNode; title?: string; disabled?: boolean }

/**
 * Studio's one pattern for a short pick-one choice: a coss Segmented Control whose segments are radios, so screen
 * readers hear "radio, 1 of 3" and arrow keys move the choice.
 */
export function ChoiceSegments<T extends string>({ value, options, onChange, disabled, className, itemClassName, size, ...label }: {
  value: T | null
  options: readonly ChoiceSegment<T>[]
  onChange: (value: T) => void
  disabled?: boolean
  className?: string
  itemClassName?: string
  size?: "default" | "lg" | "sm"
} & ({ "aria-label": string } | { "aria-labelledby": string })) {
  return <RadioGroup {...label} value={value ?? ""} disabled={disabled} className={cn("flex-row gap-0", className)}
    render={<SegmentedControl size={size} />}
    onValueChange={next => { if (next !== value) onChange(next as T) }}>
    {options.map(option => <RadioPrimitive.Root key={option.value} value={option.value} disabled={option.disabled} title={option.title}
      nativeButton render={<SegmentedControlItem className={itemClassName} />}>{option.label}</RadioPrimitive.Root>)}
  </RadioGroup>
}
