// Calendar range reports (HAK-238, Widget Framework docs 14 and 25). A widget asks for the civil dates it shows; the
// report says which dates it covers, whether the provider cut it short, and gives each event a stable ID. That lets a
// month grid tell "no events" from "no data" and give exact "+N" counts. Pure checks shared by the dev server,
// validation and the renderer.
import type { V2CapabilityContract, V2ValueSchema } from '../v2-capabilities.ts'
import { addDays, daysBetween, eventDays, isCivilDate, overlaps, spanRange, type CalendarSpan, type CivilDate, type CivilRange } from './calendar.ts'
import type { WidgetManifest } from './types.ts'

export const calendarSpans = ['upcoming', 'days3', 'week', 'month', 'twoMonths'] as const satisfies readonly CalendarSpan[]
/** Events and calendars a report may carry, within the 64 KiB worst-case report limit. */
/**
 * Report bounds. There is no product limit on calendars (P-HAK-17): `calendars` only bounds a report's size, as the
 * calendar path's length does (about 400 IDs).
 */
export const calendarCaps = { events: 80, calendars: 400, coverage: 8, days: 160 } as const
export const calendarRangeCapability = 'calendar.range.v1'
/** Capabilities whose reports combine, so an input of one may bind several resources (`multiple`, HAK-353). */
export const widgetCombinableCapabilities: ReadonlySet<string> = new Set([calendarRangeCapability])

/**
 * The colours a calendar can take (HAK-371): the theme's categorical paints, which read on the tile in light and dark.
 * Each calendar has one, set once by the Owner in Studio (or its provider's, or an automatic one), so the same calendar
 * keeps its colour in every widget. The renderer draws each token in the current appearance.
 */
export const calendarColors = ['amber', 'blue', 'red', 'green', 'purple', 'teal', 'pink', 'grey'] as const
export type CalendarColor = typeof calendarColors[number]
export const isCalendarColor = (value: unknown): value is CalendarColor => calendarColors.includes(value as CalendarColor)
/** Each colour's hue in degrees, for matching a provider's own colour; grey is for colours with little saturation. */
const colorHues: readonly [CalendarColor, number][] = [['amber', 40], ['red', 2], ['pink', 330], ['purple', 268], ['blue', 212], ['teal', 178], ['green', 130]]

/**
 * The palette colour nearest a provider's own (`#rrggbb`), such as a Google calendar's background colour: the closest
 * hue, or grey when the colour is close to grey. Undefined for anything that isn't a hex colour.
 */
export function nearestCalendarColor(hex: unknown): CalendarColor | undefined {
  if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) return
  const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255) as [number, number, number]
  const max = Math.max(r, g, b), min = Math.min(r, g, b), chroma = max - min
  if (chroma < 0.12) return 'grey'
  const hue = max === r ? 60 * (((g - b) / chroma + 6) % 6) : max === g ? 60 * ((b - r) / chroma + 2) : 60 * ((r - g) / chroma + 4)
  const distance = (to: number) => Math.min(Math.abs(hue - to), 360 - Math.abs(hue - to))
  return colorHues.reduce((best, entry) => distance(entry[1]) < distance(best[1]) ? entry : best)[0]
}

export type CalendarRangeEvent = {
  id: string
  title: string
  /** RFC 3339 instant with an offset, or a civil date for an all-day event. */
  start: string
  /** Exclusive. For an all-day event, the civil date after its last day. */
  end: string
  allDay: boolean
  location?: string | null
  /** The event's calendar: its place in `calendars`. */
  calendarIndex: number
  /** Its calendar's colour, filled in by the host from `calendars` (HAK-371), so `tone(item.color)` paints it. */
  color?: CalendarColor
}
/** One calendar of a report. `color` is the calendar's own (HAK-371); a report checked without one gets the palette's next. */
export type CalendarRangeCalendar = { name: string; holiday?: boolean; color?: CalendarColor }
export type CalendarRangeReport = {
  zone: string
  /** The civil dates this report answers for, half-open. */
  range: CivilRange
  /** Civil spans within range that the provider fully knows. Days outside are unknown, never empty. */
  coverage: CivilRange[]
  /** The provider hit maxItems: totals and remainders are unknown even inside coverage. */
  truncated: boolean
  maxItems: number
  asOf: string
  calendars: CalendarRangeCalendar[]
  events: CalendarRangeEvent[]
}
export type CalendarIssue = { code: string; path: string; message: string }

const civil: V2ValueSchema = { type: 'string', maxLength: 10 }
const color: V2ValueSchema = { type: 'string', maxLength: 8, enum: [...calendarColors] }
const civilSpan: V2ValueSchema = { type: 'object', properties: { start: civil, end: civil }, required: ['start', 'end'] }
export const calendarRangeContract: V2CapabilityContract = {
  report: {
    type: 'object',
    properties: {
      zone: { type: 'string', maxLength: 64 },
      range: civilSpan,
      coverage: { type: 'array', maxItems: calendarCaps.coverage, items: civilSpan },
      truncated: { type: 'boolean' },
      maxItems: { type: 'integer', minimum: 1, maximum: calendarCaps.events },
      asOf: { type: 'string', maxLength: 32 },
      calendars: { type: 'array', maxItems: calendarCaps.calendars, items: { type: 'object', properties: {
        name: { type: 'string', maxLength: 64 }, holiday: { type: 'boolean' }, color,
      }, required: ['name'] } },
      events: { type: 'array', maxItems: calendarCaps.events, items: { type: 'object', properties: {
        id: { type: 'string', maxLength: 32 },
        title: { type: 'string', maxLength: 80 },
        start: { type: 'string', maxLength: 32 },
        end: { type: 'string', maxLength: 32 },
        allDay: { type: 'boolean' },
        location: { type: 'string', maxLength: 48, nullable: true },
        calendarIndex: { type: 'integer', minimum: 0 },
        color,
      }, required: ['id', 'title', 'start', 'end', 'allDay', 'calendarIndex'] } },
    },
    required: ['zone', 'range', 'coverage', 'truncated', 'maxItems', 'asOf', 'calendars', 'events'],
  },
  actions: {},
}

// ---- Request negotiation ----
export type CalendarRangeRequest = { span: CalendarSpan; maxItems: number }
export type CalendarRangeOffer = { spans: readonly string[]; maxItems: number }
/** The effective request: a span the provider can answer, and no more items than it sends. Never a silent downgrade. */
export function negotiateCalendarRange(request: CalendarRangeRequest, offer: CalendarRangeOffer): { profile?: CalendarRangeRequest; issue?: CalendarIssue } {
  if (!offer.spans.includes(request.span)) return { issue: { code: 'CALENDAR_SPAN', path: '/span', message: `The source cannot cover a ${request.span} range.` } }
  if (!Number.isSafeInteger(request.maxItems) || request.maxItems < 1) return { issue: { code: 'CALENDAR_CAP', path: '/maxItems', message: 'Request at least one event.' } }
  const cap = Math.min(offer.maxItems, calendarCaps.events)
  if (cap < request.maxItems) return { issue: { code: 'CALENDAR_CAP', path: '/maxItems', message: `The source sends at most ${cap} events; the widget needs ${request.maxItems}.` } }
  return { profile: { ...request } }
}

// ---- Report check and normalisation ----
const offsetInstant = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/
const instantOf = (value: unknown) => typeof value === 'string' && offsetInstant.test(value) ? Date.parse(value) : NaN
const validZone = (zone: string) => {
  try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true } catch { return false }
}
const validSpan = (span: CivilRange | undefined) => !!span && isCivilDate(span.start) && isCivilDate(span.end) && span.start < span.end

function coalesce(spans: CivilRange[]): CivilRange[] {
  const out: CivilRange[] = []
  for (const span of [...spans].sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : 0)) {
    const last = out.at(-1)
    if (last && span.start <= last.end) out[out.length - 1] = { start: last.start, end: span.end > last.end ? span.end : last.end }
    else out.push({ ...span })
  }
  return out
}

/**
 * Check a report and return it normalised: coverage coalesced, exact duplicate events collapsed, events sorted by
 * first day, start instant, end and ID. Anything that would need guessing is an issue, never repaired: bad dates,
 * reversed spans, coverage outside the range, an all-day event with instants, conflicting duplicate IDs, events that
 * miss the range, an unknown calendar, or more events than maxItems.
 */
export function checkCalendarRange(raw: CalendarRangeReport): { report?: CalendarRangeReport; issues: CalendarIssue[] } {
  const issues: CalendarIssue[] = []
  const fail = (code: string, path: string, message: string) => { issues.push({ code, path, message }) }
  if (!raw || typeof raw !== 'object') return { issues: [{ code: 'CALENDAR_REPORT', path: '', message: 'Send a calendar range report.' }] }
  if (typeof raw.zone !== 'string' || !validZone(raw.zone)) fail('CALENDAR_ZONE', '/zone', 'Use an IANA time zone.')
  if (!validSpan(raw.range)) fail('CALENDAR_RANGE', '/range', 'Send a range of civil dates with start before end.')
  else if (daysBetween(raw.range.start, raw.range.end) > calendarCaps.days) fail('CALENDAR_RANGE', '/range', `Cover at most ${calendarCaps.days} days.`)
  if (!Number.isFinite(instantOf(raw.asOf))) fail('CALENDAR_INSTANT', '/asOf', 'Send asOf as an RFC 3339 instant with an offset.')
  if (!Number.isSafeInteger(raw.maxItems) || raw.maxItems < 1 || raw.maxItems > calendarCaps.events) fail('CALENDAR_CAP', '/maxItems', `Use 1 to ${calendarCaps.events}.`)
  if (issues.length) return { issues }
  const range = raw.range
  ;(raw.coverage ?? []).forEach((span, i) => {
    if (!validSpan(span)) fail('CALENDAR_COVERAGE', `/coverage/${i}`, 'Send coverage as civil dates with start before end.')
    else if (span.start < range.start || span.end > range.end) fail('CALENDAR_COVERAGE', `/coverage/${i}`, 'Keep coverage inside the range.')
  })
  const calendars = raw.calendars ?? []
  calendars.forEach((calendar, i) => {
    if (calendar?.color !== undefined && !isCalendarColor(calendar.color))
      fail('CALENDAR_COLOR', `/calendars/${i}/color`, `Use one of the calendar colours: ${calendarColors.join(', ')}.`)
  })
  const byId = new Map<string, { event: CalendarRangeEvent; key: string; days: CivilRange; at: number }>()
  ;(raw.events ?? []).forEach((event, i) => {
    const path = `/events/${i}`
    if (typeof event?.id !== 'string' || event.id.length === 0) return fail('CALENDAR_EVENT', path + '/id', 'Give every event a stable ID.')
    if (!Number.isInteger(event.calendarIndex) || event.calendarIndex < 0 || event.calendarIndex >= calendars.length)
      return fail('CALENDAR_EVENT', path + '/calendarIndex', 'Point at one of the report\'s calendars.')
    let days: CivilRange
    let at: number
    if (event.allDay) {
      if (!isCivilDate(event.start) || !isCivilDate(event.end)) return fail('CALENDAR_ALL_DAY', path, 'Send an all-day event as civil dates.')
      if (event.end <= event.start) return fail('CALENDAR_REVERSED', path, 'End an all-day event after it starts (the end is exclusive).')
      days = { start: event.start, end: event.end }
      at = Date.parse(event.start + 'T00:00:00Z')
    } else {
      const from = instantOf(event.start), to = instantOf(event.end)
      if (!Number.isFinite(from) || !Number.isFinite(to)) return fail('CALENDAR_INSTANT', path, 'Send timed events as RFC 3339 instants with an offset.')
      if (to < from) return fail('CALENDAR_REVERSED', path, 'End an event at or after its start.')
      days = eventDays(event, raw.zone)
      at = from
    }
    if (!overlaps(days, range)) return fail('CALENDAR_OUT_OF_RANGE', path, 'Send only events that touch the range.')
    const key = JSON.stringify([event.title, event.start, event.end, event.allDay, event.location ?? null, event.calendarIndex])
    const seen = byId.get(event.id)
    if (seen && seen.key !== key) return fail('CALENDAR_DUPLICATE', path + '/id', `Event ID ${event.id} is sent twice with different details.`)
    if (!seen) byId.set(event.id, { event, key, days, at })
  })
  if (byId.size > raw.maxItems) fail('CALENDAR_CAP', '/events', `${byId.size} events exceed maxItems ${raw.maxItems}; renegotiate rather than slicing.`)
  if (issues.length) return { issues }
  const events = [...byId.values()].sort((a, b) =>
    a.days.start < b.days.start ? -1 : a.days.start > b.days.start ? 1
      : a.event.allDay !== b.event.allDay ? (a.event.allDay ? -1 : 1)
      : a.at - b.at || (a.days.end < b.days.end ? -1 : a.days.end > b.days.end ? 1 : 0) || (a.event.id < b.event.id ? -1 : 1))
    .map(entry => entry.event)
  return { report: paintCalendarRange({ ...raw, coverage: coalesce(raw.coverage ?? []), calendars, events }), issues }
}

/**
 * A report with each calendar's colour (HAK-371): `colors[i]` when given (the resource's, as the Owner set it), else the
 * colour the calendar has, else the palette's next. Every event takes its calendar's colour, so a widget paints it with
 * `tone(item.color)` and the same calendar looks the same in every widget.
 */
export function paintCalendarRange(report: CalendarRangeReport, colors: readonly (CalendarColor | undefined)[] = []): CalendarRangeReport {
  const calendars = report.calendars.map((calendar, i) => ({ ...calendar, color: colors[i] ?? calendar.color ?? calendarColors[i % calendarColors.length]! }))
  return { ...report, calendars, events: report.events.map(event => ({ ...event, color: calendars[event.calendarIndex]?.color ?? calendarColors[0] })) }
}

/**
 * How much of `needed` a checked report covers. `exact` means counts and remainders inside `needed` are known: every
 * day is covered and the provider did not truncate.
 */
export function rangeCoverage(report: CalendarRangeReport, needed: CivilRange): { state: 'complete' | 'partial' | 'none'; exact: boolean; unknown: CivilRange[] } {
  const unknown: CivilRange[] = []
  let cursor: CivilDate = needed.start
  for (const span of report.coverage) {
    if (span.end <= cursor) continue
    if (span.start >= needed.end) break
    if (span.start > cursor) unknown.push({ start: cursor, end: span.start < needed.end ? span.start : needed.end })
    if (span.end > cursor) cursor = span.end
  }
  if (cursor < needed.end) unknown.push({ start: cursor, end: needed.end })
  const missing = unknown.reduce((days, span) => days + daysBetween(span.start, span.end), 0)
  const state = missing === 0 ? 'complete' : missing >= daysBetween(needed.start, needed.end) ? 'none' : 'partial'
  return { state, exact: state === 'complete' && !report.truncated, unknown }
}

/** True when `date` lies in one of the spans. */
export function inSpans(date: CivilDate, spans: readonly CivilRange[]): boolean {
  return spans.some(span => date >= span.start && date < span.end)
}


/**
 * The civil dates a host asks a provider for, for one calendar range input of a placed widget (HAK-322): the input's
 * span from today, widened to every month a `dateGrid` on that input can show with the widget's settings (a "Show:
 * next month" choice, say) and to every day a `fitList` with `days` keeps (Up Next's Days, HAK-354). Hosts fetch exactly
 * this, so a provider never guesses.
 */
export function calendarRequestRange(manifest: WidgetManifest, inputKey: string, settings: Record<string, unknown>,
  today: CivilDate, firstWeekday: number): CivilRange | undefined {
  const request = manifest.inputs[inputKey]?.range
  if (!request) return
  let range = spanRange(request.span, today, firstWeekday)
  const offsetOf = (month: unknown): number => {
    if (typeof month === 'number') return month
    const ref = month && typeof month === 'object' && 'ref' in month ? String((month as { ref: unknown }).ref) : ''
    const key = ref.startsWith('$settings.') ? ref.slice('$settings.'.length) : undefined
    const value = key === undefined ? 0 : key in settings ? settings[key] : manifest.settings[key]?.default
    return typeof value === 'number' && Number.isInteger(value) ? value : 0
  }
  const walk = (value: unknown) => {
    if (!value || typeof value !== 'object') return
    const node = value as { type?: unknown; source?: { ref?: unknown }; month?: unknown; days?: unknown }
    const own = typeof node.source?.ref === 'string' && node.source.ref.split('.')[0] === inputKey
    if (node.type === 'dateGrid' && own) {
      const month = spanRange('month', today, firstWeekday, offsetOf(node.month))
      range = { start: month.start < range.start ? month.start : range.start, end: month.end > range.end ? month.end : range.end }
    }
    if (node.type === 'fitList' && own && node.days !== undefined) {
      const days = offsetOf(node.days)
      const end = days > 0 ? addDays(today, Math.min(days, 31)) : range.end
      if (end > range.end) range = { ...range, end }
    }
    for (const child of Object.values(value)) walk(child)
  }
  walk(manifest.layouts)
  return range
}

// ---- Unbound and combined inputs (HAK-353) ----

/**
 * What an unbound optional calendar input shows: every day known and empty, so a month grid draws its dates and today,
 * and a list its empty state, without a loading or unavailable look.
 */
export function emptyCalendarRange(range: CivilRange, zone: string, maxItems: number, asOf: string): CalendarRangeReport {
  return { zone, range, coverage: [{ ...range }], truncated: false, maxItems, asOf, calendars: [], events: [] }
}

/** A report whose every calendar is a holidays calendar: the household's (P-HAK-17). Its days show as holidays. */
export function asHolidays(report: CalendarRangeReport): CalendarRangeReport {
  return { ...report, calendars: report.calendars.map(calendar => ({ ...calendar, holiday: true })) }
}

function intersect(left: readonly CivilRange[], right: readonly CivilRange[]): CivilRange[] {
  const out: CivilRange[] = []
  for (const a of left) for (const b of right) {
    const start = a.start > b.start ? a.start : b.start
    const end = a.end < b.end ? a.end : b.end
    if (start < end) out.push({ start, end })
  }
  return coalesce(out)
}

/**
 * One calendar of a combined input, in binding order: its name (the resource's label), its colour (the resource's,
 * HAK-371) and its checked report, if it answered.
 */
export type CalendarMergeSource = { name: string; color?: CalendarColor; report?: CalendarRangeReport; holiday?: boolean }

/**
 * Several calendars' checked reports for the same dates as one report (HAK-353, v2's combine for calendar ranges).
 * Each source is one calendar, in binding order, so `calendarIndex` is its place in the list; it keeps its own colour
 * (the palette's next when it has none), which every one of its events carries, and it is a holiday calendar when
 * `holiday` says so (the household's holidays calendar) or everything it reported is. Events keep their own IDs, an event two calendars share
 * shows once (the first calendar's), and a clash of IDs between different events is renamed. A day is covered only when
 * every calendar covers it, so a calendar that didn't answer leaves its days unknown rather than empty. Past `maxItems`
 * the earliest events stay and the report is truncated, as it is when any calendar was. Undefined when none answered.
 */
export function mergeCalendarRanges(sources: readonly CalendarMergeSource[], query: { range: CivilRange; maxItems: number; zone: string }): CalendarRangeReport | undefined {
  const answered = sources.filter(source => source.report)
  if (!answered.length) return
  if (sources.length === 1) {
    const painted = paintCalendarRange(answered[0]!.report!, [sources[0]!.color])
    return sources[0]!.holiday ? asHolidays(painted) : painted
  }
  const calendars = sources.map(({ name, color, report, holiday }, i): CalendarRangeCalendar => ({
    name: name.slice(0, 64) || 'Calendar',
    ...(holiday || (report?.calendars.length && report.calendars.every(calendar => calendar.holiday)) ? { holiday: true } : {}),
    color: color ?? calendarColors[i % calendarColors.length]!,
  }))
  const byId = new Map<string, { event: CalendarRangeEvent; key: string; days: CivilRange; at: number }>()
  let coverage: CivilRange[] = [{ ...query.range }]
  let truncated = false
  let asOf: string | undefined
  sources.forEach(({ report }, calendarIndex) => {
    coverage = intersect(coverage, report?.coverage ?? [])
    if (!report) return
    truncated ||= report.truncated
    if (asOf === undefined || Date.parse(report.asOf) < Date.parse(asOf)) asOf = report.asOf
    for (const original of report.events) {
      const event = { ...original, calendarIndex, color: calendars[calendarIndex]!.color }
      const key = JSON.stringify([event.title, event.start, event.end, event.allDay])
      const seen = byId.get(event.id)
      if (seen?.key === key) continue
      if (seen) event.id = `${calendarIndex}.${event.id}`.slice(0, 32)
      if (byId.has(event.id)) continue
      const days = eventDays(event, query.zone)
      byId.set(event.id, { event, key, days, at: event.allDay ? Date.parse(event.start + 'T00:00:00Z') : Date.parse(event.start) })
    }
  })
  const events = [...byId.values()].sort((a, b) =>
    a.days.start < b.days.start ? -1 : a.days.start > b.days.start ? 1
      : a.event.allDay !== b.event.allDay ? (a.event.allDay ? -1 : 1)
      : a.at - b.at || (a.days.end < b.days.end ? -1 : a.days.end > b.days.end ? 1 : 0) || a.event.calendarIndex - b.event.calendarIndex
      || (a.event.id < b.event.id ? -1 : 1))
    .map(entry => entry.event)
  return {
    zone: query.zone, range: { ...query.range }, coverage, truncated: truncated || events.length > query.maxItems,
    maxItems: query.maxItems, asOf: asOf!, calendars, events: events.slice(0, query.maxItems),
  }
}
