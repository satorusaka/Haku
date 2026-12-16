import { describe, expect, it } from "vitest"
import { reactionHint, reactionOptions } from "./reactions"

describe("event reactions", () => {
  it("offers every reaction for a normal kind", () => {
    expect(reactionOptions("normal", "editor").map(option => [option.value, option.disabled ?? false]))
      .toEqual([["cover", false], ["rotate", false], ["off", false]])
  })
  it("lets only the Owner turn an alarm off, and never rotates one", () => {
    expect(reactionOptions("critical", "owner").map(option => [option.value, option.disabled ?? false])).toEqual([["cover", false], ["off", false]])
    expect(reactionOptions("critical", "editor").find(option => option.value === "off")?.disabled).toBe(true)
    expect(reactionHint("critical", "editor", false)).toMatch(/Only the Owner/)
  })
  it("says when the integration turned a kind off everywhere", () => {
    expect(reactionHint("normal", "owner", true)).toMatch(/every display/)
    expect(reactionHint("normal", "owner", false)).toBeUndefined()
  })
})
