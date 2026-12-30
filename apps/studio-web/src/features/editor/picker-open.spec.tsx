// The Add widgets and Add page dialogs open before their cards are built, so a long catalog never delays them.
import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import type { ReactElement } from "react"
import { createRoot, type Root } from "react-dom/client"
import { flushSync } from "react-dom"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { PagePicker } from "./page-picker"
import { sampleCatalog } from "./sample"
import { studioApi } from "@/api/client"
import { categoryOf, WidgetPicker, worksWith } from "./widget-picker"

Element.prototype.getAnimations ??= () => []
let root: Root
// Without act, which would run the deferred render before returning.
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", false)
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })
  // Nothing nears view: the cards stay placeholders, as this checks only the order the dialog fills in.
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} })
  root = createRoot(document.body.appendChild(document.createElement("div")))
})
afterEach(() => { flushSync(() => root.unmount()); document.body.replaceChildren(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

const show = (ui: ReactElement) => flushSync(() => root.render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>))
const sections = () => screen.getByRole("dialog").querySelectorAll("section")

it.each([
  ["Add widgets", "Search widgets", <WidgetPicker open onOpenChange={() => {}} catalog={sampleCatalog} onAdd={() => {}} />],
  ["Add page", "Search pages", <PagePicker open onOpenChange={() => {}} catalog={sampleCatalog} covers={new Set()} onAdd={() => {}} />],
])("opens %s with its search and buttons first, then its cards", async (title, search, picker) => {
  show(picker)
  expect(screen.getByRole("dialog", { name: title })).toBeInTheDocument()
  expect(screen.getByRole("searchbox", { name: search })).toBeInTheDocument()
  expect(screen.getByText("Cancel")).toBeInTheDocument()
  expect(sections()).toHaveLength(0)
  // The order matters here, not how soon: drawing every built-in can take over a second on a busy machine.
  await waitFor(() => expect(sections().length).toBeGreaterThan(1), { timeout: 4000 })
})

it("lists Photos under Media, not Time & date (HAK-548)", () => {
  const photos = [...sampleCatalog.values()].find(entry => entry.manifest.key === "haku.photos")!
  expect(categoryOf(photos)).toBe("media")
})

const home = { id: "ha", title: "Home Assistant", icon: null, iconUrl: null, photos: false, connections: [], capabilities: ["light.control.v1", "media.playback.v1", "weather.forecast.v1", "calendar.range.v1"] }
const immich = { id: "immich", title: "Immich", icon: null, iconUrl: null, photos: true, connections: [], capabilities: [] }
const forecast = { id: "open-meteo", title: "Weather", icon: null, iconUrl: null, photos: false, connections: [], capabilities: ["weather.forecast.v1"] }

it("puts a widget under every integration that can fill it, and an extension's own only under itself", () => {
  const under = (key: string) => [home, immich, forecast, { ...home, id: "sample-temperature-readout", title: "Sample" }]
    .filter(item => worksWith([...sampleCatalog.values()].find(entry => entry.key === key)!, item)).map(item => item.title)
  expect(under("haku.lamp")).toEqual(["Home Assistant", "Sample"])
  expect(under("haku.photos")).toEqual(["Immich"])
  expect(under("haku.weather")).toEqual(["Home Assistant", "Weather", "Sample"])
  // An optional calendar still counts; a clock needs no integration.
  expect(under("haku.month")).toEqual(["Home Assistant", "Sample"])
  expect(under("haku.stacked")).toEqual([])
  expect(under("fixture.temperature")).toEqual(["Sample"])
})

it("lists connected integrations in the sidebar and shows one's widgets by category", async () => {
  vi.spyOn(studioApi, "widgetIntegrations").mockResolvedValue([home, immich, forecast])
  show(<WidgetPicker open onOpenChange={() => {}} catalog={sampleCatalog} onAdd={() => {}} />)
  const integrations = await screen.findByRole("group", { name: "Integrations" })
  await within(integrations).findByRole("button", { name: /^Immich/ })
  expect(within(integrations).getAllByRole("button").map(button => button.textContent)).toEqual(
    ["Home Assistant13", "Immich1", "Sample temperature readout1", "Weather5"])
  expect(within(screen.getByRole("group", { name: "Built in" })).getByRole("button", { name: /^Time & date/ })).toBeInTheDocument()
  fireEvent.click(within(integrations).getByRole("button", { name: /^Immich/ }))
  await waitFor(() => expect([...sections()].map(section => section.getAttribute("aria-label"))).toEqual(["Media"]))
  expect(screen.getAllByRole("group", { name: "Photos" })).toHaveLength(1)
  fireEvent.click(within(integrations).getByRole("button", { name: /^Home Assistant/ }))
  await waitFor(() => expect([...sections()].map(section => section.getAttribute("aria-label"))).toEqual(["Lights", "Time & date", "Media", "Weather"]))
})

const pagePicker = (catalog: typeof sampleCatalog) => <PagePicker open onOpenChange={() => {}} catalog={catalog} covers={new Set()} onAdd={() => {}} />

it("leaves the built-in cover out of Add page", async () => {
  show(pagePicker(sampleCatalog))
  await waitFor(() => expect(sections().length).toBeGreaterThan(1), { timeout: 4000 })
  expect(screen.queryByRole("region", { name: "Covers" })).toBeNull()
  expect(screen.queryByRole("button", { name: /^Covers/ })).toBeNull()
  expect(screen.getByText("Choose a grid page or a Full Page widget.")).toBeInTheDocument()
})

it("lists a cover another widget offers for the same event", async () => {
  const nowPlaying = [...sampleCatalog.values()].find(entry => entry.key === "haku.now-playing")!
  const other = { ...nowPlaying, id: "other-cover", key: "example.cover", title: "Record player" }
  show(pagePicker(new Map([...sampleCatalog, [other.id, other]])))
  const covers = await screen.findByRole("region", { name: "Covers" }, { timeout: 4000 })
  expect(within(covers).getAllByRole("radio")).toHaveLength(1)
  expect(within(covers).getByText("Record player · Shows while it lasts")).toBeInTheDocument()
})

it("lists an extension's Full Page widgets in a section of their own", async () => {
  const onAdd = vi.fn()
  show(<PagePicker open onOpenChange={() => {}} catalog={sampleCatalog} covers={new Set()} onAdd={onAdd} />)
  const extension = await screen.findByRole("region", { name: "Full Page · Sample weather station" }, { timeout: 4000 })
  expect(within(extension).getAllByRole("radio")).toHaveLength(1)
  expect(screen.getByRole("button", { name: /^Sample weather station/ })).toBeInTheDocument()
  fireEvent.click(within(extension).getByRole("radio"))
  fireEvent.click(await screen.findByRole("button", { name: "Add page" }))
  await waitFor(() => expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ type: "full", entry: expect.objectContaining({ key: "fixture.weather-station" }) })))
})

it("finds a category's widgets by the category's name", async () => {
  vi.spyOn(studioApi, "widgetIntegrations").mockResolvedValue([])
  const keys = ["haku.weather", "haku.weather-today", "haku.hourly", "haku.daily", "haku.forecast", "haku.lamp", "haku.photos"]
  show(<WidgetPicker open onOpenChange={() => {}} catalog={new Map([...sampleCatalog].filter(([, entry]) => keys.includes(entry.key)))} onAdd={() => {}} />)
  await waitFor(() => expect(sections()).toHaveLength(3))
  fireEvent.change(screen.getByRole("searchbox", { name: "Search widgets" }), { target: { value: "weather" } })
  await waitFor(() => expect([...sections()].map(section => section.getAttribute("aria-label"))).toEqual(["Weather"]))
  expect([...sections()[0]!.querySelectorAll('[role="group"]')].map(group => group.getAttribute("aria-label"))).toHaveLength(5)
})
