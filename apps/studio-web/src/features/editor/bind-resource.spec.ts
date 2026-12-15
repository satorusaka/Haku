// Binding a resource: settings still at their defaults follow it, the label its name and icon settings its icon.
import { describe, expect, it } from "vitest"
import builtins from "@haku/sdk/builtins"
import { v2SettingDefaults } from "@haku/contracts"
import { newWidget, type CatalogEntry } from "./catalog"
import { bindResource, type BindableLight } from "./widget-inspector"

const entry: CatalogEntry = { id: "00000000-0000-4000-8000-000000000001", key: "haku.switch", title: "Switch", manifest: builtins.switch.package }
const resource = (id: string, label: string, icon?: string): BindableLight =>
  ({ id, label, icon, availability: "ready", allowDeviceControl: true, capabilities: ["control.power.v1"] })
const lamp = resource("00000000-0000-4000-8000-00000000000a", "Desk lamp", "lightbulb")
const fan = resource("00000000-0000-4000-8000-00000000000b", "Ceiling fan", "mode_fan")
const plain = resource("00000000-0000-4000-8000-00000000000c", "Kettle")
const resources = [lamp, fan, plain]
const switchDefaults = v2SettingDefaults(builtins.switch.package.settings)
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

  const modeEntry: CatalogEntry = { id: "00000000-0000-4000-8000-000000000002", key: "haku.mode", title: "Mode", manifest: builtins.mode.package }
  const modeDefaults = v2SettingDefaults(builtins.mode.package.settings)
  const speed = resource("00000000-0000-4000-8000-00000000000e", "Fan speed")
  const preset = resource("00000000-0000-4000-8000-00000000000f", "Aircon preset")

  it("clears options and option icons taken from the input when its resource changes", () => {
    const first = bindResource(newWidget(modeEntry), modeEntry, [speed, preset], "control", speed.id, new Set())
    const edited = { ...first, settings: { ...first.settings, options: ["Low", "Boost"], icons: { Low: "bedtime" }, show: "label" } }
    const rebound = bindResource(edited, modeEntry, [speed, preset], "control", preset.id, new Set())
    expect(rebound.settings.options).toEqual(modeDefaults.options)
    expect(rebound.settings.icons).toEqual(modeDefaults.icons)
    // Settings that don't come from the device stay.
    expect(rebound.settings.show).toBe("label")
    // Unbinding clears them too; choosing the same resource again changes nothing.
    expect(bindResource(edited, modeEntry, [speed, preset], "control", null, new Set()).settings.options).toEqual(modeDefaults.options)
    expect(bindResource(edited, modeEntry, [speed, preset], "control", speed.id, new Set()).settings.options).toEqual(["Low", "Boost"])
  })
})

describe("bindResource on a multi-resource input", () => {
  const calendarEntry: CatalogEntry = { id: "00000000-0000-4000-8000-000000000002", key: "haku.calendar", title: "Calendar", manifest: builtins.calendar.package }
  const calendar = (id: string, label: string): BindableLight =>
    ({ id, label, availability: "ready", allowDeviceControl: false, capabilities: ["calendar.events.v1"] })
  const family = calendar("00000000-0000-4000-8000-0000000000c1", "Family")
  const work = calendar("00000000-0000-4000-8000-0000000000c2", "Work")

  it("stores the calendars in order and keeps the widget's own name", () => {
    const bound = bindResource(newWidget(calendarEntry), calendarEntry, [family, work], "calendar", [work.id, family.id], new Set())
    expect(bound.bindings.calendar).toEqual([work.id, family.id])
    expect(bound.settings.label).not.toBe("Work")
    expect(bindResource(bound, calendarEntry, [family, work], "calendar", null, new Set()).bindings.calendar).toBeNull()
  })

  it("gives no label to a widget that doesn't declare one, and drops one an earlier Studio added", () => {
    const { label: _label, ...settings } = builtins.switch.package.settings
    const bare: CatalogEntry = { ...entry, manifest: { ...builtins.switch.package, settings } }
    expect(bindResource(newWidget(bare), bare, resources, "control", lamp.id, icons).settings).not.toHaveProperty("label")
    const stale = { ...newWidget(bare), settings: { ...newWidget(bare).settings, label: "Desk lamp" } }
    expect(bindResource(stale, bare, resources, "control", fan.id, icons).settings).not.toHaveProperty("label")
  })
})
