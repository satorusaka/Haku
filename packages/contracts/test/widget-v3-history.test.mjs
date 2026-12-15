import assert from 'node:assert/strict'
import { test } from 'node:test'
import { v2CapabilityDefinitionSchema, v2ReportValidator } from '@haku/contracts'
import {
  checkHistory, historyCapabilities, historyFresh, historyWindowSpan, negotiateHistory, standardRegistry, summarizeHistory,
} from '@haku/contracts/v3'

// Doc 16 fixtures: a 6-hour window in UTC, displayed in Singapore.
const window = { start: '2026-12-13T00:00:00Z', end: '2026-12-13T06:00:00Z' }
const meta = {
  zone: 'Asia/Singapore', window, asOf: '2026-12-13T06:00:00Z', generatedAt: '2026-12-13T06:00:01Z',
  freshUntil: '2026-12-13T06:05:00Z', revision: 'r7',
}
const at = hour => `2026-12-13T0${hour}:00:00Z`
const sample = {
  ...meta, kind: 'sample', metric: 'indoor', unit: '°C', resolution: 'raw', maxItems: 4,
  coverage: [{ start: at(0), end: at(2) }, { start: at(3), end: at(6) }],
  gaps: [{ start: at(2), end: at(3), reason: 'outage' }],
  samples: [{ at: at(0), value: 22 }, { at: '2026-12-13T00:01:00Z', value: 23 }, { at: at(2), value: null }, { at: at(3), value: 22 }],
}
const delta = {
  ...meta, kind: 'delta', metric: 'energy', unit: 'kWh', resolution: 'hour', maxItems: 6,
  asOf: at(4), coverage: [{ start: at(0), end: at(2) }, { start: at(3), end: at(4) }],
  gaps: [{ start: at(2), end: at(3), reason: 'reset' }],
  buckets: [
    { start: at(0), end: at(1), delta: 1, partial: false, reset: false },
    { start: at(1), end: at(2), delta: 2, partial: false, reset: false },
    { start: at(2), end: at(3), delta: null, partial: false, reset: true },
    { start: at(3), end: at(4), delta: 1, partial: false, reset: false },
  ],
}
const door = {
  ...meta, kind: 'state', metric: 'door', unit: 'state', resolution: 'raw', maxItems: 8,
  coverage: [{ start: at(0), end: at(2) }, { start: at(3), end: at(6) }],
  gaps: [{ start: at(2), end: at(3), reason: 'unknown' }],
  intervals: [
    { start: at(0), end: '2026-12-13T00:04:00Z', state: 'open', carryIn: true },
    { start: '2026-12-13T00:04:00Z', end: at(2), state: 'closed', carryIn: false },
    { start: at(2), end: at(3), state: 'unknown', carryIn: false },
    { start: at(3), end: at(4), state: 'closed', carryIn: false },
    { start: at(4), end: null, state: 'open', carryIn: false },
  ],
}
const now = Date.parse('2026-12-13T06:00:30Z')
const codes = report => checkHistory(report).issues.map(issue => issue.code)

test('history capabilities are valid capability definitions within the report byte limit', () => {
  for (const [name, contract] of Object.entries(historyCapabilities)) {
    const parsed = v2CapabilityDefinitionSchema.safeParse({ name, ...contract })
    assert.ok(parsed.success, name + ': ' + JSON.stringify(parsed.error?.issues))
    assert.equal(standardRegistry[name], contract)
  }
  const validate = name => report => v2ReportValidator(historyCapabilities[name]).safeParse(report).success
  assert.ok(validate('history.sample.v1')(sample))
  assert.ok(validate('history.delta.v1')(delta))
  assert.ok(validate('history.state.v1')(door))
  assert.equal(validate('history.sample.v1')(delta), false, 'a meter is not a series')
})

test('doc 16 sample fixture: nulls stay breaks, gaps and coverage pass, extrema are exact', () => {
  const { report, issues } = checkHistory(sample)
  assert.deepEqual(issues, [])
  assert.equal(report.samples.length, 4)
  assert.equal(report.samples[2].value, null)
  const summary = summarizeHistory(report, now)
  assert.equal(summary.complete, false)
  assert.equal(summary.unknownMs, 3600_000)
  assert.deepEqual([summary.min.value, summary.max.value, summary.latest.value], [22, 23, 22])
  assert.equal(summary.min.at, at(0), 'ties take the earliest instant')
})

test('doc 16 delta fixture: 4 kWh known subtotal, incomplete, never across the reset', () => {
  const { report, issues } = checkHistory(delta)
  assert.deepEqual(issues, [])
  const summary = summarizeHistory(report, now)
  assert.equal(summary.knownTotal, 4)
  assert.equal(summary.complete, false)
})

test('doc 16 door fixture: one confirmed opening, still open while fresh, one hour unknown', () => {
  const { report, issues } = checkHistory(door)
  assert.deepEqual(issues, [])
  const fresh = summarizeHistory(report, now)
  assert.equal(fresh.openings, 1, 'carry-in and unknown → open prove nothing')
  assert.equal(fresh.ongoing, true)
  assert.equal(fresh.unknownMs, 3600_000)
  const stale = summarizeHistory(report, Date.parse('2026-12-13T06:10:00Z'))
  assert.equal(stale.ongoing, false, 'ongoing is claimed only while fresh')
  assert.equal(historyFresh(report, Date.parse('2026-12-13T06:10:00Z')), false)
})

test('time that is neither covered nor a declared gap becomes an unknown gap, but the future does not', () => {
  const { report } = checkHistory({ ...sample, asOf: at(5), coverage: [{ start: at(0), end: at(2) }, { start: at(3), end: at(4) }], samples: sample.samples })
  assert.deepEqual(report.gaps.map(gap => [gap.start, gap.end, gap.reason]), [
    [at(2), at(3), 'outage'], [at(4), at(5), 'unknown'],
  ])
  const empty = checkHistory({ ...sample, coverage: [], gaps: [], samples: [] }).report
  assert.deepEqual(empty.gaps.map(gap => gap.reason), ['unknown'], 'no evidence is not an empty complete window')
  const complete = checkHistory({ ...sample, coverage: [window], gaps: [], samples: [] }).report
  assert.equal(summarizeHistory(complete, now).complete, true, 'a covered window with no samples is complete and empty')
})

test('coverage coalesces and samples sort; exact duplicates collapse, conflicts become breaks', () => {
  const { report } = checkHistory({
    ...sample, coverage: [{ start: at(3), end: at(6) }, { start: at(1), end: at(2) }, { start: at(0), end: at(1) }], maxItems: 8,
    samples: [{ at: at(3), value: 22 }, { at: at(0), value: 22 }, { at: at(0), value: 22 }, { at: at(1), value: 20 }, { at: at(1), value: 21 }],
  })
  assert.deepEqual(report.coverage, [{ start: at(0), end: at(2) }, { start: at(3), end: at(6) }])
  assert.deepEqual(report.samples, [{ at: at(0), value: 22 }, { at: at(1), value: null }, { at: at(3), value: 22 }])
})

test('history checks reject what would need guessing', () => {
  assert.deepEqual(codes({ ...sample, window: { start: at(6), end: at(0) } }), ['HISTORY_SPAN'])
  assert.deepEqual(codes({ ...sample, asOf: '2026-12-13T14:00:00+08:00' }), ['HISTORY_INSTANT'])
  assert.ok(codes({ ...sample, samples: [{ at: at(0), value: Infinity }] }).includes('HISTORY_VALUE'))
  assert.ok(codes({ ...sample, samples: [{ at: at(6), value: 1 }] }).includes('HISTORY_RANGE'), 'the window is half-open')
  assert.ok(codes({ ...sample, gaps: [{ start: at(1), end: at(3), reason: 'outage' }] }).includes('HISTORY_OVERLAP'))
  assert.ok(codes({ ...sample, maxItems: 2 }).includes('HISTORY_CAP'), 'too many items is renegotiated, never sliced')
  assert.ok(codes({ ...sample, maxItems: 401 }).includes('HISTORY_CAP'))
  assert.ok(codes({ ...sample, asOf: at(4) }).includes('HISTORY_RANGE'), 'coverage cannot run past asOf')
  const intervals = door.intervals
  assert.ok(codes({ ...door, intervals: [{ ...intervals[0], end: null }, ...intervals.slice(1)] }).includes('HISTORY_OPEN_END'))
  assert.ok(codes({ ...door, intervals: [intervals[0], { ...intervals[1], start: '2026-12-13T00:03:00Z' }, ...intervals.slice(2)] }).includes('HISTORY_OVERLAP'))
  assert.ok(codes({ ...door, intervals: [intervals[0], { ...intervals[1], carryIn: true }, ...intervals.slice(2)] }).includes('HISTORY_SHAPE'))
  assert.ok(codes({ ...delta, buckets: [{ ...delta.buckets[0], partial: true }, ...delta.buckets.slice(1)] }).includes('HISTORY_SHAPE'))
  assert.ok(codes({ ...delta, buckets: [delta.buckets[1], delta.buckets[0]] }).includes('HISTORY_OVERLAP'))
  assert.deepEqual(codes({ ...sample, kind: 'trend' }), ['HISTORY_KIND'])
})

test('envelope buckets keep exact extrema inside each bucket', () => {
  const point = (minute, value) => ({ at: `2026-12-13T00:${String(minute).padStart(2, '0')}:00Z`, value })
  const bucket = { start: at(0), end: at(1), first: point(0, 21), last: point(59, 22), min: point(10, 20), max: point(30, 25), count: 60 }
  const envelope = { ...sample, kind: 'envelope', resolution: 'hour', coverage: [window], gaps: [], buckets: [bucket], samples: undefined }
  const { report, issues } = checkHistory(envelope)
  assert.deepEqual(issues, [])
  const summary = summarizeHistory(report, now)
  assert.deepEqual([summary.min.value, summary.max.value, summary.latest.value], [20, 25, 22])
  assert.ok(codes({ ...envelope, buckets: [{ ...bucket, min: point(10, 23) }] }).includes('HISTORY_VALUE'), 'min must bound first')
  assert.ok(codes({ ...envelope, buckets: [{ ...bucket, max: { at: at(1), value: 25 } }] }).includes('HISTORY_VALUE'), 'extrema stay inside the bucket')
})

test('negotiation never switches kind and never exceeds any cap', () => {
  const offer = { kind: 'sample', windows: ['6h', '24h'], resolutions: ['raw', 'minute'], maxItems: 200 }
  const request = { kind: 'sample', window: '6h', resolution: 'raw', maxItems: 120 }
  assert.deepEqual(negotiateHistory(request, offer).profile, request)
  assert.equal(negotiateHistory({ ...request, kind: 'envelope' }, offer).issue.code, 'HISTORY_KIND')
  assert.equal(negotiateHistory({ ...request, window: '7d' }, offer).issue.code, 'HISTORY_WINDOW')
  assert.equal(negotiateHistory({ ...request, resolution: 'hour' }, offer).issue.code, 'HISTORY_RESOLUTION')
  assert.equal(negotiateHistory({ ...request, maxItems: 300 }, offer).issue.code, 'HISTORY_CAP')
  assert.equal(negotiateHistory({ ...request, maxItems: 300 }, { ...offer, maxItems: 1000 }).profile.maxItems, 300)
  assert.equal(negotiateHistory({ ...request, maxItems: 500 }, { ...offer, maxItems: 1000 }).issue.code, 'HISTORY_CAP', 'the kind cap still holds')
})

test('history inputs offer latest, low, high and known total to text, null where the kind has none', async () => {
  const { historyDerived, validateManifest } = await import('@haku/contracts/v3')
  const { fixtures, clock } = await import('../../../apps/server/dev/v3/history-fixtures-bridge.mjs')
  const report = id => fixtures.find(f => f.id === id).report
  const now = Date.parse(clock)
  assert.deepEqual(historyDerived(report('indoor-history'), now), { latest: 22.8, min: 20.4, max: 24.1, total: null })
  assert.equal(historyDerived(report('energy-history'), now).total, 16.7)
  assert.deepEqual(historyDerived(report('empty-history'), now), { latest: null, min: null, max: null, total: null })
  const { default: glance } = await import('../../../examples/widget-v3/glance.ts')
  assert.deepEqual(validateManifest(glance), [])
  const typo = JSON.parse(JSON.stringify(glance).replace('summary.latest', 'summary.lates'))
  assert.equal(validateManifest(typo)[0]?.code, 'FIELD_MISSING')
})

test('window profiles: elapsed windows end now, localDay runs midnight to midnight in the zone, DST days included', () => {
  const now = Date.parse('2026-12-15T07:51:34.250Z')
  assert.deepEqual(historyWindowSpan('6h', now, 'UTC'), { start: '2026-12-15T01:51:34Z', end: '2026-12-15T07:51:34Z' })
  assert.equal(Date.parse(historyWindowSpan('7d', now, 'UTC').end) - Date.parse(historyWindowSpan('7d', now, 'UTC').start), 168 * 3600000)
  assert.deepEqual(historyWindowSpan('localDay', now, 'Asia/Singapore'), { start: '2026-12-14T16:00:00Z', end: '2026-12-15T16:00:00Z' })
  assert.deepEqual(historyWindowSpan('localDay', Date.parse('2026-12-14T12:00:00Z'), 'Asia/Kolkata'), { start: '2026-12-13T18:30:00Z', end: '2026-12-14T18:30:00Z' })
  // A 23-hour spring day and a 25-hour autumn day.
  assert.deepEqual(historyWindowSpan('localDay', Date.parse('2026-03-08T12:00:00Z'), 'America/New_York'), { start: '2026-03-08T05:00:00Z', end: '2026-03-09T04:00:00Z' })
  assert.deepEqual(historyWindowSpan('localDay', Date.parse('2026-11-01T12:00:00Z'), 'America/New_York'), { start: '2026-11-01T04:00:00Z', end: '2026-11-02T05:00:00Z' })
  // Santiago skips midnight itself in September, so that day starts at 01:00 local.
  assert.deepEqual(historyWindowSpan('localDay', Date.parse('2026-09-06T12:00:00Z'), 'America/Santiago'), { start: '2026-09-06T04:00:00Z', end: '2026-09-07T03:00:00Z' })
})
