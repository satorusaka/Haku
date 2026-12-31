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
  const { hourly, today, daily, rainAt, ...current } = await report()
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

test('keeps every hour of today, from midnight to the midnight that ends it', async () => {
  const { today, hourly } = await report(forecast => {
    const time = [22, 23].flatMap(day => Array.from({ length: 24 }, (_, hour) => `2026-12-${day}T${String(hour).padStart(2, '0')}:00`))
    forecast.hourly = { time, temperature_2m: time.map((_, hour) => 20 + hour / 10), weather_code: time.map(() => 0), is_day: time.map(() => 1), precipitation_probability: time.map(() => 0) }
  })
  assert.deepEqual([today.length, today[0], today.at(-1).time], [25,
    { time: '2026-12-21T16:00:00.000Z', condition: 'sunny', temperature: 20, precipitation: 0 }, '2026-12-22T16:00:00.000Z'])
  assert.equal(hourly[0].time, '2026-12-22T06:00:00.000Z', 'the hours ahead still start with this one')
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

const london = { value: '51.51,-0.13', label: 'London', detail: 'England, United Kingdom' }
const tokyo = { value: '35.69,139.69', label: 'Tokyo', detail: 'Japan' }

test('searches cities by name for other places', async () => {
  await using module = await startModule({ household, now, respond: () => Response.json({ results: [
    { id: 2643743, name: 'London', latitude: 51.50853, longitude: -0.12574, timezone: 'Europe/London', country: 'United Kingdom', admin1: 'England' },
    { id: 6058560, name: 'London', latitude: 42.98339, longitude: -81.23304, timezone: 'America/Toronto', country: 'Canada', admin1: 'Ontario' },
    { id: 1880252, name: 'Singapore', latitude: 1.28967, longitude: 103.85007, timezone: 'Asia/Singapore', country: 'Singapore' },
  ] }) })
  assert.deepEqual(await module.search('places', 'Lond'), [
    london,
    { value: '42.98,-81.23', label: 'London', detail: 'Ontario, Canada' },
    { value: '1.29,103.85', label: 'Singapore' },
  ])
  const { url } = module.requests[0]!
  assert.equal(url.origin + url.pathname, 'https://geocoding-api.open-meteo.com/v1/search')
  assert.equal(url.searchParams.get('name'), 'Lond')
})

test('lists one result for each spot', async () => {
  await using module = await startModule({ household, now, respond: () => Response.json({ results: [
    { name: 'London', latitude: 51.50853, longitude: -0.12574, country: 'United Kingdom', admin1: 'England' },
    { name: 'City of Westminster', latitude: 51.5085, longitude: -0.1257, country: 'United Kingdom', admin1: 'England' },
  ] }) })
  assert.deepEqual((await module.search('places', 'London')).map(({ label }) => label), ['London'])
})

test('finds nothing for a name too short or unknown', async () => {
  await using module = await startModule({ household, now, respond: () => Response.json({ generationtime_ms: 0.4 }) })
  assert.deepEqual(await module.search('places', ' L '), [])
  assert.equal(module.requests.length, 0)
  assert.deepEqual(await module.search('places', 'Qwxyz'), [])
})

test('says so when the city search is down', async () => {
  await using module = await startModule({ household, now, respond: () => new Response('', { status: 503 }) })
  await assert.rejects(module.search('places', 'London'), /answered 503/)
})

test('offers each other place after home, in the Owner’s order', async () => {
  await using module = await startModule({ household, now, settings: { places: [tokyo, london] }, respond: () => answer() })
  const resources = await module.catalog()
  assert.deepEqual(resources.map(({ key, label }) => [key, label]), [['home', 'Home'], ['35.69,139.69', 'Tokyo'], ['51.51,-0.13', 'London']])
  assert.deepEqual(resources.map(({ order }) => order), [0, 1, 2])
})

test('reports a place under its own name, days and time zone', async () => {
  await using module = await startModule({ household, now, settings: { places: [london] }, respond: ({ url }) =>
    url.searchParams.get('timezone') === 'auto'
      ? answer(forecast => {
        Object.assign(forecast, { utc_offset_seconds: 0, timezone: 'Europe/London' })
        forecast.current.temperature_2m = 7
      }) : answer() })
  await module.catalog()
  const [home, away] = (await module.refresh()).map(({ key, value }): Record<string, any> => ({ ...value as object, key }))
  assert.deepEqual([home!.key, home!.location, home!.temperature, home!.timeZone], ['home', 'Home', 31.2, undefined])
  assert.deepEqual([away!.key, away!.location, away!.temperature, away!.timeZone], ['51.51,-0.13', 'London', 7, 'Europe/London'])
  assert.equal(away!.daily[0].time, '2026-12-22T12:00:00.000Z')
  const { url } = module.requests.find(request => request.url.searchParams.get('timezone') === 'auto')!
  assert.deepEqual([url.searchParams.get('latitude'), url.searchParams.get('longitude')], ['51.51', '-0.13'])
})

test('one place failing keeps the others', async () => {
  await using module = await startModule({ household, now, settings: { places: [london, tokyo] }, respond: ({ url }) =>
    url.searchParams.get('latitude') === '51.51' ? new Response('', { status: 503 }) : answer() })
  await module.catalog()
  assert.deepEqual((await module.refresh()).map(({ key }) => key), ['home', '35.69,139.69'])
  assert.ok(module.logs.some(({ message }) => /London.*503/.test(message)))
})

test('other places work before the household has a location', async () => {
  await using module = await startModule({ now, settings: { places: [london] }, respond: () => answer() })
  await module.catalog()
  assert.deepEqual((await module.refresh()).map(({ key }) => key), ['51.51,-0.13'])
})

test('reads home and ten places in one go', async () => {
  const places = Array.from({ length: 10 }, (_, index) => ({ value: `${index}.5,10.25`, label: `Place ${index}` }))
  await using module = await startModule({ household, now, settings: { places }, respond: () => answer() })
  await module.catalog()
  assert.equal((await module.refresh()).length, 11)
})
