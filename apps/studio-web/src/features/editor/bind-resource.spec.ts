// Binding a resource: settings still at their defaults follow it, the label its name and icon settings its icon.
import { describe, expect, it } from "vitest"
import { newWidget, type CatalogEntry } from "./catalog"
import { bindResource, type BindableLight } from "./widget-inspector"
import { builtin } from "./sample"
import { settingDefaults } from "./settings/widget-setting"

const switchPackage = builtin("haku.switch")

const entry: CatalogEntry = { id: "00000000-0000-4000-8000-000000000001", key: "haku.switch", title: "Switch", manifest: switchPackage }
const resource = (id: string, label: string, icon?: string): BindableLight =>
  ({ id, label, icon, availability: "ready", allowDeviceControl: true, capabilities: ["control.power.v1"] })
const lamp = resource("00000000-0000-4000-8000-00000000000a", "Desk lamp", "lightbulb")
const fan = resource("00000000-0000-4000-8000-00000000000b", "Ceiling fan", "mode_fan")
const plain = resource("00000000-0000-4000-8000-00000000000c", "Kettle")
const resources = [lamp, fan, plain]
const switchDefaults = settingDefaults(switchPackage.settings)
const icons = new Set(["icon"])

describe("bindResource", () => {
  it("gives a new widget the resource's name and suggested icon", () => {
    const bound = bindResource(newWidget(entry), entry, resources, "control", lamp.id, icons)
    expect(bound.bindings.control).toBe(lamp.id)
    expect(bound.settings).toMatchObject({ label: "Desk lamp", icon: "lightbulb" })
  })

  it("follows the next resource while the icon is still the last one's", () => {
    const first = bindResource(newWidget(entry), entry, resources, "control", lamp.id, icons)
    expect(bindResource(first, entry, resources, "control", fan.id, icons).settings).toMatchObject({ label: "Ceiling fan", icon: "mode_fan" })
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

describe("bindResource without a label setting", () => {
  it("gives no label to a widget that doesn't declare one, and drops one an earlier Studio added", () => {
    const { label: _label, ...settings } = switchPackage.settings
    const bare: CatalogEntry = { ...entry, manifest: { ...switchPackage, settings } }
    expect(bindResource(newWidget(bare), bare, resources, "control", lamp.id, icons).settings).not.toHaveProperty("label")
    const stale = { ...newWidget(bare), settings: { ...newWidget(bare).settings, label: "Desk lamp" } }
    expect(bindResource(stale, bare, resources, "control", fan.id, icons).settings).not.toHaveProperty("label")
  })
})

describe("bindResource with option settings (HAK-352)", () => {
  const segmented = builtin("haku.segmented-control")
  const modes: CatalogEntry = { id: "00000000-0000-4000-8000-000000000002", key: "haku.segmented-control", title: "Segmented Control", manifest: segmented }
  const mode = (id: string, label: string): BindableLight => ({ id, label, availability: "ready", allowDeviceControl: true, capabilities: ["control.mode.v1"] })
  const first = mode("00000000-0000-4000-8000-00000000000e", "Fan speed")
  const second = mode("00000000-0000-4000-8000-00000000000f", "Scene")

  it("resets the Owner's options and icons when another resource is bound, and keeps them otherwise", () => {
    const bound = bindResource(newWidget(modes), modes, [first, second], "control", first.id, new Set())
    const chosen = { ...bound, settings: { ...bound.settings, options: ["high", "low"], icons: { low: "bedtime" }, show: "icon" } }
    expect(bindResource(chosen, modes, [first, second], "control", first.id, new Set()).settings).toMatchObject({ options: ["high", "low"] })
    expect(bindResource(chosen, modes, [first, second], "control", second.id, new Set()).settings)
      .toMatchObject({ options: null, icons: {}, show: "icon" })
  })
})
