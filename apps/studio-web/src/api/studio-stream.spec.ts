import { QueryClient, QueryObserver } from "@tanstack/react-query"
import { describe, expect, it, vi } from "vitest"
import { applyValues, queriesFor, refreshQueries, spaceValuesKey } from "./studio-stream"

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

  it("refreshes a display with its draft when it changes, as calibrating does", () => {
    const change = { topic: "display" as const, ids: ["a"] }
    expect(touched(change, ["displays", "a"])).toBe(true)
    expect(touched(change, ["displays", "a", "settings"])).toBe(true)
    expect(touched(change, ["spaces", "s", "displays"])).toBe(true)
    expect(touched(change, ["displays", "a", "draft-pages"])).toBe(true)
    expect(touched(change, ["displays", "b", "draft-pages"])).toBe(false)
    expect(touched(change, ["displays", "b"])).toBe(false)
  })

  it("refreshes installed extensions and their releases but not the catalog", () => {
    const change = { topic: "extensions" as const, ids: ["x"] }
    expect(touched(change, ["extensions", "installed"])).toBe(true)
    expect(touched(change, ["extensions", "installed", "x", "update"])).toBe(true)
    expect(touched(change, ["extensions", "update-policy"])).toBe(true)
    expect(touched(change, ["editor", "widgets"])).toBe(true)
    expect(touched(change, ["extensions", "catalog"])).toBe(false)
    expect(touched(change, ["extensions", "releases", "o/r"])).toBe(true)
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

describe("a change during a query's first read", () => {
  it("reads again once that read is done, since it may have missed the change", async () => {
    const client = new QueryClient()
    const answers: ((value: string[]) => void)[] = []
    const observer = new QueryObserver(client, { queryKey: ["display-requests"], queryFn: () => new Promise<string[]>(resolve => { answers.push(resolve) }) })
    const stop = observer.subscribe(() => {})
    refreshQueries(client, key => key[0] === "display-requests")
    answers[0]!([])
    await vi.waitFor(() => expect(answers).toHaveLength(2))
    answers[1]!(["a screen"])
    await vi.waitFor(() => expect(observer.getCurrentResult().data).toEqual(["a screen"]))
    expect(answers).toHaveLength(2)
    stop()
  })
})

describe("pushed values", () => {
  const lamp = { id: "l", availability: "stale", values: { "light.power.v1": { isOn: false } }, label: "Lamp" }
  const fan = { id: "f", availability: "ready", values: {}, label: "Fan" }

  it("patches the Space's preview values and keeps everything else", () => {
    const client = new QueryClient()
    client.setQueryData(spaceValuesKey("s"), [lamp, fan])
    applyValues(client, "s", [{ id: "l", availability: "ready", values: { "light.power.v1": { isOn: true } } }])
    expect(client.getQueryData(spaceValuesKey("s"))).toEqual([
      { ...lamp, availability: "ready", values: { "light.power.v1": { isOn: true } } }, fan,
    ])
    expect(client.getQueryState(spaceValuesKey("s"))?.isInvalidated).toBe(false)
  })

  it("reads the list again for a resource it doesn't have", () => {
    const client = new QueryClient()
    client.setQueryData(spaceValuesKey("s"), [fan])
    applyValues(client, "s", [{ id: "new", availability: "ready", values: {} }])
    expect(client.getQueryState(spaceValuesKey("s"))?.isInvalidated).toBe(true)
  })

  it("refreshes Now showing for that Space only", () => {
    const client = new QueryClient()
    const cache = client.getQueryCache()
    client.setQueryData(["overview", "live", "d1", "r"], {})
    client.setQueryData(["overview", "live", "d2", "r"], {})
    cache.find({ queryKey: ["overview", "live", "d1", "r"] })!.options.meta = { spaceId: "s" }
    cache.find({ queryKey: ["overview", "live", "d2", "r"] })!.options.meta = { spaceId: "t" }
    applyValues(client, "s", [{ id: "l", availability: "ready", values: {} }])
    expect(client.getQueryState(["overview", "live", "d1", "r"])?.isInvalidated).toBe(true)
    expect(client.getQueryState(["overview", "live", "d2", "r"])?.isInvalidated).toBe(false)
  })

  it("refreshes Now showing when the screen changes", () => {
    expect(touched({ topic: "screen", ids: ["d1"] }, ["overview", "live", "d1", "r"])).toBe(true)
    expect(touched({ topic: "screen", ids: ["d1"] }, ["overview", "live", "d2", "r"])).toBe(false)
  })
})
