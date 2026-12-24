// The widgets about Haku itself (HAK-607) have one source each, so a new one starts bound to it.
import { expect, it } from "vitest"
import { newWidget, withHakuResources } from "./catalog"
import { sampleCatalog } from "./sample"
import type { BindableLight } from "./widget-inspector"
import { categoryOf } from "./widget-picker"

const entry = (key: string) => [...sampleCatalog.values()].find(item => item.manifest.key === key)!
const resource = (id: string, capability: string, availability: BindableLight["availability"] = "ready"): BindableLight =>
  ({ id, label: capability, availability, allowDeviceControl: false, capabilities: [capability] })
const resources = [resource("lamp", "control.power.v1"), resource("status", "haku.status.v1"), resource("displays", "haku.displays.v1", "stale")]

it("binds a new Haku widget to its only source", () => {
  expect(withHakuResources(newWidget(entry("haku.server-status")), entry("haku.server-status"), resources).bindings).toEqual({ status: "status" })
  expect(withHakuResources(newWidget(entry("haku.displays")), entry("haku.displays"), resources).bindings).toEqual({ health: "displays" })
})

it("leaves other widgets, and one whose source hasn't loaded, to be set up", () => {
  expect(withHakuResources(newWidget(entry("haku.switch")), entry("haku.switch"), resources).bindings).toEqual({ control: null })
  expect(withHakuResources(newWidget(entry("haku.updates")), entry("haku.updates"), resources).bindings).toEqual({ updates: null })
})

it("lists them under Haku, and the sensor Status under Sensors", () => {
  expect(["haku.server-status", "haku.integrations", "haku.displays", "haku.updates"].map(key => categoryOf(entry(key)))).toEqual(Array(4).fill("haku"))
  expect(categoryOf(entry("haku.status"))).toBe("sensors")
})
