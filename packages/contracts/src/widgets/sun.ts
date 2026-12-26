/**
 * The host sun scope (`$sun`, doc 29 and HAK-302), from the household location. The host sends today's and the next
 * sunrise and sunset as instants; the renderer derives the rest from them and the host clock, so `daylight` and the
 * countdown stay live between updates. Every field is absent where the sun doesn't rise or set (polar day or night).
 */
export type WidgetSunField = { type: 'instant' | 'number' | 'integer' | 'string' | 'boolean'; cadence: 'minute' | 'midnight'; minimum?: number; maximum?: number }

export const widgetSunFields = {
  /** The next sunrise after now, an instant. Rolls to tomorrow once today's has passed. */
  nextRising: { type: 'instant', cadence: 'minute' },
  /** The next sunset after now, an instant. */
  nextSetting: { type: 'instant', cadence: 'minute' },
  /** Today's sunrise, an instant; it stays today's after it has passed. */
  rising: { type: 'instant', cadence: 'midnight' },
  /** Today's sunset, an instant. */
  setting: { type: 'instant', cadence: 'midnight' },
  /** Today's sunrise as a local hour of the day, such as 6.97 for 06:58, to place it on a dial or a curve. */
  riseHour: { type: 'number', cadence: 'midnight', minimum: 0, maximum: 24 },
  /** Today's sunset as a local hour of the day, such as 19.08. */
  setHour: { type: 'number', cadence: 'midnight', minimum: 0, maximum: 24 },
  /** Today's sunrise as the household shows a time, such as 06:58 or 6:58 am, for labels inside a scene. */
  riseTime: { type: 'string', cadence: 'midnight' },
  /** Today's sunset as the household shows a time, such as 19:05. */
  setTime: { type: 'string', cadence: 'midnight' },
  /** True between today's sunrise and sunset. */
  daylight: { type: 'boolean', cadence: 'minute' },
  /** Whole minutes until the next sunrise or sunset, whichever comes first, rounded down. */
  minutesToNext: { type: 'integer', cadence: 'minute', minimum: 0, maximum: 2880 },
  /** That wait in the display's language, such as "8 h 16 m" or "45 m". */
  untilNext: { type: 'string', cadence: 'minute' },
} as const satisfies Record<string, WidgetSunField>
export type WidgetSunFieldName = keyof typeof widgetSunFields

/** The field a `$sun.name` reference names, or undefined if there is no such field. */
export function sunField(ref: string): WidgetSunField | undefined {
  const [scope, name, ...rest] = ref.split('.')
  if (scope !== '$sun' || !name || rest.length || !Object.hasOwn(widgetSunFields, name)) return
  return widgetSunFields[name as WidgetSunFieldName]
}

/** What the host sends for `$sun`: instants, null where the sun doesn't rise or set. */
export type WidgetHostSun = { nextRising: string | null; nextSetting: string | null; rising?: string | null; setting?: string | null }

/** One local day of a household's sun table: its sunrise and sunset instants, null where the sun doesn't rise or set. */
export type WidgetSunDay = { date: string; rising: string | null; setting: string | null }

export const localDate = (at: number, timeZone: string) => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at)
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? ''
  return part('year') + '-' + part('month') + '-' + part('day')
}

/**
 * `$sun` at an instant from the household's sun table (HAK-322): today's sunrise and sunset, and the next of each
 * after `now`. A display keeps the table with its settings, so the scope stays right offline until the table runs out.
 */
export function sunAt(days: readonly WidgetSunDay[], now: number, timeZone: string): WidgetHostSun {
  const today = days.find(day => day.date === localDate(now, timeZone))
  const next = (field: 'rising' | 'setting') => days.map(day => day[field]).find(at => at !== null && Date.parse(at) > now) ?? null
  return { rising: today?.rising ?? null, setting: today?.setting ?? null, nextRising: next('rising'), nextSetting: next('setting') }
}
