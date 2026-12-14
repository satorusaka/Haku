// Deterministic history reports for the v3 lab (HAK-227). Elapsed windows end at the shared dev clock. Every report is
// checked with the contract before it is served, so a fixture that would need guessing fails at startup.
import { checkHistory } from '@haku/contracts/v3'

const minute = 60_000
const iso = time => new Date(time).toISOString().replace('.000Z', 'Z')

function report(kind, metric, unit, clock, hours, fields) {
  const end = Date.parse(clock)
  const window = { start: iso(end - hours * 60 * minute), end: iso(end) }
  const raw = {
    kind, metric, unit, zone: 'Asia/Singapore', window, asOf: iso(end),
    generatedAt: iso(end + 1000), freshUntil: iso(end + 5 * minute), revision: 'r1', ...fields(Date.parse(window.start), end),
  }
  const { report: checked, issues } = checkHistory(raw)
  if (issues.length) throw new Error(`${metric} fixture: ${JSON.stringify(issues)}`)
  return checked
}

// A night that cools to 20.4 at sample 20, warms to 24.1 at sample 52 and eases to 22.8, with a little sensor jitter that
// never passes the extremes.
const knots = [[0, 22.2], [20, 20.4], [52, 24.1], [71, 22.8]]
function indoorCurve(i) {
  const k = knots.findIndex(([at]) => at >= i)
  if (knots[k][0] === i) return knots[k][1]
  const [[a, va], [b, vb]] = [knots[k - 1], knots[k]]
  const eased = va + (vb - va) * (1 - Math.cos(Math.PI * (i - a) / (b - a))) / 2
  return Math.round(Math.min(24.0, Math.max(20.5, eased + 0.12 * Math.sin(i * 1.7))) * 10) / 10
}

// Indoor temperature, 6 hours every 5 minutes, with a 40-minute outage. Latest 22.8, extrema 20.4 and 24.1 (doc 17).
function indoor(clock) {
  return report('sample', 'indoor', '°C', clock, 6, (start, end) => {
    const outage = [start + 150 * minute, start + 190 * minute]
    const samples = []
    for (let t = start; t < end; t += 5 * minute) {
      if (t > outage[0] && t < outage[1]) continue
      const i = (t - start) / (5 * minute)
      const value = t === outage[0] ? null : indoorCurve(i)
      samples.push({ at: iso(t), value })
    }
    samples.at(-1).value = 22.8
    return {
      resolution: 'raw', maxItems: 72, samples,
      coverage: [{ start: iso(start), end: iso(outage[0]) }, { start: iso(outage[1]), end: iso(end) }],
      gaps: [{ start: iso(outage[0]), end: iso(outage[1]), reason: 'outage' }],
    }
  })
}

// Outdoor temperature, every 10 minutes, but nothing for the last hour: that hour becomes an unknown gap, not a line to now.
function outdoor(clock) {
  return report('sample', 'outdoor', '°C', clock, 6, (start, end) => {
    const through = end - 60 * minute
    const samples = []
    for (let t = start; t < through; t += 10 * minute) {
      const i = (t - start) / (10 * minute)
      samples.push({ at: iso(t), value: Math.round((27.5 + 2.2 * Math.sin(i / 6 + 1)) * 10) / 10 })
    }
    return { resolution: 'raw', maxItems: 40, samples, coverage: [{ start: iso(start), end: iso(through) }], gaps: [] }
  })
}

// Hourly energy for 24 hours. Edges sit on whole hours; the first and current buckets are clipped and the current one is
// partial. One bucket spans a meter reset without a final reading, so its delta is unknown.
function energy(clock) {
  return report('delta', 'energy', 'kWh', clock, 24, (start, end) => {
    const hour = 60 * minute
    const edges = [start]
    for (let t = Math.ceil(start / hour) * hour; t < end; t += hour) if (t > start) edges.push(t)
    edges.push(end)
    const profile = [0.3, 0.2, 0.2, 0.2, 0.3, 0.6, 1.1, 0.9, 0.7, 0.6, 0.6, 0.8, 1.0, 0.7, 0.6, 0.6, 0.8, 1.3, 1.6, 1.4, 1.1, 0.8, 0.5, 0.4, 0.3]
    const reset = 9
    const buckets = edges.slice(0, -1).map((from, i) => ({
      start: iso(from), end: iso(edges[i + 1]),
      delta: i === reset ? null : Math.round(profile[i % profile.length] * (edges[i + 1] - from) / hour * 100) / 100,
      partial: i === edges.length - 2 || i === 0, reset: i === reset,
    }))
    buckets[0].partial = false // The window clips it; the bucket itself was fully observed.
    const resetSpan = { start: buckets[reset].start, end: buckets[reset].end }
    return {
      resolution: 'hour', maxItems: 26, buckets,
      coverage: [{ start: iso(start), end: resetSpan.start }, { start: resetSpan.end, end: iso(end) }],
      gaps: [{ ...resetSpan, reason: 'reset' }],
    }
  })
}

// A door for 6 hours: open carried in, one unknown hour, one confirmed opening that is still open.
function door(clock) {
  return report('state', 'door', 'state', clock, 6, (start, end) => {
    const at = minutes => iso(start + minutes * minute)
    return {
      resolution: 'raw', maxItems: 12,
      intervals: [
        { start: at(0), end: at(4), state: 'open', carryIn: true },
        { start: at(4), end: at(120), state: 'closed', carryIn: false },
        { start: at(120), end: at(180), state: 'unknown', carryIn: false },
        { start: at(180), end: at(200), state: 'closed', carryIn: false },
        { start: at(200), end: at(212), state: 'open', carryIn: false },
        { start: at(212), end: at(330), state: 'closed', carryIn: false },
        { start: at(330), end: null, state: 'open', carryIn: false },
      ],
      coverage: [{ start: at(0), end: at(120) }, { start: at(180), end: iso(end) }],
      gaps: [{ start: at(120), end: at(180), reason: 'unknown' }],
    }
  })
}

// 53 Sunday-first weeks ending with the clock's day. Counts are deterministic: quiet weekends, busier midweeks, zeros kept.
function contributions(clock) {
  const today = Date.parse(clock.slice(0, 10) + 'T00:00:00Z')
  const day = 86_400_000
  const first = today - (new Date(today).getUTCDay() + 52 * 7) * day
  const days = []
  for (let t = first, i = 0; t <= today; t += day, i++) {
    const weekday = new Date(t).getUTCDay()
    const wave = Math.sin(i / 23) + Math.sin(i * 0.61) * 0.8 + (weekday === 0 || weekday === 6 ? -1.4 : 0.6)
    days.push({ date: new Date(t).toISOString().slice(0, 10), weekIndex: Math.floor(i / 7), weekday, count: Math.max(0, Math.round(wave * 5)) })
  }
  return { days }
}

export function historyFixtures(clock) {
  const resource = (id, label, capability, value, availability = 'ready') =>
    ({ id, label, capability, availability, report: value, actions: [], policies: {}, complete: true })
  const stale = { ...indoor(clock), freshUntil: iso(Date.parse(clock) - minute) }
  const empty = report('sample', 'indoor', '°C', clock, 6, (start, end) => ({
    resolution: 'raw', maxItems: 72, samples: [], coverage: [{ start: iso(start), end: iso(end) }], gaps: [],
  }))
  return [
    resource('indoor-history', 'Living room', 'history.sample.v1', indoor(clock)),
    resource('outdoor-history', 'Outside', 'history.sample.v1', outdoor(clock)),
    resource('energy-history', 'Energy', 'history.delta.v1', energy(clock)),
    resource('door-history', 'Front door', 'history.state.v1', door(clock)),
    resource('stale-history', 'Living room (stale)', 'history.sample.v1', stale, 'stale'),
    resource('empty-history', 'Living room (no readings)', 'history.sample.v1', empty),
    resource('missing-history', 'History unavailable', 'history.sample.v1', null, 'unavailable'),
    resource('contributions', 'Contributions', 'demo.contributions.v1', contributions(clock)),
  ]
}

/**
 * Worst-case reports at the kind caps (HAK-232): every item the cap allows, 47 gaps so coverage uses all 48 spans, and
 * breaks throughout. They feed the chart stress proof, not the lab catalog.
 */
export function worstCaseHistory(clock) {
  const spans = (start, end, holes) => {
    const coverage = [], gaps = []
    let cursor = start
    for (const [from, to] of holes) { coverage.push({ start: iso(cursor), end: iso(from) }); gaps.push({ start: iso(from), end: iso(to), reason: 'unknown' }); cursor = to }
    coverage.push({ start: iso(cursor), end: iso(end) })
    return { coverage, gaps }
  }
  const sample = report('sample', 'stress', '°C', clock, 24, (start, end) => {
    const step = (end - start) / 400
    const samples = Array.from({ length: 400 }, (_, i) => ({ at: iso(start + i * step), value: i % 9 === 4 ? null : Math.round((20 + 4 * Math.sin(i / 7) + (i % 3) * 0.3) * 10) / 10 }))
    // A one-step hole between samples 8j+5 and 8j+6, clear of every sample instant.
    const holes = Array.from({ length: 47 }, (_, j) => [start + (8 * j + 5) * step + step / 4, start + (8 * j + 5) * step + step * 3 / 4])
    return { resolution: 'raw', maxItems: 400, samples, ...spans(start, end, holes) }
  })
  const delta = report('delta', 'stress', 'kWh', clock, 168, (start, end) => {
    const hour = 60 * minute, first = Math.ceil(start / hour) * hour
    const edges = [start, ...Array.from({ length: 167 }, (_, i) => first + i * hour).filter(t => t > start && t < end), end].slice(0, 169)
    const resets = new Set(Array.from({ length: 47 }, (_, j) => 3 + j * 3))
    const buckets = edges.slice(0, -1).map((from, i) => ({ start: iso(from), end: iso(edges[i + 1]),
      delta: resets.has(i) ? null : Math.round((0.2 + (i % 24) / 20) * 100) / 100, partial: i === edges.length - 2, reset: resets.has(i) }))
    return { resolution: 'hour', maxItems: 168, buckets, ...spans(start, end, [...resets].map(i => [edges[i], edges[i + 1]])) }
  })
  const state = report('state', 'stress', 'state', clock, 24, (start, end) => {
    const step = (end - start) / 200
    const unknown = new Set(Array.from({ length: 47 }, (_, j) => 2 + j * 4))
    const intervals = Array.from({ length: 200 }, (_, i) => ({ start: iso(start + i * step), end: i === 199 ? null : iso(start + (i + 1) * step),
      state: unknown.has(i) ? 'unknown' : i % 2 ? 'closed' : 'open', carryIn: i === 0 }))
    return { resolution: 'raw', maxItems: 200, intervals, ...spans(start, end, [...unknown].map(i => [start + i * step, start + (i + 1) * step])) }
  })
  return { sample, delta, state }
}
