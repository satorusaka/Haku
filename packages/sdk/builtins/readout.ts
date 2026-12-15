import { bind, choice, defineWidget, fallback, format, icon, match, setting, templates, text, Value, VStack } from '../src/index.ts'
import { iconSetting } from './controls.ts'

// Readout (ADR-033): a sensor's number, as sensor.number.v1: a temperature, a humidity, a power draw. A large value
// and a mono label on the surface, no well. The label defaults to the resource's name.
const digits = fallback(match(setting('digits'), { '0': 0, '1': 1, '2': 2 }), fallback(bind('sensor.digits'), 1))
const value = fallback(format.number(bind('sensor.value'), { digits }), '—')
const unit = bind('sensor.unit')
const layouts = templates.Readout({ label: setting('label'), nameLines: 2, value, unit, icon: iconSetting })

export default defineWidget({
  key: 'haku.readout', release: '1.3.0', title: 'Readout',
  inputs: { sensor: 'sensor.number.v1' },
  settings: {
    label: text('Name', 'Readout'), icon: icon('Icon', 'speed'),
    digits: choice('Decimals', ['Auto', '0', '1', '2'].map(label => ({ value: label.toLowerCase(), label })), 'auto'),
  },
  layouts: {
    '1x1': { padding: 2, root: VStack([Value(value, { unit, transition: 'numberRoll' })], { align: 'center', justify: 'center' }) },
    ...layouts,
  },
  preview: { inputs: { sensor: { value: 22.8, unit: '°C', digits: 1, deviceClass: 'temperature' } }, settings: { label: 'Temperature', icon: 'device_thermostat' } },
})
