import { describe, expect, it } from "vitest"
import { noComplication, slotLabel, slotOptions, slotsOf } from "./slots"
import { builtin } from "../sample"

const complication = (digest: string, title: string, shape: string) => ({ digest, manifest: { kind: "complication", title, shape } })
const catalog = [
  complication("sunset", "Sunset", "inline"), complication("date", "Date", "text"),
  { digest: "clock", manifest: { kind: "widget", title: "Clock" } }, complication("aqi", "Air quality", "inline"),
]

describe("slot options", () => {
  it("lists complications of the slot's shapes, by title, after None for optional slots", () => {
    expect(slotOptions({ accepts: ["inline"] }, catalog).map(option => option.value)).toEqual([noComplication, "aqi", "sunset"])
    expect(slotOptions({ accepts: ["text", "inline"] }, catalog).map(option => option.label)).toEqual(["None", "Air quality", "Date", "Sunset"])
  })
  it("offers no None for a required slot and never widgets", () => {
    expect(slotOptions({ accepts: ["text"], required: true }, catalog).map(option => option.value)).toEqual(["date"])
  })
  it("names slots the way Studio shows them", () => {
    expect(slotLabel("top")).toBe("Top")
    expect(slotLabel("bottomLeft")).toBe("Bottom left")
  })
})

describe("slot order", () => {
  it("follows the layouts, because stored manifests lose the order of an object's keys", () => {
    const manifest = builtin("haku.stacked")
    // What the database returns: jsonb sorts keys by length, then by letter.
    const slots = Object.fromEntries(Object.entries(manifest.slots!).sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1)))
    expect(Object.keys(slots)).toEqual(["first", "third", "fourth", "second"])
    expect(slotsOf({ ...manifest, slots }).map(([name]) => name)).toEqual(["first", "second", "third", "fourth"])
  })
})
