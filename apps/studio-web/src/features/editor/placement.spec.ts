import { describe, expect, it } from "vitest"
import { gridRect, setPageZoom } from "@haku/contracts"
import { editorSample } from "./sample"
import { findPlacement, findWidget, insertWidget, moveWidgets, parkedFootprint, parkingSpots, placementIssue } from "./placement"

describe("editor placement", () => {
  it("places on a page's own grid when it sets its own zoom", () => {
    const draft = editorSample()
    // Lights at 200% has a 5 × 3 grid on the 800 × 480 screen.
    const zoomed = { ...draft, configuration: setPageZoom(draft.configuration, "lights", 200).configuration }
    const widget = draft.configuration.pages[0]!.widgets[0]!
    const at = (col: number) => [{ id: widget.id, target: { pageId: "lights", placement: { instanceId: widget.id, col, row: 0, cols: 2, rows: 2 } } }]
    expect(placementIssue(zoomed.configuration, "landscape", at(4))).toBe("Outside the page")
    expect(placementIssue(draft.configuration, "landscape", at(4)), "the display grid is 10 wide").toBeUndefined()
    const added = insertWidget(zoomed, "lights", { ...widget, id: "00000000-0000-4000-8000-0000000000c1" }, [{ cols: 2, rows: 2 }])
    const placed = findPlacement(added.configuration.pages.find(page => page.id === "lights")!, "landscape", "00000000-0000-4000-8000-0000000000c1")
    if (placed) expect(placed.col + placed.cols).toBeLessThanOrEqual(5)
  })

  it("moves the same instance to the destination in both orientations", () => {
    const draft = editorSample()
    const widget = draft.configuration.pages[0]!.widgets[0]!
    const next = moveWidgets(draft, "landscape", [{
      id: widget.id, target: { pageId: "lights", placement: { instanceId: widget.id, col: 4, row: 0, cols: 2, rows: 2 } },
    }])
    const moved = findWidget(next.configuration, widget.id)!
    expect(moved.widget).toEqual(widget)
    expect(moved.page.id).toBe("lights")
    expect(findPlacement(moved.page, "portrait", widget.id)?.col).toBe(4)
    expect(findWidget(draft.configuration, widget.id)?.page.id).toBe("home")
  })

  it("rejects the entire group when any target overlaps", () => {
    const draft = editorSample()
    const [a, b] = draft.configuration.pages[0]!.widgets
    const moves = [a!, b!].map((widget, index) => ({
      id: widget.id, target: { pageId: "lights", placement: { instanceId: widget.id, col: 4 - index * 2, row: 0, cols: 2, rows: 2 } },
    }))
    expect(placementIssue(draft.configuration, "landscape", moves)).toBe("Overlaps Pendant")
    expect(moveWidgets(draft, "landscape", moves)).toBe(draft)
  })

  it("parking a widget leaves the other orientation in place", () => {
    const draft = editorSample()
    const page = draft.configuration.pages[0]!
    const { id } = page.widgets[0]!
    const next = moveWidgets(draft, "landscape", [{ id, target: { parking: { x: 10, y: 600 } } }])
    const { page: updated } = findWidget(next.configuration, id)!
    expect(findPlacement(updated, "landscape", id)).toBeUndefined()
    expect(findPlacement(updated, "portrait", id)).toEqual(findPlacement(page, "portrait", id))
    const { cols, rows } = findPlacement(page, "landscape", id)!
    expect(next.parking).toEqual([{ instanceId: id, orientation: "landscape", x: 10, y: 600, cols, rows }])
  })

  it("an unplaced widget keeps its size while parked and when moved again", () => {
    const draft = editorSample()
    const { id } = draft.configuration.pages[0]!.widgets[0]!
    const parked = moveWidgets(draft, "landscape", [{ id, target: { parking: { x: 10, y: 600 } } }])
    const { cols, rows } = parked.parking[0]!
    const moved = moveWidgets(parked, "landscape", [{ id, target: { parking: { x: 200, y: 700 } } }])
    expect(moved.parking).toEqual([{ instanceId: id, orientation: "landscape", x: 200, y: 700, cols, rows }])
    expect(parkedFootprint(moved.parking, "landscape", id, [{ cols: 1, rows: 1 }, { cols: cols!, rows: rows! }])).toEqual({ cols, rows })
    expect(parkedFootprint(moved.parking, "landscape", id, [{ cols: 1, rows: 1 }]), "a size the widget no longer offers").toBeUndefined()
  })

  it("places a duplicate with its original's size in each orientation", () => {
    const draft = editorSample()
    const copy = { ...draft.configuration.pages[0]!.widgets[0]!, id: "copy" }
    const next = insertWidget(draft, "lights", copy, [{ cols: 2, rows: 2 }], { landscape: { cols: 4, rows: 2 }, portrait: { cols: 2, rows: 4 } })
    const page = findWidget(next.configuration, "copy")!.page
    expect(findPlacement(page, "landscape", "copy")).toMatchObject({ cols: 4, rows: 2 })
    expect(findPlacement(page, "portrait", "copy")).toMatchObject({ cols: 2, rows: 4 })
  })

  it("resizes an unplaced widget where it sits", () => {
    const draft = editorSample()
    const { id } = draft.configuration.pages[0]!.widgets[0]!
    const parked = moveWidgets(draft, "landscape", [{ id, target: { parking: { x: 10, y: 600 } } }])
    const resized = moveWidgets(parked, "landscape", [{ id, target: { parking: { x: 10, y: 600 }, size: { cols: 4, rows: 2 } } }])
    expect(resized.parking).toEqual([{ instanceId: id, orientation: "landscape", x: 10, y: 600, cols: 4, rows: 2 }])
  })

  it("never shrinks a new widget to fit: with no room it goes to Unplaced at its size", () => {
    let draft = editorSample()
    const profile = draft.configuration.profiles.landscape!
    // Fill the page so a 4×4 can't fit anywhere while a 1×1 still could.
    const page = draft.configuration.pages.find(item => item.id === "lights")!
    page.widgets = []
    page.layouts = { landscape: { type: "grid", placements: [] } }
    const filler = { ...draft.configuration.pages[0]!.widgets[0]!, id: "filler" }
    draft = insertWidget(draft, "lights", filler, [{ cols: profile.cols, rows: profile.rows - 1 }])
    expect(findPlacement(findWidget(draft.configuration, "filler")!.page, "landscape", "filler")).toBeDefined()
    const big = { ...filler, id: "big" }
    const next = insertWidget(draft, "lights", big, [{ cols: 4, rows: 4 }, { cols: 1, rows: 1 }])
    const placed = findWidget(next.configuration, "big")!
    expect(findPlacement(placed.page, "landscape", "big")).toBeUndefined()
    const parked = next.parking.find(item => item.instanceId === "big" && item.orientation === "landscape")!
    expect(parked).toMatchObject({ cols: 4, rows: 4 })
    // A second one parked in the same add goes beside the first, not on top of it.
    const after = insertWidget(next, "lights", { ...filler, id: "big2" }, [{ cols: 4, rows: 4 }])
    const second = after.parking.find(item => item.instanceId === "big2" && item.orientation === "landscape")!
    const width = gridRect(profile, { col: 0, row: 0, cols: 4, rows: 4 }).width
    expect(second.x! >= parked.x! + width || second.y! > parked.y!).toBe(true)
  })

  it("packs unplaced widgets in rows under their page, each as wide as its widget", () => {
    const { configuration } = editorSample()
    const profile = configuration.profiles.landscape!
    const sizes = Array.from({ length: 12 }, () => ({ cols: 2, rows: 2 }))
    const spots = parkingSpots(configuration, configuration.pages[0]!.id, "landscape", sizes)
    expect(spots[0]!.y).toBeGreaterThan(profile.heightCssPx)
    expect(new Set(spots.map(spot => spot.y)).size, "wraps into a few rows, not one row per widget").toBeLessThan(sizes.length / 2)
    expect(spots[1]!.x - spots[0]!.x, "no overlap").toBeGreaterThan(0)
    expect(Math.max(...spots.map(spot => spot.x)) - spots[0]!.x).toBeLessThan(profile.widthCssPx)
  })
})
