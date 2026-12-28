import { concat, defineComplication, fmt, input } from 'haku-sdk/widgets'
import { forecast, moment } from './samples.ts'

// Today’s high and low.
const weather = input('weather', 'weather.forecast.v1')
const high = fmt.number(weather.field('high')), low = fmt.number(weather.field('low'))

export default defineComplication({
  key: 'haku.high-low', release: '1.0.0', title: 'High and low', shape: 'inline', inputs: [weather],
  content: {
    icon: 'device_thermostat',
    text: concat(high, '° / ', low, '°'),
    label: 'Today',
    spoken: concat('Between ', low, ' and ', high, ' degrees today'),
    short: 'High, low',
  },
  preview: { ...moment, reports: { weather: forecast } },
})
