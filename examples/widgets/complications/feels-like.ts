import { concat, defineComplication, fmt, input } from 'haku-sdk/widgets'
import { forecast, moment } from './samples.ts'

// What the temperature feels like.
const weather = input('weather', 'weather.forecast.v1')
const feels = fmt.number(weather.field('feelsLike'))

export default defineComplication({
  key: 'haku.feels-like', release: '1.0.0', title: 'Feels like', shape: 'inline', inputs: [weather],
  content: {
    icon: 'thermostat',
    text: concat(feels, '°'),
    label: 'Feels like',
    spoken: concat('Feels like ', feels, ' degrees'),
    short: 'Feels like',
  },
  preview: { ...moment, reports: { weather: forecast } },
})
