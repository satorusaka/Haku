// v3 list and optionIcons settings (HAK-352) drawn with Studio's list and option icons fields, as v2's were.
import { describe, expect, it } from "vitest"
import { builtin } from "../sample"
import { builtInIcons, fieldDeclaration, fieldValue, settingInput, placedSettings } from "./v3-setting"

const segmented = builtin("haku.segmented-control")
const climate = builtin("haku.climate")

describe("v3 list and optionIcons settings", () => {
  it("read their input field as v2's choice source", () => {
    expect(fieldDeclaration(segmented.settings.options!)).toEqual({
      kind: "list", label: "Options", default: null, max: 16, of: { choices: { from: { input: "control", field: "modes" } } },
    })
    expect(fieldDeclaration(segmented.settings.icons!)).toEqual({
      kind: "optionIcons", label: "Icons", default: {}, of: { choices: { from: { input: "control", field: "modes" } } },
    })
    expect(fieldValue(segmented.settings.options!, undefined)).toBeNull()
    expect(settingInput(segmented.settings.options!)).toBe("control")
    expect(settingInput(segmented.settings.show!)).toBeUndefined()
  })

  it("keep fixed options, narrowed by what the device offers", () => {
    const modes = fieldDeclaration(climate.settings.modes!)
    expect(modes).toMatchObject({ kind: "list", label: "Modes", max: 4, default: ["auto", "heat", "fan_only", "cool"],
      offeredBy: { input: "zone", field: "modes" } })
    expect(modes.kind === "list" && Array.isArray(modes.of.choices) && modes.of.choices[0]).toEqual({ value: "auto", label: "Auto", icon: "thermostat_auto" })
    // Fixed options don't depend on the bound unit, so a new one keeps the Owner's choice.
    expect(settingInput(climate.settings.modes!)).toBeUndefined()
    expect(settingInput(climate.settings.fanIcons!)).toBe("zone")
  })

  it("show the icons a choice draws before the Owner picks any", () => {
    const icons = builtInIcons(climate)
    expect(icons.modeIcons).toMatchObject({ auto: "thermostat_auto", cool: "ac_unit" })
    expect(icons.fanIcons).toMatchObject({ low: "speed_2", high: "speed_4" })
    expect(icons.swingHorizontalIcons).toMatchObject({ left_left: "arrow_back" })
    expect(builtInIcons(segmented)).toEqual({})
  })
})

it("leaves out settings that only the other kind of layout reads (HAK-548)", () => {
  const text = (setting: string) => ({ type: "text" as const, text: { ref: `$settings.${setting}` } })
  const toggle = { kind: "toggle" as const, label: "Date and place", default: true }
  const manifest = { settings: { both: toggle, tile: toggle, page: toggle, host: toggle },
    layouts: [{ footprint: "2x2", root: { type: "column" as const, children: [text("both"), text("tile")] } }, { footprint: "page", root: { type: "column" as const, children: [text("both"), text("page")] } }] }
  expect(placedSettings(manifest, false).map(([name]) => name)).toEqual(["both", "tile", "host"])
  expect(placedSettings(manifest, true).map(([name]) => name)).toEqual(["both", "page", "host"])
})
