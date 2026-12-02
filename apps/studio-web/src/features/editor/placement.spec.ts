import { describe, expect, it } from "vitest"
import { editorSample } from "./sample"
import { findPlacement, findWidget, insertWidget, moveWidgets, parkedFootprint, placementIssue } from "./placement"

describe("editor placement", () => {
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

  it("an unplaced widget keeps its footprint while parked and when moved again", () => {
    const draft = editorSample()
    const { id } = draft.configuration.pages[0]!.widgets[0]!
    const parked = moveWidgets(draft, "landscape", [{ id, target: { parking: { x: 10, y: 600 } } }])
    const { cols, rows } = parked.parking[0]!
    const moved = moveWidgets(parked, "landscape", [{ id, target: { parking: { x: 200, y: 700 } } }])
    expect(moved.parking).toEqual([{ instanceId: id, orientation: "landscape", x: 200, y: 700, cols, rows }])
    expect(parkedFootprint(moved.parking, "landscape", id, [{ cols: 1, rows: 1 }, { cols: cols!, rows: rows! }])).toEqual({ cols, rows })
    expect(parkedFootprint(moved.parking, "landscape", id, [{ cols: 1, rows: 1 }]), "a size the widget no longer offers").toBeUndefined()
  })

  it("places a duplicate with its original's footprint in each orientation", () => {
    const draft = editorSample()
    const copy = { ...draft.configuration.pages[0]!.widgets[0]!, id: "copy" }
    const next = insertWidget(draft, "lights", copy, [{ cols: 2, rows: 2 }], { landscape: { cols: 4, rows: 2 }, portrait: { cols: 2, rows: 4 } })
    const page = findWidget(next.configuration, "copy")!.page
    expect(findPlacement(page, "landscape", "copy")).toMatchObject({ cols: 4, rows: 2 })
    expect(findPlacement(page, "portrait", "copy")).toMatchObject({ cols: 2, rows: 4 })
  })
})
