import { describe, expect, it } from "vitest"
import { setPageZoom } from "@haku/contracts"
import { orderedPages } from "@/features/displays/page-order"
import { arrangeUnplaced, nextPageName } from "./arrange"
import { editorSample } from "./sample"
import { findPlacement, findWidget, moveWidgets, placementIssue, type Footprint } from "./placement"
import type { DraftWidget, EditorDraft } from "./model"

const two = { cols: 2, rows: 2 }
let counter = 0
const newPage = (configuration: EditorDraft["configuration"]) => ({ id: `new-${++counter}`, name: nextPageName(configuration) })
const size = (sizes: Record<string, Footprint> = {}) => (widget: DraftWidget) => sizes[widget.id] ?? two

/** Adds `count` widgets to `pageId` that are unplaced in both orientations. */
function withUnplaced(draft: EditorDraft, pageId: string, count: number, prefix = "u") {
  const page = draft.configuration.pages.find(item => item.id === pageId)!
  const template = draft.configuration.pages[0]!.widgets[0]!
  const ids = Array.from({ length: count }, (_, index) => `${prefix}${index}`)
  page.widgets.push(...ids.map(id => ({ ...structuredClone(template), id })))
  return ids
}

const placedIn = (draft: EditorDraft, id: string, orientation: "landscape" | "portrait" = "landscape") => {
  const found = findWidget(draft.configuration, id)!
  return { page: found.page.id, placement: findPlacement(found.page, orientation, id) }
}

describe("auto arrange", () => {
  it("fills a widget's own page first, without moving what's placed", () => {
    const draft = editorSample()
    const [id] = withUnplaced(draft, "lights", 1)
    const before = structuredClone(draft.configuration.pages.map(page => page.layouts.landscape!.placements))
    const { draft: next, placed, addedPages, left } = arrangeUnplaced(draft, "landscape", size(), newPage)
    expect({ placed, addedPages, left }).toEqual({ placed: 1, addedPages: [], left: [] })
    expect(placedIn(next, id!)).toMatchObject({ page: "lights", placement: { col: 4, row: 0, cols: 2, rows: 2 } })
    next.configuration.pages.forEach((page, index) => expect(page.layouts.landscape!.placements).toEqual(expect.arrayContaining(before[index]!)))
  })

  it("spills onto later pages, then adds pages named Page N", () => {
    const draft = editorSample()
    // The 10 × 6 landscape grid takes 15 2×2s. Home has 3 placed, so 12 fit there, 14 on Lights, 14 on Climate.
    const ids = withUnplaced(draft, "home", 12 + 13 + 15 + 3)
    const { draft: next, placed, addedPages, left } = arrangeUnplaced(draft, "landscape", size(), newPage)
    expect(left).toEqual([])
    expect(placed).toBe(ids.length)
    expect(addedPages).toHaveLength(1)
    const pages = orderedPages(next.configuration)
    expect(pages.map(page => page.name)).toEqual(["Home", "Lights", "Climate", "Page 4"])
    expect(ids.map(id => placedIn(next, id).page).filter(page => page === "home")).toHaveLength(12)
    expect(ids.every(id => placedIn(next, id).placement)).toBe(true)
    // Every page is valid: nothing overlaps or leaves its grid.
    for (const page of next.configuration.pages) {
      const moves = page.layouts.landscape!.placements.map(placement => ({ id: placement.instanceId, target: { pageId: page.id, placement } }))
      expect(placementIssue(next.configuration, "landscape", moves)).toBeUndefined()
    }
  })

  it("gives a widget that moves page a spot in the other orientation", () => {
    const draft = editorSample()
    const ids = withUnplaced(draft, "home", 12 + 13 + 15 + 1)
    const { draft: next, addedPages } = arrangeUnplaced(draft, "landscape", size(), newPage)
    const moved = ids.find(id => placedIn(next, id).page === addedPages[0])!
    expect(placedIn(next, moved, "portrait").placement).toMatchObject({ cols: 2, rows: 2 })
    expect(next.parking.some(item => item.instanceId === moved)).toBe(false)
  })

  it("never shrinks a widget, and puts the largest first", () => {
    const draft = editorSample()
    const [small, big] = withUnplaced(draft, "climate", 2)
    const sizes = { [small!]: { cols: 1, rows: 1 }, [big!]: { cols: 9, rows: 6 } }
    const { draft: next } = arrangeUnplaced(draft, "landscape", size(sizes), newPage)
    // 9×6 doesn't fit beside the placed 2×2, so it gets a new page; the 1×1 stays home.
    expect(placedIn(next, big!)).toMatchObject({ placement: { cols: 9, rows: 6 } })
    expect(placedIn(next, big!).page).toMatch(/^new-/)
    expect(placedIn(next, small!)).toMatchObject({ page: "climate", placement: { cols: 1, rows: 1 } })
  })

  it("keeps a widget placed in the other orientation on its own page", () => {
    let draft = editorSample()
    const id = draft.configuration.pages[0]!.widgets[0]!.id
    draft = moveWidgets(draft, "landscape", [{ id, target: { parking: { x: 0, y: 900 } } }])
    // A full-page size can't fit beside Home's other widgets.
    const filled = arrangeUnplaced(draft, "landscape", size({ [id]: { cols: 10, rows: 6 } }), newPage)
    expect(filled.left).toEqual([{ id, reason: "ownPageFull" }])
    expect(placedIn(filled.draft, id)).toMatchObject({ page: "home", placement: undefined })
    expect(placedIn(filled.draft, id, "portrait").placement).toBeDefined()
  })

  it("uses a page's own grid when it sets its own zoom", () => {
    const sample = editorSample()
    const draft = { ...sample, configuration: setPageZoom(sample.configuration, "lights", 200).configuration }
    const [id] = withUnplaced(draft, "lights", 1)
    const { draft: next } = arrangeUnplaced(draft, "landscape", size({ [id!]: { cols: 4, rows: 2 } }), newPage)
    // Lights at 200% is 5 × 3 with two 2×2s placed, so a 4×2 has to go to the next page.
    expect(placedIn(next, id!).page).toBe("climate")
  })

  it("reports widgets too big for any page and stops at the page limit", () => {
    const draft = editorSample()
    const [huge] = withUnplaced(draft, "home", 1, "huge")
    const tooBig = arrangeUnplaced(draft, "landscape", size({ [huge!]: { cols: 11, rows: 2 } }), newPage)
    expect(tooBig.left).toEqual([{ id: huge, reason: "tooBig" }])
    expect(tooBig.draft.configuration.pages).toHaveLength(3)

    const full = editorSample()
    const fullPage = { cols: 10, rows: 6 }
    const ids = withUnplaced(full, "home", 31, "p")
    const result = arrangeUnplaced(full, "landscape", () => fullPage, newPage)
    expect(result.draft.configuration.pages).toHaveLength(32)
    expect(result.placed).toBe(29)
    expect(result.left).toEqual(ids.slice(29).map(id => ({ id, reason: "pageLimit" })))
  })

  it("does nothing when nothing is unplaced", () => {
    const draft = editorSample()
    expect(arrangeUnplaced(draft, "landscape", size(), newPage)).toEqual({ draft, placed: 0, addedPages: [], left: [] })
  })

  it("names new pages after the ones in use", () => {
    const { configuration } = editorSample()
    expect(nextPageName(configuration)).toBe("Page 4")
    expect(nextPageName({ ...configuration, pages: [...configuration.pages, { ...configuration.pages[0]!, name: "Page 5" }] })).toBe("Page 6")
  })
})
