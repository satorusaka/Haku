import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createObservationCache } from '../src/v1/modules/integrations/observations.ts'
import { calendarWindowMs, createSmartRotate, holdMs, mediaEndMs } from '../src/v1/modules/smart-rotate/engine.ts'

// Smart rotate (ADR-026) against an in-memory fleet: the targets query is answered by a fake pool, and reports go
// through the real observation cache.

const media = 'media.playback.v1'
const calendar = 'calendar.events.v1'
const integrationId = randomUUID()
const generation = randomUUID()
const start = Date.parse('2026-11-30T09:00:00Z')

function fleet() {
  let clock = start
  let sequence = 0
  const players = { kitchen: randomUUID(), lounge: randomUUID() }
  const family = randomUUID()
  const observations = createObservationCache()
  observations.begin(integrationId, generation)
  observations.setCatalog(integrationId, generation, [
    { id: players.kitchen, key: 'kitchen', capabilities: [media] },
    { id: players.lounge, key: 'lounge', capabilities: [media] },
    { id: family, key: 'family', capabilities: [calendar] },
  ])
  observations.setConnected(integrationId, generation, true)
  const report = (key, capability, value) => observations.record(integrationId, generation, [{
    key, capability, availability: 'ready', value,
    reportedAt: new Date(start + ++sequence).toISOString(),
  }])
  const play = (key, state = 'playing') => report(key, media, {
    state, title: 'Fixture', artist: null, album: null, source: null, artwork: null, duration: null, position: null,
    positionAt: null, volume: null, supports: { play: true, pause: true, next: false, previous: false, setVolume: false },
  })
  const events = list => report('family', calendar, { events: list })

  // Home, a Music page with a large Kitchen player, a Small page with a small one, a Lounge page and an Agenda page.
  const displayId = randomUUID()
  let revisionId = randomUUID()
  let smartRotate = true
  const widget = (id, cols, rows) => ({ widget: { id, definitionId: randomUUID(), bindings: {}, settings: {} }, placement: { instanceId: id, col: 0, row: 0, cols, rows } })
  const instances = { large: randomUUID(), small: randomUUID(), lounge: randomUUID(), agenda: randomUUID() }
  const page = (id, items) => ({
    id, name: id, background: null, widgets: items.map(item => item.widget),
    layouts: { landscape: { type: 'grid', placements: items.map(item => item.placement) } },
  })
  const configuration = () => ({
    formatVersion: 1, defaultOrientation: 'landscape', profiles: {}, homePageId: 'home',
    pageOrder: ['home', 'small', 'music', 'lounge', 'agenda'],
    pages: [
      page('home', []), page('small', [widget(instances.small, 2, 1)]), page('music', [widget(instances.large, 4, 2)]),
      page('lounge', [widget(instances.lounge, 4, 4)]), page('agenda', [widget(instances.agenda, 4, 4)]),
    ],
  })
  let queries = 0
  const row = (instanceId, resourceId, capability) => ({
    displayId, revisionId, document: configuration(), instanceId, resourceId, capability, integrationId, generation, connected: true,
  })
  const pool = {
    async query() {
      queries++
      if (!smartRotate) return { rows: [] }
      return { rows: [
        row(instances.small, players.kitchen, media), row(instances.large, players.kitchen, media),
        row(instances.lounge, players.lounge, media), row(instances.agenda, family, calendar),
      ] }
    },
  }
  const engine = createSmartRotate(pool, observations, { now: () => clock })
  const moved = []
  engine.subscribe(id => moved.push(id))
  const at = async ms => { clock = start + ms; await engine.evaluate() }
  const shown = () => engine.navigation(displayId, revisionId, configuration())
  return {
    engine, players, displayId, at, play, events, shown, moved, queries: () => queries,
    get revisionId() { return revisionId },
    publish() { revisionId = randomUUID(); engine.invalidate() },
    turn(on) { smartRotate = on; engine.invalidate() },
  }
}

test('media playing for 3 seconds rotates to the page where its widget is largest, and ends 30 seconds after it stops', async () => {
  const f = fleet()
  await f.at(0)
  assert.equal(f.shown(), undefined)
  f.play('kitchen')
  await f.at(1000)
  await f.at(1000 + holdMs - 1)
  assert.equal(f.shown(), undefined, 'a signal must hold for 3 seconds')
  await f.at(1000 + holdMs)
  const first = f.shown()
  assert.equal(first.pageId, 'music', 'the 4x2 player wins over the 2x1 one on an earlier page')
  assert.equal(first.returnPageId, 'home')
  assert.equal(first.signal, 'mediaPlaying')
  assert.equal(first.revisionId, f.revisionId)
  assert.deepEqual(f.moved, [f.displayId])

  f.play('kitchen', 'paused')
  await f.at(10_000)
  assert.equal(f.shown()?.navigationId, first.navigationId, 'a pause keeps the page for 30 seconds')
  f.play('kitchen')
  await f.at(20_000)
  f.play('kitchen', 'paused')
  await f.at(21_000)
  await f.at(20_000 + mediaEndMs - 1)
  assert.equal(f.shown()?.navigationId, first.navigationId, 'resuming within 30 seconds is the same signal')
  await f.at(20_000 + mediaEndMs)
  assert.equal(f.shown(), undefined)
  assert.equal(f.moved.length, 2)

  f.play('kitchen')
  await f.at(60_000)
  f.play('kitchen', 'paused')
  await f.at(61_000)
  f.play('kitchen')
  await f.at(62_000)
  await f.at(62_000 + holdMs - 1)
  assert.equal(f.shown(), undefined, 'playback that stops before it held starts over')
})

test('calendar events outrank media, the newer signal of a kind wins, and a calendar signal lasts 10 minutes', async () => {
  const f = fleet()
  f.play('kitchen')
  await f.at(0)
  await f.at(holdMs)
  assert.equal(f.shown().pageId, 'music')
  f.play('lounge')
  await f.at(10_000)
  await f.at(10_000 + holdMs)
  assert.equal(f.shown().pageId, 'lounge', 'the newer media signal wins')
  const lounge = f.shown()

  const eventStart = start + 60_000
  f.events([
    { title: 'Dinner', start: new Date(eventStart).toISOString(), end: new Date(eventStart + 3600_000).toISOString(), allDay: false, calendar: 'Family' },
    { title: 'Holiday', start: new Date(start).toISOString(), end: new Date(start + 86400_000).toISOString(), allDay: true, calendar: 'Family' },
  ])
  await f.at(30_000)
  assert.equal(f.shown().pageId, 'lounge', 'an all-day event does not rotate the display')
  f.play('kitchen')
  f.play('lounge')
  await f.at(60_000)
  await f.at(60_000 + holdMs)
  const agenda = f.shown()
  assert.equal(agenda.pageId, 'agenda')
  assert.equal(agenda.signal, 'calendarEvent')
  assert.equal(agenda.returnPageId, lounge.returnPageId, 'one rotation following another still returns to the page before both')
  assert.equal(agenda.expiresAt, new Date(eventStart + calendarWindowMs).toISOString())
  for (let second = 70; second < 600; second += 20) {
    f.play('kitchen')
    f.play('lounge')
    await f.at(second * 1000)
  }
  f.play('kitchen')
  f.play('lounge')
  await f.at(60_000 + calendarWindowMs)
  assert.equal(f.shown().pageId, 'lounge', 'media takes over again when the event has been on for 10 minutes')
})

test('manual navigation returns later rotations to the chosen page and stops the current signals until they end', async () => {
  const f = fleet()
  f.play('kitchen')
  await f.at(0)
  await f.at(holdMs)
  assert.equal(f.shown().pageId, 'music')
  f.engine.manual(f.displayId, f.revisionId, 'small')
  assert.equal(f.shown(), undefined)
  f.play('kitchen')
  await f.at(10_000)
  assert.equal(f.shown(), undefined, 'the signal someone navigated away from cannot rotate again')
  f.play('lounge')
  await f.at(11_000)
  await f.at(11_000 + holdMs)
  const lounge = f.shown()
  assert.equal(lounge.pageId, 'lounge', 'a different signal that starts later can')
  assert.equal(lounge.returnPageId, 'small')

  f.play('lounge', 'paused')
  for (let second = 20; second <= 50; second += 10) {
    f.play('kitchen')
    await f.at(second * 1000)
  }
  assert.equal(f.shown(), undefined, 'the suppressed Kitchen signal is still playing')
  f.play('kitchen', 'paused')
  await f.at(50_000 + mediaEndMs)
  f.play('kitchen')
  await f.at(90_000)
  await f.at(90_000 + holdMs)
  assert.equal(f.shown().pageId, 'music', 'once a signal ends, its next start rotates again')
})

test('a revision published during a rotation keeps the page under a new navigation, and the switch turns rotation off', async () => {
  const f = fleet()
  f.play('kitchen')
  await f.at(0)
  await f.at(holdMs)
  const before = f.shown()
  const queries = f.queries()
  f.publish()
  assert.equal(f.shown(), undefined, 'a rotation belongs to the revision it was chosen on')
  f.play('kitchen')
  await f.at(holdMs + 1000)
  assert.equal(f.queries(), queries + 1, 'published changes are read again')
  const after = f.shown()
  assert.equal(after.pageId, 'music')
  assert.equal(after.revisionId, f.revisionId)
  assert.notEqual(after.navigationId, before.navigationId)

  f.turn(false)
  f.play('kitchen')
  await f.at(holdMs + 2000)
  assert.equal(f.shown(), undefined)
  assert.equal(f.engine.rotating, 0)
  f.turn(true)
  f.play('kitchen')
  await f.at(holdMs + 3000)
  assert.equal(f.shown().pageId, 'music')
  assert.equal(f.engine.rotating, 1)
})
