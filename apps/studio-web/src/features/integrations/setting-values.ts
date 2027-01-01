// How Studio reads and writes the values of an extension's settings (HAK-842): in the household's own format on screen,
// and as the text the server checks underneath.
import { useMemo } from "react"
import {
  connectionSettingDefault, connectionSettingType, readFound, readPicked, readSettingRange, visibleSettings,
} from "@haku/contracts"
import type { V1ExtensionConnectionSettingType, V1ExtensionSettingField, V1SettingListItem } from "@haku/contracts"
import { civilDateOf } from "@haku/contracts/widgets"
import { clockTime, displayFirstWeekday, type DisplayFormats } from "@haku/renderer-react"
import { useHousehold, useHouseholdFormats } from "@/api/queries"

/** A setting, or a field in the form of a list's item: what one input needs to know. */
export type InputSetting = Omit<V1ExtensionSettingField, "type"> & { type?: V1ExtensionConnectionSettingType; secret?: boolean; search?: boolean }

/** How the household writes dates and times, and its date now. */
export type SettingFormats = { locale: string | undefined; formats: DisplayFormats; firstWeekday: 0 | 1 | 6; today: string }
export function useSettingFormats(): SettingFormats {
  const formats = useHouseholdFormats()
  const zone = useHousehold().data?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  const today = civilDateOf(Date.now(), zone)
  return useMemo(() => ({ locale: formats.locale, formats, firstWeekday: displayFirstWeekday(formats), today }), [formats, today])
}

/** A day such as 2027-02-12 as the calendar's own midnight, and back. */
export const dayOf = (date: string) => new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)))
export const dateText = (day: Date) => `${String(day.getFullYear()).padStart(4, "0")}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`

/** What someone typed as a time, such as 7:30, 0730, 7.30 pm or 7pm, as 07:30. Undefined when it isn't one. */
export function readTime(typed: string) {
  const match = /^(\d{1,2})(?:[:.h ]?(\d{2}))?\s*(?:([ap])\.?\s?m\.?)?$/i.exec(typed.trim().replace(/[\u202f\u00a0]/g, " "))
  if (!match) return undefined
  const half = match[3]?.toLowerCase()
  let hour = Number(match[1])
  const minute = Number(match[2] ?? 0)
  if (half ? hour < 1 || hour > 12 : hour > 23) return undefined
  if (minute > 59) return undefined
  if (half) hour = hour % 12 + (half === "p" ? 12 : 0)
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`
}

/** 90 minutes as "1 h 30 min". */
export function durationText(minutes: number) {
  const hours = Math.floor(minutes / 60), rest = minutes % 60
  return [hours ? `${hours} h` : "", rest || !hours ? `${rest} min` : ""].filter(Boolean).join(" ")
}

/** A day, with its weekday where there is room. */
export function dayText(date: string, { locale }: SettingFormats, weekday = false) {
  return new Intl.DateTimeFormat(locale, { ...weekday ? { weekday: "short" } : {}, day: "numeric", month: "short", year: "numeric" }).format(dayOf(date))
}
/** A day for a narrow place: its weekday this year, or its year. */
export const shortDayText = (date: string, { locale, today }: SettingFormats) => new Intl.DateTimeFormat(locale, {
  day: "numeric", month: "short", ...date.slice(0, 4) === today.slice(0, 4) ? { weekday: "short" } : { year: "numeric" } }).format(dayOf(date))
export const daysText = ({ start, end }: { start: string; end: string }, { locale }: SettingFormats) =>
  new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).formatRange(dayOf(start), dayOf(end))

/** A value in a few words, for a list's row. Empty when there is nothing to read, such as for a colour. */
export function valueText(setting: InputSetting, value: string, formats: SettingFormats): string {
  if (!value) return ""
  const label = (picked: string) => setting.options?.find(option => option.value === picked)?.label ?? picked
  switch (connectionSettingType(setting)) {
    case "date": return dayText(value, formats)
    case "dateRange": { const range = readSettingRange("dateRange", value); return range ? daysText(range, formats) : "" }
    case "time": return clockTime(value, formats.formats)
    case "timeRange": { const range = readSettingRange("timeRange", value); return range ? `${clockTime(range.start, formats.formats)} to ${clockTime(range.end, formats.formats)}` : "" }
    case "duration": return durationText(Number(value))
    case "number": return setting.unit ? `${value} ${setting.unit}` : value
    case "toggle": return value === "true" ? setting.label : ""
    case "choice": return setting.search ? readFound(value)?.label ?? "" : setting.multiple ? (readPicked(value) ?? []).map(label).join(", ") : label(value)
    case "color": return ""
    default: return value.split("\n")[0]!
  }
}

/** Some of a form's values in a few words, for a button that fills them in, such as "Fri 12 Feb". */
export const changeText = (fields: readonly InputSetting[], changes: Record<string, string>, formats: SettingFormats) =>
  fields.filter(field => changes[field.key]).map(field => connectionSettingType(field) === "date"
    ? shortDayText(changes[field.key]!, formats) : valueText(field, changes[field.key]!, formats)).join(" · ")

/** The row of a list's item: its first field as the name, the rest under it, and its first colour as a dot. */
export function itemRow(fields: readonly InputSetting[], item: V1SettingListItem, noun: string, formats: SettingFormats) {
  const shown = visibleSettings(fields, item.fields)
  const valueOf = (field: InputSetting) => item.fields[field.key] || connectionSettingDefault(field)
  const color = shown.find(field => field.type === "color" && valueOf(field))
  const texts = shown.map(field => valueText(field, valueOf(field), formats)).filter(Boolean)
  return { value: item.id, label: texts[0] ?? noun, detail: texts.slice(1).join(" · ") || undefined, color: color && valueOf(color) }
}

/** "a flight", "an album". */
export const withArticle = (noun: string) => `${/^[aeiou]/i.test(noun) ? "an" : "a"} ${noun}`
