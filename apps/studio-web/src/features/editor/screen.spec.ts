import { describe, expect, it } from "vitest"
import { generateGrid, referenceProfile, switchedProfile, withProfile, type V1Configuration } from "@haku/contracts"
import { addOrientation, changeScreen, firstScreen, needsScreen, orientScreen, placementsIn, presetFor, recalibration, removeOrientation, unplacedSummary } from "./screen"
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
    expect(change.leftOut).toEqual([])
    expect(unplacedSummary(change.leftOut)).toBeNull()
  })

  it("moves placements with the grid, keeping their footprint, and unplaces only widgets with no room", () => {
    const change = changeScreen(configuration(), { widthCssPx: 800, heightCssPx: 480 }, 150)!
    const page = change.configuration.pages[0]!
    expect(change.grids.landscape).toMatchObject({ cols: 7, rows: 4 })
    // The widget in the bottom-right corner stays in the corner of the smaller grid.
    expect(page.layouts.landscape!.placements).toEqual([
      { instanceId: ids[0], col: 0, row: 0, cols: 2, rows: 2 },
      { instanceId: ids[1], col: 5, row: 2, cols: 2, rows: 2 },
    ])
    const portrait = change.grids.portrait!
    expect(page.layouts.portrait!.placements).toEqual([{ instanceId: ids[0], col: portrait.cols - 2, row: portrait.rows - 2, cols: 2, rows: 2 }])
    expect(page.widgets).toHaveLength(2)
    expect(change.leftOut).toEqual([])
    expect(unplacedSummary(change.leftOut)).toBeNull()
    // A grid too small for a footprint leaves that widget unplaced.
    const tiny = { ...configuration(), pages: [{ ...configuration().pages[0]!, layouts: { landscape: { type: "grid" as const, placements: [
      { instanceId: ids[0]!, col: 0, row: 0, cols: 2, rows: 2 }, { instanceId: ids[1]!, col: 0, row: 2, cols: 10, rows: 2 },
    ] } } }] }
    const squeezed = changeScreen(tiny, { widthCssPx: 800, heightCssPx: 480 }, 150)!
    expect(squeezed.leftOut).toEqual([{ instanceId: ids[1], orientation: "landscape", cols: 10, rows: 2 }])
    expect(unplacedSummary(squeezed.leftOut)).toBe("1 widget no longer fits")
  })

  it("recognises a draft the display recalibrated, and nothing else", () => {
    const base = configuration()
    const grid = changeScreen(base, { widthCssPx: 1024, heightCssPx: 600 }, 100)!.grids.landscape!
    const next = withProfile(base, "landscape", grid).configuration
    const same = (a: V1Configuration, b: V1Configuration) => JSON.stringify(a) === JSON.stringify(b)
    expect(recalibration(base, next, same)).toMatchObject({ orientation: "landscape", profile: grid, unplaced: 0 })
    expect(recalibration(base, { ...next, homePageId: null }, same)).toBeNull()
    expect(recalibration(base, base, same)).toBeNull()
    // A display that switched to its other shape, with the same move for unsaved edits.
    const landscapeOnly = removeOrientation(base, "portrait")!
    const portrait = generateGrid({ widthCssPx: 600, heightCssPx: 1024 })!
    const switched = switchedProfile(landscapeOnly, "portrait", portrait).configuration
    const found = recalibration(landscapeOnly, switched, same)!
    expect(found).toMatchObject({ orientation: "portrait", profile: portrait })
    expect(Object.keys(found.refit(landscapeOnly).configuration.profiles)).toEqual(["portrait"])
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

describe("a display's layouts", () => {
  it("removes a layout with its placements, and the other becomes the default", () => {
    const before = configuration()
    expect(placementsIn(before, "landscape")).toBe(2)
    const next = removeOrientation(before, "landscape")!
    expect(next.defaultOrientation).toBe("portrait")
    expect(Object.keys(next.profiles)).toEqual(["portrait"])
    expect(Object.keys(next.pages[0]!.layouts)).toEqual(["portrait"])
    expect(next.pages[0]!.widgets).toHaveLength(2)
    expect(removeOrientation(next, "portrait")).toBeNull()
  })

  it("adds the other layout from the display's screen turned, started from the one it has", () => {
    const portraitOnly = removeOrientation(configuration(), "landscape")!
    const next = addOrientation(portraitOnly, "landscape")!.configuration
    expect(next.defaultOrientation).toBe("portrait")
    expect(next.profiles.landscape).toMatchObject({ widthCssPx: 800, heightCssPx: 480 })
    expect(next.pages[0]!.layouts.landscape!.placements.map(item => item.instanceId))
      .toEqual(portraitOnly.pages[0]!.layouts.portrait!.placements.map(item => item.instanceId))
    expect(addOrientation(next, "landscape")).toBeNull()
  })
})
