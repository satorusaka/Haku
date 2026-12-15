// Icons picked per option (HAK-151): one icon picker per option the device reports, the built-in icon as the default.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { V2SettingDeclaration, V2SettingValue } from "@haku/contracts"
import { builtInIcons } from "./option-icons"
import { forgetSettingSections } from "./setting-section"
import { SettingField, type SettingContext } from "./setting-field"

// jsdom has no Web Animations; the icon picker's scroll area asks for running animations after it scrolls. Only these
// specs get the stub: Base UI's drawers close at once when the method is missing, which other specs rely on.
Element.prototype.getAnimations ??= () => []

const declaration: V2SettingDeclaration = { kind: "optionIcons", label: "Icons", of: { choices: { from: { input: "control", field: "modes" } } }, default: {} }
const reporting = (modes: string[]): SettingContext => ({ boundValues: { control: { mode: modes[0], modes } }, boundInputs: ["control"] })

function draw(value: V2SettingValue, context: SettingContext = reporting(["auto", "Quiet"]), builtIn: Record<string, string> = { auto: "thermostat_auto" }) {
  const onChange = vi.fn<(value: V2SettingValue) => void>()
  render(<SettingField name="icons" declaration={declaration} value={value} onChange={onChange}
    context={{ ...context, builtInIcons: { icons: builtIn } }} />)
  // Icon sections start closed.
  const header = screen.getByRole("button", { name: /^Icons/ })
  if (header.getAttribute("aria-expanded") === "false") fireEvent.click(header)
  return onChange
}

/** Opens a picker and chooses "Use default". */
function clear(picker: HTMLElement) {
  picker.focus()
  fireEvent.keyDown(picker, { key: "ArrowDown" })
  const name = picker.getAttribute("aria-labelledby")!.split(" ").map(id => document.getElementById(id)?.textContent).at(-1)
  fireEvent.click(screen.getByRole("button", { name: `Use the default icon for ${name}` }))
}

afterEach(() => { cleanup(); forgetSettingSections() })

describe("optionIcons setting", () => {
  it("draws one icon picker per option the device reports, named by the option, in a closed section", () => {
    draw({})
    const group = screen.getByRole("group", { name: "Icons" })
    expect(within(group).getByRole("combobox", { name: "Icons Auto" })).toBeInTheDocument()
    expect(within(group).getByRole("combobox", { name: "Icons Quiet" })).toBeInTheDocument()
  })

  it("starts closed, and its header says whether anything was picked", () => {
    const onChange = vi.fn()
    render(<SettingField name="icons" declaration={declaration} value={{ Quiet: "bedtime" }} onChange={onChange} context={reporting(["auto", "Quiet"])} />)
    expect(screen.getByRole("button", { name: /^Icons/ })).toHaveAttribute("aria-expanded", "false")
    expect(screen.queryByRole("combobox")).toBeNull()
    expect(screen.getByText("1 of 2 set")).toBeInTheDocument()
    cleanup()
    render(<SettingField name="icons" declaration={declaration} value={{}} onChange={onChange} context={reporting(["auto", "Quiet"])} />)
    expect(screen.getByText("Defaults")).toBeInTheDocument()
  })

  it("shows the built-in icon as the default, and no icon where there is none", () => {
    draw({})
    // The dimmed icon shows which; the word fits the narrowest inspector, and a screen reader hears the icon's name.
    const auto = screen.getByRole("combobox", { name: "Icons Auto" })
    expect(auto).toHaveTextContent("Default")
    expect(auto).toHaveAttribute("aria-description", "Default icon: Thermostat auto")
    expect(screen.getByRole("combobox", { name: "Icons Quiet" })).toHaveAttribute("aria-description", "No icon")
  })

  it("shows the icon the device reports as the default (HAK-153)", () => {
    draw({}, { boundValues: { control: { mode: "auto", modes: ["auto", "Quiet"], icons: { auto: "mode_fan" } } }, boundInputs: ["control"] }, {})
    const auto = screen.getByRole("combobox", { name: "Icons Auto" })
    expect(auto).toHaveTextContent("Default")
    expect(auto).toHaveAttribute("aria-description", "Default icon: Mode fan")
    expect(screen.getByRole("combobox", { name: "Icons Quiet" })).toHaveAttribute("aria-description", "No icon")
  })

  it("uses reported names for icon pickers and keeps saved icons keyed by the original values", () => {
    const onChange = draw({ right_left: "ac_unit", left_right: "bedtime" }, { boundValues: { control: {
      modes: ["left_right", "right_left", "fan_only"], icons: { left_right: "arrows_outward", right_left: "horizontal_align_center" },
      labels: { left_right: "Wide", right_left: "Spot" },
    } } })
    const spot = screen.getByRole("combobox", { name: "Icons Spot" })
    expect(spot).toHaveAttribute("aria-description", "Icon: Ac unit")
    expect(screen.getByRole("combobox", { name: "Icons Fan only" })).toBeInTheDocument()
    clear(spot)
    expect(onChange).toHaveBeenCalledWith({ left_right: "bedtime" })
  })

  it("shows a picked icon by its name", () => {
    draw({ Quiet: "bedtime" })
    expect(screen.getByRole("combobox", { name: "Icons Quiet" })).toHaveAttribute("aria-description", "Icon: Bedtime")
  })

  it("picking an icon saves it for that option", () => {
    const onChange = draw({ auto: "mode_fan" })
    const quiet = screen.getByRole("combobox", { name: "Icons Quiet" })
    // Base UI opens the list from the keyboard in jsdom; typing to search is covered in the browser.
    quiet.focus()
    fireEvent.keyDown(quiet, { key: "ArrowDown" })
    fireEvent.click(screen.getByRole("gridcell", { name: "Bedtime" }))
    expect(onChange).toHaveBeenCalledWith({ auto: "mode_fan", Quiet: "bedtime" })
  })

  it("clearing a picked icon goes back to the default, from the popup", () => {
    const onChange = draw({ auto: "mode_fan", Quiet: "bedtime" })
    clear(screen.getByRole("combobox", { name: "Icons Quiet" }))
    expect(onChange).toHaveBeenCalledWith({ auto: "mode_fan" })
  })

  it("drops picks for options the device no longer reports when it saves", () => {
    const onChange = draw({ Boost: "bolt" })
    const quiet = screen.getByRole("combobox", { name: "Icons Quiet" })
    // Base UI opens the list from the keyboard in jsdom; typing to search is covered in the browser.
    quiet.focus()
    fireEvent.keyDown(quiet, { key: "ArrowDown" })
    fireEvent.click(screen.getByRole("gridcell", { name: "Bedtime" }))
    expect(onChange).toHaveBeenCalledWith({ Quiet: "bedtime" })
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
      { footprint: "4x1", root: segmented({ iconSetting: "icons", icons: { auto: "thermostat_auto" } }) },
      { footprint: "4x2", root: { type: "stack", children: [segmented({ iconSetting: "icons", icons: { cool: "ac_unit" } }), segmented({ icons: { heat: "local_fire_department" } })] } },
    ] }
    expect(builtInIcons(manifest as never)).toEqual({ icons: { auto: "thermostat_auto", cool: "ac_unit" } })
  })
})
