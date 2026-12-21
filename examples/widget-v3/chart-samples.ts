// Made-up history for the chart built-ins' previews (P-HAK-18, doc 30), at the same moment as samples.ts: 10:09:30 on
// Saturday 12 December 2026 in Singapore. The shapes follow the Chart Widgets round 3 board. Nothing here is real data.
import { clock, moment } from './samples.ts'

type Report = Record<string, unknown>
const minute = 60_000, hour = 60 * minute, day = 24 * hour
const iso = (time: number) => new Date(time).toISOString().replace('.000Z', 'Z')
const round = (value: number, digits = 1) => Math.round(value * 10 ** digits) / 10 ** digits
const now = Date.parse(clock)
/** The household's midnight today (Singapore is UTC+8 all year). */
const midnight = Date.parse('2026-12-11T16:00:00Z')

function report(kind: string, metric: string, unit: string, window: { start: number; end: number }, resolution: string, maxItems: number, fields: Report): Report {
  return {
    kind, metric, unit, zone: moment.zone, window: { start: iso(window.start), end: iso(window.end) }, asOf: iso(now),
    generatedAt: iso(now + 1000), freshUntil: iso(now + 5 * minute), revision: 'r1', resolution, maxItems,
    coverage: [{ start: iso(window.start), end: iso(now) }], gaps: [], ...fields,
  }
}
/** A list input's report: each entry is its resource's own report and `entry` (HAK-481). */
const entries = (...items: { name: string; color: string; report: Report }[]): Report => ({
  entries: items.map(({ name, color, report }, index) => ({ ...report, entry: { key: 'preview.' + (index + 1), name, color, index, availability: 'ready' } })),
})

/** Six hours of a room every 5 minutes, no gaps: up to 23.4, down to 21.2, and back to 22.8 now (about 22.3 on average). */
export function livingRoom(): Report {
  const start = now - 6 * hour
  const knots = [[0, 21.9], [9, 22.6], [18, 22.2], [28, 23.4], [46, 21.2], [60, 21.9], [71, 22.8]] as const
  const at = (i: number) => {
    const k = knots.findIndex(([x]) => x >= i)
    if (knots[k]![0] === i) return knots[k]![1]
    const [[a, va], [b, vb]] = [knots[k - 1]!, knots[k]!]
    return va + (vb - va) * (1 - Math.cos(Math.PI * (i - a) / (b - a))) / 2
  }
  const samples = Array.from({ length: 72 }, (_, i) => ({ at: iso(start + i * 5 * minute), value: round(at(i), 2) }))
  return report('sample', 'living-room', '°C', { start, end: now }, 'raw', 288, { samples })
}

/** Outside over the same six hours every 10 minutes, cooling from about 29.8 to 28.1. */
function outside(): Report {
  const start = now - 6 * hour, samples = []
  for (let t = start, i = 0; t < now; t += 10 * minute, i++)
    samples.push({ at: iso(t), value: round(29.7 - i * 0.055 + 0.7 * Math.sin(i / 4.5) + 0.2 * Math.sin(i / 1.6)) })
  samples.at(-1)!.value = 28.1
  return report('sample', 'outside', '°C', { start, end: now }, 'raw', 288, { samples })
}

/** Inside and outside as a list of two histories (HAK-481), in teal and amber. */
export const insideOutside = (): Report =>
  entries({ name: 'Inside', color: 'teal', report: livingRoom() }, { name: 'Outside', color: 'amber', report: outside() })

/** A study's CO₂ by the hour for 24 hours (envelope buckets): over 1000 ppm through yesterday evening, 612 now. */
export function studyCo2(): Report {
  const start = now - day
  const highs = [640, 700, 760, 820, 880, 960, 1040, 1120, 1180, 1090, 1020, 930, 820, 720, 640, 590, 560, 540, 520, 540, 590, 660, 720, 690, 612]
  const edges = [start]
  for (let t = Math.ceil(start / hour) * hour; t < now; t += hour) edges.push(t)
  edges.push(now)
  const buckets = edges.slice(0, -1).map((from, i) => {
    const to = edges[i + 1]!, high = highs[i % highs.length]!, low = Math.round(high * 0.86)
    const at = (share: number) => iso(Math.min(to - 1000, from + (to - from) * share))
    return { start: iso(from), end: iso(to), first: { at: at(0), value: low + 20 }, last: { at: at(0.98), value: i === edges.length - 2 ? 612 : high - 30 },
      min: { at: at(0.2), value: low }, max: { at: at(0.6), value: high }, count: 12 }
  })
  return report('envelope', 'study-co2', 'ppm', { start, end: now }, 'hour', 25, { buckets })
}

type Span = [from: number, to: number | null]
/** On/off history for today from midnight: `on` spans (local hours) open, the time between them closed. */
function day0(metric: string, on: Span[], carryIn = false): Report {
  const at = (h: number) => iso(midnight + h * hour)
  const intervals: Report[] = []
  let cursor = 0
  on.forEach(([from, to], i) => {
    if (from > cursor) intervals.push({ start: at(cursor), end: at(from), state: 'closed', carryIn: intervals.length === 0 && !carryIn })
    intervals.push({ start: at(from), end: to === null ? null : at(to), state: 'open', carryIn: i === 0 && carryIn && from === 0 })
    cursor = to ?? cursor
  })
  if (on.at(-1)?.[1] !== null) intervals.push({ start: at(cursor), end: null, state: 'closed', carryIn: false })
  return report('state', metric, '', { start: midnight, end: midnight + day }, 'raw', 48, { intervals })
}
const clockHours = (h: number, m: number) => h + m / 60
/** Today's lanes: a door opened three times, a washer running since 09:35, someone home since 09:46. */
export const todayLanes = (): Report => entries(
  { name: 'Front door', color: 'blue', report: day0('front-door', [[clockHours(7, 12), clockHours(7, 20)], [clockHours(8, 24), clockHours(8, 30)], [clockHours(9, 40), clockHours(9, 52)]]) },
  { name: 'Washer', color: 'blue', report: day0('washer', [[clockHours(8, 5), clockHours(9, 10)], [clockHours(9, 35), null]]) },
  { name: 'Someone home', color: 'blue', report: day0('presence', [[0, clockHours(8, 18)], [clockHours(9, 46), null]], true) },
  { name: 'Dishwasher', color: 'blue', report: day0('dishwasher', [[clockHours(7, 45), clockHours(9, 5)]]) },
  { name: 'Garage door', color: 'blue', report: day0('garage', [[clockHours(8, 20), clockHours(8, 26)]]) },
  { name: 'Hall light', color: 'blue', report: day0('hall-light', [[clockHours(6, 30), clockHours(7, 15)], [clockHours(9, 50), null]]) },
)

/**
 * A hall's motion detections per hour for the last week (delta buckets, a counter): busy weekday mornings and evenings,
 * slower weekends that run through the middle of the day, quiet nights.
 */
export function hallWeek(): Report {
  const start = now - 7 * day, first = Math.ceil(start / hour) * hour
  let seed = 3
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const buckets = []
  for (let t = first; t < now; t += hour) {
    const local = new Date(t + 8 * hour), h = local.getUTCHours(), weekend = [0, 6].includes(local.getUTCDay())
    const morning = Math.exp(-((h - 7.5) ** 2) / 3), evening = Math.exp(-((h - 19.5) ** 2) / 6), middle = weekend ? Math.exp(-((h - 13) ** 2) / 12) * 0.8 : 0.05
    let level = (morning * (weekend ? 0.3 : 1) + evening + middle) * (0.6 + random() * 0.6)
    if (h < 6) level *= 0.05
    const to = Math.min(t + hour, now)
    buckets.push({ start: iso(t), end: iso(to), delta: Math.round(level * 14 * (to - t) / hour), partial: to < t + hour, reset: false })
  }
  return { ...report('delta', 'hall-motion', 'events', { start, end: now }, 'hour', 168, { buckets }), coverage: [{ start: iso(first), end: iso(now) }],
    gaps: [{ start: iso(start), end: iso(first), reason: 'unknown' }] }
}
