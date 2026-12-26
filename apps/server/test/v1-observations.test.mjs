import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createObservationCache } from '../src/v1/modules/integrations/observations.ts'

test('v1 observations are bounded by catalog identity, generation and receipt freshness', () => {
  const integration = 'fixture'
  const key = 'sensor.temperature'
  const resource = 'first-resource-id'
  const capability = 'sensor.number.v1'
  const receivedAt = '2026-01-01T01:02:03.000Z'
  let now = 0
  const observations = createObservationCache(() => now, () => new Date(receivedAt))
  const catalog = [{ id: resource, key, capabilities: [capability] }]
  const report = (value, tick) => ({
    key, capability, value, availability: value ? 'ready' : 'unavailable',
    reportedAt: '2026-01-01T01:02:03.00000' + tick + 'Z',
  })
  const unavailable = { availability: 'unavailable', value: null, receivedAt: null }
  const read = (generation = 'a', id = resource) => observations.read(integration, generation, id, capability, true)
  observations.begin(integration, 'a')
  // record answers the resources whose reports it kept, for Studio's live values (doc 01, P-HAK-16).
  assert.deepEqual([...observations.record(integration, 'a', [report({ value: 18 }, 1)]).kept], [])
  assert.deepEqual(read(), unavailable)
  observations.setCatalog(integration, 'a', catalog)
  assert.deepEqual([...observations.record(integration, 'a', [report({ value: 20 }, 3)]).kept], [resource])
  assert.deepEqual([...observations.record(integration, 'a', [report({ value: 19 }, 2)]).kept], [])
  assert.deepEqual(read(), { availability: 'stale', value: { value: 20 }, receivedAt })
  observations.setConnected(integration, 'a', true)
  assert.deepEqual(read(), { availability: 'ready', value: { value: 20 }, receivedAt })
  now = 60000
  assert.equal(read().availability, 'stale')
  observations.record(integration, 'a', [report({ value: 20 }, 3)])
  assert.equal(read().availability, 'ready')
  observations.setConnected(integration, 'a', false)
  assert.equal(read().availability, 'stale')

  observations.begin(integration, 'b')
  observations.setCatalog(integration, 'b', catalog)
  observations.record(integration, 'a', [report({ value: 31 }, 4)])
  assert.equal(read('b').value.value, 20)
  observations.setConnected(integration, 'b', true)
  assert.deepEqual(read('b'), unavailable)
  observations.record(integration, 'b', [report({ value: 21 }, 5)])
  assert.equal(read('b').value.value, 21)
  observations.record(integration, 'b', [report(null, 6)])
  assert.deepEqual(read('b'), { availability: 'unavailable', value: null, receivedAt })
  observations.setCatalog(integration, 'b', [{ id: 'new-resource-id', key, capabilities: [capability] }])
  assert.deepEqual(read('b'), unavailable)
  assert.deepEqual(read('b', 'new-resource-id'), unavailable)
  observations.record(integration, 'b', [report({ value: 22 }, 7)])
  assert.equal(read('b', 'new-resource-id').value.value, 22)
  observations.forget(integration)
  assert.deepEqual(read('b', 'new-resource-id'), unavailable)
})

test('a report stays fresh until a minute after the next one is due', () => {
  let now = 0
  const observations = createObservationCache(() => now)
  observations.begin('weather', 'a', 900_000)
  observations.setCatalog('weather', 'a', [{ id: 'home', key: 'home', capabilities: ['weather.forecast.v1'] }])
  observations.setConnected('weather', 'a', true)
  observations.record('weather', 'a', [{ key: 'home', capability: 'weather.forecast.v1', availability: 'ready', reportedAt: '2026-01-01T00:00:00.000Z', value: { temperature: 28 } }])
  const availability = () => observations.read('weather', 'a', 'home', 'weather.forecast.v1', true).availability
  now = 959_999
  assert.equal(availability(), 'ready')
  now = 960_000
  assert.equal(availability(), 'stale')
})

test('changing single resources leaves the reports of the others alone', () => {
  const observations = createObservationCache(() => 0)
  const both = ['sensor.number.v1', 'sensor.state.v1']
  const report = (key, capability) => ({ key, capability, availability: 'ready', reportedAt: '2026-01-01T00:00:00.000Z', value: { value: key } })
  observations.begin('house', 'a')
  observations.setCatalog('house', 'a', ['kept', 'changed', 'gone'].map(key => ({ id: `${key}-id`, key, capabilities: both })))
  observations.setConnected('house', 'a', true)
  observations.record('house', 'a', ['kept', 'changed', 'gone'].flatMap(key => both.map(capability => report(key, capability))))
  const available = (key, capability = both[0]) => observations.read('house', 'a', `${key}-id`, capability, true).availability

  const change = [{ id: 'changed-id', key: 'changed', capabilities: [both[0]] }, { id: 'added-id', key: 'added', capabilities: both }]
  observations.changeCatalog('house', 'before', change, ['kept'])
  assert.equal(available('kept'), 'ready', 'a change from an earlier connection is ignored')
  observations.changeCatalog('house', 'a', change, ['gone'])
  assert.equal(available('kept'), 'ready')
  assert.equal(available('changed'), 'ready')
  assert.equal(available('changed', both[1]), 'unavailable', 'a capability it lost is forgotten')
  assert.equal(available('gone'), 'unavailable')
  assert.deepEqual([...observations.record('house', 'a', [report('added', both[0]), report('gone', both[0])]).kept], ['added-id'])
})

test('record answers only the resources that now read differently', () => {
  let now = 0
  const observations = createObservationCache(() => now, () => new Date(Date.UTC(2026, 0, 1) + now))
  const report = (key, value) => ({ key, capability: 'sensor.state.v1', value, availability: value ? 'ready' : 'unavailable', reportedAt: new Date(Date.UTC(2026, 0, 1) + now).toISOString() })
  const record = (...reports) => [...observations.record('house', 'a', reports).changed]
  observations.begin('house', 'a')
  observations.setCatalog('house', 'a', ['door', 'lamp'].map(key => ({ id: key + '-id', key, capabilities: ['sensor.state.v1'] })))
  observations.setConnected('house', 'a', true)
  assert.deepEqual(record(report('door', { state: 'on', tags: ['a'] }), report('lamp', { state: 'on' })), ['door-id', 'lamp-id'])

  now = 30_000
  assert.deepEqual(record(report('door', { state: 'on', tags: ['a'] }), report('lamp', { state: 'off' })), ['lamp-id'])
  // The unchanged report still counts as received: it is fresh for another minute.
  assert.equal(observations.read('house', 'a', 'door-id', 'sensor.state.v1', true).receivedAt, '2026-01-01T00:00:30.000Z')
  now = 80_000
  assert.equal(observations.read('house', 'a', 'door-id', 'sensor.state.v1', true).availability, 'ready')

  // The same value after it went stale is ready again, which Studio must hear.
  now = 100_000
  assert.equal(observations.read('house', 'a', 'door-id', 'sensor.state.v1', true).availability, 'stale')
  assert.deepEqual(record(report('door', { state: 'on', tags: ['a'] })), ['door-id'])
  assert.deepEqual(record(report('door', null)), ['door-id'])
  assert.deepEqual(record(report('door', null)), [])
})
