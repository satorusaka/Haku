// HAK-483: one picker for every input that takes several resources. A list input's entries are ordered, renamed and
// recoloured in this widget (`inputEntries`); calendars keep their own colour (calendar-inputs.spec.tsx).
import { fireEvent, render as renderBase, screen } from "@testing-library/react"
import type { ReactElement, ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest"
import type { V1HouseholdDefaultsDocument } from "@haku/contracts"
import type { WidgetManifest } from "@haku/contracts/widgets"
import type { DraftWidget } from "./model"
import { newWidget, type CatalogEntry } from "./catalog"
import { WidgetInspector, type BindableLight } from "./widget-inspector"
import { builtin } from "./sample"

let queries: QueryClient
const withQueries = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queries}>{children}</QueryClientProvider>
const render = (ui: ReactElement) => renderBase(ui, { wrapper: withQueries })
beforeEach(() => { queries = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } }) })

// Base UI animates the popup; jsdom has no Web Animations.
Element.prototype.getAnimations ??= () => []
beforeAll(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }) })
afterAll(() => { vi.unstubAllGlobals() })

const manifest: WidgetManifest = { ...builtin("haku.readout"), key: "fixture.batteries", title: "Batteries",
  inputs: { batteries: { capability: "sensor.number.v1", multiple: { max: 3 } } } }
const batteriesEntry: CatalogEntry = { id: "batteries-definition", key: manifest.key, title: manifest.title, manifest }
const battery = (id: string, label: string, value: number, unit = "%"): BindableLight => ({ id, label, integrationName: "Home Assistant",
  availability: "ready", allowDeviceControl: false, capabilities: ["sensor.number.v1"], values: { "sensor.number.v1": { value, unit } } })
const batteries = [battery("phone", "Phone", 80), battery("car", "Car", 54), battery("bike", "Bike", 12), battery("drill", "Drill", 3)]

function draw(widget: DraftWidget, resources: readonly BindableLight[] = batteries, entry: CatalogEntry = batteriesEntry) {
  const onEdit = vi.fn<(next: DraftWidget) => void>()
  const view = render(<WidgetInspector widget={widget} page={{ id: "page", name: "Home", background: null, widgets: [widget],
    layouts: { landscape: { type: "grid", placements: [] } } }} resources={resources} parkedAt={{ x: 0, y: 0 }}
    entry={entry} selectedCount={1} onEdit={onEdit} onMove={() => {}} />)
  return { onEdit, ...view }
}
const bound = (ids: string[], inputEntries?: DraftWidget["inputEntries"]): DraftWidget =>
  ({ ...newWidget(batteriesEntry, "batteries"), bindings: { batteries: ids }, ...(inputEntries ? { inputEntries } : {}) })
const swatches = () => [...document.querySelectorAll("[data-slot=resource-list] [data-calendar-color]")].map(swatch => swatch.getAttribute("data-calendar-color"))

it("lists entries in order with their colour by place, counts them against max and adds only up to it", async () => {
  const { onEdit, rerender } = draw(bound(["car", "phone"]))
  expect(screen.getAllByRole("button", { name: /^Remove / }).map(button => button.getAttribute("aria-label"))).toEqual(["Remove Car", "Remove Phone"])
  expect(swatches()).toEqual(["amber", "blue"])
  expect(screen.getByText("2 of 3")).toBeInTheDocument()
  const add = screen.getByRole("combobox", { name: /^Resources/ })
  fireEvent.keyDown(add, { key: "ArrowDown" })
  fireEvent.click(await screen.findByRole("option", { name: "Bike" }))
  expect(onEdit.mock.lastCall?.[0].bindings.batteries).toEqual(["car", "phone", "bike"])
  rerender(<WidgetInspector widget={bound(["car", "phone", "bike"])} page={{ id: "page", name: "Home", background: null, widgets: [],
    layouts: { landscape: { type: "grid", placements: [] } } }} resources={batteries} parkedAt={{ x: 0, y: 0 }}
    entry={batteriesEntry} selectedCount={1} onEdit={onEdit} onMove={() => {}} />)
  expect(screen.getByRole("combobox", { name: /^Resources/ })).toBeDisabled()
  expect(screen.getByText("3 of 3")).toBeInTheDocument()
})

it("renames an entry in this widget, and an empty name goes back to the resource's", async () => {
  const { onEdit, unmount } = draw(bound(["car", "phone"], { batteries: { phone: { color: "teal" } } }))
  fireEvent.click(screen.getByRole("button", { name: "More for Car" }))
  fireEvent.click(await screen.findByRole("menuitem", { name: "Rename" }))
  const name = await screen.findByLabelText("Name of Car")
  fireEvent.change(name, { target: { value: "  Family car " } })
  fireEvent.keyDown(name, { key: "Enter" })
  expect(onEdit.mock.lastCall?.[0].inputEntries).toEqual({ batteries: { phone: { color: "teal" }, car: { name: "Family car" } } })
  unmount()

  const renamed = draw(bound(["car"], { batteries: { car: { name: "Family car" } } }))
  expect(screen.getByText("Family car")).toBeInTheDocument()
  fireEvent.click(screen.getByRole("button", { name: "More for Family car" }))
  fireEvent.click(await screen.findByRole("menuitem", { name: "Rename" }))
  const field = await screen.findByLabelText("Name of Car")
  fireEvent.change(field, { target: { value: "" } })
  fireEvent.keyDown(field, { key: "Enter" })
  expect(renamed.onEdit.mock.lastCall?.[0].inputEntries).toBeUndefined()
})

it("picks an entry's colour in this widget, and Automatic goes back to its place's", async () => {
  const { onEdit, unmount } = draw(bound(["car", "phone"]))
  fireEvent.click(screen.getByRole("button", { name: "Colour of Phone: Blue" }))
  expect(await screen.findByText("In this widget")).toBeInTheDocument()
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Green" }))
  expect(onEdit.mock.lastCall?.[0].inputEntries).toEqual({ batteries: { phone: { color: "green" } } })
  unmount()

  const chosen = draw(bound(["car", "phone"], { batteries: { phone: { color: "green" } } }))
  expect(swatches()).toEqual(["amber", "green"])
  fireEvent.click(screen.getByRole("button", { name: "Colour of Phone: Green" }))
  fireEvent.click(await screen.findByRole("menuitemradio", { name: /Automatic\s*Blue/ }))
  expect(chosen.onEdit.mock.lastCall?.[0].inputEntries).toBeUndefined()
})

it("reorders with the arrow keys on the handle and from the menu; names and colours stay with their resource", async () => {
  const entries = { batteries: { car: { name: "Family car", color: "red" as const } } }
  const { onEdit } = draw(bound(["car", "phone", "bike"], entries))
  fireEvent.keyDown(screen.getByRole("button", { name: "Reorder Family car" }), { key: "ArrowDown" })
  expect(onEdit.mock.lastCall?.[0].bindings.batteries).toEqual(["phone", "car", "bike"])
  expect(onEdit.mock.lastCall?.[0].inputEntries).toEqual(entries)
  fireEvent.click(screen.getByRole("button", { name: "More for Bike" }))
  expect(await screen.findByRole("menuitem", { name: "Move down" })).toHaveAttribute("aria-disabled", "true")
  fireEvent.click(screen.getByRole("menuitem", { name: "Move up" }))
  expect(onEdit.mock.lastCall?.[0].bindings.batteries).toEqual(["car", "bike", "phone"])
  expect(screen.getByText("Bike moved to position 2 of 3.")).toBeInTheDocument()
})

it("drops a removed entry's name and colour, and unbinds the input once empty", () => {
  const { onEdit, unmount } = draw(bound(["car", "phone"], { batteries: { car: { name: "Family car" }, phone: { color: "teal" } } }))
  fireEvent.click(screen.getByRole("button", { name: "Remove Family car" }))
  expect(onEdit.mock.lastCall?.[0].bindings.batteries).toEqual(["phone"])
  expect(onEdit.mock.lastCall?.[0].inputEntries).toEqual({ batteries: { phone: { color: "teal" } } })
  unmount()
  const last = draw(bound(["phone"], { batteries: { phone: { color: "teal" } } }))
  fireEvent.click(screen.getByRole("button", { name: "Remove Phone" }))
  expect(last.onEdit.mock.lastCall?.[0].bindings.batteries).toBeNull()
  expect(last.onEdit.mock.lastCall?.[0].inputEntries).toBeUndefined()
})

it("warns when the entries' units can't share a scale", () => {
  const mixed = [...batteries, battery("solar", "Solar", 2.4, "kW"), battery("grid", "Grid", 800, "W"), battery("temp", "Temperature", 21, "°C")]
  const { unmount } = draw(bound(["solar", "grid"]), mixed)
  // kW and W convert to one scale.
  expect(screen.queryByText("Units don’t match")).toBeNull()
  unmount()
  draw(bound(["solar", "temp"]), mixed)
  expect(screen.getByText("Units don’t match")).toBeInTheDocument()
})

const household = (resolved: Partial<V1HouseholdDefaultsDocument["resolved"]>) => queries.setQueryData<V1HouseholdDefaultsDocument>(["household", "defaults"], {
  resolved: { calendars: [], holidayCalendar: null, weather: null, mediaPlayer: null, ...resolved },
} as unknown as V1HouseholdDefaultsDocument)

it("starts a widget's own calendars from the household's, and goes back to Household (HAK-816)", async () => {
  const calendar = (id: string, label: string): BindableLight => ({ id, label, availability: "ready", allowDeviceControl: false,
    capabilities: ["calendar.events.v1", "calendar.range.v1"] })
  const calendars = [calendar("family", "Family"), calendar("work", "Work"), calendar("school", "School")]
  household({ calendars: ["work", "family"] })
  const month: CatalogEntry = { id: "month", key: "haku.month", title: "Month", manifest: builtin("haku.month") }
  const following = draw({ ...newWidget(month, "month"), bindings: { calendar: "household" } }, calendars, month)
  expect(screen.getByRole("status")).toHaveTextContent("Work, Family")
  expect(screen.queryByRole("button", { name: /^Remove / })).toBeNull()
  fireEvent.click(screen.getByRole("combobox", { name: "Calendars Household" }))
  // The household's calendars are ticked; picking Household again changes nothing.
  expect(await screen.findByRole("option", { name: "Household: Work, Family" })).toHaveAttribute("aria-selected", "true")
  expect(screen.getByRole("option", { name: "Work" })).toHaveAttribute("aria-selected", "true")
  expect(screen.getByRole("option", { name: "School" })).toHaveAttribute("aria-selected", "false")
  fireEvent.click(screen.getByRole("option", { name: "Household: Work, Family" }))
  expect(following.onEdit).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole("option", { name: "School" }))
  expect(following.onEdit.mock.lastCall?.[0].bindings.calendar).toEqual(["work", "family", "school"])
  fireEvent.click(screen.getByRole("option", { name: "Work" }))
  expect(following.onEdit.mock.lastCall?.[0].bindings.calendar).toEqual(["family"])
  following.unmount()

  const own = draw({ ...newWidget(month, "month"), bindings: { calendar: ["school"] } }, calendars, month)
  expect(screen.getByRole("button", { name: "Remove School" })).toBeInTheDocument()
  fireEvent.click(screen.getByRole("combobox", { name: "Calendars 1 calendar" }))
  fireEvent.click(await screen.findByRole("option", { name: "Household: Work, Family" }))
  expect(own.onEdit.mock.lastCall?.[0].bindings.calendar).toBe("household")
})

it("picks one weather source or the household's from the same menu", async () => {
  const weather = (id: string, label: string): BindableLight => ({ id, label, availability: "ready", allowDeviceControl: false, capabilities: ["weather.forecast.v1"] })
  const sources = [weather("home", "Home forecast"), weather("office", "Office")]
  household({ weather: "home" })
  const manifest = builtin("haku.forecast")
  const forecast: CatalogEntry = { id: "forecast", key: "haku.forecast", title: "Forecast", manifest }
  const input = Object.keys(manifest.inputs)[0]!
  const following = draw({ ...newWidget(forecast, "forecast"), bindings: { [input]: "household" } }, sources, forecast)
  fireEvent.click(screen.getByRole("combobox", { name: "weather Household Home forecast" }))
  fireEvent.click(await screen.findByRole("option", { name: "Office" }))
  expect(following.onEdit.mock.lastCall?.[0].bindings[input]).toBe("office")
  following.unmount()

  const own = draw({ ...newWidget(forecast, "forecast"), bindings: { [input]: "office" } }, sources, forecast)
  fireEvent.click(screen.getByRole("combobox", { name: "weather Office" }))
  fireEvent.click(await screen.findByRole("option", { name: "Household: Home forecast" }))
  expect(own.onEdit.mock.lastCall?.[0].bindings[input]).toBe("household")
})
