// Stands in for Google Calendar and iCloud in a rehearsal: a Family calendar and a Work one, with events from today on.
const dayMs = 24 * 60 * 60 * 1000
const stamp = time => new Date(time).toISOString().replace(/[-:]|\.\d+/g, '')
const calendars = {
  'calendar.google.com': { name: 'Family', events: [['Swimming lesson', 1, 9, 1], ['Dinner with Grandma', 1, 18.5, 2], ['Dentist', 2, 10, 0.5], ['Piano', 3, 16, 1], ['School concert', 5, 19, 2]] },
  'p01-caldav.icloud.com': { name: 'Work', events: [['Standup', 1, 9.5, 0.25], ['Design review', 2, 14, 1], ['Planning', 4, 11, 1]] },
}

/** The file a fake calendar's address answers with, or null for any other address. */
export function fakeCalendar(url) {
  const { hostname, pathname } = new URL(url)
  const calendar = calendars[hostname]
  if (!calendar) return null
  if (!pathname.endsWith('.ics') && hostname === 'calendar.google.com') return { status: 404, headers: { 'content-type': 'text/html' }, body: Buffer.from('Not found') }
  // Days start at midnight in Singapore, where the rehearsal's household is.
  const today = Math.floor((Date.now() + 8 * 3_600_000) / dayMs) * dayMs - 8 * 3_600_000
  const events = calendar.events.map(([title, days, hour, hours], index) => {
    const start = today + days * dayMs + hour * 3_600_000
    return ['BEGIN:VEVENT', `UID:${calendar.name}-${index}`, `DTSTAMP:${stamp(today)}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(start + hours * 3_600_000)}`, `SUMMARY:${title}`, 'END:VEVENT']
  })
  const file = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Haku//Rehearsal//EN', `X-WR-CALNAME:${calendar.name}`, ...events.flat(), 'END:VCALENDAR', ''].join('\r\n')
  return { status: 200, headers: { 'content-type': 'text/calendar; charset=utf-8' }, body: Buffer.from(file) }
}
