// Stands in for Google Calendar, iCloud and a CalDAV server in a rehearsal, with events from today on. iCloud has a public
// Work link and an account to sign in to; cloud.example.com is a server like Nextcloud. Both take the same sign-in.
const dayMs = 24 * 60 * 60 * 1000
const stamp = time => new Date(time).toISOString().replace(/[-:]|\.\d+/g, '')
const calendars = {
  'calendar.google.com': { name: 'Family', events: [['Swimming lesson', 1, 9, 1], ['Dinner with Grandma', 1, 18.5, 2], ['Dentist', 2, 10, 0.5], ['Piano', 3, 16, 1], ['School concert', 5, 19, 2]] },
  'p01-caldav.icloud.com': { name: 'Work', events: [['Standup', 1, 9.5, 0.25], ['Design review', 2, 14, 1], ['Planning', 4, 11, 1]] },
}

const signIn = `Basic ${Buffer.from('alex@example.com:abcd-efgh-ijkl-mnop').toString('base64')}`
const onServer = {
  'caldav.icloud.com': [['family', 'Family', '#34c759', [['Swimming lesson', 1, 9, 1], ['Dinner with Grandma', 1, 18.5, 2]]], ['home', 'Home', '#0a84ff', [['Bins out', 2, 20, 0.5]]],
    ['work', 'Work', '#ff9f0a', [['Standup', 1, 9.5, 0.25]]], ['school', 'School', '#bf5af2', [['School concert', 5, 19, 2]]]],
  'cloud.example.com': [['personal', 'Personal', '#0082c9', [['Gym', 1, 7, 1]]]],
}

/** A CalDAV server's answers: who signed in, the calendars there, and the events in one of them. */
function fakeServer(hostname, pathname, { method, headers = {}, body = '' }) {
  const answer = responses => ({ status: 207, headers: { 'content-type': 'application/xml' }, body: Buffer.from(`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/">${responses.join('')}</d:multistatus>`) })
  const props = (href, inside) => `<d:response><d:href>${href}</d:href><d:propstat><d:prop>${inside}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`
  const given = Object.entries(headers).find(([name]) => name.toLowerCase() === 'authorization')?.[1]
  if (given !== signIn) return { status: 401, headers: { 'www-authenticate': 'Basic realm="Calendars"' }, body: Buffer.alloc(0) }
  const calendars = onServer[hostname]
  if (method === 'PROPFIND' && pathname !== '/calendars/') return answer([props(pathname, '<c:calendar-home-set><d:href>/calendars/</d:href></c:calendar-home-set>')])
  if (method === 'PROPFIND') return answer([props('/calendars/', '<d:resourcetype><d:collection/></d:resourcetype>'), ...calendars.map(([id, name, color]) =>
    props(`/calendars/${id}/`, `<d:displayname>${name}</d:displayname><d:resourcetype><d:collection/><c:calendar/></d:resourcetype><a:calendar-color>${color}</a:calendar-color>`))])
  const calendar = calendars.find(([id]) => pathname === `/calendars/${id}/`)
  if (method !== 'REPORT' || !calendar || !body) return { status: 404, headers: {}, body: Buffer.alloc(0) }
  return answer([props(`${pathname}events.ics`, `<d:getetag>"1"</d:getetag><c:calendar-data>${fileOf(calendar[1], calendar[3])}</c:calendar-data>`)])
}

function fileOf(name, list) {
  // Days start at midnight in Singapore, where the rehearsal's household is.
  const today = Math.floor((Date.now() + 8 * 3_600_000) / dayMs) * dayMs - 8 * 3_600_000
  const events = list.map(([title, days, hour, hours], index) => {
    const start = today + days * dayMs + hour * 3_600_000
    return ['BEGIN:VEVENT', `UID:${name}-${index}`, `DTSTAMP:${stamp(today)}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(start + hours * 3_600_000)}`, `SUMMARY:${title}`, 'END:VEVENT']
  })
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Haku//Rehearsal//EN', `X-WR-CALNAME:${name}`, ...events.flat(), 'END:VCALENDAR', ''].join('\r\n')
}

/** What a fake calendar's address answers with, or null for any other address. */
export function fakeCalendar(request) {
  const { hostname, pathname } = new URL(request.url)
  if (onServer[hostname]) return fakeServer(hostname, pathname, request)
  const calendar = calendars[hostname]
  if (!calendar) return null
  if (!pathname.endsWith('.ics') && hostname === 'calendar.google.com') return { status: 404, headers: { 'content-type': 'text/html' }, body: Buffer.from('Not found') }
  return { status: 200, headers: { 'content-type': 'text/calendar; charset=utf-8' }, body: Buffer.from(fileOf(calendar.name, calendar.events)) }
}
