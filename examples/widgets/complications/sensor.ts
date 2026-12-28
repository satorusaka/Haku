import { concat, defineComplication, fmt, iconSetting, input, setting, textSetting } from 'haku-sdk/widgets'

// Any number a sensor reports, under the sensor’s own name and icon.
const source = input('source', 'sensor.number.v1')
const settings = { label: textSetting('Name', 'Sensor'), icon: iconSetting('Icon', 'sensors') }
const name = setting(settings, 'label')
const unit = source.field('unit')
const tight = [{ any: (['%', '°', '°C', '°F'] as const).map(mark => ({ field: unit, equals: mark })) }]
const reading = concat(fmt.number(source.field('value'), source.field('digits')), fmt.when(tight, unit, fmt.when([{ field: unit, present: true }], concat(' ', unit))))

export default defineComplication({
  key: 'haku.sensor-reading', release: '1.0.0', title: 'Sensor', shape: 'inline', inputs: [source], settings,
  content: {
    icon: setting(settings, 'icon'),
    text: reading,
    label: name, spoken: concat(name, ' ', ...reading), short: name,
  },
  preview: { settings: { label: 'Living room', icon: 'device_thermostat' }, reports: { source: { value: 22.4, unit: '°C', digits: 1 } } },
})
