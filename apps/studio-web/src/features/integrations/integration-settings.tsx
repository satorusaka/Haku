// An integration's Settings tab (Linear doc 12, HAK-387): the linked extension's settings as cards, one per section. A
// list setting gets its own card with a search the extension answers and a reorderable list; a location setting opens
// a dialog. Every change is a draft until Save, which applies plain changes to the running module without a reconnect.
import { DragHandle } from "@/components/haku/drag-handle"
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import { RequestError } from "@haku/browser"
import { useQuery } from "@tanstack/react-query"
import { closestCenter, DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core"
import { restrictToVerticalAxis } from "@dnd-kit/modifiers"
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import {
  Cancel01Icon, Key01Icon, Location01Icon, MinusSignCircleIcon, Search01Icon, Settings02Icon, ToggleOnIcon,
} from "@hugeicons/core-free-icons"
import { connectionSettingDefault, connectionSettingType, connectionSettingValueIssue, readChoices, readLocation } from "@haku/contracts"
import type { V1IntegrationSettingOption, V1LocationSettingValue, V1SettingChoice } from "@haku/contracts"
import { studioApi, type Integration, type IntegrationProvider, type IntegrationResource } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { useHousehold } from "@/api/queries"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { loadIconCatalog, useIconCatalog } from "@/features/editor/settings/icon-catalog"
import { SettingsBlock, SettingsRow, SettingsSelectRow } from "@/components/haku/settings-card"
import { RuledSection, ruledInset } from "@/components/haku/ruled-section"
import { Alert, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Combobox, ComboboxCollection, ComboboxEmpty, ComboboxGroup, ComboboxGroupLabel, ComboboxInput, ComboboxItem, ComboboxList,
  ComboboxPopup, ComboboxStatus,
} from "@/components/ui/combobox"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Radio, RadioGroup } from "@/components/ui/radio-group"
import { Switch } from "@/components/ui/switch"
import { StatusBadge } from "@/shell/status-badge"
import { parseCoordinates } from "@/features/displays/display-settings"
import { canLocate } from "@/lib/location"
import { cn } from "@/lib/utils"
import { SettingField, testableBy, type ConnectionSetting, type SavedConnectionSettings } from "./connection-settings"
import { AddressListCard } from "./addresses"
import { ApiKeyDialog } from "./api-key"
import { integrationKeys, useSaveIntegrationSettings } from "./data"

type Draft = Record<string, string>

/** The value a setting has now: the Owner's unsaved edit, the stored value, or the manifest's default. */
function currentValue(setting: ConnectionSetting, draft: Draft, saved: SavedConnectionSettings | undefined) {
  if (setting.key in draft) return draft[setting.key]!
  const stored = saved?.[setting.key]
  if (stored && "value" in stored && stored.value !== null) return stored.value
  return connectionSettingDefault(setting)
}

/** Whether a setting shows, by its `visibleWhen`. */
function visible(setting: ConnectionSetting, declared: readonly ConnectionSetting[], draft: Draft, saved: SavedConnectionSettings | undefined) {
  if (!setting.visibleWhen) return true
  const other = declared.find(item => item.key === setting.visibleWhen!.key)
  if (!other || !visible(other, declared, draft, saved)) return false
  return currentValue(other, draft, saved) === String(setting.visibleWhen.equals)
}

/** Settings drawn together: a run of plain settings in one section, or one list setting on its own card. */
type Block = { title: string; settings: ConnectionSetting[]; list?: ConnectionSetting }

export function settingBlocks(declared: readonly ConnectionSetting[], fallback: string): Block[] {
  const blocks: Block[] = []
  for (const setting of declared) {
    if (["choices", "addresses"].includes(connectionSettingType(setting))) { blocks.push({ title: setting.label, settings: [], list: setting }); continue }
    const title = setting.section ?? fallback
    const last = blocks.at(-1)
    if (last && !last.list && last.title === title) last.settings.push(setting)
    else {
      const earlier = blocks.find(block => !block.list && block.title === title)
      if (earlier) earlier.settings.push(setting)
      else blocks.push({ title, settings: [setting] })
    }
  }
  return blocks
}

/** The plain values a search can use: the draft over what's stored, without secrets. */
function plainDraft(declared: readonly ConnectionSetting[], draft: Draft) {
  return Object.fromEntries(declared.filter(setting => !setting.secret && setting.key in draft).map(setting => [setting.key, draft[setting.key]!]))
}

export function IntegrationSettings({ integration, declared, title, provider, saved, resources, phone, children }: {
  integration: Integration
  /** What the provider declares. */
  declared: readonly ConnectionSetting[]
  /** The card title for settings without a section. */
  title: string
  provider: IntegrationProvider
  saved: SavedConnectionSettings | undefined
  resources: IntegrationResource[] | undefined
  phone: boolean
  /** Cards after the settings, such as device control. */
  children?: ReactNode
}) {
  // Extension-declared icons are Material Symbols, drawn once Studio's catalog loads.
  useIconCatalog()
  useEffect(() => { if (declared.some(setting => setting.icon)) void loadIconCatalog() }, [declared])
  const [draft, setDraft] = useState<Draft>({})
  const [done, setDone] = useState(false)
  const changes = Object.keys(draft).length
  const dirty = changes > 0
  const set = (key: string, value: string) => { setDraft(current => ({ ...current, [key]: value })); setDone(false); save.reset() }
  const issue = declared.find(setting => setting.key in draft && visible(setting, declared, draft, saved) && draft[setting.key]!.trim()
    && connectionSettingValueIssue(setting, draft[setting.key]!.trim()))
  const save = useSaveIntegrationSettings(integration.id)
  const saveDraft = () => save.mutate(Object.fromEntries(Object.entries(draft).map(([key, value]) => [key, value.trim()])),
    { onSuccess: () => { setDraft({}); setDone(true) } })
  const blocks = settingBlocks(declared, title)
  // A new API key is tried at once, so it is saved with the addresses the Owner changed and hasn't saved.
  const addresses = declared.filter(setting => connectionSettingType(setting) === "address").map(setting => setting.key)

  return <div className="border-t border-haku-divider-subtle">
    {blocks.map(block => {
      if (block.list && !visible(block.list, declared, draft, saved)) return null
      if (block.list && connectionSettingType(block.list) === "addresses") {
        return <AddressListCard key={block.list.key} integration={integration} setting={block.list} provider={provider} phone={phone}
          stored={saved?.[block.list.key]} color={id => resources?.find(resource => resource.key === id)?.color ?? undefined} widgets={id => {
            const count = resources?.find(resource => resource.key === id && resource.availability !== "retired")?.publishedWidgetCount ?? 0
            return count ? widgetCount(count) : undefined
          }} />
      }
      // An extension's items lead with their code, such as a bus stop's; a built-in provider's IDs stay out of sight.
      if (block.list) return <ListSettingCard key={block.list.key} integration={integration} setting={block.list} phone={phone} codes={!provider.builtIn}
        value={currentValue(block.list, draft, saved)} onChange={value => set(block.list!.key, value)}
        search={plainDraft(declared, draft)} resources={resources} />
      const shown = block.settings.filter(setting => visible(setting, declared, draft, saved))
      if (!shown.length) return null
      const toggles = shown.length > 3 && shown.every(setting => connectionSettingType(setting) === "toggle" && !setting.help)
      const on = shown.filter(setting => currentValue(setting, draft, saved) === "true").length
      return <RuledSection key={block.title} title={block.title} columns={toggles} detail={toggles ? on === shown.length ? "All on" : `${on} of ${shown.length} on` : undefined}>
        {shown.map(setting => setting.key === provider.apiKey?.setting ? <ApiKeyRow key={setting.key} integration={integration} setting={setting}
          isSet={isSet(saved?.[setting.key]) || setting.required}
          provider={provider} phone={phone} values={Object.fromEntries(declared.filter(item => !item.secret).map(item => [item.key, currentValue(item, draft, saved)]))}
          changes={Object.fromEntries(addresses.filter(key => key in draft).map(key => [key, draft[key]!.trim()]))}
          onSaved={() => setDraft(current => Object.fromEntries(Object.entries(current).filter(([key]) => !addresses.includes(key))))} />
          : <SettingRow key={setting.key} setting={setting} value={currentValue(setting, draft, saved)}
          edited={setting.key in draft} stored={saved?.[setting.key]} provider={provider} phone={phone}
          onChange={value => set(setting.key, value)} />)}
      </RuledSection>
    })}
    {children}
    {save.isError && <Alert variant="error" role="alert" className="mx-4 my-4 w-auto sm:mx-6 lg:mx-10"><AlertTitle>{problemMessage(save.error)}</AlertTitle></Alert>}
    {issue && <Alert variant="error" role="alert" className="mx-4 my-4 w-auto sm:mx-6 lg:mx-10"><AlertTitle>{issue.label}: {connectionSettingValueIssue(issue, draft[issue.key]!.trim())}</AlertTitle></Alert>}
    {(dirty || done) && <div className="sticky bottom-0 z-10 flex min-h-14 items-center justify-end gap-2 border-b border-haku-divider-subtle bg-haku-canvas px-4 py-3 sm:px-6 lg:px-10">
      {done && !dirty && <p role="status" className="me-auto text-sm text-haku-secondary">Saved</p>}
      {dirty && <>
        <span className="me-auto text-sm text-haku-secondary">{changes === 1 ? "1 change" : `${changes} changes`}</span>
        <Button variant="outline" disabled={save.isPending} onClick={() => { setDraft({}); save.reset() }}>Discard</Button>
        <Button variant="jade" loading={save.isPending} disabled={Boolean(issue)} onClick={saveDraft}>Save</Button>
      </>}
    </div>}
  </div>
}

/** Whether a secret is filled in, the only thing Studio hears about it. */
const isSet = (stored: SavedConnectionSettings[string] | undefined) => Boolean(stored && "set" in stored && stored.set)

function SettingRow({ setting, value, edited, stored, provider, phone, onChange }: {
  setting: ConnectionSetting
  value: string
  edited: boolean
  stored: SavedConnectionSettings[string] | undefined
  provider: IntegrationProvider
  phone: boolean
  onChange: (value: string) => void
}) {
  const type = connectionSettingType(setting)
  if (setting.secret) return <SecretRow setting={setting} isSet={isSet(stored)} replaced={edited}
    phone={phone} onChange={onChange} />
  if (type === "location") return <LocationRow setting={setting} value={value} phone={phone} onChange={onChange} />
  if (type === "toggle") return <SettingsRow icon={setting.icon ?? ToggleOnIcon} label={setting.label} note={setting.help}>
    <Switch aria-label={setting.label} checked={value === "true"} onCheckedChange={checked => onChange(String(checked === true))} />
  </SettingsRow>
  if (type === "choice") return <SettingsSelectRow icon={setting.icon ?? Settings02Icon} label={setting.label} note={setting.help}
    value={value || null} items={[...setting.required ? [] : [{ value: "", label: "None" }], ...setting.options ?? []]} onChange={onChange} />
  // Text, numbers and addresses keep the add dialog's field, with its address test.
  return <SettingsBlock>
    <SettingField setting={setting} value={value} onChange={onChange} disabled={false}
      problem={value.trim() ? connectionSettingValueIssue(setting, value.trim()) : undefined}
      extensionId={testableBy(provider, setting)} />
  </SettingsBlock>
}

/** The API key the connection signs in with: a new one is tried and saved from its dialog. */
function ApiKeyRow({ integration, setting, isSet, provider, values, changes, phone, onSaved }: {
  integration: Integration; setting: ConnectionSetting; isSet: boolean; provider: IntegrationProvider; values: Record<string, string>; changes: Record<string, string>
  phone: boolean; onSaved: () => void
}) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const refused = integration.status === "invalidCredentials"
  return <SettingsRow icon={setting.icon ?? Key01Icon} label={setting.label} note={setting.help}>
    <div className="flex items-center gap-2">
      <StatusBadge tone={refused ? "danger" : isSet ? "positive" : "neutral"}>{refused ? "Not working" : isSet ? "Set" : "Not set"}</StatusBadge>
      <Button ref={button} variant="outline" size="sm" onClick={() => setOpen(true)}>{isSet ? "Replace…" : "Add…"}</Button>
    </div>
    <ApiKeyDialog integration={integration} provider={provider} values={values} isSet={isSet} changes={changes} phone={phone} open={open} onOpenChange={setOpen}
      onSaved={onSaved} finalFocus={() => button.current} />
  </SettingsRow>
}

/** A secret shows only whether it's set; Replace asks for a new one, which reconnects on Save. */
function SecretRow({ setting, isSet, replaced, phone, onChange }: {
  setting: ConnectionSetting; isSet: boolean; replaced: boolean; phone: boolean; onChange: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState("")
  const button = useRef<HTMLButtonElement>(null)
  const problem = typed.trim() ? connectionSettingValueIssue(setting, typed.trim()) : undefined
  return <SettingsRow icon={setting.icon ?? Key01Icon} label={setting.label} note={setting.help}>
    <div className="flex items-center gap-2">
      <StatusBadge tone={isSet || replaced ? "positive" : "neutral"}>{replaced ? "New" : isSet ? "Set" : "Not set"}</StatusBadge>
      <Button ref={button} variant="outline" size="sm" onClick={() => { setTyped(""); setOpen(true) }}>{isSet || replaced ? "Replace…" : "Set…"}</Button>
    </div>
    <ResponsiveOverlay phone={phone} open={open} onOpenChange={setOpen} onOpenChangeComplete={() => {}} finalFocus={() => button.current}
      title={setting.label} description={setting.help ?? ""}
      footer={<>
        <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
        <Button disabled={!typed.trim() || Boolean(problem)} onClick={() => { onChange(typed); setOpen(false) }}>Done</Button>
      </>}>
      <Field invalid={Boolean(problem)}>
        <FieldLabel>{setting.label}</FieldLabel>
        <Input type="password" autoComplete="off" value={typed} maxLength={setting.maxLength} onChange={event => setTyped(event.target.value)} />
        {problem && <FieldError match>{problem}</FieldError>}
      </Field>
    </ResponsiveOverlay>
  </SettingsRow>
}

const coordinates = (latitude: number, longitude: number) => `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`

function LocationRow({ setting, value, phone, onChange }: {
  setting: ConnectionSetting; value: string; phone: boolean; onChange: (value: string) => void
}) {
  const household = useHousehold().data?.location ?? null
  const place = readLocation(value) ?? { mode: "none" as const }
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const shown = place.mode === "custom" ? `Custom · ${coordinates(place.latitude, place.longitude)}`
    : place.mode === "household" ? "Household" : "None"
  return <SettingsRow icon={setting.icon ?? Location01Icon} label={setting.label} note={setting.help}>
    <div className="flex min-w-0 items-center gap-3">
      <span className="truncate text-haku-secondary">{shown}</span>
      <Button ref={button} variant="outline" size="sm" onClick={() => setOpen(true)}>Change…</Button>
    </div>
    {open && <LocationDialog setting={setting} place={place} household={household} phone={phone} open={open} onOpenChange={setOpen}
      finalFocus={() => button.current} onSave={next => { onChange(JSON.stringify(next)); setOpen(false) }} />}
  </SettingsRow>
}

function LocationDialog({ setting, place, household, phone, open, onOpenChange, finalFocus, onSave }: {
  setting: ConnectionSetting
  place: V1LocationSettingValue
  household: { latitude: number; longitude: number } | null
  phone: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  finalFocus: () => HTMLElement | null
  onSave: (place: V1LocationSettingValue) => void
}) {
  const [mode, setMode] = useState(place.mode)
  const [latitude, setLatitude] = useState(place.mode === "custom" ? String(place.latitude) : "")
  const [longitude, setLongitude] = useState(place.mode === "custom" ? String(place.longitude) : "")
  const [locating, setLocating] = useState("")
  const parsed = parseCoordinates(latitude, longitude)
  const valid = mode !== "custom" || parsed !== null
  function locate() {
    setLocating("Finding this device’s location…")
    navigator.geolocation.getCurrentPosition(position => {
      setMode("custom")
      setLatitude(position.coords.latitude.toFixed(4))
      setLongitude(position.coords.longitude.toFixed(4))
      setLocating("")
    }, () => setLocating("Haku couldn’t get this device’s location."), { timeout: 10_000, maximumAge: 600_000 })
  }
  const options: { mode: V1LocationSettingValue["mode"]; label: string; note?: string; disabled?: boolean }[] = [
    ...setting.allowNone === false ? [] : [{ mode: "none" as const, label: "None" }],
    { mode: "household", label: "Household location", note: household ? coordinates(household.latitude, household.longitude) : "Not set", disabled: !household },
    { mode: "custom", label: "Custom" },
  ]
  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={onOpenChange} onOpenChangeComplete={() => {}} finalFocus={finalFocus}
    title={setting.label} description={setting.help ?? ""}
    footer={<>
      <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button disabled={!valid} onClick={() => onSave(mode === "custom" ? { mode, ...parsed! } : { mode } as V1LocationSettingValue)}>Done</Button>
    </>}>
    <RadioGroup aria-label={setting.label} value={mode} onValueChange={next => setMode(next as V1LocationSettingValue["mode"])}
      className="gap-0 divide-y divide-haku-divider-subtle overflow-hidden rounded-xl border border-haku-divider-subtle">
      {options.map(option => <div key={option.mode} className="px-3.5 py-3">
        <label className={cn("flex items-start gap-3", option.disabled ? "opacity-64" : "cursor-pointer")}>
          <Radio value={option.mode} disabled={option.disabled} className="mt-0.5" />
          <span><span className="block">{option.label}</span>
            {option.note && <span className="block text-xs text-haku-secondary">{option.note}</span>}</span>
        </label>
        {option.mode === "custom" && mode === "custom" && <div className="mt-3 grid gap-2 ps-7">
          <div className="grid grid-cols-2 gap-2">
            <Input aria-label="Latitude" inputMode="decimal" placeholder="Latitude" value={latitude} onChange={event => setLatitude(event.target.value)} />
            <Input aria-label="Longitude" inputMode="decimal" placeholder="Longitude" value={longitude} onChange={event => setLongitude(event.target.value)} />
          </div>
          {canLocate() && <Button variant="secondary" size="sm" className="justify-self-start" onClick={locate}>Use this device’s location</Button>}
          {locating && <p role="status" className="text-sm text-haku-secondary">{locating}</p>}
        </div>}
      </div>)}
    </RadioGroup>
  </ResponsiveOverlay>
}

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

const widgetCount = (count: number) => count === 1 ? "Used by 1 widget" : `Used by ${count} widgets`

const inValueOrder = (items: V1SettingChoice[]) => [...items].sort((a, b) => a.value < b.value ? -1 : a.value > b.value ? 1 : 0)

/**
 * A list setting: the extension answers the search. Added items keep the order the Owner gives them, or that of their
 * values when the setting is `sorted`, and the extension lists them in it.
 */
function ListSettingCard({ integration, setting, value, onChange, search, resources, phone, codes }: {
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
  const [query, setQuery] = useState("")
  const [open, setOpen] = useState(false)
  const typed = useDebounced(query.trim(), 200)
  const searchKey = JSON.stringify(search)
  const options = useQuery({
    queryKey: [...integrationKeys.detail(integration.id), "setting-options", setting.key, typed, searchKey],
    queryFn: ({ signal }) => studioApi.searchIntegrationSettingOptions(integration.id, setting.key, typed, search, signal),
    enabled: open && !full,
    staleTime: 30_000,
    placeholderData: previous => previous,
    // Just connected or saved, the integration takes a moment before it can search.
    retry: (count, error) => error instanceof RequestError && error.problem.code === "INTEGRATION_NOT_CONNECTED" && count < 5,
    retryDelay: 1000,
  })
  const added = new Set(items.map(item => item.value))
  const groups = optionGroups((options.data?.options ?? []).filter(option => !added.has(option.value)))
  const usage = new Map((resources ?? []).filter(resource => resource.key && resource.availability !== "retired")
    .map(resource => [resource.key!, resource.publishedWidgetCount ?? 0]))
  const [removing, setRemoving] = useState<V1SettingChoice | null>(null)
  const [removeOpen, setRemoveOpen] = useState(false)
  const [announcement, setAnnouncement] = useState("")
  const commit = (next: V1SettingChoice[]) => onChange(JSON.stringify(sorted ? inValueOrder(next) : next))
  const add = (option: V1IntegrationSettingOption) => {
    if (full || added.has(option.value)) return
    commit([...items, { value: option.value, label: option.label, ...option.detail ? { detail: option.detail } : {}, ...option.code ? { code: option.code } : {} }])
    setQuery("")
    setAnnouncement(`${option.label} added.`)
  }
  const remove = (item: V1SettingChoice) => {
    commit(items.filter(other => other.value !== item.value))
    setAnnouncement(`${item.label} removed.`)
  }
  const askRemove = (item: V1SettingChoice) => {
    if ((usage.get(item.value) ?? 0) > 0) { setRemoving(item); setRemoveOpen(true) } else remove(item)
  }
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length) return
    commit(arrayMove(items, from, to))
    setAnnouncement(`${items[from]!.label} moved to position ${to + 1} of ${items.length}.`)
  }
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))
  const end = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    move(items.findIndex(item => item.value === active.id), items.findIndex(item => item.value === over.id))
  }
  const noun = setting.label.toLowerCase()

  // Names alone, such as areas, need no rows of their own, and their order says nothing.
  const codeOf = (item: V1SettingChoice) => item.code ?? (codes ? item.value : undefined)
  const chips = !codes && items.every(item => !item.detail && !item.code && !usage.has(item.value))

  return <RuledSection title={setting.label} detail={`${items.length} of ${max}`}>
    <div className={cn("grid gap-3 py-3", ruledInset)}><Combobox<V1IntegrationSettingOption | null> items={groups} filter={null} value={null} open={open && !full}
      onOpenChange={setOpen} inputValue={query} onInputValueChange={(next, details) => { if (details.reason !== "item-press") setQuery(next) }}
      itemToStringLabel={item => item?.label ?? ""} isItemEqualToValue={(item, other) => item?.value === other?.value}
      onValueChange={item => { if (item) add(item) }}>
      <ComboboxInput aria-label={setting.placeholder ?? `Add ${noun}`} placeholder={full ? `Up to ${max} ${noun}` : setting.placeholder ?? `Add ${noun}`}
        disabled={full} showTrigger={false} startAddon={<StudioIcon icon={Search01Icon} />} size="lg" />
      <ComboboxPopup className="w-(--anchor-width)">
        {options.isError ? <ComboboxStatus>{problemMessage(options.error)}</ComboboxStatus>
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
    {chips && items.length > 0 && <ul aria-label={setting.label} className="flex flex-wrap gap-2">{items.map(item => <li key={item.value}
      className="flex h-8 max-w-full items-center gap-1 rounded-lg border border-haku-divider-subtle ps-3 pe-1 text-sm">
      <span className="truncate">{item.label}</span>
      <Button variant="ghost" size="icon-xs" aria-label={`Remove ${item.label}`} className="text-haku-secondary" onClick={() => askRemove(item)}><StudioIcon icon={Cancel01Icon} aria-hidden /></Button>
    </li>)}</ul>}
    {/* In here, not after the list, where the section would draw a divider above it. */}
    <p role="status" className="sr-only">{announcement}</p>
    </div>
    {!chips && sorted && items.length > 0 && <ul aria-label={setting.label} className="divide-y divide-haku-divider-subtle">
      {items.map(item => <li key={item.value} className={cn(choiceRow, "ps-4 sm:ps-6")}>
        <ChoiceLine item={item} code={codeOf(item)} used={usage.get(item.value) ?? 0} onRemove={() => askRemove(item)} />
      </li>)}
    </ul>}
    {!chips && !sorted && items.length > 0 && <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis]} onDragEnd={end}
      accessibility={{
        screenReaderInstructions: { draggable: "Press the up or down arrow key to move the item, or drag it." },
        announcements: { onDragStart: () => undefined, onDragOver: () => undefined, onDragEnd: () => undefined, onDragCancel: () => undefined },
      }}>
      <SortableContext items={items.map(item => item.value)} strategy={verticalListSortingStrategy}>
        <ul aria-label={setting.label} className="divide-y divide-haku-divider-subtle">
          {items.map((item, index) => <ChoiceRow key={item.value} item={item} code={codeOf(item)} position={`${index + 1} of ${items.length}`}
            used={usage.get(item.value) ?? 0}
            onKey={event => {
              const offset = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0
              if (!offset) return
              event.preventDefault()
              move(index, index + offset)
              requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-choice="${globalThis.CSS.escape(item.value)}"] [data-drag-handle]`)?.focus())
            }}
            onRemove={() => askRemove(item)} />)}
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

function ChoiceRow({ item, code, position, used, onKey, onRemove }: {
  item: V1SettingChoice; code: string | undefined; position: string; used: number; onKey: (event: KeyboardEvent) => void; onRemove: () => void
}) {
  const { listeners, attributes, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: item.value })
  return <li ref={setNodeRef} data-choice={item.value} data-dragging={isDragging || undefined}
    style={{ transform: CSS.Translate.toString(transform), transition }}
    className={cn(choiceRow, "ps-2 sm:ps-4 data-dragging:z-10 data-dragging:shadow-lg")}>
    <DragHandle label={`Reorder ${item.label}`} position={position} activatorRef={setActivatorNodeRef} listeners={listeners}
      describedBy={attributes["aria-describedby"]} onKeyDown={onKey} className="size-8 shrink-0 sm:size-8" />
    <ChoiceLine item={item} code={code} used={used} onRemove={onRemove} />
  </li>
}

function ChoiceLine({ item, code, used, onRemove }: { item: V1SettingChoice; code: string | undefined; used: number; onRemove: () => void }) {
  const note = [item.detail, used ? widgetCount(used) : undefined].filter(Boolean).join(" · ")
  return <>
    {code && <span className="max-w-28 min-w-14 shrink-0 truncate font-mono text-sm text-haku-secondary">{code}</span>}
    <span className="min-w-0 flex-1">
      <span className="block truncate">{item.label}</span>
      {note && <span className="block truncate text-xs text-haku-secondary">{note}</span>}
    </span>
    <Button variant="ghost" size="icon-sm" aria-label={`Remove ${item.label}`} className="text-haku-secondary" onClick={onRemove}>
      <StudioIcon icon={MinusSignCircleIcon} aria-hidden />
    </Button>
  </>
}
