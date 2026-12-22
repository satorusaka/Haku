// Device parts (ADR-036, HAK-152): a climate unit's modes and target and a media player's volume, each a resource of its
// own with one generic capability, so the basic widgets can show and set it.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { iconNames, v2ReportValidator, v2StandardCapabilities } from '@haku/contracts'
import { deviceParts, partReport, partService } from '../src/v1/modules/integrations/providers/home-assistant/parts.ts'
import { connectHomeAssistant } from '../src/v1/modules/integrations/providers/home-assistant/session.ts'
import { fakeHomeAssistant } from '../test-support/fake-ha-v1.mjs'

const address = Object.values(networkInterfaces()).flat().find(item =>
  item?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address))?.address
const valid = capability => v2ReportValidator(v2StandardCapabilities[capability])
test('every mode part report fits control.mode.v1 with its icons and names (HAK-153)', () => {
  const unit = aircon('cool', { preset_mode: 'eco', preset_modes: ['none', 'eco', 'away', 'boost', 'comfort', 'home', 'sleep', 'activity'],
    fan_modes: ['auto', 'on', 'off', 'low', 'medium', 'high', 'middle', 'top', 'focus', 'diffuse'], swing_modes: ['off', 'on', 'both', 'vertical', 'horizontal'],
    hvac_modes: ['off', 'heat', 'cool', 'heat_cool', 'auto', 'dry', 'fan_only'], swing_horizontal_modes: ['off', 'on'] })
  for (const part of deviceParts(unit).filter(item => item.capability === 'control.mode.v1')) {
    const report = partReport(part.name, unit)
    assert.ok(valid('control.mode.v1').safeParse(report).success, part.name)
    for (const named of [report.icons, report.labels]) for (const option of Object.keys(named ?? {})) assert.ok(report.modes.includes(option), `${part.name}: ${option} is offered`)
    for (const icon of Object.values(report.icons ?? {})) assert.ok(iconNames.includes(icon), `${part.name}: ${icon} is a Haku icon`)
  }
  assert.deepEqual(partReport('hvac_mode', unit).labels,
    { off: 'Off', heat: 'Heat', cool: 'Cool', heat_cool: 'Heat/Cool', auto: 'Auto', dry: 'Dry', fan_only: 'Fan only' })
})

async function waitFor(predicate) {
  for (let attempt = 0; attempt < 300; attempt++) {
    const result = predicate()
    if (result) return result
    await sleep(10)
  }
  assert.fail('Expected adapter update was not received.')
}

const aircon = (state, attributes = {}, last_updated = '2026-12-04T09:00:00.000000+00:00') => ({
  entity_id: 'climate.bedroom', state, last_updated,
  attributes: {
    friendly_name: 'Bedroom AC', supported_features: 1 | 8 | 32, hvac_modes: ['off', 'cool', 'dry', 'turbo'],
    temperature: 24, min_temp: 16, max_temp: 30, target_temp_step: 0.5,
    fan_mode: 'auto', fan_modes: ['auto', 'low', 'high'], swing_mode: 'off', swing_modes: ['off', 'vertical'], ...attributes,
  },
})
const player = (state, attributes = {}, last_updated = '2026-12-04T09:00:00.000000+00:00') => ({
  entity_id: 'media_player.kitchen', state, last_updated,
  attributes: { friendly_name: 'Kitchen speaker', supported_features: 4 | 8, volume_level: 0.42, is_volume_muted: false, ...attributes },
})
const target = { value: 24, min: 16, max: 30, step: 0.5, unit: '°C' }

test('a climate unit offers its mode, fan, swing and target as parts', () => {
  assert.deepEqual(deviceParts(aircon('cool')).map(part => [part.name, part.label, part.capability]), [
    ['hvac_mode', 'Mode', 'control.mode.v1'], ['fan_mode', 'Fan mode', 'control.mode.v1'], ['swing_mode', 'Swing', 'control.mode.v1'],
    ['temperature', 'Target temperature', 'control.number.v1'],
  ])
  // Only what the unit lists: no fan modes, no fan part; no target feature, no target part.
  assert.deepEqual(deviceParts(aircon('cool', { fan_modes: [], swing_modes: undefined, supported_features: 0 })).map(part => part.name), ['hvac_mode'])
  assert.deepEqual(deviceParts(aircon('cool', { swing_horizontal_modes: ['off', 'on'] })).map(part => part.name),
    ['hvac_mode', 'fan_mode', 'swing_mode', 'swing_horizontal_mode', 'temperature'])
})

test('a climate unit offers its presets as a part (HAK-155)', () => {
  const unit = aircon('cool', { preset_mode: 'eco', preset_modes: ['none', 'eco', 'sleep', 'Quiet night'] })
  assert.deepEqual(deviceParts(unit).map(part => [part.name, part.label]).slice(0, 2), [['hvac_mode', 'Mode'], ['preset_mode', 'Preset']])
  assert.deepEqual(partReport('preset_mode', unit), {
    mode: 'eco', modes: ['none', 'eco', 'sleep', 'Quiet night'], icons: { none: 'remove', eco: 'eco', sleep: 'bed' },
    labels: { none: 'None', eco: 'Eco', sleep: 'Sleep' },
  }, 'presets the integration names too, with no icon or name of ours')
  assert.deepEqual(partService('preset_mode', 'setMode', { mode: 'sleep' }, unit),
    { domain: 'climate', service: 'set_preset_mode', service_data: { preset_mode: 'sleep' } })
  assert.equal(partService('preset_mode', 'setMode', { mode: 'away' }, unit), undefined, 'not offered')
  assert.equal(deviceParts(aircon('cool', { preset_modes: [] })).some(part => part.name === 'preset_mode'), false)
})

test('climate parts report as generic controls', () => {
  const mode = partReport('hvac_mode', aircon('cool'))
  assert.deepEqual(mode, { mode: 'cool', modes: ['off', 'cool', 'dry'], icons: { off: 'power_settings_new', cool: 'ac_unit', dry: 'water_drop' }, labels: { off: 'Off', cool: 'Cool', dry: 'Dry' } },
    'only the modes Home Assistant defines, with their icons and names')
  assert.ok(valid('control.mode.v1').safeParse(mode).success)
  assert.deepEqual(partReport('fan_mode', aircon('cool', { fan_mode: 'turbo' })),
    { mode: null, modes: ['auto', 'low', 'high'], icons: { auto: 'mode_fan', low: 'speed_2', high: 'speed_4' },
      labels: { auto: 'Auto', low: 'Low', high: 'High' } }, 'a mode it doesn’t list')
  assert.deepEqual(partReport('swing_mode', aircon('cool')), { mode: 'off', modes: ['off', 'vertical'],
    icons: { off: 'power_settings_new', vertical: 'swap_vertical_circle' }, labels: { off: 'Off', vertical: 'Vertical' } })
  const number = partReport('temperature', aircon('cool'), target)
  assert.deepEqual(number, { value: 24, min: 16, max: 30, step: 0.5, unit: '°C' })
  assert.ok(valid('control.number.v1').safeParse(number).success)
  assert.equal(partReport('temperature', aircon('off'), { ...target, value: null }), null, 'no target while off')
})

test('WF-RAC fan and swing modes have friendly labels and keep their original command values', () => {
  const parts = [
    ['fan_mode', { auto: 'Auto', quiet: 'Quiet', low: 'Low', medium: 'Medium', high: 'High' },
      { auto: 'mode_fan', quiet: 'volume_down', low: 'speed_2', medium: 'speed_3', high: 'speed_4' }],
    ['swing_mode', { up_down_auto: 'Up/down auto', highest: 'Highest', middle: 'Middle', normal: 'Normal', lowest: 'Lowest', '3d_auto': '3D Auto' },
      { up_down_auto: 'swap_vertical_circle', highest: 'vertical_align_top', middle: 'vertical_align_center', lowest: 'vertical_align_bottom', '3d_auto': '3d_rotation' }],
    ['swing_horizontal_mode', { left_right_auto: 'Auto swing', left_left: 'Left–Left', left_center: 'Left–Center',
      center_center: 'Center–Center', center_right: 'Center–Right', right_right: 'Right–Right', left_right: 'Wide',
      right_left: 'Spot', '3d_auto': '3D Auto' }, { left_right_auto: 'swap_horizontal_circle', left_left: 'arrow_back',
      left_center: 'south_west', center_center: 'arrow_downward', center_right: 'south_east', right_right: 'arrow_forward',
      left_right: 'arrows_outward', right_left: 'horizontal_align_center', '3d_auto': '3d_rotation' }],
  ]
  for (const [part, labels, icons] of parts) {
    const modes = [...Object.keys(labels), 'custom_value']
    const unit = aircon('cool', { [`${part}s`]: modes, [part]: modes[0] })
    const report = partReport(part, unit)
    assert.deepEqual(report, { mode: modes[0], modes, labels, icons })
    assert.ok(valid('control.mode.v1').safeParse(report).success, part)
    for (const mode of modes) assert.deepEqual(partService(part, 'setMode', { mode }, unit),
      { domain: 'climate', service: `set_${part}`, service_data: { [part]: mode } })
  }
})

test('climate part actions call the matching climate service, only for offered values', () => {
  assert.deepEqual(partService('hvac_mode', 'setMode', { mode: 'dry' }, aircon('cool')),
    { domain: 'climate', service: 'set_hvac_mode', service_data: { hvac_mode: 'dry' } })
  assert.deepEqual(partService('fan_mode', 'setMode', { mode: 'low' }, aircon('cool')),
    { domain: 'climate', service: 'set_fan_mode', service_data: { fan_mode: 'low' } })
  assert.deepEqual(partService('swing_mode', 'setMode', { mode: 'vertical' }, aircon('cool')),
    { domain: 'climate', service: 'set_swing_mode', service_data: { swing_mode: 'vertical' } })
  assert.deepEqual(partService('temperature', 'setValue', { value: 22.5 }, aircon('cool'), target),
    { domain: 'climate', service: 'set_temperature', service_data: { temperature: 22.5 } })
  assert.equal(partService('hvac_mode', 'setMode', { mode: 'turbo' }, aircon('cool')), undefined, 'not a Home Assistant mode')
  assert.equal(partService('fan_mode', 'setMode', { mode: 'medium' }, aircon('cool')), undefined, 'not offered')
  assert.equal(partService('fan_mode', 'setMode', { mode: 'low', extra: 1 }, aircon('cool')), undefined)
  assert.equal(partService('temperature', 'setValue', { value: 40 }, aircon('cool'), target), undefined, 'out of range')
  assert.equal(partService('fan_mode', 'setValue', { value: 1 }, aircon('cool')), undefined, 'another capability’s action')
})

const fan = (state, attributes = {}, last_updated = '2026-12-04T09:00:00.000000+00:00') => ({
  entity_id: 'fan.study', state, last_updated,
  attributes: { friendly_name: 'Study fan', supported_features: 1 | 8, percentage: 50, preset_mode: 'auto', preset_modes: ['auto', 'sleep', 'nature'], ...attributes },
})

test('a fan offers its presets as a part (HAK-156)', () => {
  assert.deepEqual(deviceParts(fan('on')).map(part => [part.name, part.label, part.capability]), [['preset_mode', 'Preset', 'control.mode.v1']])
  const modes = ['auto', 'sleep', 'nature', 'breeze', 'eco', 'boost', 'quiet', 'Night breeze']
  const report = partReport('preset_mode', fan('on', { preset_modes: modes }))
  assert.deepEqual(report, { mode: 'auto', modes,
    icons: { auto: 'mode_fan', sleep: 'bedtime', nature: 'eco', breeze: 'air', eco: 'eco', boost: 'bolt', quiet: 'volume_down' },
    labels: { auto: 'Auto', sleep: 'Sleep', nature: 'Nature', breeze: 'Breeze', eco: 'Eco', boost: 'Boost', quiet: 'Quiet' } })
  assert.ok(valid('control.mode.v1').safeParse(report).success)
  assert.equal(partReport('preset_mode', fan('off', { preset_mode: null })).mode, null, 'off: no preset')
  assert.deepEqual(partService('preset_mode', 'setMode', { mode: 'sleep' }, fan('on')),
    { domain: 'fan', service: 'set_preset_mode', service_data: { preset_mode: 'sleep' } })
  assert.equal(partService('preset_mode', 'setMode', { mode: 'turbo' }, fan('on')), undefined, 'not offered')
  assert.deepEqual(deviceParts(fan('on', { preset_modes: undefined })), [], 'no presets, no part')
  assert.deepEqual(deviceParts({ ...fan('on'), entity_id: 'switch.study' }), [], 'only fans')
})

test('a media player offers its volume as a level, and mute as power', () => {
  assert.deepEqual(deviceParts(player('playing')).map(part => [part.name, part.label, part.capability]), [['volume', 'Volume', 'control.level.v1']])
  assert.deepEqual(deviceParts(player('playing', { supported_features: 1 })), [], 'no volume control')
  const level = partReport('volume', player('playing'))
  assert.deepEqual(level, { level: 42, isOn: true })
  assert.ok(valid('control.level.v1').safeParse(level).success)
  assert.deepEqual(partReport('volume', player('playing', { is_volume_muted: true })), { level: 42, isOn: false }, 'muted')
  assert.equal(partReport('volume', player('off', { volume_level: undefined })), null, 'no volume while off')
  assert.deepEqual(partService('volume', 'setLevel', { level: 30 }, player('playing')),
    { domain: 'media_player', service: 'volume_set', service_data: { volume_level: 0.3 } })
  assert.deepEqual(partService('volume', 'setPower', { isOn: false }, player('playing')),
    { domain: 'media_player', service: 'volume_mute', service_data: { is_volume_muted: true } })
  assert.equal(partService('volume', 'setPower', { isOn: false }, player('playing', { supported_features: 4 })), undefined, 'no mute')
  assert.equal(partService('volume', 'setLevel', { level: 101 }, player('playing')), undefined)
})

test('Home Assistant lists device parts, reports them, calls their services and retires them', { skip: !address, timeout: 12000 }, async t => {
  const fixture = await fakeHomeAssistant(t, address)
  const climateId = randomUUID().replaceAll('-', '')
  const playerId = randomUUID().replaceAll('-', '')
  const presets = { preset_mode: 'none', preset_modes: ['none', 'eco', 'boost'] }
  const fanId = randomUUID().replaceAll('-', '')
  fixture.states = [...fixture.states, aircon('cool', presets), player('playing'), fan('on')]
  fixture.registry = [...fixture.registry,
    { id: climateId, entity_id: 'climate.bedroom', disabled_by: null }, { id: playerId, entity_id: 'media_player.kitchen', disabled_by: null },
    { id: fanId, entity_id: 'fan.study', disabled_by: null }]
  const updates = []
  const session = await connectHomeAssistant({ endpoint: fixture.origin, credential: fixture.credential, generation: randomUUID() },
    async update => { updates.push(update) })
  t.after(() => session.close())
  await waitFor(() => updates.some(update => update.type === 'baseline.end'))
  const catalog = updates.find(update => update.type === 'catalog.complete').resources
  const fanMode = catalog.find(resource => resource.key === climateId + '#fan_mode')
  assert.deepEqual(fanMode, { key: climateId + '#fan_mode', label: 'Bedroom AC · Fan mode', capabilities: ['control.mode.v1'], partOf: climateId, icon: 'device_thermostat' })
  assert.deepEqual(catalog.find(resource => resource.key === climateId).capabilities, ['climate.control.v1'], 'the unit keeps its own capability')
  assert.deepEqual(catalog.filter(resource => resource.partOf === climateId).map(resource => resource.key.split('#')[1]),
    ['hvac_mode', 'preset_mode', 'fan_mode', 'swing_mode', 'temperature'])
  assert.equal(catalog.find(resource => resource.key === playerId + '#volume').label, 'Kitchen speaker · Volume')
  assert.deepEqual(catalog.find(resource => resource.key === fanId + '#preset_mode'),
    { key: fanId + '#preset_mode', label: 'Study fan · Preset', capabilities: ['control.mode.v1'], partOf: fanId, icon: 'mode_fan' })
  assert.deepEqual(catalog.find(resource => resource.key === fanId).capabilities, ['fan.control.v1', 'control.power.v1', 'control.level.v1', 'history.state.v1'], 'the fan keeps its controls')
  const baseline = updates.filter(update => update.type === 'observations' && update.baseline).flatMap(update => update.observations)
  assert.deepEqual(baseline.find(item => item.key === climateId + '#fan_mode').value,
    { mode: 'auto', modes: ['auto', 'low', 'high'], icons: { auto: 'mode_fan', low: 'speed_2', high: 'speed_4' },
      labels: { auto: 'Auto', low: 'Low', high: 'High' } })
  assert.deepEqual(baseline.find(item => item.key === climateId + '#temperature').value, { value: 24, min: 16, max: 30, step: 0.5, unit: '°C' })
  assert.deepEqual(baseline.find(item => item.key === playerId + '#volume').value, { level: 42, isOn: true })

  const invocation = (key, capability, action, args) => ({
    invocationId: randomUUID(), key, capability, action, args, expiresAt: new Date(Date.now() + 2000).toISOString(),
  })
  const send = async action => {
    assert.equal(session.invoke(action), true)
    return (await waitFor(() => updates.find(update => update.type === 'result' && update.invocationId === action.invocationId))).outcome
  }
  assert.equal(await send(invocation(climateId + '#fan_mode', 'control.mode.v1', 'setMode', { mode: 'low' })), 'accepted')
  assert.equal(await send(invocation(climateId + '#temperature', 'control.number.v1', 'setValue', { value: 22 })), 'accepted')
  assert.equal(await send(invocation(climateId + '#preset_mode', 'control.mode.v1', 'setMode', { mode: 'eco' })), 'accepted')
  assert.equal(await send(invocation(playerId + '#volume', 'control.level.v1', 'setLevel', { level: 30 })), 'accepted')
  assert.equal(await send(invocation(fanId + '#preset_mode', 'control.mode.v1', 'setMode', { mode: 'nature' })), 'accepted')
  assert.deepEqual(fixture.serviceCalls.map(call => [call.domain, call.service, call.service_data, call.target]), [
    ['climate', 'set_fan_mode', { fan_mode: 'low' }, { entity_id: 'climate.bedroom' }],
    ['climate', 'set_temperature', { temperature: 22 }, { entity_id: 'climate.bedroom' }],
    ['climate', 'set_preset_mode', { preset_mode: 'eco' }, { entity_id: 'climate.bedroom' }],
    ['media_player', 'volume_set', { volume_level: 0.3 }, { entity_id: 'media_player.kitchen' }],
    ['fan', 'set_preset_mode', { preset_mode: 'nature' }, { entity_id: 'fan.study' }],
  ])
  // The wrong capability for the part, a value it doesn't offer, or a part it doesn't have: refused before Home Assistant.
  assert.equal(session.invoke(invocation(climateId + '#fan_mode', 'control.level.v1', 'setLevel', { level: 3 })), false)
  assert.equal(session.invoke(invocation(climateId + '#fan_mode', 'control.mode.v1', 'setMode', { mode: 'medium' })), false)
  assert.equal(session.invoke(invocation(playerId + '#preset_mode', 'control.mode.v1', 'setMode', { mode: 'eco' })), false)

  // The unit stops listing fan modes: its fan part is retired, and its other parts report the change.
  fixture.stateChange('climate.bedroom', aircon('dry', { ...presets, fan_modes: [] }, '2026-12-04T09:00:05.000000+00:00'), aircon('cool', presets))
  const retired = await waitFor(() => updates.find(update => update.type === 'resources.changed' && update.retiredKeys.length))
  assert.deepEqual(retired.retiredKeys, [climateId + '#fan_mode'])
  const mode = await waitFor(() => updates.filter(update => update.type === 'observations' && !update.baseline)
    .flatMap(update => update.observations).find(item => item.key === climateId + '#hvac_mode'))
  assert.equal(mode.value.mode, 'dry')
  // It lists them again: the part comes back.
  fixture.stateChange('climate.bedroom', aircon('dry', presets, '2026-12-04T09:00:06.000000+00:00'), aircon('dry', { ...presets, fan_modes: [] }))
  const restored = await waitFor(() => updates.find(update => update.type === 'resources.changed' && update.upserts.some(item => item.key === climateId + '#fan_mode')))
  assert.equal(restored.upserts.find(item => item.key === climateId + '#fan_mode').partOf, climateId)
  // Unavailable: every part reports unavailable with the unit, and keeps its resource even when the state leaves out the
  // lists, so widgets stay bound until it's back.
  const changes = updates.filter(update => update.type === 'resources.changed').length
  fixture.stateChange('climate.bedroom', aircon('unavailable', { swing_modes: undefined }, '2026-12-04T09:00:07.000000+00:00'), aircon('dry', presets))
  const gone = await waitFor(() => updates.filter(update => update.type === 'observations' && !update.baseline)
    .flatMap(update => update.observations).find(item => item.key === climateId + '#swing_mode' && item.availability === 'unavailable'))
  assert.equal(gone.value, null)
  assert.equal(updates.filter(update => update.type === 'resources.changed' && update.retiredKeys.length).length, 1, 'nothing more retired')
  assert.ok(updates.filter(update => update.type === 'resources.changed').length >= changes)
})
