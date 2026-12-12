import { defineWidget, setting, templates, text } from '../src/index.ts'
import { weatherPreview } from './weather-preview.ts'

// Weather, the Now widget (ADR-033 amendment, December 2026), for weather.forecast.v1: the weather where you are, tinted by
// the condition. 2×1 the temperature and high and low, 4×1 everything on one line, 2×2 the place, temperature, condition
// and when rain is next likely. Hourly, Daily and Forecast show what is coming.
export default defineWidget({
  key: 'haku.weather', release: '2.0.0', title: 'Weather',
  inputs: { weather: 'weather.forecast.v1' },
  settings: { label: text('Name', 'Weather') },
  palette: templates.weatherPalette,
  container: templates.weatherContainer('weather'),
  layouts: templates.WeatherNow({ input: 'weather', name: setting('label') }),
  preview: weatherPreview,
})
