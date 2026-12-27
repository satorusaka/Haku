// What a calendar file (iCalendar, RFC 5545) has on the asked dates (HAK-551). Runs in calendar-worker.ts, away from the
// server, because the file comes from outside and a real one takes far more work than the sandbox allows.
//
// Repeating events are worked out in local time, as plain milliseconds with no zone ("wall" below), and turned into
// instants at the end, so 9 AM stays 9 AM across a clock change.
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { Script, createContext } from 'node:vm'

// The parts of ical.js used here. Its own type declarations don't pass this repository's type check.
type Time = { year: number; month: number; day: number; hour: number; minute: number; second: number }
type Rule = { freq: string; interval: number; count: number | null; iterator: (start: Time) => { next: () => Time | null } }
const ICAL = createRequire(import.meta.url)('ical.js') as {
  Time: new (parts: Time & { isDate: boolean }) => Time
  Recur: { fromString: (text: string) => Rule }
  Duration: { fromString: (text: string) => { toSeconds: () => number } }
  Timezone: new (component: object) => { utcOffset: (time: Time) => number }
  Component: new (parsed: unknown) => object
  parse: (text: string) => unknown
}

/** Dates (`2026-12-22`, midnight in `zone`) or instants. The end is exclusive. */
export type CalendarQuery = { start: string; end: string; zone: string; maxItems: number }
export type CalendarFileEvent = {
  /** The same for the same event on the same date, however often the file is read. */
  id: string
  title: string
  /** Instants. An all-day event starts and ends at midnight in the asked zone, and has its dates too. The end is exclusive. */
  start: string
  end: string
  allDay: boolean
  startDate?: string
  endDate?: string
  location: string | null
}
export type CalendarFile = { name: string | null; events: CalendarFileEvent[]; truncated: boolean }

const minute = 60_000, day = 86_400_000
/** Dates may be off by a zone's whole offset before they are converted, so early checks leave this much room. */
const slack = 2 * day
/** The longest one event's rule may take. A rule that never matches would run for ever. */
const ruleMs = 300
/** The longest all the rules in a file may take together. Repeating events after that show only their first date. */
const rulesMs = 4000
/** The most dates one event gets, which is more than any report carries. */
const instancesMax = 2000

export type Line = { name: string; params: Map<string, string>; value: string }
export type Stamp = { wall: number; date: boolean; utc: boolean }
export type Zone = { toInstant: (wall: number) => number; toWall: (instant: number) => number }
type RawEvent = { lines: Line[] }

/** One event, or one changed date of a repeating event. */
type Entry = {
  uid: string
  start: Stamp
  zone: Zone
  /** Milliseconds: whole days for an all-day event, real time for the rest. */
  length: number
  allDay: boolean
  title: string
  location: string | null
  cancelled: boolean
  raw: RawEvent
}

const kept = new Set(['UID', 'SUMMARY', 'LOCATION', 'STATUS', 'DTSTART', 'DTEND', 'DURATION', 'RRULE', 'RDATE', 'EXDATE', 'RECURRENCE-ID', 'X-MICROSOFT-CDO-ALLDAYEVENT'])

export function readLine(text: string): Line | null {
  let colon = -1, quoted = false
  for (let at = 0; at < text.length; at++) {
    const character = text.charCodeAt(at)
    if (character === 34) quoted = !quoted
    else if (character === 58 && !quoted) { colon = at; break }
  }
  if (colon < 1) return null
  const params = new Map<string, string>()
  const [name, ...given] = text.slice(0, colon).match(/(?:[^;"]|"[^"]*")+/g) ?? []
  if (!name) return null
  for (const param of given) {
    const equals = param.indexOf('=')
    if (equals > 0) params.set(param.slice(0, equals).toUpperCase(), param.slice(equals + 1).replaceAll('"', ''))
  }
  return { name: name.toUpperCase(), params, value: text.slice(colon + 1) }
}

const lineOf = (event: RawEvent, name: string) => event.lines.find(line => line.name === name)

export function plain(value: string | undefined, max: number) {
  const text = (value ?? '').replace(/\\([nN,;\\])/g, (_whole, character: string) => /n/i.test(character) ? ' ' : character)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim()
  return text ? [...text].slice(0, max).join('') : null
}

const stampPattern = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/i
export function readStamp(value: string): Stamp | null {
  const match = stampPattern.exec(value.trim())
  if (!match) return null
  const [year, month, date, hour, minutes, second] = match.slice(1, 7).map(part => Number(part ?? 0)) as [number, number, number, number, number, number]
  const wall = Date.UTC(year, month - 1, date, hour, minutes, second)
  const read = new Date(wall)
  if (year < 1000 || read.getUTCMonth() !== month - 1 || read.getUTCDate() !== date || hour > 23 || minutes > 59 || second > 59) return null
  return { wall, date: match[4] === undefined, utc: match[7] !== undefined }
}

export const utc: Zone = { toInstant: wall => wall, toWall: instant => instant }

/** A zone from its offset at an instant. A time the clocks repeat is the first of the two; one they skip uses the offset before. */
function zoneOf(offsetAt: (instant: number) => number): Zone {
  return {
    toWall: instant => instant + offsetAt(instant),
    toInstant(wall) {
      const before = offsetAt(wall - day)
      if (offsetAt(wall - before) === before) return wall - before
      const after = offsetAt(wall + day)
      return offsetAt(wall - after) === after ? wall - after : wall - before
    },
  }
}

const named = new Map<string, Zone | null>()
/** A zone by its IANA name, or null when nobody knows it. */
export function namedZone(name: string): Zone | null {
  if (/^(utc|gmt|z)$/i.test(name)) return utc
  const known = named.get(name)
  if (known !== undefined) return known
  let zone: Zone | null = null
  try {
    const format = new Intl.DateTimeFormat('en-US', { timeZone: name, hourCycle: 'h23', era: 'short', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
    // Offsets change on quarter hours, so one reading serves the whole quarter.
    const offsets = new Map<number, number>()
    zone = zoneOf(instant => {
      const quarter = Math.floor(instant / (15 * minute))
      let offset = offsets.get(quarter)
      if (offset === undefined) {
        const at = quarter * 15 * minute
        const parts = Object.fromEntries(format.formatToParts(at).map(({ type, value }) => [type, Number(value)])) as Record<string, number>
        offset = Date.UTC(parts.year!, parts.month! - 1, parts.day, parts.hour, parts.minute, parts.second) - at
        if (offsets.size > 50_000) offsets.clear()
        offsets.set(quarter, offset)
      }
      return offset
    })
  } catch { /* not a zone name */ }
  if (named.size > 500) named.clear()
  named.set(name, zone)
  return zone
}

const timeOf = (wall: number, isDate = false) => {
  const at = new Date(wall)
  return new ICAL.Time({ year: at.getUTCFullYear(), month: at.getUTCMonth() + 1, day: at.getUTCDate(), hour: at.getUTCHours(), minute: at.getUTCMinutes(), second: at.getUTCSeconds(), isDate })
}
const wallOf = (time: Time) => Date.UTC(time.year, time.month - 1, time.day, time.hour, time.minute, time.second)

/** A zone the file describes itself, as Outlook does for names of its own. */
function describedZone(text: string): Zone | null {
  try {
    const zone = new ICAL.Timezone(new ICAL.Component(ICAL.parse(text)))
    // ical.js answers for a local time. Asking with the last answer applied settles on the offset at the instant.
    return zoneOf(instant => {
      const first = zone.utcOffset(timeOf(instant)) * 1000
      return zone.utcOffset(timeOf(instant + first)) * 1000
    })
  } catch { return null }
}

/** Runs one rule with a time limit, which stops even a loop inside ical.js. */
const limited = { run: () => {} }
const limitedContext = createContext(limited)
const limitedRun = new Script('run()')
function withinTime(run: () => void, left: number) {
  if (left < 1) return
  limited.run = run
  try { limitedRun.runInContext(limitedContext, { timeout: Math.min(ruleMs, Math.ceil(left)) }) } catch { /* what it found so far stands */ }
}

const unitMs: Record<string, number> = { SECONDLY: 1000, MINUTELY: minute, HOURLY: 60 * minute, DAILY: day, WEEKLY: 7 * day }

/** Local times a rule gives between `from` and `to`, in order. */
export function ruleTimes(text: string, entry: Pick<Entry, 'start' | 'zone' | 'allDay'>, from: number, to: number, left: number, most = instancesMax): number[] {
  const times: number[] = []
  let rule: Rule
  let until = Infinity
  let limitText: string | undefined
  try {
    rule = ICAL.Recur.fromString(text.replace(/(?:^|;)UNTIL=([^;]*)/i, (_whole, value: string) => { limitText = value; return '' }).replace(/^;/, ''))
  } catch { return times }
  if (limitText !== undefined) {
    const limit = readStamp(limitText)
    if (!limit) return times
    if (entry.allDay) until = Math.floor(limit.wall / day) * day
    else until = limit.date ? limit.wall + day - 1 : limit.utc ? entry.zone.toWall(limit.wall) : limit.wall
  }
  // Without a count, start close to the asked dates instead of stepping through years.
  let start = entry.start.wall
  const step = (unitMs[rule.freq] ?? 0) * rule.interval
  if (!rule.count && step > 0 && from > start) start += Math.max(0, Math.floor((from - start) / step) - 1) * step
  withinTime(() => {
    const iterator = rule.iterator(timeOf(start, entry.allDay))
    for (let next = iterator.next(); next; next = iterator.next()) {
      const wall = wallOf(next)
      if (wall > until || wall >= to || times.length >= most) break
      if (wall >= from) times.push(wall)
    }
  }, left)
  return times
}

/** The zone each time in a file is in: UTC, the one it names, one the file describes itself, or `here`. */
export function zonesIn(texts: ReadonlyMap<string, string>, here: Zone) {
  const described = new Map<string, Zone | null>()
  return (line: Line, stamp: Stamp): Zone => {
    if (stamp.utc) return utc
    const id = line.params.get('TZID')?.trim()
    if (!id || stamp.date) return here
    const known = namedZone(id)
    if (known) return known
    // Some apps put their own path before the name: /freeassociation.sourceforge.net/Europe/Berlin
    const parts = id.split('/')
    for (let at = 1; at < parts.length - 1; at++) {
      const zone = namedZone(parts.slice(at).join('/'))
      if (zone) return zone
    }
    if (!described.has(id)) described.set(id, texts.has(id) ? describedZone(texts.get(id)!) : null)
    return described.get(id) ?? here
  }
}

export function readCalendarFile(source: string, query: CalendarQuery): CalendarFile | null {
  const lines = source.replace(/^\uFEFF/, '').replace(/\r?\n[ \t]/g, '').split(/\r?\n/)
  if (!lines.some(line => /^BEGIN:VCALENDAR\s*$/i.test(line))) return null
  const here = namedZone(query.zone) ?? utc
  const bound = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) ? here.toInstant(Date.parse(`${value}T00:00:00Z`)) : Date.parse(value)
  const from = bound(query.start), to = bound(query.end)

  let name: string | null = null
  const raws: RawEvent[] = []
  const zoneTexts = new Map<string, string>()
  const open: string[] = []
  let event: RawEvent | null = null
  let zoneLines: string[] | null = null
  for (const text of lines) {
    const mark = /^(BEGIN|END):([A-Za-z-]+)\s*$/i.exec(text)
    if (zoneLines) zoneLines.push(text)
    if (mark) {
      const component = mark[2]!.toUpperCase()
      if (mark[1]!.toUpperCase() === 'BEGIN') {
        open.push(component)
        if (component === 'VEVENT') event = { lines: [] }
        else if (component === 'VTIMEZONE') zoneLines = [text]
      } else {
        open.pop()
        if (component === 'VEVENT' && event) {
          if (mayMatter(event, from, to)) raws.push(event)
          event = null
        } else if (component === 'VTIMEZONE' && zoneLines) {
          const id = zoneLines.map(readLine).find(line => line?.name === 'TZID')?.value.trim()
          if (id) zoneTexts.set(id, zoneLines.join('\r\n'))
          zoneLines = null
        }
      }
      continue
    }
    const inside = open.at(-1)
    if (inside === 'VEVENT' && event) {
      const end = text.search(/[;:]/)
      if (end < 1 || !kept.has(text.slice(0, end).toUpperCase())) continue
      const line = readLine(text)
      if (line) event.lines.push(line)
    } else if (inside === 'VCALENDAR' && name === null && /^(?:X-WR-CALNAME|NAME)[;:]/i.test(text)) name = plain(readLine(text)?.value, 120)
  }

  const zoneFor = zonesIn(zoneTexts, here)

  function readEntry(raw: RawEvent): Entry | null {
    const startLine = lineOf(raw, 'DTSTART')
    const start = startLine && readStamp(startLine.value)
    if (!start) return null
    const zone = zoneFor(startLine, start)
    const endLine = lineOf(raw, 'DTEND')
    const end = endLine && readStamp(endLine.value)
    // Outlook can write a whole day as midnight to midnight.
    const allDay = start.date || (/^true$/i.test(lineOf(raw, 'X-MICROSOFT-CDO-ALLDAYEVENT')?.value.trim() ?? '') && !start.utc && start.wall % day === 0)
    let length = 0
    if (end && endLine) length = allDay ? end.wall - start.wall : zoneFor(endLine, end).toInstant(end.wall) - zone.toInstant(start.wall)
    else {
      const duration = lineOf(raw, 'DURATION')?.value.trim()
      if (duration) try { length = ICAL.Duration.fromString(duration).toSeconds() * 1000 } catch { /* as if it had none */ }
    }
    return {
      uid: lineOf(raw, 'UID')?.value.trim() ?? '', start, zone, allDay,
      length: allDay ? Math.max(day, Math.round(length / day) * day) : Math.max(0, length),
      title: plain(lineOf(raw, 'SUMMARY')?.value, 200) ?? 'Busy', location: plain(lineOf(raw, 'LOCATION')?.value, 200),
      cancelled: /^cancelled$/i.test(lineOf(raw, 'STATUS')?.value.trim() ?? ''), raw,
    }
  }

  const found = new Map<string, { event: CalendarFileEvent; order: number }>()
  /** Adds one date of an event when it falls in the asked time. `instance` tells the dates of a repeating event apart. */
  function add(entry: Entry, wall: number, instance: number) {
    const at = entry.allDay ? here.toInstant(wall) : entry.zone.toInstant(wall)
    const end = entry.allDay ? here.toInstant(wall + entry.length) : at + entry.length
    if (at >= to || (end > at ? end <= from : at < from)) return
    const id = createHash('sha256').update([entry.uid || entry.title, instance].join('\u0000')).digest('hex').slice(0, 24)
    const date = (value: number) => new Date(value).toISOString().slice(0, 10)
    found.set(id, { order: at, event: {
      id, title: entry.title, start: new Date(at).toISOString(), end: new Date(end).toISOString(), allDay: entry.allDay,
      ...entry.allDay ? { startDate: date(wall), endDate: date(wall + entry.length) } : {}, location: entry.location,
    } })
  }

  const masters: Entry[] = []
  /** Changed dates by event, with the date each stands in for. */
  const changes = new Map<string, { entry: Entry; line: Line; stamp: Stamp }[]>()
  for (const raw of raws) {
    const entry = readEntry(raw)
    if (!entry) continue
    const line = lineOf(raw, 'RECURRENCE-ID')
    const stamp = line && readStamp(line.value)
    if (!line || !stamp) masters.push(entry)
    else changes.set(entry.uid, [...changes.get(entry.uid) ?? [], { entry, line, stamp }])
  }

  /** A date an event names, such as a removed one, in the event's own local time. */
  const wallFor = (entry: Entry, line: Line, stamp: Stamp) =>
    stamp.date || entry.allDay ? stamp.wall : entry.zone.toWall(zoneFor(line, stamp).toInstant(stamp.wall))
  const stampsOf = (entry: Entry, name: string) => entry.raw.lines.filter(line => line.name === name).flatMap(line => line.value.split(',').flatMap(value => {
    const stamp = readStamp(value.split('/')[0]!)
    return stamp ? [{ wall: wallFor(entry, line, stamp), date: stamp.date }] : []
  }))

  const rulesEnd = performance.now() + rulesMs
  for (const entry of masters) {
    if (entry.cancelled) continue
    const rules = entry.raw.lines.filter(line => line.name === 'RRULE')
    const walls = new Set([entry.start.wall])
    const near = { from: from - entry.length - slack, to: to + slack }
    for (const rule of rules) for (const wall of ruleTimes(rule.value, entry, near.from, near.to, rulesEnd - performance.now())) walls.add(wall)
    for (const { wall } of stampsOf(entry, 'RDATE')) walls.add(wall)
    const removed = new Set<number>(), removedDays = new Set<number>()
    for (const { wall, date } of stampsOf(entry, 'EXDATE')) (date ? removedDays : removed).add(wall)
    for (const { line, stamp } of changes.get(entry.uid) ?? []) (stamp.date ? removedDays : removed).add(wallFor(entry, line, stamp))
    for (const wall of walls) if (!removed.has(wall) && !removedDays.has(Math.floor(wall / day) * day)) add(entry, wall, wall)
  }
  for (const changed of changes.values()) for (const { entry, stamp } of changed) if (!entry.cancelled) add(entry, entry.start.wall, stamp.wall)

  const events = [...found.values()].sort((a, b) => a.order - b.order || (a.event.id < b.event.id ? -1 : 1)).map(item => item.event)
  return { name, events: events.slice(0, query.maxItems), truncated: events.length > query.maxItems }
}

/** Whether an event could fall in the asked time, from its dates as written. Most of a file is years old. */
function mayMatter(event: RawEvent, from: number, to: number) {
  if (event.lines.some(({ name }) => name === 'RRULE' || name === 'RDATE')) return true
  const at = (name: string) => { const line = lineOf(event, name); return line && readStamp(line.value)?.wall }
  const start = at('DTSTART')
  if (start === undefined || start === null) return false
  const replaces = at('RECURRENCE-ID')
  if (replaces !== undefined && replaces !== null && replaces > from - 366 * day && replaces < to + slack) return true
  if (start >= to + slack) return false
  return lineOf(event, 'DURATION') !== undefined || (at('DTEND') ?? start) >= from - slack
}
