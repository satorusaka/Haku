import { useEffect, useState, type RefObject } from "react"
import { Field, FieldLabel } from "@/components/ui/field"
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem } from "@/components/ui/menu"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { WidgetSlotDeclaration } from "@haku/contracts/widgets"
import "./full-page.css"
import { noComplication, slotLabel, slotOptions, type SlotOption } from "./slots"

type Catalog = Parameters<typeof slotOptions>[1]
type Choices = Record<string, string>

/**
 * The inspector's Complications section for a Full Page widget (HAK-261): one row per slot with the complications that
 * fit its shapes. Choosing "None" empties an optional slot.
 */
export function ComplicationsSection({ slots, catalog, value, onChange, disabled }: {
  slots: [string, WidgetSlotDeclaration][]; catalog: Catalog; value: Choices
  onChange: (slot: string, choice: string) => void; disabled?: boolean
}) {
  if (!slots.length) return null
  return <section aria-labelledby="complications-heading" className="grid gap-3">
    <h3 id="complications-heading" className="font-medium">Complications</h3>
    {slots.map(([name, slot]) => {
      const options = slotOptions(slot, catalog)
      return <Field key={name} className="grid grid-cols-[6rem_1fr] items-center gap-3">
        <FieldLabel className="font-normal text-haku-secondary">{slotLabel(name)}</FieldLabel>
        <Select items={options} value={value[name] ?? (slot.required ? null : noComplication)} disabled={disabled}
          onValueChange={next => { if (next) onChange(name, next) }}>
          <SelectTrigger aria-label={`${slotLabel(name)} complication`}><SelectValue placeholder="Choose…" /></SelectTrigger>
          <SelectPopup alignItemWithTrigger={false}>{options.map(option =>
            <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectPopup>
        </Select>
      </Field>
    })}
  </section>
}

/**
 * Tapping a slot on the canvas: the slot is outlined and a menu with the same choices floats just below it, or above
 * it near the bottom edge. Nothing on the face moves while the menu is open.
 */
export function SlotMenu({ host, slots, catalog, value, onChange }: {
  host: RefObject<HTMLElement | null>; slots: [string, WidgetSlotDeclaration][]; catalog: Catalog; value: Choices
  onChange: (slot: string, choice: string) => void
}) {
  const [open, setOpen] = useState<{ name: string; anchor: HTMLElement }>()
  useEffect(() => {
    const face = host.current
    if (!face) return
    // Slots are drawn by the renderer; Studio finds them by their data attribute and listens on the face.
    function tap(event: MouseEvent) {
      const anchor = (event.target as Element | null)?.closest<HTMLElement>("[data-slot]")
      const name = anchor?.dataset.slot
      if (!anchor || !name || !slots.some(([slot]) => slot === name)) return
      event.preventDefault()
      event.stopPropagation()
      setOpen({ name, anchor })
    }
    face.addEventListener("click", tap, true)
    return () => face.removeEventListener("click", tap, true)
  }, [host, slots])
  useEffect(() => {
    if (!open) return
    open.anchor.dataset.picking = "true"
    return () => { delete open.anchor.dataset.picking }
  }, [open])
  const slot = open && slots.find(([name]) => name === open.name)?.[1]
  const options: SlotOption[] = slot ? slotOptions(slot, catalog) : []
  return <Menu open={!!open} onOpenChange={next => { if (!next) setOpen(undefined) }}>
    {open && slot && <MenuPopup anchor={open.anchor} side="bottom" align="start" sideOffset={8} aria-label={`${slotLabel(open.name)} complication`}>
      <MenuRadioGroup value={value[open.name] ?? (slot.required ? undefined : noComplication)}
        onValueChange={next => { onChange(open.name, String(next)); setOpen(undefined) }}>
        {options.map(option => <MenuRadioItem key={option.value} value={option.value}>{option.label}</MenuRadioItem>)}
      </MenuRadioGroup>
    </MenuPopup>}
  </Menu>
}
