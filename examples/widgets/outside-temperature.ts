import { concat, defineComplication, fmt, input } from 'haku-sdk/widgets'

// Outside temperature: an inline complication from a forecast's current temperature.
const weather = input('weather', 'weather.forecast.v1')
const temperature = fmt.number(weather.field('temperature'), 0)

export default defineComplication({
  key: 'haku.outside-temperature', release: '1.0.0', title: 'Outside temperature', shape: 'inline', inputs: [weather],
  content: {
    icon: 'device_thermostat',
    text: concat(temperature, '° outside'),
    label: 'Outside',
    spoken: concat(temperature, ' degrees outside'),
    short: 'Outside',
  },
})
