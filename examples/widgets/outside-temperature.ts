import { concat, defineComplication, fmt, iconWhen, input, weatherCondition } from 'haku-sdk/widgets'
import { forecast, moment } from './complications/samples.ts'

// Outside temperature: a forecast's current temperature, beside its weather.
const weather = input('weather', 'weather.forecast.v1')
const temperature = fmt.number(weather.field('temperature'), 0)

export default defineComplication({
  key: 'haku.outside-temperature', release: '1.0.0', title: 'Outside temperature', shape: 'inline', inputs: [weather],
  content: {
    icon: iconWhen([{ field: weather.field('condition'), present: true }], weatherCondition(weather.field('condition')), 'device_thermostat'),
    text: concat(temperature, '°'),
    label: 'Outside',
    spoken: concat(temperature, ' degrees outside'),
    short: 'Outside',
  },
  preview: { ...moment, reports: { weather: forecast } },
})
