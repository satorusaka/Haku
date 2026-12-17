// Household formats (ADR-040) as the renderer applies them: a language whose clock is the household's, and the household's
// time zone. A host passes what it knows; anything missing falls back to the browser, as before.
import { firstWeekday, type V1HouseholdFormats } from '@haku/contracts'

/** What a host tells WidgetV2 about writing times and dates. */
export type DisplayFormats = {
  /** A BCP 47 language tag; the browser's language when absent. */
  locale?: string
  /** The household's chosen clock, or absent to follow the language. */
  hourCycle?: 'h23' | 'h12'
  /** An IANA time zone; the device's when absent. */
  timeZone?: string
  /** The household's chosen first day of the week, or absent to follow the language. */
  weekStart?: 'monday' | 'sunday' | 'saturday'
}

/** DisplayFormats from the household's stored formats and time zone. */
export function householdFormats(household: { timeZone?: string; formats?: V1HouseholdFormats } | null | undefined): DisplayFormats {
  const formats = household?.formats
  return {
    ...(formats?.locale ? { locale: formats.locale } : {}),
    ...(formats && formats.hourCycle !== 'auto' ? { hourCycle: formats.hourCycle } : {}),
    ...(household?.timeZone ? { timeZone: household.timeZone } : {}),
    ...(formats && formats.weekStart !== 'auto' ? { weekStart: formats.weekStart } : {}),
  }
}

/** The first day of the week a host passes widgets as env.firstWeekday (0 = Sunday): the household's, else the language's. */
export function displayFirstWeekday(formats: DisplayFormats): 0 | 1 | 6 {
  const locale = formats.locale ?? (typeof navigator === 'undefined' ? undefined : navigator.language)
  return firstWeekday(formats.weekStart ?? 'auto', locale)
}

/** The language with the household's clock folded in (en-SG-u-hc-h23), so every Intl format follows it. */
export function effectiveLocale(formats: DisplayFormats): string | undefined {
  if (!formats.locale && !formats.hourCycle) return undefined
  try {
    const base = formats.locale ?? new Intl.DateTimeFormat().resolvedOptions().locale
    return new Intl.Locale(base, formats.hourCycle ? { hourCycle: formats.hourCycle } : {}).toString()
  } catch {
    return undefined
  }
}

/** A time zone Intl accepts, or undefined for the device's own. */
export function usableTimeZone(timeZone: string | undefined) {
  if (!timeZone) return undefined
  try {
    new Intl.DateTimeFormat('en', { timeZone })
    return timeZone
  } catch {
    return undefined
  }
}

/** The clock a time shows when a widget leaves it to the household: the household's choice, else the language's. */
export function resolvedHourCycle(locale: string | undefined, hourCycle: 'h23' | 'h12' | undefined): 'h23' | 'h12' | undefined {
  if (hourCycle) return hourCycle
  return locale ? (new Intl.DateTimeFormat(locale, { hour: 'numeric' }).resolvedOptions().hour12 ? 'h12' : 'h23') : undefined
}

const formatters = new Map<string, Intl.DateTimeFormat>()

/** A cached Intl.DateTimeFormat in the scope's language and time zone. */
export function dateFormat(locale: string | undefined, timeZone: string | undefined, options: Intl.DateTimeFormatOptions) {
  const key = JSON.stringify([locale ?? '', timeZone ?? '', options])
  let format = formatters.get(key)
  if (!format) {
    format = new Intl.DateTimeFormat(locale, { ...options, ...(timeZone ? { timeZone } : {}) })
    if (formatters.size > 256) formatters.clear()
    formatters.set(key, format)
  }
  return format
}

/** The wall-clock date and hour of an instant in a time zone (the device's when absent). */
export function wallClock(date: Date, timeZone: string | undefined) {
  if (!timeZone) return { year: date.getFullYear(), month: date.getMonth(), day: date.getDate(), hour: date.getHours() }
  const parts = dateFormat('en-US', timeZone, { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', hourCycle: 'h23' }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find(item => item.type === type)?.value ?? 0)
  return { year: part('year'), month: part('month') - 1, day: part('day'), hour: part('hour') % 24 }
}

/** Whole calendar days from one instant to another, counted where the household is. */
export function calendarDays(from: Date, to: Date, timeZone: string | undefined) {
  const a = wallClock(from, timeZone), b = wallClock(to, timeZone)
  return Math.round((Date.UTC(b.year, b.month, b.day) - Date.UTC(a.year, a.month, a.day)) / 86400000)
}

/** A wall-clock time such as 07:00 written on the household's clock: 07:00 or 7:00 AM. */
export function clockTime(value: string, formats: DisplayFormats) {
  const match = /^(\d{2}):(\d{2})$/.exec(value)
  if (!match) return value
  const locale = effectiveLocale(formats)
  const cycle = resolvedHourCycle(locale, formats.hourCycle) ?? 'h23'
  const at = new Date(Date.UTC(2000, 0, 1, Number(match[1]), Number(match[2])))
  return dateFormat(locale, 'UTC', cycle === 'h12' ? { hour: 'numeric', minute: '2-digit', hourCycle: 'h12' } : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at)
}
