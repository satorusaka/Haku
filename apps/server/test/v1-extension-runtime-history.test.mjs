// Provider history from runtime modules (HAK-211, Widget Framework doc 16): negotiation against the declared offer,
// the reports Haku completes and refuses, and the cache that serves them to widgets.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { v1ExtensionRuntimeSchema, v2StandardCapabilities } from '@haku/contracts'
import { runtimeDeclarationSchema } from '../src/v1/modules/integrations/runtime/registry.ts'
import { connectRuntimeModule } from '../src/v1/modules/integrations/runtime/session.ts'
import { shapeHistory } from '../src/v1/modules/integrations/runtime/history.ts'
import { createHistoryCache, historyQuery } from '../src/v1/modules/runtime/history.ts'

const iso = time => new Date(time).toISOString().replace('.000Z', 'Z')

// A provider with a 6-hour temperature history every 10 minutes and a 30-minute outage, an hourly envelope with means,
// a module that reports a sample after asOf, and one with no history at all.
const code = `globalThis.__module = {
  catalog: async () => [
    { key: 'indoor', label: 'Indoor', capabilities: ['sensor.number.v1'] },
    { key: 'broken', label: 'Broken', capabilities: ['sensor.number.v1'] },
    { key: 'plain', label: 'Plain', capabilities: ['sensor.number.v1'] },
  ],
  refresh: async (ctx, keys) => keys.map(key => ({ key, capability: 'sensor.number.v1', value: { value: 21, unit: '°C' } })),
  history: async (ctx, request) => {
    if (request.key === 'plain') return null
    const start = Date.parse(request.window.start), end = Date.parse(request.window.end)
    const at = time => new Date(time).toISOString()
    if (request.key === 'broken') return { unit: '°C', samples: [{ at: at(end + 60000), value: 1 }] }
    if (request.kind === 'envelope') {
      const hour = 3600000, buckets = []
      for (let from = start; from + hour <= end; from += hour) {
        const p = value => ({ at: at(from), value })
        buckets.push({ start: at(from), end: at(from + hour), first: p(20), last: p(20), min: p(20), max: p(20), count: 1, mean: 20 })
      }
      return { unit: '°C', buckets, coverage: [{ start: at(start), end: at(start + buckets.length * hour) }] }
    }
    const step = 600000, outage = [start + 3 * 3600000, start + 3.5 * 3600000], samples = []
    for (let time = start; time < end; time += step) if (time < outage[0] || time >= outage[1]) samples.push({ at: at(time), value: 20 + (time - start) / 3600000 })
    return {
      metric: 'indoor', unit: '°C', samples, summary: { latest: 999, min: 0, max: 0, total: 0 },
      coverage: [{ start: at(start), end: at(outage[0]) }, { start: at(outage[1]), end: at(end) }],
      gaps: [{ start: at(outage[0]), end: at(outage[1]), reason: 'outage' }],
    }
  },
}`

async function connect(history) {
  const runtime = runtimeDeclarationSchema.parse({ refreshSeconds: 60, history })
  const registry = new Map([['temps', { name: 'temps', code, runtime, trustedCertificates: {} }]])
  const updates = []
  const session = await connectRuntimeModule({
    integrationId: randomUUID(), generation: randomUUID(), endpoint: 'haku-runtime://temps', capabilities: v2StandardCapabilities, context: { settings: {} },
  }, async update => { updates.push(update) }, { runtimeModules: registry, runtimeTesting: { refreshMs: 60_000 } })
  const deadline = Date.now() + 15_000
  while (!updates.some(update => update.type === 'baseline.end') && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 20))
  return session
}

const six = { kind: 'sample', window: '6h', resolution: 'raw', maxItems: 40 }

test('a module answers history only for the profiles it offers, and Haku checks every report', async () => {
  const session = await connect([
    { kind: 'sample', windows: ['6h', '24h'], resolutions: ['raw'], maxItems: 72 },
    { kind: 'envelope', windows: ['24h'], resolutions: ['hour'], maxItems: 24 },
  ])
  try {
    const before = Date.now()
    const { report } = await session.history('indoor', six, 'Asia/Singapore')
    assert.equal(report.kind, 'sample')
    assert.equal(report.zone, 'Asia/Singapore')
    assert.equal(report.maxItems, 40, 'the negotiated size, not the offer')
    assert.equal(Date.parse(report.window.end) - Date.parse(report.window.start), 6 * 3600000)
    assert.ok(Date.parse(report.window.end) >= before - 1000)
    assert.equal(report.samples.length, 33)
    assert.deepEqual(report.gaps.map(gap => gap.reason), ['outage'])
    assert.equal(report.summary, undefined, 'a provider never claims the summary')
    assert.equal(Date.parse(report.freshUntil) - Date.parse(report.asOf), 60_000, 'fresh for one refresh interval by default')
    assert.match(report.revision, /^[0-9a-f]{16}$/)

    // The previous period (HAK-485): the window as it stood six hours earlier.
    const earlier = Date.parse(report.window.start)
    const { report: previous } = await session.history('indoor', six, 'Asia/Singapore', earlier)
    assert.deepEqual(previous.window, { start: new Date(earlier - 6 * 3600000).toISOString().replace('.000Z', 'Z'), end: report.window.start })
    assert.ok(previous.samples.every(sample => Date.parse(sample.at) < earlier))

    const { report: envelope } = await session.history('indoor', { kind: 'envelope', window: '24h', resolution: 'hour', maxItems: 24 }, 'UTC')
    assert.equal(envelope.buckets.length, 24)
    assert.equal(envelope.buckets[0].mean, 20, 'an envelope keeps its declared mean')

    // Negotiation happens before the module runs, so it never sees a request it didn't promise.
    const issue = async request => (await session.history('indoor', request, 'UTC')).issue?.code
    assert.equal(await issue({ ...six, maxItems: 100 }), 'HISTORY_CAP')
    assert.equal(await issue({ ...six, window: '7d' }), 'HISTORY_WINDOW')
    assert.equal(await issue({ ...six, resolution: 'minute' }), 'HISTORY_RESOLUTION')
    assert.equal(await issue({ ...six, kind: 'delta' }), 'HISTORY_KIND')
    assert.equal(await issue({ ...six }), undefined)
    assert.equal((await session.history('plain', six, 'UTC')).issue.code, 'HISTORY_NONE')

    const broken = await session.history('broken', six, 'UTC')
    assert.equal(broken.issue.code, 'HISTORY_INVALID')
    const status = await session.status()
    assert.equal(status.calls.history, 6)
    assert.ok(status.logs.some(line => /history: HISTORY_RANGE/.test(line.message)), 'the Owner sees why a report was refused')
  } finally {
    session.close()
    await session.closed
  }
})

test('a module without a history offer answers none, whatever it exports', async () => {
  const session = await connect([])
  try {
    assert.equal((await session.history('indoor', six, 'UTC')).issue.code, 'HISTORY_KIND')
    assert.equal((await session.status()).calls.history, 0)
  } finally {
    session.close()
    await session.closed
  }
})

test('Haku completes the profile itself and refuses reports it would have to guess about', () => {
  const now = Date.parse('2026-12-15T06:00:00Z')
  const window = { start: '2026-12-15T00:00:00Z', end: '2026-12-15T06:00:00Z' }
  const context = { key: 'indoor', profile: six, window, zone: 'UTC', now, refreshSeconds: 30 }
  const samples = [{ at: '2026-12-15T01:00:00Z', value: 20 }, { at: '2026-12-15T02:00:00Z', value: 21 }]
  const { report } = shapeHistory({ unit: '°C', samples, kind: 'delta', window: { start: '2020-01-01T00:00:00Z', end: '2030-01-01T00:00:00Z' }, maxItems: 400 }, context)
  assert.deepEqual([report.kind, report.window, report.maxItems, report.metric], ['sample', window, 40, 'indoor'], 'the module cannot claim another profile')
  assert.equal(report.gaps.at(-1).reason, 'unknown', 'time without coverage is unknown, not assumed')
  const code = value => shapeHistory(value, context).issue?.code
  assert.equal(code({ unit: '°C', samples, asOf: '2026-12-15T07:00:00Z' }), 'HISTORY_RANGE')
  assert.equal(code({ unit: '°C', samples: [{ at: 'yesterday', value: 1 }] }), 'HISTORY_INSTANT')
  assert.equal(code({ unit: '°C', samples: [{ at: '2026-12-15T05:00:00Z', value: 1 }], extra: true }), 'HISTORY_SHAPE')
  assert.equal(code({ samples }), 'HISTORY_SHAPE', 'a unit is required')
  assert.equal(code({ unit: '°C', samples: Array.from({ length: 41 }, (_, i) => ({ at: iso(Date.parse(window.start) + i * 60000), value: i })) }), 'HISTORY_CAP', 'no silent slicing')
  assert.equal(code([]), 'HISTORY_SHAPE')
  assert.equal(code(null), 'HISTORY_NONE')
})

test('the manifest offers each history kind once, within its cap', () => {
  const base = { module: { path: 'runtime.js', sha256: 'a'.repeat(64) } }
  const offer = { kind: 'sample', windows: ['6h'], resolutions: ['raw'], maxItems: 72 }
  assert.equal(v1ExtensionRuntimeSchema.safeParse({ ...base, history: [offer] }).success, true)
  assert.deepEqual(v1ExtensionRuntimeSchema.parse(base).history, [])
  assert.equal(v1ExtensionRuntimeSchema.safeParse({ ...base, history: [offer, offer] }).success, false)
  assert.equal(v1ExtensionRuntimeSchema.safeParse({ ...base, history: [{ ...offer, kind: 'envelope', maxItems: 65 }] }).success, false)
  assert.equal(v1ExtensionRuntimeSchema.safeParse({ ...base, history: [{ ...offer, windows: ['30d'] }] }).success, false)
})

test('the history cache shares a fetch, serves until freshUntil and keeps the last good report through an outage', async () => {
  const cache = createHistoryCache()
  const request = historyQuery.parse({ kind: 'sample', window: '6h', resolution: 'raw', maxItems: '40' })
  assert.equal(request.maxItems, 40, 'the query string becomes a number')
  const now = Date.now()
  const report = (freshFor, value = 21) => ({
    kind: 'sample', metric: 'indoor', unit: '°C', zone: 'UTC', resolution: 'raw', maxItems: 40,
    window: { start: iso(Math.floor(now / 1000) * 1000 - 3600000), end: iso(Math.floor(now / 1000) * 1000) },
    coverage: [], gaps: [], samples: [{ at: iso(Math.floor(now / 1000) * 1000 - 60000), value }],
    asOf: iso(Math.floor(now / 1000) * 1000), generatedAt: iso(Date.now()), freshUntil: iso(Date.now() + freshFor), revision: 'r',
  })
  let fetches = 0
  const fresh = async () => { fetches++; await new Promise(resolve => setTimeout(resolve, 10)); return { report: report(60_000) } }
  const [first, second] = await Promise.all([cache.get('a', request, fresh), cache.get('a', request, fresh)])
  assert.equal(fetches, 1, 'readers share one fetch')
  assert.deepEqual(first, second)
  assert.equal(first.summary.latest, 21, 'Haku derives the summary')
  await cache.get('a', request, fresh)
  assert.equal(fetches, 1, 'a fresh report is served from the cache')
  assert.equal((await cache.get('a', { ...request, maxItems: 20 }, fresh)).summary.latest, 21)
  assert.equal(fetches, 2, 'another profile is another report')

  await cache.get('b', request, async () => ({ report: report(-1, 19) }))
  const stale = await cache.get('b', request, async () => ({ issue: { code: 'HISTORY_UNAVAILABLE', path: '', message: 'offline' } }))
  assert.equal(stale.summary.latest, 19, 'the last good report stays, already past its freshUntil')
  await assert.rejects(cache.get('b', request, async () => ({ issue: { code: 'HISTORY_CAP', path: '/maxItems', message: 'too many' } })),
    { status: 422, code: 'HISTORY_CAP' })
  await assert.rejects(cache.get('c', request, async () => undefined), { status: 503, code: 'HISTORY_UNAVAILABLE' })
  await assert.rejects(cache.get('c', request, async () => ({ issue: { code: 'HISTORY_NONE', path: '', message: 'none' } })), { status: 404 })
  await assert.rejects(cache.get('c', request, async () => ({ issue: { code: 'HISTORY_INVALID', path: '', message: 'bad' } })), { status: 502 })
})

test('with compare, the cache also reads the previous period up to the same point and states the change (HAK-485)', async () => {
  const cache = createHistoryCache()
  const request = historyQuery.parse({ kind: 'delta', window: 'localDay', resolution: 'hour', maxItems: '25', compare: 'previous' })
  const hour = 3600000, midnight = Date.parse('2026-12-12T00:00:00Z'), now = midnight + 10.5 * hour
  // Every hour today used 1 kWh, every hour yesterday 1.25 kWh: by 10:30, 10.5 kWh against 13.125 kWh.
  const day = (start, until, delta) => {
    const buckets = []
    for (let t = start; t < until; t += hour) buckets.push({ start: iso(t), end: iso(t + hour), delta: delta * (Math.min(t + hour, until) - t) / hour, partial: t + hour > until, reset: false })
    return { kind: 'delta', metric: 'energy', unit: 'kWh', zone: 'UTC', resolution: 'hour', maxItems: 25, window: { start: iso(start), end: iso(start + 24 * hour) },
      coverage: [{ start: iso(start), end: iso(until) }], gaps: [], buckets, asOf: iso(until), generatedAt: iso(until), freshUntil: iso(Date.now() + 60_000), revision: 'r' }
  }
  const asked = []
  const fetch = async at => {
    asked.push(at === undefined ? 'now' : iso(at))
    // Yesterday's full day: the cache cuts it at the same time of day itself.
    return { report: at === undefined ? day(midnight, now, 1) : day(midnight - 24 * hour, midnight, 1.25) }
  }
  const served = await cache.get('meter', request, fetch, 'UTC')
  assert.deepEqual(asked, ['now', '2026-12-11T10:30:00Z'], 'the previous local day, read up to this time of day')
  assert.deepEqual(served.previous.window, { start: '2026-12-11T00:00:00Z', end: '2026-12-12T00:00:00Z' })
  assert.equal(served.previous.total, 13.125)
  assert.deepEqual([served.summary.total, served.summary.previous, served.summary.change, served.summary.changePercent], [10.5, 13.125, -2.625, -20])
  await cache.get('meter', request, fetch, 'UTC')
  assert.equal(asked.length, 2, 'the previous period is read once per report')
  const plain = await cache.get('meter', { ...request, compare: undefined }, fetch, 'UTC')
  assert.equal(plain.previous, undefined)
  assert.deepEqual([plain.summary.previous, plain.summary.change, plain.summary.changePercent], [null, null, null])
  // A previous period that can't be read leaves the comparison null, never the report failed.
  const lost = await createHistoryCache().get('meter', request, async at => at === undefined ? { report: day(midnight, now, 1) } : undefined, 'UTC')
  assert.equal(lost.summary.total, 10.5)
  assert.equal(lost.summary.change, null)
})
