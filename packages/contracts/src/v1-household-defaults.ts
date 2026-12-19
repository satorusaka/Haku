import { z } from 'zod'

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

export const v1HouseholdDefaultsDocumentSchema = v1HouseholdDefaultsSchema.extend({
  resolved: v1ResolvedHouseholdDefaultsSchema,
})
export type V1HouseholdDefaultsDocument = z.infer<typeof v1HouseholdDefaultsDocumentSchema>
