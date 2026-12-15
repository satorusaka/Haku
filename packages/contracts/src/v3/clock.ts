/**
 * The host clock scope (`$clock`, HAK-287). Every field comes from the host's civil time in the household time zone,
 * locale, hour cycle and first weekday; widgets never read the device clock. `cadence` says how often a field can
 * change: a widget that reads only `midnight` fields is re-rendered once a day, at local midnight.
 * `scene` fields only make sense inside a scene (hand angles); every other field also works in text, values and `when`.
 */
export type V3ClockFieldType = 'string' | 'integer' | 'number' | 'boolean'
export type V3ClockField = { type: V3ClockFieldType; cadence: 'minute' | 'midnight'; scene?: true; minimum?: number; maximum?: number }

export const v3ClockFields = {
  /** Hour hand angle in degrees, 0 at 12 o'clock. */
  hourAngle: { type: 'number', cadence: 'minute', scene: true },
  /** Minute hand angle in degrees. */
  minuteAngle: { type: 'number', cadence: 'minute', scene: true },
  /** Second hand angle; only as the pivot angle of a group with `sweep: 'second'`. */
  secondAngle: { type: 'number', cadence: 'minute', scene: true },
  /** The time as the household shows it, such as 10:42 or 3:42 pm. */
  shortTime: { type: 'string', cadence: 'minute' },
  /** The hour as the household shows it: two digits on a 24-hour clock (09), no leading zero on a 12-hour clock (9). */
  hours: { type: 'string', cadence: 'minute' },
  /** Two-digit minutes, 00–59. */
  minutes: { type: 'string', cadence: 'minute' },
  /** Hour of the day on a 24-hour clock, 0–23, whatever the household's setting. */
  hour: { type: 'integer', cadence: 'minute', minimum: 0, maximum: 23 },
  /** True from noon to 23:59. */
  pm: { type: 'boolean', cadence: 'minute' },
  /** The locale's AM or PM marker, such as am, PM or 午後. Present on 24-hour households too; show it with `h12`. */
  dayPeriod: { type: 'string', cadence: 'minute' },
  /** True when the household uses a 12-hour clock. */
  h12: { type: 'boolean', cadence: 'midnight' },
  /** Short weekday name, such as Tue. */
  weekday: { type: 'string', cadence: 'midnight' },
  /** Full weekday name, such as Tuesday. */
  weekdayLong: { type: 'string', cadence: 'midnight' },
  /** Position of today in the household's week, 0 on the first weekday (Monday or Sunday) to 6. */
  weekdayIndex: { type: 'integer', cadence: 'midnight', minimum: 0, maximum: 6 },
  /** Day of the month, 1–31. */
  day: { type: 'integer', cadence: 'midnight', minimum: 1, maximum: 31 },
  /** Month number, 1–12. */
  month: { type: 'integer', cadence: 'midnight', minimum: 1, maximum: 12 },
  /** Short month name, such as Dec. */
  monthShort: { type: 'string', cadence: 'midnight' },
  /** Full month name, such as December. */
  monthLong: { type: 'string', cadence: 'midnight' },
  /** Year, such as 2026. */
  year: { type: 'integer', cadence: 'midnight', minimum: 1, maximum: 9999 },
  /** ISO 8601 week number, 1–53. */
  week: { type: 'integer', cadence: 'midnight', minimum: 1, maximum: 53 },
  /** ISO weeks in this ISO week-numbering year, 52 or 53. */
  weeksInYear: { type: 'integer', cadence: 'midnight', minimum: 52, maximum: 53 },
  /** Day of the year, 1–366. */
  dayOfYear: { type: 'integer', cadence: 'midnight', minimum: 1, maximum: 366 },
  /** Days in this year, 365 or 366. */
  daysInYear: { type: 'integer', cadence: 'midnight', minimum: 365, maximum: 366 },
} as const satisfies Record<string, V3ClockField>
export type V3ClockFieldName = keyof typeof v3ClockFields

/** The field a `$clock.name` reference names, or undefined if there is no such field. */
export function clockField(ref: string): V3ClockField | undefined {
  const [scope, name, ...rest] = ref.split('.')
  if (scope !== '$clock' || !name || rest.length || !Object.hasOwn(v3ClockFields, name)) return
  return v3ClockFields[name as V3ClockFieldName]
}

/** ISO 8601 week number and weeks in that ISO year for a civil date. */
export function isoWeek(year: number, month: number, day: number): { week: number; weeksInYear: number } {
  const date = new Date(Date.UTC(year, month - 1, day))
  const weekday = (date.getUTCDay() + 6) % 7
  date.setUTCDate(date.getUTCDate() - weekday + 3) // Thursday of this week decides the ISO year
  const isoYear = date.getUTCFullYear()
  const firstThursday = new Date(Date.UTC(isoYear, 0, 4))
  firstThursday.setUTCDate(firstThursday.getUTCDate() - ((firstThursday.getUTCDay() + 6) % 7) + 3)
  const week = 1 + Math.round((date.getTime() - firstThursday.getTime()) / 604_800_000)
  // A year has 53 ISO weeks exactly when 28 December falls in week 53.
  const last = new Date(Date.UTC(isoYear, 11, 28))
  last.setUTCDate(last.getUTCDate() - ((last.getUTCDay() + 6) % 7) + 3)
  const weeksInYear = 1 + Math.round((last.getTime() - firstThursday.getTime()) / 604_800_000)
  return { week, weeksInYear }
}
