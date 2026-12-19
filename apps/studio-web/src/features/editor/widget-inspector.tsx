import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { RadioGroup, RadioPrimitive } from "@/components/ui/radio-group"
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control"
import { LockIcon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { targetFloor, v1BoundResourceIds, v1FollowsHousehold, v1HouseholdBinding, v1HouseholdBindingFor, v1HouseholdFollows, type GridProfile, type V1Binding } from "@haku/contracts"
import { ChoiceSegments } from "@/components/haku/choice-segments"
import { useHouseholdDefaults } from "@/api/queries"
import { v3EventKinds } from "@haku/contracts/v3"
import { fieldLabel, isIconName, SettingField, type SettingContext } from "./settings/setting-field"
import { InspectorSections } from "./inspector-sections"
import { builtInIcons, fieldDeclaration, fieldValue, settingDefaults, settingInput, settingValue } from "./settings/v3-setting"
import type { DraftWidget, EditorPage, GridPlacement, Point } from "./model"
import type { Footprint, Target } from "./placement"
import { ComplicationCatalogContext, controlInputs, defaultFootprint, footprintsFor, presentedInput, sizeChoicesFor, type CatalogEntry, type SizeChoice, type WidgetCatalog } from "./catalog"
import { NumberField, NumberFieldDecrement, NumberFieldGroup, NumberFieldIncrement, NumberFieldInput } from "@/components/ui/number-field"
import { useContext } from "react"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { CalendarColor } from "@haku/contracts/v3"
import { useSignedInOwner } from "@/session/session"
import { useSetResourceColor } from "@/features/integrations/data"
import { CalendarColorMenu, CalendarSwatch, calendarColorNames } from "@/features/integrations/calendar-color"
import { choiceSizeNote } from "./choice-size-note"
import { coverSuggestion } from "./cover-suggestion"
import { fanSuggestion, lightSuggestion } from "./light-suggestion"
import {
  Combobox, ComboboxChip, ComboboxChips, ComboboxChipsInput, ComboboxCollection, ComboboxEmpty, ComboboxGroup, ComboboxGroupLabel, ComboboxInput,
  ComboboxItem, ComboboxList, ComboboxPopup, ComboboxStatus, ComboboxValue,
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
  integrationId?: string
  /** A calendar's colour in every widget, the colour it has without a choice, and whether the Owner chose (HAK-371). */
  color?: CalendarColor
  automaticColor?: CalendarColor
  colorChosen?: boolean
}

/** The widget's label setting, else `fallback` (pass the catalog title where the widget may not be a light). */
/** A widget's own label, else its catalog title: widgets without a `label` setting (most extension widgets) go by their title. */
export function widgetName(widget: DraftWidget, from?: WidgetCatalog | CatalogEntry) {
  if (typeof widget.settings.label === "string" && widget.settings.label.trim()) return widget.settings.label
  const entry = from && "manifest" in from ? from : from?.get(widget.definitionId)
  return entry?.title ?? "Widget"
}


const capabilityLabel: Record<string, string> = {
  "control.power.v1": "switch", "control.level.v1": "dimmer or level", "control.number.v1": "number", "control.press.v1": "button or scene",
  "control.mode.v1": "mode list", "cover.position.v1": "cover", "fan.control.v1": "fan", "light.control.v1": "light", "light.power.v1": "light", "light.warmth.v1": "light with warmth", "sensor.number.v1": "sensor", "sensor.state.v1": "state sensor", "media.playback.v1": "media player", "calendar.events.v1": "calendar", "calendar.range.v1": "calendar", "climate.control.v1": "climate", "weather.forecast.v1": "weather",
}

/**
 * Whether a Full Page widget has anything of its own to set: complications, a resource or settings. Its size, label and
 * tile background don't apply to a page, so without these the Full Page inspector leaves its section out.
 */
export function fullPageWidgetHasFields(entry?: CatalogEntry) {
  if (!entry) return true
  const { slots, inputs, settings } = entry.manifest
  return Boolean(slots && Object.keys(slots).length) || Object.keys(inputs ?? {}).length > 0
    || Object.entries(settings ?? {}).some(([key, declaration]) => key !== "label" && declaration.kind !== "background")
}

export function WidgetInspector({ widget, page, placement, parked, parkedAt, profile, resources, entry, selectedCount, onEdit, onMove, headless = false }: {
  /** Leaves out the heading, for the Full Page inspector that heads the page and widget together. */
  headless?: boolean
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
  const owner = useSignedInOwner()
  const household = useHouseholdDefaults().data?.resolved
  const footprints = footprintsFor(entry)
  // A cover widget bound to a cover another one suits better (a Blind on a garage door) says which.
  // A Switch or Slider bound to a light that the Light widget suits better says so too.
  const suggestion = (key: string) => {
    const bound = resources.find(item => item.id === widget.bindings[key])
    return coverSuggestion(entry?.key, bound) ?? lightSuggestion(entry?.key, bound) ?? fanSuggestion(entry?.key, bound)
  }
  const preferred = parked ?? defaultFootprint(footprints)
  // v3 inputs bind one resource each (doc 33), or an ordered list with `multiple` (HAK-353). An optional input may stay empty.
  const declaredInputs = entry?.manifest.inputs ?? {}
  const inputs = Object.entries(declaredInputs).map(([key, input]) => [key, input.capability] as const)
  const controls = entry ? controlInputs(entry.manifest) : new Set<string>()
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
  const readOnlyControl = inputs.filter(([key]) => controls.has(key))
    .map(([key]) => resources.find(item => item.id === widget.bindings[key])).some(item => item !== undefined && !item.allowDeviceControl)
  const width = placement?.cols ?? preferred.cols
  const height = placement?.rows ?? preferred.rows
  const choices = sizeChoicesFor(entry)
  const current = choices.find(choice => covers(choice, width, height))
  const resizeTo = (size: Footprint) => {
    if (size.cols === width && size.rows === height) return
    if (placement) onMove({ pageId: page.id, placement: { ...placement, ...size } })
    else if (parkedAt) onMove({ parking: parkedAt, size })
  }
  const kind = entry?.manifest.title ?? "Widget"
  // A Full Page widget fills its page (doc 29): no size or position, and its slots take complications.
  const fullPage = page.fullPage?.instanceId === widget.id
  const presented = presentedInput(page, widget, entry)
  return <InspectorSections>
    {!headless && <div>
      <h2 className="min-w-0 wrap-anywhere text-xl font-normal">{typeof widget.settings.label === "string" && widget.settings.label.trim() ? widget.settings.label : kind}</h2>
      <p className="mt-1 wrap-anywhere font-mono text-xs text-haku-secondary">{page.name} · {fullPage ? `${kind} · ${page.cover ? "Cover" : "Full Page"}` : placement ? `${kind} ${width}×${height} · col ${placement.col + 1}, row ${placement.row + 1}` : "Unplaced"}</p>
      {selectedCount > 1 && <p className="mt-1 text-xs text-haku-secondary">{selectedCount} widgets selected. Edits here apply to this one.</p>}
    </div>}
    {fullPage && entry?.manifest.slots && <SlotsSection widget={widget} slots={entry.manifest.slots} resources={resources} onEdit={onEdit} />}
    {!fullPage && (placement || parkedAt) && <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between">
        <span id="editor-footprint-label" className={fieldLabel}>Size</span>
        <span aria-hidden className="font-mono text-xs text-haku-secondary">{width}×{height}</span>
      </div>
      {/* Each size drawn to scale in cells, so wide and tall read at a glance; six fit on one row. A range (doc 36) is one
          segment, drawn at the size the tile has in it, with Columns and Rows steppers under it. */}
      {/* A Radio Group drawn as segments, like every single choice in Studio (ChoiceSegments), laid out as a grid. */}
      <RadioGroup aria-labelledby="editor-footprint-label" value={current?.key ?? ""} disabled={footprints.length < 2}
        render={<SegmentedControl />} className="grid w-full gap-0"
        style={{ gridTemplateColumns: `repeat(${Math.min(choices.length, choices.some(isRange) ? 4 : 6)}, minmax(0, 1fr))` }}
        onValueChange={key => {
          const choice = choices.find(item => item.key === key)
          if (!choice || choice === current) return
          resizeTo(clampTo(choice, width, height))
        }}>
        {choices.map(choice => {
          const active = choice === current
          const shown = active ? { cols: width, rows: height } : { cols: choice.cols[0], rows: choice.rows[0] }
          return <RadioPrimitive.Root key={choice.key} value={choice.key} nativeButton
            render={<SegmentedControlItem className="h-auto flex-col justify-end gap-1.5 px-0 pt-2 pb-1.5 font-mono text-xs font-normal sm:h-auto" />}>
            <FootprintShape cols={shown.cols} rows={shown.rows} active={active} />
            {sizeChoiceLabel(choice)}
          </RadioPrimitive.Root>
        })}
      </RadioGroup>
      {current && isRange(current) && <div className="grid grid-cols-2 gap-2">
        {(["cols", "rows"] as const).map(axis => <Field key={axis} className="items-stretch gap-1">
          <FieldLabel id={`editor-footprint-${axis}`} className="text-xs text-haku-secondary">{axis === "cols" ? "Columns" : "Rows"}</FieldLabel>
          <NumberField key={`${axis}-${width}x${height}`} size="sm" min={current[axis][0]} max={current[axis][1]} step={1}
            disabled={current[axis][0] === current[axis][1]} defaultValue={axis === "cols" ? width : height}
            onValueCommitted={typed => {
              if (typed === null) return
              resizeTo(clampTo(current, axis === "cols" ? typed : width, axis === "rows" ? typed : height))
            }}>
            <NumberFieldGroup>
              <NumberFieldDecrement />
              <NumberFieldInput aria-labelledby={`editor-footprint-${axis}`} />
              <NumberFieldIncrement />
            </NumberFieldGroup>
          </NumberField>
        </Field>)}
      </div>}
      {entry && <ChoiceSizeNote note={choiceSizeNote({ manifest: entry.manifest, cols: width, rows: height, settings: widget.settings,
        reports: context.boundValues, profile })} />}
    </div>}
    {/* A page never draws the tile surface (doc 35), so a Full Page widget has no background to switch off. */}
    {!fullPage && background && <SettingField name={background[0]} declaration={fieldDeclaration(background[1])} context={context}
      value={fieldValue(background[1], widget.settings[background[0]])}
      onChange={next => onEdit({ ...widget, settings: { ...widget.settings, [background[0]]: settingValue(background[1], next) } })} />}
    {inputs.length > 0 && <div className="grid grid-cols-1 gap-5">{inputs.map(([key, capability]) => {
      const items = resources.filter(item => item.capabilities.includes(capability) && item.availability !== "retired")
      const labelId = `editor-resource-${key}`
      const optional = declaredInputs[key]?.optional
      // On a cover page the presenting input takes the event's resource each time the cover shows (HAK-326).
      if (key === presented && page.cover) return <Field key={key} className="items-stretch gap-1 wrap-anywhere">
        <FieldLabel className={fieldLabel}>{inputs.length > 1 ? `Resource · ${key}` : "Resource"}</FieldLabel>
        <p className="text-sm">Filled by the event</p>
        <p className="text-xs text-haku-secondary" role="note">Shows the {capabilityLabel[capability] ?? "resource"} that {v3EventKinds[page.cover].title.toLowerCase()} came from.</p>
      </Field>
      const multiple = declaredInputs[key]?.multiple
      // Calendars, weather and media can follow the household's defaults (P-HAK-17): Household, or resources chosen here.
      const followable = v1HouseholdFollows(capability)
      const follows = followable && v1FollowsHousehold(widget.bindings[key])
      const source = followable && <ChoiceSegments aria-labelledby={labelId} size="sm" className="w-full *:flex-1"
        value={follows ? "household" : "choose"}
        options={[{ value: "household", label: "Household" }, { value: "choose", label: "Choose" }]}
        onChange={next => {
          // Choosing starts from what the household shows now, so the list is there to edit.
          const chosen = household ? v1HouseholdBindingFor(capability, Boolean(multiple), household) : null
          onEdit(bindResource(widget, entry, resources, key, next === "household" ? v1HouseholdBinding : chosen, iconSettings))
        }} />
      if (follows) {
        const ids = household ? v1BoundResourceIds(v1HouseholdBindingFor(capability, Boolean(multiple), household)) : []
        const names = ids.map(id => resources.find(item => item.id === id)?.label).filter(Boolean).join(", ")
        return <Field key={key} className="items-stretch gap-1.5 wrap-anywhere">
          <FieldLabel id={labelId} className={fieldLabel}>{multiple
            ? (inputs.length > 1 ? `${resourcesLabel(capability)} · ${key}` : resourcesLabel(capability))
            : (inputs.length > 1 ? `Resource · ${key}` : "Resource")}</FieldLabel>
          {source}
          <p className="text-sm" role="status">{names || "None yet"}</p>
        </Field>
      }
      if (multiple) return <Field key={key} className="items-stretch gap-1 wrap-anywhere">
        <FieldLabel id={labelId} className={fieldLabel}>{inputs.length > 1 ? `${resourcesLabel(capability)} · ${key}` : resourcesLabel(capability)}
          {optional && <span className="ms-1 font-normal text-haku-secondary">Optional</span>}</FieldLabel>
        {source}
        <ResourceListPicker labelId={labelId} items={items} bound={v1BoundResourceIds(widget.bindings[key])} max={multiple.max}
          placeholder={`Add a ${capabilityLabel[capability] ?? "resource"}`}
          onChange={ids => onEdit(bindResource(widget, entry, resources, key, ids.length ? ids : null, iconSettings))} />
        <p className="text-xs text-haku-secondary" role="note">
          {optional ? "None shows the dates without events." : ""}{multiple.max ? ` Up to ${multiple.max}.` : ""}
          {items.some(item => item.color) ? " Each calendar keeps its own colour in every widget" + (owner ? "; its swatch changes it everywhere." : ". The Owner sets it.") : ""}
        </p>
        {!items.length && <p className="text-xs text-haku-secondary" role="note">
          No enabled {capabilityLabel[capability] ?? "matching"} resources yet. Add an integration, or ask the Owner to enable one.
        </p>}
      </Field>
      return <Field key={key} className="items-stretch gap-1 wrap-anywhere">
        <FieldLabel id={labelId} className={fieldLabel}>{inputs.length > 1 ? `Resource · ${key}` : "Resource"}
          {optional && <span className="ms-1 font-normal text-haku-secondary">Optional</span>}</FieldLabel>
        {source}
        <ResourcePicker labelId={labelId} items={items} bound={typeof widget.bindings[key] === "string" ? widget.bindings[key] : null}
          placeholder={optional ? "None" : `Choose a ${capabilityLabel[capability] ?? "resource"}`}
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
    {/* Only a widget that declares a label has one: publish refuses a setting the widget doesn't declare. */}
    {/* A Full Page widget shows no label of its own, so it has none to set. */}
    {!fullPage && (!entry || Object.hasOwn(entry.manifest.settings, "label")) && <Field className="items-stretch gap-1"><FieldLabel className={fieldLabel}>Widget label</FieldLabel>
      <Input maxLength={120} defaultValue={widgetName(widget)} key={`${widget.id}-${widget.settings.label}`}
        onBlur={event => {
          const label = event.target.value.trim()
          if (label && label !== widget.settings.label) onEdit({ ...widget, settings: { ...widget.settings, label } })
          else if (!label) event.target.value = widgetName(widget)
        }} />
    </Field>}
    {settings.length > 0 && <section aria-labelledby="editor-settings-label" className="grid grid-cols-1 gap-3 wrap-anywhere">
      <h3 id="editor-settings-label" className={fieldLabel}>Settings</h3>
      {settings.map(([key, declaration]) => <SettingField key={key} name={key} declaration={fieldDeclaration(declaration)} context={context}
        value={fieldValue(declaration, widget.settings[key])}
        onChange={next => onEdit({ ...widget, settings: { ...widget.settings, [key]: settingValue(declaration, next) } })} />)}
    </section>}
  </InspectorSections>
}

/** A slot's label: its key in words, such as "Top" or "Bottom left". */
const slotLabel = (key: string) => key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[-_]/g, " ").replace(/^./, first => first.toUpperCase())

/**
 * The complication in each of a Full Page widget's slots (doc 29): any installed complication whose shape the slot
 * accepts, or none, and a resource for each input the chosen one has. A required slot has no None.
 */
function SlotsSection({ widget, slots, resources, onEdit }: {
  widget: DraftWidget; slots: NonNullable<CatalogEntry["manifest"]["slots"]>; resources: readonly BindableLight[]; onEdit: (widget: DraftWidget) => void
}) {
  const complications = useContext(ComplicationCatalogContext)
  const chosen = widget.complications ?? {}
  const choose = (slot: string, definitionId: string) => {
    const { [slot]: _previous, ...rest } = chosen
    const next = definitionId === "none" ? rest : { ...rest, [slot]: { id: crypto.randomUUID(), definitionId, settings: {}, bindings: {} } }
    const { complications: _all, ...base } = widget
    onEdit(Object.keys(next).length ? { ...base, complications: next } : base)
  }
  const bind = (slot: string, key: string, id: string | null) => {
    const item = chosen[slot]
    if (item) onEdit({ ...widget, complications: { ...chosen, [slot]: { ...item, bindings: { ...item.bindings, [key]: id } } } })
  }
  return <section aria-labelledby="editor-slots-label" className="grid grid-cols-1 gap-3 wrap-anywhere">
    <h3 id="editor-slots-label" className={fieldLabel}>Complications</h3>
    {Object.entries(slots).map(([slot, declared]) => {
      const fits = [...complications.values()].filter(item => (declared.accepts as readonly string[]).includes(item.manifest.shape))
        .sort((a, b) => a.title.localeCompare(b.title))
      const current = chosen[slot]
      const entry = current && complications.get(current.definitionId)
      const choices = [...(declared.required ? [] : [{ value: "none", label: "None" }]), ...fits.map(item => ({ value: item.id, label: item.title }))]
      return <div key={slot} className="grid gap-2">
        {/* A dropdown row like Background: the list grows with every installed complication that fits. */}
        {choices.length ? <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-3">
          <span id={`editor-slot-${slot}`} className="text-sm text-haku-secondary">{slotLabel(slot)}</span>
          <Select items={choices} value={current?.definitionId ?? "none"} onValueChange={next => { if (next && next !== (current?.definitionId ?? "none")) choose(slot, next) }}>
            <SelectTrigger aria-labelledby={`editor-slot-${slot}`} size="sm"><SelectValue /></SelectTrigger>
            <SelectPopup alignItemWithTrigger={false}>{choices.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectPopup>
          </Select>
        </div>
          : <p className="text-xs text-haku-secondary" role="note">{slotLabel(slot)}: no installed complication fits this slot.</p>}
        {entry && Object.entries(entry.manifest.inputs).map(([key, input]) => {
          const labelId = `editor-slot-${slot}-${key}`
          const items = resources.filter(item => item.capabilities.includes(input.capability) && item.availability !== "retired")
          const bound = current.bindings[key]
          return <Field key={key} className="items-stretch gap-1">
            <FieldLabel id={labelId} className={fieldLabel}>{`${slotLabel(slot)} · ${key}`}</FieldLabel>
            <ResourcePicker labelId={labelId} items={items} bound={typeof bound === "string" ? bound : null}
              placeholder={input.optional ? "None" : `Choose a ${capabilityLabel[input.capability] ?? "resource"}`} onChange={id => bind(slot, key, id)} />
          </Field>
        })}
      </div>
    })}
  </section>
}

/** How many of a choice's options this size shows, and whether its segments clear the touch target (HAK-366). */
function ChoiceSizeNote({ note }: { note: ReturnType<typeof choiceSizeNote> }) {
  if (!note) return null
  return <>
    <p className="text-xs text-haku-secondary" role="status">{note.text}</p>
    {note.tight && <p className="text-xs text-haku-secondary" role="note">
      These options need {targetFloor} px per touch target. Increase page zoom or show fewer options.
    </p>}
  </>
}

const isRange = (choice: SizeChoice) => choice.cols[0] !== choice.cols[1] || choice.rows[0] !== choice.rows[1]
const covers = (choice: SizeChoice, cols: number, rows: number) =>
  cols >= choice.cols[0] && cols <= choice.cols[1] && rows >= choice.rows[0] && rows <= choice.rows[1]
/** The size in a choice nearest to cols × rows: the same size when it's inside. */
const clampTo = (choice: SizeChoice, cols: number, rows: number): Footprint => ({
  cols: Math.min(Math.max(cols, choice.cols[0]), choice.cols[1]), rows: Math.min(Math.max(rows, choice.rows[0]), choice.rows[1]),
})
/** "4×2", or a range as "4–6×4–8" (a side that doesn't change shows once: "2×3–4"). */
function sizeChoiceLabel({ cols, rows }: SizeChoice) {
  const side = ([low, high]: [number, number]) => low === high ? `${low}` : `${low}–${high}`
  return `${side(cols)}×${side(rows)}`
}

/** A footprint drawn as its cells: 6 px cells up to 4 × 4, smaller past that so a range's big sizes stay one row tall. */
function FootprintShape({ cols, rows, active }: { cols: number; rows: number; active: boolean }) {
  const cell = Math.max(cols, rows) > 4 ? Math.max(2, Math.floor(34 / Math.max(cols, rows)) - 1) : 6
  return <span aria-hidden className="grid gap-px" style={{ gridTemplateColumns: `repeat(${cols}, ${cell}px)`, gap: cell < 6 ? 1 : 2 }}>
    {Array.from({ length: cols * rows }, (_, index) => <span key={index} style={{ width: cell, height: cell }}
      className={active ? "rounded-[1.5px] bg-haku-primary" : "rounded-[1.5px] bg-haku-secondary/50"} />)}
  </span>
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
  const single = Object.keys(entry?.manifest.inputs ?? {}).length === 1
  const defaults = settingDefaults(entry?.manifest.settings ?? {})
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
  // Another resource's options mean nothing to the new one, so lists and icons drawn from this input go back to defaults.
  const changed = JSON.stringify(widget.bindings[key] ?? null) !== JSON.stringify(binding)
  const fromThisInput = Object.fromEntries(Object.entries(entry?.manifest.settings ?? {}).flatMap(([name, declaration]) =>
    changed && settingInput(declaration) === key && Object.hasOwn(widget.settings, name) ? [[name, declaration.default]] : []))
  // An undeclared label an earlier Studio added is dropped, so binding again fixes the widget.
  const { label: _undeclared, ...kept } = widget.settings
  return { ...widget, bindings: { ...widget.bindings, [key]: binding },
    settings: { ...(hasLabel ? widget.settings : kept), ...(follows ? { label: after.label } : {}), ...icons, ...fromThisInput } }
}

/** The label over an input that takes several resources: "Calendars" for calendars. */
const resourcesLabel = (capability: string) => capability.startsWith("calendar.") ? "Calendars" : "Resources"

/**
 * The resources of an input with `multiple` (HAK-353): chips in binding order, each with Remove, and the same grouped,
 * searchable list as one resource to add more, up to `max`. A calendar chip shows the calendar's own colour (HAK-371),
 * which its swatch changes for every widget; order is only the list's. Emptied, the input is unbound.
 */
function ResourceListPicker({ labelId, items, bound, max, placeholder, onChange }: {
  labelId: string
  items: readonly BindableLight[]
  bound: readonly string[]
  /** How many the input takes; no limit when unset (P-HAK-17). */
  max?: number
  placeholder: string
  onChange: (ids: string[]) => void
}) {
  const groups = resourceGroups(items)
  // A binding the list no longer offers (disabled, retired or incompatible) stays as a chip until it is removed.
  const selected = bound.map(id => items.find(item => item.id === id)
    ?? { id, label: "Unavailable resource", availability: "unavailable", allowDeviceControl: false, capabilities: [] })
  const full = max !== undefined && selected.length >= max
  // Names repeat across integrations (two "Family" calendars), so a chip says where it is from when there are several.
  const several = new Set(items.map(item => item.integrationName)).size > 1
  const chipLabel = (item: BindableLight) => several && item.integrationName ? `${item.label} · ${item.integrationName}` : item.label
  return <Combobox<BindableLight, true> multiple items={groups} value={selected} limit={pickerLimit}
    itemToStringLabel={item => item.label} isItemEqualToValue={(item, value) => item.id === value.id}
    onValueChange={next => onChange((max === undefined ? next : next.slice(0, max)).map(item => item.id))}>
    <ComboboxChips>
      <ComboboxValue>
        {(value: BindableLight[]) => <>
          {value.map(item => <ComboboxChip key={item.id} aria-label={chipLabel(item)} removeProps={{ "aria-label": `Remove ${chipLabel(item)}` }}>
            {item.color && <ChipColor item={item} label={chipLabel(item)} />}
            <span className="max-w-48 truncate" title={chipLabel(item)}>{chipLabel(item)}</span>
          </ComboboxChip>)}
          <ComboboxChipsInput aria-labelledby={labelId} placeholder={value.length ? (full ? "" : "Add") : placeholder}
            />
        </>}
      </ComboboxValue>
    </ComboboxChips>
    <ComboboxPopup>
      <ComboboxEmpty>No resources match.</ComboboxEmpty>
      <ComboboxList>
        {(group: ResourceGroup) => <ComboboxGroup key={group.value} items={group.items}>
          <ComboboxGroupLabel className="truncate" title={group.value}>{group.value}</ComboboxGroupLabel>
          <ComboboxCollection>
            {(item: BindableLight) => <ComboboxItem key={item.id} value={item} disabled={full && !bound.includes(item.id)}>
              <span className="flex min-w-0 items-center gap-2">{item.color && <CalendarSwatch color={item.color} className="size-2.5" />}
                <span className="block truncate" title={item.label}>{item.label}</span></span>
            </ComboboxItem>}
          </ComboboxCollection>
        </ComboboxGroup>}
      </ComboboxList>
      {full && <ComboboxStatus>Up to {max}. Remove one to add another.</ComboboxStatus>}
      {!full && items.length > pickerLimit && <ComboboxStatus>Showing up to {pickerLimit} of {items.length}. Type to narrow the list.</ComboboxStatus>}
    </ComboboxPopup>
  </Combobox>
}

/**
 * A calendar chip's colour (HAK-371): the Owner changes the calendar's colour here for every widget, the same colour
 * the integration's Resources set; an Editor sees it.
 */
function ChipColor({ item, label }: { item: BindableLight; label: string }) {
  const owner = useSignedInOwner()
  const recolor = useSetResourceColor()
  const state = { color: item.color!, automaticColor: item.automaticColor, colorChosen: item.colorChosen }
  // The chip starts with its own inset; the swatch sits in it.
  if (!owner || !item.integrationId) return <span className="-ms-1.5 flex size-6 items-center justify-center sm:size-5"
    title={calendarColorNames[item.color!]}><CalendarSwatch color={item.color!} className="size-2.5" /></span>
  return <CalendarColorMenu label={label} state={state} size="icon-xs" className="-ms-1.5 size-6 sm:size-5"
    disabled={recolor.isPending}
    onChange={color => recolor.mutate({ integrationId: item.integrationId!, resourceId: item.id, color })} />
}

/** Resources grouped by integration, groups by name and members in catalog order. */
function resourceGroups(items: readonly BindableLight[]): ResourceGroup[] {
  const byIntegration = new Map<string, BindableLight[]>()
  for (const item of items) {
    const name = item.integrationName ?? "Resources"
    byIntegration.set(name, [...(byIntegration.get(name) ?? []), item])
  }
  return [...byIntegration].sort(([first], [second]) => first.localeCompare(second))
    .map(([value, members]): ResourceGroup => ({ value, items: [...members].sort(byCatalogOrder) }))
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
  const groups = resourceGroups(items)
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
