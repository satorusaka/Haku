import { concat, defineComplication, fmt, input } from 'haku-sdk/widgets'
import { forecast, moment } from './samples.ts'

// When rain is next likely, in the hours the forecast covers.
const weather = input('weather', 'weather.forecast.v1')
const at = weather.field('rainAt')
const sky = weather.field('condition')
const wet = [{ any: (['rainy', 'pouring', 'lightning-rainy', 'snowy-rainy'] as const).map(condition => ({ field: sky, equals: condition })) }]
const known = [{ field: at, present: true }]

export default defineComplication({
  key: 'haku.next-rain', release: '1.0.0', title: 'Next rain', shape: 'inline', inputs: [weather],
  content: {
    icon: 'umbrella',
    text: fmt.when(wet, 'Now', fmt.when(known, fmt.time(at), 'None')),
    label: 'Rain',
    spoken: fmt.when(wet, 'Raining now', fmt.when(known, concat('Rain at ', fmt.time(at)), 'No rain soon')),
    short: 'Rain',
  },
  preview: { ...moment, reports: { weather: forecast } },
})
