import { fireEvent, render, screen, within } from "@testing-library/react"
import { afterAll, beforeAll, expect, it, vi } from "vitest"
import { referenceProfile } from "@haku/contracts"
import type { DraftWidget } from "./model"
import { WidgetInspector } from "./widget-inspector"
import { builtin } from "./sample"

const manifest = builtin("haku.segmented-control")
const widget = { id: "widget", definitionId: "definition", settings: { label: "Fan modes", show: "both" }, bindings: { control: "fan" } }
const placement = { instanceId: widget.id, col: 0, row: 0, cols: 4, rows: 2 }
const page = { id: "page", name: "Home", background: null, widgets: [widget], layouts: { landscape: { type: "grid" as const, placements: [placement] } } }
const resources = [{ id: "fan", label: "Fan", availability: "ready", capabilities: ["control.mode.v1"], allowDeviceControl: true,
  values: { "control.mode.v1": { mode: "Mode 1", modes: Array.from({ length: 11 }, (_, index) => `Mode ${index + 1}`) } } }]

beforeAll(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }) })
afterAll(() => { vi.unstubAllGlobals() })

it("defaults to Icon and label and reloads the saved Show choice", () => {
  const onEdit = vi.fn<(next: DraftWidget) => void>()
  const draw = (instance: DraftWidget) => <WidgetInspector widget={instance} page={page}
    placement={placement} profile={referenceProfile} resources={resources}
    entry={{ id: instance.definitionId, key: manifest.key, title: manifest.title, manifest }}
    selectedCount={1} onEdit={onEdit} onMove={() => {}} />
  const { unmount } = render(draw(widget))
  const show = within(screen.getByRole("group", { name: "Show" }))
  expect(show.getByRole("button", { name: "Both" })).toHaveAttribute("aria-pressed", "true")
  fireEvent.click(show.getByRole("button", { name: "Icon" }))
  const saved = onEdit.mock.calls[0]![0]
  expect(saved.settings).toEqual({ ...widget.settings, show: "icon" })
  unmount()
  render(draw(saved))
  const reloadedShow = within(screen.getByRole("group", { name: "Show" }))
  expect(reloadedShow.getByRole("button", { name: "Icon" })).toHaveAttribute("aria-pressed", "true")
  fireEvent.click(reloadedShow.getByRole("button", { name: "Label" }))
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
  const clock = builtin("haku.stacked")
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
  // Stacked has no other settings, so there is no Settings section for the switch to sit in.
  expect(text).not.toContain("Settings")
  fireEvent.click(toggle)
  expect(onEdit.mock.lastCall?.[0].settings).toEqual({ background: false })
  rerender(draw({ ...instance, settings: { background: false } }))
  expect(screen.getByRole("switch", { name: "Background" })).toHaveAttribute("aria-checked", "false")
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
