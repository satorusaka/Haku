import type { v2WeatherConditions } from '@haku/contracts'
import { percent, temperature } from './state.ts'
import type { HomeAssistantState, Zone } from './state.ts'

/** One hour or day of `weather.get_forecasts`. */
export type ForecastEntry = { datetime: string; condition?: unknown; temperature?: unknown; templow?: unknown; precipitation_probability?: unknown }

type Condition = (typeof v2WeatherConditions)[number]
/** Haku names conditions as Home Assistant does, but for two. */
const same: readonly Condition[] = [
  'sunny', 'clear-night', 'cloudy', 'fog', 'rainy', 'pouring', 'lightning', 'lightning-rainy', 'snowy', 'snowy-rainy', 'hail', 'windy', 'exceptional',
]
const haConditions: Readonly<Record<string, Condition>> = {
  ...Object.fromEntries(same.map(condition => [condition, condition])), 'partly-cloudy': 'partly-cloudy', partlycloudy: 'partly-cloudy', 'windy-variant': 'windy',
}
const weatherCondition = (value: unknown) => typeof value === 'string' && Object.hasOwn(haConditions, value) ? haConditions[value]! : null
const windUnits = ['km/h', 'm/s', 'mph', 'kn'] as const
const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const
const ranged = (value: unknown, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? Math.round(value * 10) / 10 : null
/** Wind now (HAK-457): HA's speed in its own unit, the bearing in degrees (a compass word when HA gives one) and the 8-point direction. */
function wind(attributes: Record<string, unknown>) {
  const unit = attributes.wind_speed_unit === 'kt' ? 'kn' : attributes.wind_speed_unit
  const word = typeof attributes.wind_bearing === 'string' ? attributes.wind_bearing.toUpperCase() : undefined
  const named = word ? ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'].indexOf(word) : -1
  const bearing = named >= 0 ? named * 22.5 : ranged(attributes.wind_bearing, 0, 360)
  return {
    windSpeed: ranged(attributes.wind_speed, 0, 500),
    windUnit: windUnits.includes(unit as never) ? unit as typeof windUnits[number] : null,
    windBearing: bearing,
    windDirection: bearing === null ? null : compass[Math.round(bearing / 45) % 8]!,
  }
}

/**
 * A Home Assistant weather entity as weather.forecast.v1. The state is the condition now; hourly and daily come from
 * weather.get_forecasts (either may be missing when the integration doesn't offer it). High and low are today's, in the
 * household's time zone; hourly keeps the hours not yet over, at most 12; daily is today and up to 9 days after. location is the household's location name in
 * Home Assistant, when it has one.
 */
const wetConditions = new Set(['rainy', 'pouring', 'lightning-rainy', 'snowy-rainy'])

export function weatherReport(value: HomeAssistantState, hourlyListed: readonly ForecastEntry[], dailyListed: readonly ForecastEntry[], unit: string, zone: Zone, now = Date.now(), location: string | null = null) {
  const today = zone.date(now)
  const days = dailyListed.filter(entry => Number.isFinite(Date.parse(entry.datetime)))
  const day = days.find(entry => zone.date(Date.parse(entry.datetime)) === today)
  // Today and the days after it, one entry a day, each timed at midday where the household is so it names its own day
  // on any display clock nearby.
  const seen = new Set<string>()
  const daily = days
    .map(entry => ({ ...entry, on: zone.date(Date.parse(entry.datetime)) }))
    .filter(entry => entry.on >= today && !seen.has(entry.on) && seen.add(entry.on))
    .sort((left, right) => left.on.localeCompare(right.on))
    .slice(0, 10)
    .map(entry => ({
      time: new Date(zone.midnight(entry.on) + 12 * 60 * 60 * 1000).toISOString(), condition: weatherCondition(entry.condition),
      high: temperature(entry.temperature), low: temperature(entry.templow), precipitation: percent(entry.precipitation_probability),
    }))
  const hourly = hourlyListed
    .map(entry => ({ ...entry, at: Date.parse(entry.datetime) }))
    .filter(entry => Number.isFinite(entry.at) && entry.at + 60 * 60 * 1000 > now)
    .sort((left, right) => left.at - right.at)
    .slice(0, 12)
    .map(entry => ({
      time: new Date(entry.at).toISOString(), condition: weatherCondition(entry.condition),
      temperature: temperature(entry.temperature), precipitation: percent(entry.precipitation_probability),
    }))
  const own = value.attributes.temperature_unit
  const condition = weatherCondition(value.state)
  // When rain is next likely: the first hour ahead with a wet condition or a 50% chance, unless it is already raining.
  const wet = (hour: { condition: string | null; precipitation?: number | null }) =>
    wetConditions.has(hour.condition ?? '') || (hour.precipitation ?? 0) >= 50
  const rain = wet({ condition }) ? undefined : hourly.find(hour => Date.parse(hour.time) >= now && wet(hour))
  return {
    location, condition, temperature: temperature(value.attributes.temperature),
    unit: own === '°C' || own === '°F' ? own : unit,
    high: day ? temperature(day.temperature) : null, low: day ? temperature(day.templow) : null,
    humidity: percent(value.attributes.humidity), feelsLike: temperature(value.attributes.apparent_temperature),
    ...wind(value.attributes), uvIndex: ranged(value.attributes.uv_index, 0, 30), hourly, daily, rainAt: rain?.time ?? null,
  }
}
