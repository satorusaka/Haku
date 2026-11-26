import { describe, expect, it } from "vitest"
import { referenceProfile, type V1Configuration } from "@haku/contracts"
import { editorSample } from "./sample"
import { copyPageInto } from "./model"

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

  it("leaves widgets that don't fit the destination grid unplaced", () => {
    const source = editorSample().configuration
    const page = source.pages[0]!
    const small = { ...referenceProfile, cols: 4, rows: 2 }
    const destination: V1Configuration = {
      formatVersion: 1, defaultOrientation: "landscape", profiles: { landscape: small },
      pages: [], pageOrder: [], homePageId: null,
    }
    const { configuration, pageId } = copyPageInto(destination, page)
    const copy = configuration.pages.find(item => item.id === pageId)!
    expect(copy.widgets).toHaveLength(page.widgets.length)
    expect(copy.layouts.landscape?.placements).toHaveLength(2)
  })
})
