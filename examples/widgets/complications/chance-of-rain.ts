import { concat, defineComplication, input, pick } from 'haku-sdk/widgets'
import { forecast, moment } from './samples.ts'

// Today’s chance of rain.
const weather = input('weather', 'weather.forecast.v1')
const today = pick('today', weather.field('daily'))
const chance = today.item.precipitation!

export default defineComplication({
  key: 'haku.chance-of-rain', release: '1.0.0', title: 'Chance of rain', shape: 'inline', inputs: [weather], picks: [today],
  content: {
    icon: 'rainy',
    text: concat(chance, '%'),
    label: 'Rain today',
    spoken: concat(chance, ' percent chance of rain today'),
    short: 'Rain',
  },
  preview: { ...moment, reports: { weather: forecast } },
})
