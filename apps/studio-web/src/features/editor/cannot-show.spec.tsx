// HAK-714: in place of a widget that can't be drawn, a tile names it and says so, however the drawing failed.
import { cleanup, render, screen } from "@testing-library/react"
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest"
import type { WidgetManifest } from "@haku/contracts/widgets"
import { CannotShowTile, Widget } from "@haku/renderer-react/widgets"
import { builtin } from "./sample"

beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })
})
afterAll(() => { vi.unstubAllGlobals() })
afterEach(() => { cleanup(); vi.restoreAllMocks() })

it("names a widget the host can't draw, and draws its icon from the bundle", () => {
  const { container } = render(<CannotShowTile title="Recent requests" footprint="4x4" />)
  expect(screen.getByRole("article", { name: "Recent requests" })).toHaveTextContent("Recent requestsCan’t be shown")
  expect(container.querySelector(".hw-cannot-show-icon path")).not.toBeNull()
})

it("says when only the size is the problem, under the household's own name for the widget", () => {
  render(<Widget manifest={builtin("haku.readout")} footprint="7x7" resources={{}} settings={{ label: "Hall" }} />)
  expect(screen.getByRole("status")).toHaveTextContent("HallCan’t be shown at this size")
})

it("names a widget bound to the wrong kind of resource", () => {
  const wrong = { id: "x", label: "Lamp", capability: "light.control.v1", report: null, actions: [], availability: "ready" as const, complete: true }
  render(<Widget manifest={builtin("haku.readout")} footprint="2x2" resources={{ sensor: wrong }} />)
  expect(screen.getByRole("status")).toHaveTextContent(/^Readout\s*Can’t be shown$/)
})

it("names a widget that fails while drawing", () => {
  vi.spyOn(console, "error").mockImplementation(() => {})
  const readout = builtin("haku.readout")
  // A reference that is not a name, which nothing reads until the tile draws.
  const broken = { ...readout, layouts: [{ footprint: "2x2", root: { type: "text", text: { ref: 5 } } }] } as unknown as WidgetManifest
  const { container } = render(<Widget manifest={broken} footprint="2x2" resources={{}} />)
  expect(container.querySelector("[data-render-failed]")).toHaveTextContent("ReadoutCan’t be shown")
})
