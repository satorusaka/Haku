import { describe, expect, it } from "vitest"
import { referenceProfile, type V1Configuration } from "@haku/contracts"
import { editorSample } from "./sample"
import { addFullPage, addPage, copyPageInto, holdsWidgets, openingViewport, PAGE_BEZEL_SIZE, pageOrigins, pageTopInset, removePage, widgetPageFor, type EditorPage } from "./model"

describe("copying a page to another display", () => {
  it("gives the copy new ids, keeps bindings and settings, and appends it to the destination", () => {
    const source = editorSample().configuration
    const page = source.pages[0]!
    const destination: V1Configuration = {
      formatVersion: 1, defaultOrientation: "landscape", profiles: { landscape: referenceProfile },
      pages: [], pageOrder: [], homePageId: null,
    }
    let next = 0
    const { configuration, pageId } = copyPageInto(destination, page, () => `00000000-0000-4000-8000-${String(++next).padStart(12, "0")}`)
    const copy = configuration.pages.find(item => item.id === pageId)!
    expect(copy.name).toBe(`${page.name} (copy)`)
    expect(configuration.pageOrder).toEqual([pageId])
    expect(configuration.homePageId).toBe(pageId)
    expect(copy.widgets.map(widget => widget.id)).not.toContain(page.widgets[0]!.id)
    expect(copy.widgets.map(widget => widget.bindings)).toEqual(page.widgets.map(widget => widget.bindings))
    expect(copy.layouts.landscape?.placements.map(item => item.instanceId)).toEqual(copy.widgets.map(widget => widget.id))
    // The destination has no portrait profile, so the copy carries no portrait layout.
    expect(copy.layouts.portrait).toBeUndefined()
  })

  it("moves widgets outside a smaller grid to free spots at the same size", () => {
    const page = gridPage([[0, 0, 2, 2], [8, 0, 2, 2], [0, 6, 4, 2]])
    const { configuration, pageId, unplaced } = copyPageInto(destinationWith(6, 4), page, ids())
    const copy = configuration.pages.find(item => item.id === pageId)!
    expect(copy.layouts.landscape?.placements.map(({ col, row, cols, rows }) => [col, row, cols, rows]))
      .toEqual([[0, 0, 2, 2], [2, 0, 2, 2], [0, 2, 4, 2]])
    expect(unplaced).toBe(0)
  })

  it("leaves a widget unplaced when the smaller grid has no room for it", () => {
    const page = gridPage([[0, 0, 4, 4], [4, 0, 4, 4], [8, 0, 2, 2]])
    const { configuration, pageId, unplaced } = copyPageInto(destinationWith(6, 4), page, ids())
    const copy = configuration.pages.find(item => item.id === pageId)!
    expect(copy.widgets).toHaveLength(3)
    expect(copy.layouts.landscape?.placements.map(({ col, row, cols, rows }) => [col, row, cols, rows]))
      .toEqual([[0, 0, 4, 4], [4, 0, 2, 2]])
    expect(unplaced).toBe(1)
  })
})

function ids() {
  let next = 0
  return () => `00000000-0000-4000-8000-${String(++next).padStart(12, "0")}`
}

function destinationWith(cols: number, rows: number): V1Configuration {
  return { formatVersion: 1, defaultOrientation: "landscape", profiles: { landscape: { ...referenceProfile, cols, rows } },
    pages: [], pageOrder: [], homePageId: null }
}

/** A page from the sample with one widget per [col, row, cols, rows] placement, in that order. */
function gridPage(cells: [number, number, number, number][]): EditorPage {
  const sample = editorSample().configuration.pages[0]!
  const widgets = cells.map((_, index) => ({ ...sample.widgets[0]!, id: `widget-${index}` }))
  return { ...sample, widgets, layouts: { landscape: { type: "grid", placements:
    cells.map(([col, row, cols, rows], index) => ({ instanceId: `widget-${index}`, col, row, cols, rows })) } } }
}

describe("deleting a page", () => {
  it("removes the page and its widgets, moves Home on and keeps the last page", () => {
    const draft = editorSample()
    const home = draft.configuration.homePageId!
    const widget = draft.configuration.pages.find(page => page.id === home)!.widgets[0]!
    const parked = { ...draft, parking: [{ instanceId: widget.id, orientation: "landscape" as const, x: 0, y: 600 }] }
    const next = removePage(parked, home)
    expect(next.configuration.pages.some(page => page.id === home)).toBe(false)
    expect(next.configuration.pageOrder).not.toContain(home)
    expect(next.configuration.pageOrder).toContain(next.configuration.homePageId)
    expect(next.parking).toEqual([])
    let last = next
    for (const id of [...last.configuration.pageOrder]) last = removePage(last, id)
    expect(last.configuration.pages).toHaveLength(1)
  })

  it("keeps a widget that is unplaced in one orientation and placed in the other", () => {
    const draft = editorSample()
    const [doomedId, heir] = draft.configuration.pageOrder
    const doomed = draft.configuration.pages.find(page => page.id === doomedId)!
    const widget = doomed.layouts.landscape!.placements[0]!.instanceId
    expect(doomed.layouts.portrait?.placements.some(item => item.instanceId === widget)).toBe(true)
    const halfPlaced = { ...draft, configuration: { ...draft.configuration, pages: draft.configuration.pages.map(page => page.id === doomedId
      ? { ...page, layouts: { ...page.layouts, landscape: { ...page.layouts.landscape!, placements: page.layouts.landscape!.placements.slice(1) } } } : page) } }
    const next = removePage(halfPlaced, doomedId!)
    expect(next.configuration.pages.find(page => page.id === heir)!.widgets.map(item => item.id)).toContain(widget)
  })

  it("keeps the page's Unplaced widgets, where they were, on the page that takes its place", () => {
    const draft = editorSample()
    const order = draft.configuration.pageOrder
    const doomed = draft.configuration.pages.find(page => page.id === order[0])!
    const heir = order[1]!
    const loose = { ...doomed.widgets[0]!, id: "00000000-0000-4000-8000-0000000000f1" }
    const drawn = { ...doomed.widgets[0]!, id: "00000000-0000-4000-8000-0000000000f2" }
    const withLoose = { ...draft, configuration: { ...draft.configuration,
      pages: draft.configuration.pages.map(page => page.id === doomed.id ? { ...page, widgets: [...page.widgets, loose, drawn] } : page) },
      parking: [{ instanceId: loose.id, orientation: "landscape" as const, x: 40, y: 900 }] }
    expect(removePage(withLoose, doomed.id).configuration.pages.find(page => page.id === heir)!.widgets.map(widget => widget.id))
      .toContain(loose.id)
    const next = removePage(withLoose, doomed.id, [
      { instanceId: loose.id, orientation: "landscape", x: 0, y: 0 },
      { instanceId: drawn.id, orientation: "landscape", x: 300, y: 900, cols: 2, rows: 2 },
    ])
    const heirPage = next.configuration.pages.find(page => page.id === heir)!
    expect(heirPage.widgets.map(widget => widget.id)).toEqual(expect.arrayContaining([loose.id, drawn.id]))
    for (const widget of doomed.widgets) expect(heirPage.widgets.some(item => item.id === widget.id), "placed widgets go with the page").toBe(false)
    expect(next.parking).toEqual([
      { instanceId: loose.id, orientation: "landscape", x: 40, y: 900 },
      { instanceId: drawn.id, orientation: "landscape", x: 300, y: 900, cols: 2, rows: 2 },
    ])
  })
})

describe("adding pages from the page picker (doc 35)", () => {
  it("puts a new page straight after the selected one, or last", () => {
    const { configuration } = editorSample()
    const [first, second] = configuration.pageOrder
    expect(addPage(configuration, "new", "Page 9", first).pageOrder.slice(0, 3)).toEqual([first, "new", second])
    expect(addPage(configuration, "new", "Page 9").pageOrder.at(-1)).toBe("new")
    const widget = { id: "w", definitionId: "d", bindings: {}, settings: {} }
    const full = addFullPage(configuration, "clock", "Clock", widget, first)
    expect(full.pageOrder.indexOf("clock")).toBe(1)
    expect(full.pages.find(page => page.id === "clock")?.fullPage).toEqual({ instanceId: "w" })
  })
})

describe("where new widgets go", () => {
  const widget = (id: string) => ({ id, definitionId: "d", bindings: {}, settings: {} })

  it("puts them on the selected grid page, or the nearest grid page to a Full Page page", () => {
    const { configuration } = editorSample()
    const [first, second] = configuration.pageOrder
    expect(widgetPageFor(configuration, second)?.id).toBe(second)
    // A Full Page page after the first page sends widgets back to it; one at the front sends them forward.
    const after = addFullPage(configuration, "clock", "Clock", widget("a"), first)
    expect(widgetPageFor(after, "clock")?.id).toBe(first)
    const front = { ...after, pageOrder: ["clock", ...after.pageOrder.filter(id => id !== "clock")] }
    expect(widgetPageFor(front, "clock")?.id).toBe(first)
    expect(holdsWidgets(after.pages.find(page => page.id === "clock")!)).toBe(false)
  })

  it("has none when the display has only Full Page pages", () => {
    const { configuration } = editorSample()
    const only = addFullPage({ ...configuration, pages: [], pageOrder: [], homePageId: null }, "clock", "Clock", widget("a"))
    expect(widgetPageFor(only, "clock")).toBeUndefined()
  })
})

describe("where the editor opens", () => {
  const source = editorSample().configuration
  const profile = source.profiles.landscape!
  const canvas = { width: 1140, height: 844 }
  /** A page's bezel on the canvas, in screen pixels. */
  const bezelOf = (configuration: V1Configuration, screen: typeof profile, id: string, view: { x: number; y: number; zoom: number }) => {
    const origin = pageOrigins(configuration, screen).get(id)!
    const left = view.x + (origin.x - PAGE_BEZEL_SIZE) * view.zoom
    const top = view.y + (origin.y - PAGE_BEZEL_SIZE) * view.zoom
    return { left, top, right: left + (screen.widthCssPx + 2 * PAGE_BEZEL_SIZE) * view.zoom, bottom: top + (screen.heightCssPx + 2 * PAGE_BEZEL_SIZE) * view.zoom }
  }

  it("fits the whole of Home, wherever it is in the page order", () => {
    const home = source.pages[1]!.id
    const configuration = { ...source, homePageId: home }
    for (const screen of [{ ...profile, widthCssPx: 1920, heightCssPx: 1080 }, { ...profile, widthCssPx: 800, heightCssPx: 1280 }]) {
      const view = openingViewport(configuration, screen, canvas, 80)
      const box = bezelOf(configuration, screen, home, view)
      expect(view.zoom).toBeLessThan(1)
      expect((box.left + box.right) / 2).toBeCloseTo(canvas.width / 2)
      expect(box.left).toBeGreaterThan(0)
      expect(box.top).toBeGreaterThanOrEqual(pageTopInset(80) - 0.001)
      expect(box.bottom).toBeLessThanOrEqual(canvas.height - 78 + 0.001)
    }
  })

  it("never enlarges a small screen past 100%", () => {
    expect(openingViewport(source, { ...profile, widthCssPx: 480, heightCssPx: 320 }, canvas, 80).zoom).toBe(1)
  })

  it("opens on another page when asked, and copes without a Home", () => {
    const other = source.pages[1]!.id
    const box = bezelOf(source, profile, other, openingViewport(source, profile, canvas, 80, other))
    expect((box.left + box.right) / 2).toBeCloseTo(canvas.width / 2)
    expect(openingViewport({ ...source, pages: [], pageOrder: [], homePageId: null }, profile, canvas, 80).zoom).toBeGreaterThan(0)
  })
})
