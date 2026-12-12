import { defineWidget, setting, templates, text } from '../src/index.ts'
import { weatherPreview } from './weather-preview.ts'

// Forecast (ADR-033 amendment, December 2026), for weather.forecast.v1: now, the hours and the days ahead in one tile,
// tinted by the condition now. Each day has a bar from its low to its high on the scale of the whole span. 4×4 four days,
// 4×6 eight days spread down the tile.
export default defineWidget({
  key: 'haku.forecast', release: '2.0.0', title: 'Forecast',
  inputs: { weather: 'weather.forecast.v1' },
  settings: { label: text('Name', 'Forecast') },
  palette: templates.weatherPalette,
  container: templates.weatherContainer('weather'),
  layouts: templates.Forecast({ input: 'weather', name: setting('label') }),
  preview: weatherPreview,
})
