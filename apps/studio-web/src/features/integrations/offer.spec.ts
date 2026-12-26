import { describe, expect, it } from "vitest"
import type { V1ExtensionConnectionSetting } from "@haku/contracts"
import { asksFor } from "./offer"

const setting = (key: string, label: string, more: object = {}) => ({ key, label, required: true, secret: false, maxLength: 256, ...more }) as V1ExtensionConnectionSetting
const asks = (settings: V1ExtensionConnectionSetting[], apiKey: string | null = null) =>
  asksFor({ signsInAtAddress: false, token: null, address: null, apiKey: apiKey ? { setting: apiKey, create: null } : null, settings })

describe("what connecting asks for", () => {
  it("names a key only when it is needed (HAK-726)", () => {
    expect(asks([setting("key", "Key", { secret: true })], "key")).toBe("API key")
    expect(asks([setting("username", "Username"), setting("key", "Key", { secret: true, required: false })], "key")).toBe("Username")
  })

  it("names what a person types, and nothing when all of it is optional", () => {
    expect(asks([setting("password", "Password", { secret: true })])).toBe("Password")
    expect(asks([setting("place", "Place", { required: false })])).toBe("Nothing")
  })
})
