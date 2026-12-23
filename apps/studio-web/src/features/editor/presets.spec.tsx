// HAK-491: presets are Add widget entries that start a widget with other settings and list the resources that suit it first.
import { fireEvent, render as renderBase, screen, within } from "@testing-library/react"
import type { ReactElement, ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest"
import { previewData, standardRegistry, type WidgetManifest } from "@haku/contracts/widgets"
import { newWidget, withPresets, type CatalogEntry } from "./catalog"
import { presetSuggests, suggestionCandidate } from "./preset-suggestion"
import { resourceGroups, suggestedGroup } from "./resource-list"
import { WidgetInspector, type BindableLight } from "./widget-inspector"
import { WidgetPicker, type WidgetChoice } from "./widget-picker"
import { builtin } from "./sample"

let queries: QueryClient
const withQueries = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queries}>{children}</QueryClientProvider>
const render = (ui: ReactElement) => renderBase(ui, { wrapper: withQueries })
beforeEach(() => { queries = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } }) })
Element.prototype.getAnimations ??= () => []
beforeAll(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }) })
afterAll(() => { vi.unstubAllGlobals() })

// The Readout with its Humidity preset, as examples/widgets/readout.ts declares it.
const { presets: _built, ...plain } = builtin("haku.readout")
const manifest: WidgetManifest = { ...plain, presets: [{
  key: "humidity", title: "Humidity",
  settings: { label: "Humidity", icon: "humidity_percentage", digits: 0 },
  suggest: { deviceClass: ["humidity"], words: ["humidity"] },
  preview: { reports: { sensor: { value: 54, digits: 0, unit: "%", deviceClass: "humidity" } } },
}] }
const readout: CatalogEntry = { id: "readout-definition", key: "haku.readout", title: "Readout", manifest }
const sensor = (id: string, label: string, extra: Partial<BindableLight> = {}, report: Record<string, unknown> = { value: 21, unit: "°C" }): BindableLight => ({
  id, label, integrationName: "Home Assistant", availability: "ready", allowDeviceControl: false, capabilities: ["sensor.number.v1"],
  values: { "sensor.number.v1": report }, ...extra,
})
const resources = [
  sensor("hall", "Hall temperature"),
  sensor("bath", "Bathroom", { deviceClass: "humidity" }, { value: 61, unit: "%" }),
  sensor("cellar", "Cellar humidity", {}, { value: 70, unit: "%" }),
  sensor("lounge", "Lounge", {}, { value: 48, unit: "%", deviceClass: "humidity" }),
  sensor("phone", "Phone", { deviceClass: "battery" }, { value: 80, unit: "%" }),
]

it("lists a preset as its own entry that starts the widget with the preset's settings", () => {
  const [base, humidity] = withPresets(readout)
  expect(base).toBe(readout)
  expect(humidity!.title).toBe("Humidity")
  expect(humidity!.id).toBe(readout.id)
  expect(humidity!.preset).toEqual({ key: "humidity", widget: "Readout" })
  expect(humidity!.manifest.presets).toBeUndefined()
  // The card draws the widget's preview with the preset's sample and settings.
  const sample = previewData(humidity!.manifest, "2x2", standardRegistry)
  expect(sample.settings).toMatchObject({ label: "Humidity", icon: "humidity_percentage" })
  expect(sample.reports.sensor).toMatchObject({ value: 54, unit: "%" })
  // Adding it makes the widget itself, with the preset's settings, and remembers the preset.
  const widget = newWidget(humidity!, "w1")
  expect(widget.definitionId).toBe(readout.id)
  expect(widget.preset).toBe("humidity")
  expect(widget.settings).toEqual({ label: "Humidity", icon: "humidity_percentage", digits: 0 })
  expect(newWidget(readout, "w2").preset).toBeUndefined()
})

it("offers presets in the Add widget panel, named with their widget, and adds the preset picked", async () => {
  const onAdd = vi.fn<(choices: WidgetChoice[]) => void>()
  render(<WidgetPicker open onOpenChange={() => {}} catalog={new Map([[readout.id, readout]])} pageName="Home" onAdd={onAdd} />)
  const group = await screen.findByRole("group", { name: "Humidity" })
  expect(within(group).getByText("Readout")).toBeInTheDocument()
  expect(screen.getByRole("group", { name: "Readout" })).toBeInTheDocument()
  fireEvent.click(within(group).getByRole("checkbox", { name: "Humidity 2×2" }))
  fireEvent.click(screen.getByRole("button", { name: "Add widget" }))
  const [choice] = onAdd.mock.lastCall![0]
  expect(choice!.entry.preset?.key).toBe("humidity")
  expect(choice!.size).toEqual({ cols: 2, rows: 2 })
  // Search finds a preset by its widget's name too.
  fireEvent.change(screen.getByRole("searchbox", { name: "Search widgets" }), { target: { value: "readout" } })
  expect(await screen.findByRole("group", { name: "Humidity" })).toBeInTheDocument()
  fireEvent.change(screen.getByRole("searchbox", { name: "Search widgets" }), { target: { value: "humid" } })
  expect(screen.queryByRole("group", { name: "Readout" })).not.toBeInTheDocument()
})

it("matches resources by the catalog's device class, the report's, its unit or words of its name", () => {
  expect(suggestionCandidate(resources[1]!, "sensor.number.v1")).toEqual({ label: "Bathroom", deviceClass: "humidity", unit: "%" })
  expect(suggestionCandidate(resources[3]!, "sensor.number.v1")).toEqual({ label: "Lounge", deviceClass: "humidity", unit: "%" })
  expect(suggestionCandidate(sensor("x", "X", { values: {} }), "sensor.number.v1")).toEqual({ label: "X", deviceClass: null, unit: null })
  const suggests = presetSuggests(readout, { preset: "humidity" }, "sensor", "sensor.number.v1")!
  expect(resources.filter(suggests).map(item => item.id)).toEqual(["bath", "cellar", "lounge"])
  expect(presetSuggests(readout, {}, "sensor", "sensor.number.v1")).toBeUndefined()
  expect(presetSuggests(readout, { preset: "gone" }, "sensor", "sensor.number.v1")).toBeUndefined()
})

it("puts suggested resources first in a group of their own, and every other one after", () => {
  const groups = resourceGroups(resources, item => item.deviceClass === "humidity")
  expect(groups.map(group => [group.value, group.items.map(item => item.id)])).toEqual([
    [suggestedGroup, ["bath"]], ["Home Assistant", ["cellar", "hall", "lounge", "phone"]],
  ])
  expect(resourceGroups(resources, () => false).map(group => group.value)).toEqual(["Home Assistant"])
  expect(resourceGroups(resources).map(group => group.value)).toEqual(["Home Assistant"])
})

it("lists the resources that suit a preset's widget first in its resource picker", async () => {
  const widget = newWidget(withPresets(readout)[1]!, "w1")
  const onEdit = vi.fn()
  render(<WidgetInspector widget={widget} page={{ id: "page", name: "Home", background: null, widgets: [widget],
    layouts: { landscape: { type: "grid", placements: [] } } }} resources={resources} parkedAt={{ x: 0, y: 0 }}
    entry={readout} selectedCount={1} onEdit={onEdit} onMove={() => {}} />)
  fireEvent.keyDown(screen.getByRole("combobox", { name: "Resource" }), { key: "ArrowDown" })
  const options = await screen.findAllByRole("option")
  expect(options.map(option => option.textContent)).toEqual(["Bathroom", "Cellar humidity", "Lounge", "Hall temperature", "Phone"])
  expect(screen.getByText(suggestedGroup)).toBeInTheDocument()
  // Binding one follows it, as a fresh widget would: the preset's name is still the default.
  fireEvent.click(options[0]!)
  expect(onEdit.mock.lastCall?.[0]).toMatchObject({ bindings: { sensor: "bath" }, settings: { label: "Bathroom" }, preset: "humidity" })
})
