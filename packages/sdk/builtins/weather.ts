import { defineWidget, setting, templates } from '../src/index.ts'

// Weather (ADR-032) for weather.forecast.v1, always tinted by the condition under the satin finish ("Custom widget
// backgrounds · satin" board): 2×2 the place, glyph, temperature, condition and today's high and low; 4×2 adds the
// next five hours.
export default defineWidget({
  key: 'haku.weather', release: '1.0.0', title: 'Weather',
  inputs: { weather: 'weather.forecast.v1' },
  settings: { label: 'Weather' },
  palette: templates.weatherPalette,
  container: templates.weatherContainer('weather'),
  layouts: templates.Weather({ input: 'weather', name: setting('label') }),
  preview: {
    inputs: {
      weather: {
        condition: 'rainy', temperature: 25, unit: '°C', high: 32, low: 25, humidity: 78,
        hourly: [8, 9, 10, 11, 12].map((hour, index) => ({
          time: `2026-12-01T${String(hour).padStart(2, '0')}:00:00+08:00`, condition: 'rainy', temperature: [26, 27, 29, 30, 31][index], precipitation: 40,
        })),
      },
    },
  },
})
