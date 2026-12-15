import { describe, expect, it } from "vitest"
import { catalogOf } from "./catalog"
import { migrateLights } from "./light-migration"
import { editorSample, sampleCatalog, sampleLightId, sampleResources } from "./sample"

const catalog = sampleCatalog
const idOf = (key: string) => [...catalog.values()].find(entry => entry.key === key)!.id
const sliderId = idOf("haku.slider")
const switchId = idOf("haku.switch")
const lightsOnly = catalogOf([...catalog.values()].filter(entry => !["haku.slider", "haku.switch"].includes(entry.key)))
const dimmable = sampleResources.map(item => ({ ...item, capabilities: ["light.power.v1", "control.power.v1", "control.level.v1"] }))

describe("retiring the Light widget", () => {
  it("turns a dimmable Light shown as a level into a Slider with the same label and resource", () => {
    const draft = editorSample()
    const { draft: next, count } = migrateLights(draft, catalog, dimmable)
    expect(count).toBe(6)
    const widget = next.configuration.pages[0]!.widgets[0]!
    const before = draft.configuration.pages[0]!.widgets[0]!
    expect(widget).toEqual({ id: before.id, definitionId: sliderId, settings: { label: before.settings.label, icon: "lightbulb" }, bindings: { control: before.bindings.light } })
    expect(next.configuration.pages[0]!.layouts.landscape!.placements[0]).toMatchObject({ cols: 2, rows: 2 })
  })

  it("turns a Light that only switches into a Switch, shrinking sizes a Switch doesn't offer", () => {
    const draft = editorSample()
    draft.configuration.pages[0]!.layouts.landscape!.placements[0] = { ...draft.configuration.pages[0]!.layouts.landscape!.placements[0]!, cols: 4, rows: 2 }
    const onOff = sampleResources.map(item => ({ ...item, capabilities: ["light.power.v1", "control.power.v1"] }))
    const { draft: next } = migrateLights(draft, catalog, onOff)
    expect(next.configuration.pages[0]!.widgets[0]!.definitionId).toBe(switchId)
    expect(next.configuration.pages[0]!.layouts.landscape!.placements[0]).toMatchObject({ cols: 2, rows: 2 })
  })

  it("keeps a 1×1 or 2×1 Light a Switch even when it dims", () => {
    const draft = editorSample()
    for (const orientation of ["landscape", "portrait"] as const) {
      const placements = draft.configuration.pages[0]!.layouts[orientation]!.placements
      placements[0] = { ...placements[0]!, cols: 2, rows: 1 }
    }
    const { draft: next } = migrateLights(draft, catalog, dimmable)
    expect(next.configuration.pages[0]!.widgets[0]!.definitionId).toBe(switchId)
  })

  it("leaves the draft alone without the basic widgets installed or Lights placed", () => {
    const draft = editorSample()
    expect(migrateLights(draft, lightsOnly, dimmable)).toEqual({ draft, count: 0 })
    const none = { ...draft, configuration: { ...draft.configuration, pages: draft.configuration.pages.map(page => ({ ...page, widgets: page.widgets.filter(widget => widget.definitionId !== sampleLightId) })) } }
    expect(migrateLights(none, catalog, dimmable).count).toBe(0)
  })
})
