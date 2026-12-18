import { RadioGroup, RadioPrimitive } from "@/components/ui/radio-group"
import { cn } from "@/lib/utils"
import { ColorInput } from "./color-input"

export type Swatch = { value: string; name?: string }

/**
 * Pick one colour from a row of swatches, then a custom colour. The swatches are a coss Radio Group, so arrow keys
 * move between them and Tab leaves the group; the custom colour is the browser's picker after it.
 */
export function SwatchPicker({ label, value, swatches, onChange, disabled, customLabel = "Custom colour", className, swatchClassName }: {
  label: string
  value: string
  swatches: readonly Swatch[]
  onChange: (value: string) => void
  disabled?: boolean
  /** The custom colour's name; leave it null for swatches only. */
  customLabel?: string | null
  className?: string
  swatchClassName?: string
}) {
  const current = value.toLowerCase()
  const preset = swatches.find(swatch => swatch.value.toLowerCase() === current)
  return <div className={cn("flex flex-wrap items-center gap-2", className)}>
    <RadioGroup aria-label={label} value={preset?.value ?? ""} disabled={disabled} className="flex flex-row flex-wrap items-center gap-2"
      onValueChange={next => { if (typeof next === "string" && next.toLowerCase() !== current) onChange(next) }}>
      {swatches.map(swatch => <RadioPrimitive.Root key={swatch.value} value={swatch.value} aria-label={swatch.name ?? swatch.value} title={swatch.name}
        className={cn("size-7 shrink-0 cursor-pointer rounded-full border border-black/10 outline-none dark:border-white/15",
          "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          "data-checked:ring-2 data-checked:ring-foreground data-checked:ring-offset-2 data-checked:ring-offset-background data-disabled:cursor-not-allowed data-disabled:opacity-64",
          swatchClassName)}
        style={{ backgroundColor: swatch.value }} />)}
    </RadioGroup>
    {customLabel !== null && <ColorInput label={customLabel} value={value} onChange={onChange} disabled={disabled}
      selected={!preset} placeholder={preset ? "+" : undefined} className={swatchClassName} />}
  </div>
}
