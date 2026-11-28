import { referenceProfile, type V1Configuration, type V1WidgetPackage } from "@haku/contracts"
import { addPage, type EditorDraft } from "./model"
import { catalogOf, type CatalogEntry } from "./catalog"

export const sampleLightId = "00000000-0000-4000-8000-000000000010"
export const sampleResources = [
  { id: "00000000-0000-4000-8000-000000000011", label: "Desk lamp", availability: "ready", allowDeviceControl: true, capabilities: ["light.power.v1"] },
  { id: "00000000-0000-4000-8000-000000000012", label: "Pendant", availability: "ready", allowDeviceControl: false, capabilities: ["light.power.v1"] },
  { id: "00000000-0000-4000-8000-000000000013", label: "Living room temperature", availability: "ready", allowDeviceControl: false, capabilities: ["sensor.number.v1"] },
] as const

const lightPackage: V1WidgetPackage = {
  formatVersion: 1, key: "haku.light", release: "1", title: "Light",
  footprints: [{ cols: 2, rows: 2 }, { cols: 4, rows: 2 }], inputs: { light: "light.power.v1" }, settingDefaults: { label: "Light", showLevelMeter: true },
  root: { type: "stack", children: [{ type: "text", setting: "label" }, { type: "powerControl", input: "light", action: "setPower" }] },
}
/** A read-only sensor widget, standing in for any non-Light package in the fixture and visual tests. */
const temperaturePackage: V1WidgetPackage = {
  formatVersion: 1, key: "fixture.temperature", release: "1", title: "Temperature",
  footprints: [{ cols: 2, rows: 2 }, { cols: 2, rows: 1 }], inputs: { reading: "sensor.number.v1" }, settingDefaults: { label: "Temperature" },
  root: { type: "stack", children: [{ type: "text", setting: "label" }, { type: "value", input: "reading", field: "value" }] },
}
export const sampleTemperatureId = "00000000-0000-4000-8000-000000000014"
/** The built-in Clock and Text (ADR-023), as Server v1 seeds them. */
const clockPackage: V1WidgetPackage = {
  formatVersion: 1, key: "haku.clock", release: "1.0.0", title: "Clock",
  footprints: [{ cols: 2, rows: 2 }, { cols: 4, rows: 2 }, { cols: 2, rows: 1 }], inputs: {}, settingDefaults: { label: "Clock", hourCycle: "h23" },
  root: { type: "stack", children: [{ type: "time", hourCycle: "hourCycle" }, { type: "date", style: "long" }] },
}
const textPackage: V1WidgetPackage = {
  formatVersion: 1, key: "haku.text", release: "1.0.0", title: "Text",
  footprints: [{ cols: 2, rows: 2 }, { cols: 2, rows: 1 }, { cols: 4, rows: 2 }], inputs: {},
  settingDefaults: { label: "Text", title: "Note", body: "A short message for everyone who uses this display." },
  root: { type: "stack", children: [{ type: "text", setting: "title", variant: "title" }, { type: "text", setting: "body", variant: "body" }] },
}
const entries: CatalogEntry[] = [
  { id: sampleLightId, key: "haku.light", title: "Light", manifest: lightPackage },
  { id: "00000000-0000-4000-8000-000000000015", key: "haku.clock", title: "Clock", manifest: clockPackage },
  { id: "00000000-0000-4000-8000-000000000016", key: "haku.text", title: "Text", manifest: textPackage },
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
