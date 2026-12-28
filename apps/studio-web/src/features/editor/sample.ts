import { referenceProfile, type V1Configuration } from "@haku/contracts"
import type { ComplicationManifest, WidgetManifest } from "@haku/contracts/widgets"
import builtinPackages from "../../../../server/src/v1/modules/widgets/builtins.json"
import sampleComplicationPackages from "./sample-complications.json"
import { addPage, type EditorDraft } from "./model"
import { catalogOf, type CatalogEntry, type ComplicationCatalog } from "./catalog"

export const sampleLightId = "00000000-0000-4000-8000-000000000010"
export const sampleResources = [
  { id: "00000000-0000-4000-8000-000000000011", label: "Desk lamp", icon: "table_lamp", availability: "ready", allowDeviceControl: true, capabilities: ["light.power.v1", "control.power.v1", "control.level.v1"], values: { "light.power.v1": { isOn: true, level: 70 }, "control.power.v1": { isOn: true }, "control.level.v1": { level: 70 } } },
  { id: "00000000-0000-4000-8000-000000000012", label: "Pendant", icon: "lightbulb", availability: "ready", allowDeviceControl: false, capabilities: ["light.power.v1", "control.power.v1"], values: { "light.power.v1": { isOn: false }, "control.power.v1": { isOn: false } } },
  { id: "00000000-0000-4000-8000-000000000013", label: "Living room temperature", icon: "device_thermostat", availability: "ready", allowDeviceControl: false, capabilities: ["sensor.number.v1"], values: { "sensor.number.v1": { value: 22.8, unit: "°C", digits: 1 } } },
  { id: "00000000-0000-4000-8000-000000000017", label: "Front door", icon: "door_front", availability: "ready", allowDeviceControl: false, capabilities: ["sensor.state.v1"], values: { "sensor.state.v1": { state: "on", label: "Open", active: true, deviceClass: "door" } } },
  { id: "00000000-0000-4000-8000-000000000018", label: "Garage door", icon: "garage_home", availability: "ready", allowDeviceControl: true, capabilities: ["cover.position.v1", "control.power.v1"], values: { "cover.position.v1": { state: "closed", position: null, since: null, deviceClass: "garage", supports: { open: true, close: true, stop: true, position: false } } } },
] as const

/** The built-in widgets the server seeds (`dev/widgets/build-builtins.mjs`), keyed by package key. Its complications are in `sample-home.ts`. */
export const builtins = new Map((builtinPackages as unknown as WidgetManifest[]).filter(item => item.kind === "widget").map(item => [item.key, item]))
export function builtin(key: string): WidgetManifest {
  const found = builtins.get(key)
  if (!found) throw new Error(`No built-in ${key}`)
  return found
}

/** A read-only sensor widget, standing in for any extension package in the fixture and visual tests. */
const { presets: _readoutPresets, ...readoutPackage } = builtin("haku.readout")
const temperaturePackage: WidgetManifest = {
  ...readoutPackage, key: "fixture.temperature", release: "1", title: "Temperature",
  inputs: { sensor: { capability: "sensor.number.v1" } },
}
export const sampleTemperatureId = "00000000-0000-4000-8000-000000000014"
/**
 * A Full Page widget that takes complications, standing in for any extension page in the fixture and visual tests. Its
 * slots take different shapes, which the built-in Agenda's don't.
 */
const stationPackage: WidgetManifest = {
  ...builtin("haku.weather-3"), key: "fixture.weather-station", release: "1", title: "Weather station",
  slots: { top: { accepts: ["text"], lines: 1 }, bottom: { accepts: ["inline", "text"], lines: 1 } },
} as WidgetManifest
const entries: CatalogEntry[] = [
  { id: sampleLightId, key: "haku.light", title: "Light", manifest: builtin("haku.light") },
  ...[...builtins.values()].filter(item => item.key !== "haku.light").map((item, index) => ({
    id: `00000000-0000-4000-8000-0000000001${String(index).padStart(2, "0")}`, key: item.key, title: item.title, manifest: item,
  })),
  { id: "00000000-0000-4000-8000-000000000015", key: "fixture.weather-station", title: "Weather station", manifest: stationPackage, extension: { id: "sample-weather-station", title: "Sample weather station", version: "1.0.0" } },
  { id: sampleTemperatureId, key: "fixture.temperature", title: "Temperature", manifest: temperaturePackage, extension: { id: "sample-temperature-readout", title: "Sample temperature readout", version: "1.1.0" } },
]
export const sampleCatalog = catalogOf(entries)

export function editorSample(): EditorDraft {
  const empty: V1Configuration = {
    formatVersion: 1, defaultOrientation: "landscape",
    profiles: { landscape: referenceProfile, portrait: { ...referenceProfile, cols: 6, rows: 10, widthCssPx: 480, heightCssPx: 800 } },
    pages: [], pageOrder: [], homePageId: null,
  }
  const configuration = [["home", "Home"], ["lights", "Lights"], ["climate", "Climate"]].reduce(
    (current, [id, name]) => addPage(current, id!, name!), empty)
  configuration.pages.forEach((page, index) => {
    const total = index === 0 ? 3 : index === 1 ? 2 : 1
    for (let i = 0; i < total; i++) {
      const lights = sampleResources.filter(item => item.capabilities.some(capability => capability === "light.power.v1"))
      const resource = lights[i % lights.length]!
      const id = `00000000-0000-4000-8000-0000000000${20 + index * 10 + i}`
      page.widgets.push({ id, definitionId: sampleLightId, settings: { label: resource.label }, bindings: { device: resource.id } })
      for (const orientation of ["landscape", "portrait"] as const) {
        page.layouts[orientation]?.placements.push({ instanceId: id, col: i * 2, row: 0, cols: 2, rows: 2 })
      }
    }
  })
  return { configuration, parking: [] }
}

/** Two example complications (examples/widgets date and sunset), for Full Page slots in fixtures and tests. */
export const sampleComplications: ComplicationCatalog = new Map((sampleComplicationPackages as unknown as ComplicationManifest[])
  .map((manifest, index) => [`00000000-0000-4000-8000-0000000002${String(index).padStart(2, "0")}`,
    { id: `00000000-0000-4000-8000-0000000002${String(index).padStart(2, "0")}`, key: manifest.key, title: manifest.title, manifest }]))
