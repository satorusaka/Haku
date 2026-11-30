import { describe, expect, it } from "vitest"
import { referenceProfile, type V1Configuration } from "@haku/contracts"
import { changeScreen, firstScreen, needsScreen, orientScreen, presetFor, unplacedSummary } from "./screen"
import { editorSample } from "./sample"

const widget = (id: string) => ({ id, definitionId: "00000000-0000-4000-8000-000000000001", bindings: {}, settings: {} })
const ids = ["00000000-0000-4000-8000-0000000000a1", "00000000-0000-4000-8000-0000000000a2"]

function configuration(): V1Configuration {
  return {
    formatVersion: 1, defaultOrientation: "landscape",
    profiles: { landscape: referenceProfile, portrait: { ...referenceProfile, cols: 6, rows: 10, widthCssPx: 480, heightCssPx: 800 } },
    pages: [{
      id: "00000000-0000-4000-8000-0000000000b1", name: "Home", background: null, widgets: ids.map(widget),
      layouts: {
        landscape: { type: "grid", placements: [
          { instanceId: ids[0]!, col: 0, row: 0, cols: 2, rows: 2 },
          { instanceId: ids[1]!, col: 8, row: 4, cols: 2, rows: 2 },
        ] },
        portrait: { type: "grid", placements: [{ instanceId: ids[0]!, col: 4, row: 8, cols: 2, rows: 2 }] },
      },
    }],
    pageOrder: ["00000000-0000-4000-8000-0000000000b1"], homePageId: "00000000-0000-4000-8000-0000000000b1",
  }
}

describe("changing a display's screen", () => {
  it("generates a grid per orientation, turning the screen to match", () => {
    const change = changeScreen(configuration(), { widthCssPx: 1024, heightCssPx: 600 }, 100)!
    expect(change.grids.landscape).toMatchObject({ cols: 12, rows: 7, widthCssPx: 1024, heightCssPx: 600, zoom: 100 })
    expect(change.grids.portrait).toMatchObject({ widthCssPx: 600, heightCssPx: 1024, zoom: 100 })
    expect(change.unplaced).toEqual({})
    expect(unplacedSummary(change.unplaced)).toBeNull()
  })

  it("keeps placements that still fit and moves the rest to Unplaced, leaving the widgets on the page", () => {
    const change = changeScreen(configuration(), { widthCssPx: 800, heightCssPx: 480 }, 150)!
    const page = change.configuration.pages[0]!
    expect(change.grids.landscape).toMatchObject({ cols: 7, rows: 4 })
    expect(page.layouts.landscape!.placements.map(item => item.instanceId)).toEqual([ids[0]])
    expect(page.layouts.portrait!.placements).toEqual([])
    expect(page.widgets).toHaveLength(2)
    expect(change.unplaced).toEqual({ landscape: 1, portrait: 1 })
    expect(unplacedSummary(change.unplaced)).toBe("2 placements move to Unplaced")
  })

  it("leaves a disabled orientation disabled", () => {
    const only = { ...configuration(), profiles: { landscape: referenceProfile } }
    const change = changeScreen(only, { widthCssPx: 1280, heightCssPx: 800 }, 100)!
    expect(Object.keys(change.configuration.profiles)).toEqual(["landscape"])
  })

  it("returns null when the grid would pass 40 cells", () => {
    expect(changeScreen(configuration(), { widthCssPx: 4096, heightCssPx: 2304 }, 75)).toBeNull()
  })

  it("matches presets in either orientation", () => {
    expect(presetFor({ widthCssPx: 600, heightCssPx: 1024 })).toBe("10in")
    expect(presetFor({ widthCssPx: 900, heightCssPx: 500 })).toBe("custom")
    expect(orientScreen({ widthCssPx: 800, heightCssPx: 480 }, "portrait")).toEqual({ widthCssPx: 480, heightCssPx: 800 })
  })

  it("gives a display with no screen size its first grid, oriented by its shape", () => {
    const bare = { ...editorSample().configuration, profiles: {}, pages: editorSample().configuration.pages.map(page => ({ ...page, layouts: {} })) }
    expect(needsScreen(bare)).toBe(true)
    const portrait = firstScreen(bare, { widthCssPx: 600, heightCssPx: 1024 })!
    expect(portrait.defaultOrientation).toBe("portrait")
    expect(Object.keys(portrait.profiles)).toEqual(["portrait"])
    expect(portrait.pages.every(page => page.layouts.portrait?.placements.length === 0)).toBe(true)
    expect(needsScreen(portrait)).toBe(false)
  })
})
