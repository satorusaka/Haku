import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import pg from 'pg'
import sharp from 'sharp'
import { v1RuntimeSnapshotSchema } from '@haku/contracts'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { readBundledExtensions, syncBundledExtension } from '../src/v1/modules/extensions/bundled.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { createRuntimeCommands } from '../src/v1/modules/runtime/commands.ts'
import { createDisplayEvents } from '../src/v1/modules/display-events/engine.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { seedBuiltins } from '../src/v1/modules/widgets/builtins.ts'
import { dropTestDatabase } from '../test-support/database.mjs'
import { fakeHomeAssistant } from '../test-support/fake-ha-v1.mjs'
import { pairDisplay } from '../test-support/pairing.mjs'

const origin = 'https://haku.test'
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const password = 'test-only-media-widgets-password'
const address = Object.values(networkInterfaces()).flat().find(item =>
  item?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address))?.address

test('built-in Media and Calendar widgets show Home Assistant players and calendars, with artwork through the server, and Smart rotate shows them', { skip: !database || !address, timeout: 30000 }, async t => {
  const suffix = randomBytes(8).toString('hex')
  const name = 'haku_media_widgets_' + suffix
  const role = 'haku_media_widgets_' + suffix
  const rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let pool, app, lifecycle, commands
  t.after(async () => {
    await commands?.close()
    await lifecycle?.close()
    await app?.close()
    await pool?.end()
    try { await dropTestDatabase(admin, name, role) } finally { await admin.end() }
  })
  await admin.query('CREATE DATABASE ' + name)
  await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${rolePassword}'`)
  const url = new URL(database)
  url.pathname = '/' + name
  const migration = await acquireV1Database(url.href, 'migrate', () => {})
  try { await migrateV1Schema(migration.client, await readV1Migrations(), role) }
  finally { await migration.close() }
  url.username = role
  url.password = rolePassword
  pool = new pg.Pool({ connectionString: url.href })
  await seedBuiltins(pool)

  const fixture = await fakeHomeAssistant(t, address)
  const playerId = randomUUID().replaceAll('-', '')
  const calendarId = randomUUID().replaceAll('-', '')
  const picture = '/api/media_player_proxy/media_player.kitchen?cache=4f2a&token=secret-token'
  fixture.states = [...fixture.states, {
    entity_id: 'media_player.kitchen', state: 'playing', last_updated: new Date().toISOString(),
    attributes: {
      friendly_name: 'Kitchen speaker', supported_features: 1 | 4 | 16 | 32 | 16384, volume_level: 0.35, media_title: 'Blue in Green', media_artist: 'Miles Davis',
      entity_picture: picture,
    },
  }, { entity_id: 'calendar.family', state: 'off', last_updated: new Date().toISOString(), attributes: { friendly_name: 'Family' } }]
  fixture.registry = [...fixture.registry,
    { id: playerId, entity_id: 'media_player.kitchen', disabled_by: null },
    { id: calendarId, entity_id: 'calendar.family', disabled_by: null },
  ]
  const soon = Date.now() + 3600_000
  fixture.serviceReply = call => call.domain === 'calendar'
    ? { success: true, result: { context: {}, response: { 'calendar.family': { events: [
      { summary: 'Dinner', start: new Date(soon).toISOString(), end: new Date(soon + 3600_000).toISOString() },
    ] } } } }
    : { success: true, result: {} }
  fixture.playerToken = 'secret-token'
  fixture.images.set(picture, {
    type: 'image/png', body: await sharp({ create: { width: 900, height: 900, channels: 3, background: { r: 20, g: 40, b: 200 } } }).png().toBuffer(),
  })

  await syncBundledExtension(pool, (await readBundledExtensions()).find(({ manifest }) => manifest.id === 'haku.home-assistant'))
  lifecycle = createIntegrationLifecycle(pool, randomBytes(32), {})
  commands = createRuntimeCommands(pool, lifecycle, () => assert.fail('Command worker failed.'), (displayId, revisionId) => smartRotate.covers(displayId, revisionId))
  // Smart rotate runs on a test clock and is evaluated by hand.
  let clock = Date.now()
  const smartRotate = createDisplayEvents(pool, lifecycle.observations, { now: () => clock })
  const code = opaqueToken()
  app = createV1App(() => true, process.env.HAKU_TEST_LOG === '1', {
    pool, origin, cursorKey: randomBytes(32), integrations: lifecycle, commands, displayEvents: smartRotate, setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 },
  })
  await lifecycle.start()
  await commands.start()
  const inject = (method, path, payload, cookie) => app.inject({ method, url: path.startsWith('/api/') ? path : '/api/v1' + path, payload, headers: { origin, 'x-haku-widget-format': '1', ...(cookie ? { cookie } : {}) } })
  const login = await inject('POST', '/auth/bootstrap', { code, username: 'Owner', password })
  const ownerCookie = login.headers['set-cookie'].split(';')[0]
  async function owner(method, path, payload, status = 200) {
    const response = await inject(method, path, payload, ownerCookie)
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.body)
    return response.body ? response.json() : undefined
  }
  async function waitFor(poll) {
    for (let tick = 0; tick < 200; tick++) {
      const result = await poll()
      if (result) return result
      await sleep(25)
    }
    assert.fail('The expected state was not reached.')
  }

  const extensionId = (await owner('GET', '/integration-providers')).items.find(item => item.title === 'Home Assistant').id
  const integration = await owner('POST', '/integrations', { name: 'Home', kind: 'extension', extensionId, endpoint: fixture.origin, credential: fixture.credential }, 201)
  const resources = await waitFor(async () => {
    const { items } = await owner('GET', `/integrations/${integration.id}/resources`)
    // The speaker's volume is a part of its own (ADR-036).
    return items.length === 4 && items.every(item => item.availability === 'ready') && items
  })
  const player = resources.find(item => item.label === 'Kitchen speaker')
  const family = resources.find(item => item.label === 'Family')
  assert.deepEqual(player.capabilities, ['media.playback.v1'])
  assert.deepEqual(family.capabilities, ['calendar.events.v1', 'calendar.range.v1'])

  const widgets = (await owner('GET', '/widgets?limit=1000')).items
  const media = widgets.find(item => item.key === 'haku.media')
  const calendar = widgets.find(item => item.key === 'haku.up-next')
  assert.ok(media && calendar, 'both built-ins are installed')
  const space = await owner('POST', '/spaces', { name: 'Kitchen' }, 201)
  const display = await owner('POST', `/spaces/${space.id}/displays`, { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Kitchen screen' }, 201)
  const displayPath = '/displays/' + display.id
  const configuration = (await owner('GET', displayPath + '/draft')).configuration
  const mediaId = randomUUID()
  const calendarInstance = randomUUID()
  configuration.pages[0].widgets.push(
    { id: mediaId, definitionId: media.id, bindings: { player: player.id }, settings: {} },
    { id: calendarInstance, definitionId: calendar.id, bindings: { schedule: [family.id] }, settings: {} },
  )
  configuration.pages[0].layouts.landscape.placements.push(
    { instanceId: mediaId, col: 0, row: 0, cols: 4, rows: 2 }, { instanceId: calendarInstance, col: 0, row: 2, cols: 4, rows: 2 },
  )
  await owner('PUT', displayPath + '/draft', { expectedVersion: 0, configuration })
  const revisionId = (await owner('POST', displayPath + '/publications', { expectedVersion: 1, expectedRevisionId: null }, 201)).id

  const paired = await pairDisplay(app, { origin, ownerCookie, displayId: display.id })
  const device = paired.headers['set-cookie'].split(';')[0]
  // The player is asked for its state once a published widget uses it.
  const snapshot = await waitFor(async () => {
    const read = v1RuntimeSnapshotSchema.parse((await inject('GET', '/runtime/snapshot?revisionId=' + revisionId, undefined, device)).json())
    return read.widgets.find(widget => widget.instanceId === mediaId).inputs.player.value && read
  })
  const byInstance = id => snapshot.widgets.find(widget => widget.instanceId === id)
  const playing = byInstance(mediaId).inputs.player.value
  assert.equal(playing.title, 'Blue in Green')
  assert.equal(playing.volume, 35)
  assert.equal(playing.supports.setVolume, true)
  assert.match(playing.artwork, new RegExp(`^/api/v1/runtime/pictures/${player.id}\\?v=[0-9a-f]{16}$`))
  assert.ok(!JSON.stringify(snapshot).includes('secret-token') && !JSON.stringify(snapshot).includes('media_player_proxy'),
    'the display never sees the provider reference')
  assert.deepEqual(byInstance(mediaId).availableActions.map(item => item.action), ['next', 'pause', 'play', 'previous', 'setPower', 'setRepeat', 'setShuffle', 'setSource', 'setVolume'])
  // Calendar widgets read their range on request (HAK-322); the snapshot carries the binding.
  assert.deepEqual(snapshot.configuration.pages[0].widgets.find(widget => widget.id === calendarInstance).bindings, { schedule: [family.id] })

  // The artwork route serves the display's own media resource at its current version, re-encoded as WebP.
  const artwork = await inject('GET', playing.artwork, undefined, device)
  assert.equal(artwork.statusCode, 200, artwork.body)
  assert.equal(artwork.headers['content-type'], 'image/webp')
  assert.match(artwork.headers['cache-control'], /immutable/)
  const metadata = await sharp(artwork.rawPayload).metadata()
  assert.deepEqual([metadata.format, metadata.width], ['webp', 512])
  assert.equal(fixture.httpRequests.filter(item => item.path === picture).length, 1)
  assert.equal((await inject('GET', playing.artwork, undefined, device)).statusCode, 200)
  assert.equal(fixture.httpRequests.filter(item => item.path === picture).length, 1, 'the second request is served from memory')
  assert.equal((await inject('GET', playing.artwork.replace(/v=.*/, 'v=0000000000000000'), undefined, device)).statusCode, 404)
  assert.equal((await inject('GET', `/api/v1/runtime/pictures/${family.id}?v=0000000000000000`, undefined, device)).statusCode, 404)
  assert.equal((await inject('GET', playing.artwork)).statusCode, 401)
  assert.equal((await inject('GET', playing.artwork, undefined, ownerCookie)).statusCode, 401, 'the display route is only for paired displays')

  // Studio's editor preview gets the Space's artwork route, which a session that can edit the Space loads.
  const preview = (await owner('GET', `/spaces/${space.id}/resources?values=true`)).items.find(item => item.id === player.id)
  const editorArtwork = preview.values['media.playback.v1'].artwork
  assert.equal(editorArtwork, `/api/v1/spaces/${space.id}/pictures/${player.id}?v=${playing.artwork.split('v=')[1]}`)
  const editorPicture = await inject('GET', editorArtwork, undefined, ownerCookie)
  assert.equal(editorPicture.statusCode, 200, editorPicture.body)
  assert.equal(editorPicture.headers['content-type'], 'image/webp')
  assert.equal(fixture.httpRequests.filter(item => item.path === picture).length, 1, 'Studio shares the display cache')
  assert.equal((await inject('GET', editorArtwork)).statusCode, 401)
  assert.equal((await inject('GET', editorArtwork, undefined, device)).statusCode, 401)
  assert.equal((await inject('GET', editorArtwork.replace(/v=.*/, 'v=0000000000000000'), undefined, ownerCookie)).statusCode, 404)
  assert.equal((await inject('GET', `/api/v1/spaces/${randomUUID()}/pictures/${player.id}?v=${playing.artwork.split('v=')[1]}`, undefined, ownerCookie)).statusCode, 404)

  // The Overview's live display uses the Owner's route.
  const live = (await owner('GET', `/owner/displays/${display.id}/live`)).snapshot
  const overviewArtwork = live.widgets.find(widget => widget.instanceId === mediaId).inputs.player.value.artwork
  assert.match(overviewArtwork, new RegExp(`^/api/v1/owner/pictures/${player.id}\\?v=[0-9a-f]{16}$`))
  assert.equal((await inject('GET', overviewArtwork, undefined, ownerCookie)).statusCode, 200)
  assert.equal((await inject('GET', overviewArtwork, undefined, device)).statusCode, 401)
  // Studio names the revision whose packages it has, and gets the live values without them (HAK-700).
  const { definitions, ...values } = live
  assert.ok(definitions.length)
  assert.deepEqual((await owner('GET', `/owner/displays/${display.id}/live?known=${live.revisionId}`)).snapshot, values)
  assert.deepEqual((await owner('GET', `/owner/displays/${display.id}/live?known=${randomUUID()}`)).snapshot, live)

  // Media controls run through Home Assistant.
  const commandId = randomUUID()
  const sent = await inject('POST', '/runtime/commands', { commandId, revisionId, instanceId: mediaId, inputKey: 'player', action: 'next', args: {} }, device)
  assert.equal(sent.statusCode, 202, sent.body)
  assert.equal(await waitFor(async () => {
    const { status } = (await inject('GET', '/runtime/commands/' + commandId, undefined, device)).json()
    return !['accepted', 'dispatching'].includes(status) && status
  }), 'confirmed')
  assert.deepEqual(fixture.serviceCalls.filter(call => call.domain === 'media_player').map(call => call.service), ['media_next_track'])

  // Smart rotate (ADR-026): a published Music page with a larger player is shown while the speaker plays.
  const draft = (await owner('GET', displayPath + '/draft')).configuration
  const home = draft.pages[0]
  const musicInstance = randomUUID()
  const music = { ...structuredClone(home), id: randomUUID(), name: 'Music', widgets: [{ id: musicInstance, definitionId: media.id, bindings: { player: player.id }, settings: {} }] }
  music.layouts = { landscape: { type: 'grid', placements: [{ instanceId: musicInstance, col: 0, row: 0, cols: 6, rows: 3 }] } }
  const other = { ...structuredClone(home), id: randomUUID(), name: 'Other', widgets: [], layouts: { landscape: { type: 'grid', placements: [] } } }
  draft.pages.push(music, other)
  draft.pageOrder.push(music.id, other.id)
  const saved = await owner('PUT', displayPath + '/draft', { expectedVersion: 1, configuration: draft })
  const second = (await owner('POST', displayPath + '/publications', { expectedVersion: saved.version, expectedRevisionId: revisionId }, 201)).id
  const volumeId = randomUUID()
  const volume = await inject('POST', '/runtime/commands', { commandId: volumeId, revisionId: second, instanceId: musicInstance, inputKey: 'player', action: 'setVolume', args: { volume: 65 } }, device)
  assert.equal(volume.statusCode, 202, volume.body)
  const volumeCall = await waitFor(() => fixture.serviceCalls.find(call => call.domain === 'media_player' && call.service === 'volume_set'))
  assert.equal(volumeCall.service_data.volume_level, 0.65)
  // Every display has the built-in Now playing cover now (HAK-417), so this display asks for Rotate instead.
  const rotate = async reactions => {
    const current = await owner('GET', displayPath + '/settings')
    await owner('PUT', displayPath + '/settings', { expectedVersion: current.version, settings: { ...current.settings, reactions } })
  }
  await rotate({ 'media.playing': 'rotate' })
  const navigation = async () => v1RuntimeSnapshotSchema.parse((await inject('GET', '/runtime/snapshot?revisionId=' + second, undefined, device)).json()).navigation
  await smartRotate.evaluate()
  assert.equal(await navigation(), null, 'a signal must hold for 3 seconds')
  clock += 3000
  await smartRotate.evaluate()
  const rotated = await navigation()
  assert.deepEqual({ ...rotated, navigationId: undefined, expiresAt: undefined },
    { revisionId: second, pageId: music.id, returnPageId: home.id, signal: 'mediaPlaying', navigationId: undefined, expiresAt: undefined })
  assert.equal((await owner('GET', '/owner/diagnostics')).smartRotations, 1)

  // The display's reaction for the kind turns it off and on.
  const settings = async on => {
    const current = await owner('GET', displayPath + '/settings')
    await owner('PUT', displayPath + '/settings', { expectedVersion: current.version, settings: { ...current.settings, reactions: { 'media.playing': on ? 'rotate' : 'off' } } })
    clock += 1000
    await smartRotate.evaluate()
  }
  await settings(false)
  assert.equal(await navigation(), null)
  await settings(true)
  assert.equal((await navigation()).pageId, music.id, 'the signal still holds')

  // Choosing a page on the display ends the rotation; the player can't rotate the display again until it stops.
  const chose = await inject('POST', '/runtime/navigation', { revisionId: second, pageId: other.id }, device)
  assert.equal(chose.statusCode, 204, chose.body)
  assert.equal(await navigation(), null)
  assert.equal((await inject('POST', '/runtime/navigation', { revisionId: second, pageId: 'missing' }, device)).statusCode, 422)
  clock += 1000
  await smartRotate.evaluate()
  assert.equal(await navigation(), null)

  // Dinner outranks the player when it starts, and returns to the page chosen by hand.
  clock = soon + 1000
  await smartRotate.evaluate()
  clock += 3000
  await smartRotate.evaluate()
  const dinner = await navigation()
  assert.equal(dinner.pageId, home.id)
  assert.equal(dinner.signal, 'calendarEvent')
  assert.equal(dinner.returnPageId, other.id)
  assert.equal(dinner.expiresAt, new Date(soon + 10 * 60_000).toISOString())
  // Back on Cover (the default), the built-in Now playing cover (HAK-417) shows the playing speaker and controls it.
  await rotate({})
  clock += 1000
  await smartRotate.evaluate()
  const covered = v1RuntimeSnapshotSchema.parse((await inject('GET', '/runtime/snapshot?revisionId=' + second, undefined, device)).json())
  const coverEvent = covered.events?.find(item => item.kind === 'media.playing')
  assert.ok(coverEvent, JSON.stringify(covered.events))
  const coverId = covered.configuration.pages.find(page => page.id === coverEvent.pageId).fullPage.instanceId
  const coverState = covered.widgets.find(widget => widget.instanceId === coverId)
  assert.equal(coverState.inputs.player.availability, 'ready')
  assert.ok(coverState.availableActions.some(item => item.action === 'pause'), JSON.stringify(coverState.availableActions))
  const paused = await inject('POST', '/runtime/commands', { commandId: randomUUID(), revisionId: second, instanceId: coverId, inputKey: 'player', action: 'pause', args: {} }, device)
  assert.equal(paused.statusCode, 202, paused.body)
  await waitFor(() => fixture.serviceCalls.find(call => call.domain === 'media_player' && call.service === 'media_pause'))

  // Another display of the Space has the speaker on a page and this one no longer does: Now playing still opens here,
  // and its artwork loads for as long as the cover shows it (HAK-750).
  const lounge = await owner('POST', `/spaces/${space.id}/displays`, { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Lounge screen' }, 201)
  const loungeDraft = (await owner('GET', `/displays/${lounge.id}/draft`)).configuration
  const loungeMedia = randomUUID()
  loungeDraft.pages[0].widgets.push({ id: loungeMedia, definitionId: media.id, bindings: { player: player.id }, settings: {} })
  loungeDraft.pages[0].layouts.landscape.placements.push({ instanceId: loungeMedia, col: 0, row: 0, cols: 4, rows: 2 })
  await owner('PUT', `/displays/${lounge.id}/draft`, { expectedVersion: 0, configuration: loungeDraft })
  await owner('POST', `/displays/${lounge.id}/publications`, { expectedVersion: 1, expectedRevisionId: null }, 201)
  const bare = structuredClone(draft)
  for (const page of bare.pages) {
    const kept = page.widgets.filter(widget => widget.definitionId !== media.id || page.cover).map(widget => widget.id)
    page.widgets = page.widgets.filter(widget => kept.includes(widget.id))
    for (const layout of Object.values(page.layouts)) if (layout.placements) layout.placements = layout.placements.filter(item => kept.includes(item.instanceId))
  }
  const bareDraft = await owner('PUT', displayPath + '/draft', { expectedVersion: saved.version, configuration: bare })
  const third = (await owner('POST', displayPath + '/publications', { expectedVersion: bareDraft.version, expectedRevisionId: second }, 201)).id
  assert.equal((await pool.query('SELECT 1 FROM haku_v1.display_revision_bindings WHERE display_id = $1 AND revision_id = $2 AND resource_id = $3',
    [display.id, third, player.id])).rowCount, 0, 'no widget of this display is bound to the speaker')
  smartRotate.invalidate()
  await smartRotate.evaluate()
  const alone = v1RuntimeSnapshotSchema.parse((await inject('GET', '/runtime/snapshot?revisionId=' + third, undefined, device)).json())
  const alonePage = alone.events?.find(item => item.kind === 'media.playing')?.pageId
  assert.ok(alonePage, JSON.stringify(alone.events))
  const aloneId = alone.configuration.pages.find(page => page.id === alonePage).fullPage.instanceId
  const cover = alone.widgets.find(widget => widget.instanceId === aloneId).inputs.player.value.artwork
  const shown = await inject('GET', cover, undefined, device)
  assert.equal(shown.statusCode, 200, shown.body)
  assert.equal(shown.headers['content-type'], 'image/webp')
  await rotate({ 'media.playing': 'off' })
  clock += 1000
  await smartRotate.evaluate()
  assert.equal((await inject('GET', cover, undefined, device)).statusCode, 404, 'a speaker neither bound nor on a cover stays private')
})
