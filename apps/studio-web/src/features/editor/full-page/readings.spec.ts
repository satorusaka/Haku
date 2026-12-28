import { expect, it } from "vitest"
import { v1HouseholdBinding } from "@haku/contracts"
import type { ComplicationManifest } from "@haku/contracts/widgets"
import { builtin } from "../sample"
import { builtinComplications, homeAssistant, homeDefaults, homeResources } from "../sample-home"
import { readingGroups, readingIn, readingsOf, searchReadings, suggestedReadings } from "./readings"
import { placeNames } from "./slots"

const resources = homeResources()
const readings = readingsOf(builtinComplications, ["inline", "text"], resources, homeDefaults)
const named = (name: string) => readings.filter(item => item.name === name)

it("offers one reading for each device, with its name, icon and binding filled in", () => {
  const [reading, ...more] = named("Living room")
  expect(more).toEqual([])
  expect(reading).toMatchObject({ manifest: { key: "haku.sensor-reading" }, group: homeAssistant,
    settings: { label: "Living room", icon: "device_thermostat" }, bindings: { source: reading!.resource!.id } })
})

it("offers calendars, weather and media once, following the household", () => {
  expect(named("Next event")).toHaveLength(1)
  expect(named("Next event")[0]).toMatchObject({ group: "calendar", bindings: { calendar: v1HouseholdBinding } })
  expect(named("Outside temperature")[0]!.group).toBe("weather")
  // With nothing to follow there is nothing to read.
  const none = readingsOf(builtinComplications, ["inline"], resources, { calendars: [], holidayCalendar: null, weather: null, mediaPlayer: null })
  expect(none.some(item => ["weather", "calendar", "media"].includes(item.group))).toBe(false)
  expect(none.some(item => item.name === "Sunset")).toBe(true)
})

it("joins every to-do list, and leaves out kinds the home has no device for", () => {
  expect(named("To-dos left")[0]!.bindings.lists).toEqual([resources.find(item => item.label === "Shopping")!.id])
  expect(readings.some(item => item.manifest.key === "haku.status-reading")).toBe(false)
})

it("says whether a device is on only when nothing else says more about it", () => {
  const blind = { ...resources.find(item => item.label === "Blinds")!, capabilities: ["cover.position.v1", "control.power.v1"] }
  const both = readingsOf(builtinComplications, ["inline"], [blind], undefined).filter(item => item.resource)
  expect(both.map(item => item.manifest.key)).toEqual(["haku.cover-reading"])
  expect(named("Lights")[0]!.manifest.key).toBe("haku.power-reading")
})

it("never offers a retired device, or a shape the place doesn't take", () => {
  expect(readingsOf(builtinComplications, ["inline"], [{ ...resources.find(item => item.label === "Phone")!, availability: "retired" }], undefined)
    .some(item => item.resource)).toBe(false)
  expect(readingsOf(builtinComplications, ["text"], resources, homeDefaults)).toEqual([])
})

it("groups the household's kinds first, then each integration, and finds by name, kind or integration", () => {
  const groups = readingGroups(readings)
  expect(groups.map(group => group.title)).toEqual(["Time & date", "Weather", "Calendars", "To-do lists", "Media", "Home Assistant", "SG Bus & Trains"])
  const found = (query: string) => searchReadings(groups, query).flatMap(group => group.items.map(item => item.name))
  expect(found("room aircon")).toEqual(["Bedroom aircon"])
  expect(found("sg bus")).toEqual(["Opp Blk 210"])
  expect(found("climate")).toEqual(["Bedroom aircon"])
  expect(found("nothing like it")).toEqual([])
})

it("shows an extension's complications under its integration, by their own names", () => {
  const extension = { id: "ext", title: "Jellyfin", version: "1.0.0" }
  const entry = (key: string, title: string, inputs: ComplicationManifest["inputs"]) => {
    const manifest = { ...builtinComplications.values().next().value!.manifest, key, title, inputs, settings: {} }
    return [key, { id: key, key, title, manifest, extension }] as const
  }
  const catalog = new Map([
    entry("example.watching", "Watching", { server: { capability: "example.stats.v1" } }),
    entry("example.all", "All servers", { servers: { capability: "example.stats.v1", multiple: {} } }),
    entry("example.tip", "Tip", {}),
  ])
  const server = (id: string, label: string) => ({ ...resources[0]!, id, label, capabilities: ["example.stats.v1"], integrationId: "one", integrationName: "My Jellyfin" })
  const groupsOf = (...servers: ReturnType<typeof server>[]) => readingGroups(readingsOf(catalog, ["inline"], servers, undefined)).map(group => [group.title, group.items.map(item => item.name)])
  expect(groupsOf(server("a", "Attic"))).toEqual([["Jellyfin", ["Tip"]], ["My Jellyfin", ["All servers", "Watching"]]])
  expect(groupsOf(server("a", "Attic"), server("b", "Barn"))[1]).toEqual(["My Jellyfin", ["All servers", "Watching · Attic", "Watching · Barn"]])
})

it("suggests what says something now", () => {
  expect(suggestedReadings(readings).map(item => item.name)).toEqual(
    ["Outside temperature", "Next event", "Next rain", "Sunset", "Next to-do due", "Now playing", "Living room", "Front door"])
  expect(suggestedReadings(readings, item => item.name !== "Sunset").map(item => item.name)).not.toContain("Sunset")
})

it("knows the reading a place shows, whichever calendars it reads, and none for a device that is gone", () => {
  const event = named("Next event")[0]!, room = named("Living room")[0]!
  const place = (item: typeof event, bindings = item.bindings) => ({ id: "place", definitionId: item.definitionId, settings: {}, bindings })
  expect(readingIn(readings, place(event, { calendar: ["another"] }))).toBe(event)
  expect(readingIn(readings, place(room))).toBe(room)
  expect(readingIn(readings, place(room, { source: "gone" }))).toBeUndefined()
})

it("names places by where the page draws them", () => {
  expect(Object.values(placeNames(builtin("haku.stacked")))).toEqual(["Left", "Centre left", "Centre right", "Right"])
  expect(Object.values(placeNames(builtin("haku.this-week")))).toEqual(["Top", "Middle", "Bottom"])
  expect(placeNames({ ...builtin("haku.weather-3"), slots: { top: { accepts: ["text"] }, bottomLeft: { accepts: ["inline"] } } }))
    .toEqual({ top: "Top", bottomLeft: "Bottom left" })
})
