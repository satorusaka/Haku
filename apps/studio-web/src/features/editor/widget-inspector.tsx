import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control"
import { LockIcon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import {
  gridRect, segmentedRows, targetFloor, targetRowsFit, v1BoundResourceIds, v2SettingDefaults, type GridProfile, type V1Binding, type V2MultipleInput,
  type V2SettingDeclaration, type V2WidgetNode, type V2WidgetPackage,
} from "@haku/contracts"
import { segmentedOptionCounts } from "@haku/renderer-react"
import { fieldLabel, isIconName, SettingField, type SettingContext } from "./settings/setting-field"
import { ListSetting } from "./settings/list-setting"
import { InspectorSections } from "./inspector-sections"
import { builtInIcons } from "./settings/option-icons"
import type { DraftWidget, EditorPage, GridPlacement, Point } from "./model"
import type { Footprint, Target } from "./placement"
import { defaultFootprint, footprintsFor, type CatalogEntry } from "./catalog"
import { coverSuggestion } from "./cover-suggestion"
import { fanSuggestion, lightSuggestion } from "./light-suggestion"
import {
  Combobox, ComboboxCollection, ComboboxEmpty, ComboboxGroup, ComboboxGroupLabel, ComboboxInput, ComboboxItem, ComboboxList, ComboboxPopup,
  ComboboxStatus,
} from "@/components/ui/combobox"

export type BindableLight = {
  id: string; label: string; availability: string; allowDeviceControl: boolean; capabilities: readonly string[]; integrationName?: string
  /** Where the adapter places it, lowest first, such as bus stops nearest first. Unordered ones follow by label. */
  order?: number
  /** The icon the integration suggests, from the Haku icon set. Icon settings start with it. */
  icon?: string | null
  /** The provider's own icon when Haku has no Material Symbol for it, such as `mdi:ray-vertex` (HAK-305). */
  requestedIcon?: string | null
  /** The current report of each capability, when Studio asked for them (the live editor's preview). */
  values?: Record<string, unknown>
}

export function widgetName(widget: DraftWidget) {
  return typeof widget.settings.label === "string" && widget.settings.label.trim() ? widget.settings.label : "Light"
}


const capabilityLabel: Record<string, string> = {
  "control.power.v1": "switch", "control.level.v1": "dimmer or level", "control.number.v1": "number", "control.press.v1": "button or scene",
  "control.mode.v1": "mode list", "cover.position.v1": "cover", "fan.control.v1": "fan", "light.control.v1": "light", "light.power.v1": "light", "light.warmth.v1": "light with warmth", "sensor.number.v1": "sensor", "sensor.state.v1": "state sensor", "media.playback.v1": "media player", "calendar.events.v1": "calendar", "climate.control.v1": "climate", "weather.forecast.v1": "weather",
}
/** What a multi-resource input's list is called in the inspector. */
const capabilityPlural: Record<string, string> = { "calendar.events.v1": "Calendars" }
/** Capabilities that take commands, for the Control status. */
const controllable = (capability: string) => capability === "light.power.v1" || capability === "light.control.v1" || capability === "light.warmth.v1" || capability === "fan.control.v1" || capability.startsWith("control.")

export function WidgetInspector({ widget, page, placement, parked, parkedAt, profile, resources, entry, selectedCount, onEdit, onMove }: {
  widget: DraftWidget
  page: EditorPage
  placement?: GridPlacement
  resources: readonly BindableLight[]
  /** The size an unplaced widget remembers from the page. */
  parked?: Footprint
  /** Where an unplaced widget sits, so a new size keeps it there. */
  parkedAt?: Point
  profile?: GridProfile
  /** The widget's catalog entry: its title, inputs, settings and footprints. */
  entry?: CatalogEntry
  selectedCount: number
  onEdit: (widget: DraftWidget) => void
  onMove: (target: Target) => void
}) {
  const footprints = footprintsFor(entry)
  // A cover widget bound to a cover another one suits better (a Blind on a garage door) says which.
  // A Switch or Slider bound to a light that the Light widget suits better says so too.
  const suggestion = (key: string) => {
    const bound = resources.find(item => item.id === widget.bindings[key])
    return coverSuggestion(entry?.key, bound) ?? lightSuggestion(entry?.key, bound) ?? fanSuggestion(entry?.key, bound)
  }
  const preferred = parked ?? defaultFootprint(footprints)
  const declaredInputs: Record<string, { capability: string; multiple?: V2MultipleInput }> = entry?.manifest.inputs ?? { light: { capability: "light.power.v1" } }
  const inputs = Object.entries(declaredInputs).map(([key, input]) => [key, input.capability] as const)
  const declared = entry?.manifest.settings ?? {}
  // A background setting (ADR-032 amendment, bare tiles) is a switch under Size, with the tile's shape, not in Settings.
  const settings = Object.entries(declared).filter(([key, declaration]) => key !== "label" && declaration.kind !== "background")
  const background = Object.entries(declared).find(([, declaration]) => declaration.kind === "background")
  const iconSettings = new Set(settings.flatMap(([key, declaration]) => declaration.kind === "icon" ? [key] : []))
  // The bound resources' current reports, by input key: what list settings offer their choices from.
  const reports = inputs.flatMap(([key, capability]) => {
    const values = resources.find(item => item.id === widget.bindings[key])?.values
    return values && Object.hasOwn(values, capability) ? [[key, values[capability]] as const] : []
  })
  const boundInputs = inputs.map(([key]) => key)
    .filter(key => v1BoundResourceIds(widget.bindings[key]).some(id => resources.some(item => item.id === id)))
  // An icon the integration asked for that Haku can't draw, so icon settings can say which one to replace.
  const untranslated = inputs.map(([key]) => resources.find(item => item.id === widget.bindings[key])).find(item => item?.requestedIcon)
  const context: SettingContext = { boundValues: reports.length ? Object.fromEntries(reports) : null, boundInputs,
    builtInIcons: entry ? builtInIcons(entry.manifest) : undefined,
    ...(untranslated?.requestedIcon ? { requestedIcon: { name: untranslated.requestedIcon, integration: untranslated.integrationName } } : {}) }
  // A bound control whose integration doesn't allow device control only shows state; the note under Resource says so.
  const readOnlyControl = inputs.filter(([, capability]) => controllable(capability))
    .map(([key]) => resources.find(item => item.id === widget.bindings[key])).some(item => item !== undefined && !item.allowDeviceControl)
  const width = placement?.cols ?? preferred.cols
  const height = placement?.rows ?? preferred.rows
  const kind = entry?.manifest.title ?? "Light"
  const root = entry?.manifest.layouts.find(layout => layout.footprint === `${width}x${height}`)?.root
  return <InspectorSections>
    <div>
      <h2 className="min-w-0 wrap-anywhere text-xl font-normal">{widgetName(widget)}</h2>
      <p className="mt-1 wrap-anywhere font-mono text-xs text-haku-secondary">{page.name} · {placement ? `${kind} ${width}×${height} · col ${placement.col + 1}, row ${placement.row + 1}` : "Unplaced"}</p>
      {selectedCount > 1 && <p className="mt-1 text-xs text-haku-secondary">{selectedCount} widgets selected. Edits here apply to this one.</p>}
    </div>
    {(placement || parkedAt) && <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between">
        <span id="editor-footprint-label" className={fieldLabel}>Size</span>
        <span aria-hidden className="font-mono text-xs text-haku-secondary">{width}×{height}</span>
      </div>
      {/* Each size drawn to scale in cells, so wide and tall read at a glance; six fit on one row. */}
      <SegmentedControl role="group" aria-labelledby="editor-footprint-label" className="grid w-full"
        style={{ gridTemplateColumns: `repeat(${Math.min(footprints.length, 6)}, minmax(0, 1fr))` }}>
        {footprints.map(size => {
          const active = size.cols === width && size.rows === height
          return <SegmentedControlItem key={`${size.cols}x${size.rows}`} aria-pressed={active}
            className="h-auto flex-col justify-end gap-1.5 px-0 pt-2 pb-1.5 font-mono text-xs font-normal sm:h-auto"
            data-pressed={active || undefined} disabled={footprints.length < 2} onClick={() => {
              if (active) return
              if (placement) onMove({ pageId: page.id, placement: { ...placement, ...size } })
              else if (parkedAt) onMove({ parking: parkedAt, size })
            }}>
            <FootprintShape cols={size.cols} rows={size.rows} active={active} />
            {size.cols}×{size.rows}
          </SegmentedControlItem>
        })}
      </SegmentedControl>
      {entry && root?.type === "segmented" && <SegmentedSizeNote node={root} manifest={entry.manifest} profile={profile}
        cols={width} rows={height} widget={widget} reports={context.boundValues} />}
    </div>}
    {background && <SettingField name={background[0]} declaration={background[1]} context={context}
      value={widget.settings[background[0]] ?? background[1].default}
      onChange={next => onEdit({ ...widget, settings: { ...widget.settings, [background[0]]: next } })} />}
    {inputs.length > 0 && <div className="grid grid-cols-1 gap-5">{inputs.map(([key, capability]) => {
      const items = resources.filter(item => item.capabilities.includes(capability) && item.availability !== "retired")
      const labelId = `editor-resource-${key}`
      const multiple = declaredInputs[key]?.multiple
      if (multiple) return <Field key={key} className="items-stretch gap-1 wrap-anywhere">
        <ResourceList name={key} label={capabilityPlural[capability] ?? (inputs.length > 1 ? `Resources · ${key}` : "Resources")}
          items={items} bound={widget.bindings[key]} max={multiple.max}
          onChange={ids => onEdit(bindResource(widget, entry, resources, key, ids, iconSettings))} />
        {!items.length && <p className="text-xs text-haku-secondary" role="note">
          No enabled {capabilityLabel[capability] ?? "matching"} resources yet. Add an integration, or ask the Owner to enable one.
        </p>}
      </Field>
      return <Field key={key} className="items-stretch gap-1 wrap-anywhere">
        <FieldLabel id={labelId} className={fieldLabel}>{inputs.length > 1 ? `Resource · ${key}` : "Resource"}</FieldLabel>
        <ResourcePicker labelId={labelId} items={items} bound={typeof widget.bindings[key] === "string" ? widget.bindings[key] : null}
          placeholder={`Choose a ${capabilityLabel[capability] ?? "resource"}`}
          onChange={id => onEdit(bindResource(widget, entry, resources, key, id, iconSettings))} />
        {suggestion(key) && <p className="text-xs text-haku-secondary" role="note">{suggestion(key)}</p>}
        {!items.length && <p className="text-xs text-haku-secondary" role="note">
          No enabled {capabilityLabel[capability] ?? "matching"} resources yet. Add an integration, or ask the Owner to enable one.
        </p>}
      </Field>
    })}
      {readOnlyControl && <p className="flex items-center gap-2 text-xs text-haku-secondary" role="note">
        <StudioIcon icon={LockIcon} className="size-3.5 shrink-0" aria-hidden />Read-only. The integration doesn’t allow control.
      </p>}
    </div>}
    <Field className="items-stretch gap-1"><FieldLabel className={fieldLabel}>Widget label</FieldLabel>
      <Input maxLength={120} defaultValue={widgetName(widget)} key={`${widget.id}-${widget.settings.label}`}
        onBlur={event => {
          const label = event.target.value.trim()
          if (label && label !== widget.settings.label) onEdit({ ...widget, settings: { ...widget.settings, label } })
          else if (!label) event.target.value = widgetName(widget)
        }} />
    </Field>
    {settings.length > 0 && <section aria-labelledby="editor-settings-label" className="grid grid-cols-1 gap-3 wrap-anywhere">
      <h3 id="editor-settings-label" className={fieldLabel}>Settings</h3>
      {settings.map(([key, declaration]) => <SettingField key={key} name={key} declaration={declaration} context={context}
        value={widget.settings[key] ?? declaration.default}
        onChange={next => onEdit({ ...widget, settings: { ...widget.settings, [key]: next } })} />)}
    </section>}
  </InspectorSections>
}

/** A footprint drawn as its cells, up to 4 × 4. */
function FootprintShape({ cols, rows, active }: { cols: number; rows: number; active: boolean }) {
  return <span aria-hidden className="grid gap-0.5" style={{ gridTemplateColumns: `repeat(${cols}, 6px)` }}>
    {Array.from({ length: cols * rows }, (_, index) => <span key={index}
      className={active ? "size-1.5 rounded-[1.5px] bg-haku-primary" : "size-1.5 rounded-[1.5px] bg-haku-secondary/50"} />)}
  </span>
}

function SegmentedSizeNote({ node, manifest, profile, cols, rows, widget, reports }: {
  node: Extract<V2WidgetNode, { type: "segmented" }>; manifest: V2WidgetPackage; profile?: GridProfile
  cols: number; rows: number; widget: DraftWidget; reports: SettingContext["boundValues"]
}) {
  const { eligible, visible } = segmentedOptionCounts(node, manifest, {
    inputs: Object.fromEntries(Object.entries(reports ?? {}).map(([key, value]) => [key, { availability: "ready", value }])),
    settings: { ...v2SettingDefaults(manifest.settings), ...widget.settings },
    now: new Date(),
  })
  const tile = profile && gridRect(profile, { col: 0, row: 0, cols, rows })
  const targetCount = reports !== null && Object.hasOwn(reports, node.input) ? visible : (visible || node.limit)
  const fits = !tile || targetRowsFit(tile.width, tile.height, segmentedRows(targetCount, node.arrangement))
  return <>
    <p className="text-xs text-haku-secondary" role="status">{eligible > visible
      ? `Shows ${visible} of ${eligible} available options at this size.`
      : `Shows up to ${node.limit} ${node.limit === 1 ? "option" : "options"} at this size.`}</p>
    {!fits && <p className="text-xs text-haku-secondary" role="note">
      These options need {targetFloor} px per touch target. Increase page zoom or show fewer options.
    </p>}
  </>
}

/**
 * Binds a resource to one of the widget's inputs. Settings still at their defaults follow the resource: the label takes
 * its name, so a new Switch reads "Desk lamp", and icon settings take the icon its integration suggests. A setting
 * that still shows the last resource's name or icon follows too; one the person chose stays. Lists and option icons whose
 * choices come from that input go back to their defaults when the resource changes: the old device's options mean
 * nothing to the new one (ADR-035).
 */
export function bindResource(widget: DraftWidget, entry: CatalogEntry | undefined, resources: readonly BindableLight[], key: string,
  binding: V1Binding, iconSettings: ReadonlySet<string>): DraftWidget {
  // Only a single resource lends the widget its name and icon; a list of calendars has no one name.
  const id = typeof binding === "string" ? binding : null
  const single = Object.keys(entry?.manifest.inputs ?? { light: true }).length === 1
  const defaults = v2SettingDefaults(entry?.manifest.settings ?? {})
  const before = resources.find(item => item.id === widget.bindings[key])
  const after = resources.find(item => item.id === id)
  const label = widget.settings.label
  // Only a widget that declares a label takes the resource's name: publish refuses a setting the widget doesn't declare.
  const hasLabel = !entry || Object.hasOwn(entry.manifest.settings, "label")
  const follows = single && after && hasLabel && (label === undefined || label === "" || label === defaults.label || label === entry?.title
    || before?.label === label)
  const icons = Object.fromEntries([...iconSettings].flatMap(setting => {
    const current = widget.settings[setting]
    const untouched = current === undefined || current === defaults[setting] || (before?.icon && current === before.icon)
    const next = after?.icon && isIconName(after.icon) ? after.icon : defaults[setting]
    return single && untouched && next !== current ? [[setting, next]] : []
  }))
  const changed = JSON.stringify(widget.bindings[key] ?? null) !== JSON.stringify(binding)
  const fromThisInput = Object.fromEntries(Object.entries(entry?.manifest.settings ?? {}).flatMap(([name, declaration]) =>
    changed && (declaration.kind === "list" || declaration.kind === "optionIcons") && !Array.isArray(declaration.of.choices)
      && declaration.of.choices.from.input === key && Object.hasOwn(widget.settings, name)
      ? [[name, declaration.default]] : []))
  // An undeclared label an earlier Studio added is dropped, so binding again fixes the widget.
  const { label: _undeclared, ...kept } = widget.settings
  return { ...widget, bindings: { ...widget.bindings, [key]: binding },
    settings: { ...(hasLabel ? widget.settings : kept), ...(follows ? { label: after.label } : {}), ...icons, ...fromThisInput } }
}

/**
 * The resources of a multi-resource input (a Calendar's calendars), as an ordered list setting: Shown holds the bound
 * ones in order (their order picks each one's colour), Hidden the rest. Emptied, the input is unbound.
 */
function ResourceList({ name, label, items, bound, max, onChange }: {
  name: string; label: string; items: readonly BindableLight[]; bound: V1Binding | undefined; max: number
  onChange: (ids: string[] | null) => void
}) {
  // Names repeat across integrations (two "Family" calendars), so each says where it is from when there are several.
  const several = new Set(items.map(item => item.integrationName)).size > 1
  const choices = [...items].sort((a, b) => (a.integrationName ?? "").localeCompare(b.integrationName ?? "") || byCatalogOrder(a, b))
    .map(item => ({ value: item.id, label: several && item.integrationName ? `${item.label} · ${item.integrationName}` : item.label }))
  const declaration: Extract<V2SettingDeclaration, { kind: "list" }> = { kind: "list", label, of: { choices }, max, default: [] }
  return <ListSetting name={`resources-${name}`} declaration={declaration} value={v1BoundResourceIds(bound)} context={{ boundValues: null }}
    onChange={value => onChange(Array.isArray(value) && value.length ? value.filter((id): id is string => typeof id === "string") : null)} />
}

type ResourceGroup = { value: string; items: BindableLight[] }
/** The adapter's order first, when it gives one, then by label. */
function byCatalogOrder(a: BindableLight, b: BindableLight) {
  return (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER) || a.label.localeCompare(b.label)
}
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
    .map(([value, members]): ResourceGroup => ({ value, items: members.sort(byCatalogOrder) }))
  // A binding the list no longer offers (disabled, retired or incompatible) stays visible until it is changed.
  const selected = bound ? items.find(item => item.id === bound)
    ?? { id: bound, label: "Unavailable resource", availability: "unavailable", allowDeviceControl: false, capabilities: [] } : null
  return <Combobox<BindableLight | null> items={groups} value={selected} limit={pickerLimit}
    itemToStringLabel={item => item?.label ?? ""} isItemEqualToValue={(item, value) => item?.id === value?.id}
    onValueChange={item => onChange(item?.id ?? null)}>
    <ComboboxInput aria-labelledby={labelId} placeholder={placeholder} showClear={Boolean(selected)}
      clearProps={{ "aria-label": "Unbind resource" }} />
    <ComboboxPopup className="w-(--anchor-width)">
      <ComboboxEmpty>No resources match.</ComboboxEmpty>
      <ComboboxList>
        {(group: ResourceGroup) => <ComboboxGroup key={group.value} items={group.items}>
          <ComboboxGroupLabel className="truncate" title={group.value}>{group.value}</ComboboxGroupLabel>
          <ComboboxCollection>
            {(item: BindableLight) => <ComboboxItem key={item.id} value={item}>
              <span className="block truncate" title={item.label}>{item.label}</span>
            </ComboboxItem>}
          </ComboboxCollection>
        </ComboboxGroup>}
      </ComboboxList>
      {items.length > pickerLimit && <ComboboxStatus>Showing up to {pickerLimit} of {items.length}. Type to narrow the list.</ComboboxStatus>}
    </ComboboxPopup>
  </Combobox>
}
