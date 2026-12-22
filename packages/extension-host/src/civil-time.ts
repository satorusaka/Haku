// Dates in a time zone for a module (HAK-567), which has no Intl of its own. The sandbox process loads this file, so it
// stands alone.
const formats = new Map<string, Intl.DateTimeFormat>()
function format(zone: string) {
  let found = formats.get(zone)
  if (!found) formats.set(zone, found = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }))
  return found
}
const minuteMs = 60_000

/** The first instant of a date in the zone, to the minute. Searching also gets a day that starts in a clock change right. */
function midnight(date: string, dateAt: Intl.DateTimeFormat) {
  const wall = Date.parse(date + 'T00:00:00Z')
  let low = wall - 15 * 60 * minuteMs, high = wall + 15 * 60 * minuteMs
  while (high - low > minuteMs) {
    const middle = low + Math.floor((high - low) / (2 * minuteMs)) * minuteMs
    if (dateAt.format(middle) >= date) high = middle
    else low = middle
  }
  return high
}

/** Answers `ctx.time.date` and `ctx.time.midnight`. Never throws. */
export function civilTime(ask: string, given: string, zone: string): { value: string } | { error: string } {
  const short = (text: string) => text.slice(0, 64)
  let dateAt: Intl.DateTimeFormat
  try { dateAt = format(zone) } catch { return { error: `${short(zone)} is not a time zone.` } }
  const day = /^\d{4}-\d{2}-\d{2}$/.test(given) ? Date.parse(given + 'T00:00:00Z') : NaN
  if (ask === 'midnight') {
    return Number.isFinite(day) && new Date(day).toISOString().startsWith(given)
      ? { value: new Date(midnight(given, dateAt)).toISOString() } : { error: `${short(given)} is not a date.` }
  }
  const at = /^-?\d+(\.\d+)?$/.test(given) ? Number(given) : Date.parse(given)
  return Math.abs(at) <= 8.64e15 ? { value: dateAt.format(at) } : { error: `${short(given)} is not a time.` }
}
