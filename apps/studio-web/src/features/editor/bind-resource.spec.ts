// Binding a resource: settings still at their defaults follow it, the label its name and icon settings its icon.
import { describe, expect, it } from "vitest"
import builtins from "@haku/sdk/builtins"
import { v2SettingDefaults } from "@haku/contracts"
import { newWidget, type CatalogEntry } from "./catalog"
import { bindResource, type BindableLight } from "./widget-inspector"

const entry: CatalogEntry = { id: "00000000-0000-4000-8000-000000000001", key: "haku.switch", title: "Switch", manifest: builtins.switch.package }
const resource = (id: string, label: string, icon?: string): BindableLight =>
  ({ id, label, icon, availability: "ready", allowDeviceControl: true, capabilities: ["control.power.v1"] })
const lamp = resource("00000000-0000-4000-8000-00000000000a", "Desk lamp", "bulb")
const fan = resource("00000000-0000-4000-8000-00000000000b", "Ceiling fan", "fan")
const plain = resource("00000000-0000-4000-8000-00000000000c", "Kettle")
const resources = [lamp, fan, plain]
const switchDefaults = v2SettingDefaults(builtins.switch.package.settings)
const icons = new Set(["icon"])

describe("bindResource", () => {
  it("gives a new widget the resource's name and suggested icon", () => {
    const bound = bindResource(newWidget(entry), entry, resources, "control", lamp.id, icons)
    expect(bound.bindings.control).toBe(lamp.id)
    expect(bound.settings).toMatchObject({ label: "Desk lamp", icon: "bulb" })
  })

  it("follows the next resource while the icon is still the last one's", () => {
    const first = bindResource(newWidget(entry), entry, resources, "control", lamp.id, icons)
    expect(bindResource(first, entry, resources, "control", fan.id, icons).settings).toMatchObject({ label: "Ceiling fan", icon: "fan" })
    expect(bindResource(first, entry, resources, "control", plain.id, icons).settings.icon, "back to the widget's default")
      .toBe(switchDefaults.icon)
  })

  it("keeps an icon the person chose", () => {
    const first = bindResource(newWidget(entry), entry, resources, "control", lamp.id, icons)
    const chosen = { ...first, settings: { ...first.settings, icon: "coffee" } }
    expect(bindResource(chosen, entry, resources, "control", fan.id, icons).settings.icon).toBe("coffee")
  })

  it("ignores an icon this Studio doesn't have", () => {
    const odd = resource("00000000-0000-4000-8000-00000000000d", "Odd", "not-an-icon")
    const bound = bindResource(newWidget(entry), entry, [odd], "control", odd.id, icons)
    expect(bound.settings.icon).toBe(switchDefaults.icon)
  })
})
