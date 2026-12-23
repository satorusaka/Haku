import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { v2ReportValidator, v2StandardCapabilities } from '@haku/contracts'
import { checkCalendarRange } from '@haku/contracts/widgets'
import { calendarRangeReport, calendarReport, mediaReport } from '../src/v1/modules/integrations/providers/home-assistant/session.ts'
import { extension, firstChange, connectHomeAssistant } from '../test-support/connect-home-assistant.mjs'
import { mediaOptionService } from '../../../extensions/home-assistant/src/media.ts'
import { reportText } from '../../../extensions/home-assistant/src/state.ts'
import { fakeHomeAssistant } from '../test-support/fake-ha-v1.mjs'

const address = Object.values(networkInterfaces()).flat().find(item =>
  item?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address))?.address
const validMedia = v2ReportValidator(v2StandardCapabilities['media.playback.v1'])
const validCalendar = v2ReportValidator(v2StandardCapabilities['calendar.events.v1'])

async function waitFor(predicate) {
  for (let attempt = 0; attempt < 300; attempt++) {
    const result = predicate()
    if (result) return result
    await sleep(10)
  }
  assert.fail('Expected adapter update was not received.')
}

const picture = '/api/media_player_proxy/media_player.kitchen?token=secret-token&cache=4f2a'
const speaker = (state, attributes = {}, last_updated = '2026-11-30T09:00:00.000000+00:00') => ({
  entity_id: 'media_player.kitchen', state, last_updated,
  attributes: {
    friendly_name: 'Kitchen speaker', supported_features: 1 | 2 | 4 | 16 | 32 | 16384, volume_level: 0.35,
    media_title: 'Blue in Green', media_artist: 'Miles Davis', media_album_name: 'Kind of Blue', source: 'Spotify',
    entity_picture: picture, media_duration: 337,
    media_position: 12.5, media_position_updated_at: '2026-11-30T09:00:00+00:00', ...attributes,
  },
})

test('a Home Assistant media player maps to media.playback.v1 without its access token', () => {
  const playing = mediaReport(speaker('playing'))
  assert.deepEqual(playing, {
    state: 'playing', isOn: true, title: 'Blue in Green', artist: 'Miles Davis', album: 'Kind of Blue', source: 'Spotify',
    sources: [], app: null, shuffle: null, repeat: null, repeatModes: [],
    artwork: '/api/media_player_proxy/media_player.kitchen?cache=4f2a', duration: 337, position: 12.5,
    positionAt: '2026-11-30T09:00:00.000Z', volume: 35,
    supports: { pause: true, seek: true, setVolume: true, previous: true, next: true, play: true, setPower: false, shuffle: false, repeat: false, source: false },
  })
  assert.ok(validMedia.safeParse(playing).success)
  assert.equal(mediaReport(speaker('buffering')).state, 'playing')
  assert.equal(mediaReport(speaker('paused')).state, 'paused')
  for (const state of ['idle', 'on', 'off', 'standby']) {
    const idle = mediaReport(speaker(state))
    assert.deepEqual([idle.state, idle.title, idle.artwork, idle.position], ['idle', null, null, null], state)
    assert.equal(idle.isOn, state !== 'off' && state !== 'standby', state)
    assert.ok(validMedia.safeParse(idle).success)
  }
  // Power needs both TURN_ON (128) and TURN_OFF (256).
  assert.equal(mediaReport(speaker('off', { supported_features: 128 | 256 })).supports.setPower, true)
  assert.equal(mediaReport(speaker('off', { supported_features: 128 })).supports.setPower, false)
  const odd = mediaReport(speaker('playing', {
    supported_features: 'all', volume_level: 3, media_title: 'x'.repeat(300) + '\u0007', media_duration: -1,
    media_position_updated_at: 'yesterday', entity_picture: 'https://cdn.example/cover.jpg?token=abc',
  }))
  assert.equal(odd.title.length, 256)
  assert.deepEqual([odd.volume, odd.duration, odd.position, odd.positionAt], [null, null, null, null])
  assert.deepEqual(odd.supports, { pause: false, seek: false, setVolume: false, previous: false, next: false, play: false, setPower: false, shuffle: false, repeat: false, source: false })
  assert.match(odd.artwork, /^\/api\/media_player_proxy\/media_player\.kitchen\?cache=[0-9a-f]{32}$/, 'remote pictures go through the proxy too')
  assert.ok(!odd.artwork.includes('abc'))
  assert.ok(validMedia.safeParse(odd).success)
  assert.equal(reportText('😀'.repeat(3), 5), '😀😀', 'text is cut at whole characters')
})

test('a Home Assistant media player reports its inputs, app, shuffle and repeat, and takes them as services', () => {
  const features = 1 | 16384 | 2048 | 32768 | 262144
  const tv = speaker('playing', {
    supported_features: features, source: 'HDMI 1', app_name: 'Netflix', shuffle: true, repeat: 'all',
    source_list: ['HDMI 1', 'HDMI 2', 'HDMI 1', 42, '', 'TV\u0007', ...Array.from({ length: 20 }, (_, index) => `Input ${index}`)],
  })
  const report = mediaReport(tv)
  assert.equal(report.source, 'HDMI 1', 'the input, not the app')
  assert.equal(report.app, 'Netflix')
  assert.equal(report.sources.length, 16, 'at most 16 inputs')
  assert.deepEqual(report.sources.slice(0, 3), ['HDMI 1', 'HDMI 2', 'Input 0'], 'duplicates, non-text and control characters are left out')
  assert.deepEqual([report.shuffle, report.repeat, report.repeatModes], [true, 'all', ['off', 'all', 'one']])
  assert.deepEqual([report.supports.shuffle, report.supports.repeat, report.supports.source], [true, true, true])
  assert.ok(validMedia.safeParse(report).success)
  // A player with no inputs listed can't switch, even with SELECT_SOURCE; one that only names its app reports it as the app.
  const speakerOnly = mediaReport(speaker('playing', { supported_features: features, source: undefined, app_name: 'Spotify', repeat: 'sideways' }))
  assert.deepEqual([speakerOnly.source, speakerOnly.app, speakerOnly.supports.source, speakerOnly.repeat], [null, 'Spotify', false, null])
  assert.ok(validMedia.safeParse(speakerOnly).success)

  assert.deepEqual(mediaOptionService('setShuffle', { shuffle: false }, tv), { domain: 'media_player', service: 'shuffle_set', service_data: { shuffle: false } })
  assert.deepEqual(mediaOptionService('setRepeat', { repeat: 'one' }, tv), { domain: 'media_player', service: 'repeat_set', service_data: { repeat: 'one' } })
  assert.deepEqual(mediaOptionService('setSource', { source: 'HDMI 2' }, tv), { domain: 'media_player', service: 'select_source', service_data: { source: 'HDMI 2' } })
  for (const [action, args] of [['setSource', { source: 'HDMI 9' }], ['setRepeat', { repeat: 'twice' }], ['setShuffle', { shuffle: 'yes' }],
    ['setShuffle', { shuffle: true, extra: 1 }], ['setSource', {}]]) {
    assert.equal(mediaOptionService(action, args, tv), undefined, `${action} ${JSON.stringify(args)}`)
  }
  const plain = speaker('playing')
  for (const [action, args] of [['setShuffle', { shuffle: true }], ['setRepeat', { repeat: 'all' }], ['setSource', { source: 'Spotify' }]]) {
    assert.equal(mediaOptionService(action, args, plain), undefined, `a player without the feature refuses ${action}`)
  }
})

test('Home Assistant calendar events map to calendar.events.v1 in the household time zone', () => {
  const now = Date.parse('2026-11-30T09:00:00Z')
  const response = events => ({ context: {}, response: { 'calendar.family': { events } } })
  const report = calendarReport(response([
    { summary: 'Later', start: '2026-11-30T15:00:00+00:00', end: '2026-11-30T16:00:00+00:00' },
    { summary: 'Over', start: '2026-11-30T07:00:00+00:00', end: '2026-11-30T08:00:00+00:00' },
    { summary: 'Now', start: '2026-11-30T08:30:00+00:00', end: '2026-11-30T09:30:00+00:00' },
    { summary: 'Bins', start: '2026-12-01', end: '2026-12-02' },
    { start: '2026-11-30T10:00:00-05:00', end: '2026-11-30T11:00:00-05:00' },
    { summary: 'Next week', start: '2026-12-07T09:00:00+00:00', end: '2026-12-07T10:00:00+00:00' },
    { summary: 'Broken', start: 'soon', end: 'later' },
  ]), 'calendar.family', 'Family', 'America/New_York', now)
  assert.deepEqual(report.events.map(event => [event.title, event.start, event.allDay]), [
    ['Now', '2026-11-30T08:30:00.000Z', false],
    ['Later', '2026-11-30T15:00:00.000Z', false],
    ['Busy', '2026-11-30T15:00:00.000Z', false],
    ['Bins', '2026-12-01T05:00:00.000Z', true],
  ])
  assert.equal(report.events[3].end, '2026-12-02T05:00:00.000Z')
  assert.equal(report.events[0].calendar, 'Family')
  assert.ok(validCalendar.safeParse(report).success)
  const many = calendarReport(response(Array.from({ length: 50 }, (_, index) => ({
    summary: 'Event ' + index, start: new Date(now + index * 60_000).toISOString(), end: new Date(now + index * 60_000 + 600_000).toISOString(),
  }))), 'calendar.family', 'Family', 'UTC', now)
  assert.equal(many.events.length, 40)
  assert.deepEqual(calendarReport({ response: {} }, 'calendar.family', 'Family', 'UTC', now), { events: [] })
  assert.throws(() => calendarReport({}, 'calendar.family', 'Family', 'UTC', now))
})

test('Home Assistant answers calendar.range.v1 for exact civil dates (HAK-327)', () => {
  const now = Date.parse('2026-12-17T01:00:00Z')
  const zone = 'Asia/Singapore'
  const range = { start: '2026-11-30', end: '2027-01-11' }
  const response = events => ({ context: {}, response: { 'calendar.family': { events } } })
  const listed = [
    { summary: 'Dinner', start: '2026-12-18T19:00:00+08:00', end: '2026-12-18T21:00:00+08:00', uid: 'abc', location: 'Home' },
    { summary: 'Holiday', start: '2026-12-24', end: '2026-12-27' },
    // A weekly series: each occurrence keeps its own ID.
    { summary: 'Swim', start: '2026-12-02T08:00:00+08:00', end: '2026-12-02T09:00:00+08:00', uid: 'swim', recurrence_id: '20261202' },
    { summary: 'Swim', start: '2026-12-09T08:00:00+08:00', end: '2026-12-09T09:00:00+08:00', uid: 'swim', recurrence_id: '20261209' },
    // Ends at midnight local on the first day: it doesn't touch the range.
    { summary: 'Before', start: '2026-11-29T22:00:00+08:00', end: '2026-11-30T00:00:00+08:00' },
    { summary: 'Broken', start: 'soon', end: 'later' },
  ]
  const report = calendarRangeReport(response(listed), 'calendar.family', 'Family', range, 80, zone, now)
  assert.deepEqual(report.events.map(event => [event.title, event.start, event.allDay]), [
    ['Swim', '2026-12-02T08:00:00+08:00', false],
    ['Swim', '2026-12-09T08:00:00+08:00', false],
    ['Dinner', '2026-12-18T19:00:00+08:00', false],
    ['Holiday', '2026-12-24', true],
  ])
  assert.notEqual(report.events[0].id, report.events[1].id)
  assert.equal(report.events[2].location, 'Home')
  assert.deepEqual(report.coverage, [range])
  assert.equal(report.truncated, false)
  assert.deepEqual(report.calendars, [{ name: 'Family' }])
  // The same events give the same IDs on the next refresh.
  assert.deepEqual(calendarRangeReport(response(listed), 'calendar.family', 'Family', range, 80, zone, now).events.map(event => event.id),
    report.events.map(event => event.id))
  // The renderer's own check accepts it as is.
  const checked = checkCalendarRange(report)
  assert.deepEqual(checked.issues, [])
  // Past the cap the report says it was cut short, so a month grid never claims an exact count.
  const busy = calendarRangeReport(response(Array.from({ length: 12 }, (_, index) => ({
    summary: 'Event ' + index, start: `2026-12-${String(index + 1).padStart(2, '0')}T09:00:00+08:00`, end: `2026-12-${String(index + 1).padStart(2, '0')}T10:00:00+08:00`,
  }))), 'calendar.family', 'Family', range, 10, zone, now)
  assert.equal(busy.events.length, 10)
  assert.equal(busy.truncated, true)
  assert.deepEqual(checkCalendarRange(busy).issues, [])
})

test('Home Assistant serves media players and calendars, reports playback changes and calls only supported actions', { skip: !address, timeout: 12000 }, async t => {
  const fixture = await fakeHomeAssistant(t, address)
  const playerId = randomUUID().replaceAll('-', '')
  const calendarId = randomUUID().replaceAll('-', '')
  const brokenId = randomUUID().replaceAll('-', '')
  const family = { entity_id: 'calendar.family', state: 'off', last_updated: '2026-11-30T08:00:00+00:00', attributes: { friendly_name: 'Family' } }
  const broken = { entity_id: 'calendar.broken', state: 'off', last_updated: '2026-11-30T08:00:00+00:00', attributes: { friendly_name: 'Broken' } }
  fixture.states = [...fixture.states, speaker('paused'), family, broken]
  fixture.registry = [...fixture.registry,
    { id: playerId, entity_id: 'media_player.kitchen', disabled_by: null },
    { id: calendarId, entity_id: 'calendar.family', disabled_by: null },
    { id: brokenId, entity_id: 'calendar.broken', disabled_by: null },
  ]
  const start = Date.now()
  let listed = [{ summary: 'Dinner', start: new Date(start + 3600_000).toISOString(), end: new Date(start + 7200_000).toISOString() }]
  fixture.serviceReply = call => {
    if (call.domain !== 'calendar') return { success: true, result: {} }
    if (call.target.entity_id === 'calendar.broken') return { success: false, error: { code: 'home_assistant_error' } }
    return { success: true, result: { context: {}, response: { 'calendar.family': { events: listed } } } }
  }
  const updates = []
  const session = await connectHomeAssistant({ endpoint: fixture.origin, credential: fixture.credential, generation: randomUUID() },
    async update => { updates.push(update) })
  t.after(() => session.close())
  await waitFor(() => updates.some(update => update.type === 'baseline.end'))

  assert.deepEqual(new Set(updates.find(update => update.type === 'ready').capabilities), new Set(['history.sample.v1', 'history.envelope.v1', 'history.delta.v1', 'history.state.v1', 'light.power.v1', 'light.control.v1', 'light.warmth.v1', 'fan.control.v1', 'media.playback.v1', 'calendar.events.v1', 'calendar.range.v1', 'climate.control.v1', 'weather.forecast.v1',
    'cover.position.v1', 'control.power.v1', 'control.level.v1', 'control.number.v1', 'control.press.v1', 'control.mode.v1', 'sensor.number.v1', 'sensor.state.v1']))
  const catalog = updates.find(update => update.type === 'catalog.complete').resources
  assert.deepEqual(catalog.map(resource => [resource.label, resource.capabilities]), [
    ['Fixture front light', ['light.control.v1', 'light.power.v1', 'control.power.v1', 'history.state.v1']], ['Kitchen speaker', ['media.playback.v1']],
    ['Kitchen speaker · Volume', ['control.level.v1']], ['Family', ['calendar.events.v1', 'calendar.range.v1']], ['Broken', ['calendar.events.v1', 'calendar.range.v1']],
  ])
  const baseline = updates.filter(update => update.type === 'observations' && update.baseline).flatMap(update => update.observations)
  const byKey = key => baseline.find(item => item.key === key)
  assert.equal(byKey(playerId).value.state, 'paused')
  assert.deepEqual(byKey(calendarId).value.events.map(event => event.title), ['Dinner'])
  assert.equal(byKey(brokenId).availability, 'unavailable', 'a calendar that cannot list events is unavailable')
  const get = fixture.serviceCalls.find(call => call.target.entity_id === 'calendar.family')
  assert.equal(get.service, 'get_events')
  assert.equal(get.return_response, true)
  assert.equal(Date.parse(get.service_data.end_date_time) - Date.parse(get.service_data.start_date_time), 7 * 24 * 3600_000)

  // From the built-in connection, playback starting is an event too, and a new track while playing is only an observation.
  fixture.stateChange('media_player.kitchen', speaker('playing', {}, '2026-11-30T09:00:01.000000+00:00'), speaker('paused'))
  const started = await waitFor(() => firstChange(updates, playerId, 'media.playback.v1'))
  assert.equal(started.capability, 'media.playback.v1')
  assert.equal(started.value.state, 'playing')
  fixture.stateChange('media_player.kitchen', speaker('playing', { media_title: 'So What' }, '2026-11-30T09:00:02.000000+00:00'),
    speaker('playing', {}, '2026-11-30T09:00:01.000000+00:00'))
  await waitFor(() => updates.some(update => update.type === 'observations' && update.observations.some(item => item.value?.title === 'So What')))
  assert.equal(updates.filter(update => update.type === 'event').length, extension ? 0 : 1)

  // A calendar's state changing (an event starting) lists its events again, and a changed list is an event too.
  listed = [{ summary: 'Dinner moved', start: new Date(start + 60_000).toISOString(), end: new Date(start + 3600_000).toISOString() }]
  fixture.stateChange('calendar.family', { ...family, state: 'on', last_updated: new Date().toISOString() }, family)
  const changed = await waitFor(() => firstChange(updates, calendarId, 'calendar.events.v1'))
  assert.deepEqual(changed.value.events.map(event => event.title), ['Dinner moved'])

  const invocation = (action, args = {}, key = playerId, capability = 'media.playback.v1') => ({
    invocationId: randomUUID(), key, capability, action, args, expiresAt: new Date(Date.now() + 2000).toISOString(),
  })
  const send = async action => {
    assert.equal(session.invoke(action), true)
    return (await waitFor(() => updates.find(update => update.type === 'result' && update.invocationId === action.invocationId))).outcome
  }
  assert.equal(await send(invocation('pause')), 'accepted')
  assert.equal(await send(invocation('next')), 'accepted')
  assert.equal(await send(invocation('setVolume', { volume: 60 })), 'accepted')
  assert.equal(await send(invocation('seek', { position: 92.5 })), 'accepted')
  const calls = fixture.serviceCalls.filter(call => call.domain === 'media_player')
  assert.deepEqual(calls.map(call => [call.service, call.service_data]), [
    ['media_pause', undefined], ['media_next_track', undefined], ['volume_set', { volume_level: 0.6 }], ['media_seek', { seek_position: 92.5 }],
  ])
  // A seek needs one position within the capability's range (HAK-161).
  assert.equal(await session.declines(invocation('seek', { position: -1 })), true)
  assert.equal(await session.declines(invocation('seek', { position: 30, relative: true })), true)
  assert.deepEqual(calls[0].target, { entity_id: 'media_player.kitchen' })
  assert.equal(await session.declines(invocation('setVolume', { volume: 160 })), true)
  assert.equal(await session.declines(invocation('play', { now: true })), true)
  assert.equal(await session.declines(invocation('setPower', { isOn: true })), true)
  assert.equal(await session.declines(invocation('play', {}, playerId, 'light.power.v1')), true)
  assert.equal(await session.declines(invocation('refresh', {}, calendarId, 'calendar.events.v1')), true)

  // Artwork comes through Home Assistant's image proxy with the connection's credential, and only for the reference
  // the player last reported.
  const reference = updates.filter(update => update.type === 'observations').flatMap(update => update.observations)
    .filter(item => item.key === playerId).at(-1).value.artwork
  // The extension's is a whole address with the player's own token, which stays with Haku (HAK-210).
  assert.equal(reference, extension ? fixture.origin + picture : '/api/media_player_proxy/media_player.kitchen?cache=4f2a')
  const path = extension ? picture : reference
  fixture.playerToken = 'secret-token'
  fixture.images.set(path, { type: 'image/png', body: Buffer.from('picture') })
  const signal = AbortSignal.timeout(2000)
  assert.deepEqual(await session.fetchPicture(playerId, reference, signal), Buffer.from('picture'))
  assert.equal(fixture.httpRequests.at(-1).authorization, extension ? undefined : 'Bearer ' + fixture.credential)
  // The artwork route only asks an extension for the reference it reported last.
  if (!extension) assert.equal(await session.fetchPicture(playerId, '/api/media_player_proxy/media_player.kitchen?cache=other', signal), undefined)
  assert.equal(await session.fetchPicture(playerId, '/api/config', signal), undefined)
  if (!extension) assert.equal(await session.fetchPicture(calendarId, reference, signal), undefined)
  assert.equal(fixture.httpRequests.length, 1, 'nothing else was requested')
  // Home Assistant can send a cover without saying it is an image (HAK-537). Decoding it decides, not its type.
  for (const type of ['', 'application/octet-stream']) {
    fixture.images.set(path, { type, body: Buffer.from('picture') })
    assert.deepEqual(await session.fetchPicture(playerId, reference, signal), Buffer.from('picture'))
  }
  fixture.images.delete(path)
  if (extension) assert.equal(await session.fetchPicture(playerId, reference, signal), undefined)
  else await assert.rejects(session.fetchPicture(playerId, reference, signal), { code: 'httpStatus' })

  // An action the player doesn't support is refused before Home Assistant is called.
  fixture.stateChange('media_player.kitchen', speaker('playing', { supported_features: 1 }, '2026-11-30T09:00:03.000000+00:00'))
  await waitFor(() => updates.some(update => update.type === 'observations' && update.observations.some(item => item.value?.supports?.next === false)))
  assert.equal(await session.declines(invocation('next')), true)
  assert.equal(await send(invocation('pause')), 'accepted')

  // A player with TURN_ON and TURN_OFF can be switched on and off.
  fixture.stateChange('media_player.kitchen', speaker('playing', { supported_features: 1 | 128 | 256 }, '2026-11-30T09:00:04.000000+00:00'))
  await waitFor(() => updates.some(update => update.type === 'observations' && update.observations.some(item => item.value?.supports?.setPower === true)))
  assert.equal(await send(invocation('setPower', { isOn: false })), 'accepted')
  assert.deepEqual(fixture.serviceCalls.filter(call => call.domain === 'media_player').at(-1).service, 'turn_off')
  assert.equal(await session.declines(invocation('setPower', { isOn: 'no' })), true)
})
