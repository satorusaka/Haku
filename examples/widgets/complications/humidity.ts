import { concat, defineComplication, fmt, input } from 'haku-sdk/widgets'
import { forecast, moment } from './samples.ts'

// The humidity outside.
const weather = input('weather', 'weather.forecast.v1')
const humidity = fmt.number(weather.field('humidity'))

export default defineComplication({
  key: 'haku.humidity', release: '1.0.0', title: 'Humidity outside', shape: 'inline', inputs: [weather],
  content: {
    icon: 'humidity_percentage',
    text: concat(humidity, '%'),
    label: 'Humidity',
    spoken: concat(humidity, ' percent humidity outside'),
    short: 'Humidity',
  },
  preview: { ...moment, reports: { weather: forecast } },
})
