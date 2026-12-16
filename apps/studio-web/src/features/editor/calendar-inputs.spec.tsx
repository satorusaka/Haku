// HAK-353: calendars are optional, and a calendar input takes up to 8 calendars in order.
import { fireEvent, render, screen } from "@testing-library/react"
import { afterAll, beforeAll, expect, it, vi } from "vitest"
import { referenceProfile } from "@haku/contracts"
import { rangeCoverage } from "@haku/contracts/v3"
import type { DraftWidget } from "./model"
import { needsSetup, newWidget, studioResources, type CatalogEntry } from "./catalog"
import { WidgetInspector, type BindableLight } from "./widget-inspector"
import { builtin } from "./sample"

// Base UI animates the popup; jsdom has no Web Animations.
Element.prototype.getAnimations ??= () => []

const entry = (key: string): CatalogEntry => ({ id: key + "-definition", key, title: builtin(key).title, manifest: builtin(key) })
const month = entry("haku.month")
const calendar = (id: string, label: string, integrationName: string): BindableLight =>
  ({ id, label, integrationName, availability: "ready", allowDeviceControl: false, capabilities: ["calendar.events.v1", "calendar.range.v1"] })
const calendars = [calendar("family", "Family", "Home Assistant"), calendar("work", "Work", "Home Assistant"), calendar("school", "School", "Google")]
const context = { settings: {}, now: Date.parse("2026-12-16T02:00:00Z"), timeZone: "Asia/Singapore", firstWeekday: 1 }

beforeAll(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }) })
afterAll(() => { vi.unstubAllGlobals() })

it("doesn't ask for a calendar: an unbound calendar widget is ready, a required input still isn't", () => {
  for (const key of ["haku.up-next", "haku.up-next-month", "haku.month", "haku.two-months", "haku.week", "haku.three-days"]) {
    expect(builtin(key).inputs).toSatisfy(inputs => Object.values(inputs).every(input => input.optional && input.multiple?.max === 8))
    expect(needsSetup(newWidget(entry(key)), entry(key), [])).toBe(false)
  }
  const readout = entry("haku.readout")
  expect(needsSetup(newWidget(readout), readout, [])).toBe(true)
  // A bound calendar that has gone away still needs attention.
  const widget = { ...newWidget(month), bindings: { calendar: ["family", "work"] } }
  expect(needsSetup(widget, month, calendars)).toBe(false)
  expect(needsSetup(widget, month, [calendars[0]!, { ...calendars[1]!, availability: "retired" }])).toBe(true)
})

it("draws an unbound calendar as the display does: its dates, known and empty, never sample events", () => {
  const drawn = studioResources(newWidget(month), month, [], "4x4", undefined, {}, context)
  const resource = drawn.calendar!
  expect(resource.availability).toBe("ready")
  const report = resource.report as Parameters<typeof rangeCoverage>[0]
  expect(report.events).toEqual([])
  expect(rangeCoverage(report, report.range).state).toBe("complete")
  // Without the household's clock (the catalog gallery) it keeps the preview sample.
  expect((studioResources(newWidget(month), month, [], "4x4").calendar!.report as { events: unknown[] }).events.length).toBeGreaterThan(0)
  // Bound to several calendars it waits for their one merged read.
  const bound = studioResources({ ...newWidget(month), bindings: { calendar: ["family", "work"] } }, month, calendars, "4x4", undefined, {}, context)
  expect(bound.calendar).toMatchObject({ id: "family,work", availability: "loading" })
})

it("picks calendars as ordered chips, removes one, and adds in order", async () => {
  const onEdit = vi.fn<(next: DraftWidget) => void>()
  const draw = (widget: DraftWidget) => <WidgetInspector widget={widget} page={{ id: "page", name: "Home", background: null, widgets: [widget],
    layouts: { landscape: { type: "grid", placements: [{ instanceId: widget.id, col: 0, row: 0, cols: 4, rows: 4 }] } } }}
    placement={{ instanceId: widget.id, col: 0, row: 0, cols: 4, rows: 4 }} profile={referenceProfile} resources={calendars}
    entry={month} selectedCount={1} onEdit={onEdit} onMove={() => {}} />
  const widget = { ...newWidget(month, "month"), bindings: { calendar: ["work", "family"] } }
  const { rerender } = render(draw(widget))
  expect(screen.getByText("Calendars")).toBeInTheDocument()
  expect(screen.getByText("Optional")).toBeInTheDocument()
  // Chips keep the binding's order; names say where they are from when calendars come from several integrations.
  const chips = screen.getAllByRole("button", { name: /^Remove / }).map(button => button.getAttribute("aria-label"))
  expect(chips).toEqual(["Remove Work · Home Assistant", "Remove Family · Home Assistant"])
  fireEvent.click(screen.getByRole("button", { name: "Remove Work · Home Assistant" }))
  expect(onEdit.mock.lastCall?.[0].bindings.calendar).toEqual(["family"])
  // Emptied, the input is unbound.
  rerender(draw({ ...widget, bindings: { calendar: ["family"] } }))
  fireEvent.click(screen.getByRole("button", { name: "Remove Family · Home Assistant" }))
  expect(onEdit.mock.lastCall?.[0].bindings.calendar).toBeNull()
  // Adding appends in order.
  rerender(draw({ ...widget, bindings: { calendar: ["work"] } }))
  const input = screen.getByRole("combobox", { name: /^Calendars/ })
  fireEvent.keyDown(input, { key: "ArrowDown" })
  fireEvent.click(await screen.findByRole("option", { name: "School" }))
  expect(onEdit.mock.lastCall?.[0].bindings.calendar).toEqual(["work", "school"])
})

it("offers no calendar beyond max", async () => {
  const manifest = { ...month.manifest, inputs: { calendar: { ...month.manifest.inputs.calendar!, multiple: { max: 2 } } } }
  const widget = { ...newWidget(month, "month"), bindings: { calendar: ["work", "family"] } }
  render(<WidgetInspector widget={widget} page={{ id: "page", name: "Home", background: null, widgets: [widget],
    layouts: { landscape: { type: "grid", placements: [] } } }} resources={calendars} parkedAt={{ x: 0, y: 0 }}
    entry={{ ...month, manifest }} selectedCount={1} onEdit={() => {}} onMove={() => {}} />)
  const input = screen.getByRole("combobox", { name: /^Calendars/ })
  fireEvent.keyDown(input, { key: "ArrowDown" })
  expect(await screen.findByRole("option", { name: "School" })).toHaveAttribute("aria-disabled", "true")
  expect(await screen.findByText("Up to 2. Remove one to add another.")).toBeInTheDocument()
})
