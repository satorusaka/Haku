import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { v2ReportValidator, v2StandardCapabilities } from '@haku/contracts'
import { confirmationFor } from '../src/v1/modules/displays/control-contract.ts'
import { climatePower, climateReport } from '../../../extensions/home-assistant/src/climate.ts'
import { firstChange, connectHomeAssistant } from '../test-support/connect-home-assistant.mjs'
import { fakeHomeAssistant } from '../test-support/fake-ha-v1.mjs'

const address = Object.values(networkInterfaces()).flat().find(item =>
  item?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address))?.address
const validClimate = v2ReportValidator(v2StandardCapabilities['climate.control.v1'])

async function waitFor(predicate) {
  for (let attempt = 0; attempt < 300; attempt++) {
    const result = predicate()
    if (result) return result
    await sleep(10)
  }
  assert.fail('Expected adapter update was not received.')
}

const aircon = (state, attributes = {}, last_updated = '2026-12-01T09:00:00.000000+00:00') => ({
  entity_id: 'climate.living_room', state, last_updated,
  attributes: {
    friendly_name: 'Living Room', hvac_modes: ['off', 'cool', 'dry', 'fan_only', 'turbo'], hvac_action: 'cooling',
    current_temperature: 33.5, temperature: 24, min_temp: 16, max_temp: 30, target_temp_step: 0.5,
    fan_mode: 'auto', fan_modes: ['auto', 'low', 'high'], swing_mode: 'off', swing_modes: ['off', 'vertical'], ...attributes,
  },
})

test('a Home Assistant climate entity maps to climate.control.v1 (HAK-144)', () => {
  const cooling = climateReport(aircon('cool'))
  assert.deepEqual(cooling, {
    isOn: true, mode: 'cool', modes: ['off', 'cool', 'dry', 'fan_only'], action: 'cooling', current: 33.5, target: 24, unit: '°C',
    min: 16, max: 30, step: 0.5, fanMode: 'auto', fanModes: ['auto', 'low', 'high'], swing: 'off', swingModes: ['off', 'vertical'],
    swingHorizontal: null, swingHorizontalModes: [],
  })
  assert.ok(validClimate.safeParse(cooling).success)
  const off = climateReport(aircon('off', { hvac_action: 'off', temperature: null, current_temperature: 'warm' }), '°F')
  assert.equal(off.isOn, false)
  assert.equal(off.target, null)
  assert.equal(off.current, null)
  assert.equal(off.unit, '°F')
  assert.ok(validClimate.safeParse(off).success)
  // Missing bounds fall back to Home Assistant's own defaults, and an unknown action is dropped.
  const bare = climateReport({ entity_id: 'climate.x', state: 'heat', last_updated: '2026-12-01T09:00:00+00:00', attributes: { hvac_action: 'warming' } })
  assert.deepEqual([bare.min, bare.max, bare.step, bare.action, bare.modes], [7, 35, 0.5, null, []])
  assert.ok(validClimate.safeParse(bare).success)
})

test('climate power works through modes when the unit lists off as one', () => {
  assert.deepEqual(climatePower(false, aircon('cool')), { domain: 'climate', service: 'set_hvac_mode', service_data: { hvac_mode: 'off' } })
  assert.deepEqual(climatePower(true, aircon('off'), 'dry'), { domain: 'climate', service: 'set_hvac_mode', service_data: { hvac_mode: 'dry' } })
  assert.deepEqual(climatePower(true, aircon('off')), { domain: 'climate', service: 'set_hvac_mode', service_data: { hvac_mode: 'cool' } }, 'cool without a last mode')
  assert.deepEqual(climatePower(true, aircon('off', { hvac_modes: ['off', 'heat'] }), 'cool'), { domain: 'climate', service: 'set_hvac_mode', service_data: { hvac_mode: 'heat' } },
    'a last mode the unit no longer lists is skipped')
  assert.deepEqual(climatePower(true, aircon('off', { hvac_modes: ['heat', 'cool'] })), { domain: 'climate', service: 'turn_on' }, 'no off mode: turn_on')
  assert.deepEqual(climatePower(false, aircon('cool', { hvac_modes: ['heat', 'cool'] })), { domain: 'climate', service: 'turn_off' })
})

test('climate commands confirm against the report', () => {
  assert.equal(confirmationFor('climate.control.v1', 'setTarget')({ target: 24.5 }, { target: 24.5 }), true)
  assert.equal(confirmationFor('climate.control.v1', 'setTarget')({ target: 24.5 }, { target: 24 }), false)
  assert.equal(confirmationFor('climate.control.v1', 'setPower')({ isOn: false }, { isOn: false }), true)
  assert.equal(confirmationFor('climate.control.v1', 'setMode')({ mode: 'dry' }, { mode: 'cool' }), false)
  assert.equal(confirmationFor('climate.control.v1', 'setFanMode')({ fanMode: 'low' }, { fanMode: 'low' }), true)
})

test('Home Assistant serves climate entities and calls only offered climate services', { skip: !address, timeout: 12000 }, async t => {
  const fixture = await fakeHomeAssistant(t, address)
  fixture.temperatureUnit = '°F'
  const climateId = randomUUID().replaceAll('-', '')
  fixture.states = [...fixture.states, aircon('cool')]
  fixture.registry = [...fixture.registry, { id: climateId, entity_id: 'climate.living_room', disabled_by: null }]
  const updates = []
  const session = await connectHomeAssistant({ endpoint: fixture.origin, credential: fixture.credential, generation: randomUUID() },
    async update => { updates.push(update) })
  t.after(() => session.close())
  await waitFor(() => updates.some(update => update.type === 'baseline.end'))
  const catalog = updates.find(update => update.type === 'catalog.complete').resources
  assert.deepEqual(catalog.find(resource => resource.label === 'Living Room').capabilities, ['climate.control.v1'])
  const baseline = updates.filter(update => update.type === 'observations' && update.baseline).flatMap(update => update.observations)
  const reported = baseline.find(item => item.key === climateId)
  assert.equal(reported.capability, 'climate.control.v1')
  assert.equal(reported.value.unit, '°F', 'the household unit comes from Home Assistant')

  // Turning off is reported at once.
  fixture.stateChange('climate.living_room', aircon('off', { hvac_action: 'off' }, '2026-12-01T09:00:01.000000+00:00'), aircon('cool'))
  const switched = await waitFor(() => firstChange(updates, climateId, 'climate.control.v1'))
  assert.equal(switched.value.isOn, false)

  const invocation = (action, args) => ({
    invocationId: randomUUID(), key: climateId, capability: 'climate.control.v1', action, args, expiresAt: new Date(Date.now() + 2000).toISOString(),
  })
  const send = async action => {
    assert.equal(session.invoke(action), true)
    return (await waitFor(() => updates.find(update => update.type === 'result' && update.invocationId === action.invocationId))).outcome
  }
  // Power on brings back the last mode that wasn't off (cool), through the mode, as the unit lists off as one.
  assert.equal(await send(invocation('setPower', { isOn: true })), 'accepted')
  assert.equal(await send(invocation('setTarget', { target: 22.5 })), 'accepted')
  assert.equal(await send(invocation('setMode', { mode: 'dry' })), 'accepted')
  assert.equal(await send(invocation('setFanMode', { fanMode: 'low' })), 'accepted')
  assert.equal(await send(invocation('setSwing', { swing: 'vertical' })), 'accepted')
  const calls = fixture.serviceCalls.filter(call => call.domain === 'climate')
  assert.deepEqual(calls.map(call => [call.service, call.service_data]), [
    ['set_hvac_mode', { hvac_mode: 'cool' }], ['set_temperature', { temperature: 22.5 }], ['set_hvac_mode', { hvac_mode: 'dry' }],
    ['set_fan_mode', { fan_mode: 'low' }], ['set_swing_mode', { swing_mode: 'vertical' }],
  ])
  assert.deepEqual(calls[0].target, { entity_id: 'climate.living_room' })
  // Out of range, not offered, or the wrong shape: refused before Home Assistant is called.
  assert.equal(await session.declines(invocation('setTarget', { target: 40 })), true)
  assert.equal(await session.declines(invocation('setMode', { mode: 'heat' })), true)
  assert.equal(await session.declines(invocation('setFanMode', { fanMode: 'turbo' })), true)
  assert.equal(await session.declines(invocation('setSwingHorizontal', { swingHorizontal: 'left' })), true)
  assert.equal(await session.declines(invocation('setPower', { isOn: true, now: true })), true)
})
