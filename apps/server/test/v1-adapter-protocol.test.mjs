import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { adapterV1FrameBytes, adapterV1FromAdapterSchema, adapterV1FromHakuSchema, adapterV1ResourceSchema, v2StandardCapabilities } from '@haku/contracts'
import { AdapterProtocolError, createAdapterIngress } from '../src/v1/modules/integrations/adapter-ingress.ts'

const generation = randomUUID()
const snapshotId = randomUUID()
const light = { key: 'light.kitchen', label: 'Kitchen light', capabilities: ['light.power.v1'] }
const sensor = { key: 'sensor.kitchen', label: 'Kitchen temperature', capabilities: ['sensor.number.v1'] }
const reportedAt = '2026-01-01T12:00:00Z'
const ready = { type: 'ready', major: 1, adapterName: 'Example', adapterVersion: '1.0', providerInstanceId: randomUUID(),
  capabilities: [...light.capabilities, ...sensor.capabilities] }
const catalog = { type: 'catalog', snapshotId, batch: 0, final: true, resources: [light, sensor] }
const observation = { key: light.key, capability: 'light.power.v1', reportedAt, availability: 'ready', value: { isOn: true } }
const event = { type: 'event', key: light.key, capability: observation.capability, name: 'changed',
  eventId: randomUUID(), occurredAt: reportedAt, value: { isOn: true } }
const envelope = (seq, body) => ({ v: 1, generation, seq, ...body })
const encode = (seq, body) => Buffer.from(JSON.stringify(envelope(seq, body)))

test('v1 adapter schemas validate directions, capability names and bounded values', () => {
  const hello = envelope(1, { type: 'hello', integrationId: randomUUID(), supportedMajors: [1] })
  assert.equal(adapterV1FromHakuSchema.safeParse(hello).success, true)
  assert.equal(adapterV1FromAdapterSchema.safeParse(hello).success, false)
  assert.equal(adapterV1FromHakuSchema.safeParse(envelope(1, ready)).success, false)
  assert.equal(adapterV1FromAdapterSchema.safeParse(envelope(1, { ...ready, providerInstanceId: undefined })).success, false)
  assert.equal(adapterV1FromAdapterSchema.safeParse(envelope(1, { ...ready, capabilities: ['sensor.number.v2'] })).success, true)
  assert.equal(adapterV1ResourceSchema.safeParse({ ...light, icon: 'lightbulb' }).success, true, 'an icon from the Haku set')
  assert.equal(adapterV1ResourceSchema.safeParse({ ...light, icon: 'mdi:lightbulb' }).success, false)
  // A part of a device names the device's key (ADR-036), never its own.
  const part = { key: 'climate.bedroom#fan_mode', label: 'Bedroom AC · Fan mode', capabilities: ['control.mode.v1'], partOf: 'climate.bedroom' }
  assert.equal(adapterV1ResourceSchema.safeParse(part).success, true, 'a device part')
  assert.equal(adapterV1ResourceSchema.safeParse({ ...part, partOf: part.key }).success, false, 'not a part of itself')
  assert.equal(adapterV1ResourceSchema.safeParse({ ...part, partOf: '' }).success, false)
  const invoke = envelope(2, { type: 'invoke', invocationId: randomUUID(), key: light.key, capability: 'light.power.v1',
    action: 'setPower', args: { isOn: false }, expiresAt: reportedAt })
  assert.equal(adapterV1FromHakuSchema.safeParse(invoke).success, true)
  // The wire carries any capability action with scalar arguments; the server checks them against the capability.
  assert.equal(adapterV1FromHakuSchema.safeParse({ ...invoke, capability: 'example.github.contributions.v1', action: 'refresh', args: {} }).success, true)
  assert.equal(adapterV1FromHakuSchema.safeParse({ ...invoke, args: { isOn: { nested: true } } }).success, false)
  assert.equal(adapterV1FromHakuSchema.safeParse({ ...invoke, action: 'Set-Power' }).success, false)
  assert.equal(adapterV1FromHakuSchema.safeParse({ ...invoke, capability: 'Light' }).success, false)
  const accepts = report => adapterV1FromAdapterSchema.safeParse(envelope(3, { type: 'observations', observations: [report] })).success
  assert.equal(accepts(observation), true)
  assert.equal(accepts({ ...observation, value: null }), false)
  assert.equal(accepts({ ...observation, availability: 'unavailable', value: null }), true)
  assert.equal(accepts({ ...observation, availability: 'unavailable' }), false)
  assert.equal(accepts({ ...observation, value: 'on' }), false, 'a report is an object')
  assert.equal(accepts({ ...observation, capability: 'sensor.number.v1', value: { value: 23.5, unit: '°C' } }), true)
  assert.equal(adapterV1FromAdapterSchema.safeParse(envelope(8, event)).success, true)
  assert.equal(adapterV1FromAdapterSchema.safeParse(envelope(8, { ...event, name: 'unknown' })).success, false)
})

test('v1 adapter ingress assembles a complete catalog before baseline and live events', () => {
  const { accept } = createAdapterIngress(generation)
  assert.equal(accept(encode(1, ready)).type, 'ready')
  assert.equal(accept(encode(80, { ...catalog, generation: randomUUID() })), null)
  assert.equal(accept(encode(2, { ...catalog, final: false, resources: [light] })), null)
  assert.equal(accept(encode(2, { ...catalog, final: false, resources: [light] })), null)
  const complete = accept(encode(3, { ...catalog, batch: 1, resources: [sensor] }))
  assert.deepEqual(complete, { type: 'catalog.complete', snapshotId, seq: 3, resources: [light, sensor] })
  const observations = { type: 'observations', observations: [observation] }
  assert.equal(accept(encode(4, observations)).baseline, true)
  assert.equal(accept(encode(5, { type: 'baseline.end', snapshotId })).type, 'baseline.end')
  assert.equal(accept(encode(6, observations)).baseline, false)
  assert.equal(accept(encode(7, event)).type, 'event')
  assert.equal(accept(encode(8, { type: 'resources.changed', upserts: [], retiredKeys: [light.key] })).type, 'resources.changed')
  assert.throws(() => accept(encode(9, event)), /unknown resource capability/)
})

test('v1 adapter ingress checks reports against the capability schema and leaves out unsupported capabilities', () => {
  const contributions = {
    report: { type: 'object', required: ['total'], properties: { total: { type: 'integer', minimum: 0 } } },
    actions: { refresh: { args: { type: 'object', properties: {} } } },
  }
  const graph = { key: 'graph', label: 'Graph', capabilities: ['example.github.contributions.v1'] }
  const other = { key: 'other', label: 'Other', capabilities: ['example.other.feed.v1', 'sensor.number.v1'] }
  const unserved = { key: 'unserved', label: 'Unserved', capabilities: ['example.other.feed.v1'] }
  let rejected = 0
  const { accept } = createAdapterIngress(generation, { ...v2StandardCapabilities, 'example.github.contributions.v1': contributions },
    count => { rejected += count })
  const advertised = ['light.power.v1', 'sensor.number.v1', 'sensor.number.v9', 'example.github.contributions.v1', 'example.other.feed.v1']
  assert.deepEqual(accept(encode(1, { ...ready, capabilities: advertised })).capabilities,
    ['light.power.v1', 'sensor.number.v1', 'example.github.contributions.v1'])
  const complete = accept(encode(2, { ...catalog, resources: [light, graph, other, unserved] }))
  assert.deepEqual(complete.resources.map(item => [item.key, item.capabilities]), [
    ['light.kitchen', ['light.power.v1']], ['graph', ['example.github.contributions.v1']], ['other', ['sensor.number.v1']],
  ], 'unsupported capabilities, and resources left with none, are not recorded')
  const report = (key, capability, value) => ({ key, capability, reportedAt, availability: 'ready', value })
  const batch = accept(encode(3, { type: 'observations', observations: [
    report('graph', 'example.github.contributions.v1', { total: 12 }),
    report('graph', 'example.github.contributions.v1', { total: -1 }),
    report('graph', 'example.github.contributions.v1', { total: 1, extra: true }),
    report(light.key, 'light.power.v1', { isOn: true, level: 140 }),
    report('other', 'example.other.feed.v1', { count: 1 }),
  ] }))
  assert.deepEqual(batch.observations.map(item => item.value), [{ total: 12 }])
  assert.equal(rejected, 3, 'invalid reports are counted; unsupported ones are only left out')
  accept(encode(4, { type: 'baseline.end', snapshotId }))
  const change = value => ({ ...event, key: 'graph', capability: 'example.github.contributions.v1', eventId: randomUUID(), value })
  assert.equal(accept(encode(5, change({ total: 13 }))).type, 'event')
  assert.equal(accept(encode(6, change({ total: 'many' }))), null)
  assert.equal(rejected, 4)
  const delta = accept(encode(7, { type: 'resources.changed', upserts: [{ ...graph, capabilities: ['example.other.feed.v1'] }], retiredKeys: [] }))
  assert.deepEqual([delta.upserts, delta.retiredKeys], [[], ['graph']], 'a resource left without a served capability is retired')
})

test('v1 adapter ingress rejects incomplete, malformed, oversized and out-of-order traffic', () => {
  const ingress = (...steps) => {
    const { accept } = createAdapterIngress(generation)
    for (const [seq, body] of steps) accept(encode(seq, body))
    return accept
  }
  const bad = (accept, seq, body, message) => assert.throws(() => accept(encode(seq, body)), message)
  assert.throws(() => ingress()(Buffer.alloc(adapterV1FrameBytes + 1)), { closeCode: 1009 })
  assert.throws(() => ingress()(Buffer.from([0xC3, 0x28])), AdapterProtocolError)
  assert.throws(() => ingress()(Buffer.from('{')), AdapterProtocolError)
  bad(ingress(), 1, catalog, /first adapter frame/)
  bad(ingress(), 2, ready, /sequence has a gap/)
  bad(ingress([1, ready]), 2, { ...catalog, batch: 1 }, /ordered snapshot/)
  bad(ingress([1, ready]), 2, { ...catalog, final: false, resources: [] }, /nonfinal catalog/)
  bad(ingress([1, ready]), 2, { ...catalog, resources: [light, light] }, /duplicate resource keys/)
  bad(ingress([1, { ...ready, capabilities: [] }]), 2, catalog, /has not advertised/)
  bad(ingress([1, ready]), 2, { type: 'observations', observations: [observation] }, /complete catalog/)
  bad(ingress([1, ready], [2, catalog]), 3, event, /complete baseline/)
  bad(ingress([1, ready], [2, catalog]), 3, { type: 'baseline.end', snapshotId: randomUUID() }, /match the completed catalog/)
  bad(ingress([1, ready], [2, catalog]), 3, { type: 'resources.changed', upserts: [light], retiredKeys: [] }, /complete baseline/)

  const accept = ingress([1, ready])
  for (let batch = 0; batch < 20; batch++) {
    const resources = Array.from({ length: 100 }, (_, index) => ({ ...sensor, key: 'sensor.' + (100 * batch + index) }))
    assert.equal(accept(encode(2 + batch, { ...catalog, batch, final: false, resources })), null)
  }
  assert.throws(() => accept(encode(22, { ...catalog, batch: 20, resources: [light] })), { closeCode: 1009 })
})
