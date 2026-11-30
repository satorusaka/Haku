import { describe, expect, it } from "vitest"
import { defaultDisplaySettings } from "@haku/contracts"
import type { CatalogEntry } from "@/features/editor/catalog"
import { appearanceSummary, currentAppearance, editorStyle, idleChoices, parseCoordinates, screenSaverWidgets, todaySchedule, validPin } from "./display-settings"

const entry = (title: string, footprints: string[], inputs: Record<string, unknown> = {}) =>
  ({ id: title, key: title, title, manifest: { layouts: footprints.map(footprint => ({ footprint })), inputs } }) as unknown as CatalogEntry

describe("display settings in Studio", () => {
  it("offers only Full Page widgets without resources as screen savers", () => {
    const catalog = new Map([
      ["Light", entry("Light", ["small", "full"], { light: {} })],
      ["Clock", entry("Clock", ["small", "full"])],
      ["Text", entry("Text", ["small"])],
      ["Art", entry("Art", ["full"])],
    ])
    expect(screenSaverWidgets(catalog).map(item => item.title)).toEqual(["Art", "Clock"])
    expect(screenSaverWidgets(undefined)).toEqual([])
  })

  it("summarises the look and keeps an unlisted idle time", () => {
    expect(appearanceSummary({ ...defaultDisplaySettings, surface: "glass" })).toBe("Dark · Glass")
    expect(idleChoices(60)[0]).toEqual({ value: 60, label: "After 1 minute" })
    expect(idleChoices(45)[0]).toEqual({ value: 45, label: "After 45 seconds" })
  })

  it("shows today's light and dark times in the household time zone", () => {
    const schedule = {
      source: "location" as const, timeZone: "Asia/Singapore",
      days: [{ date: "2026-11-30", lightAt: "2026-11-29T22:58:00.000Z", darkAt: "2026-11-30T11:02:00.000Z", allDay: null }],
    }
    expect(todaySchedule(schedule, new Date("2026-11-30T04:00:00Z"))).toBe("Light 06:58 · Dark 19:02")
    expect(todaySchedule(schedule, new Date("2026-12-05T04:00:00Z"))).toBeNull()
    expect(todaySchedule({ ...schedule, days: [{ ...schedule.days[0]!, allDay: "dark" }] }, new Date("2026-11-30T04:00:00Z"))).toBe("Dark all day")
  })

  it("checks PINs and coordinates as the server does", () => {
    expect(validPin("1234")).toBe(true)
    expect(validPin("123")).toBe(false)
    expect(validPin("123456789")).toBe(false)
    expect(parseCoordinates("1.352083", " 103.819836")).toEqual({ latitude: 1.3521, longitude: 103.8198 })
    expect(parseCoordinates("91", "0")).toBeNull()
    expect(parseCoordinates("", "0")).toBeNull()
  })

  it("previews Automatic with today's schedule", () => {
    const schedule = { source: "custom" as const, timeZone: "UTC", days: [{ date: "2026-11-30", lightAt: "2026-11-30T07:00:00Z", darkAt: "2026-11-30T19:00:00Z", allDay: null }] }
    const automatic = { settings: { ...defaultDisplaySettings, appearance: { ...defaultDisplaySettings.appearance, mode: "automatic" as const } }, schedule }
    expect(currentAppearance(automatic, new Date("2026-11-30T12:00:00Z"))).toBe("light")
    expect(currentAppearance(automatic, new Date("2026-11-30T20:00:00Z"))).toBe("dark")
    expect(currentAppearance(automatic, new Date("2026-12-05T12:00:00Z"))).toBe("dark")
    expect(currentAppearance({ settings: defaultDisplaySettings, schedule }, new Date("2026-11-30T12:00:00Z"))).toBe("dark")
    expect(editorStyle({ settings: { ...defaultDisplaySettings, surface: "glass" }, schedule })).toMatchObject({ surface: "glass", keyColor: "#54d8f4" })
  })
})
