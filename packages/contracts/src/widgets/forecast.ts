// Forecast pieces (HAK-296): the host-owned glyph for each weather condition, so every widget draws the same icon for
// the same weather, and the item fields that hold instants in a forecast list.
import { v2WeatherConditions } from '../v2-capabilities.ts'
import type { IconName } from '../icons.ts'

export type WidgetWeatherCondition = typeof v2WeatherConditions[number]
export const weatherConditions: readonly WidgetWeatherCondition[] = v2WeatherConditions

/** The glyph for each weather.forecast.v1 condition. Authors name the condition, never the glyph. */
export const weatherConditionIcons: Readonly<Record<WidgetWeatherCondition, IconName>> = {
  sunny: 'sunny', 'clear-night': 'bedtime', 'partly-cloudy': 'partly_cloudy_day', cloudy: 'cloud', fog: 'foggy',
  rainy: 'rainy', pouring: 'rainy_heavy', 'lightning-rainy': 'thunderstorm', lightning: 'thunderstorm',
  snowy: 'weather_snowy', 'snowy-rainy': 'weather_mix', hail: 'weather_hail', windy: 'air', exceptional: 'warning',
}

/** Icon names an icon node may take from data: through the weather map, or from a complication slot. */
export type WidgetIconMap = 'weather'

/** The glyph a mapped value draws, or undefined when the value is missing or not in the map. */
export function mappedIcon(map: WidgetIconMap, value: unknown): IconName | undefined {
  if (map !== 'weather' || typeof value !== 'string') return undefined
  return Object.hasOwn(weatherConditionIcons, value) ? weatherConditionIcons[value as WidgetWeatherCondition] : undefined
}

/**
 * The colour a weather tile takes for each condition (ADR-032; v2's Haku DS "Weather colours" board): nine colours for the
 * fourteen conditions, similar ones shared, each dark enough for white text at 4.5:1. The host owns them, as the glyphs.
 */
export const weatherConditionColors: Readonly<Record<WidgetWeatherCondition, string>> = {
  sunny: '#3f78b0', 'clear-night': '#3f4177', 'partly-cloudy': '#4b718b', cloudy: '#646a70', fog: '#646a70',
  rainy: '#59647a', pouring: '#59647a', lightning: '#574477', 'lightning-rainy': '#574477',
  snowy: '#577782', 'snowy-rainy': '#577782', hail: '#577782', windy: '#3f7773', exceptional: '#914f2f',
}
/** The slate a weather tile shows while it has no condition. */
export const weatherSlate = '#59647a'
/** The colour a mapped value paints the tile, or the map's slate when the value is missing or not in it. */
export function mappedTint(map: WidgetIconMap, value: unknown): string {
  if (map !== 'weather' || typeof value !== 'string' || !Object.hasOwn(weatherConditionColors, value)) return weatherSlate
  return weatherConditionColors[value as WidgetWeatherCondition]
}
