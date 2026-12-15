// One setting, drawn from its declaration: the control follows the kind, and onChange gets the kind's value type.
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { beforeAll, describe, expect, it, vi } from "vitest"
import type { V2SettingDeclaration, V2SettingValue } from "@haku/contracts"
import { loadIconCatalog } from "./icon-catalog"
import { SettingField } from "./setting-field"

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
    const input = screen.getByRole("spinbutton", { name: "Count" })
    fireEvent.change(input, { target: { value: "42" } })
    fireEvent.blur(input)
    expect(onChange).toHaveBeenLastCalledWith(10)
    fireEvent.change(input, { target: { value: "-3" } })
    fireEvent.blur(input)
    expect(onChange).toHaveBeenLastCalledWith(1)
  })

  it("toggle renders a checkbox", () => {
    const onChange = draw({ kind: "toggle", label: "Show date", default: false }, false)
    fireEvent.click(screen.getByRole("switch", { name: "Show date" }))
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it("choice with 3 choices renders a segmented control, with 4 a select", () => {
    const onChange = draw({ kind: "choice", label: "Mode", choices: choices(3), default: "v0" }, "v0")
    expect(screen.getByRole("group", { name: "Mode" })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Choice 2" }))
    expect(onChange).toHaveBeenCalledWith("v2")
    cleanup()
    draw({ kind: "choice", label: "Mode", choices: choices(4), default: "v0" }, "v0")
    expect(screen.queryByRole("group", { name: "Mode" })).toBeNull()
    expect(screen.getByRole("combobox", { name: "Mode" })).toBeInTheDocument()
  })

  it("icon renders the icon picker", () => {
    draw({ kind: "icon", label: "Icon", default: "lightbulb" }, "lightbulb")
    expect(screen.getByRole("combobox", { name: "Icon" })).toBeInTheDocument()
  })

  it("the icon picker suggests Haku's icons first and searches every Material Symbol (HAK-299)", async () => {
    await loadIconCatalog()
    const onChange = draw({ kind: "icon", label: "Icon", default: "lightbulb" }, "lightbulb")
    const input = screen.getByRole("combobox", { name: "Icon" })
    input.focus()
    fireEvent.keyDown(input, { key: "ArrowDown" })
    expect(await screen.findByRole("option", { name: "Mode fan" })).toBeInTheDocument()
    expect(screen.queryByRole("option", { name: "Kitchen" })).toBeNull()
    fireEvent.change(input, { target: { value: "kitchen" } })
    fireEvent.click(await screen.findByRole("option", { name: "Kitchen" }))
    expect(onChange).toHaveBeenCalledWith("kitchen")
    cleanup()
    draw({ kind: "icon", label: "Icon", default: "lightbulb" }, "lightbulb")
    const again = screen.getByRole("combobox", { name: "Icon" })
    again.focus()
    fireEvent.keyDown(again, { key: "ArrowDown" })
    fireEvent.change(again, { target: { value: "fan mode" } })
    expect(await screen.findByRole("option", { name: "Mode fan" })).toBeInTheDocument()
  })

  it("hourCycle renders the 24/12-hour control", () => {
    const onChange = draw({ kind: "hourCycle", label: "Clock", default: "h23" }, "h23")
    expect(screen.getByRole("group", { name: "Clock" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "24-hour" })).toHaveAttribute("aria-pressed", "true")
    fireEvent.click(screen.getByRole("button", { name: "12-hour" }))
    expect(onChange).toHaveBeenCalledWith("h12")
  })
})
