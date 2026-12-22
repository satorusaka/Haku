import { describe, expect, it } from "vitest"
import { connectionSettingsInput, invalidConnectionSetting } from "./connection-settings"

const declared = [
  { key: "accountKey", label: "LTA account key", secret: true, required: true, maxLength: 64 },
  { key: "stops", label: "Stops to list", secret: false, required: false, maxLength: 3 },
]

describe("connection settings", () => {
  it("needs required values", () => {
    expect(invalidConnectionSetting(declared, {})?.key).toBe("accountKey")
    expect(invalidConnectionSetting(declared, { accountKey: "  " })?.key).toBe("accountKey")
    expect(invalidConnectionSetting(declared, { accountKey: "k" })).toBeUndefined()
    expect(invalidConnectionSetting(declared, { accountKey: "k", stops: "1000" })?.key).toBe("stops")
  })

  it("sends only typed values", () => {
    expect(connectionSettingsInput(declared, { accountKey: " k ", stops: "" })).toEqual({ accountKey: "k" })
    expect(connectionSettingsInput(declared, {})).toBeUndefined()
  })

  it("checks typed settings and starts them at their defaults", () => {
    const typed = [
      { key: "units", label: "Units", type: "choice" as const, options: [{ value: "c", label: "C" }, { value: "f", label: "F" }], default: "c", secret: false, required: true, maxLength: 256 },
      { key: "every", label: "Every", type: "number" as const, min: 1, max: 60, secret: false, required: true, maxLength: 256 },
      { key: "history", label: "History", type: "toggle" as const, secret: false, required: true, maxLength: 256 },
    ]
    expect(invalidConnectionSetting(typed, {})?.key).toBe("every")
    expect(invalidConnectionSetting(typed, { every: "90" })?.key).toBe("every")
    expect(invalidConnectionSetting(typed, { every: "5" })).toBeUndefined()
    expect(invalidConnectionSetting(typed, { every: "5", units: "k" })?.key).toBe("units")
    expect(connectionSettingsInput(typed, { every: "5" })).toEqual({ every: "5" })
  })
})
