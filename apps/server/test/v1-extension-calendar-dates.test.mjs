// Calendars from extensions, for any dates (HAK-553): the module's `calendar` handler and what Haku makes of its answer.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { v2StandardCapabilities } from '@haku/contracts'
import { checkCalendarRange } from '@haku/contracts/widgets'
import { shapeCalendarRange } from '@haku/extension-host/calendar-dates'
import { runtimeDeclarationSchema } from '@haku/extension-host/registry'
import { connectRuntimeModule } from '../src/v1/modules/integrations/runtime/session.ts'

const zone = 'Asia/Singapore'
const range = { start: '2026-11-01', end: '2026-12-01' }
const context = { label: 'Family', range, maxItems: 3, zone, now: Date.parse('2026-12-22T01:00:00Z') }
const event = (day, extra = {}) => ({ id: `e${day}`, title: `Event ${day}`, start: `2026-11-${day}T01:00:00Z`, end: `2026-11-${day}T02:00:00Z`, allDay: false, ...extra })

test('turns a module’s answer into a report for exactly the asked dates', () => {
  const { report } = shapeCalendarRange({ events: [
    event('05', { location: ' Level 2 ' }),
    { title: 'Trip', start: '2026-11-09T16:00:00.000Z', end: '2026-11-11T16:00:00.000Z', allDay: true, startDate: '2026-11-10', endDate: '2026-11-12' },
    { ...event('05'), id: 'before', start: '2026-10-05T01:00:00Z', end: '2026-10-05T02:00:00Z' },
  ] }, context)
  assert.deepEqual(checkCalendarRange(report).issues, [])
  assert.deepEqual({ ...report, events: report.events.map(({ id: _id, ...rest }) => rest) }, {
    zone, range, coverage: [range], truncated: false, maxItems: 3, asOf: '2026-12-22T01:00:00.000Z', calendars: [{ name: 'Family' }],
    events: [
      { title: 'Event 05', start: '2026-11-05T01:00:00.000Z', end: '2026-11-05T02:00:00.000Z', allDay: false, location: 'Level 2', calendarIndex: 0 },
      { title: 'Trip', start: '2026-11-10', end: '2026-11-12', allDay: true, location: null, calendarIndex: 0 },
    ],
  })
})

test('reads all-day midnights as the household’s dates', () => {
  const { report } = shapeCalendarRange({ events: [{ title: 'Trip', start: '2026-11-09T16:00:00Z', end: '2026-11-10T16:00:00Z', allDay: true }] }, context)
  assert.deepEqual([report.events[0].start, report.events[0].end], ['2026-11-10', '2026-11-11'])
})

test('keeps the earliest events up to the cap, and says when there were more', () => {
  const four = ['20', '05', '12', '08'].map(day => event(day))
  const { report } = shapeCalendarRange({ events: four }, context)
  assert.deepEqual(report.events.map(item => item.id), ['e05', 'e08', 'e12'])
  assert.equal(report.truncated, true)
  assert.equal(shapeCalendarRange({ events: [event('05')], truncated: true }, context).report.truncated, true)
})

test('refuses an answer it would have to guess about', () => {
  const issue = value => shapeCalendarRange(value, context).issue
  assert.equal(issue(null).code, 'CALENDAR_UNAVAILABLE')
  assert.equal(issue({ ok: false, status: 404, events: [] }).code, 'CALENDAR_UNAVAILABLE')
  assert.equal(issue([]).code, 'CALENDAR_INVALID')
  assert.deepEqual([issue({ events: [event('05'), event('06', { start: 'soon' })] }).code, issue({ events: [event('05'), event('06', { start: 'soon' })] }).path], ['CALENDAR_INVALID', '/events/1'])
  assert.equal(issue({ events: [event('05', { end: '2026-11-04T00:00:00Z' })] }).path, '/events/0')
})

const code = `globalThis.__module = {
  catalog: async () => ['family', 'broken', 'down'].map(key => ({ key, label: 'The ' + key, capabilities: ['calendar.events.v1'] })),
  refresh: async (ctx, keys) => keys.map(key => ({ key, capability: 'calendar.events.v1', value: { events: [] } })),
  calendar: async (ctx, request) => {
    if (request.key === 'down') throw new Error('Service is down')
    if (request.key === 'broken') return { events: [{ title: 'No times' }] }
    return { events: [{ id: 'x', title: [request.key, request.start, request.end, request.zone, request.maxItems].join(' '), start: request.start + 'T01:00:00Z', end: request.start + 'T02:00:00Z', allDay: false }] }
  },
}`
async function connect(runtime) {
  const updates = []
  const session = await connectRuntimeModule({
    integrationId: randomUUID(), generation: randomUUID(), endpoint: 'haku-runtime://cal', capabilities: v2StandardCapabilities, context: { settings: {} },
  }, async update => { updates.push(update) }, {
    runtimeModules: new Map([['cal', { name: 'cal', code, runtime: runtimeDeclarationSchema.parse({ refreshSeconds: 60, ...runtime }), trustedCertificates: {} }]]), runtimeTesting: { refreshMs: 60_000 },
  })
  const deadline = Date.now() + 15_000
  while (!updates.some(update => update.type === 'baseline.end') && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 20))
  return session
}

test('a connected module answers for dates in the past, and its mistakes show in its log', async () => {
  const session = await connect({ calendar: true })
  try {
    const { report } = await session.calendarRange('family', range, 40, zone)
    assert.deepEqual(report.calendars, [{ name: 'The family' }])
    assert.equal(report.events[0].title, 'family 2026-11-01 2026-12-01 Asia/Singapore 40')
    assert.equal((await session.calendarRange('down', range, 40, zone)).issue.code, 'CALENDAR_UNAVAILABLE')
    assert.equal((await session.calendarRange('broken', range, 40, zone)).issue.code, 'CALENDAR_INVALID')
    const status = await session.status()
    assert.equal(status.calls.calendar, 3)
    assert.ok(status.logs.some(line => /calendar: CALENDAR_INVALID/.test(line.message)))
  } finally { session.close(); await session.closed }
})

test('answers for dates while the first refresh is still reading', async () => {
  // Its first refresh ends only once a widget's dates were answered.
  const slow = 'let answered; const asked = new Promise(resolve => { answered = resolve })\n' + code
    .replace('refresh: async (ctx, keys) =>', 'refresh: async (ctx, keys) => (await asked, keys) &&')
    .replace("    return { events: [{ id: 'x'", "    answered()\n    return { events: [{ id: 'x'")
  const updates = []
  const session = await connectRuntimeModule({
    integrationId: randomUUID(), generation: randomUUID(), endpoint: 'haku-runtime://cal', capabilities: v2StandardCapabilities, context: { settings: {} },
  }, async update => { updates.push(update) }, {
    runtimeModules: new Map([['cal', { name: 'cal', code: slow, runtime: runtimeDeclarationSchema.parse({ refreshSeconds: 60, calendar: true }), trustedCertificates: {} }]]), runtimeTesting: { refreshMs: 60_000 },
  })
  try {
    const deadline = Date.now() + 15_000
    while (!updates.some(update => update.type === 'catalog.complete') && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 20))
    // The calendar is listed, so widgets can ask for it now.
    const { report } = await session.calendarRange('family', range, 40, zone)
    assert.equal(report.events.length, 1)
  } finally { session.close(); await session.closed }
})

test('a module that doesn’t declare calendar isn’t asked', async () => {
  const session = await connect({})
  try { assert.equal(session.calendarRange, undefined) }
  finally { session.close(); await session.closed }
})
