// An integration's Settings tab (Linear doc 12, HAK-387): the linked extension's settings as cards, one per section. A
// list setting gets its own card (see setting-lists); a location setting opens a dialog. Every change is a draft until Save, which applies plain changes to the running module without a reconnect.
import { useEffect, useRef, useState, type ReactNode } from "react"
import {
  Calendar03Icon, CheckListIcon, Clock01Icon, Key01Icon, Location01Icon, PaintBoardIcon, Settings02Icon, SlidersHorizontalIcon, TimerIcon, ToggleOnIcon,
} from "@hugeicons/core-free-icons"
import { connectionSettingDefault, connectionSettingType, connectionSettingValueIssue, readLocation, settingProblem, visibleSettings } from "@haku/contracts"
import type { V1LocationSettingValue } from "@haku/contracts"
import { type Integration, type IntegrationProvider, type IntegrationResource } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { useHousehold } from "@/api/queries"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { loadIconCatalog, useIconCatalog } from "@/features/editor/settings/icon-catalog"
import { SettingsBlock, SettingsRow, SettingsSelectRow, type SettingsIcon } from "@/components/haku/settings-card"
import { RuledSection } from "@/components/haku/ruled-section"
import { Alert, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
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
import { FoundSettingRow, FormListCard, ListSettingCard, widgetCount } from "./setting-lists"
import { hasControl, isWide, SettingControl } from "./setting-inputs"
import { useSettingFormats } from "./setting-values"
import { ApiKeyDialog } from "./api-key"
import { useSaveIntegrationSettings } from "./data"

type Draft = Record<string, string>

/** The value a setting has now: the Owner's unsaved edit, the stored value, or the manifest's default. */
function currentValue(setting: ConnectionSetting, draft: Draft, saved: SavedConnectionSettings | undefined) {
  if (setting.key in draft) return draft[setting.key]!
  const stored = saved?.[setting.key]
  if (stored && "value" in stored && stored.value !== null) return stored.value
  return connectionSettingDefault(setting)
}

/** Settings drawn together: a run of plain settings in one section, or one list setting on its own card. */
type Block = { title: string; settings: ConnectionSetting[]; list?: ConnectionSetting }

export function settingBlocks(declared: readonly ConnectionSetting[], fallback: string): Block[] {
  const blocks: Block[] = []
  for (const setting of declared) {
    if (["choices", "list", "addresses"].includes(connectionSettingType(setting))) { blocks.push({ title: setting.label, settings: [], list: setting }); continue }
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
  const { today } = useSettingFormats()
  const shownSettings = visibleSettings(declared, Object.fromEntries(declared.map(setting => [setting.key, currentValue(setting, draft, saved)])))
  const visible = (setting: ConnectionSetting) => shownSettings.includes(setting)
  /** What a save would be refused for. Only an edit can be wrong, or a field that another one's new value asks for. */
  const problemOf = (setting: ConnectionSetting) => {
    const stored = saved?.[setting.key]
    if (!(setting.key in draft) && (isSet(stored) || ["choices", "addresses", "location"].includes(connectionSettingType(setting)))) return undefined
    return settingProblem(setting, currentValue(setting, draft, saved), { today, stored: stored && "value" in stored ? stored.value ?? undefined : undefined })
  }
  const issue = dirty ? shownSettings.map(problemOf).find(Boolean) : undefined
  const save = useSaveIntegrationSettings(integration.id)
  const saveDraft = () => save.mutate(Object.fromEntries(Object.entries(draft).map(([key, value]) => [key, value.trim()])),
    { onSuccess: () => { setDraft({}); setDone(true) } })
  const blocks = settingBlocks(declared, title)
  // A new API key is tried at once, so it is saved with the addresses the Owner changed and hasn't saved.
  const addresses = declared.filter(setting => connectionSettingType(setting) === "address").map(setting => setting.key)

  return <div className="border-t border-haku-divider-subtle">
    {blocks.map(block => {
      if (block.list && !visible(block.list)) return null
      if (block.list && connectionSettingType(block.list) === "addresses") {
        return <AddressListCard key={block.list.key} integration={integration} setting={block.list} provider={provider} phone={phone}
          stored={saved?.[block.list.key]} color={id => resources?.find(resource => resource.key === id)?.color ?? undefined} widgets={id => {
            const count = resources?.find(resource => resource.key === id && resource.availability !== "retired")?.publishedWidgetCount ?? 0
            return count ? widgetCount(count) : undefined
          }} />
      }
      // An extension's items lead with their code, such as a bus stop's; a built-in provider's IDs stay out of sight.
      if (block.list && block.list.type === "list") return <FormListCard key={block.list.key} integration={integration} setting={block.list} phone={phone} resources={resources} search={plainDraft(declared, draft)}
        value={currentValue(block.list, draft, saved)} onChange={value => set(block.list!.key, value)} />
      if (block.list) return <ListSettingCard key={block.list.key} integration={integration} setting={block.list} phone={phone} codes={!provider.builtIn}
        value={currentValue(block.list, draft, saved)} onChange={value => set(block.list!.key, value)}
        search={plainDraft(declared, draft)} resources={resources} />
      const shown = block.settings.filter(visible)
      if (!shown.length) return null
      const toggles = shown.length > 3 && shown.every(setting => connectionSettingType(setting) === "toggle" && !setting.help)
      const on = shown.filter(setting => currentValue(setting, draft, saved) === "true").length
      return <RuledSection key={block.title} title={block.title} columns={toggles} detail={toggles ? on === shown.length ? "All on" : `${on} of ${shown.length} on` : undefined}>
        {shown.map(setting => setting.key === provider.apiKey?.setting ? <ApiKeyRow key={setting.key} integration={integration} setting={setting}
          isSet={isSet(saved?.[setting.key]) || setting.required}
          provider={provider} phone={phone} values={Object.fromEntries(declared.filter(item => !item.secret).map(item => [item.key, currentValue(item, draft, saved)]))}
          changes={Object.fromEntries(addresses.filter(key => key in draft).map(key => [key, draft[key]!.trim()]))}
          onSaved={() => setDraft(current => Object.fromEntries(Object.entries(current).filter(([key]) => !addresses.includes(key))))} />
          : setting.search ? <FoundSettingRow key={setting.key} integration={integration} setting={setting} value={currentValue(setting, draft, saved)}
            search={plainDraft(declared, draft)} onChange={value => set(setting.key, value)} />
          : <SettingRow key={setting.key} setting={setting} value={currentValue(setting, draft, saved)}
          edited={setting.key in draft} stored={saved?.[setting.key]} provider={provider} phone={phone}
          onChange={value => set(setting.key, value)} />)}
      </RuledSection>
    })}
    {children}
    {save.isError && <Alert variant="error" role="alert" className="mx-4 my-4 w-auto sm:mx-6 lg:mx-10"><AlertTitle>{problemMessage(save.error)}</AlertTitle></Alert>}
    {issue && <Alert variant="error" role="alert" className="mx-4 my-4 w-auto sm:mx-6 lg:mx-10"><AlertTitle>{issue}</AlertTitle></Alert>}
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

const controlIcons: Partial<Record<ReturnType<typeof connectionSettingType>, SettingsIcon>> = {
  date: Calendar03Icon, dateRange: Calendar03Icon, time: Clock01Icon, timeRange: Clock01Icon, duration: TimerIcon, color: PaintBoardIcon, choice: CheckListIcon,
}
/** Room for the widest value, so a row doesn't move as its value changes. */
const rowWidths: Partial<Record<ReturnType<typeof connectionSettingType>, string>> = { date: "w-56", dateRange: "w-full sm:w-72", number: "w-full sm:w-64", choice: "sm:max-w-md" }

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
  if (hasControl(setting)) return <SettingsRow icon={setting.icon ?? controlIcons[type] ?? SlidersHorizontalIcon} label={setting.label} note={setting.help}
    className={isWide(setting) ? "max-sm:flex-wrap max-sm:[&>div:last-child]:w-full max-sm:[&>div:last-child]:shrink" : undefined}>
    <div className={rowWidths[type]}><SettingControl setting={setting} value={value} onChange={onChange} /></div>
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
