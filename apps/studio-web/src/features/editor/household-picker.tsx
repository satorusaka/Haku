// The one picker of an input that can follow the household (P-HAK-17): Household first, then every resource. Changing a
// calendar while it follows gives the widget its own list, starting from what the household shows now; the household's
// own defaults never change from here.
import { useId } from "react"
import { Home01Icon, Tick02Icon, UnfoldMoreIcon } from "@hugeicons/core-free-icons"
import { v1BoundResourceIds, v1FollowsHousehold, v1HouseholdBinding, v1HouseholdBindingFor, type V1Binding } from "@haku/contracts"
import { useHouseholdDefaults } from "@/api/queries"
import { StudioIcon } from "@/components/haku/icon"
import {
  Combobox, ComboboxCollection, ComboboxEmpty, ComboboxGroup, ComboboxGroupLabel, ComboboxInput, ComboboxItem, ComboboxList, ComboboxPopup,
  ComboboxPrimitive, ComboboxSeparator, ComboboxStatus, ComboboxTrigger,
} from "@/components/ui/combobox"
import { selectTriggerIconClassName, selectTriggerVariants } from "@/components/ui/select"
import { capabilityLabel } from "@/features/integrations/capability-label"
import { CalendarSwatch } from "@/features/integrations/calendar-color"
import { cn } from "@/lib/utils"
import { pickerLimit, resourceGroups, ResourceList, type ResourceGroup } from "./resource-list"
import type { BindableLight } from "./widget-inspector"

const option = (id: string, label: string): BindableLight => ({ id, label, availability: "ready", allowDeviceControl: false, capabilities: [] })
const householdItem = option(v1HouseholdBinding, "Household")
const noneItem = option("", "None")

export function HouseholdPicker({ labelId, capability, multiple, max, optional, items, binding, suggested, onChange }: {
  labelId: string
  capability: string
  /** The input takes several resources, in order. */
  multiple: boolean
  max?: number
  /** The input may stay empty. */
  optional?: boolean
  /** Every resource the input may take. */
  items: readonly BindableLight[]
  binding: V1Binding
  /** Resources a widget preset suits (HAK-491), listed first under Suggested. */
  suggested?: (item: BindableLight) => boolean
  onChange: (binding: V1Binding) => void
}) {
  const faceId = useId()
  const defaults = useHouseholdDefaults()
  const household = defaults.data?.resolved
  const follows = v1FollowsHousehold(binding)
  const label = capabilityLabel(capability) ?? "resource"
  const find = (id: string) => items.find(item => item.id === id) ?? option(id, "Unavailable resource")
  // What the household stands for now; one that has gone away since isn't drawn, so it isn't listed either.
  const householdIds = (household ? v1BoundResourceIds(v1HouseholdBindingFor(capability, multiple, household)) : [])
    .filter(id => items.some(item => item.id === id))
  const own = follows ? [] : v1BoundResourceIds(binding)
  const chosen = follows ? householdIds : own
  const householdNames = householdIds.map(id => find(id).label).join(", ") || "None yet"
  const full = multiple && max !== undefined && chosen.length >= max

  const lead = { value: "household", items: !multiple && optional ? [householdItem, noneItem] : [householdItem] }
  const groups: ResourceGroup[] = [lead, ...resourceGroups(items, suggested)]
  const pick = (item: BindableLight) => {
    if (item === householdItem) { if (!follows) onChange(v1HouseholdBinding) }
    else if (item === noneItem) onChange(null)
    else if (!multiple) onChange(item.id)
    else {
      const next = chosen.includes(item.id) ? chosen.filter(id => id !== item.id) : [...chosen, item.id]
      onChange(next.length ? next : null)
    }
  }
  const selected = follows ? householdItem.id : multiple ? undefined : own[0] ?? noneItem.id
  // Studio's item keeps its check mark on the left. Here the left is for the household's icon and the calendars' boxes, so
  // the one choice (Household, or a single resource) is checked at the end.
  const row = (item: BindableLight) => {
    const ticked = chosen.includes(item.id)
    const boxed = multiple && item !== householdItem
    const label = item === householdItem ? `Household: ${householdNames}` : undefined
    return <ComboboxItem key={item.id} value={item} aria-label={label} disabled={boxed && full && !ticked} className="pe-2 [&>span]:hidden">
      <span className="-ms-6 flex min-w-0 items-center gap-2">
        {item === householdItem ? <StudioIcon icon={Home01Icon} className="mt-0.5 self-start text-haku-secondary" aria-hidden />
          : boxed ? <span aria-hidden data-ticked={ticked || undefined}
            className="flex size-4 shrink-0 items-center justify-center rounded-[.25rem] border border-input bg-background dark:bg-input/32 data-ticked:border-primary data-ticked:bg-primary data-ticked:text-primary-foreground dark:data-ticked:bg-primary">
            {ticked && <StudioIcon icon={Tick02Icon} className="size-3" strokeWidth={3} />}
          </span> : <span aria-hidden className="size-4 shrink-0" />}
        {item.color && <CalendarSwatch color={item.color} className="size-2.5" />}
        <span className="min-w-0 flex-1"><span className="block truncate" title={item.label}>{item.label}</span>
          {item === householdItem && <span className="block truncate text-xs text-haku-secondary" title={householdNames}>{householdNames}</span>}</span>
        {item.id === selected && <StudioIcon icon={Tick02Icon} aria-hidden />}
      </span>
    </ComboboxItem>
  }

  const list = <>
    {/* Base UI moves through the list from its input, so a list too short to search keeps one for the keyboard alone. */}
    {items.length > 8 ? <div className="border-b p-2"><ComboboxInput aria-label="Search" placeholder="Search" size="sm" showTrigger={false} /></div>
      : <ComboboxPrimitive.Input readOnly aria-labelledby={labelId} className="sr-only" />}
    <ComboboxEmpty>No resources match.</ComboboxEmpty>
    <ComboboxList>
      {(group: ResourceGroup) => <ComboboxGroup key={group.value} items={group.items}>
        {group.value !== lead.value && <ComboboxGroupLabel className="truncate" title={group.value}>{group.value}</ComboboxGroupLabel>}
        <ComboboxCollection>{row}</ComboboxCollection>
        {group.value === lead.value && items.length > 0 && <ComboboxSeparator className="last:block" />}
      </ComboboxGroup>}
    </ComboboxList>
    {items.length > pickerLimit && <ComboboxStatus>Showing up to {pickerLimit} of {items.length}. Type to narrow the list.</ComboboxStatus>}
  </>
  const face = follows ? <>
    <StudioIcon icon={Home01Icon} aria-hidden /><span className="shrink-0">Household</span>{" "}
    {!multiple && <span className="min-w-0 truncate text-haku-secondary">{householdNames}</span>}
  </> : <span className={cn("min-w-0 truncate", !own.length && "text-muted-foreground")}>
    {!own.length ? optional ? "None" : `Choose a ${label}` : !multiple ? find(own[0]!).label : `${own.length} ${label}${own.length === 1 ? "" : "s"}`}
  </span>
  const trigger = <ComboboxTrigger aria-labelledby={`${labelId} ${faceId}`} className={cn(selectTriggerVariants(), "min-w-0 cursor-pointer")}>
    <span id={faceId} className="flex min-w-0 flex-1 items-center gap-2">{face}</span>
    <StudioIcon icon={UnfoldMoreIcon} className={selectTriggerIconClassName} aria-hidden />
  </ComboboxTrigger>
  const shared = {
    items: groups, limit: pickerLimit + lead.items.length, itemToStringLabel: (item: BindableLight) => item.label,
    isItemEqualToValue: (item: BindableLight, value: BindableLight) => item.id === value.id,
    // Its list isn't known yet, so there is nothing to start a widget's own from.
    disabled: follows && multiple && defaults.isLoading,
  }
  const value = [...(follows ? [householdItem] : []), ...chosen.map(find)]

  return <div className="grid grid-cols-1 gap-1.5">
    {multiple
      ? <Combobox<BindableLight, true> {...shared} multiple value={value} onValueChange={next => {
        const changed = next.find(item => !value.some(old => old.id === item.id)) ?? value.find(old => !next.some(item => item.id === old.id))
        if (changed) pick(changed)
      }}>{trigger}<ComboboxPopup className="w-(--anchor-width)">{list}</ComboboxPopup></Combobox>
      : <Combobox<BindableLight> {...shared} value={follows ? householdItem : own[0] ? find(own[0]) : optional ? noneItem : null}
        onValueChange={item => { if (item) pick(item) }}>{trigger}<ComboboxPopup className="w-(--anchor-width)">{list}</ComboboxPopup></Combobox>}
    {multiple && follows && <p role="status" className="flex flex-wrap gap-x-3 gap-y-1 px-0.5 pt-0.5 text-xs text-haku-secondary">
      {householdIds.length ? householdIds.map(find).map((item, index) => <span key={item.id} className="flex min-w-0 items-center gap-1.5">
        {item.color && <CalendarSwatch color={item.color} className="size-2" />}<span className="min-w-0">{item.label}{index < householdIds.length - 1 && <span className="sr-only">, </span>}</span></span>) : "None yet"}
    </p>}
    {multiple && !follows && own.length > 0 && <ResourceList labelId={labelId} items={items} bound={own} entries={{}} list={false} max={max}
      onChange={({ ids }) => onChange(ids.length ? ids : null)} />}
  </div>
}
