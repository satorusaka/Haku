import { defineWidget, setting, templates, text } from '../src/index.ts'
import { weatherPreview } from './weather-preview.ts'

// Daily forecast (ADR-033 amendment, December 2026), for weather.forecast.v1: the days ahead, never today, tinted by the
// condition now. 2×2 four days, 4×2 five day columns, 2×4 now and six days, 6×3 a header over eight day columns.
export default defineWidget({
  key: 'haku.daily', release: '1.0.0', title: 'Daily forecast',
  inputs: { weather: 'weather.forecast.v1' },
  settings: { label: text('Name', 'Daily forecast') },
  palette: templates.weatherPalette,
  container: templates.weatherContainer('weather'),
  layouts: templates.DailyForecast({ input: 'weather', name: setting('label') }),
  preview: weatherPreview,
})
