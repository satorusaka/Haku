import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control"
import { StatusBadge } from "@/shell/status-badge"
import { StudioIcon } from "@/components/haku/icon"
import type { IconSvgElement } from "@hugeicons/react"
import { displayIcons } from "@haku/renderer-react"
import { InspectorSections } from "./inspector-sections"
import type { DraftWidget, EditorPage, GridPlacement, Point } from "./model"
import type { Footprint, Target } from "./placement"
import { defaultFootprint, footprintsFor, nodesOf, type CatalogEntry } from "./catalog"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Combobox, ComboboxCollection, ComboboxEmpty, ComboboxGroup, ComboboxGroupLabel, ComboboxInput, ComboboxItem, ComboboxList, ComboboxPopup,
  ComboboxStatus,
} from "@/components/ui/combobox"

export type BindableLight = {
  id: string; label: string; availability: string; allowDeviceControl: boolean; capabilities: readonly string[]; integrationName?: string
  /** The icon the integration suggests, from the Haku icon set. Icon settings start with it. */
  icon?: string | null
  /** The current report of each capability, when Studio asked for them (the live editor's preview). */
  values?: Record<string, unknown>
}

export function widgetName(widget: DraftWidget) {
  return typeof widget.settings.label === "string" && widget.settings.label.trim() ? widget.settings.label : "Light"
}


/** "temperatureUnit" → "Temperature unit". */
function settingLabel(key: string) {
  const words = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[._-]+/g, " ").toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** "volume-high" → "Volume high". */
function iconLabel(name: string) {
  const words = name.replace(/-/g, " ")
  return words.charAt(0).toUpperCase() + words.slice(1)
}

const fieldLabel = "font-mono text-xs/4 font-normal tracking-wider text-haku-secondary uppercase sm:text-xs/4"

const capabilityLabel: Record<string, string> = {
  "control.power.v1": "switch", "control.level.v1": "dimmer or level", "control.number.v1": "number", "control.press.v1": "button or scene",
  "control.mode.v1": "mode list", "light.power.v1": "light", "sensor.number.v1": "sensor", "media.playback.v1": "media player", "calendar.events.v1": "calendar", "climate.control.v1": "climate", "weather.forecast.v1": "weather",
}
/** Capabilities that take commands, for the Control status. */
const controllable = (capability: string) => capability === "light.power.v1" || capability.startsWith("control.")

/** The Haku icon set, for settings that name an icon (ADR-033). */
type IconName = keyof typeof displayIcons
const iconNames = Object.keys(displayIcons).sort() as IconName[]
const isIconName = (name: string): name is IconName => Object.hasOwn(displayIcons, name)

export function WidgetInspector({ widget, page, pages, placement, parked, parkedAt, resources, entry, selectedCount, onEdit, onMove, onPlace }: {
  widget: DraftWidget
  page: EditorPage
  pages: EditorPage[]
  placement?: GridPlacement
  resources: readonly BindableLight[]
  /** The size an unplaced widget remembers from the page. */
  parked?: Footprint
  /** Where an unplaced widget sits, so a new size keeps it there. */
  parkedAt?: Point
  /** The widget's catalog entry: its title, inputs, settings and footprints. */
  entry?: CatalogEntry
  selectedCount: number
  onEdit: (widget: DraftWidget) => void
  onMove: (target: Target) => void
  onPlace: (pageId: string, size: Footprint) => void
}) {
  const footprints = footprintsFor(entry)
  const preferred = parked ?? defaultFootprint(footprints)
  const inputs = Object.entries(entry?.manifest.inputs ?? { light: { capability: "light.power.v1" } }).map(([key, input]) => [key, input.capability] as const)
  const settings = Object.entries(entry?.manifest.settingDefaults ?? {}).filter(([key]) => key !== "label")
  // Settings that a node gives meaning to get a fitting control: an hour cycle, or body text.
  const nodes = entry ? nodesOf(entry.manifest) : []
  const settingOf = (value: unknown) => value && typeof value === "object" && "bind" in value && typeof value.bind === "string"
    && value.bind.startsWith("setting.") ? [value.bind.slice("setting.".length)] : []
  const hourCycles = new Set(nodes.flatMap(node => node.type === "time" ? settingOf(node.hourCycle) : []))
  const bodies = new Set(nodes.flatMap(node => node.type === "text" && node.role === "body" ? settingOf(node.text) : []))
  const iconSettings = new Set(nodes.flatMap(node => (node.type === "icon" || node.type === "toggle" || node.type === "button")
    && node.icon && "setting" in node.icon ? [node.icon.setting] : []))
  const controlled = inputs.filter(([, capability]) => controllable(capability))
    .map(([key]) => resources.find(item => item.id === widget.bindings[key])).filter(item => item !== undefined)
  const width = placement?.cols ?? preferred.cols
  const height = placement?.rows ?? preferred.rows
  const kind = entry?.manifest.title ?? "Light"
  return <InspectorSections>
    <div>
      <h2 className="min-w-0 wrap-anywhere text-xl font-normal">{widgetName(widget)}</h2>
      <p className="mt-1 wrap-anywhere font-mono text-xs text-haku-secondary">{page.name} · {placement ? `${kind} ${width}×${height} · col ${placement.col + 1}, row ${placement.row + 1}` : "Unplaced"}</p>
      {selectedCount > 1 && <p className="mt-1 text-xs text-haku-secondary">{selectedCount} widgets selected</p>}
    </div>
    {inputs.length > 0 && <div className="grid gap-5">{inputs.map(([key, capability]) => {
      const items = resources.filter(item => item.capabilities.includes(capability) && item.availability !== "retired")
      const labelId = `editor-resource-${key}`
      return <Field key={key} className="items-stretch gap-1">
        <FieldLabel id={labelId} className={fieldLabel}>{inputs.length > 1 ? `Resource · ${key}` : "Resource"}</FieldLabel>
        <ResourcePicker labelId={labelId} items={items} bound={widget.bindings[key] ?? null}
          placeholder={`Choose a ${capabilityLabel[capability] ?? "resource"}`}
          onChange={id => onEdit(bindResource(widget, entry, resources, key, id, iconSettings))} />
        {!items.length && <p className="text-xs text-haku-secondary" role="note">
          No enabled {capabilityLabel[capability] ?? "matching"} resources yet. Add an integration, or ask the Owner to enable one.
        </p>}
      </Field>
    })}</div>}
    {controlled.length > 0 && <section aria-labelledby="editor-control-label" className="grid justify-items-start gap-1.5">
      <h3 id="editor-control-label" className={fieldLabel}>Control</h3>
      <StatusBadge tone={controlled.every(item => item.allowDeviceControl) ? "positive" : "neutral"}>
        {controlled.every(item => item.allowDeviceControl) ? "Enabled" : "Read-only"}
      </StatusBadge>
      <p className="text-haku-secondary">{controlled.every(item => item.allowDeviceControl)
        ? "Works on this display. The integration allows device control."
        : "Shows state only. The integration doesn’t allow device control."}</p>
    </section>}
    {settings.length > 0 && <section aria-labelledby="editor-settings-label" className="grid gap-3">
      <h3 id="editor-settings-label" className={fieldLabel}>Settings</h3>
      {settings.map(([key, fallback]) => {
        const value = widget.settings[key] ?? fallback
        if (typeof fallback === "boolean") return <label key={key} className="flex items-center gap-2">
          <Checkbox checked={value === true} onCheckedChange={checked => onEdit({ ...widget, settings: { ...widget.settings, [key]: checked === true } })} />
          {settingLabel(key)}
        </label>
        if (hourCycles.has(key)) return <div key={key} className="grid gap-1">
          <span id={`editor-setting-${key}`} className={fieldLabel}>Clock</span>
          <SegmentedControl role="group" aria-labelledby={`editor-setting-${key}`} className="w-full">
            {([["h23", "24-hour"], ["h12", "12-hour"]] as const).map(([cycle, label]) => <SegmentedControlItem key={cycle} className="flex-1"
              aria-pressed={value === cycle} data-pressed={value === cycle || undefined}
              onClick={() => onEdit({ ...widget, settings: { ...widget.settings, [key]: cycle } })}>{label}</SegmentedControlItem>)}
          </SegmentedControl>
        </div>
        if (iconSettings.has(key)) return <Field key={key} className="items-stretch gap-1">
          <FieldLabel id={`editor-setting-${key}`} className={fieldLabel}>{settingLabel(key)}</FieldLabel>
          <IconPicker labelId={`editor-setting-${key}`} value={typeof value === "string" ? value : null}
            onChange={next => { if (next !== value) onEdit({ ...widget, settings: { ...widget.settings, [key]: next } }) }} />
          <FieldDescription className="text-xs">
            Icons are from <a className="text-haku-primary underline underline-offset-2" href="https://hugeicons.com/icons?style=Stroke&type=Rounded"
              target="_blank" rel="noreferrer">Hugeicons Stroke Rounded</a>. Type to search.
          </FieldDescription>
        </Field>
        if (bodies.has(key)) return <Field key={key} className="items-stretch gap-1"><FieldLabel>{settingLabel(key)}</FieldLabel>
          <Textarea key={`${widget.id}-${key}-${String(value)}`} maxLength={512} rows={4} defaultValue={value === null ? "" : String(value)}
            onBlur={event => { if (event.target.value !== value) onEdit({ ...widget, settings: { ...widget.settings, [key]: event.target.value } }) }} />
        </Field>
        return <Field key={key} className="items-stretch gap-1"><FieldLabel>{settingLabel(key)}</FieldLabel>
          <Input key={`${widget.id}-${key}-${String(value)}`} type={typeof fallback === "number" ? "number" : "text"} maxLength={512}
            defaultValue={value === null ? "" : String(value)} onBlur={event => {
              const raw = event.target.value
              const next = typeof fallback === "number" ? (raw.trim() === "" ? fallback : Number(raw)) : raw
              if (typeof next === "number" && !Number.isFinite(next)) return
              if (next !== value) onEdit({ ...widget, settings: { ...widget.settings, [key]: next } })
            }} />
        </Field>
      })}
    </section>}
    {(placement || parkedAt) && <div className="grid gap-1">
      <span id="editor-footprint-label" className={fieldLabel}>Size</span>
      <SegmentedControl role="group" aria-labelledby="editor-footprint-label" className="w-full flex-wrap">
        {footprints.map(size => {
          const active = size.cols === width && size.rows === height
          return <SegmentedControlItem key={`${size.cols}x${size.rows}`} className="flex-1 font-normal" aria-pressed={active}
            data-pressed={active || undefined} disabled={footprints.length < 2} onClick={() => {
              if (active) return
              if (placement) onMove({ pageId: page.id, placement: { ...placement, ...size } })
              else if (parkedAt) onMove({ parking: parkedAt, size })
            }}>{size.cols}×{size.rows}</SegmentedControlItem>
        })}
      </SegmentedControl>
    </div>}
    <div className="grid gap-4">
      <Field className="items-stretch gap-1"><FieldLabel className={fieldLabel}>Widget label</FieldLabel>
        <Input maxLength={120} defaultValue={widgetName(widget)} key={`${widget.id}-${widget.settings.label}`}
          onBlur={event => {
            const label = event.target.value.trim()
            if (label && label !== widget.settings.label) onEdit({ ...widget, settings: { ...widget.settings, label } })
            else if (!label) event.target.value = widgetName(widget)
          }} />
      </Field>
      <Field className="items-stretch gap-1">
        <FieldLabel id="editor-placement-label" className={fieldLabel}>Move to page</FieldLabel>
        <Select value={null} onValueChange={id => {
          if (id) onPlace(id, { cols: width, rows: height })
        }}>
          <SelectTrigger aria-labelledby="editor-placement-label"><SelectValue placeholder="Choose a page" /></SelectTrigger>
          <SelectPopup alignItemWithTrigger={false}>{pages.map(item => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectPopup>
        </Select>
      </Field>
    </div>
  </InspectorSections>
}

/**
 * Binds a resource to one of the widget's inputs. Settings still at their defaults follow the resource: the label takes
 * its name, so a new Switch reads "Desk lamp", and icon settings take the icon its integration suggests. A setting
 * that still shows the last resource's name or icon follows too; one the person chose stays.
 */
export function bindResource(widget: DraftWidget, entry: CatalogEntry | undefined, resources: readonly BindableLight[], key: string,
  id: string | null, iconSettings: ReadonlySet<string>): DraftWidget {
  const single = Object.keys(entry?.manifest.inputs ?? { light: true }).length === 1
  const defaults = entry?.manifest.settingDefaults ?? {}
  const before = resources.find(item => item.id === widget.bindings[key])
  const after = resources.find(item => item.id === id)
  const label = widget.settings.label
  const follows = single && after && (label === undefined || label === "" || label === defaults.label || label === entry?.title
    || before?.label === label)
  const icons = Object.fromEntries([...iconSettings].flatMap(setting => {
    const current = widget.settings[setting]
    const untouched = current === undefined || current === defaults[setting] || (before?.icon && current === before.icon)
    const next = after?.icon && isIconName(after.icon) ? after.icon : defaults[setting]
    return single && untouched && next !== current ? [[setting, next]] : []
  }))
  return { ...widget, bindings: { ...widget.bindings, [key]: id }, settings: { ...widget.settings, ...(follows ? { label: after.label } : {}), ...icons } }
}

type ResourceGroup = { value: string; items: BindableLight[] }
/** Rendering stays quick for large Home Assistant catalogs; typing narrows the rest. */
const pickerLimit = 100

/** Every enabled resource with the input's capability, searchable and grouped by integration (ADR-025). */
function ResourcePicker({ labelId, items, bound, placeholder, onChange }: {
  labelId: string
  items: readonly BindableLight[]
  bound: string | null
  placeholder: string
  onChange: (id: string | null) => void
}) {
  const byIntegration = new Map<string, BindableLight[]>()
  for (const item of items) {
    const name = item.integrationName ?? "Resources"
    byIntegration.set(name, [...(byIntegration.get(name) ?? []), item])
  }
  const groups = [...byIntegration].sort(([first], [second]) => first.localeCompare(second))
    .map(([value, members]): ResourceGroup => ({ value, items: members.sort((a, b) => a.label.localeCompare(b.label)) }))
  // A binding the list no longer offers (disabled, retired or incompatible) stays visible until it is changed.
  const selected = bound ? items.find(item => item.id === bound)
    ?? { id: bound, label: "Unavailable resource", availability: "unavailable", allowDeviceControl: false, capabilities: [] } : null
  return <Combobox<BindableLight | null> items={groups} value={selected} limit={pickerLimit}
    itemToStringLabel={item => item?.label ?? ""} isItemEqualToValue={(item, value) => item?.id === value?.id}
    onValueChange={item => onChange(item?.id ?? null)}>
    <ComboboxInput aria-labelledby={labelId} placeholder={placeholder} showClear={Boolean(selected)}
      clearProps={{ "aria-label": "Unbind resource" }} />
    <ComboboxPopup>
      <ComboboxEmpty>No resources match.</ComboboxEmpty>
      <ComboboxList>
        {(group: ResourceGroup) => <ComboboxGroup key={group.value} items={group.items}>
          <ComboboxGroupLabel>{group.value}</ComboboxGroupLabel>
          <ComboboxCollection>
            {(item: BindableLight) => <ComboboxItem key={item.id} value={item}>{item.label}</ComboboxItem>}
          </ComboboxCollection>
        </ComboboxGroup>}
      </ComboboxList>
      {items.length > pickerLimit && <ComboboxStatus>Showing up to {pickerLimit} of {items.length}. Type to narrow the list.</ComboboxStatus>}
    </ComboboxPopup>
  </Combobox>
}

/** The Haku icon set, searchable by name, each shown as it draws. */
function IconPicker({ labelId, value, onChange }: { labelId: string; value: string | null; onChange: (name: string) => void }) {
  const selected = value && isIconName(value) ? value : null
  return <Combobox<IconName | null> items={iconNames} value={selected} itemToStringLabel={name => name ? iconLabel(name) : ""}
    onValueChange={name => { if (name) onChange(name) }}>
    <ComboboxInput aria-labelledby={labelId} placeholder="Search icons"
      startAddon={selected ? <StudioIcon icon={displayIcons[selected] as unknown as IconSvgElement} className="size-4" /> : undefined} />
    <ComboboxPopup>
      <ComboboxEmpty>No icons match.</ComboboxEmpty>
      <ComboboxList>
        {(name: IconName) => <ComboboxItem key={name} value={name}>
          <span className="flex items-center gap-2"><StudioIcon icon={displayIcons[name] as unknown as IconSvgElement} className="size-4" />{iconLabel(name)}</span>
        </ComboboxItem>}
      </ComboboxList>
    </ComboboxPopup>
  </Combobox>
}
