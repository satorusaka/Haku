// Fans (ADR-033 amendment, fans): fan.control.v1 reports power, speed, preset, oscillation and direction, and its actions
// map to Home Assistant's fan services; oscillation and direction are also device parts for the basic widgets.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { v2ReportValidator, v2StandardCapabilities } from '@haku/contracts'
import { argumentsValidator, confirmationFor } from '../src/v1/modules/displays/control-contract.ts'
import { fanControlReport, fanControlService, fanPresets } from '../src/v1/modules/integrations/providers/home-assistant/fans.ts'
import { deviceParts, partReport, partService } from '../src/v1/modules/integrations/providers/home-assistant/parts.ts'
import { connectHomeAssistant } from '../src/v1/modules/integrations/providers/home-assistant/session.ts'
import { fakeHomeAssistant } from '../test-support/fake-ha-v1.mjs'

const address = Object.values(networkInterfaces()).flat().find(item =>
  item?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address))?.address
const valid = value => v2ReportValidator(v2StandardCapabilities['fan.control.v1']).safeParse(value).success
const all = 1 | 2 | 4 | 8
const fan = (state, attributes = {}) => ({
  entity_id: 'fan.bedroom', state, last_updated: '2026-12-08T09:00:00.000000+00:00',
  attributes: {
    friendly_name: 'Bedroom fan', supported_features: all, percentage: 50, percentage_step: 33.333333, preset_mode: 'sleep',
    preset_modes: ['auto', 'sleep', 'breeze'], oscillating: true, direction: 'forward', ...attributes,
  },
})

async function waitFor(predicate) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const result = predicate()
    if (result) return result
    await sleep(10)
  }
  assert.fail('Expected adapter update was not received.')
}

test('fan.control.v1 reports power, speed, preset, oscillation and direction', () => {
  const report = fanControlReport(fan('on'))
  assert.deepEqual(report, {
    isOn: true, speed: 50, speedStep: 33.33, preset: 'sleep', presets: ['auto', 'sleep', 'breeze'], oscillating: true, direction: 'forward',
    directions: ['forward', 'reverse'], supports: { speed: true, preset: true, oscillate: true, direction: true },
  })
  assert.ok(valid(report))
  const off = fanControlReport(fan('off', { percentage: 0, preset_mode: null }))
  assert.deepEqual([off.isOn, off.speed, off.preset], [false, 0, null])
  assert.ok(valid(off))
  // A fan that only switches reads 100 while on and has none of the extras.
  const plain = fanControlReport(fan('on', { supported_features: 0, percentage: null, percentage_step: undefined }))
  assert.deepEqual(plain, {
    isOn: true, speed: 100, speedStep: 1, preset: null, presets: [], oscillating: null, direction: null, directions: [],
    supports: { speed: false, preset: false, oscillate: false, direction: false },
  })
  assert.ok(valid(plain))
  assert.equal(fanControlReport(fan('unavailable')), null)
  assert.equal(fanControlReport(fan('on', { direction: 'sideways' })).direction, null)
  assert.equal(fanControlReport(fan('on', { percentage: null })).speed, null, 'on with a speed it does not report')
  assert.deepEqual(fanPresets(fan('on', { preset_modes: ['a', 'a', 3, '', 'b\u0007', ...Array.from({ length: 20 }, (_, i) => `p${i}`)] })).length, 16)
})

test('fan.control.v1 actions map to fan services, refusing what the fan does not take', () => {
  const on = fan('on')
  assert.deepEqual(fanControlService('setPower', { isOn: false }, on), { domain: 'fan', service: 'turn_off' })
  assert.deepEqual(fanControlService('setSpeed', { speed: 67 }, on), { domain: 'fan', service: 'set_percentage', service_data: { percentage: 67 } })
  assert.deepEqual(fanControlService('setSpeed', { speed: 0 }, on), { domain: 'fan', service: 'turn_off' })
  assert.deepEqual(fanControlService('setPreset', { preset: 'breeze' }, on), { domain: 'fan', service: 'set_preset_mode', service_data: { preset_mode: 'breeze' } })
  assert.deepEqual(fanControlService('setOscillating', { oscillating: false }, on), { domain: 'fan', service: 'oscillate', service_data: { oscillating: false } })
  assert.deepEqual(fanControlService('setDirection', { direction: 'reverse' }, on), { domain: 'fan', service: 'set_direction', service_data: { direction: 'reverse' } })
  for (const [action, args] of [['setPreset', { preset: 'turbo' }], ['setDirection', { direction: 'up' }], ['setSpeed', { speed: 101 }],
    ['setSpeed', { speed: 50.5 }], ['setOscillating', { oscillating: 'yes' }], ['setPower', { isOn: true, extra: 1 }], ['setWarmth', { kelvin: 3000 }]]) {
    assert.equal(fanControlService(action, args, on), undefined, `${action} ${JSON.stringify(args)}`)
  }
  const plain = fan('on', { supported_features: 0 })
  assert.deepEqual(fanControlService('setSpeed', { speed: 40 }, plain), { domain: 'fan', service: 'turn_on' }, 'a fan without speeds only switches')
  for (const [action, args] of [['setPreset', { preset: 'sleep' }], ['setOscillating', { oscillating: true }], ['setDirection', { direction: 'reverse' }]]) {
    assert.equal(fanControlService(action, args, plain), undefined, `a fan without the feature refuses ${action}`)
  }
})

test('fan.control.v1 confirms a speed within the fan step, and checks its arguments', () => {
  const report = { isOn: true, speed: 67, speedStep: 33.33, supports: { speed: true } }
  assert.equal(confirmationFor('fan.control.v1', 'setSpeed')({ speed: 50 }, report), true, 'Home Assistant rounds 50 to the nearest third')
  assert.equal(confirmationFor('fan.control.v1', 'setSpeed')({ speed: 20 }, report), false)
  assert.equal(confirmationFor('fan.control.v1', 'setSpeed')({ speed: 0 }, { ...report, isOn: false, speed: 0 }), true)
  assert.equal(confirmationFor('fan.control.v1', 'setSpeed')({ speed: 30 }, { isOn: true, speed: 100, supports: { speed: false } }), true, 'no speeds: confirms on')
  assert.equal(confirmationFor('fan.control.v1', 'setPreset')({ preset: 'sleep' }, { preset: 'sleep' }), true)
  assert.equal(confirmationFor('fan.control.v1', 'setOscillating')({ oscillating: false }, { oscillating: true }), false)
  assert.equal(confirmationFor('fan.control.v1', 'setDirection')({ direction: 'reverse' }, { direction: 'reverse' }), true)
  assert.equal(argumentsValidator('fan.control.v1', 'setDirection').safeParse({ direction: 'up' }).success, false)
  assert.equal(argumentsValidator('fan.control.v1', 'setSpeed').safeParse({ speed: 101 }).success, false)
})

test('a fan offers oscillation and direction as parts for the basic widgets', () => {
  assert.deepEqual(deviceParts(fan('on')).map(part => [part.name, part.capability]),
    [['preset_mode', 'control.mode.v1'], ['oscillating', 'control.power.v1'], ['direction', 'control.mode.v1']])
  assert.deepEqual(partReport('oscillating', fan('on')), { isOn: true })
  assert.equal(partReport('oscillating', fan('off', { oscillating: null })), null)
  const direction = partReport('direction', fan('on', { direction: 'reverse' }))
  assert.deepEqual(direction.mode, 'reverse')
  assert.ok(v2ReportValidator(v2StandardCapabilities['control.mode.v1']).safeParse(direction).success)
  assert.ok(v2ReportValidator(v2StandardCapabilities['control.power.v1']).safeParse(partReport('oscillating', fan('on'))).success)
  assert.deepEqual(partService('oscillating', 'setPower', { isOn: false }, fan('on')), { domain: 'fan', service: 'oscillate', service_data: { oscillating: false } })
  assert.deepEqual(partService('direction', 'setMode', { mode: 'reverse' }, fan('on')), { domain: 'fan', service: 'set_direction', service_data: { direction: 'reverse' } })
  assert.equal(partService('direction', 'setMode', { mode: 'up' }, fan('on')), undefined)
  assert.deepEqual(deviceParts(fan('on', { supported_features: 1 | 8 })).map(part => part.name), ['preset_mode'], 'only the features it has')
})

test('Home Assistant fans report fan.control.v1 first, keep the controls, and send fan services', { skip: !address, timeout: 12000 }, async t => {
  const fixture = await fakeHomeAssistant(t, address)
  const id = randomUUID().replaceAll('-', '')
  fixture.states = [...fixture.states, fan('on')]
  fixture.registry = [...fixture.registry, { id, entity_id: 'fan.bedroom', disabled_by: null }]
  const updates = []
  const session = await connectHomeAssistant({ endpoint: fixture.origin, credential: fixture.credential, generation: randomUUID() },
    async update => { updates.push(update) })
  t.after(() => session.close())
  await waitFor(() => updates.some(update => update.type === 'baseline.end'))
  const bedroom = updates.find(update => update.type === 'catalog.complete').resources.find(resource => resource.key === id)
  assert.deepEqual(bedroom.capabilities, ['fan.control.v1', 'control.power.v1', 'control.level.v1', 'history.state.v1'])
  const baseline = updates.filter(update => update.type === 'observations' && update.baseline).flatMap(update => update.observations)
  assert.equal(baseline.find(item => item.key === id && item.capability === 'fan.control.v1').value.preset, 'sleep')
  const invoke = (capability, action, args) => {
    const sent = { invocationId: randomUUID(), key: id, capability, action, args, expiresAt: new Date(Date.now() + 2000).toISOString() }
    assert.equal(session.invoke(sent), true)
    return waitFor(() => updates.find(update => update.type === 'result' && update.invocationId === sent.invocationId))
  }
  await invoke('fan.control.v1', 'setPreset', { preset: 'breeze' })
  await invoke('fan.control.v1', 'setDirection', { direction: 'reverse' })
  const calls = fixture.serviceCalls.filter(call => call.domain === 'fan')
  assert.deepEqual(calls.map(call => [call.service, call.service_data]), [['set_preset_mode', { preset_mode: 'breeze' }], ['set_direction', { direction: 'reverse' }]])
})
