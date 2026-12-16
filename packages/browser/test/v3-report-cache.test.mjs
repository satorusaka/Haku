// The display's last-known v3 reports (HAK-283): kept per binding, restored stale, a skeleton only when nothing is kept.
import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cacheEntries, offlineResources, reportCache, withCachedReports } from '../src/v3/report-cache.ts'

const resource = (id, report, availability = 'ready', extra = {}) =>
  ({ id, label: id, capability: 'light.control.v1', report, availability, actions: ['setPower'], complete: true, ...extra })

test('only ready reports are kept, stamped with when they arrived', () => {
  const now = Date.parse('2026-12-16T04:00:00Z')
  const entries = cacheEntries({
    lamp: resource('light.lamp', { isOn: true }),
    hall: resource('light.hall', { isOn: false }, 'stale'),
    desk: resource('light.desk', null, 'loading'),
    porch: resource('light.porch', { isOn: true }, 'ready', { asOf: '2026-12-16T03:59:00Z' }),
  }, now)
  assert.deepEqual(Object.keys(entries), ['light.lamp', 'light.porch'])
  assert.equal(entries['light.lamp'].asOf, '2026-12-16T04:00:00.000Z')
  assert.equal(entries['light.porch'].asOf, '2026-12-16T03:59:00Z')
})

test('a binding with no report takes its cached one as stale; others keep theirs or load with a skeleton', () => {
  const cached = {
    'light.lamp': { capability: 'light.control.v1', report: { isOn: true }, asOf: '2026-12-16T03:00:00Z' },
    'light.hall': { capability: 'cover.position.v1', report: { position: 10 }, asOf: '2026-12-16T03:00:00Z' },
  }
  const restored = withCachedReports({
    lamp: resource('light.lamp', null, 'loading'),
    hall: resource('light.hall', null, 'loading'),
    desk: resource('light.desk', null, 'loading'),
    live: resource('light.lamp', { isOn: false }),
  }, cached)
  assert.deepEqual([restored.lamp.availability, restored.lamp.report, restored.lamp.asOf], ['stale', { isOn: true }, '2026-12-16T03:00:00Z'])
  // Cached for another kind of device: ignored.
  assert.equal(restored.hall.availability, 'loading')
  assert.equal(restored.desk.availability, 'loading')
  assert.deepEqual(restored.live.report, { isOn: false })
})

test('offline, every binding is inert and at its last cached report', () => {
  const offline = offlineResources({ lamp: resource('light.lamp', { isOn: false }), desk: resource('light.desk', { isOn: true }) },
    { 'light.lamp': { capability: 'light.control.v1', report: { isOn: true }, asOf: '2026-12-16T03:00:00Z' } })
  assert.deepEqual([offline.lamp.availability, offline.lamp.report, offline.lamp.actions], ['stale', { isOn: true }, []])
  assert.deepEqual([offline.desk.availability, offline.desk.report], ['loading', null])
})

test('reports survive a new cache over the same database, and clear forgets them', async () => {
  const name = 'haku-display-v3-test'
  await reportCache(name).save({ lamp: resource('light.lamp', { isOn: true }) }, Date.parse('2026-12-16T04:00:00Z'))
  await reportCache(name).set('last-good', { revisionId: 'r1' })
  const reopened = reportCache(name)
  assert.deepEqual(await reopened.load(['light.lamp', 'light.desk']),
    { 'light.lamp': { capability: 'light.control.v1', report: { isOn: true }, asOf: '2026-12-16T04:00:00.000Z' } })
  assert.deepEqual(await reopened.get('last-good'), { revisionId: 'r1' })
  await reopened.clear()
  assert.deepEqual(await reopened.load(['light.lamp']), {})
  assert.equal(await reopened.get('last-good'), undefined)
})
