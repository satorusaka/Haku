import "@haku/renderer-react/style.css"
import type { V1RuntimeWidgetState, V1WidgetNode, V1WidgetPackage } from "@haku/contracts"
import { LightWidget, PackageWidget, type DisplayIntent } from "@haku/renderer-react"
import type { DraftWidget } from "./model"
import { lightFootprint, type Footprint } from "./placement"
import { widgetName, type BindableLight } from "./widget-inspector"

/** An installed widget definition and the package of its active version, and the extension that supplies it, if any. */
export type CatalogEntry = {
  id: string; key: string; title: string; manifest: V1WidgetPackage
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
  return entry?.manifest.footprints.map(({ cols, rows }) => ({ cols, rows })) ?? [lightFootprint]
}

/** The size a new widget gets first: 2×2 when offered, otherwise the smallest declared footprint. */
export function defaultFootprint(footprints: Footprint[]): Footprint {
  return footprints.find(size => size.cols === 2 && size.rows === 2)
    ?? [...footprints].sort((a, b) => a.cols * a.rows - b.cols * b.rows)[0] ?? lightFootprint
}

/** Sizes to try when placing, the default first. */
export function placementSizes(entry?: CatalogEntry): Footprint[] {
  const all = footprintsFor(entry)
  const first = defaultFootprint(all)
  return [first, ...all.filter(size => size !== first)]
}

/** A fresh, unbound instance of a catalog widget with its declared setting defaults. */
export function newWidget(entry: CatalogEntry, id: string = crypto.randomUUID()): DraftWidget {
  const settings = { ...entry.manifest.settingDefaults }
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
  const inputs = entry?.manifest.inputs ?? { light: "light.power.v1" as const }
  return {
    instanceId: widget.id,
    inputs: Object.fromEntries(Object.entries(inputs).map(([key, capability]) => {
      const resource = resources.find(item => item.id === widget.bindings[key])
      if (resource?.availability !== "ready" && resource?.availability !== "stale") {
        return [key, { availability: "unavailable" as const, value: null, receivedAt: null }]
      }
      const value = capability === "light.power.v1" ? { isOn } : { value: null, unit: null }
      return [key, { availability: resource.availability, value, receivedAt: "2026-11-26T00:00:00Z" }]
    })),
    availableActions: Object.entries(inputs).flatMap(([key, capability]) => {
      const resource = resources.find(item => item.id === widget.bindings[key])
      return capability === "light.power.v1" && resource?.allowDeviceControl ? [{ inputKey: key, action: "setPower" as const }] : []
    }),
  }
}

/** Draws a widget instance the way the display will: the tuned Light, any other package, or a labelled placeholder. */
export function WidgetPreview({ widget, entry, rows, cols, state, onIntent }: {
  widget: DraftWidget; entry?: CatalogEntry; rows: number; cols?: number; state?: V1RuntimeWidgetState
  onIntent?: (intent: DisplayIntent) => void
}) {
  if (isLight(entry)) return <LightWidget widget={widget} rows={rows} state={state} onIntent={onIntent} />
  if (entry) return <PackageWidget widget={widget} manifest={entry.manifest} rows={rows} cols={cols} state={state} onIntent={onIntent} />
  return <div className="editor-unsupported">{widgetName(widget)}</div>
}

/** Every node of a package's tree, depth first. */
export function nodesOf(manifest: V1WidgetPackage): V1WidgetNode[] {
  const walk = (node: V1WidgetNode): V1WidgetNode[] => node.type === "stack" ? [node, ...node.children.flatMap(walk)] : [node]
  return walk(manifest.root)
}
