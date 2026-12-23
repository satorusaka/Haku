// Deterministic history reports for the lab (HAK-227). Elapsed windows end at the shared dev clock. Every report is
// checked with the contract before it is served, so a fixture that would need guessing fails at startup.
import { checkHistory } from '@haku/contracts/widgets'
import * as samples from '../../../../examples/widgets/samples.ts'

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

// The sample series live with the example widgets' previews (doc 30), so a bound lab widget and its catalog preview
// draw the same data. Each one is checked here before the lab serves it.
const checked = build => clock => {
  const { report, issues } = checkHistory(build(clock))
  if (issues.length) throw new Error(`history fixture: ${JSON.stringify(issues)}`)
  return report
}
const [indoor, outdoor, energy, door] = [samples.indoor, samples.outdoor, samples.energy, samples.door].map(checked)
const contributions = samples.contributions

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
