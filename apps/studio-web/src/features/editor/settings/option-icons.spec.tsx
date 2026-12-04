// Icons picked per option (HAK-151): one icon picker per option the device reports, the built-in icon as the default.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { V2SettingDeclaration, V2SettingValue } from "@haku/contracts"
import { builtInIcons } from "./option-icons"
import { SettingField, type SettingContext } from "./setting-field"

const declaration: V2SettingDeclaration = { kind: "optionIcons", label: "Icons", of: { choices: { from: { input: "control", field: "modes" } } }, default: {} }
const reporting = (modes: string[]): SettingContext => ({ boundValues: { control: { mode: modes[0], modes } }, boundInputs: ["control"] })

function draw(value: V2SettingValue, context: SettingContext = reporting(["auto", "Quiet"]), builtIn: Record<string, string> = { auto: "climate-auto" }) {
  const onChange = vi.fn<(value: V2SettingValue) => void>()
  render(<SettingField name="icons" declaration={declaration} value={value} onChange={onChange}
    context={{ ...context, builtInIcons: { icons: builtIn } }} />)
  return onChange
}

afterEach(cleanup)

describe("optionIcons setting", () => {
  it("draws one icon picker per option the device reports, named by the option", () => {
    draw({})
    const group = screen.getByRole("group", { name: "Icons" })
    expect(within(group).getByRole("combobox", { name: "Icons auto" })).toBeInTheDocument()
    expect(within(group).getByRole("combobox", { name: "Icons Quiet" })).toBeInTheDocument()
  })

  it("shows the built-in icon as the default, and no icon where there is none", () => {
    draw({})
    // The dimmed icon shows which; the word fits the narrowest inspector, and a screen reader hears the icon's name.
    const auto = screen.getByRole("combobox", { name: "Icons auto" })
    expect(auto).toHaveAttribute("placeholder", "Default")
    expect(auto).toHaveAttribute("aria-description", "Default icon: Climate auto")
    expect(screen.getByRole("combobox", { name: "Icons Quiet" })).toHaveAttribute("placeholder", "No icon")
    expect(screen.getByRole("combobox", { name: "Icons Quiet" })).not.toHaveAttribute("aria-description")
  })

  it("shows the icon the device reports as the default (HAK-153)", () => {
    draw({}, { boundValues: { control: { mode: "auto", modes: ["auto", "Quiet"], icons: { auto: "fan" } } }, boundInputs: ["control"] }, {})
    const auto = screen.getByRole("combobox", { name: "Icons auto" })
    expect(auto).toHaveAttribute("placeholder", "Default")
    expect(auto).toHaveAttribute("aria-description", "Default icon: Fan")
    expect(screen.getByRole("combobox", { name: "Icons Quiet" })).toHaveAttribute("placeholder", "No icon")
  })

  it("uses reported names for icon pickers and keeps saved icons keyed by the original values", () => {
    const onChange = draw({ right_left: "snow", left_right: "moon" }, { boundValues: { control: {
      modes: ["left_right", "right_left"], icons: { left_right: "arrows-outward", right_left: "horizontal-center" },
      labels: { left_right: "Wide", right_left: "Spot" },
    } } })
    const spot = screen.getByRole("combobox", { name: "Icons Spot" })
    expect(spot).toHaveValue("Snow")
    expect(spot).toHaveAttribute("aria-description", "Default icon: Horizontal center")
    expect(screen.getByRole("combobox", { name: "Icons Wide" })).toHaveAttribute("aria-description", "Default icon: Arrows outward")
    fireEvent.click(screen.getByRole("button", { name: "Use the default icon for Spot" }))
    expect(onChange).toHaveBeenCalledWith({ left_right: "moon" })
  })

  it("shows a picked icon by its name", () => {
    draw({ Quiet: "moon" })
    expect(screen.getByRole("combobox", { name: "Icons Quiet" })).toHaveValue("Moon")
  })

  it("picking an icon saves it for that option", () => {
    const onChange = draw({ auto: "fan" })
    const quiet = screen.getByRole("combobox", { name: "Icons Quiet" })
    // Base UI opens the list from the keyboard in jsdom; typing to search is covered in the browser.
    quiet.focus()
    fireEvent.keyDown(quiet, { key: "ArrowDown" })
    fireEvent.click(screen.getByRole("option", { name: "Moon" }))
    expect(onChange).toHaveBeenCalledWith({ auto: "fan", Quiet: "moon" })
  })

  it("clearing a picked icon goes back to the default", () => {
    const onChange = draw({ auto: "fan", Quiet: "moon" })
    fireEvent.click(screen.getByRole("button", { name: "Use the default icon for Quiet" }))
    expect(onChange).toHaveBeenCalledWith({ auto: "fan" })
  })

  it("drops picks for options the device no longer reports when it saves", () => {
    const onChange = draw({ Boost: "flash" })
    const quiet = screen.getByRole("combobox", { name: "Icons Quiet" })
    // Base UI opens the list from the keyboard in jsdom; typing to search is covered in the browser.
    quiet.focus()
    fireEvent.keyDown(quiet, { key: "ArrowDown" })
    fireEvent.click(screen.getByRole("option", { name: "Moon" }))
    expect(onChange).toHaveBeenCalledWith({ Quiet: "moon" })
  })

  it("asks for a resource first, then waits for the device", () => {
    draw({}, { boundValues: null, boundInputs: [] })
    expect(screen.getByText("Choose a resource first")).toBeInTheDocument()
    expect(screen.queryByRole("combobox")).toBeNull()
    cleanup()
    draw({}, { boundValues: null, boundInputs: ["control"] })
    expect(screen.getByText("Waiting for the device's options")).toBeInTheDocument()
  })

  it("finds the built-in icons from the segmented controls that read each setting", () => {
    const segmented = (extra: object) => ({ type: "segmented", input: "control", action: "setMode", value: { bind: "control.mode" }, options: { bind: "control.modes" }, limit: 5, ...extra })
    const manifest = { layouts: [
      { footprint: "4x1", root: segmented({ iconSetting: "icons", icons: { auto: "climate-auto" } }) },
      { footprint: "4x2", root: { type: "stack", children: [segmented({ iconSetting: "icons", icons: { cool: "snow" } }), segmented({ icons: { heat: "fire" } })] } },
    ] }
    expect(builtInIcons(manifest as never)).toEqual({ icons: { auto: "climate-auto", cool: "snow" } })
  })
})
