// ctx.readCalendar (HAK-551): Haku fetches a calendar file under the module's rules and reads it in a process of its own.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { after, test } from 'node:test'
import { createCalendarReader } from '@haku/extension-host/calendar'
import { startRunner } from '@haku/extension-host/host'
import { defaultRunnerLimits } from '@haku/extension-host/protocol'
import { runtimeDeclarationSchema } from '@haku/extension-host/registry'

const file = (...events) => ['BEGIN:VCALENDAR', 'X-WR-CALNAME:Family', ...events.flat(Infinity), 'END:VCALENDAR'].join('\r\n')
const event = (...body) => ['BEGIN:VEVENT', ...body, 'END:VEVENT']
const dinner = file(event('UID:d', 'SUMMARY:Dinner', 'DTSTART;TZID=Asia/Singapore:20261222T190000', 'DURATION:PT2H'))
const query = { start: '2026-12-22', end: '2026-12-23', zone: 'Asia/Singapore', maxItems: 100 }
const stops = []
after(() => { for (const stop of stops) stop() })

async function start(respond, options = {}) {
  const requests = []
  let now = Date.parse('2026-12-22T01:00:00Z')
  const runner = await startRunner({
    code: `globalThis.__module = { catalog: async (ctx, url, range, init) => ctx.readCalendar(url.replace('KEY', ctx.secret('address')), { ...range, ...init }),
      many: async (ctx, url, range) => Promise.all([1, 2, 3].map(() => ctx.readCalendar(url, range))) }`,
    runtime: runtimeDeclarationSchema.parse({ household: 'coarse', network: [{ host: 'calendar.example.com', purpose: 'Your calendar' }],
      settings: [{ key: 'address', secret: true, sendTo: ['calendar.example.com'] }] }),
    values: { address: 'private-1234' }, household: { latitude: 1, longitude: 2, timeZone: 'Asia/Singapore' },
    resolve: async () => ['8.8.8.8'], now: () => now,
    respond: async request => { requests.push(request); return { status: 200, headers: { 'content-type': 'text/calendar' }, ...await respond(request) } }, ...options,
  })
  stops.push(() => runner.stop())
  return { runner, requests, advance: ms => { now += ms },
    read: (range = { start: '2026-12-22', end: '2026-12-23' }, url = 'https://calendar.example.com/KEY/basic.ics', init = {}) => runner.call('catalog', [url, range, init]) }
}

test('a module reads a calendar’s events on some dates, with its secret filled in', async () => {
  const { read, requests } = await start(() => ({ body: Buffer.from(dinner) }))
  const { value, error } = await read(undefined, undefined, { headers: { accept: 'text/calendar' } })
  assert.equal(error, undefined)
  assert.deepEqual({ ...value, events: value.events.map(({ id: _id, ...rest }) => rest) }, {
    status: 200, ok: true, headers: { 'content-type': 'text/calendar' }, name: 'Family', truncated: false,
    events: [{ title: 'Dinner', start: '2026-12-22T11:00:00.000Z', end: '2026-12-22T13:00:00.000Z', allDay: false, location: null }],
  })
  assert.equal(requests[0].url, 'https://calendar.example.com/private-1234/basic.ics')
  assert.equal(requests[0].headers.accept, 'text/calendar')
})

test('dates are in the household’s time zone even for a module that may not know where it is', async () => {
  const holiday = file(event('UID:h', 'DTSTART;VALUE=DATE:20261222'))
  const { read } = await start(() => ({ body: Buffer.from(holiday) }), { household: null, timeZone: 'Asia/Singapore' })
  assert.equal((await read()).value.events[0].start, '2026-12-21T16:00:00.000Z')
})

test('one download serves several reads, for a short while', async () => {
  const { read, runner, requests, advance } = await start(() => ({ body: Buffer.from(dinner) }))
  const { value } = await runner.call('many', ['https://calendar.example.com/a.ics', { start: '2026-12-22', end: '2026-12-23' }])
  assert.deepEqual(value.map(item => item.events.length), [1, 1, 1])
  assert.equal((await read({ start: '2026-12-23', end: '2026-12-24' }, 'https://calendar.example.com/a.ics')).value.events.length, 0)
  assert.equal(requests.length, 1)
  advance(3 * 60_000)
  await read(undefined, 'https://calendar.example.com/a.ics')
  assert.equal(requests.length, 2)
})

test('a refused address comes back as its status, and is asked again next time', async () => {
  const { read, requests } = await start(() => ({ status: 404, body: Buffer.from('gone') }))
  const { value } = await read()
  assert.deepEqual([value.status, value.ok, value.events, value.name], [404, false, [], null])
  await read()
  assert.equal(requests.length, 2)
})

test('the module’s request rules and size limits apply', async () => {
  const { read, requests } = await start(({ url }) => ({ body: Buffer.alloc(url.includes('big') ? 3000 : 2500, 'x') }), { limits: { ...defaultRunnerLimits, responseBytes: 100, calendarBytes: 2600 } })
  assert.match((await read(undefined, 'https://elsewhere.example.org/KEY')).error, /elsewhere\.example\.org/)
  assert.equal(requests.length, 0)
  assert.match((await read(undefined, 'https://calendar.example.com/big')).error, /over 2600 bytes/)
  assert.match((await read(undefined, 'https://calendar.example.com/page')).error, /calendar\.example\.com didn.t answer with a calendar/)
})

test('says what is wrong with the dates asked for', async () => {
  const { read, requests } = await start(() => ({ body: Buffer.from(dinner) }))
  assert.match((await read({ start: '2026-12-22' })).error, /start and end/)
  assert.match((await read({ start: '2026-12-23', end: '2026-12-22' })).error, /start and end/)
  assert.match((await read({ start: '2026-12-22', end: '2030-12-22' })).error, /400 days/)
  assert.match((await read({ start: '2026-12-22', end: '2026-12-23', zone: 'Mars/Base' })).error, /zone/)
  assert.match((await read({ start: '2026-12-22', end: '2026-12-23', maxItems: 5000 })).error, /maxItems/)
  assert.equal(requests.length, 0)
})

test('the reader is one process that sees no files, environment or secrets, and stops when idle', async () => {
  const reader = createCalendarReader({ idleMs: 200 })
  assert.equal(reader.pid, undefined)
  const [first, second] = await Promise.all([reader.read(Buffer.from(dinner), query), reader.read(Buffer.from('<html>'), query)])
  assert.equal(first.events.length, 1)
  assert.equal(second, null)
  const pid = reader.pid
  const flags = execFileSync('ps', ['-o', 'args=', '-p', String(pid)], { encoding: 'utf8' })
  assert.match(flags, /--permission/)
  assert.doesNotMatch(flags, /--allow-(child-process|worker|addons|wasi)|--allow-fs-write/)
  if (process.platform === 'linux') assert.deepEqual(readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0').filter(entry => entry && !entry.startsWith('NODE_CHANNEL_')), [])
  await new Promise(resolve => setTimeout(resolve, 600))
  assert.equal(reader.pid, undefined)
  assert.equal((await reader.read(Buffer.from(dinner), query)).events.length, 1)
  reader.stop()
})

test('a file that takes too long or too much memory fails alone, and the next one is read', async () => {
  const reader = createCalendarReader({ jobMs: 400, memoryMb: 64 })
  const slow = file(Array.from({ length: 9 }, (_, index) => event(`UID:${index}`, 'DTSTART:19900101T000000Z', 'RRULE:FREQ=SECONDLY;COUNT=2000000000')))
  const results = await Promise.allSettled([reader.read(Buffer.from(slow), query), reader.read(Buffer.from(dinner), query)])
  assert.match(results[0].reason.message, /took too long/)
  assert.equal(results[1].value.events.length, 1)
  const patient = createCalendarReader({ memoryMb: 32 })
  await assert.rejects(patient.read(Buffer.from(file(event('SUMMARY:x', 'DTSTART:20261222T000000Z', 'RRULE:FREQ=DAILY')) + '\r\n'.repeat(12_000_000)), query), /too much memory|too long/)
  assert.equal((await patient.read(Buffer.from(dinner), query)).events.length, 1)
  reader.stop()
  patient.stop()
})
