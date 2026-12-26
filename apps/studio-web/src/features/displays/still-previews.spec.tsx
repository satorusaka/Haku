// HAK-700: Studio's small previews and the editor's other pages stand still: no list or long title loops in them.
import { act, cleanup, render } from "@testing-library/react"
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"
import { StillWidgets, WidgetPreview } from "@haku/renderer-react/widgets"
import { builtin } from "@/features/editor/sample"

// jsdom lays nothing out: every box is 50 px and what is inside it 200 px, so everything overflows.
const running = new Set<object>()
beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const size = this.matches(".hw-marquee-track > span, .hw-list-copy") ? 200 : 50
    return { x: 0, y: 0, left: 0, top: 0, right: size, bottom: size, width: size, height: size, toJSON() {} }
  })
  Element.prototype.animate = function () {
    const animation = { startTime: 0, finished: new Promise(() => {}), cancel: () => { running.delete(animation) } }
    running.add(animation)
    return animation as unknown as Animation
  }
})
afterAll(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
beforeEach(() => running.clear())
afterEach(cleanup)

const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
const loops = () => running.size

it.each([["a scrolling list", "haku.displays", "4x4"], ["a long title", "haku.media", "4x2"]])("%s loops on its own and stands still in a still preview", async (_name, key, footprint) => {
  const tile = <WidgetPreview manifest={builtin(key)} footprint={footprint} />
  const { rerender, container } = render(<StillWidgets still={false}>{tile}</StillWidgets>)
  await settle()
  expect(loops()).toBeGreaterThan(0)
  const drawn = container.querySelector(".hw")
  rerender(<StillWidgets still>{tile}</StillWidgets>)
  await settle()
  expect(loops()).toBe(0)
  // The same tile, not a new one: selecting a page in the editor only starts and stops it.
  expect(container.querySelector(".hw")).toBe(drawn)
  rerender(<StillWidgets still={false}>{tile}</StillWidgets>)
  await settle()
  expect(loops()).toBeGreaterThan(0)
})
