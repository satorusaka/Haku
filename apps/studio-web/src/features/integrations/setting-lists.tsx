// The settings that hold lists (doc 12, HAK-842): found in the service by typing or with a form, or a form for each
// item, and the one row that finds a single item the same way.
import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import { closestCenter, DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core"
import { restrictToVerticalAxis } from "@dnd-kit/modifiers"
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { Cancel01Icon, MinusSignCircleIcon, PencilEdit02Icon, PlusSignIcon } from "@hugeicons/core-free-icons"
import { readChoices, readFound, readListItems } from "@haku/contracts"
import type { V1IntegrationSettingOption, V1SettingChoice, V1SettingListItem } from "@haku/contracts"
import type { Integration, IntegrationResource } from "@/api/client"
import { DragHandle } from "@/components/haku/drag-handle"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { RuledSection, ruledInset } from "@/components/haku/ruled-section"
import { SettingsBlock } from "@/components/haku/settings-card"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { cn } from "@/lib/utils"
import type { ConnectionSetting } from "./connection-settings"
import { FindWithForm, ItemFields, startValues, useItemForm } from "./setting-find"
import { chosen, SettingSearch } from "./setting-search"
import { itemRow, useSettingFormats, withArticle } from "./setting-values"

export const widgetCount = (count: number) => count === 1 ? "Used by 1 widget" : `Used by ${count} widgets`

const inValueOrder = (items: V1SettingChoice[]) => [...items].sort((a, b) => a.value < b.value ? -1 : a.value > b.value ? 1 : 0)

/** One item found in the service. */
export function FoundSettingRow({ integration, setting, value, onChange, search }: {
  integration: Integration; setting: ConnectionSetting; value: string; onChange: (value: string) => void; search: Record<string, string>
}) {
  const found = readFound(value)
  return <SettingsBlock><Field>
    <FieldLabel render={<span />}>{setting.label}</FieldLabel>
    <div className="flex w-full items-center gap-1">
      <div className="min-w-0 flex-1"><SettingSearch integration={integration} setting={setting} search={search} codes={false} label={setting.label}
        placeholder={found?.label ?? setting.placeholder ?? "Search"} picked={found?.label ?? ""} onPick={option => onChange(JSON.stringify(chosen(option)))} /></div>
      {found && <Button variant="ghost" size="icon-sm" className="shrink-0 text-haku-secondary" aria-label={`Clear ${setting.label}`} onClick={() => onChange("")}>
        <StudioIcon icon={Cancel01Icon} aria-hidden />
      </Button>}
    </div>
    {(found?.detail ?? setting.help) && <FieldDescription>{found?.detail ?? setting.help}</FieldDescription>}
  </Field></SettingsBlock>
}

/** Resources in use, by key: a list's item is usually the resource of the same key. */
const usageOf = (resources: IntegrationResource[] | undefined) => new Map((resources ?? []).filter(resource => resource.key && resource.availability !== "retired")
  .map(resource => [resource.key!, resource.publishedWidgetCount ?? 0]))

/**
 * A list of what the Owner found in the service, by typing or with the setting's form. Added items keep the order the
 * Owner gives them, or that of their values when the setting is `sorted`, and the extension lists them in it.
 */
export function ListSettingCard({ integration, setting, value, onChange, search, resources, phone, codes }: {
  integration: Integration
  codes: boolean
  setting: ConnectionSetting
  value: string
  onChange: (value: string) => void
  search: Record<string, string>
  resources: IntegrationResource[] | undefined
  phone: boolean
}) {
  const sorted = setting.sorted === true
  const items = useMemo(() => {
    const saved = readChoices(value) ?? []
    return sorted ? inValueOrder(saved) : saved
  }, [value, sorted])
  const max = setting.maxItems ?? 50
  const full = items.length >= max
  const added = new Set(items.map(item => item.value))
  const usage = usageOf(resources)
  const [announcement, setAnnouncement] = useState("")
  const commit = (next: V1SettingChoice[]) => onChange(JSON.stringify(sorted ? inValueOrder(next) : next))
  const add = (option: V1IntegrationSettingOption) => {
    if (full || added.has(option.value)) return
    commit([...items, chosen(option)])
    setAnnouncement(`${option.label} added.`)
  }
  const noun = setting.label.toLowerCase()
  // Names alone, such as areas, need no rows of their own, and their order says nothing.
  const chips = !codes && items.every(item => !item.detail && !item.code && !usage.has(item.value))
  return <ItemListCard title={setting.label} max={max} items={items.map(item => ({ ...item, code: item.code ?? (codes ? item.value : undefined) }))} chips={chips} sorted={sorted} usage={usage}
    phone={phone} announcement={announcement} onAnnounce={setAnnouncement} onOrder={order => commit(order.map(key => items.find(item => item.value === key)!))}>
    {setting.fields || setting.forms ? <FindWithForm integration={integration} setting={setting} search={search} room={max - items.length} added={added} phone={phone} codes={codes} onAdd={add} />
      : <SettingSearch integration={integration} setting={setting} search={search} hidden={added} codes={codes} disabled={full}
        label={setting.placeholder ?? `Add ${noun}`} placeholder={full ? `Up to ${max} ${noun}` : setting.placeholder ?? `Add ${noun}`} onPick={add} />}
  </ItemListCard>
}

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), byte => byte.toString(16).padStart(2, "0")).join("")

/** A list whose items are small forms of their own. */
export function FormListCard({ integration, setting, search, value, onChange, resources, phone }: {
  integration: Integration; setting: ConnectionSetting; search: Record<string, string>; value: string; onChange: (value: string) => void; resources: IntegrationResource[] | undefined; phone: boolean
}) {
  const formats = useSettingFormats()
  const items = useMemo(() => readListItems(value || "[]") ?? [], [value])
  const max = setting.maxItems ?? 50
  const noun = setting.item!
  const [editing, setEditing] = useState<{ item: V1SettingListItem; isNew: boolean; round: number }>()
  const [open, setOpen] = useState(false)
  const [announcement, setAnnouncement] = useState("")
  const opener = useRef<HTMLElement | null>(null)
  const edit = (item: V1SettingListItem, isNew: boolean) => {
    opener.current = document.activeElement as HTMLElement | null
    setEditing(current => ({ item, isNew, round: (current?.round ?? 0) + 1 }))
    setOpen(true)
  }
  const commit = (next: V1SettingListItem[]) => onChange(JSON.stringify(next))
  const done = (item: V1SettingListItem) => {
    const isNew = editing!.isNew
    commit(isNew ? [...items, item] : items.map(other => other.id === item.id ? item : other))
    setAnnouncement(`${itemRow(setting.fields ?? [], item, noun, formats).label} ${isNew ? "added" : "changed"}.`)
    setOpen(false)
  }
  return <ItemListCard title={setting.label} max={max} items={items.map(item => itemRow(setting.fields ?? [], item, noun, formats))} usage={usageOf(resources)} phone={phone}
    announcement={announcement} onAnnounce={setAnnouncement} onOrder={order => commit(order.map(id => items.find(item => item.id === id)!))}
    onEdit={id => edit(items.find(item => item.id === id)!, false)}>
    <Button variant="outline" className="justify-self-start" disabled={items.length >= max} onClick={() => edit({ id: newId(), fields: startValues(setting.fields ?? []) }, true)}>
      <StudioIcon icon={PlusSignIcon} aria-hidden />Add {withArticle(noun)}
    </Button>
    {editing && <ItemDialog key={editing.round} integration={integration} search={search} setting={setting} item={editing.item} isNew={editing.isNew} phone={phone} open={open} onOpenChange={setOpen}
      finalFocus={() => opener.current} onDone={done} />}
  </ItemListCard>
}

function ItemDialog({ integration, search, setting, item, isNew, phone, open, onOpenChange, finalFocus, onDone }: {
  integration: Integration; search: Record<string, string>; setting: ConnectionSetting; item: V1SettingListItem; isNew: boolean; phone: boolean; open: boolean; onOpenChange: (open: boolean) => void
  finalFocus: () => HTMLElement | null; onDone: (item: V1SettingListItem) => void
}) {
  const formId = useId()
  const form = useItemForm(setting.fields ?? [], item.fields)
  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={onOpenChange} onOpenChangeComplete={() => {}} finalFocus={finalFocus}
    title={isNew ? `Add ${withArticle(setting.item!)}` : `Edit ${setting.item}`} description={setting.help}
    footer={<>
      <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button type="submit" form={formId}>{isNew ? `Add ${setting.item}` : "Done"}</Button>
    </>}>
    <form ref={form.form} id={formId} noValidate onSubmit={event => { event.preventDefault(); event.stopPropagation(); if (form.check()) onDone({ id: item.id, fields: form.filled }) }}>
      <ItemFields form={form} integration={integration} setting={setting} search={search} />
    </form>
  </ResponsiveOverlay>
}

/** A row of a list: `value` is its key. */
type ListRow = { value: string; label: string; detail?: string; code?: string; color?: string }

/** A list's card: how to add to it, then its rows, which the Owner orders, edits and removes. */
function ItemListCard({ title, max, items, chips = false, sorted = false, usage, phone, announcement, onAnnounce, onOrder, onEdit, children }: {
  title: string
  max: number
  items: ListRow[]
  /** Names alone, side by side. */
  chips?: boolean
  /** The rows keep an order of their own. */
  sorted?: boolean
  usage: ReadonlyMap<string, number>
  phone: boolean
  announcement: string
  onAnnounce: (text: string) => void
  /** The keys that stay, in their new order. */
  onOrder: (keys: string[]) => void
  onEdit?: (key: string) => void
  children: ReactNode
}) {
  const [removing, setRemoving] = useState<ListRow | null>(null)
  const [removeOpen, setRemoveOpen] = useState(false)
  const keys = items.map(item => item.value)
  const remove = (item: ListRow) => {
    onOrder(keys.filter(key => key !== item.value))
    onAnnounce(`${item.label} removed.`)
  }
  const askRemove = (item: ListRow) => {
    if ((usage.get(item.value) ?? 0) > 0) { setRemoving(item); setRemoveOpen(true) } else remove(item)
  }
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length) return
    onOrder(arrayMove(keys, from, to))
    onAnnounce(`${items[from]!.label} moved to position ${to + 1} of ${items.length}.`)
  }
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))
  const end = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    move(keys.indexOf(String(active.id)), keys.indexOf(String(over.id)))
  }
  const line = (item: ListRow) => ({ item, used: usage.get(item.value) ?? 0, onRemove: () => askRemove(item), onEdit: onEdit && (() => onEdit(item.value)) })

  return <RuledSection title={title} detail={`${items.length} of ${max}`}>
    <div className={cn("grid gap-3 py-3", ruledInset)}>{children}
    {chips && items.length > 0 && <ul aria-label={title} className="flex flex-wrap gap-2">{items.map(item => <li key={item.value}
      className="flex h-8 max-w-full items-center gap-1 rounded-lg border border-haku-divider-subtle ps-3 pe-1 text-sm">
      <span className="truncate">{item.label}</span>
      <Button variant="ghost" size="icon-xs" aria-label={`Remove ${item.label}`} className="text-haku-secondary" onClick={() => askRemove(item)}><StudioIcon icon={Cancel01Icon} aria-hidden /></Button>
    </li>)}</ul>}
    {/* In here, not after the list, where the section would draw a divider above it. */}
    <p role="status" className="sr-only">{announcement}</p>
    </div>
    {!chips && sorted && items.length > 0 && <ul aria-label={title} className="divide-y divide-haku-divider-subtle">
      {items.map(item => <li key={item.value} className={cn(choiceRow, "ps-4 sm:ps-6")}>
        <ChoiceLine {...line(item)} />
      </li>)}
    </ul>}
    {!chips && !sorted && items.length > 0 && <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis]} onDragEnd={end}
      accessibility={{
        screenReaderInstructions: { draggable: "Press the up or down arrow key to move the item, or drag it." },
        announcements: { onDragStart: () => undefined, onDragOver: () => undefined, onDragEnd: () => undefined, onDragCancel: () => undefined },
      }}>
      <SortableContext items={keys} strategy={verticalListSortingStrategy}>
        <ul aria-label={title} className="divide-y divide-haku-divider-subtle">
          {items.map((item, index) => <ChoiceRow key={item.value} {...line(item)} position={`${index + 1} of ${items.length}`}
            onKey={event => {
              const offset = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0
              if (!offset) return
              event.preventDefault()
              move(index, index + offset)
              requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-choice="${globalThis.CSS.escape(item.value)}"] [data-drag-handle]`)?.focus())
            }} />)}
        </ul>
      </SortableContext>
    </DndContext>}
    {removing && <ResponsiveOverlay phone={phone} open={removeOpen} onOpenChange={setRemoveOpen}
      onOpenChangeComplete={next => { if (!next) setRemoving(null) }} finalFocus={() => null}
      title={`Remove ${removing.label}?`}
      description={`${widgetCount(usage.get(removing.value) ?? 0)}. They show as unavailable after you save.`}
      footer={<>
        <Button variant="ghost" onClick={() => setRemoveOpen(false)}>Cancel</Button>
        <Button variant="destructive-outline" onClick={() => { remove(removing); setRemoveOpen(false) }}>Remove</Button>
      </>}>{null}</ResponsiveOverlay>}
  </RuledSection>
}

const choiceRow = "relative flex min-h-14 items-center gap-3 bg-haku-canvas py-2 pe-3 sm:pe-5 lg:pe-9"

type LineProps = { item: ListRow; used: number; onRemove: () => void; onEdit?: () => void }

function ChoiceRow({ position, onKey, ...line }: LineProps & { position: string; onKey: (event: KeyboardEvent) => void }) {
  const { item } = line
  const { listeners, attributes, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: item.value })
  return <li ref={setNodeRef} data-choice={item.value} data-dragging={isDragging || undefined}
    style={{ transform: CSS.Translate.toString(transform), transition }}
    className={cn(choiceRow, "ps-2 sm:ps-4 data-dragging:z-10 data-dragging:shadow-lg")}>
    <DragHandle label={`Reorder ${item.label}`} position={position} activatorRef={setActivatorNodeRef} listeners={listeners}
      describedBy={attributes["aria-describedby"]} onKeyDown={onKey} className="size-8 shrink-0 sm:size-8" />
    <ChoiceLine {...line} />
  </li>
}

function ChoiceLine({ item, used, onRemove, onEdit }: LineProps) {
  const note = [item.detail, used ? widgetCount(used) : undefined].filter(Boolean).join(" · ")
  return <>
    {item.color && <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />}
    {item.code && <span className="max-w-28 min-w-14 shrink-0 truncate font-mono text-sm text-haku-secondary">{item.code}</span>}
    <span className="min-w-0 flex-1">
      <span className="block truncate">{item.label}</span>
      {note && <span className="block truncate text-xs text-haku-secondary">{note}</span>}
    </span>
    {onEdit && <Button variant="ghost" size="icon-sm" aria-label={`Edit ${item.label}`} className="text-haku-secondary" onClick={onEdit}>
      <StudioIcon icon={PencilEdit02Icon} aria-hidden />
    </Button>}
    <Button variant="ghost" size="icon-sm" aria-label={`Remove ${item.label}`} className="text-haku-secondary" onClick={onRemove}>
      <StudioIcon icon={MinusSignCircleIcon} aria-hidden />
    </Button>
  </>
}
