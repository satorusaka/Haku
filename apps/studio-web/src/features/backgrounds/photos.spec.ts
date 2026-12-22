import type { PhotoPageView } from "@haku/contracts"
import { describe, expect, it } from "vitest"
import { choosePhoto, groupCollections, intervalItems, missingLabels, photoDays, photosOf, picksSummary, samePick } from "./photos"

const album = (id: string, count?: number) => ({ kind: "album", id, label: id, group: "Albums", ...(count === undefined ? {} : { count }) })
const picks = [{ kind: "album", id: "a", label: "Japan 2026" }, { kind: "favourites", label: "Favourites" }]

describe("Photos backgrounds in Studio", () => {
  it("starts with the usual playback and keeps what was set when the picks change", () => {
    const first = photosOf("one", "collections", picks, null)
    expect(first).toEqual({ type: "photos", source: { integrationId: "one", show: "collections", picks }, order: "shuffle", interval: 300, orientation: "match", dim: 0, blur: 0 })
    const next = photosOf("two", "collections", picks.slice(1), { ...first, order: "newest", dim: 20 })
    expect([next.source.integrationId, next.source.picks.length, next.order, next.dim]).toEqual(["two", 1, "newest", 20])
  })

  it("puts photos under the day they were taken, with the year when it isn't this one", () => {
    const photo = (id: string, takenAt?: string) => ({ id, thumbnail: `/${id}`, ...(takenAt ? { takenAt } : {}) })
    const days = photoDays([photo("a", "2026-04-09T23:50:00"), photo("b", "2026-04-09T08:00:00"), photo("c", "2025-04-08T08:00:00"), photo("d"), photo("e", "2026-04-09T01:00:00Z")], 2026)
    expect(days.map(({ label, photos }) => [label, photos.map(({ id }) => id)])).toEqual([
      ["Thu 9 April", ["a", "b"]], ["Tue 8 April 2025", ["c"]], [null, ["d"]], ["Thu 9 April", ["e"]],
    ])
  })

  it("counts chosen photos that were deleted, since they have no names", () => {
    const chosen = ["a", "b", "c"].map(id => ({ kind: "photo", id }))
    expect(missingLabels(chosen, chosen.slice(0, 1))).toBe("1 photo was deleted")
    expect(missingLabels(chosen, chosen.slice(1))).toBe("2 photos were deleted")
  })

  it("tells picks apart by kind and id", () => {
    expect(samePick({ kind: "favourites" }, picks[1]!)).toBe(true)
    expect(samePick({ kind: "album", id: "b" }, picks[0]!)).toBe(false)
  })

  it("groups collections as the source does and searches their names", () => {
    const collections: PhotoPageView["collections"] = [{ kind: "favourites", label: "Favourites", group: "Library" }, album("Japan"), { kind: "tag", label: "Loose" }, album("Alps")]
    expect(groupCollections(collections, "").map(({ group, items }) => [group, items.map(item => item.label)])).toEqual([["Library", ["Favourites"]], ["Albums", ["Japan", "Alps"]], ["Collections", ["Loose"]]])
    expect(groupCollections(collections, " JAP ").map(({ group }) => group)).toEqual(["Albums"])
  })

  it("adds up photos only when every collection says how many it has", () => {
    expect(picksSummary([], [])).toBe("")
    expect(picksSummary([album("a"), album("b")], [album("a", 1200), album("b", 34)])).toBe("1,234 photos")
    expect(picksSummary([album("a")], [album("a", 1)])).toBe("1 photo")
    expect(picksSummary([album("a"), album("b")], [album("a", 12), album("b")])).toBe("2 collections")
    expect(picksSummary([album("a")], [])).toBe("1 collection")
  })

  it("prefers a photo shaped like the screen only when asked to", () => {
    const wide = { width: 1600, height: 1200, image: "wide" }, tall = { width: 1200, height: 1600, image: "tall" }
    expect(choosePhoto([wide, tall], { width: 480, height: 800 }, "match")).toBe(tall)
    expect(choosePhoto([wide, tall], { width: 480, height: 800 }, "any")).toBe(wide)
    expect(choosePhoto([wide], { width: 480, height: 800 }, "match")).toBe(wide)
    expect(choosePhoto([], { width: 480, height: 800 }, "match")).toBeUndefined()
  })

  it("names what is gone", () => {
    expect(missingLabels(picks, [])).toBeNull()
    expect(missingLabels(picks, [{ kind: "album", id: "a" }])).toBe("“Japan 2026” was deleted")
    expect(missingLabels(picks, [{ kind: "album", id: "a" }, { kind: "favourites" }])).toBe("“Japan 2026” and “Favourites” were deleted")
  })

  it("lists the interval that is set, even one Studio doesn't offer", () => {
    expect(intervalItems(300).map(item => item.label)).toEqual(["30 seconds", "1 minute", "5 minutes", "15 minutes", "1 hour", "1 day"])
    expect(intervalItems(7200)).toContainEqual({ value: 7200, label: "2 hours" })
    expect(intervalItems(45).map(item => item.value)).toEqual([30, 45, 60, 300, 900, 3600, 86400])
  })
})
