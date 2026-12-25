// What a new widget's inputs start with (HAK-665): its extension's default, the only match, or nothing.
import { describe, expect, it } from "vitest"
import { v1HouseholdBinding } from "@haku/contracts"
import { newWidget, presetEntry, type CatalogEntry } from "./catalog"
import { builtin, sampleCatalog } from "./sample"
import { withStartingResources } from "./starting-resources"
import type { BindableLight } from "./widget-inspector"

const own = "satorusaka.kuma.overview.v1"
const entry = (key: string) => [...sampleCatalog.values()].find(item => item.manifest.key === key)!
const resource = (id: string, capability: string, more: Partial<BindableLight> = {}): BindableLight =>
  ({ id, label: id, availability: "ready", allowDeviceControl: true, capabilities: [capability], ...more })

const base = builtin("haku.switch")
/** The Switch package with other inputs. */
const withInputs = (inputs: CatalogEntry["manifest"]["inputs"]): CatalogEntry =>
  ({ id: "00000000-0000-4000-8000-000000000001", key: base.key, title: "Services", manifest: { ...base, inputs } })
const overview = withInputs({ kuma: { capability: own } })
const bindings = (of: CatalogEntry, resources: BindableLight[], options?: Parameters<typeof withStartingResources>[3]) =>
  withStartingResources(newWidget(of), of, resources, options).bindings

describe("withStartingResources", () => {
  it("takes the only match, with its name and icon as if it had been picked", () => {
    const bound = withStartingResources(newWidget(entry("haku.switch")), entry("haku.switch"), [resource("Desk lamp", "control.power.v1", { icon: "lightbulb" }), resource("hall", "sensor.number.v1")])
    expect(bound.bindings).toEqual({ control: "Desk lamp" })
    expect(bound.settings).toMatchObject({ label: "Desk lamp", icon: "lightbulb" })
  })

  it("leaves the choice open when several match, or none that is current", () => {
    expect(bindings(overview, [resource("a", own), resource("b", own)])).toEqual({ kuma: null })
    expect(bindings(overview, [resource("a", own, { availability: "retired" })])).toEqual({ kuma: null })
    expect(bindings(overview, [])).toEqual({ kuma: null })
  })

  it("takes the resource its extension marked among several", () => {
    expect(bindings(overview, [resource("group", own), resource("whole", own, { default: true })])).toEqual({ kuma: "whole" })
  })

  it("asks when two connections each mark one", () => {
    expect(bindings(overview, [resource("home", own, { default: true }), resource("office", own, { default: true })])).toEqual({ kuma: null })
  })

  it("ignores a mark on a standard capability", () => {
    expect(bindings(entry("haku.switch"), [resource("a", "control.power.v1", { default: true }), resource("b", "control.power.v1")])).toEqual({ control: null })
  })

  it("fills an optional input only from a mark", () => {
    const optional = withInputs({ kuma: { capability: own, optional: true } })
    expect(bindings(optional, [resource("a", own)])).toEqual({ kuma: null })
    expect(bindings(optional, [resource("a", own, { default: true })])).toEqual({ kuma: "a" })
  })

  it("starts a list with it, and never gives two inputs the same one", () => {
    expect(bindings(withInputs({ kuma: { capability: own, multiple: {} } }), [resource("a", own)])).toEqual({ kuma: ["a"] })
    expect(bindings(withInputs({ one: { capability: own }, two: { capability: own } }), [resource("a", own)])).toEqual({ one: "a", two: null })
  })

  it("leaves an input that follows the household, or that a cover's event fills", () => {
    const weather = withInputs({ weather: { capability: "weather.forecast.v1" } })
    expect(bindings(weather, [resource("home", "weather.forecast.v1")])).toEqual({ weather: v1HouseholdBinding })
    expect(bindings(overview, [resource("a", own)], { presented: "kuma" })).toEqual({ kuma: null })
  })

  it("takes the only match for a preset only when it suits the preset", () => {
    const humidity = { key: "humidity", title: "Humidity", suggest: { deviceClass: ["humidity"] } }
    const sensor = withInputs({ sensor: { capability: "sensor.number.v1" } })
    const installed: CatalogEntry = { ...sensor, manifest: { ...sensor.manifest, presets: [humidity] } }
    const preset = presetEntry(installed, humidity)
    expect(bindings(preset, [resource("hall", "sensor.number.v1", { deviceClass: "temperature" })], { installed })).toEqual({ sensor: null })
    expect(bindings(preset, [resource("bath", "sensor.number.v1", { deviceClass: "humidity" })], { installed })).toEqual({ sensor: "bath" })
  })
})
