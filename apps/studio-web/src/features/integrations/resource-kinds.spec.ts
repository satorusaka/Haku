import { expect, it } from "vitest"
import type { IntegrationResource } from "@/api/client"
import { countKinds, kindOf, kindsOf, kindSummary } from "./resource-kinds"

const resource = (id: string, capabilities: string[], extra: Partial<IntegrationResource> = {}) =>
  ({ id, label: id, capabilities, availability: "ready", ...extra }) as IntegrationResource

it("names a resource by what it is, not by every control it has", () => {
  expect(kindOf(["control.power.v1", "light.power.v1"]).label).toBe("Lights")
  expect(kindOf(["control.power.v1"]).label).toBe("Switches and controls")
  expect(kindOf(["haku.immich.library.v1"]).label).toBe("Library")
  expect(kindOf(["tasks.list.v1"]).label).toBe("To-do lists")
  expect(kindOf([]).label).toBe("Other")
})

it("counts a device's parts with their device and leaves out retired resources", () => {
  const kinds = countKinds([
    resource("part", ["control.mode.v1"], { partOf: "ac" }), resource("ac", ["climate.control.v1"]),
    resource("lamp", ["light.power.v1"]), resource("gone", ["sensor.number.v1"], { availability: "retired" }),
  ])
  expect(kinds.map(({ label, count }) => [label, count])).toEqual([["Lights", 1], ["Climate", 2]])
})

it("sums up many kinds in a few words", () => {
  expect(kindSummary(kindsOf(["weather.forecast.v1", "sensor.number.v1", "light.power.v1", "fan.control.v1"]))).toBe("Lights, fans, sensors +1")
})
