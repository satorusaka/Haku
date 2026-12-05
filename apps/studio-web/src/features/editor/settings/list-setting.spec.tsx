// A list setting as two cards (ADR-035, amended 6 December 2026): Shown in order, Hidden in the choices' order, and null
// follows the device.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { V2SettingDeclaration, V2SettingValue } from "@haku/contracts"
import { SettingField, type SettingContext } from "./setting-field"
import { forgetSettingSections } from "./setting-section"

const modes = ["auto", "heat", "cool", "dry", "fan_only"]
const fixed = modes.map(value => ({ value, label: { auto: "Auto", heat: "Heat", cool: "Cool", dry: "Dry", fan_only: "Fan" }[value]! }))
const list = (extra: Partial<Extract<V2SettingDeclaration, { kind: "list" }>> = {}): V2SettingDeclaration =>
  ({ kind: "list", label: "Modes", of: { choices: fixed }, max: 5, default: null, ...extra })

function draw(declaration: V2SettingDeclaration, value: V2SettingValue, context: SettingContext = { boundValues: null }) {
  const onChange = vi.fn<(value: V2SettingValue) => void>()
  render(<SettingField name="modes" declaration={declaration} value={value} onChange={onChange} context={context} />)
  return onChange
}
const card = (name: "Shown" | "Hidden") => screen.getByRole("list", { name })
const labels = (name: "Shown" | "Hidden") => within(card(name)).queryAllByRole("listitem")
  .filter(item => item.hasAttribute("data-row")).map(item => item.querySelector("[data-row-label]")!.textContent)
const row = (label: string) => screen.getAllByRole("listitem").find(item => item.querySelector("[data-row-label]")?.textContent === label)!
const button = (name: string) => screen.getByRole("button", { name })

describe("ListSetting", () => {
  afterEach(() => { cleanup(); forgetSettingSections() })

  it("shown items come first in their order, then the rest in the choices' order", () => {
    draw(list(), ["cool", "auto"])
    expect(labels("Shown")).toEqual(["Cool", "Auto"])
    expect(labels("Hidden")).toEqual(["Heat", "Dry", "Fan"])
    expect(screen.getByText("2 of 5")).toBeVisible()
    expect(within(screen.getByText("Hidden").parentElement!).getByText("3")).toBeVisible()
  })

  it("Show is disabled at max and says why", () => {
    const onChange = draw(list({ max: 2 }), ["cool", "auto"])
    const show = button("Show Heat")
    expect(show).toHaveAttribute("aria-disabled", "true")
    fireEvent.click(show)
    expect(onChange).not.toHaveBeenCalled()
    expect(button("Hide Cool")).not.toHaveAttribute("aria-disabled")
    expect(screen.getByText("2 of 2")).toBeVisible()
  })

  it("Show adds to the end and Hide takes it out", () => {
    const onChange = draw(list(), ["cool", "auto"])
    fireEvent.click(button("Show Heat"))
    expect(onChange).toHaveBeenLastCalledWith(["cool", "auto", "heat"])
    expect(screen.getByText("Heat shown.")).toHaveAttribute("role", "status")
    fireEvent.click(button("Hide Cool"))
    expect(onChange).toHaveBeenLastCalledWith(["auto"])
    expect(screen.getByText("Cool hidden.")).toHaveAttribute("role", "status")
  })

  it("Hide is disabled at min", () => {
    const onChange = draw(list({ min: 2, default: ["cool", "auto"] }), ["cool", "auto"])
    fireEvent.click(button("Hide Cool"))
    expect(button("Hide Cool")).toHaveAttribute("aria-disabled", "true")
    expect(onChange).not.toHaveBeenCalled()
  })

  it("the arrow keys on a shown row's handle move it one place and say where it went", () => {
    const onChange = draw(list(), ["cool", "auto", "heat"])
    fireEvent.keyDown(button("Reorder Cool"), { key: "ArrowDown" })
    expect(onChange).toHaveBeenLastCalledWith(["auto", "cool", "heat"])
    expect(screen.getByText("Cool moved to position 2 of 3.")).toHaveAttribute("role", "status")
    fireEvent.keyDown(button("Reorder Heat"), { key: "ArrowUp" })
    expect(onChange).toHaveBeenLastCalledWith(["cool", "heat", "auto"])
  })

  it("the arrow keys stop at the ends", () => {
    const onChange = draw(list(), ["cool", "auto"])
    fireEvent.keyDown(button("Reorder Cool"), { key: "ArrowUp" })
    fireEvent.keyDown(button("Reorder Auto"), { key: "ArrowDown" })
    expect(onChange).not.toHaveBeenCalled()
  })

  it("hidden rows have no handle in the tab order", () => {
    draw(list(), ["cool"])
    expect(screen.queryByRole("button", { name: "Reorder Heat" })).toBeNull()
    expect(row("Heat").querySelector("[data-drag-handle]")).toHaveAttribute("aria-hidden", "true")
  })

  it("fixed choices the unit doesn't offer can't be shown", () => {
    draw(list({ offeredBy: { input: "climate", field: "modes" } }), ["cool"], { boundValues: { climate: { modes: ["cool", "heat", "off"] } } })
    // An icon at the row's end says so in place of Show; its tooltip and its accessible name carry the words.
    const dry = row("Dry")
    expect(within(dry).getByRole("img", { name: "Not offered by this unit" })).toBeVisible()
    // Rows that can't move settle at the bottom of Hidden.
    expect(labels("Hidden")).toEqual(["Heat", "Auto", "Dry", "Fan"])
    expect(within(dry).queryByText("Not offered by this unit")).toBeNull()
    expect(within(dry).queryByRole("button")).toBeNull()
    expect(dry.querySelector("[data-drag-handle]")).toBeNull()
    expect(button("Show Heat")).not.toHaveAttribute("aria-disabled")
  })

  it("reads dotted paths into the report", () => {
    draw(list({ offeredBy: { input: "climate", field: "capabilities.modes" } }), ["cool"], { boundValues: { climate: { capabilities: { modes: ["cool"] } } } })
    expect(screen.queryByRole("button", { name: "Show Heat" })).toBeNull()
  })

  it("choices from an input", () => {
    const declaration = list({ of: { choices: { from: { input: "climate", field: "modes" } } } })
    draw(declaration, [])
    expect(screen.getByText("Choose a resource first")).toBeVisible()
    cleanup()
    const onChange = draw(declaration, ["away", "sleep"], { boundValues: { climate: { modes: ["eco", "comfort", "away"] } } })
    expect(screen.queryByText("Choose a resource first")).toBeNull()
    expect(screen.getByRole("img", { name: "No longer offered" })).toBeVisible()
    expect(screen.queryByText("No longer offered")).toBeNull()
    fireEvent.click(button("Remove Sleep"))
    expect(onChange).toHaveBeenCalledWith(["away"])
  })

  it("uses reported names for input choices, makes the rest readable, and saves the original values", () => {
    const declaration = list({ of: { choices: { from: { input: "climate", field: "swing.modes" } } } })
    const onChange = draw(declaration, ["quiet_night"], { boundValues: { climate: { swing: {
      modes: ["quiet_night", "3d_auto", "custom_value", "fan_only"], labels: { quiet_night: "Quiet night", "3d_auto": "3D Auto", custom_value: " " },
    } } } })
    expect(labels("Shown")).toEqual(["Quiet night"])
    expect(labels("Hidden")).toEqual(["3D Auto", "Custom value", "Fan only"])
    fireEvent.click(button("Show 3D Auto"))
    expect(onChange).toHaveBeenCalledWith(["quiet_night", "3d_auto"])
  })

  it("null follows the device", () => {
    const device = ["a", "b", "c", "d", "e", "f", "g"]
    const onChange = draw(list({ of: { choices: { from: { input: "climate", field: "modes" } } } }), null, { boundValues: { climate: { modes: device } } })
    expect(screen.getByText("Following the device")).toBeVisible()
    expect(screen.getByText("5 of 5")).toBeVisible()
    expect(labels("Shown")).toEqual(["A", "B", "C", "D", "E"])
    expect(labels("Hidden")).toEqual(["F", "G"])
    fireEvent.click(button("Hide E"))
    expect(onChange).toHaveBeenCalledWith(["a", "b", "c", "d"])
  })

  it("a shown item the unit doesn't offer says so and can be hidden, even at min", () => {
    const onChange = draw(list({ min: 1, default: ["cool"], offeredBy: { input: "climate", field: "modes" } }), ["dry"], { boundValues: { climate: { modes: ["cool"] } } })
    expect(within(row("Dry")).getByRole("img", { name: "Not offered by this unit" })).toBeVisible()
    expect(button("Hide Dry")).not.toHaveAttribute("aria-disabled")
    fireEvent.click(button("Hide Dry"))
    expect(onChange).toHaveBeenCalledWith([])
  })

  it("an unbound input list shows saved items neutrally", () => {
    draw(list({ of: { choices: { from: { input: "climate", field: "modes" } } } }), ["eco", "away"])
    expect(screen.getByText("Choose a resource first")).toBeVisible()
    expect(screen.queryByRole("img", { name: "No longer offered" })).toBeNull()
    expect(labels("Shown")).toEqual(["Eco", "Away"])
  })

  const fromDevice = () => list({ of: { choices: { from: { input: "climate", field: "modes" } } } })

  it("hiding the last item of a list that follows the device goes back to following it", () => {
    const onChange = draw(fromDevice(), ["a"], { boundValues: { climate: { modes: ["a", "b"] } } })
    fireEvent.click(button("Hide A"))
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it("removing the last unknown item of a list that follows the device goes back to following it", () => {
    const onChange = draw(fromDevice(), ["gone"], { boundValues: { climate: { modes: ["a", "b"] } } })
    fireEvent.click(button("Remove Gone"))
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it("a list with a default of its own may be emptied, and says nothing is shown", () => {
    const onChange = draw(list({ default: ["cool"] }), ["cool"])
    fireEvent.click(button("Hide Cool"))
    expect(onChange).toHaveBeenCalledWith([])
    expect(screen.queryByRole("button", { name: "Follow the device" })).toBeNull()
    cleanup()
    draw(list({ default: ["cool"] }), [])
    expect(within(card("Shown")).getByText("Nothing shown")).toBeInTheDocument()
  })

  it("an empty Hidden card stays as a drop target", () => {
    draw(list(), modes)
    expect(within(card("Hidden")).getByText("Drag here to hide")).toBeInTheDocument()
  })

  it("offers Follow the device while the list holds its own choice, and not while it follows", () => {
    const onChange = draw(fromDevice(), ["a"], { boundValues: { climate: { modes: ["a", "b"] } } })
    fireEvent.click(button("Follow the device"))
    expect(onChange).toHaveBeenCalledWith(null)
    cleanup()
    draw(fromDevice(), null, { boundValues: { climate: { modes: ["a", "b"] } } })
    expect(screen.queryByRole("button", { name: "Follow the device" })).toBeNull()
  })

  it("a bound resource with no report yet says it is waiting, and keeps the saved items editable", () => {
    const onChange = draw(fromDevice(), ["eco", "away"], { boundValues: null, boundInputs: ["climate"] })
    expect(screen.getByText("Waiting for the device's options")).toBeVisible()
    expect(screen.queryByText("Choose a resource first")).toBeNull()
    expect(screen.queryByRole("img", { name: "No longer offered" })).toBeNull()
    expect(labels("Shown")).toEqual(["Eco", "Away"])
    fireEvent.click(button("Hide Eco"))
    expect(onChange).toHaveBeenCalledWith(["away"])
  })

  it("starts open, collapses from its header, and remembers that for the session", () => {
    draw(list(), ["cool"])
    const header = screen.getByRole("button", { name: /Modes/ })
    expect(header).toHaveAttribute("aria-expanded", "true")
    fireEvent.click(header)
    expect(header).toHaveAttribute("aria-expanded", "false")
    cleanup()
    draw(list(), ["cool"])
    expect(screen.getByRole("button", { name: /Modes/ })).toHaveAttribute("aria-expanded", "false")
    expect(screen.getByText("1 of 5")).toBeInTheDocument()
  })
})
