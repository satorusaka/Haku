import { referenceProfile, type V1Configuration, type V2WidgetPackage } from "@haku/contracts"
import builtins from "@haku/sdk/builtins"
import { addPage, type EditorDraft } from "./model"
import { catalogOf, type CatalogEntry } from "./catalog"

export const sampleLightId = "00000000-0000-4000-8000-000000000010"
export const sampleResources = [
  { id: "00000000-0000-4000-8000-000000000011", label: "Desk lamp", icon: "table_lamp", availability: "ready", allowDeviceControl: true, capabilities: ["light.power.v1", "control.power.v1", "control.level.v1"] },
  { id: "00000000-0000-4000-8000-000000000012", label: "Pendant", icon: "lightbulb", availability: "ready", allowDeviceControl: false, capabilities: ["light.power.v1", "control.power.v1"] },
  { id: "00000000-0000-4000-8000-000000000013", label: "Living room temperature", icon: "device_thermostat", availability: "ready", allowDeviceControl: false, capabilities: ["sensor.number.v1"], values: { "sensor.number.v1": { value: 22.8, unit: "°C", digits: 1 } } },
  { id: "00000000-0000-4000-8000-000000000017", label: "Front door", icon: "door_front", availability: "ready", allowDeviceControl: false, capabilities: ["sensor.state.v1"], values: { "sensor.state.v1": { state: "on", label: "Open", active: true, deviceClass: "door" } } },
  { id: "00000000-0000-4000-8000-000000000018", label: "Garage door", icon: "garage_home", availability: "ready", allowDeviceControl: true, capabilities: ["cover.position.v1", "control.power.v1"], values: { "cover.position.v1": { state: "closed", position: null, since: null, deviceClass: "garage", supports: { open: true, close: true, stop: true, position: false } } } },
] as const

const { light, clock, text } = builtins
/** A read-only sensor widget, standing in for any non-Light package in the fixture and visual tests. */
const temperaturePackage: V2WidgetPackage = {
  formatVersion: 2, key: "fixture.temperature", release: "1", title: "Temperature",
  inputs: { reading: { capability: "sensor.number.v1" } }, settings: { label: { kind: "text", label: "Name", default: "Temperature" } },
  layouts: (["2x2", "2x1"] as const).map(footprint => ({ footprint, root: { type: "stack", children: [
    { type: "text", text: { bind: "setting.label" }, role: "label" },
    { type: "value", value: { op: "format", value: { bind: "reading.value" }, style: "number" }, unit: { bind: "reading.unit" } },
  ] } })),
}
export const sampleTemperatureId = "00000000-0000-4000-8000-000000000014"
const entries: CatalogEntry[] = [
  { id: sampleLightId, key: "haku.light", title: "Light", manifest: light.package },
  { id: "00000000-0000-4000-8000-000000000015", key: "haku.clock", title: "Clock", manifest: clock.package },
  { id: "00000000-0000-4000-8000-000000000016", key: "haku.text", title: "Text", manifest: text.package },
  // The basic controls (ADR-033); with them installed the picker no longer offers Light.
  ...(["switch", "icon-switch", "slider", "stepper", "button", "mode", "readout", "status", "blind", "cover", "garage", "lamp", "warmth", "fan"] as const).map((name, index) => ({
    id: `00000000-0000-4000-8000-0000000001${String(index).padStart(2, "0")}`, key: builtins[name].package.key,
    title: builtins[name].package.title, manifest: builtins[name].package,
  })),
  { id: sampleTemperatureId, key: "fixture.temperature", title: "Temperature", manifest: temperaturePackage, extension: { title: "Sample temperature readout", version: "1.1.0" } },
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
      page.widgets.push({ id, definitionId: sampleLightId, settings: { label: resource.label }, bindings: { light: resource.id } })
      for (const orientation of ["landscape", "portrait"] as const) {
        page.layouts[orientation]?.placements.push({ instanceId: id, col: i * 2, row: 0, cols: 2, rows: 2 })
      }
    }
  })
  return { configuration, parking: [] }
}
