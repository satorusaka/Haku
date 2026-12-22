import assert from 'node:assert/strict'
import test from 'node:test'
import { v2StandardCapabilities } from '@haku/contracts'
import { reportProblem, startModule } from 'haku-sdk/testing'

const household = { latitude: 1.29027, longitude: 103.85196, timeZone: 'Asia/Singapore' }
// 2:20 PM on Tuesday in Singapore.
const now = '2026-12-22T06:20:00Z'

type Answer = Record<'current' | 'hourly' | 'daily', Record<string, unknown>> & { utc_offset_seconds: number }

/** A forecast as Open-Meteo answers it: local times without an offset, which comes separately. */
const answer = (change: (forecast: Answer) => void = () => {}) => {
  const forecast: Answer = {
    utc_offset_seconds: 28_800,
    current: {
      time: '2026-12-22T14:15', temperature_2m: 31.24, relative_humidity_2m: 66, apparent_temperature: 36.4, is_day: 1,
      weather_code: 2, wind_speed_10m: 11.2, wind_direction_10m: 40, uv_index: 6.35,
    },
    hourly: {
      time: ['2026-12-22T14:00', '2026-12-22T15:00', '2026-12-22T16:00', '2026-12-22T19:00'],
      temperature_2m: [31.2, 30.9, 29, 27.5], weather_code: [2, 3, 80, 0], is_day: [1, 1, 1, 0],
      precipitation_probability: [10, 35, 72, 5],
    },
    daily: {
      time: ['2026-12-22', '2026-12-23'], weather_code: [95, 65], temperature_2m_max: [31.6, 30.1], temperature_2m_min: [25.1, 24.8],
      precipitation_probability_max: [72, null],
    },
  }
  change(forecast)
  return Response.json(forecast)
}
async function report(change?: (forecast: Answer) => void, at = now) {
  await using module = await startModule({ household, now: at, respond: () => answer(change) })
  const [resource] = await module.catalog()
  const [found] = await module.refresh()
  assert.equal(found!.key, resource!.key)
  const { value } = found!
  assert.equal(reportProblem({ name: 'weather.forecast.v1', ...v2StandardCapabilities['weather.forecast.v1']! }, value), undefined)
  return value as Record<string, any>
}

test('offers the weather at home', async () => {
  await using module = await startModule({ household, now, respond: () => answer() })
  assert.deepEqual((await module.catalog()).map(({ label, capabilities }) => [label, capabilities]), [['Home', ['weather.forecast.v1']]])
})

test('asks for the forecast at the rounded location, in the household’s days', async () => {
  await using module = await startModule({ household, now, respond: () => answer() })
  await module.catalog()
  await module.refresh()
  const { url } = module.requests[0]!
  assert.equal(url.origin + url.pathname, 'https://api.open-meteo.com/v1/forecast')
  assert.deepEqual(['latitude', 'longitude', 'timezone'].map(key => url.searchParams.get(key)), ['1.29', '103.85', 'Asia/Singapore'])
})

test('reports the weather now, today’s range and the wind', async () => {
  const { hourly, daily, rainAt, ...current } = await report()
  assert.deepEqual(current, {
    location: 'Home', credit: 'Open-Meteo', condition: 'partly-cloudy', temperature: 31.2, unit: '°C', high: 31.6, low: 25.1, humidity: 66, feelsLike: 36.4,
    windSpeed: 11.2, windUnit: 'km/h', windBearing: 40, windDirection: 'NE', uvIndex: 6.4,
  })
})

test('reports hours at their own time and says a clear night is one', async () => {
  const { hourly } = await report()
  assert.deepEqual(hourly, [
    { time: '2026-12-22T06:00:00.000Z', condition: 'partly-cloudy', temperature: 31.2, precipitation: 10 },
    { time: '2026-12-22T07:00:00.000Z', condition: 'cloudy', temperature: 30.9, precipitation: 35 },
    { time: '2026-12-22T08:00:00.000Z', condition: 'rainy', temperature: 29, precipitation: 72 },
    { time: '2026-12-22T11:00:00.000Z', condition: 'clear-night', temperature: 27.5, precipitation: 5 },
  ])
})

test('drops hours that are over and keeps at most 12', async () => {
  const { hourly } = await report(forecast => {
    const time = Array.from({ length: 20 }, (_, hour) => `2026-12-22T${String(hour).padStart(2, '0')}:00`)
    forecast.hourly = { time, temperature_2m: time.map(() => 30), weather_code: time.map(() => 0), is_day: time.map(() => 1), precipitation_probability: time.map(() => 0) }
  }, '2026-12-22T00:30:00Z')
  assert.deepEqual([hourly.length, hourly[0].time], [12, '2026-12-22T00:00:00.000Z'])
})

test('times each day at its local midday, so it names its own day', async () => {
  const { daily } = await report()
  assert.deepEqual(daily, [
    { time: '2026-12-22T04:00:00.000Z', condition: 'lightning-rainy', high: 31.6, low: 25.1, precipitation: 72 },
    { time: '2026-12-23T04:00:00.000Z', condition: 'pouring', high: 30.1, low: 24.8, precipitation: null },
  ])
})

test('says when rain is next likely, but not while it rains', async () => {
  assert.equal((await report()).rainAt, '2026-12-22T08:00:00.000Z')
  assert.equal((await report(forecast => { forecast.current.weather_code = 61 })).rainAt, null)
})

test('leaves out what the forecast lacks or Haku doesn’t know', async () => {
  const value = await report(forecast => { Object.assign(forecast.current, { uv_index: null, weather_code: 42, wind_direction_10m: null }) })
  assert.deepEqual([value.uvIndex, value.condition, value.windBearing, value.windDirection], [null, null, null, null])
})

test('needs the household location', async () => {
  await using module = await startModule({ now, respond: () => answer() })
  await module.catalog()
  await assert.rejects(module.refresh(), /household location/)
})

test('says so when Open-Meteo is down', async () => {
  await using module = await startModule({ household, now, respond: () => new Response('', { status: 503 }) })
  await module.catalog()
  await assert.rejects(module.refresh(), /answered 503/)
})
