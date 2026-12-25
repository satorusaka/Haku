import assert from 'node:assert/strict'
import test from 'node:test'
import { deltasFrom, envelopeFrom, historyCapabilitiesOf, intervalsFrom, samplesFrom } from '../../../extensions/home-assistant/src/history.ts'

const now = Date.parse('2026-12-17T04:00:00Z')
const hour = 3600_000
const temperature = { entity_id: 'sensor.living_temperature', state: '23.4', attributes: { unit_of_measurement: '°C', state_class: 'measurement' } }
const energy = { entity_id: 'sensor.energy', state: '120.5', attributes: { unit_of_measurement: 'kWh', state_class: 'total_increasing' } }
const door = { entity_id: 'binary_sensor.front_door', state: 'off', attributes: { device_class: 'door' } }

test('every numeric sensor, meter and binary sensor offers history automatically (HAK-328)', () => {
  assert.deepEqual(historyCapabilitiesOf(temperature, ['sensor.number.v1']), ['history.sample.v1', 'history.envelope.v1'])
  assert.deepEqual(historyCapabilitiesOf(energy, ['sensor.number.v1']), ['history.sample.v1', 'history.envelope.v1', 'history.delta.v1'])
  assert.deepEqual(historyCapabilitiesOf(door, ['sensor.binary.v1']), ['history.state.v1'])
  assert.deepEqual(historyCapabilitiesOf({ entity_id: 'sensor.status', state: 'ok', attributes: {} }, ['sensor.text.v1']), [])
  // On/off devices draw on a Timeline too (Jimmy, 21 Dec 2026), once Haku offers the entity at all.
  for (const id of ['light.kitchen', 'switch.front', 'fan.bedroom', 'input_boolean.guest_mode']) {
    assert.deepEqual(historyCapabilitiesOf({ entity_id: id, state: 'on', attributes: {} }, ['x.v1']), ['history.state.v1'], id)
  }
  assert.deepEqual(historyCapabilitiesOf({ entity_id: 'switch.unsupported', state: 'on', attributes: {} }, []), [])
})

test('samples keep breaks, stay inside the window and thin out past the cap', () => {
  const window = { start: now - 6 * hour, end: now }
  const rows = [
    { at: window.start - hour, state: '20' },
    { at: window.start + hour, state: '21' },
    { at: window.start + 2 * hour, state: 'unavailable' },
    { at: window.start + 3 * hour, state: '22.5' },
  ]
  assert.deepEqual(samplesFrom(rows, window, now, 100), [
    { at: '2026-12-16T23:00:00Z', value: 21 }, { at: '2026-12-17T00:00:00Z', value: null }, { at: '2026-12-17T01:00:00Z', value: 22.5 },
  ])
  const many = Array.from({ length: 360 }, (_, index) => ({ at: window.start + index * 60_000, state: String(index) }))
  const thinned = samplesFrom(many, window, now, 36)
  assert.equal(thinned.length, 36)
  assert.equal(thinned.at(-1).value, 359)
})

test('envelopes report first, last, min and max per bucket and skip empty buckets', () => {
  const window = { start: now - 2 * hour, end: now }
  const rows = [
    { at: window.start + 5 * 60_000, state: '10' }, { at: window.start + 20 * 60_000, state: '4' },
    { at: window.start + 40 * 60_000, state: '12' }, { at: window.start + 50 * 60_000, state: 'unknown' },
  ]
  const buckets = envelopeFrom(rows, window, now, hour)
  assert.equal(buckets.length, 1)
  assert.deepEqual([buckets[0].first.value, buckets[0].last.value, buckets[0].min.value, buckets[0].max.value, buckets[0].count], [10, 12, 4, 12, 3])
})

test('state intervals carry in the state from before the window and merge repeats', () => {
  const window = { start: now - 6 * hour, end: now }
  const rows = [
    { at: window.start, state: 'off' }, { at: window.start + hour, state: 'on' }, { at: window.start + hour + 60_000, state: 'on' },
    { at: window.start + 2 * hour, state: 'off' }, { at: window.start + 3 * hour, state: 'unavailable' },
  ]
  assert.deepEqual(intervalsFrom(rows, window, now).map(item => [item.state, item.carryIn, item.end === null]), [
    ['closed', true, false], ['open', false, false], ['closed', false, false], ['unknown', false, true],
  ])
})

test('meter deltas come from statistics; the running bucket is partial', () => {
  const window = { start: now - 3 * hour, end: now + hour }
  const result = { 'sensor.energy': [
    { start: window.start - hour, end: window.start, change: 9 },
    { start: window.start, end: window.start + hour, change: 0.4 },
    { start: (window.start + hour) / 1000, end: (window.start + 2 * hour) / 1000, change: 0.6 },
    { start: now - hour / 2, end: now + hour / 2, change: 0.1 },
  ] }
  const buckets = deltasFrom(result['sensor.energy'], window, now)
  assert.deepEqual(buckets.map(bucket => [bucket.delta, bucket.partial]), [[0.4, false], [0.6, false], [0.1, true]])
})
