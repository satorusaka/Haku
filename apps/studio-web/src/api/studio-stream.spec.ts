import { describe, expect, it } from "vitest"
import { queriesFor } from "./studio-stream"

const touched = (change: Parameters<typeof queriesFor>[0], key: readonly unknown[]) => queriesFor(change).some(matches => matches(key))

describe("Studio stream topics", () => {
  it("refreshes Activity everywhere it shows", () => {
    const change = { topic: "activity" as const, ids: ["d"] }
    expect(touched(change, ["owner", "activity"])).toBe(true)
    expect(touched(change, ["owner", "activity", "display", "d"])).toBe(true)
    expect(touched(change, ["overview", "activity"])).toBe(true)
    expect(touched(change, ["overview", "7d"])).toBe(false)
  })

  it("refreshes only the screens that changed", () => {
    expect(touched({ topic: "screen", ids: ["a"] }, ["displays", "a", "screen"])).toBe(true)
    expect(touched({ topic: "screen", ids: ["a"] }, ["displays", "b", "screen"])).toBe(false)
    expect(touched({ topic: "screen", ids: [] }, ["displays", "b", "screen"])).toBe(true)
  })

  it("leaves the editor's draft alone when a display changes", () => {
    const change = { topic: "display" as const, ids: ["a"] }
    expect(touched(change, ["displays", "a"])).toBe(true)
    expect(touched(change, ["displays", "a", "settings"])).toBe(true)
    expect(touched(change, ["spaces", "s", "displays"])).toBe(true)
    expect(touched(change, ["displays", "a", "draft-pages"])).toBe(false)
    expect(touched(change, ["displays", "b"])).toBe(false)
  })

  it("refreshes installed extensions but not what comes from GitHub", () => {
    const change = { topic: "extensions" as const, ids: ["x"] }
    expect(touched(change, ["extensions", "installed"])).toBe(true)
    expect(touched(change, ["extensions", "installed", "x", "update"])).toBe(true)
    expect(touched(change, ["extensions", "update-policy"])).toBe(true)
    expect(touched(change, ["editor", "widgets"])).toBe(true)
    expect(touched(change, ["extensions", "catalog"])).toBe(false)
    expect(touched(change, ["extensions", "releases", "o/r"])).toBe(false)
  })

  it("maps the tray's topics", () => {
    expect(touched({ topic: "displayRequests", ids: [] }, ["display-requests"])).toBe(true)
    expect(touched({ topic: "notifications", ids: [] }, ["notifications"])).toBe(true)
  })

  it("refreshes a connection's pages, but not a setting's search results", () => {
    const change = { topic: "integration" as const, ids: ["i"] }
    expect(touched(change, ["integrations"])).toBe(true)
    expect(touched(change, ["integrations", "i"])).toBe(true)
    expect(touched(change, ["integrations", "i", "resources"])).toBe(true)
    expect(touched(change, ["integrations", "i", "setting-options", "stop", "12", ""])).toBe(false)
    expect(touched(change, ["integrations", "j", "resources"])).toBe(false)
    expect(touched(change, ["overview", "24h"])).toBe(true)
    expect(touched(change, ["overview", "activity"])).toBe(false)
  })

  it("refreshes what Spaces can pick from", () => {
    const change = { topic: "resources" as const, ids: [] }
    expect(touched(change, ["spaces", "s", "resources", "values"])).toBe(true)
    expect(touched(change, ["spaces", "s", "displays"])).toBe(false)
    expect(touched(change, ["spaces"])).toBe(false)
  })

  it("refreshes people and Spaces", () => {
    const people = { topic: "people" as const, ids: [] }
    expect(touched(people, ["accounts"])).toBe(true)
    expect(touched(people, ["invitations"])).toBe(true)
    expect(touched(people, ["space-members", "s"])).toBe(true)
    const space = { topic: "space" as const, ids: ["s"] }
    expect(touched(space, ["spaces"])).toBe(true)
    expect(touched(space, ["spaces", "s", "resources", "values"])).toBe(false)
  })
})
