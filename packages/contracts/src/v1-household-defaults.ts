import { z } from 'zod'
import { calendarColors } from './widgets/calendar-range.ts'

// Household defaults (HAK-472, doc 00 in P-HAK-17): the sources that widgets following the household use.

const id = z.uuid().toLowerCase()

/** The capability each default takes its resources from. */
export const householdDefaultCapabilities = {
  calendars: 'calendar.range.v1',
  holidayCalendar: 'calendar.range.v1',
  weather: 'weather.forecast.v1',
  mediaPlayer: 'media.playback.v1',
} as const

/** What the Owner chose. */
export const v1HouseholdDefaultsSchema = z.strictObject({
  /** The household's calendars, in order. No limit. */
  calendars: z.array(id).max(1000).refine(ids => new Set(ids).size === ids.length, 'List each calendar once.'),
  /** Whether a calendar a connection adds later joins the end of the list. */
  addNewCalendars: z.boolean(),
  /** The public holidays calendar, or none. Its days show as holidays; it is never also in the list. */
  holidayCalendar: id.nullable(),
  /** The weather source, or null for Automatic: the first usable one. */
  weather: id.nullable(),
  /** The media player, or null for Automatic: the first usable one. */
  mediaPlayer: id.nullable(),
})
export type V1HouseholdDefaults = z.infer<typeof v1HouseholdDefaultsSchema>

/** What the defaults stand for now: only enabled, current resources, with Automatic worked out. */
export const v1ResolvedHouseholdDefaultsSchema = z.strictObject({
  calendars: z.array(id),
  holidayCalendar: id.nullable(),
  weather: id.nullable(),
  mediaPlayer: id.nullable(),
})
export type V1ResolvedHouseholdDefaults = z.infer<typeof v1ResolvedHouseholdDefaultsSchema>

/** A resource the Owner can pick for a default. Settings lists every current one, including those switched off. */
export const v1HouseholdSourceSchema = z.strictObject({
  id,
  label: z.string().max(256),
  integrationName: z.string().max(256),
  /** Whether a widget can use it now: it and its connection are on. */
  enabled: z.boolean(),
  /** A calendar's colour (HAK-371). */
  color: z.enum(calendarColors).optional(),
})
export type V1HouseholdSource = z.infer<typeof v1HouseholdSourceSchema>

export const v1HouseholdDefaultsDocumentSchema = v1HouseholdDefaultsSchema.extend({
  resolved: v1ResolvedHouseholdDefaultsSchema,
  /** What each default can pick from, in picker order. Calendars serve the list and the holidays calendar. */
  sources: z.strictObject({
    calendars: z.array(v1HouseholdSourceSchema),
    weather: z.array(v1HouseholdSourceSchema),
    mediaPlayer: z.array(v1HouseholdSourceSchema),
  }),
})
export type V1HouseholdDefaultsDocument = z.infer<typeof v1HouseholdDefaultsDocumentSchema>

/** Every calendar reports its coming events beside its days, and a widget or complication reads either. */
const isCalendar = (capability: string) => capability === householdDefaultCapabilities.calendars || capability === 'calendar.events.v1'

/** Whether an input of this capability can follow the household (P-HAK-17). */
export function v1HouseholdFollows(capability: string) {
  return isCalendar(capability) || capability === householdDefaultCapabilities.weather
    || capability === householdDefaultCapabilities.mediaPlayer
}

/**
 * What an input that follows the household binds now. Calendars are the household's, then its holidays calendar; an
 * input that takes one resource gets the first. Null when the household has none.
 */
export function v1HouseholdBindingFor(capability: string, multiple: boolean, resolved: V1ResolvedHouseholdDefaults): string | string[] | null {
  const ids = isCalendar(capability)
    ? [...new Set([...resolved.calendars, ...(resolved.holidayCalendar ? [resolved.holidayCalendar] : [])])]
    : capability === householdDefaultCapabilities.weather ? (resolved.weather ? [resolved.weather] : [])
    : capability === householdDefaultCapabilities.mediaPlayer ? (resolved.mediaPlayer ? [resolved.mediaPlayer] : [])
    : []
  if (!ids.length) return null
  return multiple ? ids : ids[0]!
}
