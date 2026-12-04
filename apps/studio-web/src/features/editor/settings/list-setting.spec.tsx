// An ordered checklist: ticked items lead in their order, the rest follow, and null follows the device.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { V2SettingDeclaration, V2SettingValue } from "@haku/contracts"
import { SettingField, type SettingContext } from "./setting-field"

const modes = ["auto", "heat", "cool", "dry", "fan_only"]
const fixed = modes.map(value => ({ value, label: { auto: "Auto", heat: "Heat", cool: "Cool", dry: "Dry", fan_only: "Fan" }[value]! }))
const list = (extra: Partial<Extract<V2SettingDeclaration, { kind: "list" }>> = {}): V2SettingDeclaration =>
  ({ kind: "list", label: "Modes", of: { choices: fixed }, max: 5, default: null, ...extra })

function draw(declaration: V2SettingDeclaration, value: V2SettingValue, context: SettingContext = { boundValues: null }) {
  const onChange = vi.fn<(value: V2SettingValue) => void>()
  render(<SettingField name="modes" declaration={declaration} value={value} onChange={onChange} context={context} />)
  return onChange
}
const order = () => screen.getAllByRole("checkbox").map(box => box.closest("label")?.textContent ?? "")

describe("ListSetting", () => {
  afterEach(cleanup)

  it("ticked items come first in their order, then the rest", () => {
    draw(list(), ["cool", "auto"])
    expect(order().map(text => text.replace(/\s.*$/, ""))).toEqual(["Cool", "Auto", "Heat", "Dry", "Fan"])
    expect(screen.getByRole("checkbox", { name: "Cool" })).toBeChecked()
    expect(screen.getByRole("checkbox", { name: "Auto" })).toBeChecked()
    expect(screen.getByRole("checkbox", { name: "Heat" })).not.toBeChecked()
  })

  it("unticked items are disabled at max", () => {
    draw(list({ max: 2 }), ["cool", "auto"])
    expect(screen.getByRole("checkbox", { name: "Heat" })).toHaveAttribute("aria-disabled", "true")
    expect(screen.getByRole("checkbox", { name: "Cool" })).not.toHaveAttribute("aria-disabled", "true")
    expect(screen.getByText("2 of 2")).toBeVisible()
  })

  it("ticking adds to the end", () => {
    const onChange = draw(list(), ["cool"])
    fireEvent.click(screen.getByRole("checkbox", { name: "Heat" }))
    expect(onChange).toHaveBeenCalledWith(["cool", "heat"])
  })

  it("the chevrons at a ticked row's end move it one place", () => {
    const onChange = draw(list(), ["cool", "auto", "heat"])
    fireEvent.click(screen.getByRole("button", { name: "Move Cool down" }))
    expect(onChange).toHaveBeenLastCalledWith(["auto", "cool", "heat"])
    fireEvent.click(screen.getByRole("button", { name: "Move Heat up" }))
    expect(onChange).toHaveBeenLastCalledWith(["cool", "heat", "auto"])
    expect(screen.queryByRole("menu")).toBeNull()
  })

  it("the chevrons stop at the ends and say where the item went", () => {
    const onChange = draw(list(), ["cool", "auto"])
    expect(screen.getByRole("button", { name: "Move Cool up" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Move Auto down" })).toBeDisabled()
    fireEvent.click(screen.getByRole("button", { name: "Move Cool down" }))
    expect(onChange).toHaveBeenCalledWith(["auto", "cool"])
    expect(screen.getByText("Cool moved to position 2 of 2.")).toHaveAttribute("role", "status")
  })

  it("unticked rows have no chevrons and the drag handle is not a tab stop", () => {
    draw(list(), ["cool"])
    expect(screen.queryByRole("button", { name: /Move Heat/ })).toBeNull()
    expect(screen.queryByRole("button", { name: /Reorder/ })).toBeNull()
  })

  it("fixed choices the unit doesn't offer can't be ticked", () => {
    draw(list({ offeredBy: { input: "climate", field: "modes" } }), ["cool"], { boundValues: { climate: { modes: ["cool", "heat", "off"] } } })
    expect(screen.getByRole("checkbox", { name: /Dry/ })).toHaveAttribute("aria-disabled", "true")
    // An icon at the row's end says so; its tooltip and its accessible name carry the words.
    const dry = screen.getByRole("checkbox", { name: /Dry/ }).closest("li")!
    expect(within(dry).getByRole("img", { name: "Not offered by this unit" })).toBeVisible()
    expect(within(dry).queryByText("Not offered by this unit")).toBeNull()
    expect(screen.getByRole("checkbox", { name: "Heat" })).not.toHaveAttribute("aria-disabled", "true")
  })

  it("reads dotted paths into the report", () => {
    draw(list({ offeredBy: { input: "climate", field: "capabilities.modes" } }), ["cool"], { boundValues: { climate: { capabilities: { modes: ["cool"] } } } })
    expect(screen.getByRole("checkbox", { name: /Heat/ })).toHaveAttribute("aria-disabled", "true")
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
    fireEvent.click(screen.getByRole("button", { name: "Remove" }))
    expect(onChange).toHaveBeenCalledWith(["away"])
  })

  it("uses reported names for input choices while saving the original values", () => {
    const declaration = list({ of: { choices: { from: { input: "climate", field: "swing.modes" } } } })
    const onChange = draw(declaration, ["quiet_night"], { boundValues: { climate: { swing: {
      modes: ["quiet_night", "3d_auto", "custom_value"], labels: { quiet_night: "Quiet night", "3d_auto": "3D Auto", custom_value: " " },
    } } } })
    expect(screen.getByRole("checkbox", { name: "Quiet night" })).toBeChecked()
    expect(screen.getByRole("checkbox", { name: "custom_value" })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("checkbox", { name: "3D Auto" }))
    expect(onChange).toHaveBeenCalledWith(["quiet_night", "3d_auto"])
  })

  it("null follows the device", () => {
    const device = ["a", "b", "c", "d", "e", "f", "g"]
    const onChange = draw(list({ of: { choices: { from: { input: "climate", field: "modes" } } } }), null, { boundValues: { climate: { modes: device } } })
    expect(screen.getByText("Following the device")).toBeVisible()
    expect(screen.getByText("5 of 5")).toBeVisible()
    expect(screen.getAllByRole("checkbox").filter(box => box.getAttribute("aria-checked") === "true")).toHaveLength(5)
    expect(screen.getByRole("checkbox", { name: "f" })).not.toBeChecked()
    fireEvent.click(screen.getByRole("checkbox", { name: "e" }))
    expect(onChange).toHaveBeenCalledWith(["a", "b", "c", "d"])
  })

  it("a ticked item the unit doesn't offer says so and can be unticked, even at min", () => {
    const onChange = draw(list({ min: 1, default: ["cool"], offeredBy: { input: "climate", field: "modes" } }), ["dry"], { boundValues: { climate: { modes: ["cool"] } } })
    const box = screen.getByRole("checkbox", { name: /Dry/ })
    expect(within(box.closest("li")!).getByRole("img", { name: "Not offered by this unit" })).toBeVisible()
    expect(box).not.toHaveAttribute("aria-disabled", "true")
    fireEvent.click(box)
    expect(onChange).toHaveBeenCalledWith([])
  })

  it("an unbound input list shows saved items neutrally", () => {
    draw(list({ of: { choices: { from: { input: "climate", field: "modes" } } } }), ["eco", "away"])
    expect(screen.getByText("Choose a resource first")).toBeVisible()
    expect(screen.queryByRole("img", { name: "No longer offered" })).toBeNull()
    expect(order().map(text => text.trim())).toEqual(["eco", "away"])
    expect(screen.getByRole("checkbox", { name: "eco" })).toBeChecked()
  })

  const fromDevice = () => list({ of: { choices: { from: { input: "climate", field: "modes" } } } })

  it("unticking the last item of a list that follows the device goes back to following it", () => {
    const onChange = draw(fromDevice(), ["a"], { boundValues: { climate: { modes: ["a", "b"] } } })
    fireEvent.click(screen.getByRole("checkbox", { name: "a" }))
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it("removing the last unknown item of a list that follows the device goes back to following it", () => {
    const onChange = draw(fromDevice(), ["gone"], { boundValues: { climate: { modes: ["a", "b"] } } })
    fireEvent.click(screen.getByRole("button", { name: "Remove" }))
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it("a list with a default of its own may be emptied", () => {
    const onChange = draw(list({ default: ["cool"] }), ["cool"])
    fireEvent.click(screen.getByRole("checkbox", { name: "Cool" }))
    expect(onChange).toHaveBeenCalledWith([])
    expect(screen.queryByRole("button", { name: "Follow the device" })).toBeNull()
  })

  it("offers Follow the device while the list holds its own choice, and not while it follows", () => {
    const onChange = draw(fromDevice(), ["a"], { boundValues: { climate: { modes: ["a", "b"] } } })
    fireEvent.click(screen.getByRole("button", { name: "Follow the device" }))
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
    expect(order().map(text => text.trim())).toEqual(["eco", "away"])
    fireEvent.click(screen.getByRole("checkbox", { name: "eco" }))
    expect(onChange).toHaveBeenCalledWith(["away"])
  })
})
