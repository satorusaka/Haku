import { choiceSetting, iconSetting, input, setting, textSetting, value, widget } from '@haku/sdk/v3'
import { readoutLayouts } from './readouts.ts'

// Readout (ADR-033, HAK-309): a sensor's number, as sensor.number.v1: a temperature, a humidity, a power draw. A Thin
// value with its unit on the surface, no well: 24 on one-row tiles, 40 at 2×2. The Owner names it, picks its icon and
// may fix the decimals; Auto takes the sensor's own precision.
const sensor = input('sensor', 'sensor.number.v1')
const settings = {
  label: textSetting('Name', 'Readout'),
  icon: iconSetting('Icon', 'speed'),
  digits: choiceSetting('Decimals', -1, [{ value: -1, label: 'Auto' }, { value: 0, label: '0' }, { value: 1, label: '1' }, { value: 2, label: '2' }]),
}
const reading = (size: number) => value(sensor.field('value'), {
  unit: sensor.field('unit'), unitStyle: 'compact', digits: setting(settings, 'digits'), fallbackDigits: sensor.field('digits'), fallback: '—',
  typography: { size, weight: 'thin' },
})

export default widget('demo.readout', '1.0.0', 'Readout', [sensor], {
  '1x1': { padding: 'tight', root: reading(24) },
  ...readoutLayouts(setting(settings, 'label'), setting(settings, 'icon'), size => reading(size === 'large' ? 40 : 24)),
}, settings)
