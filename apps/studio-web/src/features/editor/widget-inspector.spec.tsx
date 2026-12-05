import { fireEvent, render, screen } from "@testing-library/react"
import { afterAll, beforeAll, expect, it, vi } from "vitest"
import { generateGrid, referenceProfile } from "@haku/contracts"
import builtins from "@haku/sdk/builtins"
import { WidgetInspector } from "./widget-inspector"

const manifest = builtins.mode.package
const widget = { id: "widget", definitionId: "definition", settings: { label: "Fan modes", options: ["retired", ...Array.from({ length: 11 }, (_, index) => `Mode ${11 - index}`)] }, bindings: { control: "fan" } }
const placement = { instanceId: widget.id, col: 0, row: 0, cols: 4, rows: 2 }
const page = { id: "page", name: "Home", background: null, widgets: [widget], layouts: { landscape: { type: "grid" as const, placements: [placement] } } }
const resources = [{ id: "fan", label: "Fan", availability: "ready", capabilities: ["control.mode.v1"], allowDeviceControl: true,
  values: { "control.mode.v1": { mode: "Mode 1", modes: Array.from({ length: 11 }, (_, index) => `Mode ${index + 1}`) } } }]

beforeAll(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }) })
afterAll(() => { vi.unstubAllGlobals() })

it("uses the active footprint and eligible options to describe visibility without changing saved choices", () => {
  const onEdit = vi.fn()
  const onMove = vi.fn()
  const draw = (cols: number, rows: number) => <WidgetInspector widget={widget} page={page} pages={[page]}
    placement={{ ...placement, cols, rows }} profile={referenceProfile} resources={resources}
    entry={{ id: widget.definitionId, key: manifest.key, title: manifest.title, manifest }}
    selectedCount={1} onEdit={onEdit} onMove={onMove} onPlace={() => {}} />
  const { rerender } = render(draw(4, 2))
  expect(screen.getByText("Shows 10 of 11 available options at this size.")).toBeInTheDocument()
  fireEvent.click(screen.getByRole("button", { name: "1×1" }))
  expect(onMove).toHaveBeenCalledWith({ pageId: page.id, placement: { ...placement, cols: 1, rows: 1 } })
  rerender(draw(1, 1))
  expect(screen.getByText("Shows 1 of 11 available options at this size.")).toBeInTheDocument()
  rerender(draw(4, 2))
  expect(screen.getByText("Shows 10 of 11 available options at this size.")).toBeInTheDocument()
  expect(onEdit).not.toHaveBeenCalled()
})

it("warns when calibrated touch targets are too small at the page's zoom", () => {
  const draw = (widthCssPx: number, heightCssPx: number) => <WidgetInspector widget={widget} page={page} pages={[page]}
    placement={placement} profile={generateGrid({ widthCssPx, heightCssPx }, 75)!} resources={resources}
    entry={{ id: widget.definitionId, key: manifest.key, title: manifest.title, manifest }}
    selectedCount={1} onEdit={() => {}} onMove={() => {}} onPlace={() => {}} />
  const { rerender } = render(draw(240, 320))
  expect(screen.getByText(/44 px per touch target/)).toBeInTheDocument()
  rerender(draw(800, 480))
  expect(screen.queryByText(/44 px per touch target/)).not.toBeInTheDocument()
})
