import assert from 'node:assert/strict'
import test from 'node:test'
import { v2StandardCapabilities } from '@haku/contracts'
import { reportProblem, startModule } from 'haku-sdk/testing'

// 2:20 PM on Tuesday in Singapore.
const now = '2026-12-22T06:20:00Z'
const timeZone = 'Asia/Singapore'
const calendars = [
  { id: 'family', label: 'Family', url: 'https://calendar.example.com/private-1/basic.ics' },
  { id: 'work', label: 'Work', url: 'https://work.example.com/private-2/calendar.ics' },
]
const file = (name: string | null, ...events: string[][]) => new Response(['BEGIN:VCALENDAR', ...name === null ? [] : [`X-WR-CALNAME:${name}`],
  ...events.flatMap((lines, index) => ['BEGIN:VEVENT', `UID:${index}`, ...lines, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n'))
const dinner = ['SUMMARY:Dinner', 'DTSTART;TZID=Asia/Singapore:20261222T190000', 'DTEND;TZID=Asia/Singapore:20261222T210000', 'RRULE:FREQ=WEEKLY']
const holiday = ['SUMMARY:Christmas Day', 'DTSTART;VALUE=DATE:20261225', 'DTEND;VALUE=DATE:20261226']
const past = ['SUMMARY:Breakfast', 'DTSTART:20261222T000000Z', 'DTEND:20261222T010000Z']
const start = (respond: (request: { url: URL }) => Response, settings = { calendars }) => startModule({ now, timeZone, settings, respond })

test('offers each link as a calendar, by its name', async () => {
  await using module = await start(() => file(null))
  assert.deepEqual((await module.catalog()).map(({ key, label, capabilities }) => [key, label, capabilities]),
    [['family', 'Family', ['calendar.events.v1']], ['work', 'Work', ['calendar.events.v1']]])
})

test('reports the next 7 days, in the household’s days', async () => {
  await using module = await start(({ url }) => url.host.startsWith('work') ? file('Work') : file('Family', dinner, holiday, past))
  await module.catalog()
  const [family, work] = await module.refresh()
  assert.deepEqual(family!.value, { events: [
    { title: 'Dinner', start: '2026-12-22T11:00:00.000Z', end: '2026-12-22T13:00:00.000Z', allDay: false },
    { title: 'Christmas Day', start: '2026-12-24T16:00:00.000Z', end: '2026-12-25T16:00:00.000Z', allDay: true },
  ] })
  assert.deepEqual(work!.value, { events: [] })
  assert.equal(reportProblem({ name: 'calendar.events.v1', ...v2StandardCapabilities['calendar.events.v1']! }, family!.value), undefined)
})

test('keeps to 40 events for a busy week', async () => {
  await using module = await start(() => file('Busy', ['SUMMARY:Bus', 'DTSTART:20261222T070000Z', 'DURATION:PT5M', 'RRULE:FREQ=HOURLY']), { calendars: calendars.slice(0, 1) })
  await module.catalog()
  assert.equal(((await module.refresh())[0]!.value as { events: unknown[] }).events.length, 40)
})

test('one calendar’s trouble leaves the others fresh', async () => {
  await using module = await start(({ url }) => url.host.startsWith('work') ? new Response('', { status: 404 }) : file('Family', dinner))
  await module.catalog()
  assert.deepEqual((await module.refresh()).map(({ key }) => key), ['family'])
  assert.match(module.logs[0]!.message, /Work: its link answered 404/)
  await using down = await start(() => new Response('', { status: 500 }))
  await down.catalog()
  await assert.rejects(down.refresh(), /answered 500/)
})

test('answers for any dates', async () => {
  await using module = await start(() => file('Family', dinner))
  await module.catalog()
  const { events } = await module.calendar('family', '2027-03-01', '2027-03-15')
  assert.deepEqual(events.map(event => [event.title, event.start]), [['Dinner', '2027-03-02T11:00:00.000Z'], ['Dinner', '2027-03-09T11:00:00.000Z']])
  await using down = await start(() => new Response('', { status: 500 }))
  await assert.rejects(down.calendar('family', '2027-03-01', '2027-03-15'), /CALENDAR_UNAVAILABLE/)
})

test('names a pasted link and counts the year’s events', async () => {
  const check = async (answer: Response) => {
    await using module = await start(() => answer)
    return await module.check('calendars', 'family')
  }
  assert.deepEqual(await check(file('Family', dinner, holiday)), { label: 'Family', detail: '54 events' })
  assert.deepEqual(await check(file(null, holiday)), { label: null, detail: '1 event' })
  assert.deepEqual(await check(file('New')), { label: 'New', detail: 'no events yet' })
  assert.deepEqual(await check(file('Busy', ['DTSTART:20261222T070000Z', 'RRULE:FREQ=HOURLY'])), { label: 'Busy', detail: 'more than 500 events' })
  await assert.rejects(check(new Response('', { status: 404 })), /This link doesn’t work\. Copy it again\./)
  await assert.rejects(check(new Response('<html>')), /This isn’t a calendar link\./)
})

test('shows an account’s calendars in their own colours, and says when its password stops working', async () => {
  const account = { kind: 'account', id: 'cloud', label: 'iCloud', url: 'https://p1-caldav.icloud.com/1/calendars/', username: 'alex', password: 'app-password' }
  const home = { id: 'home', label: 'Home', url: `${account.url}home/`, account: 'cloud', color: '#34C759' }
  await using module = await start(({ url }) => url.host.startsWith('p1') ? new Response(null, { status: 401 }) : file('Work'), { calendars: [account, home, calendars[1]!] } as never)
  assert.deepEqual((await module.catalog()).map(({ key, color }) => [key, color]), [['home', '#34C759'], ['work', undefined]])
  assert.deepEqual((await module.refresh()).map(({ key }) => key), ['work'])
  assert.match(module.logs.map(({ message }) => message).join(), /Home: its password no longer works/)
})

test('shows an account’s task lists as to-do lists, and ticks their tasks', async () => {
  const account = { kind: 'account', id: 'cloud', label: 'cloud.example.com', url: 'https://cloud.example.com/dav/', username: 'alex', password: 'app-password' }
  const chores = { id: 'chores', label: 'Chores', url: `${account.url}chores/`, account: 'cloud', tasks: true }
  let file = ['BEGIN:VCALENDAR', 'BEGIN:VTODO', 'UID:milk', 'SUMMARY:Milk', 'DUE;VALUE=DATE:20261222', 'END:VTODO', 'END:VCALENDAR'].join('\r\n')
  let downloads = 0
  await using module = await startModule({ now, timeZone, settings: { calendars: [account, chores, calendars[1]!] } as never, respond: ({ url, method, body }) => {
    if (url.host.startsWith('work')) { downloads++; return new Response('BEGIN:VCALENDAR\r\nEND:VCALENDAR') }
    if (method === 'PUT') { file = body!; return new Response(null, { status: 204 }) }
    return new Response(`<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:response><d:href>/dav/chores/milk.ics</d:href><d:propstat><d:prop><d:getetag>"1"</d:getetag><c:calendar-data>${file}</c:calendar-data></d:prop></d:propstat></d:response></d:multistatus>`, { status: 207 })
  } })
  assert.deepEqual((await module.catalog()).map(({ key, icon, capabilities }) => [key, icon, capabilities]),
    [['chores', 'checklist', ['tasks.list.v1']], ['work', 'calendar_month', ['calendar.events.v1']]])
  const read = async () => (await module.refresh()).find(({ key }) => key === 'chores')!.value as { items: { id: string; title: string; done: boolean }[]; open: number }
  const { items: [milk], open } = await read()
  assert.deepEqual([milk!.title, milk!.done, open], ['Milk', false, 1])
  assert.equal(await module.invoke({ key: 'chores', capability: 'tasks.list.v1', action: 'setDone', args: { item: milk!.id, done: true } }), 'accepted')
  assert.equal(module.reloads, 1)
  assert.equal((await read()).open, 0)
  // Lists are read each minute, while a calendar's file is good for 15 minutes.
  assert.equal(downloads, 1)
  assert.equal(await module.invoke({ key: 'work', capability: 'tasks.list.v1', action: 'setDone', args: { item: 'x', done: true } }), 'declined')
})
