import assert from 'node:assert/strict'
import {
  v1DisplaySettingsDocumentSchema, v1DisplaySettingsSchema, v1DisplaySettingsSubprotocol, v1DisplayStreamSchema, v1DisplaySubprotocol,
  v1RuntimeSettingsSchema,
} from '@haku/contracts'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { test } from 'node:test'
import pg from 'pg'
import { WebSocket } from 'ws'
import { createV1App } from '../src/v1/app.ts'
import { seedV3Builtins } from '../src/v1/modules/widgets/v3-builtins.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { pinMatches } from '../src/v1/modules/displays/settings.ts'
import { appearanceSchedule, sunTimes, zonedTime } from '../src/v1/modules/displays/solar.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'

const database = process.env.HAKU_V1_TEST_DATABASE_URL
const origin = 'https://haku.test'
const password = 'test-display-settings-password'
const minutes = (a, b) => Math.abs(a.getTime() - b.getTime()) / 60000

test('sunrise and sunset match published tables to within a few minutes', () => {
  // London on the 2026 June solstice: sunrise 04:43 BST, sunset 21:21 BST (HM Nautical Almanac Office).
  const london = sunTimes(2026, 6, 21, 51.5074, -0.1278)
  assert.ok(minutes(london.sunrise, new Date('2026-06-21T03:43:00Z')) < 3, london.sunrise.toISOString())
  assert.ok(minutes(london.sunset, new Date('2026-06-21T20:21:00Z')) < 3, london.sunset.toISOString())
  // Singapore near the equator: sunrise about 06:50 and sunset about 18:55 local time all year round.
  const singapore = sunTimes(2026, 11, 30, 1.3521, 103.8198)
  assert.ok(minutes(singapore.sunrise, new Date('2026-11-29T22:50:00Z')) < 15, singapore.sunrise.toISOString())
  assert.ok(minutes(singapore.sunset, new Date('2026-11-30T10:55:00Z')) < 15, singapore.sunset.toISOString())
  // Above the Arctic Circle the sun doesn't set in June or rise in December.
  assert.equal(sunTimes(2026, 6, 21, 69.65, 18.96).allDay, 'light')
  assert.equal(sunTimes(2026, 12, 21, 69.65, 18.96).allDay, 'dark')
})

test('custom switch times are wall-clock times in the household time zone, across DST', () => {
  assert.equal(zonedTime(2026, 11, 30, '07:00', 'Asia/Singapore').toISOString(), '2026-11-29T23:00:00.000Z')
  assert.equal(zonedTime(2026, 3, 29, '07:00', 'Europe/London').toISOString(), '2026-03-29T06:00:00.000Z')
  assert.equal(zonedTime(2026, 3, 28, '07:00', 'Europe/London').toISOString(), '2026-03-28T07:00:00.000Z')
  const schedule = appearanceSchedule({ kind: 'custom', lightAt: '06:30', darkAt: '20:15', timeZone: 'Asia/Singapore' }, new Date('2026-11-30T17:00:00Z'))
  // 17:00 UTC is already 1 December in Singapore.
  assert.equal(schedule.days[0].date, '2026-12-01')
  assert.equal(schedule.days.length, 7)
  assert.equal(schedule.days[0].lightAt, '2026-11-30T22:30:00.000Z')
})

test('settings fill in defaults and reject values outside the agreed ranges', () => {
  const defaults = v1DisplaySettingsSchema.parse({})
  assert.equal(defaults.appearance.mode, 'dark')
  assert.equal(defaults.surface, 'solid')
  assert.equal(defaults.idleReturnSeconds, 60)
  assert.equal(defaults.screenSaver.enabled, false)
  assert.equal(v1DisplaySettingsSchema.parse({ keyColor: '#ABCDEF' }).keyColor, '#abcdef')
  assert.equal(defaults.background, null)
  // Retired settings, such as Fill screen, are dropped when read.
  assert.ok(!('fill' in v1DisplaySettingsSchema.parse({ fill: 'screen' })))
  for (const bad of [{ brightness: 20 }, { brightness: 52 }, { idleReturnSeconds: 5 }, { cornerScale: 0.6 }, { appearance: { mode: 'sepia' } }, { extra: true }]) {
    assert.equal(v1DisplaySettingsSchema.safeParse(bad).success, false, JSON.stringify(bad))
  }
})

test('display settings live on the server, apply live and keep the PIN to the Owner', { skip: !database }, async t => {
  const suffix = randomBytes(8).toString('hex')
  const name = `haku_settings_${suffix}`
  const role = `haku_settings_serve_${suffix}`
  const rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let pool
  let app
  t.after(async () => {
    try {
      await app?.close()
      await pool?.end()
      await dropTestDatabase(admin, name, role)
    } finally { await admin.end() }
  })
  await admin.query(`CREATE DATABASE ${name}`)
  await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${rolePassword}'`)
  const url = new URL(database)
  url.pathname = '/' + name
  const migration = await acquireV1Database(url.href, 'migrate', () => {})
  try { await migrateV1Schema(migration.client, await readV1Migrations(), role) }
  finally { await migration.close() }
  url.username = role
  url.password = rolePassword
  pool = new pg.Pool({ connectionString: url.href })
  await seedV3Builtins(pool)
  // Dropping the test database ends any connection still open; that must not fail the test.
  pool.on('error', () => undefined)
  const code = opaqueToken()
  app = createV1App(() => true, false, { pool, origin, cursorKey: randomBytes(32), setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 } })

  let ownerCookie
  async function call(method, path, payload, status = 200, cookie = ownerCookie) {
    const response = await app.inject({ method, url: '/api/v1' + path, payload, headers: { origin, 'x-haku-widget-format': '3', ...(cookie ? { cookie } : {}) } })
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.body)
    return response
  }
  const body = async (...args) => (await call(...args)).json()
  const cookie = response => response.headers['set-cookie'].split(';')[0]
  ownerCookie = cookie(await call('POST', '/auth/bootstrap', { code, username: 'Owner', password }, 201))
  const spaceId = (await body('GET', '/spaces')).items[0].id
  const otherSpace = (await body('POST', '/spaces', { name: 'Private' }, 201)).id
  const invite = await body('POST', '/invitations', { spaceIds: [spaceId] }, 201)
  const editor = cookie(await call('POST', '/auth/invitations/redeem', { code: invite.code, username: 'Editor', password }, 201, ''))
  const display = await body('POST', '/spaces/' + spaceId + '/displays', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Kitchen' }, 201)
  const hidden = await body('POST', '/spaces/' + otherSpace + '/displays', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Study' }, 201)
  const path = '/displays/' + display.id + '/settings'

  // A display that has never been saved has the defaults at version 0, with a custom-times schedule.
  const initial = v1DisplaySettingsDocumentSchema.parse(await body('GET', path, undefined, 200, editor))
  assert.equal(initial.version, 0)
  assert.equal(initial.pinSet, false)
  assert.equal(initial.viewport, null)
  assert.equal(initial.schedule.source, 'custom')
  assert.deepEqual(initial.settings, v1DisplaySettingsSchema.parse({}))
  await call('GET', '/displays/' + hidden.id + '/settings', undefined, 404, editor)

  // An Editor of the Space can change settings; versions are checked.
  const glass = { ...initial.settings, surface: 'glass', appearance: { ...initial.settings.appearance, mode: 'automatic' }, brightness: 70 }
  const saved = await body('PUT', path, { expectedVersion: 0, settings: glass }, 200, editor)
  assert.equal(saved.version, 1)
  assert.equal(saved.settings.surface, 'glass')
  assert.equal((await body('PUT', path, { expectedVersion: 0, settings: glass }, 409, editor)).code, 'SETTINGS_CHANGED')
  await call('PUT', path, { expectedVersion: 1, settings: { ...glass, brightness: 12 } }, 400, editor)
  // A screen saver needs a Full Page widget that needs no resources: Typography clock has one, Light doesn't.
  const builtins = (await body('GET', '/widgets?limit=100')).items
  const clock = builtins.find(item => item.key === 'haku.typography-clock')
  const light = builtins.find(item => item.key === 'haku.light')
  const saverWith = widget => ({ ...glass, screenSaver: { enabled: true, idleMinutes: 5, widget: { definitionId: widget.definitionId ?? widget.id, settings: {} } } })
  assert.equal((await body('PUT', path, { expectedVersion: 1, settings: saverWith(light) }, 422, editor)).code, 'INVALID_SETTINGS')
  assert.equal((await body('PUT', path, { expectedVersion: 1, settings: { ...glass, screenSaver: { enabled: true, idleMinutes: 5, widget: null } } }, 422, editor)).code, 'INVALID_SETTINGS')

  // Only the Owner sets the PIN. The display gets a verifier it can check offline.
  await call('PUT', path + '/pin', { pin: '2468' }, 403, editor)
  await call('PUT', path + '/pin', { pin: '12' }, 400)
  const locked = await body('PUT', path + '/pin', { pin: '2468' })
  assert.equal(locked.pinSet, true)
  assert.equal(locked.version, 2)
  assert.ok(!JSON.stringify(locked).includes('hash'))

  // Pair the display.
  const link = await body('POST', '/displays/' + display.id + '/pairing-links', undefined, 201)
  const pairing = cookie(await call('POST', '/pairings/redeem', {
    displayId: display.id, code: new URLSearchParams(new URL(link.pairingUrl).hash.slice(1)).get('pair'),
  }, 201, ''))
  const runtime = v1RuntimeSettingsSchema.parse(await body('GET', '/runtime/settings', undefined, 200, pairing))
  assert.equal(runtime.version, 2)
  assert.equal(runtime.settings.surface, 'glass')
  assert.ok(await pinMatches('2468', runtime.pin))
  assert.ok(!(await pinMatches('1357', runtime.pin)))
  await call('GET', '/runtime/settings', undefined, 401, editor)

  // Local values from before ADR-030 are ignored once settings were saved anywhere.
  const ignored = await body('POST', '/runtime/settings/import', { brightness: 45, fill: 'screen' }, 200, pairing)
  assert.equal(ignored.settings.brightness, 70)
  assert.ok(!('fill' in ignored.settings))

  // The display changes its own settings, audited as the pairing.
  const fromDevice = await body('PUT', '/runtime/settings', { expectedVersion: 2, settings: { ...runtime.settings, brightness: 55 } }, 200, pairing)
  assert.equal(fromDevice.version, 3)
  assert.equal((await body('GET', path)).settings.brightness, 55)
  assert.equal((await body('GET', path)).pinSet, true, 'saving settings keeps the PIN')
  const audit = (await body('GET', '/owner/audit')).items.map(item => [item.action, item.actorType])
  assert.deepEqual(audit.slice(0, 3), [['display.settings', 'pairing'], ['pairing.redeem', 'pairing'], ['pairing.link', 'owner']])
  assert.ok(audit.some(([action, actor]) => action === 'display.pin.set' && actor === 'owner'))

  assert.ok(audit.some(([action, actor]) => action === 'display.settings' && actor === 'editor'))

  // The display reports its viewport for Studio.
  await call('POST', '/runtime/viewport', { widthCssPx: 1024, heightCssPx: 600 }, 204, pairing)
  const reported = await body('GET', path)
  assert.deepEqual([reported.viewport.widthCssPx, reported.viewport.heightCssPx], [1024, 600])

  // Calibration (ADR-028): a display created without a screen size gets one from its first calibration.
  const bare = await body('POST', '/spaces/' + spaceId + '/displays', { name: 'Porch' }, 201)
  assert.deepEqual((await body('GET', '/displays/' + bare.id + '/draft')).configuration.profiles, {})
  const bareLink = await body('POST', '/displays/' + bare.id + '/pairing-links', undefined, 201)
  const barePairing = cookie(await call('POST', '/pairings/redeem', {
    displayId: bare.id, code: new URLSearchParams(new URL(bareLink.pairingUrl).hash.slice(1)).get('pair'),
  }, 201, ''))
  const calibrated = await body('POST', '/runtime/calibration', { widthCssPx: 1024, heightCssPx: 600 }, 200, barePairing)
  assert.equal(calibrated.orientation, 'landscape')
  assert.deepEqual([calibrated.profile.widthCssPx, calibrated.profile.heightCssPx, calibrated.profile.zoom, calibrated.unplaced], [1024, 600, 100, 0])
  const bareDraft = await body('GET', '/displays/' + bare.id + '/draft')
  assert.equal(bareDraft.version, calibrated.version)
  assert.equal(bareDraft.configuration.defaultOrientation, 'landscape')
  assert.deepEqual(bareDraft.configuration.pages[0].layouts.landscape, { type: 'grid', placements: [] })
  // Recalibrating moves widgets with the grid: one at the right edge stays at the right edge of a smaller screen.
  // A widget too big for the new grid moves to Unplaced. The other orientation is added, not swapped.
  const page = bareDraft.configuration.pages[0]
  const widgetId = '44444444-4444-4444-8444-444444444444'
  const bigId = '66666666-6666-4666-8666-666666666666'
  page.widgets = [{ id: widgetId, definitionId: '55555555-5555-4555-8555-555555555555', bindings: {}, settings: {} },
    { id: bigId, definitionId: '55555555-5555-4555-8555-555555555555', bindings: {}, settings: {} }]
  page.layouts.landscape.placements = [{ instanceId: widgetId, col: calibrated.profile.cols - 2, row: 0, cols: 2, rows: 2 },
    { instanceId: bigId, col: 0, row: 0, cols: calibrated.profile.cols, rows: 2 }]
  await call('PUT', '/displays/' + bare.id + '/draft', { expectedVersion: bareDraft.version, configuration: bareDraft.configuration }, 200)
  const smaller = await body('POST', '/runtime/calibration', { widthCssPx: 800, heightCssPx: 480 }, 200, barePairing)
  assert.equal(smaller.unplaced, 1)
  const remapped = (await body('GET', '/displays/' + bare.id + '/draft')).configuration.pages[0].layouts.landscape.placements
  assert.deepEqual(remapped, [{ instanceId: widgetId, col: smaller.profile.cols - 2, row: 0, cols: 2, rows: 2 }])
  const portrait = await body('POST', '/runtime/calibration', { widthCssPx: 600, heightCssPx: 1024 }, 200, barePairing)
  assert.equal(portrait.orientation, 'portrait')
  const both = (await body('GET', '/displays/' + bare.id + '/draft')).configuration
  assert.deepEqual([both.defaultOrientation, Object.keys(both.profiles).sort()], ['landscape', ['landscape', 'portrait']])
  assert.equal(both.pages[0].widgets.length, 2)
  const calibrations = await body('GET', '/owner/audit')
  assert.ok(calibrations.items.some(item => item.action === 'display.calibrate' && item.actorType === 'pairing'))

  // A fresh display takes its local values once.
  const second = await body('POST', '/spaces/' + spaceId + '/displays', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Hall' }, 201)
  const secondLink = await body('POST', '/displays/' + second.id + '/pairing-links', undefined, 201)
  const secondPairing = cookie(await call('POST', '/pairings/redeem', {
    displayId: second.id, code: new URLSearchParams(new URL(secondLink.pairingUrl).hash.slice(1)).get('pair'),
  }, 201, ''))
  const imported = await body('POST', '/runtime/settings/import', { brightness: 45, fill: 'screen', idleReturnSeconds: 300 }, 200, secondPairing)
  assert.deepEqual([imported.version, imported.settings.brightness, imported.settings.idleReturnSeconds], [1, 45, 300])
  assert.ok(!('fill' in imported.settings))
  assert.equal((await body('POST', '/runtime/settings/import', { brightness: 90 }, 200, secondPairing)).settings.brightness, 45)

  // Event reactions (HAK-326): anyone sets a normal kind; only the Owner turns an alarm off, and an alarm never rotates.
  const hall = '/displays/' + second.id + '/settings'
  const reacting = reactions => ({ ...imported.settings, reactions })
  const media = await body('PUT', hall, { expectedVersion: 1, settings: reacting({ 'media.playing': 'rotate' }) }, 200, editor)
  assert.deepEqual(media.settings.reactions, { 'media.playing': 'rotate' })
  assert.equal((await body('PUT', hall, { expectedVersion: 2, settings: reacting({ 'safety.smoke': 'off' }) }, 403, editor)).code, 'OWNER_REQUIRED')
  assert.equal((await body('PUT', hall, { expectedVersion: 2, settings: reacting({ 'safety.smoke': 'rotate' }) }, 422)).issues[0].code, 'CRITICAL_COVER_ONLY')
  const dark = await body('PUT', hall, { expectedVersion: 2, settings: reacting({ 'safety.smoke': 'off' }) })
  assert.equal(dark.settings.reactions['safety.smoke'], 'off')
  // The display keeps the Owner's choice when it saves something else, but can't make that choice itself.
  const kept = await body('PUT', '/runtime/settings', { expectedVersion: 3, settings: { ...dark.settings, brightness: 60 } }, 200, secondPairing)
  assert.equal(kept.settings.reactions['safety.smoke'], 'off')
  await call('PUT', '/runtime/settings', { expectedVersion: 4, settings: { ...kept.settings, reactions: {} } }, 200, secondPairing)
  await call('PUT', '/runtime/settings', { expectedVersion: 5, settings: { ...kept.settings, reactions: { 'safety.smoke': 'off' } } }, 403, secondPairing)

  // The household location is the Owner's, and switches Automatic to sunrise and sunset.
  await call('PUT', '/household/location', { label: 'Home', latitude: 1.35, longitude: 103.82, timeZone: 'Asia/Singapore' }, 403, editor)
  assert.equal((await body('PUT', '/household/location', { label: 'Home', latitude: 1.35, longitude: 103.82, timeZone: 'Mars/Olympus' }, 400)).code, 'INVALID_INPUT')
  const household = await body('PUT', '/household/location', { label: 'Home', latitude: 1.35, longitude: 103.82, timeZone: 'Asia/Singapore' })
  assert.equal(household.timeZone, 'Asia/Singapore')
  assert.equal((await body('GET', '/household', undefined, 200, editor)).location.label, 'Home')
  const located = await body('GET', '/runtime/settings', undefined, 200, pairing)
  assert.equal(located.schedule.source, 'location')
  assert.equal(located.schedule.timeZone, 'Asia/Singapore')
  assert.equal(located.householdVersion, household.version)
  const sunrise = new Date(located.schedule.days[0].lightAt)
  const local = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Singapore', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(sunrise)
  assert.match(local, /^0[67]:/)

  // Household formats (ADR-040) are the Owner's, start on Automatic and reach displays with their settings.
  assert.deepEqual(household.formats, { locale: null, hourCycle: 'auto', units: 'auto', weekStart: 'auto' })
  const { sun, ...zoneAndFormats } = located.household
  assert.deepEqual(zoneAndFormats, { timeZone: 'Asia/Singapore', formats: household.formats })
  // HAK-322: with a location, a week of local sunrises and sunsets for the v3 $sun scope, starting today.
  assert.equal(sun.length, 7)
  assert.equal(sun[0].rising, located.schedule.days[0].lightAt)
  await call('PUT', '/household/formats', { locale: 'en-SG', hourCycle: 'h12', units: 'imperial' }, 403, editor)
  assert.equal((await body('PUT', '/household/formats', { locale: 'not a tag!', hourCycle: 'h12', units: 'metric' }, 400)).code, 'INVALID_INPUT')
  assert.equal((await body('PUT', '/household/formats', { locale: 'en-SG', hourCycle: 'h24', units: 'metric' }, 400)).code, 'INVALID_INPUT')
  assert.equal((await body('PUT', '/household/formats', { locale: 'en-SG', hourCycle: 'h12', units: 'metric', weekStart: 'friday' }, 400)).code, 'INVALID_INPUT')
  const formatted = await body('PUT', '/household/formats', { locale: 'en-sg', hourCycle: 'h12', units: 'imperial', weekStart: 'sunday' })
  assert.deepEqual(formatted.formats, { locale: 'en-SG', hourCycle: 'h12', units: 'imperial', weekStart: 'sunday' })
  assert.equal(formatted.version, household.version + 1)
  assert.deepEqual((await body('GET', '/runtime/settings', undefined, 200, pairing)).household.formats, formatted.formats)
  await body('PUT', '/household/formats', { locale: null, hourCycle: 'auto', units: 'auto' })

  // A household with a location keeps a time zone; one without can go back to the server's.
  assert.equal((await body('PUT', '/household/time-zone', { timeZone: null }, 409)).code, 'LOCATION_NEEDS_TIME_ZONE')
  await call('PUT', '/household/time-zone', { timeZone: 'Europe/London' }, 403, editor)
  const zoned = await body('PUT', '/household/time-zone', { timeZone: 'Europe/London' })
  assert.deepEqual([zoned.timeZone, zoned.timeZoneSet, zoned.location.timeZone], ['Europe/London', true, 'Europe/London'])
  await body('PUT', '/household/location', { label: 'Home', latitude: 1.35, longitude: 103.82, timeZone: 'Asia/Singapore' })
  const relocated = await body('GET', '/household')
  household.version = relocated.version

  // Settings frames go only to displays that offer the settings subprotocol, after the first sync.
  await app.listen({ port: 0, host: '127.0.0.1' })
  const address = app.server.address()
  const open = protocols => new WebSocket(`ws://127.0.0.1:${address.port}/api/v1/runtime/stream`, protocols, { headers: { origin, 'x-haku-widget-format': '3', cookie: pairing } })
  const frames = socket => {
    const received = []
    socket.on('message', data => received.push(v1DisplayStreamSchema.parse(JSON.parse(String(data)))))
    return received
  }
  const until = async (check, label) => {
    for (let index = 0; index < 250; index++) {
      if (check()) return
      await new Promise(resolve => setTimeout(resolve, 20))
    }
    assert.fail(label)
  }
  const modern = open([v1DisplaySettingsSubprotocol, v1DisplaySubprotocol])
  const legacy = open([v1DisplaySubprotocol])
  await Promise.all([once(modern, 'open'), once(legacy, 'open')])
  assert.equal(modern.protocol, v1DisplaySettingsSubprotocol)
  assert.equal(legacy.protocol, v1DisplaySubprotocol)
  const modernFrames = frames(modern)
  const legacyFrames = frames(legacy)
  await until(() => modernFrames.some(frame => frame.type === 'settings') && legacyFrames.length > 0, 'first frames')
  assert.equal(modernFrames[0].type, 'sync')
  assert.deepEqual(modernFrames.find(frame => frame.type === 'settings'), { v: 1, seq: 2, type: 'settings', version: 3, householdVersion: household.version })
  await body('PUT', path, { expectedVersion: 3, settings: { ...runtime.settings, brightness: 85 } }, 200, editor)
  await until(() => modernFrames.some(frame => frame.type === 'settings' && frame.version === 4), 'settings change frame')
  const unlocated = await body('DELETE', '/household/location')
  await until(() => modernFrames.some(frame => frame.type === 'settings' && frame.householdVersion === household.version + 1), 'household frame')
  // Clearing the location keeps the time zone, which can then go back to the server's.
  assert.deepEqual([unlocated.location, unlocated.timeZone, unlocated.timeZoneSet], [null, 'Asia/Singapore', true])
  assert.equal((await body('PUT', '/household/time-zone', { timeZone: null })).timeZoneSet, false)
  assert.ok(legacyFrames.every(frame => frame.type !== 'settings'))
  modern.close()
  legacy.close()
  await Promise.all([once(modern, 'close'), once(legacy, 'close')])

  // Clearing the PIN removes the verifier.
  const cleared = await body('DELETE', path + '/pin')
  assert.equal(cleared.pinSet, false)
  assert.equal((await body('GET', '/runtime/settings', undefined, 200, pairing)).pin, null)

  // The screen saver's widget settings must fit what the widget declares, as a published widget's do (ADR-035).
  const withSaverSettings = settings => ({ ...glass, screenSaver: { enabled: true, idleMinutes: 5, widget: { definitionId: clock.definitionId ?? clock.id, settings } } })
  const unknownKey = await body('PUT', path, { expectedVersion: (await body('GET', path)).version, settings: withSaverSettings({ nonsense: true }) }, 422, editor)
  assert.equal(unknownKey.code, 'INVALID_SETTINGS')
  assert.deepEqual(unknownKey.issues.map(issue => [issue.path, issue.code]), [['/settings/screenSaver/widget/settings/nonsense', 'INVALID_WIDGET_SETTING']])
  const wrongType = await body('PUT', path, { expectedVersion: (await body('GET', path)).version, settings: withSaverSettings({ hourCycle: 'not-a-cycle' }) }, 422, editor)
  assert.deepEqual(wrongType.issues.map(issue => issue.code), ['INVALID_WIDGET_SETTING'])

  // The display gets the screen saver widget's package with its settings, to show it offline.
  const current = await body('GET', path)
  await body('PUT', path, { expectedVersion: current.version, settings: { ...current.settings, screenSaver: saverWith(clock).screenSaver } }, 200, editor)
  const saver = v1RuntimeSettingsSchema.parse(await body('GET', '/runtime/settings', undefined, 200, pairing)).screenSaver
  assert.equal(saver.package.key, 'haku.typography-clock')
  assert.ok(saver.package.layouts.some(layout => layout.footprint === 'page'))
  assert.equal(runtime.screenSaver, null)

  // Saved widget settings must fit what the widget declares (ADR-035).
  const modes = ['heat', 'cool', 'auto'].map(value => ({ value, label: value }))
  const manifest = {
    formatVersion: 3, kind: 'widget', key: 'fixture.declared-modes', release: '1.0.0', title: 'Declared modes', inputs: {},
    settings: {
      modes: { kind: 'list', label: 'Modes', options: modes, max: 4, default: ['heat'] },
      label: { kind: 'text', label: 'Label', default: 'Climate' },
      pinned: { kind: 'toggle', label: 'Pinned', default: false },
    },
    layouts: [{ footprint: '2x2', root: { type: 'text', text: { ref: '$settings.label' } } }],
  }
  const staged = await body('POST', '/widgets/imports', manifest, 201)
  await call('PUT', '/widgets/' + staged.definitionId + '/active', { versionId: staged.id, expectedActiveVersionId: null }, 200)
  const checked = await body('POST', '/spaces/' + spaceId + '/displays', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Declared' }, 201)
  const checkedPath = '/displays/' + checked.id
  const checkedDraft = await body('GET', checkedPath + '/draft')
  const instanceId = '77777777-7777-4777-8777-777777777777'
  let draftVersion = checkedDraft.version
  const publishWith = async settings => {
    const configuration = structuredClone(checkedDraft.configuration)
    configuration.pages[0].widgets = [{ id: instanceId, definitionId: staged.definitionId, settings, bindings: {} }]
    configuration.pages[0].layouts.landscape.placements = [{ instanceId, col: 0, row: 0, cols: 2, rows: 2 }]
    draftVersion = (await body('PUT', checkedPath + '/draft', { expectedVersion: draftVersion, configuration }, 200, editor)).version
    return app.inject({
      method: 'POST', url: '/api/v1' + checkedPath + '/publications', headers: { origin, 'x-haku-widget-format': '3', cookie: editor },
      payload: { expectedVersion: draftVersion, expectedRevisionId: null },
    })
  }
  const rejected = async (key, value) => {
    const response = await publishWith({ [key]: value })
    assert.equal(response.statusCode, 422, key + ' ' + JSON.stringify(value) + ' ' + response.body)
    assert.deepEqual(response.json().issues.map(found => [found.path.split('/settings/')[1], found.code]), [[key, 'INVALID_WIDGET_SETTING']])
  }
  for (const value of [['heat', 'heat'], ['heat', 'cool', 'auto', 'heat', 'cool'], ['steam'], 'heat']) await rejected('modes', value)
  await rejected('pinned', 'yes')
  await rejected('undeclared', 'anything')
  const accepted = await publishWith({ modes: ['heat', 'cool'], pinned: true })
  assert.equal(accepted.statusCode, 201, accepted.body)

  // A display unpairs itself from its settings page (ADR-029); the pairing then reads as revoked.
  const unpaired = await call('DELETE', '/runtime/session', undefined, 204, pairing)
  assert.match(unpaired.headers['set-cookie'], /Max-Age=0|Expires=Thu, 01 Jan 1970/)
  assert.equal((await body('GET', '/runtime/session', undefined, 410, pairing)).code, 'PAIRING_REVOKED')
})
