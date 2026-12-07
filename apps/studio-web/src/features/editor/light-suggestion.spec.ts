// Studio suggests the Light widget for lights that report light.control.v1 (ADR-033 amendment, lights).
import { describe, expect, it } from "vitest"
import { lightSuggestion } from "./light-suggestion"

const light = { capabilities: ["light.control.v1", "light.power.v1", "control.power.v1", "control.level.v1"] }

describe("lightSuggestion", () => {
  it("suggests Light when a basic control is bound to a light", () => {
    for (const key of ["haku.switch", "haku.icon-switch", "haku.slider"]) expect(lightSuggestion(key, light)).toMatch(/Light widget suits this light/)
  })
  it("says nothing for Light itself, other widgets, or devices that aren't lights", () => {
    expect(lightSuggestion("haku.lamp", light)).toBeUndefined()
    expect(lightSuggestion("haku.warmth", light)).toBeUndefined()
    expect(lightSuggestion("haku.switch", { capabilities: ["control.power.v1"] })).toBeUndefined()
    expect(lightSuggestion("haku.switch", undefined)).toBeUndefined()
  })
})
