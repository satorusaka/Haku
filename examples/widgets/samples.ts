// Made-up sample data for the example widgets' previews (doc 30). Every preview here shows the same moment, 10:09:30 on
// Saturday 12 December 2026 in Singapore, so clocks, charts and calendars agree. The development lab serves the same
// history and calendar data as simulated devices, so a bound widget and its catalog preview look alike.
// Nothing here is real household data.

/** The moment every example preview shows: local time and zone, and the same instant in UTC. */
export const moment = { at: '2026-12-12T10:09:30', zone: 'Asia/Singapore' } as const
export const clock = '2026-12-12T02:09:30Z'

type Report = Record<string, unknown>
const minute = 60_000
const iso = (time: number) => new Date(time).toISOString().replace('.000Z', 'Z')

function history(kind: string, metric: string, unit: string, at: string, hours: number, fields: (start: number, end: number) => Report): Report {
  const end = Date.parse(at)
  const window = { start: iso(end - hours * 60 * minute), end: iso(end) }
  return {
    kind, metric, unit, zone: moment.zone, window, asOf: iso(end),
    generatedAt: iso(end + 1000), freshUntil: iso(end + 5 * minute), revision: 'r1', ...fields(Date.parse(window.start), end),
  }
}

// A night that cools to 20.4 at sample 20, warms to 24.1 at sample 52 and eases to 22.8, with a little sensor jitter that
// never passes the extremes.
const knots = [[0, 22.2], [20, 20.4], [52, 24.1], [71, 22.8]] as const
function indoorCurve(i: number) {
  const k = knots.findIndex(([at]) => at >= i)
  if (knots[k]![0] === i) return knots[k]![1]
  const [[a, va], [b, vb]] = [knots[k - 1]!, knots[k]!]
  const eased = va + (vb - va) * (1 - Math.cos(Math.PI * (i - a) / (b - a))) / 2
  return Math.round(Math.min(24.0, Math.max(20.5, eased + 0.12 * Math.sin(i * 1.7))) * 10) / 10
}

/** Indoor temperature, 6 hours every 5 minutes, with a 40-minute outage. Latest 22.8, extrema 20.4 and 24.1 (doc 17). */
export function indoor(at = clock): Report {
  return history('sample', 'indoor', '°C', at, 6, (start, end) => {
    const outage = [start + 150 * minute, start + 190 * minute] as const
    const samples: { at: string; value: number | null }[] = []
    for (let t = start; t < end; t += 5 * minute) {
      if (t > outage[0] && t < outage[1]) continue
      const i = (t - start) / (5 * minute)
      samples.push({ at: iso(t), value: t === outage[0] ? null : indoorCurve(i) })
    }
    samples.at(-1)!.value = 22.8
    return {
      resolution: 'raw', maxItems: 72, samples,
      coverage: [{ start: iso(start), end: iso(outage[0]) }, { start: iso(outage[1]), end: iso(end) }],
      gaps: [{ start: iso(outage[0]), end: iso(outage[1]), reason: 'outage' }],
    }
  })
}

/** Outdoor temperature every 10 minutes, but nothing for the last hour: that hour is an unknown gap, not a line to now. */
export function outdoor(at = clock): Report {
  return history('sample', 'outdoor', '°C', at, 6, (start, end) => {
    const through = end - 60 * minute
    const samples = []
    for (let t = start; t < through; t += 10 * minute) {
      const i = (t - start) / (10 * minute)
      samples.push({ at: iso(t), value: Math.round((27.5 + 2.2 * Math.sin(i / 6 + 1)) * 10) / 10 })
    }
    return { resolution: 'raw', maxItems: 40, samples, coverage: [{ start: iso(start), end: iso(through) }], gaps: [] }
  })
}

/**
 * Hourly energy for 24 hours. Edges sit on whole hours; the first and current buckets are clipped and the current one is
 * partial. One bucket spans a meter reset without a final reading, so its delta is unknown.
 */
export function energy(at = clock): Report {
  return history('delta', 'energy', 'kWh', at, 24, (start, end) => {
    const hour = 60 * minute
    const edges = [start]
    for (let t = Math.ceil(start / hour) * hour; t < end; t += hour) if (t > start) edges.push(t)
    edges.push(end)
    const profile = [0.3, 0.2, 0.2, 0.2, 0.3, 0.6, 1.1, 0.9, 0.7, 0.6, 0.6, 0.8, 1.0, 0.7, 0.6, 0.6, 0.8, 1.3, 1.6, 1.4, 1.1, 0.8, 0.5, 0.4, 0.3]
    const reset = 9
    const buckets = edges.slice(0, -1).map((from, i) => ({
      start: iso(from), end: iso(edges[i + 1]!),
      delta: i === reset ? null : Math.round(profile[i % profile.length]! * (edges[i + 1]! - from) / hour * 100) / 100,
      partial: i === edges.length - 2 || i === 0, reset: i === reset,
    }))
    buckets[0]!.partial = false // The window clips it; the bucket itself was fully observed.
    const resetSpan = { start: buckets[reset]!.start, end: buckets[reset]!.end }
    return {
      resolution: 'hour', maxItems: 26, buckets,
      coverage: [{ start: iso(start), end: resetSpan.start }, { start: resetSpan.end, end: iso(end) }],
      gaps: [{ ...resetSpan, reason: 'reset' }],
    }
  })
}

/**
 * Energy so far today, hour by hour (HAK-484): the household's local day from midnight, the current hour partial and the
 * rest of the day still to come. 11.0 kWh by 10:09.
 */
export function energyToday(at = clock): Report {
  const end = Date.parse(at), hour = 60 * minute
  const start = Date.parse(at.slice(0, 10) + 'T16:00:00Z') - (Date.parse(at) < Date.parse(at.slice(0, 10) + 'T16:00:00Z') ? 24 * hour : 0)
  const profile = [0.62, 0.55, 0.5, 0.48, 0.52, 0.71, 1.18, 2.05, 2.36, 1.92, 0.74]
  const buckets = []
  for (let t = start, i = 0; t < end; t += hour, i++) {
    const to = Math.min(t + hour, end)
    buckets.push({ start: iso(t), end: iso(t + hour), delta: Math.round(profile[i % profile.length]! * (to - t) / hour * 1000) / 1000, partial: to < t + hour, reset: false })
  }
  const window = { start: iso(start), end: iso(start + 24 * hour) }
  return {
    kind: 'delta', metric: 'energy', unit: 'kWh', zone: moment.zone, window, asOf: iso(end), generatedAt: iso(end + 1000),
    freshUntil: iso(end + 5 * minute), revision: 'r1', resolution: 'hour', maxItems: 25, buckets,
    coverage: [{ start: iso(start), end: iso(end) }], gaps: [],
    // Yesterday up to the same time (HAK-485), as the host adds it for an input that compares: 12.0 kWh, so today is 8% lower.
    previous: { window: { start: iso(start - 24 * hour), end: iso(start) }, latest: null, min: null, max: null, total: 12 },
  }
}

/** A bedroom's low and high for each of the last seven days (HAK-484), as day envelopes; today so far is the last. */
export function bedroomWeek(at = clock): Report {
  const ranges = [[20.6, 26.1], [21.2, 26.8], [19.4, 25.2], [20.1, 25.9], [21.8, 27.4], [20.9, 26.6], [19.8, 24.1]]
  return history('envelope', 'bedroom', '°C', at, 168, (start, end) => {
    const day = 24 * 60 * minute
    const buckets = ranges.map(([low, high], i) => {
      const from = start + i * day, to = Math.min(from + day, end)
      const point = (offset: number, value: number) => ({ at: iso(from + Math.min(offset, to - from - minute)), value })
      return { start: iso(from), end: iso(from + day), first: point(0, low! + 1.2), min: point(5 * 60 * minute, low!),
        max: point(14 * 60 * minute, high!), last: point(23 * 60 * minute, i === ranges.length - 1 ? 24.1 : low! + 2), count: 288 }
    })
    return { resolution: 'day', maxItems: 7, buckets, coverage: [{ start: iso(start), end: iso(end) }], gaps: [] }
  })
}

/** A door for 6 hours: open carried in, one unknown hour, one confirmed opening that is still open. */
export function door(at = clock): Report {
  return history('state', 'door', 'state', at, 6, (start, end) => {
    const t = (minutes: number) => iso(start + minutes * minute)
    return {
      resolution: 'raw', maxItems: 12,
      intervals: [
        { start: t(0), end: t(4), state: 'open', carryIn: true },
        { start: t(4), end: t(120), state: 'closed', carryIn: false },
        { start: t(120), end: t(180), state: 'unknown', carryIn: false },
        { start: t(180), end: t(200), state: 'closed', carryIn: false },
        { start: t(200), end: t(212), state: 'open', carryIn: false },
        { start: t(212), end: t(330), state: 'closed', carryIn: false },
        { start: t(330), end: null, state: 'open', carryIn: false },
      ],
      coverage: [{ start: t(0), end: t(120) }, { start: t(180), end: iso(end) }],
      gaps: [{ start: t(120), end: t(180), reason: 'unknown' }],
    }
  })
}

/** 53 Sunday-first weeks ending with the clock's day. Quiet weekends, busier midweeks, zeros kept. */
export function contributions(at = clock): Report {
  const today = Date.parse(at.slice(0, 10) + 'T00:00:00Z')
  const day = 86_400_000
  const first = today - (new Date(today).getUTCDay() + 52 * 7) * day
  const days = []
  for (let t = first, i = 0; t <= today; t += day, i++) {
    const weekday = new Date(t).getUTCDay()
    const wave = Math.sin(i / 23) + Math.sin(i * 0.61) * 0.8 + (weekday === 0 || weekday === 6 ? -1.4 : 0.6)
    days.push({ date: new Date(t).toISOString().slice(0, 10), weekIndex: Math.floor(i / 7), weekday, count: Math.max(0, Math.round(wave * 5)) })
  }
  return { days }
}

// Calendar: made-up events that follow the day pattern and title lengths of the Calendar Round 3 board.
// Each calendar has its own colour, as the Owner sets it in Studio (HAK-371): Home amber, Family blue, Work red, holidays
// green, Friends purple. The host gives every event its calendar's colour.
export const calendars = [{ name: 'Home', color: 'amber' }, { name: 'Family', color: 'blue' }, { name: 'Work', color: 'red' },
  { name: 'Public holidays', holiday: true, color: 'green' }, { name: 'Friends', color: 'purple' }]
/** The range every calendar sample spans: each month view a widget can show from the preview moment, and either side. */
export const wide = { start: '2026-10-25', end: '2027-03-14' }
const timed = (id: number, title: string, date: string, start: string, end: string, calendarIndex: number, location: string | null = null) =>
  ({ id: `e${id}`, title, start: `${date}T${start}:00+08:00`, end: `${date}T${end}:00+08:00`, allDay: false, location, calendarIndex })
const allDay = (id: number, title: string, start: string, end: string, calendarIndex: number) =>
  ({ id: `e${id}`, title, start, end, allDay: true, location: null, calendarIndex })

/** The Round 3 events, with IDs e1–e22. */
export const round3 = [
  timed(1, 'Company dinner', '2026-12-03', '19:00', '22:00', 2),
  timed(2, 'Brunch', '2026-12-06', '10:30', '12:00', 4),
  timed(3, 'Ops 1', '2026-12-07', '08:00', '17:00', 2),
  timed(4, 'Standup', '2026-12-07', '10:00', '10:15', 1),
  allDay(5, 'Field Course A', '2026-12-08', '2026-12-12', 1),
  timed(6, 'Dentist', '2026-12-09', '15:00', '16:00', 4),
  timed(7, 'Gym', '2026-12-10', '07:00', '08:00', 0),
  timed(8, 'Dinner', '2026-12-10', '19:30', '21:00', 2),
  timed(9, 'Haircut', '2026-12-12', '08:00', '09:00', 0),
  timed(10, 'New Event', '2026-12-13', '09:00', '10:00', 0),
  timed(11, 'New Event 1', '2026-12-13', '09:00', '23:59', 0),
  timed(12, 'Standup', '2026-12-14', '10:00', '10:15', 1),
  timed(13, 'Appointment for Mei Lin Ko', '2026-12-22', '09:00', '09:30', 1, 'Riverside Eye Specialist Clinic - Block B Lvl 3'),
  timed(14, 'Ops 2', '2026-12-23', '12:00', '13:00', 2),
  allDay(15, 'Christmas Day', '2026-12-25', '2026-12-26', 3),
  allDay(16, "Auntie's 61st Birthday", '2026-12-25', '2026-12-26', 1),
  timed(17, 'Badminton', '2026-12-28', '19:00', '21:00', 2, 'Kallang Sports Hall 2'),
  allDay(18, "New Year's Day", '2027-01-01', '2027-01-02', 3),
  timed(19, 'Swim', '2027-01-05', '07:00', '08:00', 0),
  timed(20, 'Planning', '2027-01-12', '14:00', '15:00', 2),
  allDay(21, 'Course B', '2027-01-14', '2027-01-15', 1),
  timed(22, 'Book club', '2027-01-20', '20:00', '21:30', 0),
]

/** A full preview day and the two after it, for the pages about today. */
export const fullDay = [
  timed(1, 'Haircut', '2026-12-12', '08:00', '09:00', 0),
  timed(2, 'Piano lesson', '2026-12-12', '09:30', '10:30', 1, 'Music room'),
  timed(3, 'Lunch with Mei Lin', '2026-12-12', '12:30', '14:00', 4, 'Tiong Bahru Bakery'),
  timed(4, 'Dentist', '2026-12-12', '15:00', '15:45', 0, 'Level 3'),
  timed(5, 'Swim class', '2026-12-12', '17:00', '18:00', 1, 'Katong Pool'),
  timed(6, 'Grocery delivery', '2026-12-12', '18:30', '19:30', 0),
  timed(7, "Dinner at Grandma's", '2026-12-12', '19:00', '21:00', 1, 'Bedok'),
  timed(8, 'Farmers market', '2026-12-13', '09:00', '10:30', 0, 'Loewen Road'),
  timed(9, 'Badminton', '2026-12-13', '16:00', '18:00', 4, 'Kallang Sports Hall 2'),
  timed(10, 'Standup', '2026-12-14', '10:00', '10:15', 2),
  timed(11, 'Quarterly planning', '2026-12-14', '14:00', '15:30', 2, 'Meeting room 4'),
]

/** A calendar.range.v1 report over the wide range, with the Round 3 events unless given others. */
export function calendarRange(events: Report[] = round3, maxItems = 80): Report {
  return { zone: moment.zone, range: wide, coverage: [wide], truncated: false, maxItems, asOf: clock, calendars, events }
}

/** Four deadlines on consecutive days from the preview's day, as calendar.events.v1 items. */
export const tasks = ['Submit invoices', 'Send proposal', 'Review translations', 'Collect supplies'].map((title, i) => ({
  title, start: `2026-12-${12 + i}T${11 + i}:00:00+08:00`, end: `2026-12-${12 + i}T${12 + i}:00:00+08:00`,
  calendarIndex: i % 2, location: i % 2 ? 'Orchard' : 'Meeting room', calendar: i % 2 ? 'Personal' : 'Team', allDay: false,
}))

// weather.forecast.v1 at the preview moment (10:09 local): a warm morning with afternoon storms, as Singapore often has.
// Ten days, so the largest daily layouts (eight days) draw full (HAK-364).
// The dev fixtures draw from it too.
const hourAt = (hours: number) => new Date(Date.parse('2026-12-12T03:00:00Z') + hours * 3_600_000).toISOString().replace('.000Z', '+00:00')
const dayAt = (days: number) => new Date(Date.parse('2026-12-12T04:00:00Z') + days * 86_400_000).toISOString().replace('.000Z', '+00:00')
export function forecast(): Report {
  const hourly = ([
    ['partly-cloudy', 28, 10], ['partly-cloudy', 29, 10], ['cloudy', 30, 20], ['cloudy', 31, 30], ['lightning-rainy', 30, 70], ['pouring', 27, 90],
    ['rainy', 26, 60], ['cloudy', 26, 30], ['cloudy', 26, 20], ['clear-night', 25, 10], ['clear-night', 25, 10], ['clear-night', 25, 10],
  ] as const).map(([condition, temperature, precipitation], i) => ({ time: hourAt(i), condition, temperature, precipitation }))
  // Today from midnight to midnight: the hours that have passed, then those of `hourly` and the last of the evening.
  const today = [26, 25.6, 25.3, 25, 25, 25.1, 25.3, 25.8, 26.5, 27.2, 27.9, 28.4, 29.3, 30.4, 31, 30.2, 27.4, 26.4, 26.1, 25.9, 25.4, 25.3, 25.2, 25.1, 25.1].map((temperature, i) => {
    const { condition, precipitation } = hourly[i - 11] ?? { condition: i < 4 || i > 11 ? 'clear-night' : i < 7 ? 'cloudy' : 'partly-cloudy', precipitation: 10 }
    return { time: hourAt(i - 11), condition, temperature, precipitation }
  })
  const daily = ([
    ['lightning-rainy', 31, 25, 80], ['rainy', 30, 25, 70], ['partly-cloudy', 32, 26, 30], ['sunny', 33, 26, 10], ['cloudy', 31, 25, 40],
    ['rainy', 30, 24, 60], ['partly-cloudy', 31, 25, 20], ['sunny', 33, 27, 10], ['lightning-rainy', 30, 24, 80], ['cloudy', 31, 25, 30],
  ] as const).map(([condition, high, low, precipitation], i) => ({ time: dayAt(i), condition, high, low, precipitation }))
  return {
    location: 'Singapore', condition: 'partly-cloudy', temperature: 28, unit: '°C', high: 31, low: 25, humidity: 78,
    feelsLike: 33, windSpeed: 12, windUnit: 'km/h', windBearing: 45, windDirection: 'NE', uvIndex: 7,
    rainAt: hourly[4]!.time, hourly, today, daily,
  }
}

/** media.playback.v1, a minute and a half into a track at the preview moment. */
export const nowPlaying: Report = {
  state: 'playing', isOn: true, title: 'Night Drive', artist: 'Analog Coast', artwork: null, duration: 248, position: 100,
  positionAt: '2026-12-12T02:08:30Z', shuffle: false, repeat: 'off', repeatModes: ['off', 'all', 'one'],
  supports: { play: true, pause: true, next: true, previous: true, setVolume: false, shuffle: true, repeat: true, seek: true },
}

// ---- Bars (HAK-488): local-day windows, midnight to midnight in the household zone, today so far the last bucket. ----
const dayMs = 24 * 60 * minute
/** The zone's midnight that starts the preview day (Saturday 12 December in Singapore). */
const previewMidnight = (at: string) => Date.parse(at.slice(0, 10) + 'T16:00:00Z') - (Date.parse(at) < Date.parse(at.slice(0, 10) + 'T16:00:00Z') ? dayMs : 0)
/** Day buckets of a meter from `days` midnights back to today; today is partial. `end` is the window's end. */
function dailyDeltas(at: string, metric: string, unit: string, values: number[], window: { start: number; end: number }, extra: Report = {}): Report {
  const now = Date.parse(at), today = previewMidnight(at), first = today - (values.length - 1) * dayMs
  const buckets = values.map((delta, i) => ({ start: iso(first + i * dayMs), end: iso(first + (i + 1) * dayMs), delta, partial: i === values.length - 1, reset: false }))
  return {
    kind: 'delta', metric, unit, zone: moment.zone, window: { start: iso(window.start), end: iso(window.end) }, asOf: iso(now), generatedAt: iso(now + 1000),
    freshUntil: iso(now + 5 * minute), revision: 'r1', resolution: 'day', maxItems: 31, buckets,
    coverage: [{ start: iso(window.start), end: iso(now) }], gaps: [], ...extra,
  }
}
/** Energy for the last seven days (local7d), today so far the last: 11.0 kWh, as energyToday. 101.6 kWh in all. */
export function energyWeek(at = clock): Report {
  const today = previewMidnight(at)
  return { ...dailyDeltas(at, 'energy', 'kWh', [14.2, 16.8, 12.4, 18.3, 15.1, 13.8, 11.0], { start: today - 6 * dayMs, end: today + dayMs }), maxItems: 7 }
}
/**
 * Energy this month by the day (localMonth): 1 to 12 December, today so far the last, 19 days still to come. 178.9 kWh;
 * November to the same point was 203.3 kWh, so this month is 12% lower.
 */
export function energyMonth(at = clock): Report {
  const today = previewMidnight(at), first = today - 11 * dayMs
  return dailyDeltas(at, 'energy', 'kWh', [15.4, 13.9, 17.2, 16.0, 14.8, 14.2, 16.8, 12.4, 18.3, 15.1, 13.8, 11.0], { start: first, end: first + 31 * dayMs }, {
    previous: { window: { start: iso(first - 30 * dayMs), end: iso(first) }, latest: null, min: null, max: null, total: 203.3 },
  })
}
/** Water for the last 14 days (local14d) against a 250 L goal: nine days reached it; today so far 182 L. */
export function waterTwoWeeks(at = clock): Report {
  const today = previewMidnight(at)
  return { ...dailyDeltas(at, 'water', 'L', [212, 268, 241, 255, 190, 276, 262, 230, 251, 284, 199, 258, 263, 182], { start: today - 13 * dayMs, end: today + dayMs }), maxItems: 14 }
}
/** A bedroom's low and high for each of the last seven local days (local7d), as day envelopes; today so far 19.8 to 24.6, now 24.1. */
export function bedroomDays(at = clock): Report {
  const ranges = [[20.6, 26.1], [21.2, 26.8], [19.4, 25.2], [20.1, 25.9], [21.8, 27.4], [20.9, 26.6], [19.8, 24.6]]
  const now = Date.parse(at), today = previewMidnight(at), first = today - 6 * dayMs
  const buckets = ranges.map(([low, high], i) => {
    const from = first + i * dayMs, to = Math.min(from + dayMs, now)
    const point = (offset: number, value: number) => ({ at: iso(from + Math.min(offset, to - from - minute)), value })
    const last = i === ranges.length - 1
    return { start: iso(from), end: iso(from + dayMs), first: point(0, low! + 1.2), min: point(5 * 60 * minute, low!),
      max: point(last ? 9 * 60 * minute : 14 * 60 * minute, high!), last: point(23 * 60 * minute, last ? 24.1 : low! + 2), count: last ? 122 : 288 }
  })
  return {
    kind: 'envelope', metric: 'bedroom', unit: '°C', zone: moment.zone, window: { start: iso(first), end: iso(today + dayMs) }, asOf: iso(now),
    generatedAt: iso(now + 1000), freshUntil: iso(now + 5 * minute), revision: 'r1', resolution: 'day', maxItems: 7, buckets,
    coverage: [{ start: iso(first), end: iso(now) }], gaps: [],
  }
}
