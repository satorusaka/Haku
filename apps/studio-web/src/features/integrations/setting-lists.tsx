// The settings that hold lists (doc 12, HAK-842): found in the service by typing or with a form, or a form for each
// item, and the one row that finds a single item the same way.
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react"
import { RequestError } from "@haku/browser"
import { useMutation, useQuery } from "@tanstack/react-query"
import { closestCenter, DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core"
import { restrictToVerticalAxis } from "@dnd-kit/modifiers"
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { Cancel01Icon, MinusSignCircleIcon, PencilEdit02Icon, PlusSignIcon, Search01Icon } from "@hugeicons/core-free-icons"
import { connectionSettingDefault, readChoices, readFound, readListItems, settingFieldIssues, visibleSettings } from "@haku/contracts"
import type { V1IntegrationSettingOption, V1SettingChoice, V1SettingListItem } from "@haku/contracts"
import { studioApi, type Integration, type IntegrationResource } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { DragHandle } from "@/components/haku/drag-handle"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { RuledSection, ruledInset } from "@/components/haku/ruled-section"
import { SettingsBlock } from "@/components/haku/settings-card"
import { Alert, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Combobox, ComboboxCollection, ComboboxEmpty, ComboboxGroup, ComboboxGroupLabel, ComboboxInput, ComboboxItem, ComboboxList,
  ComboboxPopup, ComboboxStatus,
} from "@/components/ui/combobox"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Radio, RadioGroup } from "@/components/ui/radio-group"
import { cn } from "@/lib/utils"
import { SettingField, type ConnectionSetting } from "./connection-settings"
import { integrationKeys } from "./data"
import { itemRow, useSettingFormats, withArticle } from "./setting-values"

/** Search results the extension sent, by their group headings in the order they came. */
type OptionGroup = { value: string; items: V1IntegrationSettingOption[] }
function optionGroups(options: V1IntegrationSettingOption[]): OptionGroup[] {
  const groups: OptionGroup[] = []
  for (const option of options) {
    const name = option.group ?? ""
    const last = groups.at(-1)
    if (last && last.value === name) last.items.push(option)
    else groups.push({ value: name, items: [option] })
  }
  return groups
}

function useDebounced<T>(value: T, ms: number) {
  const [current, setCurrent] = useState(value)
  useEffect(() => { const timer = setTimeout(() => setCurrent(value), ms); return () => clearTimeout(timer) }, [value, ms])
  return current
}

export const widgetCount = (count: number) => count === 1 ? "Used by 1 widget" : `Used by ${count} widgets`

const inValueOrder = (items: V1SettingChoice[]) => [...items].sort((a, b) => a.value < b.value ? -1 : a.value > b.value ? 1 : 0)

/** Just connected or saved, the integration takes a moment before it can search. */
const waits = {
  retry: (count: number, error: Error) => error instanceof RequestError && error.problem.code === "INTEGRATION_NOT_CONNECTED" && count < 5,
  retryDelay: 1000,
}

/** A search box whose matches come from the extension. */
function SettingSearch({ integration, setting, search, label, placeholder, disabled = false, hidden, codes, picked, onPick }: {
  integration: Integration
  setting: ConnectionSetting
  /** The unsaved plain settings. */
  search: Record<string, string>
  label: string
  placeholder: string
  disabled?: boolean
  /** Values to leave out, such as those already in the list. */
  hidden?: ReadonlySet<string>
  codes: boolean
  /** What the box shows while nobody types, for a pick of one. */
  picked?: string
  onPick: (option: V1IntegrationSettingOption) => void
}) {
  const [query, setQuery] = useState("")
  const [open, setOpen] = useState(false)
  const typed = useDebounced(query.trim(), 200)
  const searchKey = JSON.stringify(search)
  const options = useQuery({
    queryKey: [...integrationKeys.detail(integration.id), "setting-options", setting.key, typed, searchKey],
    queryFn: ({ signal }) => studioApi.searchIntegrationSettingOptions(integration.id, setting.key, { query: typed }, search, signal),
    enabled: open && !disabled,
    staleTime: 30_000,
    placeholderData: previous => previous,
    ...waits,
  })
  const groups = optionGroups((options.data?.options ?? []).filter(option => !hidden?.has(option.value)))
  return <Combobox<V1IntegrationSettingOption | null> items={groups} filter={null} value={null} open={open && !disabled}
    onOpenChange={next => { setOpen(next); if (!next && picked !== undefined) setQuery("") }}
    inputValue={query || (open ? "" : picked ?? "")} onInputValueChange={(next, details) => { if (details.reason !== "item-press") setQuery(next) }}
    itemToStringLabel={item => item?.label ?? ""} isItemEqualToValue={(item, other) => item?.value === other?.value}
    onValueChange={item => { if (item) { onPick(item); setQuery("") } }}>
    <ComboboxInput aria-label={label} placeholder={placeholder} disabled={disabled} showTrigger={false} startAddon={<StudioIcon icon={Search01Icon} />} size="lg" />
    <ComboboxPopup className="w-(--anchor-width)">
      {options.isError ? <ComboboxStatus>{searchProblem(options.error)}</ComboboxStatus>
        : <ComboboxEmpty>{options.isFetching ? "Searching…" : "No matches"}</ComboboxEmpty>}
      <ComboboxList>
        {(group: OptionGroup) => <ComboboxGroup key={group.value || "results"} items={group.items}>
          {group.value && <ComboboxGroupLabel>{group.value}</ComboboxGroupLabel>}
          <ComboboxCollection>
            {(option: V1IntegrationSettingOption) => <ComboboxItem key={option.value} value={option} className="py-2">
              <OptionLine option={option} code={option.code ?? (codes ? option.value : undefined)} />
            </ComboboxItem>}
          </ComboboxCollection>
        </ComboboxGroup>}
      </ComboboxList>
    </ComboboxPopup>
  </Combobox>
}

/** The extension's own words for a search that failed, where it gave some. */
const searchProblem = (error: unknown) =>
  (error instanceof RequestError && error.problem.code === "SETTING_SEARCH_FAILED" && error.problem.testMessage) || problemMessage(error)

const chosen = ({ value, label, detail, code }: V1IntegrationSettingOption): V1SettingChoice => ({ value, label, ...detail ? { detail } : {}, ...code ? { code } : {} })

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
    {setting.fields ? <FindWithForm integration={integration} setting={setting} search={search} full={full} added={added} phone={phone} codes={codes} onAdd={add} />
      : <SettingSearch integration={integration} setting={setting} search={search} hidden={added} codes={codes} disabled={full}
        label={setting.placeholder ?? `Add ${noun}`} placeholder={full ? `Up to ${max} ${noun}` : setting.placeholder ?? `Add ${noun}`} onPick={add} />}
  </ItemListCard>
}

/** The values a new item's form starts with. */
const startValues = (setting: ConnectionSetting) => Object.fromEntries((setting.fields ?? []).map(field => [field.key, connectionSettingDefault(field)]))

/** A form's values and what is wrong with them. A problem shows once the Owner tries to go on, until they change that field. */
function useItemForm(setting: ConnectionSetting, initial: Record<string, string>) {
  const { today } = useSettingFormats()
  const fields = setting.fields ?? []
  const [values, setValues] = useState(initial)
  const [problems, setProblems] = useState<Record<string, string>>({})
  const shown = visibleSettings(fields, values)
  const filled = Object.fromEntries(shown.map(({ key }) => [key, (values[key] ?? "").trim()]).filter(([, value]) => value)) as Record<string, string>
  const form = useRef<HTMLFormElement>(null)
  const show = (next: Record<string, string>) => {
    setProblems(next)
    const first = shown.find(({ key }) => next[key])
    if (first) form.current?.querySelector<HTMLElement>(`[name="connection-setting-${first.key}"]`)?.focus()
  }
  return {
    form, shown, values, problems, filled, show,
    change(key: string, value: string) {
      setValues(current => ({ ...current, [key]: value }))
      setProblems(current => Object.fromEntries(Object.entries(current).filter(([name]) => name !== key)))
    },
    /** Whether the values can go on. */
    check() {
      const issues = settingFieldIssues(fields, filled, { today, stored: initial })
      show(Object.fromEntries(issues.map(({ key, message }) => [key, message])))
      return issues.length === 0
    },
  }
}

/** Adds to a list with the setting's form: it asks the service once, then the Owner adds a match. */
function FindWithForm({ integration, setting, search, full, added, phone, codes, onAdd }: {
  integration: Integration; setting: ConnectionSetting; search: Record<string, string>; full: boolean; added: ReadonlySet<string>; phone: boolean; codes: boolean
  onAdd: (option: V1IntegrationSettingOption) => void
}) {
  const [open, setOpen] = useState(false)
  // A new form each time it opens, and not while it closes.
  const [round, setRound] = useState(0)
  const button = useRef<HTMLButtonElement>(null)
  return <>
    <Button ref={button} variant="outline" className="justify-self-start" disabled={full} onClick={() => { setRound(round + 1); setOpen(true) }}>
      <StudioIcon icon={PlusSignIcon} aria-hidden />Add {withArticle(setting.item!)}
    </Button>
    {round > 0 && <FindDialog key={round} {...{ integration, setting, search, added, phone, codes, open }} onOpenChange={setOpen} finalFocus={() => button.current}
      onAdd={option => { onAdd(option); setOpen(false) }} />}
  </>
}

function FindDialog({ integration, setting, search, added, phone, codes, open, onOpenChange, finalFocus, onAdd }: {
  integration: Integration; setting: ConnectionSetting; search: Record<string, string>; added: ReadonlySet<string>; phone: boolean; codes: boolean
  open: boolean; onOpenChange: (open: boolean) => void; finalFocus: () => HTMLElement | null; onAdd: (option: V1IntegrationSettingOption) => void
}) {
  const noun = setting.item!
  const formId = useId()
  const [initial] = useState(() => startValues(setting))
  const form = useItemForm(setting, initial)
  const [pick, setPick] = useState<string>()
  const find = useMutation({
    ...waits, gcTime: 0,
    mutationFn: (fields: Record<string, string>) => studioApi.searchIntegrationSettingOptions(integration.id, setting.key, { fields }, search),
    onSuccess: ({ options }) => setPick(options.find(option => !added.has(option.value))?.value),
    onError: error => {
      if (!(error instanceof RequestError)) return
      const { field, testMessage, issues } = error.problem
      if (field) form.show({ [field]: testMessage ?? "Check this." })
      else if (issues?.length) form.show(Object.fromEntries(issues.map(({ path, message }) => [path.replace("/fields/", ""), message])))
    },
  })
  const options = find.data?.options
  const picked = options?.find(option => option.value === pick && !added.has(option.value))
  const atField = find.error instanceof RequestError && (find.error.problem.field || find.error.problem.issues?.length)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    event.stopPropagation()
    if (find.isPending) return
    if (picked) onAdd(picked)
    else if (form.check()) find.mutate(form.filled)
  }
  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={onOpenChange} onOpenChangeComplete={() => {}} finalFocus={finalFocus}
    title={`Add ${withArticle(noun)}`} description={setting.help}
    footer={<>
      <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button type="submit" form={formId} variant={picked ? "jade" : "default"} loading={find.isPending}>{picked ? `Add ${noun}` : `Find ${noun}`}</Button>
    </>}>
    <form ref={form.form} id={formId} noValidate onSubmit={submit} className="grid gap-4">
      <ItemFields form={form} disabled={find.isPending} onChange={() => { if (!find.isIdle) find.reset() }} />
      {options && options.length > 0 && <RadioGroup aria-label="Matches" value={picked?.value ?? ""} onValueChange={value => setPick(value as string)}
        className="gap-0 divide-y divide-haku-divider-subtle overflow-hidden rounded-xl border border-haku-divider-subtle">
        {options.map(option => <label key={option.value} className={cn("flex items-center gap-3 px-3.5 py-3", added.has(option.value) ? "opacity-64" : "cursor-pointer")}>
          <Radio value={option.value} disabled={added.has(option.value)} />
          <OptionLine option={added.has(option.value) ? { ...option, meta: "Added" } : option} code={options.length > 1 ? option.code ?? (codes ? option.value : undefined) : undefined} />
        </label>)}
      </RadioGroup>}
      <p role="status" className="text-sm text-haku-secondary empty:hidden">{options?.length === 0 ? "No matches" : ""}</p>
      {find.isError && !atField && <Alert variant="error" role="alert"><AlertTitle>{searchProblem(find.error)}</AlertTitle></Alert>}
    </form>
  </ResponsiveOverlay>
}

/** The fields of an item's form that show, two beside each other where they are short. */
function ItemFields({ form, disabled = false, onChange }: { form: ReturnType<typeof useItemForm>; disabled?: boolean; onChange?: () => void }) {
  return <div className={cn("grid items-start gap-4", form.shown.length === 2 && form.shown.every(field => !field.multiline && !field.multiple) && "sm:grid-cols-2")}>
    {form.shown.map(field => <SettingField key={field.key} setting={field} value={form.values[field.key] ?? ""} disabled={disabled} problem={form.problems[field.key]}
      extensionId={undefined} onChange={value => { form.change(field.key, value); onChange?.() }} />)}
  </div>
}

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), byte => byte.toString(16).padStart(2, "0")).join("")

/** A list whose items are small forms of their own. */
export function FormListCard({ setting, value, onChange, resources, phone }: {
  setting: ConnectionSetting; value: string; onChange: (value: string) => void; resources: IntegrationResource[] | undefined; phone: boolean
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
    <Button variant="outline" className="justify-self-start" disabled={items.length >= max} onClick={() => edit({ id: newId(), fields: startValues(setting) }, true)}>
      <StudioIcon icon={PlusSignIcon} aria-hidden />Add {withArticle(noun)}
    </Button>
    {editing && <ItemDialog key={editing.round} setting={setting} item={editing.item} isNew={editing.isNew} phone={phone} open={open} onOpenChange={setOpen}
      finalFocus={() => opener.current} onDone={done} />}
  </ItemListCard>
}

function ItemDialog({ setting, item, isNew, phone, open, onOpenChange, finalFocus, onDone }: {
  setting: ConnectionSetting; item: V1SettingListItem; isNew: boolean; phone: boolean; open: boolean; onOpenChange: (open: boolean) => void
  finalFocus: () => HTMLElement | null; onDone: (item: V1SettingListItem) => void
}) {
  const formId = useId()
  const form = useItemForm(setting, item.fields)
  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={onOpenChange} onOpenChangeComplete={() => {}} finalFocus={finalFocus}
    title={isNew ? `Add ${withArticle(setting.item!)}` : `Edit ${setting.item}`} description={setting.help}
    footer={<>
      <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button type="submit" form={formId}>{isNew ? `Add ${setting.item}` : "Done"}</Button>
    </>}>
    <form ref={form.form} id={formId} noValidate onSubmit={event => { event.preventDefault(); event.stopPropagation(); if (form.check()) onDone({ id: item.id, fields: form.filled }) }}>
      <ItemFields form={form} />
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

function OptionLine({ option, code }: { option: V1IntegrationSettingOption; code: string | undefined }) {
  return <span className="flex w-full min-w-0 items-center gap-3">
    {code && <span className="max-w-28 min-w-14 shrink-0 truncate font-mono text-xs text-haku-secondary">{code}</span>}
    <span className="min-w-0 flex-1">
      <span className="block truncate">{option.label}</span>
      {option.detail && <span className="block truncate text-xs text-haku-secondary">{option.detail}</span>}
    </span>
    {option.meta && <span className="shrink-0 text-xs text-haku-secondary">{option.meta}</span>}
  </span>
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
