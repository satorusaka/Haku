import { describe, expect, it } from "vitest"
import { adapterSettingsInput, invalidAdapterSetting, savedAdapterValues } from "./adapter-settings"

const declared = [
  { key: "accountKey", label: "LTA account key", secret: true, required: true, maxLength: 64 },
  { key: "stops", label: "Stops to list", secret: false, required: false, maxLength: 3 },
]

describe("adapter settings", () => {
  it("needs required values, unless a saved one is kept at the same address", () => {
    expect(invalidAdapterSetting(declared, {})?.key).toBe("accountKey")
    expect(invalidAdapterSetting(declared, { accountKey: "  " })?.key).toBe("accountKey")
    expect(invalidAdapterSetting(declared, { accountKey: "k" })).toBeUndefined()
    const saved = { accountKey: { set: true }, stops: { value: "20" } }
    expect(invalidAdapterSetting(declared, {}, saved)).toBeUndefined()
    expect(invalidAdapterSetting(declared, {}, saved, true)?.key).toBe("accountKey")
    expect(invalidAdapterSetting(declared, { accountKey: "k", stops: "1000" })?.key).toBe("stops")
  })

  it("sends only typed values and starts edits with plain saved ones", () => {
    expect(adapterSettingsInput(declared, { accountKey: " k ", stops: "" })).toEqual({ accountKey: "k" })
    expect(adapterSettingsInput(declared, {})).toBeUndefined()
    expect(savedAdapterValues({ accountKey: { set: true }, stops: { value: "20" } })).toEqual({ stops: "20" })
  })

  it("checks typed settings and starts them at their defaults", () => {
    const typed = [
      { key: "units", label: "Units", type: "choice" as const, options: [{ value: "c", label: "C" }, { value: "f", label: "F" }], default: "c", secret: false, required: true, maxLength: 256 },
      { key: "every", label: "Every", type: "number" as const, min: 1, max: 60, secret: false, required: true, maxLength: 256 },
      { key: "history", label: "History", type: "toggle" as const, secret: false, required: true, maxLength: 256 },
    ]
    expect(invalidAdapterSetting(typed, {})?.key).toBe("every")
    expect(invalidAdapterSetting(typed, { every: "90" })?.key).toBe("every")
    expect(invalidAdapterSetting(typed, { every: "5" })).toBeUndefined()
    expect(invalidAdapterSetting(typed, { every: "5", units: "k" })?.key).toBe("units")
    expect(adapterSettingsInput(typed, { every: "5" })).toEqual({ every: "5" })
  })
})
