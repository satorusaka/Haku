import { defineRuntimeModule } from 'haku-sdk/runtime'

type Values = (number | null)[]
type Answer = {
  utc_offset_seconds: number
  current: Record<'temperature_2m' | 'relative_humidity_2m' | 'apparent_temperature' | 'is_day' | 'weather_code' | 'wind_speed_10m' | 'wind_direction_10m' | 'uv_index', number | null>
  hourly: { time: string[] } & Record<'temperature_2m' | 'weather_code' | 'is_day' | 'precipitation_probability', Values>
  daily: { time: string[] } & Record<'weather_code' | 'temperature_2m_max' | 'temperature_2m_min' | 'precipitation_probability_max', Values>
}

const hour = 60 * 60 * 1000
const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
/** WMO weather codes as Haku's conditions. */
const conditions: Record<number, string> = {
  0: 'sunny', 1: 'sunny', 2: 'partly-cloudy', 3: 'cloudy', 45: 'fog', 48: 'fog',
  51: 'rainy', 53: 'rainy', 55: 'rainy', 56: 'snowy-rainy', 57: 'snowy-rainy',
  61: 'rainy', 63: 'rainy', 65: 'pouring', 66: 'snowy-rainy', 67: 'snowy-rainy',
  71: 'snowy', 73: 'snowy', 75: 'snowy', 77: 'snowy', 80: 'rainy', 81: 'rainy', 82: 'pouring', 85: 'snowy', 86: 'snowy',
  95: 'lightning-rainy', 96: 'hail', 97: 'lightning-rainy', 99: 'hail',
}
const wet = new Set(['rainy', 'pouring', 'lightning-rainy', 'snowy-rainy', 'hail'])

function condition(code: number | null | undefined, isDay: number | null | undefined = 1) {
  const name = code == null ? undefined : conditions[code]
  return name === 'sunny' && isDay === 0 ? 'clear-night' : name ?? null
}
const tenths = (value: number | null | undefined) => value == null ? null : Math.round(value * 10) / 10
const whole = (value: number | null | undefined) => value == null ? null : Math.round(value)

export const { catalog, refresh } = defineRuntimeModule({
  catalog: () => [{ key: 'home', label: 'Home', icon: 'partly_cloudy_day', capabilities: ['weather.forecast.v1'] }],

  async refresh(ctx, keys) {
    if (!ctx.household) throw new Error('Weather needs the household location.')
    const { latitude, longitude, timeZone } = ctx.household
    const url = new URL('https://api.open-meteo.com/v1/forecast')
    url.search = new URLSearchParams({
      latitude: String(latitude), longitude: String(longitude), timezone: timeZone,
      current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m,wind_direction_10m,uv_index',
      hourly: 'temperature_2m,weather_code,is_day,precipitation_probability',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
      forecast_days: '10', forecast_hours: '14',
    }).toString()
    const response = await ctx.fetch(url)
    if (!response.ok) throw new Error(`Open-Meteo answered ${response.status}.`)
    const { utc_offset_seconds: offset, current, hourly: hours, daily: days } = await response.json<Answer>()
    /** Open-Meteo gives local times without an offset. */
    const at = (local: string) => Date.parse(`${local}:00Z`) - offset * 1000

    const now = ctx.now()
    const hourly = hours.time.map((time, index) => ({
      time: new Date(at(time)).toISOString(), condition: condition(hours.weather_code[index], hours.is_day[index]),
      temperature: tenths(hours.temperature_2m[index]), precipitation: whole(hours.precipitation_probability[index]),
    })).filter(entry => Date.parse(entry.time) + hour > now).slice(0, 12)
    const daily = days.time.slice(0, 10).map((day, index) => ({
      time: new Date(at(`${day}T12:00`)).toISOString(), condition: condition(days.weather_code[index]),
      high: tenths(days.temperature_2m_max[index]), low: tenths(days.temperature_2m_min[index]), precipitation: whole(days.precipitation_probability_max[index]),
    }))
    const currently = condition(current.weather_code, current.is_day)
    const rain = wet.has(currently ?? '') ? undefined
      : hourly.find(entry => Date.parse(entry.time) >= now && (wet.has(entry.condition ?? '') || (entry.precipitation ?? 0) >= 50))
    const bearing = tenths(current.wind_direction_10m)
    const value = {
      location: 'Home', credit: 'Open-Meteo', condition: currently, temperature: tenths(current.temperature_2m), unit: '°C',
      high: daily[0]?.high ?? null, low: daily[0]?.low ?? null,
      humidity: whole(current.relative_humidity_2m), feelsLike: tenths(current.apparent_temperature),
      windSpeed: tenths(current.wind_speed_10m), windUnit: 'km/h', windBearing: bearing,
      windDirection: bearing === null ? null : compass[Math.round(bearing / 45) % 8],
      uvIndex: tenths(current.uv_index), hourly, daily, rainAt: rain?.time ?? null,
    }
    return keys.map(key => ({ key, capability: 'weather.forecast.v1', value }))
  },
})
