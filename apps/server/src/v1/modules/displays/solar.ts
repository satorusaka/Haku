import type { V1AppearanceSchedule } from '@haku/contracts'

// Sunrise and sunset for Automatic appearance and night dimming (ADR-027), calculated on the server.
// The sunrise equation with the standard −0.833° altitude for refraction and the solar disc; good to a minute or two.

const rad = Math.PI / 180
const dayMs = 86_400_000
const unixEpochJulian = 2_440_587.5
const j2000 = 2_451_545

type SunTimes = { sunrise: Date | null; sunset: Date | null; allDay: 'light' | 'dark' | null }

/** Sunrise and sunset for the calendar date (year, month 1–12, day) at a place. */
export function sunTimes(year: number, month: number, day: number, latitude: number, longitude: number): SunTimes {
  const noonJulian = unixEpochJulian + Date.UTC(year, month - 1, day, 12) / dayMs
  const meanSolarTime = noonJulian - j2000 + 0.0008 - longitude / 360
  const anomaly = mod(357.5291 + 0.98560028 * meanSolarTime, 360) * rad
  const centre = 1.9148 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly) + 0.0003 * Math.sin(3 * anomaly)
  const eclipticLongitude = mod(anomaly / rad + centre + 180 + 102.9372, 360) * rad
  const transit = j2000 + meanSolarTime + 0.0053 * Math.sin(anomaly) - 0.0069 * Math.sin(2 * eclipticLongitude)
  const declination = Math.asin(Math.sin(eclipticLongitude) * Math.sin(23.4397 * rad))
  const phi = latitude * rad
  const cosHourAngle = (Math.sin(-0.833 * rad) - Math.sin(phi) * Math.sin(declination)) / (Math.cos(phi) * Math.cos(declination))
  if (cosHourAngle < -1) return { sunrise: null, sunset: null, allDay: 'light' }
  if (cosHourAngle > 1) return { sunrise: null, sunset: null, allDay: 'dark' }
  const hourAngle = Math.acos(cosHourAngle) / rad / 360
  const toDate = (julian: number) => new Date(Math.round((julian - unixEpochJulian) * dayMs))
  return { sunrise: toDate(transit - hourAngle), sunset: toDate(transit + hourAngle), allDay: null }
}

/** The calendar date at an instant in a time zone. */
export function zonedDate(at: Date, timeZone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(at).map(part => [part.type, part.value]))
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day) }
}

/** The instant of a wall-clock time (HH:MM) on a date in a time zone, resolving DST gaps forwards. */
export function zonedTime(year: number, month: number, day: number, clock: string, timeZone: string) {
  const [hour, minute] = clock.split(':').map(Number)
  const wall = Date.UTC(year, month - 1, day, hour, minute)
  let guess = wall - offsetMs(new Date(wall), timeZone)
  guess = wall - offsetMs(new Date(guess), timeZone)
  return new Date(guess)
}

function offsetMs(at: Date, timeZone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(at).map(part => [part.type, part.value]))
  const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second))
  return asUtc - Math.floor(at.getTime() / 1000) * 1000
}

export type ScheduleSource =
  | { kind: 'location'; latitude: number; longitude: number; timeZone: string }
  | { kind: 'custom'; lightAt: string; darkAt: string; timeZone: string }

/** The appearance schedule for `days` local days starting with today in the time zone. */
export function appearanceSchedule(source: ScheduleSource, now: Date, days = 7): V1AppearanceSchedule {
  const today = zonedDate(now, source.timeZone)
  const result: V1AppearanceSchedule['days'] = []
  for (let index = 0; index < days; index++) {
    const date = new Date(Date.UTC(today.year, today.month - 1, today.day + index))
    const [year, month, day] = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()]
    const iso = date.toISOString().slice(0, 10)
    if (source.kind === 'custom') {
      result.push({
        date: iso, allDay: null,
        lightAt: zonedTime(year, month, day, source.lightAt, source.timeZone).toISOString(),
        darkAt: zonedTime(year, month, day, source.darkAt, source.timeZone).toISOString(),
      })
    } else {
      const sun = sunTimes(year, month, day, source.latitude, source.longitude)
      result.push({ date: iso, allDay: sun.allDay, lightAt: sun.sunrise?.toISOString() ?? null, darkAt: sun.sunset?.toISOString() ?? null })
    }
  }
  return { source: source.kind, timeZone: source.timeZone, days: result }
}

function mod(value: number, by: number) {
  return ((value % by) + by) % by
}

/**
 * The host `$sun` scope for widgets and complications (doc 29): the next sunrise and sunset after `now` at the household
 * location, as instants. A value is null when the sun doesn't rise or set in the next three local days (polar day or night).
 * `rising` and `setting` are today's (HAK-302), kept after they pass, so a dial can place the whole day; the renderer
 * derives daylight and the countdown from these and the clock. Send it again after local midnight.
 */
export function nextSun(latitude: number, longitude: number, timeZone: string, now: Date) {
  const today = zonedDate(now, timeZone)
  const local = sunTimes(today.year, today.month, today.day, latitude, longitude)
  // The solar day is computed around UTC noon, so check each time still falls on today's local date.
  const onToday = (at: Date | null) => {
    if (!at) return null
    const date = zonedDate(at, timeZone)
    return date.year === today.year && date.month === today.month && date.day === today.day ? at.toISOString() : null
  }
  const rising = onToday(local.sunrise)
  const setting = onToday(local.sunset)
  let nextRising: string | null = null
  let nextSetting: string | null = null
  // Three local days cover "later today", tomorrow and a sunrise just after midnight UTC.
  for (let index = 0; index < 3 && (!nextRising || !nextSetting); index++) {
    const date = new Date(Date.UTC(today.year, today.month - 1, today.day + index))
    const sun = sunTimes(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), latitude, longitude)
    if (!nextRising && sun.sunrise && sun.sunrise > now) nextRising = sun.sunrise.toISOString()
    if (!nextSetting && sun.sunset && sun.sunset > now) nextSetting = sun.sunset.toISOString()
  }
  return { nextRising, nextSetting, rising, setting }
}

/**
 * The household's sun table for displays (HAK-322): each local day from today, with that day's sunrise and sunset, or
 * null where the sun doesn't rise or set that day. Displays derive `$sun` from it at their own clock (`sunAt`).
 */
export function sunTable(latitude: number, longitude: number, timeZone: string, now: Date, days = 7) {
  const today = zonedDate(now, timeZone)
  const label = (date: { year: number; month: number; day: number }) =>
    `${date.year}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`
  return Array.from({ length: days }, (_, index) => {
    const local = new Date(Date.UTC(today.year, today.month - 1, today.day + index))
    const date = label({ year: local.getUTCFullYear(), month: local.getUTCMonth() + 1, day: local.getUTCDate() })
    // The solar day is computed around UTC noon, so a local day's sunrise or sunset can come from the UTC day either side.
    const found = { rising: null as string | null, setting: null as string | null }
    for (const offset of [-1, 0, 1]) {
      const utc = new Date(local.getTime() + offset * dayMs)
      const sun = sunTimes(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate(), latitude, longitude)
      if (!found.rising && sun.sunrise && label(zonedDate(sun.sunrise, timeZone)) === date) found.rising = sun.sunrise.toISOString()
      if (!found.setting && sun.sunset && label(zonedDate(sun.sunset, timeZone)) === date) found.setting = sun.sunset.toISOString()
    }
    return { date, ...found }
  })
}
