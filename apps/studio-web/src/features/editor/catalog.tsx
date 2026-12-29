import { newId } from "@haku/browser"
import "@haku/renderer-react/widgets.css"
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ComponentProps } from "react"
import { boundIds, calendarRangeFor, policiesFor, readAgainMs, readCalendarRange, readHistory, readsOnRequest, readsWithSettings, readWithSettings, serverAsset, settingsReportMs, slotTexts, spacePaths, unboundCalendar, withSettings, type CalendarContext, type RuntimeResource, type SlotFill } from "@haku/browser/widget-runtime"
import { gridPitch, gridRect, referenceProfile, v1BoundResourceIds, v1FollowsHousehold, v1HouseholdBinding, v1HouseholdBindingFor, v1HouseholdFollows, type GridProfile, type Orientation, type V1Configuration, type V1ResolvedHouseholdDefaults } from "@haku/contracts"
import { alignListUnits, combineList, calendarRangeCapability, chosenPhotos, findPreset, presetManifest, civilDateOf, isListInput, listAvailability, listReport, widgetFootprint, widgetFootprintSizes, widgetFootprintSpans, isWidget, layoutActions, paintCalendarRange, previewData, standardRegistry, sunAt, type CalendarRangeReport, widgetGridScale, widgetPageSize, type ComplicationManifest, type WidgetManifest, type WidgetPackage, type WidgetPreset, type WidgetRegistry } from "@haku/contracts/widgets"
import { useSelectionPhoto } from "@/features/backgrounds/photo-data"
import { DisplayGrid, displayFirstWeekday, useDisplayStyle, usePagePhoto } from "@haku/renderer-react"
import { assetSource } from "@haku/browser/sample-pictures"
import { CannotShowTile, Widget, widgetBackground, type WidgetEnvironment } from "@haku/renderer-react/widgets"
import { useHousehold, useHouseholdDefaults, useHouseholdFormats } from "@/api/queries"
import type { DraftWidget, EditorPage, ParkedPosition, Point } from "./model"
import { lightFootprint, parkedFootprint, parkingSpots, unplacedWidgets, type Footprint } from "./placement"
import { useWidgetRegistry } from "./registry"
import { widgetName, type BindableLight } from "./widget-inspector"

/** An installed widget definition and the package of its active version, and the extension that supplies it, if any. */
export type CatalogEntry = {
  id: string; key: string; title: string; manifest: WidgetManifest
  extension?: { id: string; title: string; version: string } | null
  /**
   * Set on a preset's entry (HAK-491): the preset's key and the widget's own title. The entry's title is the preset's,
   * and its manifest is the widget's with the preset's settings as defaults and its sample in the preview.
   */
  preset?: { key: string; widget: string }
}

/** The entry a preset of `entry` adds from: the same widget definition, started and drawn with the preset. */
export function presetEntry(entry: CatalogEntry, preset: WidgetPreset): CatalogEntry {
  return { ...entry, title: preset.title, manifest: presetManifest(entry.manifest, preset), preset: { key: preset.key, widget: entry.title } }
}

/** A widget's entry and one entry for each of its presets, as the Add widget panel lists them. */
export function withPresets(entry: CatalogEntry): CatalogEntry[] {
  return [entry, ...(entry.manifest.presets ?? []).map(preset => presetEntry(entry, preset))]
}
/** Installed widgets by definition id. */
export type WidgetCatalog = ReadonlyMap<string, CatalogEntry>

export const lightKey = "haku.light"

export function isLight(entry?: CatalogEntry) {
  return entry?.key === lightKey
}

/** An installed complication (doc 29): it fills a Full Page widget's slot and never goes on the grid. */
export type ComplicationEntry = { id: string; key: string; title: string; manifest: ComplicationManifest; extension?: CatalogEntry["extension"] }
export type ComplicationCatalog = ReadonlyMap<string, ComplicationEntry>

/** Installed complications by definition id. */
export function complicationsOf(entries: (Omit<CatalogEntry, "manifest"> & { manifest: WidgetPackage })[]): ComplicationCatalog {
  return new Map(entries.flatMap(entry => entry.manifest.kind === "complication"
    ? [[entry.id, { id: entry.id, key: entry.key, title: entry.title, manifest: entry.manifest, extension: entry.extension }] as const] : []))
}

/** The complications Studio offers for Full Page slots. Empty until the catalog loads. */
export const ComplicationCatalogContext = createContext<ComplicationCatalog>(new Map())

/** Widgets only: complications fill Full Page slots and never go on the grid. */
export function catalogOf(entries: (Omit<CatalogEntry, "manifest"> & { manifest: WidgetPackage })[]): WidgetCatalog {
  return new Map(entries.flatMap(entry => isWidget(entry.manifest) ? [[entry.id, { ...entry, manifest: entry.manifest }] as const] : []))
}

/**
 * The grid footprints a widget's layouts offer, in package order. A range (doc 36) offers every size it covers, row by
 * row, so a tile resizes freely inside it, and a list (HAK-814) only the sizes it names. A Full Page layout isn't one (see isFullPageWidget).
 */
export function footprintsFor(entry?: CatalogEntry): Footprint[] {
  if (!entry) return [lightFootprint]
  const sizes = new Map<string, Footprint>()
  for (const { footprint } of entry.manifest.layouts) {
    for (const size of widgetFootprintSizes(footprint)) sizes.set(widgetFootprint(size.cols, size.rows), size)
  }
  return sizes.size ? [...sizes.values()] : [lightFootprint]
}

/** A size choice in the inspector: one exact size, or a range the tile resizes freely inside (doc 36). */
export type SizeChoice = { key: string; cols: [number, number]; rows: [number, number] }

/** The size choices a widget's layouts offer, in package order: one for each size or range a layout lists. */
export function sizeChoicesFor(entry?: CatalogEntry): SizeChoice[] {
  if (!entry) return [{ key: "2x2", cols: [2, 2], rows: [2, 2] }]
  return entry.manifest.layouts.flatMap(({ footprint }) => {
    return widgetFootprintSpans(footprint).map(span => ({ key: widgetFootprint(span.cols[0], span.rows[0]), ...span }))
  })
}

/** The size a new widget gets first: 2×2 when offered, otherwise the smallest declared footprint. */
export function defaultFootprint(footprints: Footprint[]): Footprint {
  return footprints.find(size => size.cols === 2 && size.rows === 2)
    ?? [...footprints].sort((a, b) => a.cols * a.rows - b.cols * b.rows)[0] ?? lightFootprint
}

/** The size an unplaced widget shows at: the size it was parked with, else its default. */
export function unplacedSize(catalog: WidgetCatalog, parking: ParkedPosition[], orientation: Orientation, widget: DraftWidget) {
  const footprints = footprintsFor(catalog.get(widget.definitionId))
  return parkedFootprint(parking, orientation, widget.id, footprints) ?? defaultFootprint(footprints)
}

/**
 * Where each of a page's unplaced widgets sits: where it was left, else packed in rows under the page in page order,
 * so many added at once stay close to it.
 */
export function unplacedSpots(configuration: V1Configuration, parking: ParkedPosition[], page: EditorPage, orientation: Orientation, catalog: WidgetCatalog) {
  const widgets = unplacedWidgets(page, orientation)
  const spots = parkingSpots(configuration, page.id, orientation, widgets.map(widget => unplacedSize(catalog, parking, orientation, widget)))
  return new Map<string, Point>(widgets.map((widget, index) => {
    const parked = parking.find(item => item.orientation === orientation && item.instanceId === widget.id)
    return [widget.id, parked?.x !== undefined && parked.y !== undefined ? { x: parked.x, y: parked.y } : spots[index]!]
  }))
}

/**
 * Whether a widget isn't ready to publish: a required input has no resource, or a bound resource is retired or no longer
 * offers the capability. An optional input may stay unbound (HAK-353: a calendar without one draws its dates). Resources
 * Studio doesn't know about are left to the publish review. Studio shows this in its own chrome, never on the tile (HAK-248).
 */
export function needsSetup(widget: DraftWidget, entry: CatalogEntry | undefined, resources: readonly BindableLight[], presented?: string) {
  return Object.entries(entry?.manifest.inputs ?? {}).some(([key, { capability, optional }]) => {
    // A cover's presenting input is filled by its event on the display (HAK-326).
    if (key === presented) return false
    // Following the household is a finished setup; publish says if the household has nothing for it (P-HAK-17).
    if (v1FollowsHousehold(widget.bindings[key])) return false
    const bound = v1BoundResourceIds(widget.bindings[key])
    if (!bound.length) return !optional
    return bound.some(id => {
      const resource = resources.find(item => item.id === id)
      return !!resource && (resource.availability === "retired" || !resource.capabilities.includes(capability))
    })
  })
}

/** Inputs a widget sends commands to from any of its layouts or its More drawer: the inputs that control a device. */
export function controlInputs(manifest: WidgetManifest) {
  const actions = layoutActions([manifest.layouts.map(layout => [layout.backdrop, layout.root, layout.ambient, layout.interactive]), manifest.drawer])
  return new Set(actions.map(action => action.input).filter(input => Object.hasOwn(manifest.inputs, input)))
}

/** The input a cover page's widget fills from its event's resource (HAK-326), when the widget is that page's cover. */
export function presentedInput(page: { cover?: string; fullPage?: { instanceId: string } } | undefined, widget: { id: string }, entry?: CatalogEntry) {
  if (!page?.cover || page.fullPage?.instanceId !== widget.id) return undefined
  return entry?.manifest.presents?.find(item => item.event === page.cover)?.input
}

/** A widget that only fills a page (doc 29): adding it adds a Full Page page. */
export function isFullPageWidget(entry?: CatalogEntry) {
  return Boolean(entry?.manifest.layouts.length && entry.manifest.layouts.every(layout => layout.footprint === "page"))
}

/**
 * What replaces the page's wallpaper behind a Full Page widget's background (doc 35): `theme` or `shader` when its page layouts ask for one, else the
 * page's wallpaper (undefined). The first page layout that sets one decides, as size classes share one choice.
 */
export function pageBackgroundOf(entry?: CatalogEntry) {
  const set = entry?.manifest.layouts.find(layout => layout.footprint === "page" && layout.background && layout.background !== "page")
  return typeof set?.background === "object" ? "shader" as const : set?.background === "theme" ? "theme" as const : undefined
}

/** The footprint a Full Page widget is drawn at: 0×0, the whole screen. */
export const fullPageFootprint: Footprint = { cols: 0, rows: 0 }

/** Sizes to try when placing, the default first. A Full Page widget has only its page. */
export function placementSizes(entry?: CatalogEntry): Footprint[] {
  if (isFullPageWidget(entry)) return [fullPageFootprint]
  const all = footprintsFor(entry)
  const first = defaultFootprint(all)
  return [first, ...all.filter(size => size !== first)]
}

/**
 * A fresh instance of a catalog widget with its declared setting defaults (a preset's, from a preset's entry). Calendars, weather and media inputs follow
 * the household's defaults (P-HAK-17); every other input starts unbound, for `withStartingResources` to fill (HAK-665).
 */
export function newWidget(entry: CatalogEntry, id: string = newId()): DraftWidget {
  const settings: DraftWidget["settings"] = Object.fromEntries(Object.entries(entry.manifest.settings).map(([name, setting]) => [name, setting.default]))
  if ("label" in settings) settings.label = typeof settings.label === "string" && settings.label ? settings.label : entry.title
  return {
    id, definitionId: entry.id, settings,
    // A preset's widget remembers it, so the inspector keeps suggesting the resources that suit it (HAK-491).
    ...(entry.preset ? { preset: entry.preset.key } : {}),
    bindings: Object.fromEntries(Object.entries(entry.manifest.inputs).map(([key, input]) =>
      [key, v1HouseholdFollows(input.capability) ? v1HouseholdBinding : null])),
  }
}

/** Bindings with those that follow the household bound to what its defaults stand for. */
function householdBindings(bindings: DraftWidget["bindings"], inputs: Record<string, { capability: string; multiple?: unknown }> | undefined,
  household: V1ResolvedHouseholdDefaults | undefined): DraftWidget["bindings"] {
  if (!Object.values(bindings).some(binding => v1FollowsHousehold(binding))) return bindings
  return Object.fromEntries(Object.entries(bindings).map(([key, binding]) => {
    if (!v1FollowsHousehold(binding)) return [key, binding]
    const input = inputs && Object.hasOwn(inputs, key) ? inputs[key] : undefined
    return [key, input && household ? v1HouseholdBindingFor(input.capability, Boolean(input.multiple), household) : null]
  }))
}

/**
 * The widget as it draws now: inputs that follow the household bound to what its defaults stand for (P-HAK-17), as
 * publish will bind them. Without the defaults yet, they draw unbound.
 */
export function withHouseholdBindings<W extends Pick<DraftWidget, "bindings" | "complications">>(widget: W,
  inputsOf: (definitionId: string | undefined) => Record<string, { capability: string; multiple?: unknown }> | undefined,
  definitionId: string | undefined, household: V1ResolvedHouseholdDefaults | undefined): W {
  const expand = (bindings: DraftWidget["bindings"], id: string | undefined) => householdBindings(bindings, inputsOf(id), household)
  const bindings = expand(widget.bindings, definitionId)
  const complications = widget.complications && Object.fromEntries(Object.entries(widget.complications).map(([slot, item]) =>
    [slot, { ...item, bindings: expand(item.bindings, item.definitionId) }]))
  return bindings === widget.bindings && !complications ? widget : { ...widget, bindings, ...(complications ? { complications } : {}) }
}

/**
 * The resources a placed widget draws in Studio (doc 33 §C). A bound input shows its resource's current report, ready
 * or stale like the resource, or loading until Studio has one. An unbound input shows the widget's own preview data, so
 * the canvas never draws a Setup or empty tile; Studio marks the widget as needing setup in its own chrome (HAK-248).
 * An unbound optional calendar is a finished setup, not a missing one, so it draws as the display will: its dates with
 * no events (HAK-353). Controls are offered only where the resource allows device control, and Studio never sends them.
 */
export function studioResources(widget: DraftWidget, entry: CatalogEntry, resources: readonly BindableLight[], footprint: string,
  registry: WidgetRegistry = standardRegistry, requested: Record<string, RuntimeResource | undefined> = {},
  calendar?: CalendarContext): Record<string, RuntimeResource> {
  const { manifest } = entry
  const sample = previewData(manifest, footprint, registry)
  return Object.fromEntries(Object.entries(manifest.inputs).map(([key, input]) => {
    const ids = boundIds(widget.bindings[key])
    const resourceId = ids[0]
    const contract = Object.hasOwn(registry, input.capability) ? registry[input.capability] : undefined
    const base = { label: "", capability: input.capability }
    if (!resourceId) {
      const empty = calendar && unboundCalendar(manifest, key, calendar)
      if (empty) return [key, empty]
      const report = sample.reports[key] ?? null
      return [key, { ...base, id: "preview." + key, report, availability: report ? "ready" : "unavailable", actions: [], complete: !!report }]
    }
    // A list input (HAK-481): one entry per bound resource, named and coloured with the Owner's overrides.
    if (isListInput(input) && !readsOnRequest(manifest, key)) {
      const found = ids.map(id => resources.find(item => item.id === id))
      const reportOf = (item: BindableLight | undefined) => item && (item.availability === "ready" || item.availability === "stale")
        && item.values && Object.hasOwn(item.values, input.capability) ? item.values[input.capability] as Record<string, unknown> | null : null
      const report = combineList(alignListUnits(listReport(ids.map((id, index) => {
        const item = found[index], own = reportOf(item)
        return { key: id, name: item?.label ?? "", icon: item?.icon ?? undefined, report: own, availability: own ? item!.availability as "ready" | "stale" : "unavailable" }
      }), widget.inputEntries?.[key])), input, contract?.report)
      const availability = listAvailability(report)
      // Each entry offers its own resource's controls; Studio never sends them.
      const entryActions = Object.fromEntries(found.flatMap(item => item?.allowDeviceControl ? [[item.id, Object.keys(contract?.actions ?? {})]] : []))
      const actions = [...new Set(Object.values(entryActions).flat())]
      const waiting = availability === "unavailable" && found.some(item => item?.availability === "ready" || item?.availability === "stale")
      return [key, { ...base, id: ids.join(","), report: availability === "unavailable" ? null : report as unknown as Record<string, unknown>,
        availability: waiting ? "loading" : availability, actions, entryActions, complete: availability === "ready", policies: policiesFor(actions) }]
    }
    if (readsOnRequest(manifest, key)) {
      const read = requested[key]
      if (!read) return [key, { ...base, id: ids.join(","), report: null, availability: "loading", actions: [], complete: false }]
      // A calendar shows in the colour Studio has for it now (HAK-371), so a colour just picked shows before the next read.
      return [key, input.capability === calendarRangeCapability && read.report
        ? { ...read, report: paintCalendarRange(read.report as unknown as CalendarRangeReport, ids.map(id => resources.find(item => item.id === id)?.color)) }
        : read]
    }
    const resource = resources.find(item => item.id === resourceId)
    if (!resource || (resource.availability !== "ready" && resource.availability !== "stale")) {
      return [key, { ...base, id: resourceId, report: null, availability: "unavailable", actions: [], complete: false }]
    }
    const report = resource.values && Object.hasOwn(resource.values, input.capability) ? resource.values[input.capability] as Record<string, unknown> | null : undefined
    const actions = resource.allowDeviceControl ? Object.keys(contract?.actions ?? {}) : []
    const live = { value: report ?? null, availability: report ? resource.availability as "ready" | "stale" : "loading" as const }
    // An input that passes its settings shows the report made for them (HAK-723).
    const own = readsWithSettings(manifest, key) ? withSettings(live as Parameters<typeof withSettings>[0], requested[key]) : live
    return [key, {
      ...base, id: resourceId, label: resource.label, report: own.value,
      availability: own.availability,
      actions, complete: !!own.value, policies: policiesFor(actions),
    }]
  }))
}

/**
 * A complication in a place, with its resources' current reports. Unlike a widget it never shows its preview data: with
 * nothing bound it is unavailable, as on the display.
 */
export function slotFill(manifest: ComplicationManifest, item: Pick<PlacedComplication, "settings" | "bindings">, resources: readonly BindableLight[],
  registry: WidgetRegistry, household?: V1ResolvedHouseholdDefaults): SlotFill {
  const bindings = householdBindings(item.bindings, manifest.inputs, household)
  const bound = Object.fromEntries(Object.entries(manifest.inputs).filter(([key]) => boundIds(bindings[key]).length))
  return { manifest, settings: item.settings,
    resources: studioResources({ ...noWidget, settings: item.settings, bindings }, { manifest: { ...manifest, inputs: bound } } as unknown as CatalogEntry, resources, "page", registry) }
}
export type PlacedComplication = NonNullable<DraftWidget["complications"]>[string]

/** The Space whose history and calendar ranges Studio reads for the widgets it draws. Unset: those inputs stay loading. */
export const StudioSpaceContext = createContext<string | undefined>(undefined)

/** A number for each report object, so an effect can follow a report without comparing it. */
const reportNumbers = new WeakMap<object, number>()
let lastReportNumber = 0
function reportNumber(report: unknown) {
  if (!report || typeof report !== "object") return 0
  if (!reportNumbers.has(report)) reportNumbers.set(report, ++lastReportNumber)
  return reportNumbers.get(report)!
}

/** Inputs of a placed widget read from the Space's routes: history, calendar ranges (doc 33 §C) and those that pass settings (HAK-723). */
function useRequested(entry: CatalogEntry | undefined, widget: DraftWidget, timeZone: string, firstWeekday: number, resources: readonly BindableLight[] = [], footprint?: string) {
  const spaceId = useContext(StudioSpaceContext)
  const [requested, setRequested] = useState<Record<string, RuntimeResource>>({})
  const manifest = entry?.manifest
  const keys = manifest ? Object.keys(manifest.inputs).filter(key => (readsOnRequest(manifest, key) || readsWithSettings(manifest, key)) && boundIds(widget.bindings[key]).length > 0) : []
  const day = civilDateOf(Date.now(), timeZone)
  // A list of histories (HAK-481) names its entries as the resources and the Owner's overrides do.
  const names = (key: string) => boundIds(widget.bindings[key]).map(id => {
    const item = resources.find(resource => resource.id === id)
    const own = widget.inputEntries?.[key]?.[id]
    return { key: id, name: own?.name ?? item?.label ?? "", ...(item?.icon ? { icon: item.icon } : {}), ...(own?.color ? { color: own.color } : {}) }
  })
  const reported = (key: string) => manifest && readsWithSettings(manifest, key)
    ? reportNumber(resources.find(item => item.id === boundIds(widget.bindings[key])[0])?.values?.[manifest.inputs[key]!.capability]) : 0
  const signature = JSON.stringify([spaceId, keys.map(key => [key, widget.bindings[key], names(key), reported(key)]), widget.settings, timeZone, firstWeekday, day, footprint])
  useEffect(() => {
    if (!manifest || !spaceId || !keys.length) return
    const abort = new AbortController()
    const paths = spacePaths(spaceId)
    let timer: number | undefined
    const read = () => void Promise.all(keys.map(async (key): Promise<[string, RuntimeResource]> => {
      const ids = boundIds(widget.bindings[key])
      if (readsWithSettings(manifest, key)) return [key, await readWithSettings(paths, manifest, key, ids[0]!, widget.settings, abort.signal)]
      // An input may read another window at this size (HAK-488) or the Owner's period (P-HAK-18).
      if (manifest.inputs[key]!.history) return [key, await readHistory(paths, manifest, key, ids, abort.signal, names(key), { footprint, settings: widget.settings })]
      const range = calendarRangeFor(manifest, key, widget.settings, Date.now(), timeZone, firstWeekday)
      // Several calendars (HAK-353) read in one request, merged by the server in binding order.
      return [key, range ? await readCalendarRange(paths, manifest, key, ids, range, abort.signal)
        : { id: ids.join(","), label: "", capability: manifest.inputs[key]!.capability, report: null, availability: "unavailable", actions: [], complete: false }]
    })).then(entries => {
      if (abort.signal.aborted) return
      setRequested(Object.fromEntries(entries))
      if (entries.some(([key, resource]) => !manifest.inputs[key]!.history && resource.availability === "unavailable")) timer = window.setTimeout(read, readAgainMs)
      else if (keys.some(key => readsWithSettings(manifest, key))) timer = window.setTimeout(read, settingsReportMs)
    }).catch(() => undefined)
    read()
    return () => { abort.abort(); window.clearTimeout(timer) }
    // The signature covers everything the reads depend on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, manifest])
  return requested
}

/** The look a tile gets from the grid it sits on: real cell size, pitch and zoom (as the display draws it). */
export function tileEnvironment(profile: GridProfile, cols: number, rows: number) {
  const orientation = profile.widthCssPx >= profile.heightCssPx ? "landscape" as const : "portrait" as const
  // 0×0 is a Full Page widget (doc 29): the whole screen at real size, with the page layout for its size class (doc 32).
  if (!cols) {
    const zoom = profile.zoom ?? 100
    return { width: profile.widthCssPx, height: profile.heightCssPx, pitch: gridPitch(profile), zoom, orientation,
      pageSize: widgetPageSize(profile.widthCssPx, profile.heightCssPx, zoom) }
  }
  const { width, height } = gridRect(profile, { col: 0, row: 0, cols, rows })
  return { width, height, pitch: gridPitch(profile), zoom: widgetGridScale(profile), orientation }
}

/** The footprint a placement draws: `page` for a Full Page widget (0×0), else its cells. */
export const footprintKey = (cols: number, rows: number) => cols ? `${cols}x${rows}` : "page"

/**
 * Draws a widget instance the way the display will (doc 33 §C), with the household's formats and the surrounding
 * display style, or a labelled placeholder for an unknown definition. Studio previews are inert: nothing is sent.
 */
/** Every string in a value: the resource ids a widget's bindings, or the household's defaults, can name. */
function strings(value: unknown, into: Set<string>): Set<string> {
  if (typeof value === "string") into.add(value)
  else if (Array.isArray(value)) value.forEach(item => strings(item, into))
  else if (value && typeof value === "object") Object.values(value).forEach(item => strings(item, into))
  return into
}

/**
 * The resources a placed widget can draw: those its inputs and its slots' inputs are bound to, and the household's
 * defaults when an input follows the household. The list stays the same array while those resources are unchanged, so a
 * value pushed for another device doesn't redraw this widget (a pushed value replaces only its own resource's entry).
 */
export function useOwnResources(widget: DraftWidget, resources: readonly BindableLight[]): readonly BindableLight[] {
  const household = useHouseholdDefaults().data?.resolved
  const follows = [widget.bindings, ...Object.values(widget.complications ?? {}).map(item => item.bindings)]
    .some(bindings => Object.values(bindings).some(binding => v1FollowsHousehold(binding)))
  const ids = useMemo(() => {
    const found = strings([widget.bindings, Object.values(widget.complications ?? {}).map(item => item.bindings)], new Set())
    return follows ? strings(household, found) : found
  }, [widget.bindings, widget.complications, follows, household])
  const own = resources.filter(resource => ids.has(resource.id))
  const kept = useRef(own)
  if (own.length !== kept.current.length || own.some((resource, index) => resource !== kept.current[index])) kept.current = own
  return kept.current
}

/** A placed widget with its preset, household defaults and current reports, ready to draw. */
function usePlaced(placed: DraftWidget, own: CatalogEntry | undefined, footprint: string, resources: readonly BindableLight[]) {
  // A widget added from a preset (HAK-491) draws an unbound input from the preset's sample, as its card in the picker did.
  const entry = useMemo(() => {
    const preset = own && findPreset(own.manifest, placed.preset)
    return own && preset ? presetEntry(own, preset) : own
  }, [own, placed.preset])
  const household = useHouseholdDefaults().data?.resolved
  const complicationCatalog = useContext(ComplicationCatalogContext)
  // Inputs that follow the household draw its defaults (P-HAK-17).
  const widget = useMemo(() => withHouseholdBindings(placed, id => id === placed.definitionId ? entry?.manifest.inputs
    : complicationCatalog.get(id ?? "")?.manifest.inputs, placed.definitionId, household), [placed, entry, complicationCatalog, household])
  const formats = useHouseholdFormats()
  const timeZone = useHousehold().data?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  const firstWeekday = displayFirstWeekday(formats)
  const requested = useRequested(entry, widget, timeZone, firstWeekday, resources, footprint)
  const registry = useWidgetRegistry()
  const day = civilDateOf(Date.now(), timeZone)
  const drawn = useMemo(() => entry ? studioResources(widget, entry, resources, footprint, registry, requested,
    { settings: widget.settings, now: Date.now(), timeZone, firstWeekday }) : {},
  // The day keeps an unbound calendar on today's dates.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [widget, entry, resources, footprint, registry, requested, timeZone, firstWeekday, day])
  return { widget, entry, drawn, registry }
}

/** The widget that fills a Full Page page, with its catalog entry; undefined on a grid page. */
export function fullPageWidgetOf(page: Pick<EditorPage, "fullPage" | "widgets">, catalog: WidgetCatalog) {
  const widget = page.fullPage && page.widgets.find(item => item.id === page.fullPage!.instanceId)
  return widget && { widget, entry: catalog.get(widget.definitionId) }
}

const noWidget: DraftWidget = { id: "", definitionId: "", settings: {}, bindings: {} }

/**
 * A page's grid with its background: what its Full Page widget asks for (HAK-569), else the page's. The widget itself
 * is drawn by `renderWidget`, or by the canvas over the grid.
 */
export function PageGrid({ fullPage, resources, ...grid }: Omit<ComponentProps<typeof DisplayGrid>, "widgetBackground"> & {
  fullPage?: { widget: DraftWidget; entry?: CatalogEntry }; resources: readonly BindableLight[]
}) {
  const own = useOwnResources(fullPage?.widget ?? noWidget, resources)
  const { widget, entry, drawn } = usePlaced(fullPage?.widget ?? noWidget, fullPage?.entry, "page", own)
  const env = tileEnvironment(grid.profile, 0, 0)
  const photo = useSelectionPhoto(entry ? chosenPhotos(entry.manifest, widget.settings) : null, env)
  const background = entry && widgetBackground({ manifest: entry.manifest, env, resources: drawn, settings: widget.settings, photo, resolveAsset: serverAsset })
  return <DisplayGrid {...grid} widgetBackground={background} />
}

export function WidgetPreview({ widget: placed, entry: own, rows, cols = 2, resources = [], profile = referenceProfile, places }: {
  widget: DraftWidget; entry?: CatalogEntry; rows: number; cols?: number; resources?: readonly BindableLight[]; profile?: GridProfile
  /** Shows Add in a Full Page widget's empty places. */
  places?: boolean
}) {
  const footprint = footprintKey(cols, rows)
  const { widget, entry, drawn, registry } = usePlaced(placed, own, footprint, resources)
  // A widget drawn wholly from its preview draws at the preview's moment, as the picker does: its sample forecast,
  // calendar and history are dated then, so at today's date they would read as past and show one day or none (HAK-364).
  // An unbound optional calendar isn't drawn from its preview: it shows today's dates, empty, as the Display will (HAK-353).
  const moment = useMemo(() => {
    if (!entry || !sampleOnly(widget, entry.manifest)) return undefined
    if (Object.values(entry.manifest.inputs).some(input => input.optional && input.range)) return undefined
    const data = previewData(entry.manifest, footprint, registry)
    return { now: data.now, timeZone: data.timeZone }
  }, [widget, entry, footprint, registry])
  // A Full Page widget's slots, filled from the complications chosen for them and their resources' current reports.
  const complications = useContext(ComplicationCatalogContext)
  const slots = useMemo(() => Object.fromEntries(Object.entries(widget.complications ?? {}).flatMap(([slot, item]): [string, SlotFill][] => {
    const found = complications.get(item.definitionId)
    return found ? [[slot, slotFill(found.manifest, item, resources, registry)]] : []
  })), [widget.complications, complications, resources, registry])
  if (!entry) return <div className="editor-unsupported">{widgetName(widget)}</div>
  return <HouseholdTile manifest={entry.manifest} settings={widget.settings} cols={cols} rows={rows} profile={profile} resources={drawn} slots={slots} places={places}
    {...(moment ? { moment } : {})} />
}

/** Whether every input of a widget that reads any is unbound, so the canvas draws it from its preview data alone. */
export function sampleOnly(widget: DraftWidget, manifest: WidgetManifest) {
  const inputs = Object.keys(manifest.inputs)
  return inputs.length > 0 && inputs.every(key => !v1BoundResourceIds(widget.bindings[key]).length)
}

/**
 * How the household writes times and dates, and its sun, for what Studio draws now. `moment` replaces the clock for a
 * widget drawn from its preview data, whose sun it leaves out.
 */
export function useHostFormat(moment?: { now: number; timeZone: string }) {
  const formats = useHouseholdFormats()
  const household = useHousehold().data
  const timeZone = moment?.timeZone ?? household?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  const locale = formats.locale ?? navigator.language
  const cycle = formats.hourCycle ?? new Intl.DateTimeFormat(locale, { hour: "numeric" }).resolvedOptions().hourCycle
  const now = moment?.now ?? Date.now()
  return { now, locale, timeZone, firstWeekday: displayFirstWeekday(formats), hourCycle: cycle === "h11" || cycle === "h12" ? "h12" as const : "h23" as const,
    units: household?.formats.units ?? "auto" as const, ...(!moment && household?.sun ? { sun: sunAt(household.sun, now, timeZone) } : {}) }
}

/**
 * A widget drawn inert with the household's formats and time zone and the surrounding display style, against the
 * registry displays use (with extension capabilities) and with server-served pictures such as media artwork.
 */
export function HouseholdTile({ manifest, settings, cols, rows, profile, resources, slots, places, moment }: {
  manifest: WidgetManifest; settings: DraftWidget["settings"]; cols: number; rows: number; profile: GridProfile; resources: Record<string, RuntimeResource>
  /** A Full Page widget's filled slots (doc 29). */
  slots?: Record<string, SlotFill>
  /** Shows Add in its empty places. */
  places?: boolean
  /** Draw at this moment and zone instead of now in the household's: a widget drawn from its preview data (HAK-364). */
  moment?: { now: number; timeZone: string }
}) {
  const host = useHostFormat(moment)
  const style = useDisplayStyle()
  const registry = useWidgetRegistry()
  const tile = tileEnvironment(profile, cols, rows)
  const photo = useSelectionPhoto(chosenPhotos(manifest, settings), tile)
  const pagePhoto = usePagePhoto()
  const env: Partial<WidgetEnvironment> = {
    ...tile, ...host,
    theme: style.appearance, backdrop: style.backdrop ?? style.appearance, tinted: style.rendering === "tinted",
    surface: style.surface, cornerScale: style.cornerScale, keyColor: style.keyColor, lowPower: style.lowPower,
    active: false,
  }
  const complications = slots && Object.keys(slots).length
    ? slotTexts(slots, host) : undefined
  return <Widget manifest={manifest} footprint={footprintKey(cols, rows)} resources={resources} settings={settings} env={env}
    photo={photo} backgroundPhoto={pagePhoto} registry={registry} resolveAsset={moment ? assetSource : serverAsset} {...(complications ? { complications } : {})} slotTargets={places} />
}

/** The tile of a published widget that can't be drawn, as the display shows it. */
export function UndrawnTile({ name, cols, rows, profile }: { name: string; cols: number; rows: number; profile: GridProfile }) {
  const style = useDisplayStyle()
  return <CannotShowTile title={name} footprint={footprintKey(cols, rows)} env={{
    ...tileEnvironment(profile, cols, rows), theme: style.appearance, backdrop: style.backdrop ?? style.appearance, tinted: style.rendering === "tinted",
    surface: style.surface, cornerScale: style.cornerScale, keyColor: style.keyColor, lowPower: style.lowPower,
  }} />
}

/** Whether the widget plays the Owner's photos (HAK-548). */
export const isPhotoWidget = (manifest: WidgetManifest) => Object.values(manifest.settings).some(setting => setting.kind === "photos")

/** Whether the widget draws a clock or a date and nothing else: no inputs and no photos (the Time & date family). */
export function isTimeWidget(manifest: WidgetManifest) {
  return Object.keys(manifest.inputs).length === 0 && !isPhotoWidget(manifest)
}
