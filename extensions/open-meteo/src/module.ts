import { defineRuntimeModule, type RuntimeContext, type RuntimeSettingChoice } from 'haku-sdk/runtime'

type Settings = { places: readonly RuntimeSettingChoice[] | null }
type Context = RuntimeContext<Settings>
/** Where a forecast is for. Home's days follow the household's time zone, which its displays use already. */
type Spot = { name: string; latitude: string; longitude: string; timeZone?: string }
type City = { name: string; latitude: number; longitude: number; country?: string; admin1?: string }

type Values = (number | null)[]
type Answer = {
  timezone: string
  utc_offset_seconds: number
  current: Record<'temperature_2m' | 'relative_humidity_2m' | 'apparent_temperature' | 'is_day' | 'weather_code' | 'wind_speed_10m' | 'wind_direction_10m' | 'uv_index', number | null>
  hourly: { time: string[] } & Record<'temperature_2m' | 'weather_code' | 'is_day' | 'precipitation_probability', Values>
  daily: { time: string[] } & Record<'weather_code' | 'temperature_2m_max' | 'temperature_2m_min' | 'precipitation_probability_max', Values>
}

/** Haku lets a module make 4 requests at once; one stays free for a city search. */
const together = 3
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

function spotFor(ctx: Context, key: string): Spot {
  if (key === 'home') {
    if (!ctx.household) throw new Error('Weather needs the household location.')
    const { latitude, longitude, timeZone } = ctx.household
    return { name: 'Home', latitude: String(latitude), longitude: String(longitude), timeZone }
  }
  const place = ctx.settings.places?.find(({ value }) => value === key)
  if (!place) throw new Error('This place is no longer in the list.')
  const [latitude = '', longitude = ''] = key.split(',')
  return { name: place.label.slice(0, 80), latitude, longitude }
}

async function forecast(ctx: Context, spot: Spot) {
  const url = new URL('https://api.open-meteo.com/v1/forecast')
  url.search = new URLSearchParams({
    latitude: spot.latitude, longitude: spot.longitude, timezone: spot.timeZone ?? 'auto',
    current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m,wind_direction_10m,uv_index',
    hourly: 'temperature_2m,weather_code,is_day,precipitation_probability',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    forecast_days: '10',
  }).toString()
  const response = await ctx.fetch(url)
  if (!response.ok) throw new Error(`${spot.name}: Open-Meteo answered ${response.status}.`)
  const { utc_offset_seconds: offset, timezone, current, hourly: hours, daily: days } = await response.json<Answer>()
  /** Open-Meteo gives local times without an offset. */
  const at = (local: string) => Date.parse(`${local}:00Z`) - offset * 1000

  const now = ctx.now()
  const listed = hours.time.map((time, index) => ({
    time: new Date(at(time)).toISOString(), condition: condition(hours.weather_code[index], hours.is_day[index]),
    temperature: tenths(hours.temperature_2m[index]), precipitation: whole(hours.precipitation_probability[index]),
  }))
  const hourly = listed.filter(entry => Date.parse(entry.time) + hour > now).slice(0, 12)
  // Today where the forecast is, from midnight to the midnight that ends it.
  const [first, next] = days.time
  const today = listed.filter((_, index) => hours.time[index]!.startsWith(`${first}T`) || hours.time[index] === `${next}T00:00`)
  const daily = days.time.slice(0, 10).map((day, index) => ({
    time: new Date(at(`${day}T12:00`)).toISOString(), condition: condition(days.weather_code[index]),
    high: tenths(days.temperature_2m_max[index]), low: tenths(days.temperature_2m_min[index]), precipitation: whole(days.precipitation_probability_max[index]),
  }))
  const currently = condition(current.weather_code, current.is_day)
  const rain = wet.has(currently ?? '') ? undefined
    : hourly.find(entry => Date.parse(entry.time) >= now && (wet.has(entry.condition ?? '') || (entry.precipitation ?? 0) >= 50))
  const bearing = tenths(current.wind_direction_10m)
  return {
    location: spot.name, ...(spot.timeZone ? {} : { timeZone: timezone }), credit: 'Open-Meteo', condition: currently, temperature: tenths(current.temperature_2m), unit: '°C',
    high: daily[0]?.high ?? null, low: daily[0]?.low ?? null,
    humidity: whole(current.relative_humidity_2m), feelsLike: tenths(current.apparent_temperature),
    windSpeed: tenths(current.wind_speed_10m), windUnit: 'km/h', windBearing: bearing,
    windDirection: bearing === null ? null : compass[Math.round(bearing / 45) % 8],
    uvIndex: tenths(current.uv_index), hourly, today, daily, rainAt: rain?.time ?? null,
  }
}

export const { catalog, refresh, options } = defineRuntimeModule<Settings>({
  catalog: ctx => [{ value: 'home', label: 'Home' }, ...ctx.settings.places ?? []]
    .map(({ value, label }, order) => ({ key: value, label, order, icon: 'partly_cloudy_day', capabilities: ['weather.forecast.v1'] })),

  async refresh(ctx, keys) {
    const reports: { key: string; capability: string; value: unknown }[] = []
    const problems: Error[] = []
    for (let start = 0; start < keys.length; start += together) {
      const some = keys.slice(start, start + together)
      const answers = await Promise.allSettled(some.map(async key => await forecast(ctx, spotFor(ctx, key))))
      answers.forEach((answer, index) => {
        if (answer.status === 'fulfilled') reports.push({ key: some[index]!, capability: 'weather.forecast.v1', value: answer.value })
        else problems.push(answer.reason as Error)
      })
    }
    // One place's trouble leaves the others' weather fresh.
    if (!reports.length && problems[0]) throw problems[0]
    for (const { message } of problems) ctx.log('warn', message)
    return reports
  },

  async options(ctx, _key, { query }) {
    const name = query.trim()
    // Open-Meteo finds nothing for a single letter.
    if (name.length < 2) return []
    const url = new URL('https://geocoding-api.open-meteo.com/v1/search')
    url.search = new URLSearchParams({ name, count: '10', language: 'en', format: 'json' }).toString()
    const response = await ctx.fetch(url)
    if (!response.ok) throw new Error(`The city search answered ${response.status}.`)
    const { results = [] } = await response.json<{ results?: City[] }>()
    const found = new Map<string, { value: string; label: string; detail?: string }>()
    for (const city of results) {
      // About a kilometre, finer than the forecast itself.
      const value = `${city.latitude.toFixed(2)},${city.longitude.toFixed(2)}`
      if (found.has(value)) continue
      const detail = [...new Set([city.admin1, city.country])].filter(part => part && part !== city.name).join(', ')
      found.set(value, { value, label: city.name, ...(detail ? { detail } : {}) })
    }
    return [...found.values()]
  },
})
