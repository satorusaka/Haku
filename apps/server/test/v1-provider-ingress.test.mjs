import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { providerFrameBytes, providerFrameSchema, providerInvocationSchema, providerMaxResources, providerResourceSchema, v2StandardCapabilities } from '@haku/contracts'
import { ProviderProtocolError, createProviderIngress } from '../src/v1/modules/integrations/provider-ingress.ts'

const snapshotId = randomUUID()
const light = { key: 'light.kitchen', label: 'Kitchen light', capabilities: ['light.power.v1'] }
const sensor = { key: 'sensor.kitchen', label: 'Kitchen temperature', capabilities: ['sensor.number.v1'] }
const reportedAt = '2026-01-01T12:00:00Z'
const ready = { type: 'ready', providerInstanceId: randomUUID(), capabilities: [...light.capabilities, ...sensor.capabilities] }
const catalog = { type: 'catalog', snapshotId, batch: 0, final: true, resources: [light, sensor] }
const observation = { key: light.key, capability: 'light.power.v1', reportedAt, availability: 'ready', value: { isOn: true } }
const event = { type: 'event', key: light.key, capability: observation.capability, name: 'changed',
  eventId: randomUUID(), occurredAt: reportedAt, value: { isOn: true } }

test('provider schemas validate capability names and bounded values', () => {
  const frame = body => providerFrameSchema.safeParse({ seq: 1, ...body }).success
  assert.equal(frame({ ...ready, providerInstanceId: undefined }), false)
  assert.equal(frame({ ...ready, capabilities: ['sensor.number.v2'] }), true)
  assert.equal(providerResourceSchema.safeParse({ ...light, icon: 'lightbulb' }).success, true, 'an icon from the Haku set')
  assert.equal(providerResourceSchema.safeParse({ ...light, icon: 'mdi:lightbulb' }).success, false)
  // A part of a device names the device's key (ADR-036), never its own.
  const part = { key: 'climate.bedroom#fan_mode', label: 'Bedroom AC · Fan mode', capabilities: ['control.mode.v1'], partOf: 'climate.bedroom' }
  assert.equal(providerResourceSchema.safeParse(part).success, true, 'a device part')
  assert.equal(providerResourceSchema.safeParse({ ...part, partOf: part.key }).success, false, 'not a part of itself')
  assert.equal(providerResourceSchema.safeParse({ ...part, partOf: '' }).success, false)
  const invoke = { invocationId: randomUUID(), key: light.key, capability: 'light.power.v1', action: 'setPower', args: { isOn: false }, expiresAt: reportedAt }
  const invokes = body => providerInvocationSchema.safeParse(body).success
  assert.equal(invokes(invoke), true)
  // An invocation names any capability action with scalar arguments; the server checks them against the capability.
  assert.equal(invokes({ ...invoke, capability: 'example.github.contributions.v1', action: 'refresh', args: {} }), true)
  assert.equal(invokes({ ...invoke, args: { isOn: { nested: true } } }), false)
  assert.equal(invokes({ ...invoke, action: 'Set-Power' }), false)
  assert.equal(invokes({ ...invoke, capability: 'Light' }), false)
  const accepts = report => frame({ type: 'observations', observations: [report] })
  assert.equal(accepts(observation), true)
  assert.equal(accepts({ ...observation, value: null }), false)
  assert.equal(accepts({ ...observation, availability: 'unavailable', value: null }), true)
  assert.equal(accepts({ ...observation, availability: 'unavailable' }), false)
  assert.equal(accepts({ ...observation, value: 'on' }), false, 'a report is an object')
  assert.equal(accepts({ ...observation, capability: 'sensor.number.v1', value: { value: 23.5, unit: '°C' } }), true)
  assert.equal(frame(event), true)
  assert.equal(frame({ ...event, name: 'unknown' }), false)
})

test('provider ingress assembles a complete catalog before baseline and live events', () => {
  const { accept } = createProviderIngress()
  assert.equal(accept(ready).type, 'ready')
  assert.equal(accept({ ...catalog, final: false, resources: [light] }), null)
  assert.deepEqual(accept({ ...catalog, batch: 1, resources: [sensor] }),
    { type: 'catalog.complete', snapshotId, seq: 3, resources: [light, sensor] }, 'Haku numbers the frames itself')
  const observations = { type: 'observations', observations: [observation] }
  assert.equal(accept(observations).baseline, true)
  assert.equal(accept({ type: 'baseline.end', snapshotId }).type, 'baseline.end')
  assert.equal(accept(observations).baseline, false)
  assert.equal(accept(event).type, 'event')
  assert.equal(accept({ type: 'resources.changed', upserts: [], retiredKeys: [light.key] }).type, 'resources.changed')
  assert.throws(() => accept(event), /unknown resource capability/)
})

test('provider ingress checks reports against the capability schema and leaves out unsupported capabilities', () => {
  const contributions = {
    report: { type: 'object', required: ['total'], properties: { total: { type: 'integer', minimum: 0 } } },
    actions: { refresh: { args: { type: 'object', properties: {} } } },
  }
  const graph = { key: 'graph', label: 'Graph', capabilities: ['example.github.contributions.v1'] }
  const other = { key: 'other', label: 'Other', capabilities: ['example.other.feed.v1', 'sensor.number.v1'] }
  const unserved = { key: 'unserved', label: 'Unserved', capabilities: ['example.other.feed.v1'] }
  let rejected = 0
  const { accept } = createProviderIngress({ ...v2StandardCapabilities, 'example.github.contributions.v1': contributions },
    count => { rejected += count })
  const advertised = ['light.power.v1', 'sensor.number.v1', 'sensor.number.v9', 'example.github.contributions.v1', 'example.other.feed.v1']
  assert.deepEqual(accept({ ...ready, capabilities: advertised }).capabilities,
    ['light.power.v1', 'sensor.number.v1', 'example.github.contributions.v1'])
  const complete = accept({ ...catalog, resources: [light, graph, other, unserved] })
  assert.deepEqual(complete.resources.map(item => [item.key, item.capabilities]), [
    ['light.kitchen', ['light.power.v1']], ['graph', ['example.github.contributions.v1']], ['other', ['sensor.number.v1']],
  ], 'unsupported capabilities, and resources left with none, are not recorded')
  const report = (key, capability, value) => ({ key, capability, reportedAt, availability: 'ready', value })
  const batch = accept({ type: 'observations', observations: [
    report('graph', 'example.github.contributions.v1', { total: 12 }),
    report('graph', 'example.github.contributions.v1', { total: -1 }),
    report('graph', 'example.github.contributions.v1', { total: 1, extra: true }),
    report(light.key, 'light.power.v1', { isOn: true, level: 140 }),
    report('other', 'example.other.feed.v1', { count: 1 }),
  ] })
  assert.deepEqual(batch.observations.map(item => item.value), [{ total: 12 }])
  assert.equal(rejected, 3, 'invalid reports are counted; unsupported ones are only left out')
  accept({ type: 'baseline.end', snapshotId })
  const change = value => ({ ...event, key: 'graph', capability: 'example.github.contributions.v1', eventId: randomUUID(), value })
  assert.equal(accept(change({ total: 13 })).type, 'event')
  assert.equal(accept(change({ total: 'many' })), null)
  assert.equal(rejected, 4)
  const delta = accept({ type: 'resources.changed', upserts: [{ ...graph, capabilities: ['example.other.feed.v1'] }], retiredKeys: [] })
  assert.deepEqual([delta.upserts, delta.retiredKeys], [[], ['graph']], 'a resource left without a served capability is retired')
})

test('provider ingress rejects incomplete, malformed, oversized and out-of-order updates', () => {
  const ingress = (...steps) => {
    const { accept } = createProviderIngress()
    for (const body of steps) accept(body)
    return accept
  }
  const bad = (accept, body, message) => assert.throws(() => accept(body), message)
  bad(ingress(), { type: 'ready', padding: 'x'.repeat(providerFrameBytes) }, /size limit/)
  bad(ingress(), { type: 'unknown' }, ProviderProtocolError)
  bad(ingress(), catalog, /first frame/)
  bad(ingress(ready), ready, /Only one ready/)
  bad(ingress(ready), { ...catalog, batch: 1 }, /ordered snapshot/)
  bad(ingress(ready), { ...catalog, final: false, resources: [] }, /nonfinal catalog/)
  bad(ingress(ready), { ...catalog, resources: [light, light] }, /duplicate resource keys/)
  bad(ingress({ ...ready, capabilities: [] }), catalog, /has not advertised/)
  bad(ingress(ready), { type: 'observations', observations: [observation] }, /complete catalog/)
  bad(ingress(ready, catalog), event, /complete baseline/)
  bad(ingress(ready, catalog), { type: 'baseline.end', snapshotId: randomUUID() }, /match the completed catalog/)
  bad(ingress(ready, catalog), { type: 'resources.changed', upserts: [light], retiredKeys: [] }, /complete baseline/)

  const accept = ingress(ready)
  for (let batch = 0; batch < providerMaxResources / 100; batch++) {
    const resources = Array.from({ length: 100 }, (_, index) => ({ ...sensor, key: 'sensor.' + (100 * batch + index) }))
    assert.equal(accept({ ...catalog, batch, final: false, resources }), null)
  }
  bad(accept, { ...catalog, batch: providerMaxResources / 100, resources: [light] }, /resource limit/)
})
