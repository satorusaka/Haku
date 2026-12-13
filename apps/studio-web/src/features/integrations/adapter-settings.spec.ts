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
})
