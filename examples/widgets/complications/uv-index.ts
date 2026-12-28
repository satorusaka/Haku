import { concat, defineComplication, fmt, input, type WidgetTextPart } from 'haku-sdk/widgets'
import { forecast, moment } from './samples.ts'

// The UV index and its band.
const weather = input('weather', 'weather.forecast.v1')
const index = weather.field('uvIndex')
const below = (limit: number, word: string, otherwise: WidgetTextPart) => fmt.when([{ field: index, below: limit }], word, otherwise)
// The World Health Organization's bands.
const band = below(2.5, 'Low', below(5.5, 'Moderate', below(7.5, 'High', below(10.5, 'Very high', 'Extreme'))))

export default defineComplication({
  key: 'haku.uv-index', release: '1.0.0', title: 'UV index', shape: 'inline', inputs: [weather],
  content: {
    icon: 'sunny',
    text: concat(fmt.number(index), ' ', band),
    label: 'UV',
    spoken: concat('UV index ', fmt.number(index), ', ', band),
    short: 'UV',
  },
  preview: { ...moment, reports: { weather: forecast } },
})
