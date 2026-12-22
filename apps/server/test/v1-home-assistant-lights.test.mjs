import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { v2ReportValidator, v2StandardCapabilities } from '@haku/contracts'
import { confirmationFor } from '../src/v1/modules/displays/control-contract.ts'
import { lightControlReport, lightControlService, lightEffects, lightWarmthReport } from '../src/v1/modules/integrations/providers/home-assistant/lights.ts'
import { connectHomeAssistant } from '../src/v1/modules/integrations/providers/home-assistant/session.ts'
import { fakeHomeAssistant } from '../test-support/fake-ha-v1.mjs'

const light = (state, attributes = {}) => ({ entity_id: 'light.lounge', state, attributes })
const valid = value => v2ReportValidator(v2StandardCapabilities['light.control.v1']).safeParse(value).success
const warm = {
  supported_color_modes: ['color_temp', 'hs'], color_mode: 'color_temp', brightness: 163, color_temp_kelvin: 3000,
  min_color_temp_kelvin: 2202, max_color_temp_kelvin: 6535, supported_features: 4, effect_list: ['None', 'Candle', 'Party'], effect: 'None',
}

test('light.control.v1 reports power, level, warmth and effects', () => {
  const report = lightControlReport(light('on', warm))
  assert.deepEqual(report, {
    isOn: true, level: 64, warmth: { kelvin: 3000, min: 2202, max: 6535 }, effect: 'None', effects: ['None', 'Candle', 'Party'],
    supports: { level: true, warmth: true, effect: true },
  })
  assert.ok(valid(report))
  // In a colour mode the kelvin is unknown, so the tile says Colour rather than a stale number.
  assert.equal(lightControlReport(light('on', { ...warm, color_mode: 'hs' })).warmth.kelvin, null)
  const off = lightControlReport(light('off', { ...warm, brightness: null, color_mode: null, color_temp_kelvin: null, effect: null }))
  assert.deepEqual([off.isOn, off.level, off.warmth, off.effect], [false, 0, { kelvin: null, min: 2202, max: 6535 }, null])
  assert.ok(valid(off))
  // Without color_temp a light has no warmth; without the EFFECT feature, no effects.
  const plain = lightControlReport(light('on', { supported_color_modes: ['brightness'], brightness: 255, effect_list: ['Party'] }))
  assert.deepEqual([plain.warmth, plain.effects, plain.supports], [null, [], { level: true, warmth: false, effect: false }])
  // A light that only switches reads 100 while on.
  const onoff = lightControlReport(light('on', { supported_color_modes: ['onoff'] }))
  assert.deepEqual([onoff.level, onoff.supports.level], [100, false])
  assert.ok(valid(onoff))
  // A range the light leaves out takes Home Assistant's defaults; a kelvin outside it is clamped.
  assert.deepEqual(lightControlReport(light('on', { supported_color_modes: ['color_temp'], color_mode: 'color_temp', color_temp_kelvin: 9000 })).warmth,
    { kelvin: 6535, min: 2000, max: 6535 })
  assert.equal(lightControlReport(light('unavailable', warm)), null)
  assert.equal(lightControlReport(light('unknown', warm)), null)
  // Effects: text only, no duplicates or control characters, at most 16.
  const many = Array.from({ length: 30 }, (_, index) => `Effect ${index}`)
  assert.equal(lightEffects(light('on', { effect_list: [...many, 'x'.repeat(65)] })).length, 16)
  assert.deepEqual(lightEffects(light('on', { effect_list: ['A', 'A', 3, '', 'B\u0007', 'C'] })), ['A', 'C'])
  assert.equal(lightControlReport(light('on', { ...warm, effect: 'Disco' })).effect, null, 'an unlisted effect is not reported')
})

test('light.control.v1 actions map to light services', () => {
  const value = light('on', warm)
  assert.deepEqual(lightControlService('setPower', { isOn: false }, value), { domain: 'light', service: 'turn_off' })
  assert.deepEqual(lightControlService('setLevel', { level: 40 }, value), { domain: 'light', service: 'turn_on', service_data: { brightness_pct: 40 } })
  assert.deepEqual(lightControlService('setLevel', { level: 0 }, value), { domain: 'light', service: 'turn_off' })
  assert.deepEqual(lightControlService('setLevel', { level: 40 }, light('off', { supported_color_modes: ['onoff'] })), { domain: 'light', service: 'turn_on' })
  assert.equal(lightControlService('setLevel', { level: 40.5 }, value), undefined)
  assert.deepEqual(lightControlService('setWarmth', { kelvin: 4000 }, value), { domain: 'light', service: 'turn_on', service_data: { color_temp_kelvin: 4000 } })
  assert.deepEqual(lightControlService('setWarmth', { kelvin: 1500 }, value), { domain: 'light', service: 'turn_on', service_data: { color_temp_kelvin: 2202 } }, 'clamped to the range')
  assert.equal(lightControlService('setWarmth', { kelvin: 4000 }, light('on', { supported_color_modes: ['brightness'] })), undefined)
  assert.equal(lightControlService('setWarmth', { kelvin: 400 }, value), undefined)
  assert.deepEqual(lightControlService('setEffect', { effect: 'Candle' }, value), { domain: 'light', service: 'turn_on', service_data: { effect: 'Candle' } })
  assert.equal(lightControlService('setEffect', { effect: 'Disco' }, value), undefined, 'only listed effects')
  assert.equal(lightControlService('setEffect', { effect: 'Candle' }, light('on', { ...warm, supported_features: 0 })), undefined)
  assert.equal(lightControlService('setPower', { isOn: true, extra: 1 }, value), undefined)
  assert.equal(lightControlService('blink', {}, value), undefined)

  const report = lightControlReport(value)
  assert.equal(confirmationFor('light.control.v1', 'setWarmth')({ kelvin: 3020 }, report), true, 'within 1.5%')
  assert.equal(confirmationFor('light.control.v1', 'setWarmth')({ kelvin: 3200 }, report), false)
  assert.equal(confirmationFor('light.control.v1', 'setWarmth')({ kelvin: 1000 }, { ...report, warmth: { ...report.warmth, kelvin: 2202 } }), true, 'a clamped ask confirms at the end')
  assert.equal(confirmationFor('light.control.v1', 'setWarmth')({ kelvin: 3000 }, { ...report, warmth: { ...report.warmth, kelvin: null } }), false)
  assert.equal(confirmationFor('light.control.v1', 'setEffect')({ effect: 'None' }, report), true)
  assert.equal(confirmationFor('light.control.v1', 'setLevel')({ level: 63 }, report), true)
  assert.equal(confirmationFor('light.control.v1', 'setLevel')({ level: 0 }, { ...report, isOn: false }), true)
})

const address = Object.values(networkInterfaces()).flat().find(item =>
  item?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address))?.address

async function waitFor(predicate) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const result = predicate()
    if (result) return result
    await sleep(10)
  }
  assert.fail('Expected adapter event was not received.')
}

test('Home Assistant lights report light.control.v1 first, keep light.power.v1 and the controls, and send warmth and effects', { skip: !address, timeout: 12000 }, async t => {
  const fixture = await fakeHomeAssistant(t, address)
  const id = randomUUID().replaceAll('-', '')
  fixture.states = [...fixture.states, { entity_id: 'light.lounge', state: 'on', last_updated: '2026-12-07T08:00:00.000000+00:00', attributes: { friendly_name: 'Lounge', ...warm } }]
  fixture.registry = [...fixture.registry, { id, entity_id: 'light.lounge', disabled_by: null }]
  const updates = []
  const session = await connectHomeAssistant({ endpoint: fixture.origin, credential: fixture.credential, generation: randomUUID() },
    async update => { updates.push(update) })
  t.after(() => session.close())
  await waitFor(() => updates.some(update => update.type === 'baseline.end'))
  const lounge = updates.find(update => update.type === 'catalog.complete').resources.find(resource => resource.key === id)
  // light.warmth.v1 is listed because the lounge has a colour temperature; the Warmth widget binds it.
  assert.deepEqual(lounge.capabilities, ['light.control.v1', 'light.power.v1', 'light.warmth.v1', 'control.power.v1', 'control.level.v1', 'history.state.v1'])
  const baseline = updates.filter(update => update.type === 'observations' && update.baseline).flatMap(update => update.observations)
  assert.deepEqual(baseline.find(item => item.key === id && item.capability === 'light.control.v1').value.warmth, { kelvin: 3000, min: 2202, max: 6535 })
  assert.deepEqual(baseline.find(item => item.key === id && item.capability === 'light.power.v1').value, { isOn: true, level: 64 })
  assert.deepEqual(baseline.find(item => item.key === id && item.capability === 'light.warmth.v1').value, { isOn: true, kelvin: 3000, min: 2202, max: 6535 })

  const invoke = (capability, action, args) => {
    const sent = { invocationId: randomUUID(), key: id, capability, action, args, expiresAt: new Date(Date.now() + 2000).toISOString() }
    assert.equal(session.invoke(sent), true)
    return waitFor(() => updates.find(update => update.type === 'result' && update.invocationId === sent.invocationId))
  }
  await invoke('light.warmth.v1', 'setWarmth', { kelvin: 4000 })
  await invoke('light.control.v1', 'setEffect', { effect: 'Candle' })
  await invoke('light.power.v1', 'setLevel', { level: 20 })
  const calls = fixture.serviceCalls.filter(call => call.domain === 'light')
  assert.deepEqual(calls.map(call => [call.service, call.service_data]), [
    ['turn_on', { color_temp_kelvin: 4000 }], ['turn_on', { effect: 'Candle' }], ['turn_on', { brightness_pct: 20 }],
  ])
})

test('light.warmth.v1 is power and warmth alone, only for lights with a colour temperature', () => {
  const validate = v2ReportValidator(v2StandardCapabilities['light.warmth.v1'])
  const report = lightWarmthReport(light('on', warm))
  assert.deepEqual(report, { isOn: true, kelvin: 3000, min: 2202, max: 6535 })
  assert.equal(validate.safeParse(report).success, true)
  assert.deepEqual(lightWarmthReport(light('off', warm)), { isOn: false, kelvin: null, min: 2202, max: 6535 })
  assert.equal(lightWarmthReport(light('on', { supported_color_modes: ['brightness'], color_mode: 'brightness', brightness: 100 })), null)
  assert.equal(confirmationFor('light.warmth.v1', 'setWarmth')({ kelvin: 4000 }, { ...report, kelvin: 4020 }), true)
  assert.equal(confirmationFor('light.warmth.v1', 'setWarmth')({ kelvin: 4000 }, { ...report, kelvin: null }), false)
})

test('a level on a light that does not dim confirms once it is on', () => {
  const confirm = confirmationFor('light.control.v1', 'setLevel')
  const plain = { isOn: true, level: 100, warmth: null, effect: null, effects: [], supports: { level: false, warmth: false, effect: false } }
  assert.equal(confirm({ level: 40 }, plain), true)
  assert.equal(confirm({ level: 40 }, { ...plain, isOn: false, level: 0 }), false)
  assert.equal(confirm({ level: 40 }, { ...plain, supports: { ...plain.supports, level: true } }), false)
})
