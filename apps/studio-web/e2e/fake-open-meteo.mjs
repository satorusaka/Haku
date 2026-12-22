// Stands in for Open-Meteo in a rehearsal: 28° and partly cloudy at the household's location, with rain in a few hours.
const hourMs = 3_600_000
const local = (time, timeZone) => new Date(time).toLocaleString('sv-SE', { timeZone }).replace(' ', 'T').slice(0, 16)
const list = (length, item) => Array.from({ length }, (_, index) => item(index))

export const fakeOpenMeteo = {
  // Any public address passes Haku's checks; nothing is sent to it.
  resolve: async () => ['8.8.8.8'],
  async respond({ url }) {
    const asked = new URL(url)
    // Home Assistant's fixture is really there, on this machine's private address.
    if (/^[\d.]+$/.test(asked.hostname)) return undefined
    if (asked.hostname !== 'api.open-meteo.com') throw new Error('Not in this rehearsal.')
    const zone = asked.searchParams.get('timezone')
    const now = Date.now(), top = Math.floor(now / hourMs) * hourMs
    const minute = Math.floor(now / 60_000) * 60_000
    const hours = list(14, index => top + index * hourMs)
    const isDay = time => { const hour = Number(local(time, zone).slice(11, 13)); return Number(hour >= 7 && hour < 19) }
    const body = {
      timezone: zone, utc_offset_seconds: (Date.parse(local(minute, zone) + ':00Z') - minute) / 1000,
      current: { temperature_2m: 28.2, relative_humidity_2m: 74, apparent_temperature: 31, is_day: isDay(now), weather_code: 2, wind_speed_10m: 11, wind_direction_10m: 200, uv_index: 4 },
      hourly: {
        time: hours.map(time => local(time, zone)), is_day: hours.map(isDay), weather_code: list(14, index => [2, 2, 3, 3, 95, 82, 61, 3][index % 8]),
        temperature_2m: list(14, index => [28, 29, 30, 31, 30, 27, 26, 26][index % 8]), precipitation_probability: list(14, index => [0, 10, 20, 30, 70, 90, 60, 30][index % 8]),
      },
      daily: {
        time: list(10, index => local(now + index * 24 * hourMs, zone).slice(0, 10)), weather_code: list(10, index => [2, 61, 2, 0, 3, 61][index % 6]),
        temperature_2m_max: list(10, index => 30 + index % 4), temperature_2m_min: list(10, index => 24 + index % 3), precipitation_probability_max: list(10, index => [30, 70, 30, 10, 40, 60][index % 6]),
      },
    }
    return { status: 200, headers: { 'content-type': 'application/json' }, body: Buffer.from(JSON.stringify(body)) }
  },
}
