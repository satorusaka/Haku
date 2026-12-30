import { fireEvent, render as renderBase, screen, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { ReactElement, ReactNode } from "react"
import { afterAll, beforeAll, expect, it, vi } from "vitest"
import { generateGrid, referenceProfile } from "@haku/contracts"
import type { DraftWidget } from "./model"
import { WidgetInspector } from "./widget-inspector"
import { builtin } from "./sample"

const queries = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } })
const withQueries = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queries}>{children}</QueryClientProvider>
const render = (ui: ReactElement) => renderBase(ui, { wrapper: withQueries })

const manifest = builtin("haku.segmented-control")
const widget = { id: "widget", definitionId: "definition", settings: { label: "Fan modes", show: "both" }, bindings: { control: "fan" } }
const placement = { instanceId: widget.id, col: 0, row: 0, cols: 4, rows: 2 }
const page = { id: "page", name: "Home", background: null, widgets: [widget], layouts: { landscape: { type: "grid" as const, placements: [placement] } } }
const resources = [{ id: "fan", label: "Fan", availability: "ready", capabilities: ["control.mode.v1"], allowDeviceControl: true,
  values: { "control.mode.v1": { mode: "Mode 1", modes: Array.from({ length: 11 }, (_, index) => `Mode ${index + 1}`) } } }]

beforeAll(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }) })
afterAll(() => { vi.unstubAllGlobals() })

it("says how many options the size shows, from the choice's limit at each footprint, without changing saved choices", () => {
  const onEdit = vi.fn()
  const onMove = vi.fn()
  const draw = (cols: number, rows: number) => <WidgetInspector widget={widget} page={page}
    placement={{ ...placement, cols, rows }} profile={referenceProfile} resources={resources}
    entry={{ id: widget.definitionId, key: manifest.key, title: manifest.title, manifest }}
    selectedCount={1} onEdit={onEdit} onMove={onMove} />
  const { rerender } = render(draw(4, 2))
  expect(screen.getByText("Shows 10 of 11 available options at this size.")).toBeInTheDocument()
  fireEvent.click(screen.getByRole("radio", { name: "1×1" }))
  expect(onMove).toHaveBeenCalledWith({ pageId: page.id, placement: { ...placement, cols: 1, rows: 1 } })
  rerender(draw(1, 1))
  expect(screen.getByText("Shows 1 of 11 available options at this size.")).toBeInTheDocument()
  rerender(draw(4, 1))
  expect(screen.getByText("Shows 5 of 11 available options at this size.")).toBeInTheDocument()
  expect(onEdit).not.toHaveBeenCalled()
})

it("counts only the options the Owner shows, and says the limit while they all fit or nothing is bound", () => {
  const draw = (instance: DraftWidget, bound = resources) => <WidgetInspector widget={instance} page={page}
    placement={placement} profile={referenceProfile} resources={bound}
    entry={{ id: instance.definitionId, key: manifest.key, title: manifest.title, manifest }}
    selectedCount={1} onEdit={() => {}} onMove={() => {}} />
  const { rerender } = render(draw({ ...widget, settings: { ...widget.settings, options: ["Mode 3", "Mode 1", "Gone"] } }))
  expect(screen.getByText("Shows up to 10 options at this size.")).toBeInTheDocument()
  rerender(draw({ ...widget, bindings: {} }, []))
  expect(screen.getByText("Shows up to 10 options at this size.")).toBeInTheDocument()
})

it("warns when calibrated touch targets are too small at the page's zoom", () => {
  const draw = (widthCssPx: number, heightCssPx: number) => <WidgetInspector widget={widget} page={page}
    placement={placement} profile={generateGrid({ widthCssPx, heightCssPx }, 75)!} resources={resources}
    entry={{ id: widget.definitionId, key: manifest.key, title: manifest.title, manifest }}
    selectedCount={1} onEdit={() => {}} onMove={() => {}} />
  const { rerender } = render(draw(240, 320))
  expect(screen.getByText(/44 px per touch target/)).toBeInTheDocument()
  rerender(draw(800, 480))
  expect(screen.queryByText(/44 px per touch target/)).not.toBeInTheDocument()
})

it("notes the mode chips Climate shows at 4×4 and nothing at sizes without a choice", () => {
  const climate = builtin("haku.climate")
  const instance = { id: "climate", definitionId: "climate-definition", settings: {}, bindings: {} }
  const draw = (cols: number, rows: number) => <WidgetInspector widget={instance} page={{ ...page, widgets: [instance] }}
    placement={{ instanceId: instance.id, col: 0, row: 0, cols, rows }} profile={referenceProfile} resources={[]}
    entry={{ id: instance.definitionId, key: climate.key, title: climate.title, manifest: climate }}
    selectedCount={1} onEdit={() => {}} onMove={() => {}} />
  const { rerender } = render(draw(4, 4))
  expect(screen.getByText("Shows up to 4 options at this size.")).toBeInTheDocument()
  rerender(draw(4, 2))
  expect(screen.queryByText(/at this size/)).not.toBeInTheDocument()
})

it("defaults to Icon and label and reloads the saved Show choice", () => {
  const onEdit = vi.fn<(next: DraftWidget) => void>()
  const draw = (instance: DraftWidget) => <WidgetInspector widget={instance} page={page}
    placement={placement} profile={referenceProfile} resources={resources}
    entry={{ id: instance.definitionId, key: manifest.key, title: manifest.title, manifest }}
    selectedCount={1} onEdit={onEdit} onMove={() => {}} />
  const { unmount } = render(draw(widget))
  const show = within(screen.getByRole("radiogroup", { name: "Show" }))
  expect(show.getByRole("radio", { name: "Both" })).toHaveAttribute("aria-checked", "true")
  fireEvent.click(show.getByRole("radio", { name: "Icon" }))
  const saved = onEdit.mock.calls[0]![0]
  expect(saved.settings).toEqual({ ...widget.settings, show: "icon" })
  unmount()
  render(draw(saved))
  const reloadedShow = within(screen.getByRole("radiogroup", { name: "Show" }))
  expect(reloadedShow.getByRole("radio", { name: "Icon" })).toHaveAttribute("aria-checked", "true")
  fireEvent.click(reloadedShow.getByRole("radio", { name: "Label" }))
  expect(onEdit.mock.lastCall?.[0].settings).toEqual({ ...widget.settings, show: "label" })
})

it("puts Size first and notes read-only control only when the integration blocks it", () => {
  const draw = (allowDeviceControl: boolean) => <WidgetInspector widget={widget} page={page}
    placement={placement} profile={referenceProfile} resources={[{ ...resources[0]!, allowDeviceControl }]}
    entry={{ id: widget.definitionId, key: manifest.key, title: manifest.title, manifest }}
    selectedCount={1} onEdit={() => {}} onMove={() => {}} />
  const { rerender, container } = render(draw(true))
  const text = container.textContent ?? ""
  expect(text.indexOf("Size")).toBeLessThan(text.indexOf("Resource"))
  expect(text.indexOf("Resource")).toBeLessThan(text.indexOf("Widget label"))
  expect(text.indexOf("Widget label")).toBeLessThan(text.indexOf("Settings"))
  expect(screen.queryByText(/Read-only/)).not.toBeInTheDocument()
  expect(screen.queryByText("Move to page")).not.toBeInTheDocument()
  rerender(draw(false))
  expect(screen.getByText("Read-only. The integration doesn’t allow control.")).toBeInTheDocument()
})

it("offers a Background switch under Size for a widget that can drop its background, and not in Settings", () => {
  const clock = builtin("haku.big-date")
  const instance = { id: "clock", definitionId: "clock-definition", settings: { background: true }, bindings: {} }
  const onEdit = vi.fn<(next: DraftWidget) => void>()
  const draw = (next: DraftWidget) => <WidgetInspector widget={next} page={{ ...page, widgets: [next] }}
    placement={{ instanceId: next.id, col: 0, row: 0, cols: 2, rows: 2 }} profile={referenceProfile} resources={[]}
    entry={{ id: next.definitionId, key: clock.key, title: clock.title, manifest: clock }}
    selectedCount={1} onEdit={onEdit} onMove={() => {}} />
  const { rerender } = render(draw(instance))
  const toggle = screen.getByRole("switch", { name: "Background" })
  expect(toggle).toHaveAttribute("aria-checked", "true")
  const text = document.body.textContent ?? ""
  expect(text.indexOf("Size")).toBeLessThan(text.indexOf("Background"))
  // Big date has no other settings (its Name is the Widget label), so there is no Settings section for the switch to sit in.
  expect(text).not.toContain("Settings")
  fireEvent.click(toggle)
  expect(onEdit.mock.lastCall?.[0].settings).toEqual({ background: false })
  rerender(draw({ ...instance, settings: { background: false } }))
  expect(screen.getByRole("switch", { name: "Background" })).toHaveAttribute("aria-checked", "false")
})

it("offers a clock's own Clock setting as Household, 24-hour or 12-hour (ADR-040, HAK-354)", () => {
  const clock = builtin("haku.stacked")
  const instance = { id: "clock", definitionId: "clock-definition", settings: { label: "Kitchen clock", hourCycle: "auto", background: true }, bindings: {} }
  const onEdit = vi.fn<(next: DraftWidget) => void>()
  render(<WidgetInspector widget={instance} page={{ ...page, widgets: [instance] }}
    placement={{ instanceId: instance.id, col: 0, row: 0, cols: 2, rows: 2 }} profile={referenceProfile} resources={[]}
    entry={{ id: instance.definitionId, key: clock.key, title: clock.title, manifest: clock }}
    selectedCount={1} onEdit={onEdit} onMove={() => {}} />)
  expect(screen.getByRole("heading", { name: "Kitchen clock" })).toBeInTheDocument()
  const group = screen.getByRole("radiogroup", { name: "Clock" })
  expect(group.textContent).toBe("Household24-hour12-hour")
  fireEvent.click(screen.getByRole("radio", { name: "12-hour" }))
  expect(onEdit.mock.lastCall?.[0].settings.hourCycle).toBe("h12")
})

it("offers Up Next's Days and caps Text's body at its declared length (HAK-354)", () => {
  const show = (key: string, settings: Record<string, unknown>) => {
    const entry = builtin(key)
    const instance = { id: key, definitionId: key + "-definition", settings, bindings: {} }
    return render(<WidgetInspector widget={instance as DraftWidget} page={{ ...page, widgets: [instance as DraftWidget] }}
      placement={{ instanceId: instance.id, col: 0, row: 0, cols: 4, rows: 4 }} profile={referenceProfile} resources={[]}
      entry={{ id: instance.definitionId, key: entry.key, title: entry.title, manifest: entry }}
      selectedCount={1} onEdit={() => {}} onMove={() => {}} />)
  }
  const upNext = show("haku.up-next", { label: "Up Next", days: 0 })
  expect(screen.getByRole("heading", { name: "Up Next" })).toBeInTheDocument()
  expect(screen.getByText("Days")).toBeInTheDocument()
  upNext.unmount()
  show("haku.text", { label: "Text", title: "Note", body: "Hi" })
  expect(screen.getByRole("textbox", { name: "Body" })).toHaveAttribute("maxLength", "512")
})

it("shows no Background switch for a widget that keeps its background", () => {
  render(<WidgetInspector widget={widget} page={page} placement={placement} profile={referenceProfile} resources={resources}
    entry={{ id: widget.definitionId, key: manifest.key, title: manifest.title, manifest }}
    selectedCount={1} onEdit={() => {}} onMove={() => {}} />)
  expect(screen.queryByRole("switch", { name: "Background" })).not.toBeInTheDocument()
})

it("draws v2's Options and Icons sections from the bound resource's modes (HAK-352)", () => {
  const onEdit = vi.fn<(next: DraftWidget) => void>()
  render(<WidgetInspector widget={widget} page={page} placement={placement} profile={referenceProfile} resources={resources}
    entry={{ id: widget.definitionId, key: manifest.key, title: manifest.title, manifest }}
    selectedCount={1} onEdit={onEdit} onMove={() => {}} />)
  const options = within(screen.getByRole("group", { name: "Options" }))
  expect(options.getByText("Following the device")).toBeInTheDocument()
  expect(options.getByText("11 of 16")).toBeInTheDocument()
  expect(options.getByText("Drag here to hide")).toBeInTheDocument()
  // Hiding an option saves the Owner's list: the rest, in the device's order.
  fireEvent.click(options.getAllByRole("button", { name: /Hide Mode 1\b/ })[0]!)
  expect(onEdit.mock.lastCall?.[0].settings.options).toEqual(Array.from({ length: 10 }, (_, index) => `Mode ${index + 2}`))
  expect(screen.getByRole("group", { name: "Icons" })).toBeInTheDocument()
})

it("shows a range as one size choice with Columns and Rows inside it (doc 36)", () => {
  const ranged = { ...manifest, layouts: [manifest.layouts.find(layout => layout.footprint === "2x2")!,
    { ...manifest.layouts.find(layout => layout.footprint === "4x2")!, footprint: "3x2..6x3" }] }
  const onMove = vi.fn()
  const draw = (cols: number, rows: number) => <WidgetInspector widget={widget} page={page}
    placement={{ ...placement, cols, rows }} profile={referenceProfile} resources={resources}
    entry={{ id: widget.definitionId, key: manifest.key, title: manifest.title, manifest: ranged }}
    selectedCount={1} onEdit={() => {}} onMove={onMove} />
  const { rerender } = render(draw(2, 2))
  expect(within(screen.getByRole("radiogroup", { name: "Size" })).getAllByRole("radio").map(item => item.textContent)).toEqual(["2×2", "3–6×2–3"])
  expect(screen.queryByText("Columns")).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole("radio", { name: "3–6×2–3" }))
  expect(onMove).toHaveBeenLastCalledWith({ pageId: page.id, placement: { ...placement, cols: 3, rows: 2 } })
  rerender(draw(5, 2))
  expect(screen.getByRole("radio", { name: "3–6×2–3" })).toBeChecked()
  fireEvent.click(within(screen.getByText("Rows").closest("[data-slot=field]")!).getByRole("button", { name: /increase/i }))
  expect(onMove).toHaveBeenLastCalledWith({ pageId: page.id, placement: { ...placement, cols: 5, rows: 3 } })
})

it("shows each size of a list as its own choice (HAK-814)", () => {
  const listed = { ...manifest, layouts: [manifest.layouts.find(layout => layout.footprint === "2x2")!,
    { ...manifest.layouts.find(layout => layout.footprint === "4x2")!, footprint: "4x2, 6x3, 8x3" }] }
  const onMove = vi.fn()
  render(<WidgetInspector widget={widget} page={page} placement={{ ...placement, cols: 6, rows: 3 }} profile={referenceProfile} resources={resources}
    entry={{ id: widget.definitionId, key: manifest.key, title: manifest.title, manifest: listed }}
    selectedCount={1} onEdit={() => {}} onMove={onMove} />)
  expect(within(screen.getByRole("radiogroup", { name: "Size" })).getAllByRole("radio").map(item => item.textContent)).toEqual(["2×2", "4×2", "6×3", "8×3"])
  expect(screen.getByRole("radio", { name: "6×3" })).toBeChecked()
  expect(screen.queryByText("Columns")).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole("radio", { name: "8×3" }))
  expect(onMove).toHaveBeenLastCalledWith({ pageId: page.id, placement: { ...placement, cols: 8, rows: 3 } })
})

it("keeps the resource when Escape is pressed in its closed picker", () => {
  const onEdit = vi.fn()
  render(<WidgetInspector widget={widget} page={page} placement={placement} profile={referenceProfile} resources={resources}
    entry={{ id: widget.definitionId, key: manifest.key, title: manifest.title, manifest }}
    selectedCount={1} onEdit={onEdit} onMove={() => {}} />)
  const picker = screen.getByRole("combobox", { name: "Resource" })
  picker.focus()
  fireEvent.keyDown(picker, { key: "Escape" })
  expect(onEdit).not.toHaveBeenCalled()
  expect(picker).toHaveValue("Fan")
})
