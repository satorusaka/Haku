/**
 * The host clock scope (`$clock`, HAK-287). Every field comes from the host's civil time in the household time zone,
 * locale, hour cycle and first weekday; widgets never read the device clock. `cadence` says how often a field can
 * change: a widget that reads only `midnight` fields is re-rendered once a day, at local midnight.
 * `scene` fields only make sense inside a scene (hand angles); every other field also works in text, values and `when`.
 */
export type WidgetClockFieldType = 'string' | 'integer' | 'number' | 'boolean' | 'instant'
type Scalar = { type: WidgetClockFieldType; minimum?: number; maximum?: number }
export type WidgetClockField = (Scalar | { type: 'array'; items: Readonly<Record<string, Scalar>>; length: number }) & { cadence: 'minute' | 'midnight'; scene?: true }

/** One day of `$clock.week` (HAK-302), read as `$item.*` in a `fitList` over the week. */
export const widgetClockWeekDay = {
  /** Short weekday name, such as Tue. */
  weekday: { type: 'string' },
  /** Full weekday name, such as Tuesday. */
  weekdayLong: { type: 'string' },
  /** The first two letters of the short name, such as Tu (ja 火), for narrow week columns. */
  weekdayMin: { type: 'string' },
  /** The locale's narrow weekday, such as T. Several days can share one. */
  narrow: { type: 'string' },
  /** Day of the month, 1–31; the week can cross into the next or previous month. */
  day: { type: 'integer', minimum: 1, maximum: 31 },
  /** Month number of that day, 1–12. */
  month: { type: 'integer', minimum: 1, maximum: 12 },
  /** True for today. */
  today: { type: 'boolean' },
  /** True for the days of this week before today. */
  past: { type: 'boolean' },
  /** True on the locale's weekend days (Saturday and Sunday in most regions). */
  weekend: { type: 'boolean' },
} as const satisfies Record<string, Scalar>

export const widgetClockFields = {
  /** Hour hand angle in degrees, 0 at 12 o'clock. */
  hourAngle: { type: 'number', cadence: 'minute', scene: true },
  /** Minute hand angle in degrees. */
  minuteAngle: { type: 'number', cadence: 'minute', scene: true },
  /** Second hand angle; only as the pivot angle of a group with `sweep: 'second'`. */
  secondAngle: { type: 'number', cadence: 'minute', scene: true },
  /** Now as an instant, to compare a time with in a condition (HAK-705). */
  now: { type: 'instant', cadence: 'minute' },
  /** Today as a whole day, such as 2026-12-26, to compare a day with in a condition (HAK-736). */
  today: { type: 'instant', cadence: 'midnight' },
  /** The time as the household shows it, such as 10:42 or 3:42 pm. */
  shortTime: { type: 'string', cadence: 'minute' },
  /** The hour as the household shows it: two digits on a 24-hour clock (09), no leading zero on a 12-hour clock (9). */
  hours: { type: 'string', cadence: 'minute' },
  /** Two-digit minutes, 00–59. */
  minutes: { type: 'string', cadence: 'minute' },
  /** Minutes past the hour as a number, 0–59. */
  minute: { type: 'integer', cadence: 'minute', minimum: 0, maximum: 59 },
  /** Minutes since local midnight, 0–1439, for countdowns and placing now on a 24-hour dial or curve. */
  minuteOfDay: { type: 'integer', cadence: 'minute', minimum: 0, maximum: 1439 },
  /** The time in words, such as "Just after twenty to eleven" (English households; other locales show `shortTime`). */
  words: { type: 'string', cadence: 'minute' },
  /** The time as a sentence, such as "It’s just after twenty to eleven" (English households; others show `shortTime`). */
  wordsSentence: { type: 'string', cadence: 'minute' },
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
  /** Two-digit day of the month, 01–31, a digit string that rolls like `minutes`. */
  dayPadded: { type: 'string', cadence: 'midnight' },
  /** The date in words, such as "Tuesday, the fifteenth of December" (English households; other locales write the
   * locale's long weekday, day and month, such as 12月15日火曜日). */
  dateWords: { type: 'string', cadence: 'midnight' },
  /** The first part of `dateWords` for a two-line setting, such as "Tuesday, the fifteenth" (other locales: the whole
   * date). */
  dateWordsDay: { type: 'string', cadence: 'midnight' },
  /** The rest of `dateWords`, such as "of December" (empty in other locales). */
  dateWordsMonth: { type: 'string', cadence: 'midnight' },
  /** Days in this month, 28–31. */
  daysInMonth: { type: 'integer', cadence: 'midnight', minimum: 28, maximum: 31 },
  /** This week's seven days in the household's week order (it starts on the household's first weekday). Lay it out
   * with a `fitList`; each day's fields are in `widgetClockWeekDay`. */
  week: { type: 'array', cadence: 'midnight', items: widgetClockWeekDay, length: 7 },
  /** Month number, 1–12. */
  month: { type: 'integer', cadence: 'midnight', minimum: 1, maximum: 12 },
  /** Short month name, such as Dec. */
  monthShort: { type: 'string', cadence: 'midnight' },
  /** Full month name, such as December. */
  monthLong: { type: 'string', cadence: 'midnight' },
  /** Year, such as 2026. */
  year: { type: 'integer', cadence: 'midnight', minimum: 1, maximum: 9999 },
  /** ISO 8601 week number, 1–53. */
  weekNumber: { type: 'integer', cadence: 'midnight', minimum: 1, maximum: 53 },
  /** ISO weeks in this ISO week-numbering year, 52 or 53. */
  weeksInYear: { type: 'integer', cadence: 'midnight', minimum: 52, maximum: 53 },
  /** Day of the year, 1–366. */
  dayOfYear: { type: 'integer', cadence: 'midnight', minimum: 1, maximum: 366 },
  /** Days in this year, 365 or 366. */
  daysInYear: { type: 'integer', cadence: 'midnight', minimum: 365, maximum: 366 },
} as const satisfies Record<string, WidgetClockField>
export type WidgetClockFieldName = keyof typeof widgetClockFields

/** The field a `$clock.name` reference names, or undefined if there is no such field. One day of the week reads as
 * `$clock.week.<0–6>.<field>`, for strips and columns laid out by position rather than as a list. */
export function clockField(ref: string): WidgetClockField | undefined {
  const [scope, name, ...rest] = ref.split('.')
  if (scope !== '$clock' || !name || !Object.hasOwn(widgetClockFields, name)) return
  if (name === 'week' && rest.length === 2 && /^[0-6]$/.test(rest[0]!) && Object.hasOwn(widgetClockWeekDay, rest[1]!))
    return { ...widgetClockWeekDay[rest[1] as keyof typeof widgetClockWeekDay], cadence: 'midnight' }
  if (rest.length) return
  return widgetClockFields[name as WidgetClockFieldName]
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
