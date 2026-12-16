// Forecast pieces (HAK-296): the host-owned glyph for each weather condition, so every widget draws the same icon for
// the same weather, and the item fields that hold instants in a forecast list.
import { v2WeatherConditions } from '../v2-capabilities.ts'
import type { IconName } from '../icons.ts'

export type V3WeatherCondition = typeof v2WeatherConditions[number]
export const weatherConditions: readonly V3WeatherCondition[] = v2WeatherConditions

/** The glyph for each weather.forecast.v1 condition. Authors name the condition, never the glyph. */
export const weatherConditionIcons: Readonly<Record<V3WeatherCondition, IconName>> = {
  sunny: 'sunny', 'clear-night': 'bedtime', 'partly-cloudy': 'partly_cloudy_day', cloudy: 'cloud', fog: 'foggy',
  rainy: 'rainy', pouring: 'rainy_heavy', 'lightning-rainy': 'thunderstorm', lightning: 'thunderstorm',
  snowy: 'weather_snowy', 'snowy-rainy': 'weather_mix', hail: 'weather_hail', windy: 'air', exceptional: 'warning',
}

/** Icon names an icon node may take from data: through the weather map, or from a complication slot. */
export type V3IconMap = 'weather'

/** The glyph a mapped value draws, or undefined when the value is missing or not in the map. */
export function mappedIcon(map: V3IconMap, value: unknown): IconName | undefined {
  if (map !== 'weather' || typeof value !== 'string') return undefined
  return Object.hasOwn(weatherConditionIcons, value) ? weatherConditionIcons[value as V3WeatherCondition] : undefined
}
