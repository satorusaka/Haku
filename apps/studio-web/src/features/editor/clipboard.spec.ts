// Copying widgets keeps the size each has in each orientation; pasting adds copies with new ids at those sizes.
import { describe, expect, it } from "vitest"
import { copyWidgets, pasteWidgets } from "./clipboard"
import { findPlacement } from "./placement"
import { editorSample } from "./sample"

describe("copy and paste", () => {
  it("pastes copies at their copied sizes onto another page", () => {
    const draft = editorSample()
    const [from, to] = draft.configuration.pages
    const source = from!.widgets[0]!
    const copied = copyWidgets(draft, [source.id])
    expect(copied).toHaveLength(1)
    let n = 0
    const { draft: next, ids } = pasteWidgets(draft, to!.id, copied, () => [{ cols: 1, rows: 1 }], undefined, () => `00000000-0000-4000-8000-0000000009${String(++n).padStart(2, "0")}`)
    expect(ids).toEqual(["00000000-0000-4000-8000-000000000901"])
    const page = next.configuration.pages.find(item => item.id === to!.id)!
    const pasted = page.widgets.find(item => item.id === ids[0])!
    expect({ ...pasted, id: source.id }).toEqual(source)
    for (const direction of ["landscape", "portrait"] as const) {
      const original = findPlacement(from!, direction, source.id)
      const placed = findPlacement(page, direction, ids[0]!)
      if (original) expect({ cols: placed?.cols, rows: placed?.rows }).toEqual({ cols: original.cols, rows: original.rows })
    }
    expect(draft.configuration.pages.find(item => item.id === to!.id)!.widgets.some(item => item.id === ids[0]), "the draft is left as it was").toBe(false)
  })

  it("skips ids that aren't in the draft", () => {
    expect(copyWidgets(editorSample(), ["00000000-0000-4000-8000-00000000dead"])).toEqual([])
  })
})
