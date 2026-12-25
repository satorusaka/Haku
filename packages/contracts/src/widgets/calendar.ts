/**
 * Shared calendar date and lane planner (doc 14, doc 25 step 2).
 *
 * Pure functions over civil dates (`YYYY-MM-DD`) and instants. Studio, Display and the
 * validator all call this module, so a month grid, its lanes and its "+N" counts are the
 * same everywhere. Days are always civil: the planner never adds 24 hours to cross midnight,
 * so DST days keep their real length. Every range is half-open: [start, end).
 */

export type CivilDate = string
export type CivilRange = { readonly start: CivilDate; readonly end: CivilDate }
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6

/** What the planner needs from an event. `start` and `end` are ISO instants, or civil dates for all-day events. */
export type PlannerEvent = {
  readonly id: string
  readonly start: string
  readonly end: string
  readonly allDay: boolean
}

const civilPattern = /^(\d{4})-(\d{2})-(\d{2})$/
const dayMs = 86_400_000

export function isCivilDate(value: unknown): value is CivilDate {
  if (typeof value !== 'string') return false
  const match = civilPattern.exec(value)
  if (!match) return false
  const date = new Date(Date.UTC(+match[1]!, +match[2]! - 1, +match[3]!))
  return date.toISOString().slice(0, 10) === value
}

function utcDay(date: CivilDate): number {
  if (!isCivilDate(date)) throw new RangeError(`Invalid civil date: ${date}`)
  return Date.parse(date + 'T00:00:00Z')
}

/** Civil date arithmetic. Works on calendar days, independent of any time zone. */
export function addDays(date: CivilDate, days: number): CivilDate {
  return new Date(utcDay(date) + days * dayMs).toISOString().slice(0, 10)
}

/** Whole civil days from `a` to `b`. */
export function daysBetween(a: CivilDate, b: CivilDate): number {
  return Math.round((utcDay(b) - utcDay(a)) / dayMs)
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(date: CivilDate): Weekday {
  return new Date(utcDay(date)).getUTCDay() as Weekday
}

export function isWeekend(date: CivilDate): boolean {
  const day = weekdayOf(date)
  return day === 0 || day === 6
}

export function startOfWeek(date: CivilDate, firstWeekday: number): CivilDate {
  return addDays(date, -((weekdayOf(date) - firstWeekday + 7) % 7))
}

export function monthOf(date: CivilDate): string {
  return date.slice(0, 7)
}

/** First day of the month `offset` months from the month containing `date`. */
export function addMonths(date: CivilDate, offset: number): CivilDate {
  const [year, month] = date.split('-').map(Number) as [number, number]
  const first = new Date(Date.UTC(year, month - 1 + offset, 1))
  return first.toISOString().slice(0, 10)
}

const partsCache = new Map<string, Intl.DateTimeFormat>()
function zoneParts(instant: number, zone: string) {
  let format = partsCache.get(zone)
  if (!format) {
    format = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    })
    partsCache.set(zone, format)
  }
  const parts = Object.fromEntries(format.formatToParts(instant).map(part => [part.type, part.value]))
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    midnight: parts.hour === '00' && parts.minute === '00' && parts.second === '00' && instant % 1000 === 0,
  }
}

/** The civil date of an instant in a zone. A civil date passes through unchanged. */
export function civilDateOf(value: string | number, zone: string): CivilDate {
  if (typeof value === 'string' && isCivilDate(value)) return value
  const instant = typeof value === 'number' ? value : Date.parse(value)
  if (!Number.isFinite(instant)) throw new RangeError(`Invalid instant: ${value}`)
  return zoneParts(instant, zone).date
}

/**
 * The civil days an event paints, as a half-open range.
 *
 * All-day ends are exclusive civil dates (Dec 12–15 paints 12, 13 and 14). A timed event paints
 * every day it intersects: one that ends exactly at local midnight does not paint the next day
 * (23:30–00:00 paints only the first day). A zero-length event paints its start day.
 */
export function eventDays(event: Pick<PlannerEvent, 'start' | 'end' | 'allDay'>, zone: string): CivilRange {
  const start = civilDateOf(event.start, zone)
  if (event.allDay) {
    const end = civilDateOf(event.end, zone)
    return { start, end: daysBetween(start, end) > 0 ? end : addDays(start, 1) }
  }
  const from = Date.parse(event.start)
  const to = Date.parse(event.end)
  if (!Number.isFinite(from) || !Number.isFinite(to)) throw new RangeError('Invalid event instant')
  if (to <= from) return { start, end: addDays(start, 1) }
  const last = zoneParts(to, zone)
  return { start, end: last.midnight ? last.date : addDays(last.date, 1) }
}

/** Half-open ranges overlap iff each starts before the other ends. */
export function overlaps(a: CivilRange, b: CivilRange): boolean {
  return a.start < b.end && a.end > b.start
}

/** Every civil date in a half-open range. */
export function daysIn(range: CivilRange): CivilDate[] {
  const count = daysBetween(range.start, range.end)
  return Array.from({ length: Math.max(0, count) }, (_, i) => addDays(range.start, i))
}

export type MonthGrid = {
  /** First day of the month. */
  readonly month: CivilDate
  /** The whole grid as a half-open range, including adjacent-month days. */
  readonly range: CivilRange
  readonly weeks: readonly (readonly CivilDate[])[]
}

/**
 * Weeks covering a month. `fit` (the default) returns only the weeks that hold days of the month (4–6), so a
 * five-week month draws five taller rows. `six` always returns six weeks, for a grid that must keep one shape.
 */
export function monthGrid(date: CivilDate, firstWeekday: number, rows: 'fit' | 'six' = 'fit'): MonthGrid {
  const month = addMonths(date, 0)
  const next = addMonths(date, 1)
  const start = startOfWeek(month, firstWeekday)
  const count = rows === 'six' ? 6 : Math.ceil(daysBetween(start, next) / 7)
  const weeks = Array.from({ length: count }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d)))
  return { month, range: { start, end: addDays(start, count * 7) }, weeks }
}

export type CalendarSpan = 'upcoming' | 'days3' | 'week' | 'month' | 'twoMonths'

/**
 * The civil range a widget shows for a span, from today. `offset` moves by whole months for
 * month spans and by whole weeks for `week`. Month spans include adjacent-month days so the
 * request covers every visible cell. `upcoming` looks a month ahead, as Up Next's larger sizes need.
 */
export function spanRange(span: CalendarSpan, today: CivilDate, firstWeekday: number, offset = 0, upcomingDays = 31): CivilRange {
  switch (span) {
    case 'upcoming': return { start: today, end: addDays(today, upcomingDays) }
    case 'days3': return { start: today, end: addDays(today, 3) }
    case 'week': {
      const start = addDays(startOfWeek(today, firstWeekday), offset * 7)
      return { start, end: addDays(start, 7) }
    }
    // Month ranges always cover six weeks, so any grid of the month (fit or six rows) has its data.
    case 'month': return monthGrid(addMonths(today, offset), firstWeekday, 'six').range
    case 'twoMonths': {
      const first = monthGrid(addMonths(today, offset), firstWeekday, 'six').range
      const second = monthGrid(addMonths(today, offset + 1), firstWeekday, 'six').range
      return { start: first.start, end: second.end }
    }
  }
}

export type Segment = {
  readonly id: string
  /** Column of the first painted day in this row, from 0. */
  readonly column: number
  /** Number of painted days in this row. */
  readonly span: number
  readonly lane: number
  /** The event started before this row. */
  readonly continuesBefore: boolean
  /** The event continues after this row. */
  readonly continuesAfter: boolean
}

type Placed = { id: string; days: CivilRange; duration: number }

/**
 * Pack events into lanes, one row of days at a time (a week, or the columns of a 3 Days view).
 *
 * Clip each event to the row. Continuations go first, then earlier start, longer duration and
 * ID. A continuation keeps the lane it had in the previous row when that lane is free there;
 * anything else takes the lowest free lane. Rows are consecutive, as month weeks are.
 */
export function packLanes(rows: readonly (readonly CivilDate[])[], events: readonly PlannerEvent[], zone: string): Segment[][] {
  const placed = dedupe(events).map(event => {
    const days = eventDays(event, zone)
    return { id: event.id, days, duration: daysBetween(days.start, days.end) }
  })
  let previous = new Map<string, number>()
  return rows.map(row => {
    if (row.length === 0) return []
    const range = { start: row[0]!, end: addDays(row[row.length - 1]!, 1) }
    const inRow = placed.filter(event => overlaps(event.days, range))
      .sort((a, b) => order(a, b, range.start))
    const occupied: boolean[][] = []
    const free = (lane: number, from: number, to: number) => {
      for (let c = from; c < to; c += 1) if (occupied[lane]?.[c]) return false
      return true
    }
    const segments = inRow.map(event => {
      const from = Math.max(0, daysBetween(range.start, event.days.start))
      const to = Math.min(row.length, daysBetween(range.start, event.days.end))
      const prior = previous.get(event.id)
      let lane = prior !== undefined && event.days.start < range.start && free(prior, from, to) ? prior : 0
      if (lane !== prior) while (!free(lane, from, to)) lane += 1
      occupied[lane] ??= []
      for (let c = from; c < to; c += 1) occupied[lane]![c] = true
      return {
        id: event.id, column: from, span: to - from, lane,
        continuesBefore: event.days.start < range.start, continuesAfter: event.days.end > range.end,
      }
    })
    previous = new Map(segments.map(segment => [segment.id, segment.lane]))
    return segments
  })
}

function order(a: Placed, b: Placed, rowStart: CivilDate): number {
  const carriedA = a.days.start < rowStart
  const carriedB = b.days.start < rowStart
  if (carriedA !== carriedB) return carriedA ? -1 : 1
  if (a.days.start !== b.days.start) return a.days.start < b.days.start ? -1 : 1
  if (a.duration !== b.duration) return b.duration - a.duration
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

function dedupe<T extends { id: string }>(events: readonly T[]): T[] {
  const seen = new Set<string>()
  return events.filter(event => !seen.has(event.id) && !!seen.add(event.id))
}

export type DayCell = {
  readonly date: CivilDate
  /** Distinct events painting this day. */
  readonly count: number
  /** Lanes drawn in this cell: all slots, or one fewer when the last slot holds "+N". */
  readonly lanes: number
  /** Distinct events painting this day that are not drawn, for "+N". */
  readonly hidden: number
  /** Outside the report's coverage: never show such a day as empty. */
  readonly unknown: boolean
}

/**
 * Per-cell counts for one row of packed segments, when `slots` lane rows fit in a cell.
 *
 * A cell whose events all fit shows every lane. A cell that overflows gives its last slot to a
 * "+N" label, as month views do, so it shows `slots - 1` lanes and N counts every other event.
 */
export function rowCells(row: readonly CivilDate[], segments: readonly Segment[], slots: number, coverage?: CivilRange): DayCell[] {
  return row.map((date, column) => {
    const here = segments.filter(segment => column >= segment.column && column < segment.column + segment.span)
    const overflows = here.some(segment => segment.lane >= slots)
    const shown = overflows ? Math.max(0, slots - 1) : slots
    return {
      date,
      count: here.length,
      lanes: shown,
      hidden: here.filter(segment => segment.lane >= shown).length,
      unknown: coverage ? !(date >= coverage.start && date < coverage.end) : false,
    }
  })
}

/** Number of lanes a row needs. */
export function laneCount(segments: readonly Segment[]): number {
  return segments.reduce((most, segment) => Math.max(most, segment.lane + 1), 0)
}

/** The most events a day's timeline draws. */
export const widgetTimelineEvents = 24

export type TimelineBlock = {
  readonly id: string
  /** Minutes since local midnight, clipped to the day and the hours shown. */
  readonly start: number
  readonly end: number
  /** Its column among the events it overlaps, from 0, and how many columns they share. */
  readonly lane: number
  readonly lanes: number
  readonly past: boolean
  readonly now: boolean
}
export type DayTimelinePlan = { readonly from: number; readonly to: number; readonly now: number; readonly blocks: readonly TimelineBlock[] }

/** Minutes since local midnight by the wall clock, so 14:00 is always 840, whatever the clocks did that night. */
export function minutesOfDay(instant: number, zone: string): number {
  const [hour, minute] = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(instant).split(':').map(Number) as [number, number]
  return hour * 60 + minute
}

/**
 * Today's timed events against the hours. `hours` is the least the day covers. It starts earlier for an hour before now
 * and for an event that isn't over, and ends later for the last event. What was over before the first hour is left out.
 * `least` is the shortest block in minutes, so short events that would touch when drawn get lanes of their own.
 */
export function planDayTimeline(events: readonly PlannerEvent[], now: number, zone: string, hours: readonly [number, number] = [8, 21], least = 0): DayTimelinePlan {
  const today = civilDateOf(now, zone)
  const minute = minutesOfDay(now, zone)
  const timed = dedupe(events).filter(event => !event.allDay && overlaps(eventDays(event, zone), { start: today, end: addDays(today, 1) })).map(event => {
    const from = Date.parse(event.start), to = Date.parse(event.end)
    const start = civilDateOf(event.start, zone) < today ? 0 : minutesOfDay(from, zone)
    const end = civilDateOf(event.end, zone) > today ? 1440 : Math.max(start, minutesOfDay(to, zone))
    return { id: event.id, start, end, past: to <= now, now: from <= now && now < to }
  })
  const first = Math.min(hours[0] * 60, Math.max(0, minute - 60), ...timed.filter(event => !event.past).map(event => event.start))
  const from = Math.floor(first / 60) * 60
  const shown = timed.filter(event => event.end > from || (event.start === event.end && event.start >= from))
    .sort((a, b) => a.start - b.start || b.end - a.end || (a.id < b.id ? -1 : 1)).slice(0, widgetTimelineEvents)
  const to = Math.min(1440, Math.ceil(Math.max(hours[1] * 60, minute, ...shown.map(event => event.end)) / 60) * 60)
  // Events that overlap, directly or through another, share the width in equal lanes.
  const blocks: TimelineBlock[] = []
  let group: Omit<TimelineBlock, 'lanes'>[] = [], ends = -1
  const close = () => {
    const lanes = Math.max(0, ...group.map(block => block.lane + 1))
    blocks.push(...group.map(block => ({ ...block, lanes })))
    group = []
  }
  const drawnEnd = (block: { start: number; end: number }) => Math.max(block.end, block.start + least)
  for (const event of shown) {
    const block = { ...event, start: Math.max(from, event.start) }
    if (block.start >= ends) { close(); ends = -1 }
    const taken = new Set(group.filter(other => drawnEnd(other) > block.start).map(other => other.lane))
    let lane = 0
    while (taken.has(lane)) lane += 1
    group.push({ ...block, lane })
    ends = Math.max(ends, drawnEnd(block))
  }
  close()
  return { from, to, now: minute, blocks }
}
