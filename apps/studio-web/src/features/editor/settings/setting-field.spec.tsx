// One setting, drawn from its declaration: the control follows the kind, and onChange gets the kind's value type.
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { beforeAll, describe, expect, it, vi } from "vitest"
import type { V2SettingDeclaration, V2SettingValue } from "@haku/contracts"
import { loadIconCatalog, searchIcons } from "./icon-catalog"
import { materialSymbolsSite } from "./icon-picker"
import { SettingField } from "./setting-field"

// jsdom has no Web Animations; the icon picker's scroll area asks for running animations after it scrolls. Only these
// specs get the stub: Base UI's drawers close at once when the method is missing, which other specs rely on.
Element.prototype.getAnimations ??= () => []

function draw(declaration: V2SettingDeclaration, value: V2SettingValue) {
  const onChange = vi.fn<(value: V2SettingValue) => void>()
  render(<SettingField name="setting" declaration={declaration} value={value} onChange={onChange} context={{ boundValues: null }} />)
  return onChange
}
const choices = (count: number) => Array.from({ length: count }, (_, index) => ({ value: `v${index}`, label: `Choice ${index}` }))

describe("SettingField", () => {
  // The segmented control measures itself; jsdom has no ResizeObserver.
  beforeAll(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }) })

  it("choices from an input read a dotted path into the report", () => {
    const declaration: V2SettingDeclaration = { kind: "choice", label: "Preset", choices: { from: { input: "climate", field: "capabilities.presets" } }, default: null, nullable: true } as never
    render(<SettingField name="setting" declaration={declaration} value="eco" onChange={() => {}}
      context={{ boundValues: { climate: { capabilities: { presets: ["eco", "away"] } } } }} />)
    fireEvent.click(screen.getByRole("combobox", { name: "Preset" }))
    expect(screen.getByRole("option", { name: "away" })).toBeInTheDocument()
    cleanup()
  })

  it("text renders an input, multiline a textarea", () => {
    const onChange = draw({ kind: "text", label: "Name", default: "a" }, "a")
    const input = screen.getByRole("textbox", { name: "Name" })
    expect(input.tagName).toBe("INPUT")
    fireEvent.change(input, { target: { value: "Kitchen" } })
    fireEvent.blur(input)
    expect(onChange).toHaveBeenCalledWith("Kitchen")
    cleanup()
    draw({ kind: "text", label: "Body", default: "", multiline: true }, "")
    expect(screen.getByRole("textbox", { name: "Body" }).tagName).toBe("TEXTAREA")
  })

  it("number clamps to its range", () => {
    const onChange = draw({ kind: "number", label: "Count", default: 5, min: 1, max: 10 }, 5)
    const input = screen.getByRole("textbox", { name: "Count" })
    fireEvent.change(input, { target: { value: "42" } })
    fireEvent.blur(input)
    expect(onChange).toHaveBeenLastCalledWith(10)
    fireEvent.change(input, { target: { value: "-3" } })
    fireEvent.blur(input)
    expect(onChange).toHaveBeenLastCalledWith(1)
  })

  it("three short choices are segments; a longer label gets the menu instead of truncated segments", () => {
    draw({ kind: "choice", label: "Month", default: "0", choices: [{ value: "-1", label: "Previous" }, { value: "0", label: "This" }, { value: "1", label: "Next" }] }, "0")
    expect(screen.getByRole("radiogroup", { name: "Month" })).toBeInTheDocument()
    cleanup()
    draw({ kind: "choice", label: "Show", default: "0", choices: [{ value: "-1", label: "Previous month" }, { value: "0", label: "This month" }, { value: "1", label: "Next month" }] }, "0")
    expect(screen.queryByRole("radiogroup", { name: "Show" })).toBeNull()
    expect(screen.getByRole("combobox", { name: "Show" })).toBeInTheDocument()
    cleanup()
  })

  it("toggle renders a checkbox", () => {
    const onChange = draw({ kind: "toggle", label: "Show date", default: false }, false)
    fireEvent.click(screen.getByRole("switch", { name: "Show date" }))
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it("choice with 3 choices renders a segmented control, with 4 a select", () => {
    const onChange = draw({ kind: "choice", label: "Mode", choices: choices(3), default: "v0" }, "v0")
    expect(screen.getByRole("radiogroup", { name: "Mode" })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("radio", { name: "Choice 2" }))
    expect(onChange).toHaveBeenCalledWith("v2")
    cleanup()
    draw({ kind: "choice", label: "Mode", choices: choices(4), default: "v0" }, "v0")
    expect(screen.queryByRole("radiogroup", { name: "Mode" })).toBeNull()
    expect(screen.getByRole("combobox", { name: "Mode" })).toBeInTheDocument()
  })

  it("icon renders the icon picker", () => {
    draw({ kind: "icon", label: "Icon", default: "lightbulb" }, "lightbulb")
    expect(screen.getByRole("combobox", { name: "Icon" })).toBeInTheDocument()
  })

  it("an icon setting names the integration's icon that has no Material Symbol (HAK-305)", () => {
    render(<SettingField name="icon" declaration={{ kind: "icon", label: "Icon", default: "lightbulb" }} value="lightbulb" onChange={() => {}}
      context={{ boundValues: null, requestedIcon: { name: "mdi:ray-vertex", integration: "Home Assistant" } }} />)
    expect(screen.getByText("mdi:ray-vertex")).toBeInTheDocument()
    expect(screen.getByText(/Home Assistant shows/)).toBeInTheDocument()
  })

  it("an icon setting says nothing about the integration's icon when it translated", () => {
    draw({ kind: "icon", label: "Icon", default: "lightbulb" }, "lightbulb")
    expect(document.querySelector("[data-requested-icon]")).toBeNull()
  })

  it("the icon picker suggests Haku's icons first and searches every Material Symbol (HAK-299)", async () => {
    await loadIconCatalog()
    const onChange = draw({ kind: "icon", label: "Icon", default: "lightbulb" }, "lightbulb")
    const trigger = screen.getByRole("combobox", { name: "Icon" })
    expect(trigger).toHaveTextContent("Lightbulb")
    trigger.focus()
    fireEvent.keyDown(trigger, { key: "ArrowDown" })
    expect(await screen.findByRole("gridcell", { name: "Mode fan" })).toBeInTheDocument()
    expect(screen.queryByRole("gridcell", { name: "Kitchen" })).toBeNull()
    expect(screen.getByRole("link", { name: "Browse Material Symbols on Google Fonts" })).toHaveAttribute("href", materialSymbolsSite)
    // A category shows the rest of the catalog.
    fireEvent.click(screen.getByRole("button", { name: "Household" }))
    expect(await screen.findByRole("gridcell", { name: "Kitchen" })).toBeInTheDocument()
    const search = screen.getByRole("combobox", { name: "Search icons" })
    fireEvent.change(search, { target: { value: "kitchen" } })
    fireEvent.click(await screen.findByRole("gridcell", { name: "Kitchen" }))
    expect(onChange).toHaveBeenCalledWith("kitchen")
  })

  it("icon search matches word starts, best first, and finds a pasted name", () => {
    const names = ["flight", "highlight", "light", "light_group", "lightbulb", "mode_fan", "nightlight"]
    expect(searchIcons(names, "light")).toEqual(["light", "lightbulb", "light_group"])
    expect(searchIcons(names, "fan mode")).toEqual(["mode_fan"])
    expect(searchIcons(names, "light_group")[0]).toBe("light_group")
    expect(searchIcons(names, "  ")).toEqual([])
  })

  it("hourCycle renders the 24/12-hour control", () => {
    const onChange = draw({ kind: "hourCycle", label: "Clock", default: "h23" }, "h23")
    expect(screen.getByRole("radiogroup", { name: "Clock" })).toBeInTheDocument()
    expect(screen.getByRole("radio", { name: "24-hour" })).toHaveAttribute("aria-checked", "true")
    fireEvent.click(screen.getByRole("radio", { name: "12-hour" }))
    expect(onChange).toHaveBeenCalledWith("h12")
  })
})
