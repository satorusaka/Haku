import type { V1AppearanceSchedule, V1DisplaySettings, V1DisplaySettingsDocument } from "@haku/contracts"
import type { CatalogEntry, WidgetCatalog } from "@/features/editor/catalog"

// Display settings in Studio (ADR-027, ADR-029, ADR-030). Settings save straight to the server and reach the display
// over its settings stream; they don't wait for publishing. Pure helpers, so they're testable without a browser.

/** Key colour presets (Haku Flows, Display theme). */
export const keyColors = [
  { name: "Signal", hex: "#ff2019" },
  { name: "Amber", hex: "#ffb330" },
  { name: "Phosphor", hex: "#59de65" },
  { name: "Cyan", hex: "#54d8f4" },
  { name: "Violet", hex: "#9874ff" },
] as const

export function keyColorName(hex: string) {
  return keyColors.find(item => item.hex === hex.toLowerCase())?.name ?? `Custom ${hex}`
}

export const appearanceLabels = { light: "Light", dark: "Dark", automatic: "Auto" } as const
export const surfaceLabels = { solid: "Solid", glass: "Glass" } as const

/** "Automatic · Glass" for the Display inspector. */
export function appearanceSummary(settings: V1DisplaySettings) {
  return `${appearanceLabels[settings.appearance.mode]} · ${surfaceLabels[settings.surface]}`
}

/** Full Page widgets that need no resources: the only ones a screen saver can show (ADR-030). */
export function screenSaverWidgets(catalog: WidgetCatalog | undefined): CatalogEntry[] {
  if (!catalog) return []
  return [...catalog.values()]
    .filter(entry => entry.manifest.layouts.some(layout => layout.footprint === "full") && Object.keys(entry.manifest.inputs ?? {}).length === 0)
    .sort((a, b) => a.title.localeCompare(b.title))
}

export const idleReturnOptions = [
  { value: 60, label: "After 1 minute" },
  { value: 300, label: "After 5 minutes" },
  { value: 900, label: "After 15 minutes" },
  { value: 0, label: "Never" },
] as const

export const screenSaverDelays = [1, 5, 10, 15, 30, 60] as const

/** The choices for Return to Home, keeping a value saved elsewhere (such as on the display) that isn't in the list. */
export function idleChoices(current: number) {
  const known = idleReturnOptions.some(option => option.value === current)
  return known ? [...idleReturnOptions] : [{ value: current, label: `After ${current} seconds` }, ...idleReturnOptions]
}

/**
 * "Light 06:58 · Dark 19:12" for today, in the household time zone and on its clock (ADR-040); null before the schedule
 * loads or on a polar day.
 */
export function todaySchedule(schedule: V1AppearanceSchedule, now = new Date(), hourCycle: "h23" | "h12" = "h23") {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: schedule.timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now)
  const day = schedule.days.find(item => item.date === date)
  if (!day) return null
  if (day.allDay) return day.allDay === "light" ? "Light all day" : "Dark all day"
  const time = (value: string | null) => value
    ? new Intl.DateTimeFormat(hourCycle === "h12" ? "en-US" : "en-GB", { timeZone: schedule.timeZone, hour: hourCycle === "h12" ? "numeric" : "2-digit", minute: "2-digit", hourCycle }).format(new Date(value))
    : "—"
  return `Light ${time(day.lightAt)} · Dark ${time(day.darkAt)}`
}

/** The appearance a display shows now: Automatic follows today's schedule, and falls back to dark without one. */
export function currentAppearance(document: Pick<V1DisplaySettingsDocument, "settings" | "schedule">, now = new Date()): "light" | "dark" {
  const mode = document.settings.appearance.mode
  if (mode !== "automatic") return mode
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: document.schedule.timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now)
  const day = document.schedule.days.find(item => item.date === date)
  if (!day) return "dark"
  if (day.allDay) return day.allDay
  const at = (value: string | null) => value ? Date.parse(value) : null
  const light = at(day.lightAt), dark = at(day.darkAt), time = now.getTime()
  if (light === null || dark === null) return "dark"
  return time >= light && time < dark ? "light" : "dark"
}

/** The style the editor canvas previews a display's pages with. */
export function editorStyle(document: Pick<V1DisplaySettingsDocument, "settings" | "schedule">, now = new Date()) {
  const { settings } = document
  return {
    appearance: currentAppearance(document, now), surface: settings.surface, rendering: settings.rendering,
    keyColor: settings.keyColor, cornerScale: settings.cornerScale, lowPower: settings.lowPower,
  }
}

/** Validates a PIN as the server does: 4 to 8 digits. */
export const validPin = (pin: string) => /^\d{4,8}$/.test(pin)

/** Parses "1.3521, 103.8198" or two fields into a location's coordinates; null when out of range. */
export function parseCoordinates(latitude: string, longitude: string) {
  const lat = Number(latitude.trim())
  const lon = Number(longitude.trim())
  if (!latitude.trim() || !longitude.trim() || !Number.isFinite(lat) || !Number.isFinite(lon)) return null
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null
  return { latitude: Math.round(lat * 1e4) / 1e4, longitude: Math.round(lon * 1e4) / 1e4 }
}
