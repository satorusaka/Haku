import assert from 'node:assert/strict'
import test from 'node:test'
import { iconNames, v2ReportValidator, v2StandardCapabilities } from '@haku/contracts'
import { confirmationFor } from '../src/v1/modules/displays/control-contract.ts'
import { controlAvailable, controlCapabilities, controlIcon, controlReport, controlService } from '../src/v1/modules/integrations/providers/home-assistant/controls.ts'

const entity = (entity_id, state, attributes = {}) => ({ entity_id, state, attributes })
const valid = (capability, value) => v2ReportValidator(v2StandardCapabilities[capability]).safeParse(value).success

test('Home Assistant entities map to the generic controls they can offer (ADR-033)', () => {
  const dimmable = entity('light.desk', 'on', { supported_color_modes: ['brightness'], brightness: 128 })
  const onoff = entity('light.hall', 'off', { supported_color_modes: ['onoff'] })
  assert.deepEqual(controlCapabilities(dimmable), ['control.power.v1', 'control.level.v1'])
  assert.deepEqual(controlCapabilities(onoff), ['control.power.v1'], 'a light with only the onoff colour mode does not dim')
  assert.deepEqual(controlCapabilities(entity('light.old', 'on', { brightness: 10 })), ['control.power.v1', 'control.level.v1'])
  assert.deepEqual(controlCapabilities(entity('switch.plug', 'on')), ['control.power.v1'])
  assert.deepEqual(controlCapabilities(entity('fan.bedroom', 'on', { supported_features: 1 })), ['control.power.v1', 'control.level.v1'])
  assert.deepEqual(controlCapabilities(entity('cover.blinds', 'open', { supported_features: 15 })), ['control.level.v1'])
  assert.deepEqual(controlCapabilities(entity('cover.garage', 'closed', { supported_features: 3 })), ['control.power.v1'])
  assert.deepEqual(controlCapabilities(entity('cover.fixed', 'closed', { supported_features: 0 })), [])
  assert.deepEqual(controlCapabilities(entity('input_number.target', '40')), ['control.number.v1'])
  assert.deepEqual(controlCapabilities(entity('scene.evening', 'unknown')), ['control.press.v1'])
  assert.deepEqual(controlCapabilities(entity('select.mode', 'Eco')), ['control.mode.v1'])
  assert.equal(controlAvailable(entity('button.doorbell', 'unknown')), true, 'a button reads unknown until first pressed')
  assert.equal(controlAvailable(entity('switch.plug', 'unknown')), false)
  assert.equal(controlAvailable(entity('scene.evening', 'unavailable')), false)

  const level = controlReport('control.level.v1', dimmable)
  assert.deepEqual(level, { level: 50, isOn: true })
  assert.deepEqual(controlReport('control.level.v1', entity('light.desk', 'off', { supported_color_modes: ['brightness'] })), { level: 0, isOn: false })
  assert.deepEqual(controlReport('control.level.v1', entity('cover.blinds', 'open', { supported_features: 15, current_position: 60 })), { level: 60, isOn: true })
  const number = controlReport('control.number.v1', entity('input_number.target', '40.5', { min: 0, max: 100, step: 0.5, unit_of_measurement: '%' }))
  assert.deepEqual(number, { value: 40.5, min: 0, max: 100, step: 0.5, unit: '%' })
  assert.equal(controlReport('control.number.v1', entity('input_number.target', 'unknown', { min: 0, max: 100 })), null)
  const mode = controlReport('control.mode.v1', entity('select.mode', 'Eco', { options: ['Eco', 'Comfort'] }))
  assert.deepEqual(mode, { mode: 'Eco', modes: ['Eco', 'Comfort'] })
  for (const [capability, value] of [['control.power.v1', { isOn: true }], ['control.level.v1', level], ['control.number.v1', number],
    ['control.press.v1', {}], ['control.mode.v1', mode]]) assert.ok(valid(capability, value), capability)
})

test('generic control actions call the matching Home Assistant service and confirm against the report', () => {
  const desk = entity('light.desk', 'on', { supported_color_modes: ['brightness'], brightness: 128 })
  assert.deepEqual(controlService('control.level.v1', 'setLevel', { level: 30 }, desk), { domain: 'light', service: 'turn_on', service_data: { brightness_pct: 30 } })
  assert.deepEqual(controlService('control.level.v1', 'setLevel', { level: 0 }, desk), { domain: 'light', service: 'turn_off' })
  assert.deepEqual(controlService('control.power.v1', 'setPower', { isOn: false }, desk), { domain: 'light', service: 'turn_off' })
  assert.equal(controlService('control.level.v1', 'setLevel', { level: 30 }, entity('light.hall', 'on', { supported_color_modes: ['onoff'] })), undefined)
  assert.deepEqual(controlService('control.level.v1', 'setLevel', { level: 40 }, entity('fan.bedroom', 'on', { supported_features: 1 })),
    { domain: 'fan', service: 'set_percentage', service_data: { percentage: 40 } })
  const blinds = entity('cover.blinds', 'open', { supported_features: 15, current_position: 60 })
  assert.deepEqual(controlService('control.level.v1', 'setLevel', { level: 20 }, blinds), { domain: 'cover', service: 'set_cover_position', service_data: { position: 20 } })
  assert.deepEqual(controlService('control.level.v1', 'setPower', { isOn: false }, blinds), { domain: 'cover', service: 'close_cover' })
  const target = entity('input_number.target', '40', { min: 0, max: 100, step: 1 })
  assert.deepEqual(controlService('control.number.v1', 'setValue', { value: 55 }, target), { domain: 'input_number', service: 'set_value', service_data: { value: 55 } })
  assert.equal(controlService('control.number.v1', 'setValue', { value: 150 }, target), undefined, 'outside the range')
  assert.deepEqual(controlService('control.press.v1', 'press', {}, entity('scene.evening', 'unknown')), { domain: 'scene', service: 'turn_on' })
  assert.deepEqual(controlService('control.press.v1', 'press', {}, entity('button.doorbell', 'unknown')), { domain: 'button', service: 'press' })
  const select = entity('select.mode', 'Eco', { options: ['Eco', 'Comfort'] })
  assert.deepEqual(controlService('control.mode.v1', 'setMode', { mode: 'Comfort' }, select), { domain: 'select', service: 'select_option', service_data: { option: 'Comfort' } })
  assert.equal(controlService('control.mode.v1', 'setMode', { mode: 'Boost' }, select), undefined)
  assert.equal(controlService('control.power.v1', 'setPower', { isOn: 'yes' }, entity('switch.plug', 'on')), undefined)

  assert.equal(confirmationFor('control.level.v1', 'setLevel')({ level: 0 }, { level: 0, isOn: false }), true)
  assert.equal(confirmationFor('control.level.v1', 'setLevel')({ level: 40 }, { level: 41 }), true)
  assert.equal(confirmationFor('control.level.v1', 'setLevel')({ level: 40 }, { level: 60 }), false)
  assert.equal(confirmationFor('control.number.v1', 'setValue')({ value: 55 }, { value: 55, min: 0, max: 100, step: 1 }), true)
  assert.equal(confirmationFor('control.mode.v1', 'setMode')({ mode: 'Eco' }, { mode: 'Eco', modes: ['Eco'] }), true)
  assert.equal(confirmationFor('control.press.v1', 'press'), undefined, 'a press settles on the provider answer')
})

test('Home Assistant suggests an icon from the entity\'s domain and device class', () => {
  assert.equal(controlIcon(entity('light.desk', 'on')), 'lightbulb')
  assert.equal(controlIcon(entity('fan.bedroom', 'on')), 'mode_fan')
  assert.equal(controlIcon(entity('switch.kettle', 'off')), 'power_settings_new')
  assert.equal(controlIcon(entity('switch.heater', 'off', { device_class: 'outlet' })), 'power')
  assert.equal(controlIcon(entity('cover.garage', 'closed', { device_class: 'garage' })), 'garage_home')
  assert.equal(controlIcon(entity('cover.lounge', 'open', { device_class: 'curtain' })), 'curtains')
  assert.equal(controlIcon(entity('cover.study', 'open', { device_class: 'shade' })), 'blinds')
  assert.equal(controlIcon(entity('cover.attic', 'open')), 'blinds', 'a cover without a device class')
  assert.equal(controlIcon(entity('media_player.lounge', 'playing', { device_class: 'tv' })), 'tv')
  assert.equal(controlIcon(entity('media_player.kitchen', 'idle')), 'music_note')
  assert.equal(controlIcon(entity('climate.bedroom', 'cool')), 'device_thermostat')
  assert.equal(controlIcon(entity('scene.evening', 'unknown')), 'home')
  assert.equal(controlIcon(entity('sensor.unmapped', '1')), undefined)
  const domains = ['light', 'switch', 'input_boolean', 'fan', 'cover', 'input_number', 'number', 'button', 'input_button', 'scene', 'script',
    'select', 'input_select', 'climate', 'media_player', 'calendar', 'weather']
  const classes = ['outlet', 'garage', 'door', 'gate', 'curtain', 'awning', 'blind', 'shade', 'shutter', 'window', 'damper', 'tv', 'speaker', 'receiver']
  for (const domain of domains) for (const device_class of ['', ...classes]) {
    const icon = controlIcon(entity(`${domain}.x`, 'on', { device_class }))
    assert.ok(iconNames.includes(icon), `${domain} ${device_class} suggests ${icon}, an icon in the Haku set`)
  }
})
