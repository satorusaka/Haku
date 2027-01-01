import { describe, expect, it } from "vitest"
import { releaseChanges } from "./data"

const widget = (key: string, ...footprints: string[]) => ({ key, title: key, layouts: footprints.map(footprint => ({ footprint })) })

describe("what an update changes", () => {
  it("counts a size inside a range as there", () => {
    expect(releaseChanges([widget("Overview", "4x4")], [widget("Overview", "4x3..6x8")])).toEqual(["Overview adds 4×3 to 6×8"])
    expect(releaseChanges([widget("Overview", "4x3..6x8")], [widget("Overview", "4x3..6x5", "4x6..6x8")])).toEqual([])
  })
  it("lists what is left when sizes go", () => {
    expect(releaseChanges([widget("Lines", "2x2..3x8", "4x2")], [widget("Lines", "2x2", "2x4", "4x2")])).toEqual(["Lines now comes in 2×2, 2×4, 4×2"])
  })
  it("names only the sizes that differ in a list", () => {
    expect(releaseChanges([widget("Year", "4x2, 6x3")], [widget("Year", "4x2, 6x3, 8x3")])).toEqual(["Year adds 8×3"])
    expect(releaseChanges([widget("Year", "2x2", "4x2..8x4")], [widget("Year", "2x2", "4x2, 6x3")])).toEqual(["Year now comes in 2×2, 4×2, 6×3"])
  })
  it("names widgets that come and go", () => {
    expect(releaseChanges([widget("Old", "2x2")], [widget("New", "2x2")])).toEqual(["Adds New", "Removes Old"])
  })
  it("says nothing of a complication's sizes, as it has none", () => {
    const complication = (key: string) => ({ key, title: key })
    expect(releaseChanges([complication("Speed")], [complication("Speed"), complication("Active")])).toEqual(["Adds Active"])
  })
})
