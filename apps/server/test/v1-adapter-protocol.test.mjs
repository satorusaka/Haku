import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { adapterV1FrameBytes, adapterV1FromAdapterSchema, adapterV1FromHakuSchema } from '@haku/contracts'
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

test('v1 adapter schemas validate directions, enumerated capabilities and typed values', () => {
  const hello = envelope(1, { type: 'hello', integrationId: randomUUID(), supportedMajors: [1] })
  assert.equal(adapterV1FromHakuSchema.safeParse(hello).success, true)
  assert.equal(adapterV1FromAdapterSchema.safeParse(hello).success, false)
  assert.equal(adapterV1FromHakuSchema.safeParse(envelope(1, ready)).success, false)
  assert.equal(adapterV1FromAdapterSchema.safeParse(envelope(1, { ...ready, providerInstanceId: undefined })).success, false)
  assert.equal(adapterV1FromAdapterSchema.safeParse(envelope(1, { ...ready, capabilities: ['sensor.number.v2'] })).success, true)
  const invoke = envelope(2, { type: 'invoke', invocationId: randomUUID(), key: light.key, capability: 'light.power.v1',
    action: 'setPower', args: { isOn: false }, expiresAt: reportedAt })
  assert.equal(adapterV1FromHakuSchema.safeParse(invoke).success, true)
  assert.equal(adapterV1FromHakuSchema.safeParse({ ...invoke, args: { isOn: false, extra: true } }).success, false)
  assert.equal(adapterV1FromHakuSchema.safeParse({ ...invoke, capability: 'sensor.number.v1' }).success, false)
  const accepts = report => adapterV1FromAdapterSchema.safeParse(envelope(3, { type: 'observations', observations: [report] })).success
  assert.equal(accepts(observation), true)
  assert.equal(accepts({ ...observation, value: null }), false)
  assert.equal(accepts({ ...observation, availability: 'unavailable', value: null }), true)
  assert.equal(accepts({ ...observation, availability: 'unavailable' }), false)
  assert.equal(accepts({ ...observation, capability: 'sensor.number.v1', value: { value: Infinity } }), false)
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
