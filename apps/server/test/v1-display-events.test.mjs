import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createObservationCache } from '../src/v1/modules/integrations/observations.ts'
import { calendarWindowMs, createDisplayEvents, holdMs, mediaEndMs } from '../src/v1/modules/display-events/engine.ts'

// Display events (HAK-326; Smart rotate, ADR-026, before it) against an in-memory fleet: the targets query is answered
// by a fake pool, and reports go through the real observation cache.

const media = 'media.playback.v1'
const calendar = 'calendar.events.v1'
const integrationId = randomUUID()
const generation = randomUUID()
const start = Date.parse('2026-11-30T09:00:00Z')

function fleet({ cover = false, alarm } = {}) {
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
  let reactions = {}
  const widget = (id, cols, rows) => ({ widget: { id, definitionId: randomUUID(), bindings: {}, settings: {} }, placement: { instanceId: id, col: 0, row: 0, cols, rows } })
  const instances = { large: randomUUID(), small: randomUUID(), lounge: randomUUID(), agenda: randomUUID() }
  const page = (id, items) => ({
    id, name: id, background: null, widgets: items.map(item => item.widget),
    layouts: { landscape: { type: 'grid', placements: items.map(item => item.placement) } },
  })
  const coverId = randomUUID()
  const configuration = () => ({
    formatVersion: 1, defaultOrientation: 'landscape', profiles: {}, homePageId: 'home',
    pageOrder: ['home', 'small', 'music', 'lounge', 'agenda'],
    pages: [
      page('home', []), page('small', [widget(instances.small, 2, 1)]), page('music', [widget(instances.large, 4, 2)]),
      page('lounge', [widget(instances.lounge, 4, 4)]), page('agenda', [widget(instances.agenda, 4, 4)]),
      ...cover ? [{ ...page('playing', [widget(coverId, 0, 0)]), layouts: {}, fullPage: { instanceId: coverId }, cover: 'media.playing' }] : [],
    ],
  })
  // A second display in another Space, with nothing bound: only critical kinds reach it.
  const elsewhere = { displayId: randomUUID(), revisionId: randomUUID() }
  const hall = randomUUID()
  let queries = 0
  const row = (instanceId, resourceId, capability) => ({
    displayId, spaceId: 'home', revisionId, document: configuration(), reactions, instanceId, resourceId, label: resourceId === players.kitchen ? 'Kitchen' : 'Other',
    capability, integrationId, generation, connected: true,
  })
  const pool = {
    async query() {
      queries++
      return { rows: [
        row(instances.small, players.kitchen, media), row(instances.large, players.kitchen, media),
        row(instances.lounge, players.lounge, media), row(instances.agenda, family, calendar),
        { ...elsewhere, spaceId: 'garage', document: { ...configuration(), pages: [page('home', [])], pageOrder: ['home'] }, reactions: alarm ?? null,
          instanceId: null, resourceId: null, label: null, capability: null, integrationId: null, generation: null, connected: null },
      ] }
    },
  }
  const engine = createDisplayEvents(pool, observations, {
    now: () => clock,
    resolveKey: async (_, key, capability) => key === 'hall' && capability === 'sensor.state.v1' ? { id: hall, label: 'Hall' }
      : key === 'kitchen' && capability === media ? { id: players.kitchen, label: 'Kitchen' } : undefined,
  })
  const moved = []
  engine.subscribe(id => moved.push(id))
  const at = async ms => { clock = start + ms; await engine.evaluate() }
  const shown = () => engine.navigation(displayId, revisionId, configuration())
  return {
    engine, players, displayId, elsewhere, hall, at, play, events, shown, moved, queries: () => queries,
    covers: () => engine.covers(displayId, revisionId),
    clock: () => clock,
    get revisionId() { return revisionId },
    publish() { revisionId = randomUUID(); engine.invalidate() },
    turn(on) { reactions = on ? {} : { 'media.playing': 'off', 'calendar.starting': 'off' }; engine.invalidate() },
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

test('a revision published during a rotation keeps the page under a new navigation, and Off reactions stop it', async () => {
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

test('a published cover shows media as a cover instead of rotating, lingers 30 seconds, and ignores manual navigation', async () => {
  const f = fleet({ cover: true })
  f.play('kitchen')
  await f.at(0)
  await f.at(holdMs)
  assert.equal(f.shown(), undefined, 'a cover replaces the rotate')
  const [event] = f.covers()
  assert.equal(event.kind, 'media.playing')
  assert.equal(event.pageId, 'playing')
  assert.equal(event.resourceId, f.players.kitchen)
  assert.equal(event.source, 'Kitchen')
  assert.equal(event.urgency, 'normal')
  assert.equal(event.expiresAt, undefined, 'it lasts while playing')
  assert.deepEqual(f.moved, [f.displayId])
  f.engine.manual(f.displayId, f.revisionId, 'small')
  assert.equal(f.covers().length, 1, 'closing a cover is the display’s business')

  f.play('kitchen', 'paused')
  await f.at(10_000)
  assert.equal(f.covers()[0].expiresAt, new Date(Date.parse('2026-11-30T09:00:00Z') + holdMs + mediaEndMs).toISOString(), 'it lingers from when playback was last seen')
  await f.at(holdMs + mediaEndMs - 1)
  assert.equal(f.covers().length, 1)
  await f.at(holdMs + mediaEndMs)
  assert.deepEqual(f.covers(), [])
})

test('a display’s reaction turns a cover into a rotate or off', async () => {
  const f = fleet({ cover: true })
  f.engine.invalidate()
  f.turn(true)
  f.play('kitchen')
  await f.at(0)
  await f.at(holdMs)
  assert.equal(f.covers().length, 1)
  f.turn(false)
  f.play('kitchen')
  await f.at(holdMs + 1000)
  assert.deepEqual(f.covers(), [])
  assert.equal(f.shown(), undefined)
})

test('raised events: an alarm covers every display with the plain cover, a media raise covers its Space only, and resolve ends them', async () => {
  const f = fleet({ cover: true })
  await f.at(0)
  const sink = f.engine.sink(integrationId)
  assert.match(await sink.raise({ id: randomUUID(), kind: 'safety.smoke', key: 'nowhere', dedupe: 'smoke', payload: null }), /sensor\.state\.v1/)
  const smoke = randomUUID()
  assert.equal(await sink.raise({ id: smoke, kind: 'safety.smoke', key: 'hall', dedupe: 'smoke', payload: null, reaction: 'cover' }), undefined)
  await f.at(1000)
  const [here] = f.covers()
  assert.equal(here.id, smoke)
  assert.equal(here.urgency, 'critical')
  assert.equal(here.pageId, null, 'no cover page presents smoke: the plain cover shows')
  assert.equal(here.source, 'Hall')
  assert.equal(f.engine.covers(f.elsewhere.displayId, f.elsewhere.revisionId)[0]?.id, smoke, 'critical kinds reach every Space')

  const playing = randomUUID()
  await sink.raise({ id: playing, kind: 'media.playing', key: 'kitchen', dedupe: 'player', payload: null, reaction: 'cover' })
  await f.at(2000)
  assert.deepEqual(f.covers().map(event => event.id), [playing, smoke], 'newest first')
  assert.equal(f.engine.resources().length, 2, 'both keep their resource in use')
  assert.equal(f.engine.covers(f.elsewhere.displayId, f.elsewhere.revisionId).length, 1, 'the garage doesn’t show the kitchen')

  await sink.resolve(smoke)
  await f.at(3000)
  assert.deepEqual(f.covers().map(event => event.id), [playing], 'smoke has no linger')
  assert.equal(f.engine.resources().length, 1)
  await sink.raise({ id: playing, kind: 'media.playing', key: 'kitchen', dedupe: 'player', payload: null, reaction: 'rotate' })
  await f.at(4000)
  assert.deepEqual(f.covers(), [], 'the integration’s Rotate caps the display’s Cover')
  assert.equal(f.shown().pageId, 'music')
})

test('an Owner’s Off on an alarm keeps that display dark', async () => {
  const f = fleet({ alarm: { 'safety.smoke': 'off' } })
  await f.at(0)
  await f.engine.sink(integrationId).raise({ id: randomUUID(), kind: 'safety.smoke', key: 'hall', dedupe: 'smoke', payload: null })
  await f.at(1000)
  assert.equal(f.covers().length, 1)
  assert.deepEqual(f.engine.covers(f.elsewhere.displayId, f.elsewhere.revisionId), [])
})
