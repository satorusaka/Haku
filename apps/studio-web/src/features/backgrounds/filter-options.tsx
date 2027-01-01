import { useId } from "react"
import { ChoiceSegments } from "@/components/haku/choice-segments"
import { RadioGroup, RadioPrimitive } from "@/components/ui/radio-group"
import { cn } from "@/lib/utils"
import { BackdropImage, type FilterInk } from "./backdrop-image"
import { Level } from "./level"
import { filterOf, imageFilters, type FilterPreset, type ImageFilter } from "./backgrounds"

/** The selection ring on a picture tile, and the focus ring keyboard users see while moving between tiles. */
export const tileRing = "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background data-checked:ring-2 data-checked:ring-foreground data-checked:ring-offset-2 data-checked:ring-offset-background data-disabled:cursor-not-allowed"
const filterColourOptions = [{ value: "image", label: "Image" }, { value: "key", label: "Key colour" }] as const

/** The filters as pictures of the chosen image or photo, then the chosen filter's colours and its one slider (HAK-838). */
export function FilterOptions<T extends { filter?: ImageFilter }>({ value, src, focus, readOnly, onChange, onDraft, ink, wide }: {
  value: T
  /** What to show through each filter; without it the filters go by name only. */
  src: string | undefined; focus?: { x: number; y: number }
  readOnly?: boolean; onChange: (value: T) => void; onDraft: (value: T | null) => void; ink: FilterInk
  /** Room for the filters in one row. */
  wide?: boolean
}) {
  const labelId = useId()
  const { filter } = value
  const chosen = imageFilters.find(item => item.id === filter?.preset)
  return <div className="grid gap-3">
    <span id={labelId} className="text-sm">Filter</span>
    <RadioGroup aria-labelledby={labelId} value={chosen?.id ?? "none"} disabled={readOnly} className={cn("grid gap-2", wide ? "grid-cols-3 sm:grid-cols-6 sm:gap-1.5" : "grid-cols-3")}
      onValueChange={id => {
        if (id === (chosen?.id ?? "none")) return
        const { filter: _, ...plain } = value
        onChange((id === "none" ? plain : { ...plain, filter: filterOf(id as FilterPreset, filter) }) as T)
      }}>
      {[{ id: "none" as const, label: "None" }, ...imageFilters].map(item => <RadioPrimitive.Root key={item.id} value={item.id} nativeButton render={<button type="button" />}
        className={cn("grid cursor-pointer gap-1.5 rounded-md border border-haku-divider p-1.5 text-start text-xs outline-none", wide && "sm:p-1", tileRing)}>
        {src && <span aria-hidden className="relative block aspect-video overflow-hidden rounded-sm">
          <BackdropImage src={src} fit="fill" focus={focus} dim={0} blur={0} ink={ink}
            filter={!("thumbnail" in item) ? undefined : { ...filterOf(item.id, filter), amount: item.thumbnail }} />
        </span>}
        <span className="truncate">{item.label}</span>
      </RadioPrimitive.Root>)}
    </RadioGroup>
    {filter && chosen?.colours && <div className="flex items-center justify-between gap-3">
      <span className="text-sm">Colours</span>
      <ChoiceSegments aria-label="Filter colours" value={filter.colors} disabled={readOnly} size="sm" options={filterColourOptions}
        onChange={colors => onChange({ ...value, filter: { ...filter, colors } })} />
    </div>}
    {filter && chosen && <Level label={chosen.slider} min={0} max={100} step={5} value={filter.amount} readOnly={readOnly} format={amount => `${amount}%`}
      onDraft={amount => onDraft(amount === null ? null : { ...value, filter: { ...filter, amount } })}
      onCommit={amount => onChange({ ...value, filter: { ...filter, amount } })} />}
  </div>
}
