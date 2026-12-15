// Studio suggests a cover widget by the cover's device class (ADR-033 amendment, covers).
import { describe, expect, it } from "vitest"
import { coverSuggestion, suggestedCoverWidget } from "./cover-suggestion"

const report = (deviceClass: string | null, position = true) => ({
  "cover.position.v1": { state: "closed", position: null, deviceClass, supports: { open: true, close: true, stop: true, position } },
})
const cover = (values?: Record<string, unknown>, icon?: string) => ({ icon, values, capabilities: ["cover.position.v1", "control.level.v1"] })

describe("suggestedCoverWidget", () => {
  it("suggests Garage door for garage doors, gates and doors", () => {
    for (const deviceClass of ["garage", "gate", "door"]) expect(suggestedCoverWidget(cover(report(deviceClass)))).toBe("haku.garage")
  })
  it("suggests Blind for blinds, shades, curtains and shutters with a position", () => {
    for (const deviceClass of ["blind", "shade", "curtain", "shutter"]) expect(suggestedCoverWidget(cover(report(deviceClass)))).toBe("haku.blind")
    expect(suggestedCoverWidget(cover(report("blind", false))), "a blind without a position gets the arrows").toBe("haku.cover")
  })
  it("suggests Cover otherwise, and reads the icon before values arrive", () => {
    for (const deviceClass of ["awning", "window", "damper", null]) expect(suggestedCoverWidget(cover(report(deviceClass)))).toBe("haku.cover")
    expect(suggestedCoverWidget(cover(undefined, "garage_home"))).toBe("haku.garage")
    expect(suggestedCoverWidget(cover(undefined, "blinds"))).toBe("haku.cover")
  })
})

describe("coverSuggestion", () => {
  it("says so only when another cover widget suits the bound cover", () => {
    expect(coverSuggestion("haku.blind", cover(report("garage")))).toBe("The Garage door widget suits this cover best. Any cover widget works with it.")
    expect(coverSuggestion("haku.garage", cover(report("garage")))).toBeUndefined()
    expect(coverSuggestion("haku.slider", cover(report("garage")))).toBeUndefined()
    expect(coverSuggestion("haku.cover", undefined)).toBeUndefined()
  })
})
