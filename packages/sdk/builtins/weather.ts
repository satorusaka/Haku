import { defineWidget, setting, templates, text } from '../src/index.ts'

// Weather (ADR-032) for weather.forecast.v1, laid out as the Home board draws it and always tinted by the condition under
// the satin finish: the place (the forecast's location, else the label), glyph, temperature and when rain is next likely; 4×2 adds a well of the next six hours
// with the chance of rain as dots.
export default defineWidget({
  key: 'haku.weather', release: '1.3.0', title: 'Weather',
  inputs: { weather: 'weather.forecast.v1' },
  settings: { label: text('Name', 'Weather') },
  palette: templates.weatherPalette,
  container: templates.weatherContainer('weather'),
  layouts: templates.Weather({ input: 'weather', name: setting('label'), nameLines: 2 }),
  preview: {
    inputs: {
      weather: {
        location: 'Singapore', condition: 'cloudy', temperature: 24, unit: '°C', high: 32, low: 25, humidity: 78, rainAt: '2026-12-01T14:00:00+08:00',
        hourly: [10, 11, 12, 13, 14, 15].map((hour, index) => ({
          time: `2026-12-01T${hour}:00:00+08:00`, condition: 'cloudy', temperature: [24, 25, 26, 26, 25, 24][index], precipitation: [10, 25, 55, 75, 45, 25][index],
        })),
      },
    },
  },
})
