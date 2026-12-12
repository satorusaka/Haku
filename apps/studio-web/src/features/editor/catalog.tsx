import "@haku/renderer-react/style.css"
import { v1BoundResourceIds, v1CombineInputs, v2GridFootprints, v2SettingDefaults, v2StandardCapabilities, type V1RuntimeWidgetState, type V2SettingValue, type V2WidgetNode, type V2WidgetPackage } from "@haku/contracts"
import { WidgetV2, type WidgetIntent } from "@haku/renderer-react"
import { useHouseholdFormats } from "@/api/queries"
import type { Orientation } from "@haku/contracts"
import type { V1Configuration } from "@haku/contracts"
import type { DraftWidget, EditorPage, ParkedPosition, Point } from "./model"
import { lightFootprint, parkedFootprint, parkingSpots, unplacedWidgets, type Footprint } from "./placement"
import { widgetName, type BindableLight } from "./widget-inspector"

/** An installed widget definition and the package of its active version, and the extension that supplies it, if any. */
export type CatalogEntry = {
  id: string; key: string; title: string; manifest: V2WidgetPackage
  extension?: { title: string; version: string } | null
}
/** Installed widgets by definition id. */
export type WidgetCatalog = ReadonlyMap<string, CatalogEntry>

export const lightKey = "haku.light"

export function isLight(entry?: CatalogEntry) {
  return entry?.key === lightKey
}

export function catalogOf(entries: CatalogEntry[]): WidgetCatalog {
  return new Map(entries.map(entry => [entry.id, entry]))
}

/** The footprints a widget may use; widgets without a known definition keep the Light's 2×2. */
export function footprintsFor(entry?: CatalogEntry): Footprint[] {
  return entry ? v2GridFootprints(entry.manifest) : [lightFootprint]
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
    return [widget.id, parked ? { x: parked.x, y: parked.y } : spots[index]!]
  }))
}

/**
 * Whether a widget isn't ready to publish: an input has no resource, or its resource is retired or no longer offers the
 * capability. Resources Studio doesn't know about are left to the publish review.
 */
export function needsSetup(widget: DraftWidget, entry: CatalogEntry | undefined, resources: readonly BindableLight[]) {
  return Object.entries(entry?.manifest.inputs ?? {}).some(([key, { capability }]) => {
    const bound = v1BoundResourceIds(widget.bindings[key])
    if (!bound.length) return true
    return bound.some(id => {
      const resource = resources.find(item => item.id === id)
      return !!resource && (resource.availability === "retired" || !resource.capabilities.includes(capability))
    })
  })
}

/** Sizes to try when placing, the default first. */
export function placementSizes(entry?: CatalogEntry): Footprint[] {
  const all = footprintsFor(entry)
  const first = defaultFootprint(all)
  return [first, ...all.filter(size => size !== first)]
}

/** A fresh, unbound instance of a catalog widget with its declared setting defaults. */
export function newWidget(entry: CatalogEntry, id: string = crypto.randomUUID()): DraftWidget {
  const settings: Record<string, V2SettingValue> = v2SettingDefaults(entry.manifest.settings)
  if (isLight(entry) || "label" in settings) settings.label = typeof settings.label === "string" && settings.label ? settings.label : entry.title
  return {
    id, definitionId: entry.id, settings,
    bindings: Object.fromEntries(Object.keys(entry.manifest.inputs).map(key => [key, null])),
  }
}

/**
 * Simulated runtime state for Studio previews: each bound input is ready or stale like its resource, with a neutral
 * value, and controls are offered only where the resource allows device control.
 */
export function previewState(widget: DraftWidget, entry: CatalogEntry | undefined, resources: readonly BindableLight[], isOn = false): V1RuntimeWidgetState {
  const inputs = Object.fromEntries(Object.entries(entry?.manifest.inputs ?? { light: { capability: "light.power.v1" } }).map(([key, input]) => [key, input.capability]))
  return {
    instanceId: widget.id,
    inputs: Object.fromEntries(Object.entries(inputs).map(([key, capability]) => {
      const bound = widget.bindings[key]
      // A multi-resource input previews as the display shows it: its resources' reports combined, in order.
      if (Array.isArray(bound)) {
        const sources = bound.flatMap((id, position) => {
          const resource = resources.find(item => item.id === id)
          if (resource?.availability !== "ready" && resource?.availability !== "stale") return []
          const live = resource.values && Object.hasOwn(resource.values, capability) ? resource.values[capability] : undefined
          return [{ label: resource.label, position, state: { availability: resource.availability as "ready" | "stale", value: (live ?? { events: [] }) as never, receivedAt: "2026-11-26T00:00:00Z" } }]
        })
        return [key, v1CombineInputs(capability, sources)]
      }
      const resource = resources.find(item => item.id === bound)
      if (resource?.availability !== "ready" && resource?.availability !== "stale") {
        return [key, { availability: "unavailable" as const, value: null, receivedAt: null }]
      }
      // The device's current report when Studio has it, else a neutral stand-in.
      const live = resource.values && Object.hasOwn(resource.values, capability) ? resource.values[capability] : undefined
      const value = live !== undefined ? live
        : capability === "light.power.v1" || capability === "control.power.v1" ? { isOn }
        : capability === "control.level.v1" ? { level: isOn ? 64 : 0, isOn }
        : capability === "control.number.v1" ? { value: 50, min: 0, max: 100, step: 1, unit: null }
        : capability === "control.press.v1" ? {}
        : capability === "control.mode.v1" ? { mode: null, modes: [] }
        : capability === "media.playback.v1" ? { state: "idle", isOn: false, supports: { play: false, pause: false, next: false, previous: false, setVolume: false, setPower: false } }
        : capability === "calendar.events.v1" ? { events: [] }
        : capability === "weather.forecast.v1" ? { condition: null, temperature: null, unit: "°C", high: null, low: null, humidity: null, rainAt: null, hourly: [] }
        : capability === "climate.control.v1" ? { isOn: false, mode: "off", modes: [], action: "off", current: null, target: 24, unit: "°C", min: 16, max: 30, step: 0.5 }
        : { value: null, unit: null }
      return [key, { availability: resource.availability, value, receivedAt: "2026-11-26T00:00:00Z" }]
    })),
    availableActions: Object.entries(inputs).flatMap(([key, capability]) => {
      const bound = widget.bindings[key]
      const resource = typeof bound === "string" ? resources.find(item => item.id === bound) : undefined
      // With device control on, the preview offers what the display would: every action of a standard capability.
      const actions = Object.keys((v2StandardCapabilities as Record<string, { actions: object } | undefined>)[capability]?.actions ?? {})
      return resource?.allowDeviceControl && resource.availability !== "retired" ? actions.map(action => ({ inputKey: key, action })) : []
    }).slice(0, 16),
  }
}

/** Draws a widget instance the way the display will, or a labelled placeholder for an unknown definition. */
export function WidgetPreview({ widget, entry, rows, cols = 2, state, onIntent }: {
  widget: DraftWidget; entry?: CatalogEntry; rows: number; cols?: number; state?: V1RuntimeWidgetState
  onIntent?: (intent: WidgetIntent) => void
}) {
  // Previews write times the way the household's displays do (ADR-040).
  const formats = useHouseholdFormats()
  if (entry) return <WidgetV2 widget={widget} manifest={entry.manifest} cols={cols} rows={rows} state={state} onIntent={onIntent} formats={formats} />
  return <div className="editor-unsupported">{widgetName(widget)}</div>
}

/** Every node of a package's layouts, depth first. */
export function nodesOf(manifest: V2WidgetPackage): V2WidgetNode[] {
  // A surface control's content (the icon in a toggle chip) counts as well as children.
  const walk = (node: V2WidgetNode): V2WidgetNode[] => [node, ...("children" in node ? node.children
    : node.type === "repeat" ? [node.template, ...(node.groupBy ? [node.groupBy.heading] : [])] : node.type === "gridRepeat" ? [node.cell] : []).flatMap(walk),
    ...("content" in node && Array.isArray(node.content) ? (node.content as V2WidgetNode[]).flatMap(walk) : [])]
  return manifest.layouts.flatMap(layout => [layout.root, layout.ambient, layout.interactive].flatMap(root => root ? walk(root) : []))
}
