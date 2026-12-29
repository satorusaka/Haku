// The resources of an input that takes several (HAK-483): one picker for every such input, list inputs (HAK-481) and
// calendar ranges alike. Rows keep the binding's order: drag a row by its handle, press the up and down arrow keys on
// the handle, or use Move up and Move down in its menu. A list input's entry takes a name and colour of its own in this
// widget (`inputEntries`); a calendar keeps the one colour it has in every widget (HAK-371), set by the Owner.
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react"
import { closestCenter, DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core"
import { restrictToVerticalAxis } from "@dnd-kit/modifiers"
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { Alert02Icon, ArrowDown02Icon, ArrowUp02Icon, Edit02Icon, MinusSignCircleIcon, MoreHorizontalIcon } from "@hugeicons/core-free-icons"
import { widgetEntryColors, type CalendarColor } from "@haku/contracts/widgets"
import type { V1InputEntries } from "@haku/contracts"
import { DragHandle } from "@/components/haku/drag-handle"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "@/components/ui/menu"
import {
  Combobox, ComboboxCollection, ComboboxEmpty, ComboboxGroup, ComboboxGroupLabel, ComboboxInput, ComboboxItem, ComboboxList, ComboboxPopup, ComboboxStatus,
} from "@/components/ui/combobox"
import { CalendarColorMenu, CalendarSwatch, calendarColorNames } from "@/features/integrations/calendar-color"
import { useSetResourceColor } from "@/features/integrations/data"
import { useSignedInOwner } from "@/session/session"
import { cn } from "@/lib/utils"
import type { BindableLight } from "./widget-inspector"

/** One list input's names and colours, by resource id. */
export type EntryOverrides = NonNullable<V1InputEntries[string]>
export type ResourceListChange = { ids: string[]; entries: EntryOverrides }

/** Rendering stays quick for large Home Assistant catalogs; typing narrows the rest. */
export const pickerLimit = 100
export type ResourceGroup = { value: string; items: BindableLight[] }

/** The group a widget preset's matching resources lead with (HAK-491). */
export const suggestedGroup = "Suggested"

/**
 * Resources grouped by integration, groups by name and members in catalog order. With `suggested` (a widget preset's
 * hints), the resources it matches lead in a Suggested group of their own; every other one still follows.
 */
export function resourceGroups(items: readonly BindableLight[], suggested?: (item: BindableLight) => boolean): ResourceGroup[] {
  const matching = new Set(suggested ? items.filter(suggested) : [])
  const lead: ResourceGroup[] = matching.size ? [{ value: suggestedGroup, items: [...matching].sort(byCatalogOrder) }] : []
  const byIntegration = new Map<string, BindableLight[]>()
  for (const item of items) {
    if (matching.has(item)) continue
    const name = item.integrationName ?? "Resources"
    const members = byIntegration.get(name)
    if (members) members.push(item)
    else byIntegration.set(name, [item])
  }
  return [...lead, ...[...byIntegration].sort(([first], [second]) => first.localeCompare(second))
    .map(([value, members]): ResourceGroup => ({ value, items: [...members].sort(byCatalogOrder) }))]
}
const byLabel = new Intl.Collator()
/** The provider's order first, when it gives one, then by label. */
function byCatalogOrder(a: BindableLight, b: BindableLight) {
  return (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER) || byLabel.compare(a.label, b.label)
}

/** Overrides kept only for bound resources, without empty records. */
export function prunedEntries(entries: EntryOverrides, ids: readonly string[]): EntryOverrides {
  return Object.fromEntries(Object.entries(entries).filter(([id, own]) => ids.includes(id) && (own.name !== undefined || own.color !== undefined)))
}

type Row = { id: string; item: BindableLight | undefined; label: string; name: string
  /** Where it is from, drawn quieter after an entry that goes by the resource's own name. */
  source?: string; color?: CalendarColor; automaticColor?: CalendarColor; colorChosen?: boolean }

export function ResourceList({ labelId, items, bound, entries, list, max, mixedUnits, placeholder, suggested, onChange }: {
  labelId: string
  /** Every resource the input may take. */
  items: readonly BindableLight[]
  /** The bound resource ids, in order. */
  bound: readonly string[]
  /** The Owner's names and colours for this input's entries. */
  entries: EntryOverrides
  /** A list input (each entry named and coloured in this widget), else a combined one such as calendars. */
  list: boolean
  /** How many the input takes; no limit when unset. */
  max?: number
  /** The entries carry units that can't share one scale. */
  mixedUnits?: boolean
  /** What its Add field says while empty. Leave it out where another picker adds (HouseholdPicker). */
  placeholder?: string
  /** Resources a widget preset suits (HAK-491), listed first under Suggested. */
  suggested?: (item: BindableLight) => boolean
  onChange: (next: ResourceListChange) => void
}) {
  // Names repeat across integrations (two "Family" calendars), so a row says where it is from when there are several.
  const several = new Set(items.map(item => item.integrationName)).size > 1
  const rows: Row[] = bound.map((id, index) => {
    const item = items.find(candidate => candidate.id === id)
    const label = item ? several && item.integrationName ? `${item.label} · ${item.integrationName}` : item.label : "Unavailable resource"
    const source = item && several && item.integrationName ? item.integrationName : undefined
    if (!list) return { id, item, label, source, name: label, color: item?.color, automaticColor: item?.automaticColor, colorChosen: item?.colorChosen }
    const own = Object.hasOwn(entries, id) ? entries[id] : undefined
    const automaticColor = widgetEntryColors[index % widgetEntryColors.length]!
    return { id, item, label, source: own?.name ? undefined : source, name: own?.name ?? label, color: own?.color ?? automaticColor, automaticColor, colorChosen: own?.color !== undefined }
  })
  const full = max !== undefined && bound.length >= max
  const commit = (ids: string[], next: EntryOverrides = entries) => onChange({ ids, entries: prunedEntries(next, ids) })
  const setOwn = (id: string, own: { name?: string; color?: CalendarColor }) => {
    const { [id]: previous, ...rest } = entries
    const merged = { ...previous, ...own }
    const kept = Object.fromEntries(Object.entries(merged).filter(([, value]) => value !== undefined))
    commit([...bound], Object.keys(kept).length ? { ...rest, [id]: kept } : rest)
  }

  const [announcement, setAnnouncement] = useState("")
  const [renaming, setRenaming] = useState<string | null>(null)
  // Moving a row remounts it in its new place, so focus goes back to its handle once the list has redrawn.
  const root = useRef<HTMLDivElement>(null)
  const refocus = useRef<string | null>(null)
  useEffect(() => {
    const want = refocus.current
    refocus.current = null
    if (want === null || !root.current) return
    const row = [...root.current.querySelectorAll<HTMLElement>("[data-entry]")].find(element => element.dataset.entry === want)
    row?.querySelector<HTMLElement>("[data-drag-handle]")?.focus()
  })
  const move = (from: number, to: number, focus = false) => {
    if (to < 0 || to >= bound.length || from === to) return
    commit(arrayMove([...bound], from, to))
    if (focus) refocus.current = bound[from]!
    setAnnouncement(`${rows[from]!.name} moved to position ${to + 1} of ${bound.length}.`)
  }
  const remove = (index: number) => {
    commit(bound.filter((_, at) => at !== index))
    setAnnouncement(`${rows[index]!.name} removed.`)
  }
  const add = (item: BindableLight) => {
    if (full || bound.includes(item.id)) return
    commit([...bound, item.id])
    setAnnouncement(`${item.label} added.`)
  }

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))
  const end = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    move(bound.indexOf(String(active.id)), bound.indexOf(String(over.id)))
  }
  const addable = resourceGroups(items.filter(item => !bound.includes(item.id)), suggested)
  const addableCount = addable.reduce((sum, group) => sum + group.items.length, 0)

  return <div ref={root} className="grid grid-cols-1 gap-1.5">
    {rows.length > 0 && <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis]} onDragEnd={end}
      accessibility={{
        screenReaderInstructions: { draggable: "Press the up or down arrow key to move the entry, or drag it." },
        announcements: { onDragStart: () => undefined, onDragOver: () => undefined, onDragEnd: () => undefined, onDragCancel: () => undefined },
      }}>
      <SortableContext items={[...bound]} strategy={verticalListSortingStrategy}>
        <ul aria-labelledby={labelId} data-slot="resource-list"
          className="grid grid-cols-1 rounded-lg border border-haku-divider bg-haku-raised [&>li+li]:border-t [&>li+li]:border-haku-divider-subtle">
          {rows.map((row, index) => <EntryRow key={row.id} row={row} list={list} index={index} count={rows.length}
            renaming={renaming === row.id}
            onHandleKey={event => {
              const offset = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0
              if (!offset) return
              event.preventDefault()
              move(index, index + offset, true)
            }}
            onMove={offset => move(index, index + offset, true)}
            onRemove={() => remove(index)}
            onRenameStart={() => setRenaming(row.id)}
            onRename={name => {
              setRenaming(null)
              if (name === null) return
              const trimmed = name.trim()
              setOwn(row.id, { name: trimmed && trimmed !== row.label ? trimmed.slice(0, 120) : undefined })
            }}
            onColor={color => setOwn(row.id, { color: color ?? undefined })} />)}
        </ul>
      </SortableContext>
    </DndContext>}
    {placeholder !== undefined && <Combobox<BindableLight | null> items={addable} value={null} limit={pickerLimit} disabled={full}
      itemToStringLabel={item => item?.label ?? ""} isItemEqualToValue={(item, value) => item?.id === value?.id}
      onValueChange={item => { if (item) add(item) }}>
      <ComboboxInput aria-labelledby={labelId} aria-label={rows.length ? "Add" : undefined} size="sm"
        placeholder={full ? `Up to ${max}` : rows.length ? "Add" : placeholder} />
      <ComboboxPopup className="w-(--anchor-width)">
        <ComboboxEmpty>No resources match.</ComboboxEmpty>
        <ComboboxList>
          {(group: ResourceGroup) => <ComboboxGroup key={group.value} items={group.items}>
            <ComboboxGroupLabel className="truncate" title={group.value}>{group.value}</ComboboxGroupLabel>
            <ComboboxCollection>
              {(item: BindableLight) => <ComboboxItem key={item.id} value={item}>
                <span className="flex min-w-0 items-center gap-2">{!list && item.color && <CalendarSwatch color={item.color} className="size-2.5" />}
                  <span className="block truncate" title={item.label}>{item.label}</span></span>
              </ComboboxItem>}
            </ComboboxCollection>
          </ComboboxGroup>}
        </ComboboxList>
        {addableCount > pickerLimit && <ComboboxStatus>Showing up to {pickerLimit} of {addableCount}. Type to narrow the list.</ComboboxStatus>}
      </ComboboxPopup>
    </Combobox>}
    {mixedUnits && <p role="status" className="flex items-center gap-1.5 text-xs text-warning-foreground">
      <StudioIcon icon={Alert02Icon} className="size-3.5 shrink-0" aria-hidden />Units don’t match</p>}
    <p role="status" className="sr-only">{announcement}</p>
  </div>
}

function EntryRow({ row, list, index, count, renaming, onHandleKey, onMove, onRemove, onRenameStart, onRename, onColor }: {
  row: Row; list: boolean; index: number; count: number; renaming: boolean
  onHandleKey: (event: KeyboardEvent) => void
  onMove: (offset: -1 | 1) => void
  onRemove: () => void
  onRenameStart: () => void
  /** The typed name, or null when renaming was cancelled. */
  onRename: (name: string | null) => void
  onColor: (color: CalendarColor | null) => void
}) {
  const { listeners, attributes, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: row.id })
  const input = useRef<HTMLInputElement>(null)
  // Rename leaves the menu without taking focus back to its button; the name field takes it once the menu has closed.
  const renameNext = useRef(false)
  const unavailable = !row.item
  // Its own label: inside the input's Field, a control is otherwise named by the Field's label.
  const nameId = useId()
  return <li ref={setNodeRef} data-entry={row.id} data-dragging={isDragging || undefined}
    style={{ transform: CSS.Translate.toString(transform), transition }}
    className="relative flex min-h-10 items-center gap-1 bg-haku-raised ps-1 pe-1 first:rounded-t-lg last:rounded-b-lg data-dragging:z-10 data-dragging:shadow-lg">
    <DragHandle label={`Reorder ${row.name}`} position={`${index + 1} of ${count}`} activatorRef={setActivatorNodeRef} listeners={listeners}
      describedBy={attributes["aria-describedby"]} onKeyDown={onHandleKey} className="shrink-0" />
    <EntryColor row={row} list={list} onColor={onColor} />
    {renaming && <span id={nameId} hidden>Name of {row.label}</span>}
    {renaming
      ? <Input ref={input} size="sm" aria-labelledby={nameId} defaultValue={row.name} maxLength={120} className="min-w-0 flex-1"
        onKeyDown={event => {
          if (event.key === "Enter") { event.preventDefault(); onRename(event.currentTarget.value) }
          else if (event.key === "Escape") { event.preventDefault(); onRename(null) }
        }}
        onBlur={event => onRename(event.currentTarget.value)} />
      : <span className={cn("flex min-w-0 flex-1 items-baseline gap-1.5 ps-1 text-sm", unavailable && "text-haku-secondary")}
        title={row.name === row.label ? row.label : `${row.name} (${row.label})`}>
        <span className="max-w-[75%] shrink-0 truncate">{row.source ? row.item!.label : row.name}</span>
        {row.source && <span className="min-w-0 truncate text-xs text-haku-secondary">{row.source}</span>}
      </span>}
    <Menu onOpenChangeComplete={open => { if (!open && renaming) { input.current?.focus(); input.current?.select() } }}>
      <MenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`More for ${row.name}`} className="shrink-0 text-haku-secondary" />}>
        <StudioIcon icon={MoreHorizontalIcon} aria-hidden />
      </MenuTrigger>
      <MenuPopup align="end" finalFocus={() => {
        const keep = !renameNext.current
        renameNext.current = false
        return keep
      }}>
        {list && <MenuItem onClick={() => { renameNext.current = true; onRenameStart() }}><StudioIcon icon={Edit02Icon} aria-hidden />Rename</MenuItem>}
        <MenuItem disabled={index === 0} onClick={() => onMove(-1)}><StudioIcon icon={ArrowUp02Icon} aria-hidden />Move up</MenuItem>
        <MenuItem disabled={index === count - 1} onClick={() => onMove(1)}><StudioIcon icon={ArrowDown02Icon} aria-hidden />Move down</MenuItem>
      </MenuPopup>
    </Menu>
    <Button variant="ghost" size="icon-sm" aria-label={`Remove ${row.name}`} className="shrink-0 text-haku-secondary" onClick={onRemove}>
      <StudioIcon icon={MinusSignCircleIcon} aria-hidden />
    </Button>
  </li>
}

/**
 * A list entry's colour in this widget, or a calendar's own colour (HAK-371): the Owner changes that from here for every
 * widget, as the integration's Resources do; an Editor sees it.
 */
function EntryColor({ row, list, onColor }: { row: Row; list: boolean; onColor: (color: CalendarColor | null) => void }) {
  const owner = useSignedInOwner()
  const recolor = useSetResourceColor()
  if (!row.color) return null
  const state = { color: row.color, automaticColor: row.automaticColor, colorChosen: row.colorChosen }
  if (list) return <CalendarColorMenu label={row.name} heading="In this widget" state={state} onChange={onColor} className="shrink-0" />
  if (!owner || !row.item?.integrationId) return <span className="flex size-8 shrink-0 items-center justify-center sm:size-7"
    title={calendarColorNames[row.color]}><CalendarSwatch color={row.color} /></span>
  return <CalendarColorMenu label={row.name} state={state} disabled={recolor.isPending} className="shrink-0"
    onChange={color => recolor.mutate({ integrationId: row.item!.integrationId!, resourceId: row.id, color })} />
}
