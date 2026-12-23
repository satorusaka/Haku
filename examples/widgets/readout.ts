import { choiceSetting, iconSetting, input, modify, presets, preview, scaleToFill, setting, textSetting, value, widget } from 'haku-sdk/widgets'
import { readoutLayouts } from './readouts.ts'
import { moment } from './samples.ts'

// Readout (ADR-033, HAK-309): a sensor's number, as sensor.number.v1: a temperature, a humidity, a power draw. A Thin
// value with its unit on the surface, no well: 24 on one-row tiles, 40 at 2×2. The Owner names it, picks its icon and
// may fix the decimals; Auto takes the sensor's own precision.
const sensor = input('sensor', 'sensor.number.v1')
const settings = {
  label: textSetting('Name', 'Readout'),
  icon: iconSetting('Icon', 'speed'),
  digits: choiceSetting('Decimals', -1, [{ value: -1, label: 'Auto' }, { value: 0, label: '0' }, { value: 1, label: '1' }, { value: 2, label: '2' }]),
}
const reading = (size: number, trim = false) => value(sensor.field('value'), {
  unit: sensor.field('unit'), unitStyle: 'compact', digits: setting(settings, 'digits'), fallbackDigits: sensor.field('digits'), fallback: '—',
  typography: { size, weight: 'thin', ...(trim ? { trim: 'cap' as const } : {}) },
})

const base = widget('demo.readout', '1.0.0', 'Readout', [sensor], {
  // 1×1 reads at 20 so a reading such as −18.3 °C still fits at 75% zoom with Google Sans Flex's wider figures.
  '1x1': { padding: 'tight', root: reading(20) },
  ...readoutLayouts(setting(settings, 'label'), setting(settings, 'icon'), size => size === 'fill' ? modify(reading(40, true), scaleToFill({ min: 0.5, max: 1, align: 'start', vertical: 'end' })) : size === 'large' ? reading(40) : reading(24, true), undefined, true),
}, settings)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
const sampled = preview(base, { ...moment, settings: { label: 'Living room' }, reports: { sensor: { value: 22.8, digits: 1, unit: '°C' } } })

// Presets (HAK-491): the Add widget panel lists Humidity as its own entry, a Readout that starts with a humidity icon and
// whole percents and lists humidity sensors first.
export default presets(sampled, [{
  key: 'humidity', title: 'Humidity',
  settings: { label: 'Humidity', icon: 'humidity_percentage', digits: 0 },
  suggest: { deviceClass: ['humidity'], words: ['humidity'] },
  preview: { reports: { sensor: { value: 54, digits: 0, unit: '%', deviceClass: 'humidity' } } },
}])
