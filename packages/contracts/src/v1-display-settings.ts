import { z } from 'zod'
import { v2WidgetPackageSchema } from './v2-widgets.ts'
import { v1StoredV3PackageSchema } from './v1-runtime.ts'
import { gridProfileSchema } from './display.ts'
import { v1BackgroundSchema } from './v1-publication.ts'
import { v3DisplayReactionsSchema } from './v3/events.ts'

// Display settings stored on the server for each display (ADR-030), with the appearance settings of ADR-027.
// Each field has a default, so settings saved by an older server gain new fields without a migration.

const id = z.uuid()
const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'Use a 24-hour time such as 07:00.')
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/).transform(value => value.toLowerCase())
const mapKey = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/)
const setting = z.union([z.string().max(512).refine(value => !/[\p{Cs}\0]/u.test(value)), z.number(), z.boolean(), z.null(), z.array(z.string().max(64)).max(16),
  // Icons picked per option (HAK-151): up to 16 options, each named by up to 64 characters.
  z.record(z.string().min(1).max(64), z.string().max(64)).refine(value => Object.keys(value).length <= 16)])

export const v1AppearanceSchema = z.strictObject({
  mode: z.enum(['light', 'dark', 'automatic']).default('dark'),
  /** Used by Automatic when the household has no location (ADR-027), in the household time zone. */
  lightAt: clock.default('07:00'),
  darkAt: clock.default('19:00'),
})

export const v1ScreenSaverSchema = z.strictObject({
  enabled: z.boolean().default(false),
  idleMinutes: z.int().min(1).max(120).default(10),
  /** A Full Page widget with no resource inputs (ADR-030, ADR-031). */
  widget: z.strictObject({
    definitionId: id.toLowerCase(),
    settings: z.record(mapKey, setting).refine(value => Object.keys(value).length <= 32).default({}),
  }).nullable().default(null),
})

/** Settings a server or display may still hold from before they were retired, dropped when read. */
const retiredSettings = ['fill'] as const
const withoutRetired = (value: unknown) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value
  const kept: Record<string, unknown> = { ...value }
  for (const key of retiredSettings) delete kept[key]
  return kept
}

export const v1DisplaySettingsSchema = z.preprocess(withoutRetired, z.strictObject({
  appearance: v1AppearanceSchema.default(v1AppearanceSchema.parse({})),
  surface: z.enum(['solid', 'glass']).default('solid'),
  rendering: z.enum(['fullColor', 'tinted']).default('fullColor'),
  keyColor: hex.default('#54d8f4'),
  cornerScale: z.number().min(0.5).max(1.5).multipleOf(0.25).default(1),
  brightness: z.int().min(30).max(100).multipleOf(5).default(100),
  nightDimming: z.strictObject({
    enabled: z.boolean().default(false),
    level: z.int().min(10).max(100).multipleOf(5).default(40),
  }).default({ enabled: false, level: 40 }),
  screenSaver: v1ScreenSaverSchema.default(v1ScreenSaverSchema.parse({})),
  /** The display-wide background, behind pages that don't choose their own. Changes live, without publishing. */
  background: v1BackgroundSchema.nullable().default(null),
  orientation: z.enum(['auto', 'landscape', 'portrait']).default('auto'),
  /** Seconds without a touch before returning Home, or 0 for never. */
  idleReturnSeconds: z.union([z.literal(0), z.int().min(15).max(3600)]).default(60),
  lowPower: z.boolean().default(false),
  /**
   * What this display does for each event kind (doc 29, HAK-326): show its cover, rotate to the page that shows the
   * resource, or nothing. Replaces the Smart rotate switch; a kind left out starts at the kind's suggestion.
   */
  reactions: v3DisplayReactionsSchema.default({}),
}))
export type V1DisplaySettings = z.infer<typeof v1DisplaySettingsSchema>
export const defaultDisplaySettings: V1DisplaySettings = v1DisplaySettingsSchema.parse({})

/** One local day of the appearance schedule. Times are instants; null when the sun doesn't rise or set that day. */
const scheduleDay = z.strictObject({
  date: z.iso.date(),
  lightAt: z.iso.datetime().nullable(),
  darkAt: z.iso.datetime().nullable(),
  /** Set on polar days, when the sun stays up or down all day. */
  allDay: z.enum(['light', 'dark']).nullable(),
})
export const v1AppearanceScheduleSchema = z.strictObject({
  source: z.enum(['location', 'custom']),
  timeZone: z.string().min(1).max(64),
  days: z.array(scheduleDay).max(14),
})
export type V1AppearanceSchedule = z.infer<typeof v1AppearanceScheduleSchema>

export const v1ViewportSchema = z.strictObject({
  widthCssPx: z.int().min(100).max(8192),
  heightCssPx: z.int().min(100).max(8192),
})

const version = z.int().min(0).max(2_147_483_646)

/** What calibrating a display returns: the draft's new grid for the measured screen (ADR-028). */
export const v1CalibrationSchema = z.strictObject({
  version: z.int().min(0),
  orientation: z.enum(['landscape', 'portrait']),
  profile: gridProfileSchema,
  /** Placements that no longer fit and moved to Unplaced. */
  unplaced: z.int().min(0),
})
export type V1Calibration = z.infer<typeof v1CalibrationSchema>
export const v1DisplaySettingsWriteSchema = z.strictObject({ expectedVersion: version, settings: v1DisplaySettingsSchema })

/** What Studio reads and writes. */
export const v1DisplaySettingsDocumentSchema = z.strictObject({
  version,
  settings: v1DisplaySettingsSchema,
  pinSet: z.boolean(),
  viewport: v1ViewportSchema.extend({ reportedAt: z.iso.datetime() }).nullable(),
  schedule: v1AppearanceScheduleSchema,
})
export type V1DisplaySettingsDocument = z.infer<typeof v1DisplaySettingsDocumentSchema>

export const v1SettingsPinWriteSchema = z.strictObject({ pin: z.string().regex(/^\d{4,8}$/, 'Use 4 to 8 digits.') })

/** The PIN verifier a display caches, so the settings page can stay locked while offline (ADR-029). PBKDF2-SHA-256. */
export const v1PinVerifierSchema = z.strictObject({
  salt: z.base64url().length(22),
  hash: z.base64url().length(43),
  iterations: z.int().min(10_000).max(1_000_000),
})

/** What a paired display reads. */
export const v1RuntimeSettingsSchema = z.strictObject({
  version,
  householdVersion: version,
  settings: v1DisplaySettingsSchema,
  pin: v1PinVerifierSchema.nullable(),
  schedule: v1AppearanceScheduleSchema,
  /** The screen saver widget's active package, so the display can show it offline; null without one. */
  screenSaver: z.strictObject({ definitionId: id, package: z.union([v1StoredV3PackageSchema, v2WidgetPackageSchema]) }).nullable(),
  /** Absent from settings a display cached before ADR-040; it then keeps its own zone and formats. */
  household: z.lazy(() => v1RuntimeHouseholdSchema).optional(),
})
export type V1RuntimeSettings = z.infer<typeof v1RuntimeSettingsSchema>

/** Values a display kept in browser storage before ADR-030, sent once after an upgrade. */
export const v1LocalSettingsImportSchema = z.strictObject({
  brightness: z.int().min(30).max(100).optional(),
  /** Retired with Fill screen; still accepted from older displays and ignored. */
  fill: z.enum(['profile', 'screen']).optional(),
  orientation: z.enum(['auto', 'landscape', 'portrait']).optional(),
  idleReturnSeconds: z.union([z.literal(0), z.int().min(15).max(3600)]).optional(),
})

export const v1HouseholdLocationSchema = z.strictObject({
  label: z.string().trim().min(1).max(120).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value)),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  /** An IANA time zone, such as Asia/Singapore. */
  timeZone: z.string().min(1).max(64).refine(isTimeZone, 'Use an IANA time zone such as Asia/Singapore.'),
})
/**
 * How every display and Studio preview writes times, dates and measurements (ADR-040). Each "auto" keeps what a display
 * did before the household chose: the display browser's language and clock, and each source's own units.
 */
export const v1HouseholdFormatsSchema = z.strictObject({
  /** A BCP 47 language tag, such as en-SG, or null for each display's own browser language. */
  locale: z.string().min(2).max(35).refine(isLocale, 'Use a language tag such as en-SG.').nullable().default(null),
  hourCycle: z.enum(['auto', 'h23', 'h12']).default('auto'),
  /** Imperial is US customary, as in Home Assistant. Temperatures convert on the server (ADR-040). */
  units: z.enum(['auto', 'metric', 'imperial']).default('auto'),
  /** The first day of the week in calendars, week lists and dates. Automatic follows the region. */
  weekStart: z.enum(['auto', 'monday', 'sunday', 'saturday']).default('auto'),
})
export type V1HouseholdFormats = z.infer<typeof v1HouseholdFormatsSchema>
export const defaultHouseholdFormats: V1HouseholdFormats = v1HouseholdFormatsSchema.parse({})

export const v1HouseholdSchema = z.strictObject({
  version,
  location: v1HouseholdLocationSchema.nullable(),
  /** The household's time zone: the one chosen, else the server's own. */
  timeZone: z.string().min(1).max(64),
  /** Whether the Owner chose the time zone (with the location or on its own), rather than it being the server's. */
  timeZoneSet: z.boolean(),
  formats: v1HouseholdFormatsSchema,
})
export const v1HouseholdTimeZoneWriteSchema = z.strictObject({
  /** null goes back to the server's time zone. */
  timeZone: z.string().min(1).max(64).refine(isTimeZone, 'Use an IANA time zone such as Asia/Singapore.').nullable(),
})
export type V1HouseholdLocation = z.infer<typeof v1HouseholdLocationSchema>
export type V1Household = z.infer<typeof v1HouseholdSchema>

/** What a display needs of the household to write times and dates: its zone and formats. */
export const v1RuntimeHouseholdSchema = z.strictObject({
  timeZone: z.string().min(1).max(64),
  formats: v1HouseholdFormatsSchema,
  /**
   * Today's and the next six local days' sunrise and sunset at the household location, for the v3 `$sun` scope
   * (HAK-322). A time is null where the sun doesn't rise or set that day. Absent without a location.
   */
  sun: z.array(z.strictObject({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), rising: z.iso.datetime().nullable(), setting: z.iso.datetime().nullable(),
  })).max(8).optional(),
})
export type V1RuntimeHousehold = z.infer<typeof v1RuntimeHouseholdSchema>

// CLDR's first day of the week by region (supplemental weekData, firstDay). Every region not listed starts on Monday.
// A fixed table, so displays in different browsers agree; Intl.Locale's weekInfo isn't in every engine.
const sundayFirst = new Set(('AG AS BD BR BS BT BW BZ CA CN CO DM DO ET GT GU HK HN ID IL IN JM JP KE KH KR LA MH MM MO MT MX MZ NI NP ' +
  'PA PE PH PK PR PT PY SA SG SV TH TT TW UM US VE VI WS YE ZA ZW').split(' '))
const saturdayFirst = new Set('AE AF BH DJ DZ EG IQ IR JO KW LY OM QA SD SY'.split(' '))
const weekdayNumbers = { sunday: 0, monday: 1, saturday: 6 } as const

/**
 * The household's first day of the week, 0 = Sunday … 6 = Saturday. Automatic follows the region of `locale` (a language
 * alone, such as en, takes its likely region); with no locale, Monday.
 */
export function firstWeekday(weekStart: V1HouseholdFormats['weekStart'], locale: string | undefined): 0 | 1 | 6 {
  if (weekStart !== 'auto') return weekdayNumbers[weekStart]
  let region: string | undefined
  try { region = locale ? new Intl.Locale(locale).maximize().region : undefined } catch { region = undefined }
  return !region ? 1 : sundayFirst.has(region) ? 0 : saturdayFirst.has(region) ? 6 : 1
}

export function isTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value })
    return true
  } catch { return false }
}

export function isLocale(value: string) {
  try {
    return Intl.getCanonicalLocales(value).length === 1
  } catch { return false }
}
