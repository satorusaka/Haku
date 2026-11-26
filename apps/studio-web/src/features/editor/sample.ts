import { referenceProfile, type V1Configuration } from "@haku/contracts"
import { addPage, type EditorDraft } from "./model"

export const sampleLightId = "00000000-0000-4000-8000-000000000010"
export const sampleResources = [
  { id: "00000000-0000-4000-8000-000000000011", label: "Desk lamp", availability: "ready", allowDeviceControl: true, capabilities: ["light.power.v1"] },
  { id: "00000000-0000-4000-8000-000000000012", label: "Pendant", availability: "ready", allowDeviceControl: false, capabilities: ["light.power.v1"] },
] as const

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
      const resource = sampleResources[i % sampleResources.length]!
      const id = `00000000-0000-4000-8000-0000000000${20 + index * 10 + i}`
      page.widgets.push({ id, definitionId: sampleLightId, settings: { label: resource.label }, bindings: { light: resource.id } })
      for (const orientation of ["landscape", "portrait"] as const) {
        page.layouts[orientation]?.placements.push({ instanceId: id, col: i * 2, row: 0, cols: 2, rows: 2 })
      }
    }
  })
  return { configuration, parking: [] }
}
