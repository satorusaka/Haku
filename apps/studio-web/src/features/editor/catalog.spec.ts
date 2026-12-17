import { expect, it } from "vitest"
import { sampleOnly } from "./catalog"
import { builtin } from "./sample"

it("draws a widget from its preview moment only while every input is unbound (HAK-364)", () => {
  const daily = builtin("haku.daily")
  const widget = (weather: string | null) => ({ id: "w", definitionId: "d", settings: {}, bindings: { weather } })
  expect(sampleOnly(widget(null), daily)).toBe(true)
  expect(sampleOnly(widget("00000000-0000-4000-8000-000000000001"), daily)).toBe(false)
  // A clock or date has no inputs: it always shows the real time.
  expect(sampleOnly({ id: "c", definitionId: "c", settings: {}, bindings: {} }, builtin("haku.big-date"))).toBe(false)
})
