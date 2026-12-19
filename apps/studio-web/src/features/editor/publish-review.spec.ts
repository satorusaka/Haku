import { referenceProfile, type V1Configuration } from "@haku/contracts"
import { expect, it } from "vitest"
import { catalogOf, controlInputs } from "./catalog"
import { measurementIssues, publicationChanges, reviewIssues } from "./publish-review"
import { builtin } from "./sample"

const light = builtin("haku.light")
const readout = builtin("haku.readout")
const lamp = { id: "lamp", label: "Lamp", availability: "ready", allowDeviceControl: true, capabilities: [light.inputs.device!.capability] }

function configuration(bindings: Record<string, string | null>): V1Configuration {
  const widget = { id: "w1", definitionId: "light", settings: { label: "Porch" }, bindings }
  return {
    formatVersion: 1, profiles: { landscape: referenceProfile },
    pages: [{ id: "home", name: "Home", background: null, widgets: [widget],
      layouts: { landscape: { type: "grid", placements: [{ instanceId: "w1", col: 0, row: 0, cols: 2, rows: 1 }] } } }],
    pageOrder: ["home"], homePageId: "home", defaultOrientation: "landscape",
  }
}

it("counts the inputs a widget sends commands to as controls", () => {
  expect([...controlInputs(light)]).toEqual(["device"])
  expect([...controlInputs(readout)]).toEqual([])
})

it("asks for a resource unless the input is optional", () => {
  const required = catalogOf([{ id: "light", key: light.key, title: light.title, manifest: light }])
  expect(reviewIssues(configuration({ device: null }), [lamp], required).map(issue => issue.message))
    .toEqual(["Choose a light for Porch on Home."])
  expect(reviewIssues(configuration({ device: "lamp" }), [lamp], required)).toEqual([])
  const optional = { ...light, inputs: { device: { ...light.inputs.device!, optional: true } } }
  const relaxed = catalogOf([{ id: "light", key: light.key, title: light.title, manifest: optional }])
  expect(reviewIssues(configuration({ device: null }), [lamp], relaxed)).toEqual([])
})

it("folds the server's measurements into one line per orientation and size", () => {
  const path = "/configuration/pages/0/widgets/0"
  const issue = (zoom: number, variant: string, width: number) => ({ path, code: "REQUIRED_OVERFLOW",
    message: `landscape 2x1 at ${zoom}% ${variant}: needs ${width}×50 px, has 112×50. Choose a larger footprint or a compact alternative.` })
  const folded = measurementIssues(configuration({ device: "lamp" }), [
    issue(75, "interactive", 117), issue(75, "ambient", 114), issue(100, "interactive", 120),
    { path: "/configuration", code: "OTHER", message: "Something else." },
  ])
  expect(folded.map(item => item.message)).toEqual([
    "Porch on Home doesn’t fit at 2×1 in landscape (75%, 100% zoom): it needs 120×50 px and has 112×50. Choose a larger size.",
    "Something else.",
  ])
  expect(folded[0]!.target).toEqual({ pageId: "home", widgetId: "w1", orientation: "landscape" })
})

it("counts a page's appearance and zoom as changes to publish", () => {
  const live = configuration({ device: "lamp" })
  const page = live.pages[0]!
  expect(publicationChanges({ ...live, pages: [{ ...page, appearance: { surface: "glass" } }] }, live)).toEqual(["Appearance changed on Home"])
  expect(publicationChanges({ ...live, pages: [{ ...page, appearance: { rendering: "tinted" } }] }, live)).toEqual(["Appearance changed on Home"])
  expect(publicationChanges({ ...live, pages: [{ ...page, zoom: 125 }] }, live)).toContain("Zoom changed on Home")
  expect(publicationChanges(live, live)).toEqual([])
})

it("still counts a change it has no words for", () => {
  const live = configuration({ device: "lamp" })
  const page = live.pages[0]!
  expect(publicationChanges({ ...live, pages: [{ ...page, cover: "media.playing" }] }, live)).toEqual(["Other changes"])
})

it("names a widget without a label by its catalog title", () => {
  const bus = { ...readout, key: "satorusaka.sgbus.arrivals", title: "Bus arrivals" }
  const catalog = catalogOf([{ id: "bus", key: bus.key, title: bus.title, manifest: bus }])
  const config = configuration({ value: null })
  config.pages[0]!.widgets[0] = { id: "w1", definitionId: "bus", settings: {}, bindings: { value: null } }
  expect(reviewIssues(config, [], catalog).map(issue => issue.message)).toEqual(["Choose a resource for Bus arrivals on Home."])
  expect(publicationChanges(config, { ...config, pages: [{ ...config.pages[0]!, widgets: [] }] }, catalog)).toEqual(["Bus arrivals added to Home"])
})
