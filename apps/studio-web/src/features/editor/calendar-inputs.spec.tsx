// HAK-353: calendars are optional, and a calendar input takes any number of calendars in order (P-HAK-17).
import { act, cleanup, fireEvent, render as renderBase, screen, waitFor } from "@testing-library/react"
import type { ReactElement, ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { studioApi } from "@/api/client"
import { SessionProvider } from "@/session/session"
import { referenceProfile } from "@haku/contracts"
import { rangeCoverage } from "@haku/contracts/widgets"
import type { DraftWidget } from "./model"
import { needsSetup, newWidget, StudioSpaceContext, studioResources, WidgetPreview, type CatalogEntry } from "./catalog"
import { WidgetInspector, type BindableLight } from "./widget-inspector"
import { builtin } from "./sample"

const queries = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } })
const withQueries = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queries}>{children}</QueryClientProvider>
const render = (ui: ReactElement) => renderBase(ui, { wrapper: withQueries })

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
    expect(Object.values(builtin(key).inputs).map(input => [input.optional, input.multiple])).toEqual([[true, {}]])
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

it("asks again for a calendar that couldn't be read yet, until it can", async () => {
  vi.useFakeTimers()
  const asked = vi.fn(async () => new Response(JSON.stringify({ type: "about:blank", title: "Unavailable", status: 503, code: "CALENDAR_UNAVAILABLE", detail: "Not yet", requestId: "r" }),
    { status: 503, headers: { "content-type": "application/problem+json" } }))
  vi.stubGlobal("fetch", (url: string) => String(url).includes("/calendar-range/") ? asked() : Promise.reject(new Error("offline")))
  const widget = { ...newWidget(month), bindings: { calendar: ["family"] } }
  const { unmount } = render(<StudioSpaceContext.Provider value="space"><WidgetPreview widget={widget} entry={month} cols={4} rows={4} resources={calendars} /></StudioSpaceContext.Provider>)
  await act(() => vi.advanceTimersByTimeAsync(100))
  expect(asked).toHaveBeenCalledTimes(1)
  await act(() => vi.advanceTimersByTimeAsync(10_000))
  expect(asked).toHaveBeenCalledTimes(2)
  unmount()
  await vi.advanceTimersByTimeAsync(60_000)
  expect(asked).toHaveBeenCalledTimes(2)
  vi.useRealTimers()
})

it("picks calendars as ordered rows, removes one, and adds in order (HAK-483)", async () => {
  const onEdit = vi.fn<(next: DraftWidget) => void>()
  const draw = (widget: DraftWidget) => <WidgetInspector widget={widget} page={{ id: "page", name: "Home", background: null, widgets: [widget],
    layouts: { landscape: { type: "grid", placements: [{ instanceId: widget.id, col: 0, row: 0, cols: 4, rows: 4 }] } } }}
    placement={{ instanceId: widget.id, col: 0, row: 0, cols: 4, rows: 4 }} profile={referenceProfile} resources={calendars}
    entry={month} selectedCount={1} onEdit={onEdit} onMove={() => {}} />
  const widget = { ...newWidget(month, "month"), bindings: { calendar: ["work", "family"] } }
  const { rerender } = render(draw(widget))
  expect(screen.getByText("Calendars")).toBeInTheDocument()
  // Rows keep the binding's order; names say where they are from when calendars come from several integrations.
  const rows = screen.getAllByRole("button", { name: /^Remove / }).map(button => button.getAttribute("aria-label"))
  expect(rows).toEqual(["Remove Work · Home Assistant", "Remove Family · Home Assistant"])
  // A calendar keeps its own name: only list inputs rename their entries.
  fireEvent.click(screen.getByRole("button", { name: "More for Work · Home Assistant" }))
  expect(await screen.findByRole("menuitem", { name: "Move down" })).toBeInTheDocument()
  expect(screen.queryByRole("menuitem", { name: "Rename" })).toBeNull()
  fireEvent.click(screen.getByRole("menuitem", { name: "Move down" }))
  expect(onEdit.mock.lastCall?.[0].bindings.calendar).toEqual(["family", "work"])
  expect(onEdit.mock.lastCall?.[0].inputEntries).toBeUndefined()
  fireEvent.click(screen.getByRole("button", { name: "Remove Work · Home Assistant" }))
  expect(onEdit.mock.lastCall?.[0].bindings.calendar).toEqual(["family"])
  // Emptied, the input is unbound.
  rerender(draw({ ...widget, bindings: { calendar: ["family"] } }))
  fireEvent.click(screen.getByRole("button", { name: "Remove Family · Home Assistant" }))
  expect(onEdit.mock.lastCall?.[0].bindings.calendar).toBeNull()
  // Ticking appends in order; unticking takes one away.
  rerender(draw({ ...widget, bindings: { calendar: ["work"] } }))
  fireEvent.click(screen.getByRole("combobox", { name: "Calendars 1 calendar" }))
  fireEvent.click(await screen.findByRole("option", { name: "School" }))
  expect(onEdit.mock.lastCall?.[0].bindings.calendar).toEqual(["work", "school"])
  expect(screen.getByRole("option", { name: "Work" })).toHaveAttribute("aria-selected", "true")
  fireEvent.click(screen.getByRole("option", { name: "Work" }))
  expect(onEdit.mock.lastCall?.[0].bindings.calendar).toBeNull()
})

it("offers no calendar beyond max", async () => {
  const manifest = { ...month.manifest, inputs: { calendar: { ...month.manifest.inputs.calendar!, multiple: { max: 2 } } } }
  const widget = { ...newWidget(month, "month"), bindings: { calendar: ["work", "family"] } }
  render(<WidgetInspector widget={widget} page={{ id: "page", name: "Home", background: null, widgets: [widget],
    layouts: { landscape: { type: "grid", placements: [] } } }} resources={calendars} parkedAt={{ x: 0, y: 0 }}
    entry={{ ...month, manifest }} selectedCount={1} onEdit={() => {}} onMove={() => {}} />)
  fireEvent.click(screen.getByRole("combobox", { name: "Calendars 2 calendars" }))
  expect(await screen.findByRole("option", { name: "School" })).toHaveAttribute("aria-disabled", "true")
  expect(screen.getByRole("option", { name: "Work" })).not.toHaveAttribute("aria-disabled", "true")
  expect(screen.getByText("2 of 2")).toBeInTheDocument()
})

// HAK-371: each calendar has one colour, set once by the Owner, shown on its chip and changed from it for every widget.
describe("calendar colours", () => {
  const coloured = [
    { ...calendars[0]!, integrationId: "ha", color: "blue" as const, automaticColor: "amber" as const, colorChosen: true },
    { ...calendars[1]!, integrationId: "ha", color: "red" as const, automaticColor: "red" as const, colorChosen: false },
  ]
  const widget = { ...newWidget(month, "month"), bindings: { calendar: ["work", "family"] } }
  const draw = (role: "owner" | "editor") => {
    const client = new QueryClient()
    return render(<QueryClientProvider client={client}>
      <SessionProvider value={{ account: { id: "a", username: "kai", role }, signOut: () => {} }}>
        <WidgetInspector widget={widget} page={{ id: "page", name: "Home", background: null, widgets: [widget],
          layouts: { landscape: { type: "grid", placements: [] } } }} resources={coloured} parkedAt={{ x: 0, y: 0 }}
          entry={month} selectedCount={1} onEdit={() => {}} onMove={() => {}} />
      </SessionProvider>
    </QueryClientProvider>)
  }
  afterEach(() => { cleanup(); vi.restoreAllMocks() })

  it("shows each chip in its calendar's colour, and the Owner changes it from the chip", async () => {
    const set = vi.spyOn(studioApi, "setResourceColor").mockResolvedValue({ id: "work", color: "teal", automaticColor: "red", colorChosen: true })
    draw("owner")
    const swatches = [...document.querySelectorAll("[data-slot=resource-list] [data-calendar-color]")].map(swatch => swatch.getAttribute("data-calendar-color"))
    expect(swatches).toEqual(["red", "blue"])
    fireEvent.click(screen.getByRole("button", { name: "Colour of Work: Red" }))
    expect(await screen.findByText("Work in every widget")).toBeInTheDocument()
    // Automatic names the colour the calendar has without a choice.
    expect(await screen.findByRole("menuitemradio", { name: /Automatic\s*Red/ })).toHaveAttribute("aria-checked", "true")
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Teal" }))
    await waitFor(() => expect(set).toHaveBeenCalledWith("ha", "work", "teal"))
  })

  it("lets the Owner go back to automatic", async () => {
    const set = vi.spyOn(studioApi, "setResourceColor").mockResolvedValue({ id: "family", color: "amber", automaticColor: "amber", colorChosen: false })
    draw("owner")
    fireEvent.click(screen.getByRole("button", { name: "Colour of Family: Blue" }))
    expect(await screen.findByRole("menuitemradio", { name: "Blue" })).toHaveAttribute("aria-checked", "true")
    fireEvent.click(screen.getByRole("menuitemradio", { name: /Automatic/ }))
    await waitFor(() => expect(set).toHaveBeenCalledWith("ha", "family", null))
  })

  it("shows an Editor the colours without a way to change them", () => {
    draw("editor")
    expect(screen.queryByRole("button", { name: /^Colour of/ })).toBeNull()
    expect([...document.querySelectorAll("[data-slot=resource-list] [data-calendar-color]")].length).toBe(2)
  })
})
