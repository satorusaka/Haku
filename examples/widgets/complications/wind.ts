import { concat, defineComplication, fmt, input } from 'haku-sdk/widgets'
import { forecast, moment } from './samples.ts'

// The wind’s speed and where it comes from.
const weather = input('weather', 'weather.forecast.v1')
const speed = concat(fmt.number(weather.field('windSpeed')), ' ', weather.field('windUnit'))
const from = weather.field('windDirection')

export default defineComplication({
  key: 'haku.wind', release: '1.0.0', title: 'Wind', shape: 'inline', inputs: [weather],
  content: {
    icon: 'air',
    text: concat(...speed, fmt.when([{ field: from, present: true }], concat(' ', from))),
    label: 'Wind',
    spoken: concat('Wind ', ...speed),
    short: 'Wind',
  },
  preview: { ...moment, reports: { weather: forecast } },
})
