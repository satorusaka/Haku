import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import pg from 'pg'
import { complicationPackagesOf, slotTexts, widgetResources } from '@haku/browser/widget-runtime'
import { clock, defineComplication, input, pick } from 'haku-sdk/widgets'
import { v1DisplayStreamSchema, v1HouseholdBinding, v1RuntimeSnapshotSchema } from '@haku/contracts'
import switchGrid from '../../../examples/widgets/switch-grid.ts'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database, inV1Transaction } from '../src/v1/database.ts'
import { activeCatalogIdentities, beginCatalogConnection, registerIntegration, replaceResourceCatalog } from '../src/v1/modules/integrations/catalog.ts'
import { integrationCredentialCipher } from '../src/v1/modules/integrations/credentials.ts'
import { recordIntegrationStatus } from '../src/v1/modules/integrations/lifecycle-store.ts'
import { createObservationCache } from '../src/v1/modules/integrations/observations.ts'
import { setIntegrationWritePolicy } from '../src/v1/modules/integrations/write-policy.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { createCommandStore } from '../src/v1/modules/runtime/command-store.ts'
import { createRuntimeProjection } from '../src/v1/modules/runtime/snapshot.ts'
import { setResourceEnabled } from '../src/v1/modules/spaces/resources.ts'
import { seedBuiltins } from '../src/v1/modules/widgets/builtins.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'
import { pairDisplay } from '../test-support/pairing.mjs'

// List inputs (HAK-481) and their per-entry controls (HAK-482) on the production server: publish binds each resource
// with its own grants, the snapshot lists the entries with the Owner's names and colours, and a command names its entry.
// Needs PostgreSQL (HAKU_V1_TEST_DATABASE_URL).
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const origin = 'https://haku.test'

async function server(t) {
  const suffix = randomBytes(8).toString('hex')
  const name = `haku_widgets_list_${suffix}`, role = `haku_widgets_list_serve_${suffix}`, rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  const state = {}
  t.after(async () => {
    try { await state.app?.close(); await state.pool?.end(); await dropTestDatabase(admin, name, role) } finally { await admin.end() }
  })
  await admin.query(`CREATE DATABASE ${name}`)
  await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${rolePassword}'`)
  const url = new URL(database)
  url.pathname = '/' + name
  const migration = await acquireV1Database(url.href, 'migrate', () => {})
  try { await migrateV1Schema(migration.client, await readV1Migrations(), role) } finally { await migration.close() }
  const serving = new URL(url)
  serving.username = role
  serving.password = rolePassword
  const pool = state.pool = new pg.Pool({ connectionString: serving.href })
  await seedBuiltins(pool)
  const code = opaqueToken()
  const app = state.app = createV1App(() => true, false, { pool, origin, cursorKey: randomBytes(32), setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 } })
  const bootstrap = await app.inject({ method: 'POST', url: '/api/v1/auth/bootstrap', headers: { origin }, payload: { code, username: 'Owner', password: 'test-list-inputs-password' } })
  assert.equal(bootstrap.statusCode, 201, bootstrap.body)
  const ownerCookie = bootstrap.headers['set-cookie'].split(';')[0]
  async function call(method, path, payload, status = 200) {
    const headers = { origin, cookie: ownerCookie, 'x-haku-widget-format': '1', ...(payload === undefined ? {} : { 'content-type': 'application/json' }) }
    const response = await app.inject({ method, url: '/api/v1' + path, payload: payload === undefined ? undefined : JSON.stringify(payload), headers })
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.body)
    return response.json()
  }
  const spaceId = (await call('GET', '/spaces')).items[0].id
  const display = await call('POST', '/spaces/' + spaceId + '/displays', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Hall' }, 201)
  const cipher = integrationCredentialCipher(randomBytes(32))
  const source = await inV1Transaction(pool, db => registerIntegration(db, cipher,
    { name: 'Household HA', kind: 'extension', endpoint: 'haku-runtime://haku.home-assistant', credential: 'token' }, randomUUID()))
  const connection = await inV1Transaction(pool, db => beginCatalogConnection(db, cipher, source.id))
  const catalog = [
    { key: 'light.kitchen', label: 'Kitchen', capabilities: ['light.power.v1'] },
    { key: 'light.hall', label: 'Hall', capabilities: ['light.power.v1'] },
    { key: 'light.porch', label: 'Porch', capabilities: ['light.power.v1'] },
    { key: 'sensor.inside', label: 'Inside', capabilities: ['sensor.number.v1', 'history.sample.v1'] },
    { key: 'sensor.outside', label: 'Outside', capabilities: ['sensor.number.v1', 'history.sample.v1'] },
    { key: 'calendar.home', label: 'Family', capabilities: ['calendar.events.v1', 'calendar.range.v1'] },
    { key: 'calendar.work', label: 'Work', capabilities: ['calendar.events.v1', 'calendar.range.v1'] },
    { key: 'weather.home', label: 'Home', capabilities: ['weather.forecast.v1'] },
  ]
  const identities = await inV1Transaction(pool, async db => {
    await replaceResourceCatalog(db, source.id, connection.generation, 1, catalog)
    return activeCatalogIdentities(db, source.id)
  })
  for (const identity of identities) await inV1Transaction(pool, db => setResourceEnabled(db, source.id, identity.id, true))
  await inV1Transaction(pool, db => setIntegrationWritePolicy(db, source.id, true))
  await recordIntegrationStatus(pool, source.id, connection.generation, 'ready')
  const resources = Object.fromEntries(identities.map(item => [item.key, item.id]))
  const observations = createObservationCache()
  observations.begin(source.id, connection.generation)
  observations.setCatalog(source.id, connection.generation, identities.map(item => ({ id: item.id, key: item.key, capabilities: catalog.find(entry => entry.key === item.key).capabilities })))
  observations.setConnected(source.id, connection.generation, true)
  let sequence = 0
  const report = (key, capability, value) => observations.record(source.id, connection.generation, [{ key, capability, availability: 'ready', value, reportedAt: new Date(Date.now() + ++sequence).toISOString() }])
  return { app, pool, call, display, resources, observations, report, ownerCookie }
}

async function install(call, manifest) {
  const staged = await call('POST', '/widgets/imports', manifest, 201)
  await call('PUT', `/widgets/${staged.definitionId}/active`, { versionId: staged.id, expectedActiveVersionId: null })
  return staged.definitionId
}

async function publish(call, display, widgets, status = 201) {
  const path = '/displays/' + display.id
  const draft = await call('GET', path + '/draft')
  draft.configuration.pages[0].widgets = widgets.map(({ at: _, ...widget }) => ({ settings: {}, ...widget }))
  draft.configuration.pages[0].layouts.landscape.placements = widgets.map(({ id, at }) => ({ instanceId: id, ...at }))
  await call('PUT', path + '/draft', { expectedVersion: draft.version, configuration: draft.configuration })
  const current = await call('GET', path)
  return call('POST', path + '/publications', { expectedVersion: draft.version + 1, expectedRevisionId: current.activeRevisionId }, status)
}

const temperatures = {
  formatVersion: 1, kind: 'widget', key: 'demo.temperatures', release: '1.0.0', title: 'Temperatures', settings: {},
  inputs: {
    now: { capability: 'sensor.number.v1', multiple: { combine: { value: 'sum' } } },
    trend: { capability: 'history.sample.v1', multiple: { max: 4 }, history: { window: '6h', resolution: 'raw', maxItems: 72 } },
  },
  layouts: [{ footprint: '4x2', root: { type: 'column', children: [
    { type: 'repeat', source: { ref: 'now.entries' }, limit: 4, item: { type: 'value', value: { ref: '$item.value' }, unit: { ref: '$item.unit' }, fallback: '—' } },
    { type: 'chart', sources: { t: { ref: 'trend.entries', each: 'samples' } }, scales: { x: { kind: 'time', domain: 'window' }, y: { kind: 'linear', domain: 'fit' } },
      marks: [{ type: 'line', source: 't', x: 'at', y: 'value', paint: 'entry', gaps: 'break' }], summary: 'compare' },
  ] } }],
}

test('a list input binds each resource with its own grants, and the snapshot lists its entries (HAK-481, HAK-482)', { skip: !database }, async t => {
  const { app, pool, call, display, resources, observations, report, ownerCookie } = await server(t)
  const grid = await install(call, switchGrid)
  const temps = await install(call, temperatures)
  const lights = [resources['light.kitchen'], resources['light.hall'], resources['light.porch']]
  const sensors = [resources['sensor.inside'], resources['sensor.outside']]
  const ids = { grid: randomUUID(), temps: randomUUID() }
  // Overrides belong to list inputs only.
  const wrong = await publish(call, display, [{ id: ids.grid, definitionId: grid, bindings: { lights }, inputEntries: { other: {} }, at: { col: 0, row: 0, cols: 4, rows: 2 } }], 422)
  assert.deepEqual(wrong.issues.map(issue => issue.code), ['UNKNOWN_WIDGET_INPUT'])
  const revision = await publish(call, display, [
    { id: ids.grid, definitionId: grid, bindings: { lights }, inputEntries: { lights: { [lights[1]]: { name: 'Landing', color: 'teal' } } }, at: { col: 0, row: 0, cols: 4, rows: 2 } },
    { id: ids.temps, definitionId: temps, bindings: { now: sensors, trend: [...sensors].reverse() }, at: { col: 0, row: 2, cols: 4, rows: 2 } },
  ])
  // Each light is its own binding, granted the switch's action.
  const { rows } = await pool.query(`SELECT instance_id, position, resource_id, actions FROM haku_v1.display_revision_bindings
    WHERE revision_id = $1 AND input_key = 'lights' ORDER BY position`, [revision.id])
  assert.deepEqual(rows.map(row => [row.position, row.resource_id, row.actions]), lights.map((id, index) => [index, id, ['setPower']]))

  const paired = await pairDisplay(app, { origin, ownerCookie, displayId: display.id })
  const token = paired.headers['set-cookie'].split(';')[0].split('=')[1]
  const projection = createRuntimeProjection(pool, observations)
  // Nothing has reported: the list is loading.
  const waiting = (await projection.read(token)).snapshot
  assert.equal(waiting.widgets.find(item => item.instanceId === ids.grid).inputs.lights.availability, 'loading')

  report('light.kitchen', 'light.power.v1', { isOn: true, level: 80 })
  report('light.hall', 'light.power.v1', { isOn: false })
  report('sensor.inside', 'sensor.number.v1', { value: 21.5, unit: '°C', hourly: [] })
  report('sensor.outside', 'sensor.number.v1', { value: 1.2, unit: 'kW' })
  const snapshot = v1RuntimeSnapshotSchema.parse((await projection.read(token)).snapshot)
  const gridState = snapshot.widgets.find(item => item.instanceId === ids.grid)
  assert.equal(gridState.inputs.lights.availability, 'ready')
  assert.deepEqual(gridState.inputs.lights.value.entries.map(({ entry, isOn }) => [entry.key, entry.name, entry.color, entry.index, entry.availability, isOn]), [
    [lights[0], 'Kitchen', 'amber', 0, 'ready', true],
    [lights[1], 'Landing', 'teal', 1, 'ready', false],
    [lights[2], 'Porch', 'red', 2, 'unavailable', undefined],
  ])
  // The porch light hasn't reported, so only the others can be switched, each on its own.
  assert.deepEqual(gridState.availableActions, [
    { inputKey: 'lights', action: 'setPower', resourceId: lights[0] }, { inputKey: 'lights', action: 'setPower', resourceId: lights[1] }])
  // Readings in units that can't share a scale are flagged for Studio.
  const tempsState = snapshot.widgets.find(item => item.instanceId === ids.temps)
  assert.equal(tempsState.inputs.now.value.mixedUnits, true)
  // What the input combines comes along as one (HAK-672).
  assert.deepEqual([tempsState.inputs.now.value.all, tempsState.inputs.now.value.picked, tempsState.inputs.now.value.missing], [{ value: 22.7 }, 2, 0])
  // History is read on request: the snapshot names the entries in the Owner's order for the display to fill.
  assert.deepEqual(tempsState.entries.trend.map(({ key, name, color, index }) => [key, name, color, index]),
    [[sensors[1], 'Outside', 'amber', 0], [sensors[0], 'Inside', 'blue', 1]])

  // The display reads its snapshot again on every report. The packages come from memory, whole, and count only once stored.
  const read = []
  const counted = { connect: async () => {
    const client = await pool.connect()
    return { query: (...args) => { read.push(String(args[0])); return client.query(...args) }, release: () => client.release() }
  } }
  const again = createRuntimeProjection(counted, observations)
  const before = (await again.read(token)).snapshot
  report('sensor.inside', 'sensor.number.v1', { value: 22, unit: '°C', hourly: [] })
  const second = (await again.read(token)).snapshot
  assert.ok(read.length && !read.some(text => text.includes('artifact')), 'packages are not read from the database again')
  assert.equal(second.projectionVersion, before.projectionVersion + 1)
  assert.deepEqual(second.definitions, snapshot.definitions)
  assert.equal((await again.read(token)).snapshot.projectionVersion, second.projectionVersion, 'nothing new keeps the version')

  // A command names its entry, and goes to that entry's binding; a light outside the list is refused.
  const store = createCommandStore(pool, () => true)
  const base = { revisionId: revision.id, instanceId: ids.grid, inputKey: 'lights', action: 'setPower', args: { isOn: true } }
  await store.submit(token, { ...base, commandId: randomUUID(), resourceId: lights[1] })
  const { rows: [command] } = await pool.query('SELECT resource_id, position FROM haku_v1.runtime_commands ORDER BY created_at DESC LIMIT 1')
  assert.deepEqual([command.resource_id, command.position], [lights[1], 1])
  await assert.rejects(store.submit(token, { ...base, commandId: randomUUID(), resourceId: sensors[0] }), error => error.code === 'CONTROL_NOT_ALLOWED')
  // A command that names no entry acts on a one-resource input's binding, as before.
  await store.submit(token, { ...base, commandId: randomUUID(), args: { isOn: false } })
  const { rows: [first] } = await pool.query('SELECT resource_id, position FROM haku_v1.runtime_commands ORDER BY created_at DESC LIMIT 1')
  assert.deepEqual([first.resource_id, first.position], [lights[0], 0])
})

/** Publishes a page with one complication, and reads the text a display makes of the snapshots it receives. */
async function pageWith({ call, display, observations, ownerCookie, app, pool }, choice) {
  const face = await install(call, {
    formatVersion: 1, kind: 'widget', key: 'test.face', release: '1.0.0', title: 'Face', inputs: {}, settings: {},
    slots: { top: { accepts: ['inline'], lines: 1 } },
    layouts: [{ footprint: 'page', root: { type: 'column', children: [
      { type: 'text', text: { ref: '$clock.shortTime' }, role: 'body' },
      { type: 'slot', slot: 'top', style: { type: 'text', text: { ref: '$complication.text' }, role: 'caption', typography: { lines: 1 } } },
    ] } }],
  })
  const path = '/displays/' + display.id
  const top = { id: randomUUID(), settings: {}, ...choice }
  const widget = { id: randomUUID(), definitionId: face, settings: {}, bindings: {}, complications: { top } }
  const draft = await call('GET', path + '/draft')
  Object.assign(draft.configuration.pages[0], { widgets: [widget], fullPage: { instanceId: widget.id } })
  await call('PUT', path + '/draft', { expectedVersion: draft.version, configuration: draft.configuration })
  const current = await call('GET', path)
  await call('POST', path + '/publications', { expectedVersion: draft.version + 1, expectedRevisionId: current.activeRevisionId }, 201)

  const paired = await pairDisplay(app, { origin, ownerCookie, displayId: display.id })
  const token = paired.headers['set-cookie'].split(';')[0].split('=')[1]
  const projection = createRuntimeProjection(pool, observations)
  return async () => {
    const snapshot = v1RuntimeSnapshotSchema.parse((await projection.read(token)).snapshot)
    const manifest = complicationPackagesOf(snapshot).get(top.definitionId)
    const state = snapshot.widgets.find(item => item.instanceId === top.id)
    const item = snapshot.configuration.pages[0].widgets[0].complications.top
    const slots = { top: { manifest, settings: item.settings, resources: widgetResources(manifest, state, item.bindings) } }
    const { text, unavailable } = slotTexts(slots, { now: Date.now(), locale: 'en-GB', timeZone: 'UTC', hourCycle: 'h23' }).top
    return { version: snapshot.projectionVersion, availability: Object.values(state?.inputs ?? {})[0]?.availability, text, unavailable, bindings: item.bindings }
  }
}

test('a complication gets its resource’s reports, the first and every later one (HAK-787)', { skip: !database }, async t => {
  const host = await server(t)
  const { call, resources, report } = host
  const { items } = await call('GET', '/widgets?limit=1000')
  const outside = items.find(item => item.key === 'haku.outside-temperature')
  const read = await pageWith(host, { definitionId: outside.id, bindings: { weather: resources['weather.home'] } })
  const forecast = temperature => ({ condition: 'sunny', temperature, unit: '°C', hourly: [] })
  assert.equal((await read()).availability, 'loading')
  report('weather.home', 'weather.forecast.v1', forecast(28))
  const first = await read()
  assert.deepEqual([first.availability, first.text], ['ready', '28°'])
  report('weather.home', 'weather.forecast.v1', forecast(31))
  const second = await read()
  assert.deepEqual([second.version, second.text], [first.version + 1, '31°'])
})

test('a complication reads several calendars as one, chosen or the household’s own (HAK-792)', { skip: !database }, async t => {
  const host = await server(t)
  const { call, resources, report } = host
  const events = input('calendar', 'calendar.events.v1', { multiple: { max: 8, combine: { events: { by: ['start'] } } } })
  const next = pick('next', events.all('events'), item => [{ field: item.start, after: clock.now }])
  const definitionId = await install(call, defineComplication({
    key: 'test.next-event', release: '1.0.0', title: 'Next event', shape: 'inline', inputs: [events], picks: [next],
    content: { icon: 'event', text: next.item.title, spoken: next.item.title, short: 'Next' },
  }))
  const defaults = await call('GET', '/household/defaults')
  const chosen = [resources['calendar.work'], resources['calendar.home']]
  await call('PUT', '/household/defaults', { calendars: chosen, addNewCalendars: defaults.addNewCalendars, holidayCalendar: null, weather: null, mediaPlayer: null })
  const read = await pageWith(host, { definitionId, bindings: { calendar: v1HouseholdBinding } })
  // Each provider writes its own offset: the dentist comes first, though its text sorts last.
  const at = (hours, offset = 0) => new Date(Date.now() + (hours + offset) * 3_600_000).toISOString().replace(/\.\d+Z$/, offset ? `+0${offset}:00` : 'Z')
  const event = (title, start) => ({ title, start, end: start, allDay: false })
  report('calendar.home', 'calendar.events.v1', { events: [event('Dinner', at(3))] })
  report('calendar.work', 'calendar.events.v1', { events: [event('Earlier', at(-1)), event('Dentist', at(1, 8))] })
  const { text, unavailable, bindings } = await read()
  assert.deepEqual([text, unavailable, bindings.calendar], ['Dentist', false, chosen])
})

test('a snapshot holds a state for every widget and complication a display can have (HAK-787)', () => {
  const state = () => ({ instanceId: randomUUID(), inputs: {}, availableActions: [] })
  const frame = count => ({ v: 1, seq: 1, type: 'state', revisionId: randomUUID(), projectionVersion: 1, widgets: Array.from({ length: count }, state) })
  // 100 widgets, each filling a page with 8 complications.
  assert.equal(v1DisplayStreamSchema.safeParse(frame(900)).success, true)
  assert.equal(v1DisplayStreamSchema.safeParse(frame(901)).success, false)
})
