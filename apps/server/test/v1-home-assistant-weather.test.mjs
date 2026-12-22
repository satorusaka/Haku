import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { v2ReportValidator, v2StandardCapabilities } from '@haku/contracts'
import { extension, connectHomeAssistant } from '../test-support/connect-home-assistant.mjs'
import { weatherReport } from '../src/v1/modules/integrations/providers/home-assistant/session.ts'
import { fakeHomeAssistant } from '../test-support/fake-ha-v1.mjs'

const address = Object.values(networkInterfaces()).flat().find(item =>
  item?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address))?.address

async function waitFor(predicate) {
  for (let attempt = 0; attempt < 300; attempt++) {
    const result = predicate()
    if (result) return result
    await sleep(10)
  }
  assert.fail('Expected adapter update was not received.')
}

const validWeather = v2ReportValidator(v2StandardCapabilities['weather.forecast.v1'])
const home = (state, attributes = {}) => ({
  entity_id: 'weather.home', state, last_updated: '2026-12-01T09:00:00.000000+00:00',
  attributes: { friendly_name: 'Singapore', temperature: 25.4, temperature_unit: '°C', humidity: 78.4, ...attributes },
})
const forecasts = forecast => ({ response: { 'weather.home': { forecast } } })
const now = Date.parse('2026-12-01T00:30:00Z') // 08:30 in Singapore

test('a Home Assistant weather entity maps to weather.forecast.v1 with today\'s high and low and the hours ahead', () => {
  const hourly = forecasts([
    { datetime: '2026-11-30T23:00:00+00:00', condition: 'sunny', temperature: 24 }, // over
    { datetime: '2026-12-01T01:00:00+00:00', condition: 'rainy', temperature: 26, precipitation_probability: 60 },
    { datetime: '2026-12-01T00:00:00+00:00', condition: 'partlycloudy', temperature: 25.5 }, // the hour now
    ...Array.from({ length: 14 }, (_, hour) => ({ datetime: new Date(Date.parse('2026-12-01T02:00:00Z') + hour * 3600000).toISOString(), condition: 'windy-variant', temperature: 27 })),
  ])
  const daily = forecasts([
    { datetime: '2026-11-30T16:00:00+00:00', condition: 'rainy', temperature: 32, templow: 25 }, // 1 Dec in Singapore
    { datetime: '2026-12-01T16:00:00+00:00', condition: 'sunny', temperature: 33, templow: 26 },
  ])
  const report = weatherReport(home('rainy'), hourly, daily, '°C', 'Asia/Singapore', now, 'Singapore')
  assert.equal(report.location, 'Singapore')
  assert.equal(report.condition, 'rainy')
  assert.equal(report.temperature, 25.4)
  assert.equal(report.humidity, 78)
  assert.deepEqual([report.high, report.low], [32, 25])
  assert.equal(report.rainAt, null, 'it is raining now')
  assert.equal(report.hourly.length, 12)
  assert.deepEqual(report.hourly.slice(0, 3).map(hour => [hour.time, hour.condition, hour.temperature, hour.precipitation]), [
    ['2026-12-01T00:00:00.000Z', 'partly-cloudy', 25.5, null],
    ['2026-12-01T01:00:00.000Z', 'rainy', 26, 60],
    ['2026-12-01T02:00:00.000Z', 'windy', 27, null],
  ])
  assert.ok(validWeather.safeParse(report).success, JSON.stringify(validWeather.safeParse(report).error?.issues))
})

test('feels-like, wind and the UV index come from the weather entity (HAK-457)', () => {
  const report = weatherReport(home('sunny', { apparent_temperature: 31.24, wind_speed: 12.3, wind_speed_unit: 'km/h', wind_bearing: 50, uv_index: 7 }),
    forecasts([]), forecasts([]), '°C', 'Asia/Singapore', now)
  assert.deepEqual([report.feelsLike, report.windSpeed, report.windUnit, report.windBearing, report.windDirection, report.uvIndex],
    [31.24, 12.3, 'km/h', 50, 'NE', 7])
  assert.ok(validWeather.safeParse(report).success, JSON.stringify(validWeather.safeParse(report).error?.issues))
  // A bearing HA names as a compass word, knots, and readings it doesn't send.
  const named = weatherReport(home('sunny', { wind_bearing: 'SSW', wind_speed: 8, wind_speed_unit: 'kt' }), forecasts([]), forecasts([]), '°C', 'Asia/Singapore', now)
  assert.deepEqual([named.windBearing, named.windDirection, named.windUnit, named.feelsLike, named.uvIndex], [202.5, 'SW', 'kn', null, null])
  assert.ok(validWeather.safeParse(named).success)
})

test('the daily forecast is today and the days after, one a day, each timed at midday where the household is', () => {
  const daily = forecasts([
    { datetime: '2026-11-29T16:00:00+00:00', condition: 'sunny', temperature: 30, templow: 24 }, // 30 Nov in Singapore: over
    { datetime: '2026-12-01T16:00:00+00:00', condition: 'partlycloudy', temperature: 33, templow: 26, precipitation_probability: 20.4 },
    { datetime: '2026-11-30T16:00:00+00:00', condition: 'rainy', temperature: 32, templow: 25, precipitation_probability: 80 },
    { datetime: '2026-12-01T04:00:00+00:00', condition: 'sunny', temperature: 40, templow: 30 }, // a second entry for 1 Dec
    ...Array.from({ length: 12 }, (_, index) => ({
      datetime: new Date(Date.parse('2026-12-02T16:00:00Z') + index * 86400000).toISOString(), condition: 'cloudy', temperature: 31, templow: 25,
    })),
  ])
  const report = weatherReport(home('rainy'), null, daily, '°C', 'Asia/Singapore', now)
  // Today and up to 9 days after, so the 8-day lists fill without Today.
  assert.equal(report.daily.length, 10)
  assert.equal(report.daily.at(-1).time, '2026-12-10T04:00:00.000Z')
  assert.deepEqual(report.daily.slice(0, 3), [
    { time: '2026-12-01T04:00:00.000Z', condition: 'rainy', high: 32, low: 25, precipitation: 80 },
    { time: '2026-12-02T04:00:00.000Z', condition: 'partly-cloudy', high: 33, low: 26, precipitation: 20 },
    { time: '2026-12-03T04:00:00.000Z', condition: 'cloudy', high: 31, low: 25, precipitation: null },
  ])
  assert.ok(validWeather.safeParse(report).success)
})

test('rainAt is the first hour ahead when rain is likely', () => {
  const hourly = forecasts([
    { datetime: '2026-12-01T00:00:00+00:00', condition: 'rainy', temperature: 25 }, // the hour now, already started
    { datetime: '2026-12-01T01:00:00+00:00', condition: 'cloudy', temperature: 25, precipitation_probability: 30 },
    { datetime: '2026-12-01T02:00:00+00:00', condition: 'cloudy', temperature: 25, precipitation_probability: 55 },
    { datetime: '2026-12-01T03:00:00+00:00', condition: 'pouring', temperature: 24 },
  ])
  assert.equal(weatherReport(home('cloudy'), hourly, null, '°C', 'UTC', now).rainAt, '2026-12-01T02:00:00.000Z')
  const dry = forecasts([{ datetime: '2026-12-01T01:00:00+00:00', condition: 'sunny', temperature: 25, precipitation_probability: 10 }])
  assert.equal(weatherReport(home('sunny'), dry, null, '°C', 'UTC', now).rainAt, null)
})

test('a weather entity without forecasts still reports the weather now', () => {
  const report = weatherReport(home('exceptional-new', { temperature_unit: 'K' }), null, { error: true }, '°F', 'UTC', now)
  assert.deepEqual(report, { location: null, condition: null, temperature: 25.4, unit: '°F', high: null, low: null, humidity: 78, feelsLike: null, windSpeed: null, windUnit: null, windBearing: null, windDirection: null, uvIndex: null, hourly: [], daily: [], rainAt: null })
  assert.ok(validWeather.safeParse(report).success)
})

test('Home Assistant serves weather entities with forecasts from weather.get_forecasts', { skip: !address, timeout: 12000 }, async t => {
  const fixture = await fakeHomeAssistant(t, address)
  const weatherId = randomUUID().replaceAll('-', '')
  fixture.locationName = 'Tiong Bahru'
  fixture.states = [...fixture.states, home('sunny')]
  fixture.registry = [...fixture.registry, { id: weatherId, entity_id: 'weather.home', disabled_by: null }]
  const ahead = Date.now() + 3600_000
  fixture.serviceReply = call => {
    if (call.domain !== 'weather' || call.service !== 'get_forecasts') return { success: true, result: {} }
    if (call.service_data.type === 'daily') return { success: false, error: { code: 'home_assistant_error' } }
    return { success: true, result: { context: {}, response: { 'weather.home': { forecast: [{ datetime: new Date(ahead).toISOString(), condition: 'pouring', temperature: 24 }] } } } }
  }
  const updates = []
  const session = await connectHomeAssistant({ endpoint: fixture.origin, credential: fixture.credential, generation: randomUUID() },
    async update => { updates.push(update) })
  t.after(() => session.close())
  await waitFor(() => updates.some(update => update.type === 'baseline.end'))
  const catalog = updates.find(update => update.type === 'catalog.complete').resources
  assert.deepEqual(catalog.find(resource => resource.label === 'Singapore').capabilities, ['weather.forecast.v1'])
  const baseline = updates.filter(update => update.type === 'observations' && update.baseline).flatMap(update => update.observations)
  const reported = baseline.find(item => item.key === weatherId)
  assert.equal(reported.availability, 'ready')
  assert.equal(reported.value.condition, 'sunny')
  assert.equal(reported.value.location, 'Tiong Bahru', "the household's location name in Home Assistant")
  if (!extension) assert.equal(updates.find(update => update.type === 'ready').providerName, 'Tiong Bahru', 'a new connection can be named after it')
  assert.deepEqual(reported.value.hourly.map(hour => hour.condition), ['pouring'])
  assert.equal(reported.value.high, null, 'a daily forecast the integration does not offer is left out')
  assert.deepEqual(fixture.serviceCalls.filter(call => call.domain === 'weather').map(call => [call.service, call.service_data.type, call.return_response]).sort(),
    [['get_forecasts', 'daily', true], ['get_forecasts', 'hourly', true]])

  // A new state fetches the forecast again and reports the new condition.
  fixture.stateChange('weather.home', { ...home('rainy'), last_updated: '2026-12-01T09:30:00.000000+00:00' }, home('sunny'))
  await waitFor(() => updates.some(update => update.type === 'observations' && update.observations.some(item => item.key === weatherId && item.value?.condition === 'rainy')))
})
