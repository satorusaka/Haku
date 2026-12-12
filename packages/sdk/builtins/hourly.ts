import { defineWidget, setting, templates, text } from '../src/index.ts'
import { weatherPreview } from './weather-preview.ts'

// Hourly forecast (ADR-033 amendment, December 2026), for weather.forecast.v1: the hours ahead, tinted by the condition now.
// 2×2 four hours, 4×2 a header over six hour columns, 2×4 now and six hours.
export default defineWidget({
  key: 'haku.hourly', release: '1.0.0', title: 'Hourly forecast',
  inputs: { weather: 'weather.forecast.v1' },
  settings: { label: text('Name', 'Hourly forecast') },
  palette: templates.weatherPalette,
  container: templates.weatherContainer('weather'),
  layouts: templates.HourlyForecast({ input: 'weather', name: setting('label') }),
  preview: weatherPreview,
})
