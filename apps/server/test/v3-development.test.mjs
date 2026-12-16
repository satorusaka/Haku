import test from 'node:test'
import assert from 'node:assert/strict'
import { startDatabase } from '../../../dev/v3/postgres.mjs'
import { createServer } from '../dev/v3/api.mjs'
import { fixtures } from '../dev/v3/fixtures.mjs'
import readout from '../../../examples/widget-v3/readout.ts'
import media from '../../../examples/widget-v3/media.ts'
import climate from '../../../examples/widget-v3/climate.ts'
import light from '../../../examples/widget-v3/light.ts'
import calendar from '../../../examples/widget-v3/calendar.ts'
import dimmer from '../../../examples/widget-v3/dimmer.ts'
import tasks from '../../../examples/widget-v3/tasks.ts'
import sunset from '../../../examples/widget-v3/sunset.ts'
import date from '../../../examples/widget-v3/date.ts'
import watchFace from '../../../examples/widget-v3/watch-face.ts'
import weatherStation from '../../../examples/widget-v3/weather-station.ts'
import nowPlaying from '../../../examples/widget-v3/now-playing.ts'

const headers = { 'x-haku-format': '3', 'content-type': 'application/json' }
const skip = process.env.V3_POSTGRES_TEST === '1' ? false : 'Set V3_POSTGRES_TEST=1 with local PostgreSQL binaries to run the private cluster.'

test('development API rejects stale readers before touching PostgreSQL', async t => {
  const app = createServer(null)
  t.after(() => app.close())
  for (const format of [undefined, '2', '4']) {
    const response = await app.inject({ url: '/api/v3/revisions/active', headers: format ? { 'x-haku-format': format } : {} })
    assert.equal(response.statusCode, 409)
    assert.equal(response.json().code, 'CLIENT_UPDATE_REQUIRED')
  }
})

test('isolated package import, development publication, grants and recovery', { skip }, async t => {
  const db = startDatabase()
  const catalog = structuredClone(fixtures)
  let presentation = { issues: [], evidence: { inputDigest: "test" } }
  let duringMeasurement
  let app = createServer(db.pool, catalog, () => {
    duringMeasurement?.()
    return presentation
  })
  t.after(async () => { try { await app.close() } finally { await db.close() } })
  const send = async (route, payload, status = 200) => {
    const method = payload === undefined ? 'GET' : 'POST'
    const result = await app.inject({ method, url: '/api/v3/' + route, headers, payload })
    assert.equal(result.statusCode, status, route + ' ' + result.payload.slice(0, 400))
    return result.json()
  }
  assert.deepEqual(await send('packages'), [])
  const replica = startDatabase()
  try {
    assert.notEqual(replica.host, db.host)
    await Promise.all([db, replica].map(async (cluster, index) => {
      const { rows } = await cluster.pool.query("INSERT INTO demo.reports VALUES ('sentinel', jsonb_build_object('value',$1::int)) RETURNING report", [index])
      assert.equal(rows[0].report.value, index)
      assert.equal((await cluster.pool.query('SHOW listen_addresses')).rows[0].listen_addresses, '')
    }))
  } finally {
    await replica.close()
  }
  assert.equal((await db.pool.query('SELECT current_user')).rows[0].current_user, 'haku_app')
  await assert.rejects(db.pool.query('CREATE TABLE demo.forbidden (id int)'), /permission denied/)
  await send('packages', { ...readout, formatVersion: 2 }, 422)
  await send('packages', '{"formatVersion":3,"formatVersion":3}', 422)
  const first = await send('packages', readout)
  assert.deepEqual(await send('packages', readout), first)
  await send('packages', { ...readout, title: 'Changed' }, 409)
  for (const pkg of [light, dimmer, calendar, tasks, climate, media]) await send('packages', pkg)
  // Doc 29: complications import like widgets, show in the package list, and can't be placed on their own.
  await send('packages', sunset)
  await send('packages', { ...sunset, kind: undefined }, 422)
  const { registryDigest, sun } = await send('handshake')
  assert.match(sun.nextSetting, /^2026-12-12T11:0/)
  const packages = await send('packages')
  assert.ok(packages.some(item => item.manifest.kind === 'complication' && item.manifest.key === sunset.key))
  assert.equal((await send('revisions', { key: sunset.key, release: sunset.release, digest: packages.find(item => item.manifest.key === sunset.key).digest,
    registryDigest, footprint: '2x1', bindings: {}, settings: {} }, 422)).code, 'NOT_A_WIDGET')
  // Doc 29 step 2: a page layout with its slots filled, each complication with its own bindings.
  await send('packages', date)
  await send('packages', watchFace)
  const listed = await send('packages')
  const face = listed.find(item => item.manifest.key === watchFace.key)
  const pick = (manifest, more = {}) => ({ key: manifest.key, release: manifest.release, ...more })
  const placeFace = (complications, status, footprint = 'page') => send('revisions', { key: watchFace.key, release: watchFace.release, digest: face.digest,
    registryDigest, footprint, bindings: {}, settings: {}, complications }, status)
  const facePage = await placeFace({ top: pick(date), bottom: pick(sunset) })
  assert.equal(facePage.complications.top.manifest.key, date.key)
  assert.deepEqual(facePage.complications.bottom.resources, {})
  assert.equal((await placeFace({ top: pick(sunset) }, 422)).code, 'SLOT_SHAPE')
  assert.equal((await placeFace({ side: pick(date) }, 422)).code, 'SLOT_UNKNOWN')
  assert.equal((await placeFace({ top: pick(readout) }, 422)).code, 'NOT_A_COMPLICATION')
  assert.equal((await placeFace({ top: pick(date), bottom: pick(sunset, { bindings: { sensor: 'temp' } }) }, 422)).code, 'UNKNOWN_INPUT')
  assert.equal((await placeFace({ top: pick(date) }, 422, '4x4')).code, 'SLOT_PAGE_ONLY')
  // An empty optional slot is fine.
  await placeFace({ top: pick(date) })
  // The Weather station binds a forecast and takes the same complications (HAK-296).
  await send('packages', weatherStation)
  const station = (await send('packages')).find(item => item.manifest.key === weatherStation.key)
  const stationPage = await send('revisions', { key: weatherStation.key, release: weatherStation.release, digest: station.digest,
    registryDigest, footprint: 'page', bindings: { weather: 'weather' }, settings: {}, complications: { top: pick(date), bottom: pick(sunset) } })
  assert.equal(stationPage.resources.weather.report.hourly.length, 12)
  // HAK-262: the same Full Page widget published as the screen saver, kept apart from the page.
  assert.equal((await send('revisions/screen-saver', undefined, 404)).code, 'NO_SCREEN_SAVER')
  const saverBody = { key: weatherStation.key, release: weatherStation.release, digest: station.digest, registryDigest,
    footprint: 'page', bindings: { weather: 'weather' }, settings: {}, complications: { top: pick(date) }, target: 'screenSaver' }
  const saver = await send('revisions', saverBody)
  assert.equal((await send('revisions/screen-saver')).revisionId, saver.revisionId)
  assert.equal((await send('revisions/active')).revisionId, stationPage.revisionId)
  assert.equal((await send('revisions', { ...saverBody, footprint: '4x4' }, 422)).code, 'SCREEN_SAVER_PAGE_ONLY')
  assert.equal((await app.inject({ method: 'DELETE', url: '/api/v3/revisions/screen-saver', headers: { 'x-haku-format': '3' } })).statusCode, 204)
  await send('revisions/screen-saver', undefined, 404)
  // HAK-263: Now playing published as the media.playing cover; events fill its player from their resource.
  await send('packages', nowPlaying)
  const playingPackage = (await send('packages')).find(item => item.manifest.key === nowPlaying.key)
  const coverBody = { key: nowPlaying.key, release: nowPlaying.release, digest: playingPackage.digest, registryDigest,
    footprint: 'page', bindings: { player: 'media' }, settings: {}, target: 'cover', event: 'media.playing' }
  assert.equal((await send('revisions', { ...coverBody, event: 'doorbell.rang' }, 422)).code, 'EVENT_UNKNOWN')
  assert.equal((await send('revisions', { ...coverBody, key: weatherStation.key, release: weatherStation.release, digest: station.digest,
    bindings: { weather: 'weather' } }, 422)).code, 'NOT_A_COVER')
  const coverRevision = await send('revisions', coverBody)
  const [published] = await send('revisions/covers')
  assert.equal(published.event, 'media.playing')
  assert.equal(published.revisionId, coverRevision.revisionId)
  assert.equal((await send('events', { kind: 'media.playing', resourceId: 'temp' }, 422)).code, 'EVENT_RESOURCE')
  const raised = await send('events', { kind: 'media.playing', resourceId: 'media-art' })
  assert.equal((await send('events', { kind: 'media.playing', resourceId: 'media-art' })).id, raised.id)
  assert.equal((await send('events')).length, 1)
  // A control on the cover reaches the event's resource, not the one bound at publish.
  const paused = await send('intents', { revisionId: coverRevision.revisionId, input: 'player', action: 'pause', args: {} })
  assert.equal(paused.resource.id, 'media-art')
  assert.equal(paused.resource.report.state, 'paused')
  const resolved = await send('events', { kind: 'media.playing', resourceId: 'media-art', phase: 'resolve' })
  assert.ok(resolved.resolvedAt)
  assert.equal((await send('events')).length, 1, 'a resolved event lingers')
  // HAK-264: a display reacts only to events about resources in its own Space. The Kitchen player is media-art.
  const forDisplay = id => send('events?display=' + id)
  assert.deepEqual((await forDisplay('kitchen')).map(item => item.reaction), ['cover'])
  assert.deepEqual(await forDisplay('living'), [])
  // The lab extension runs in the production sandbox and raises media.playing with ctx.events when its player starts.
  const played = await send('intents', { revisionId: coverRevision.revisionId, input: 'player', action: 'play', args: {} })
  assert.equal(played.resource.report.state, 'playing')
  const fromExtension = (await send('events')).find(item => item.resourceId === 'media-art')
  assert.equal(fromExtension.resolvedAt, null, 'the extension raised it again')
  assert.notEqual(fromExtension.id, raised.id)
  const react = async (kind, scope, reaction, role = 'owner', status = 200) => {
    const result = await app.inject({ method: 'PUT', url: '/api/v3/reactions', headers: { ...headers, 'x-haku-role': role }, payload: { kind, scope, reaction } })
    assert.equal(result.statusCode, status, result.payload)
    return result.json()
  }
  // Turning the kind off on the integration turns it off on every display.
  await react('media.playing', 'integration', 'off')
  assert.deepEqual(await forDisplay('kitchen'), [])
  assert.equal((await send('reactions')).kinds.find(item => item.kind === 'media.playing').displays.kitchen, 'off')
  await react('media.playing', 'integration', 'cover')
  await react('media.playing', 'kitchen', 'off')
  assert.deepEqual(await forDisplay('kitchen'), [])
  await react('media.playing', 'kitchen', 'cover')
  // An alarm reaches every display whatever its Space, outranks covers, and only the Owner can turn it off.
  await send('events', { kind: 'safety.smoke', resourceId: 'smoke-hall' })
  for (const display of ['living', 'kitchen']) {
    const smoke = (await forDisplay(display)).find(item => item.kind === 'safety.smoke')
    assert.deepEqual([smoke.reaction, smoke.urgency], ['cover', 'critical'])
  }
  assert.equal((await react('safety.smoke', 'kitchen', 'off', 'editor', 403)).code, 'OWNER_ONLY')
  assert.equal((await react('safety.smoke', 'kitchen', 'rotate', 'owner', 422)).code, 'CRITICAL_COVER_ONLY')
  await react('safety.smoke', 'kitchen', 'off')
  assert.equal((await forDisplay('kitchen')).some(item => item.kind === 'safety.smoke'), false)
  await send('events', { kind: 'safety.smoke', resourceId: 'smoke-hall', phase: 'resolve' })
  assert.equal((await forDisplay('living')).some(item => item.kind === 'safety.smoke'), false, 'an alarm has no linger')
  await send('revisions', { key: readout.key, release: readout.release, footprint: '2x1', bindings: { sensor: 'temp' }, settings: {} }, 422)
  const publish = (pkg, footprint, bindings, more = {}, status) => {
    const { digest } = packages.find(item => item.manifest.key === pkg.key)
    return send('revisions', { key: pkg.key, release: pkg.release, digest, registryDigest, footprint, bindings, settings: {}, ...more }, status)
  }
  const reading = await publish(readout, '2x1', { sensor: 'temp' })
  assert.equal(reading.resources.sensor.report.value, 22.8)
  presentation.issues = [{ severity: 'error', code: 'REQUIRED_OVERFLOW', hint: 'Choose a larger footprint.' }]
  assert.equal((await publish(readout, '1x1', { sensor: 'temp' }, {}, 422)).code, 'REQUIRED_OVERFLOW')
  presentation.issues = []
  const accepted = presentation
  presentation = null
  await publish(readout, '2x1', { sensor: 'temp' }, {}, 503)
  presentation = accepted
  await publish(readout, '2x1', { sensor: 'temp' }, { evidence: { inputDigest: 'forged' } }, 422)
  await publish(readout, '2x1', { sensor: 'temp' }, { digest: 'stale' }, 409)
  await publish(readout, '2x1', { sensor: 'temp' }, { registryDigest: 'stale' }, 409)
  await publish(readout, '2x1', { sensor: 'temp' }, { profile: 'production' }, 422)
  await publish(readout, '2x1', { sensor: 'temp' }, { settings: { digits: 15 } }, 422)
  await publish(readout, '4x4', { sensor: 'temp' }, {}, 422)
  await publish(readout, '2x1', { sensor: 'power' }, {}, 422)
  assert.deepEqual(await send('revisions/active'), reading)
  const sensor = catalog.find(r=>r.id==='temp')
  const valid = sensor.report
  sensor.report = {...valid, value:'invalid'}
  await publish(readout,'2x1',{sensor:'temp'},{},422)
  sensor.report = valid
  duringMeasurement = () => { sensor.report = {...valid,value:0} }
  const drift = await publish(readout,'2x1',{sensor:'temp'},{},409)
  assert.equal(drift.code,'STALE_MEASUREMENT')
  duringMeasurement = undefined
  sensor.report = valid
  assert.deepEqual(await send('revisions/active'),reading)
  const ac = await publish(climate,'4x4',{zone:'climate'})
  const set = { revisionId:ac.revisionId,input:'zone',action:'setTarget' }
  for (const target of [15,31,22.25]) await send('intents',{...set,args:{target}},422)
  await send('intents',{...set,action:'setMode',args:{mode:'dry'}},422)
  assert.equal((await send('intents',{...set,args:{target:22.5}})).resource.report.target,22.5)
  const missing = await publish(climate,'4x2',{zone:'unset'})
  await send('intents',{...set,revisionId:missing.revisionId,args:{target:20}},422)
  const playing = await publish(media,'4x4',{player:'media'})
  const player = {revisionId:playing.revisionId,input:'player'}
  await send('intents',{...player,action:'play',args:{}},422)
  assert.equal((await send('intents',{...player,action:'pause',args:{}})).resource.report.state,'paused')
  assert.equal((await send('intents',{...player,action:'play',args:{}})).resource.report.state,'playing')
  await send('intents',{...player,action:'seek',args:{position:249}},422)
  assert.equal((await send('intents',{...player,action:'seek',args:{position:140}})).resource.report.position,140)
  // The drawer's Repeat row offers every mode the player lists, not just the next in the cycle.
  assert.equal((await send('intents',{...player,action:'setRepeat',args:{repeat:'one'}})).resource.report.repeat,'one')
  assert.equal((await send('intents',{...player,action:'setRepeat',args:{repeat:'all'}})).resource.report.repeat,'all')
  const noSeek = await publish(media,'4x4',{player:'media-no-seek'})
  await send('intents',{...player,revisionId:noSeek.revisionId,action:'seek',args:{position:120}},403)
  const delayed = await publish(media,'4x4',{player:'media-delayed'})
  await send('intents',{...player,revisionId:delayed.revisionId,action:'seek',args:{position:120}},422)
  const powerOnly = await publish(light, '2x2', { device: 'power' })
  const powerIntent = { revisionId: powerOnly.revisionId, input: 'device', action: 'setPower', args: { isOn: true } }
  assert.deepEqual((await send('intents', powerIntent)).resource.report, { isOn: true })
  await send('intents', { ...powerIntent, action: 'setLevel', args: { level: 40 } }, 403)
  for (const pkg of [light, dimmer]) {
    const id = pkg === light ? 'light' : 'dimmer'
    const { revisionId } = await publish(pkg, '2x2', { device: id })
    const intent = { revisionId, input: 'device', action: 'setLevel', args: { level: 0 } }
    const result = await send('intents', intent)
    assert.deepEqual(result.resource.report, { isOn: false, level: 0 })
    await send('intents', { ...intent, args: { level: 101 } }, 422)
    catalog.find(item => item.id === id).actions = []
    await send('intents', intent, 403)
    await publish(light, '1x1', { device: 'power' })
    await send('intents', intent, 409)
  }
  const restricted = await publish(light, '1x1', { device: 'locked' })
  catalog.find(item => item.id === 'locked').actions = ['setPower']
  await send('intents', { revisionId: restricted.revisionId, input: 'device', action: 'setPower', args: { isOn: true } }, 403)
  const partial = await publish(calendar, '4x2', { schedule: 'partial' })
  // Calendar ranges carry their own coverage: this one is known only up to 19 Dec (doc 25).
  assert.deepEqual(partial.resources.schedule.report.coverage, [{ start: '2026-10-25', end: '2026-12-20' }])
  const last = await publish(tasks, '4x2', { schedule: 'tasks' })
  await app.close()
  app = createServer(db.pool, catalog)
  assert.deepEqual(await send('revisions/active'), last)
})
