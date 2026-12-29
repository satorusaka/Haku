import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { v1IntegrationProviderListSchema, v1IntegrationReplacementPlanSchema, v1IntegrationReplacementSchema } from '@haku/contracts'
import pg from 'pg'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database, inV1Transaction } from '../src/v1/database.ts'
import { likeness, matchResources } from '../src/v1/modules/displays/replacement-match.ts'
import { swapResources } from '../src/v1/modules/displays/replacement.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { activeCatalogIdentities, beginCatalogConnection, registerIntegration, replaceResourceCatalog } from '../src/v1/modules/integrations/catalog.ts'
import { integrationCredentialCipher } from '../src/v1/modules/integrations/credentials.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { seedBuiltins } from '../src/v1/modules/widgets/builtins.ts'
import { readBundledExtensions, syncBundledExtension } from '../src/v1/modules/extensions/bundled.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'

// Replacing one connection with another across displays (HAK-518), and what Add integration offers (HAK-517).
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const origin = 'https://haku.test'

const source = (id, label, needs, more = {}) => ({ id, key: id, label, deviceClass: null, needs, ...more })
const candidate = (id, label, capabilities, more = {}) => ({ id, key: id, label, deviceClass: null, capabilities, ...more })

test('names match by words, and a shortened word counts', () => {
  assert.equal(likeness('Kitchen temp', 'Kitchen temperature'), 1)
  assert.equal(likeness('Bedroom lamp', 'Kitchen lamp'), 0.5)
  assert.equal(likeness('Sensor 1', 'Sensor 10'), 0.5)
  assert.equal(likeness('Café', 'cafe'), 1)
  assert.equal(likeness('', 'Lamp'), 0)
  assert.equal(likeness('客厅灯', '客厅灯'), 1)
})

test('each resource gets one suggestion that can do what its widgets need', () => {
  const matches = matchResources([
    source('lights', 'Living room lights', ['light.control.v1']),
    source('temp', 'Kitchen temp', ['sensor.number.v1'], { deviceClass: 'temperature' }),
    source('door', 'Front door', ['sensor.state.v1']),
    source('blind', 'Study blind', ['cover.position.v1']),
    source('fan', 'Balcony fan', ['fan.control.v1']),
  ], [
    candidate('n-lights', 'Living Room Lights', ['light.power.v1', 'light.control.v1']),
    candidate('n-temp', 'Kitchen temperature', ['sensor.number.v1'], { deviceClass: 'temperature' }),
    candidate('n-door-1', 'Front door', ['sensor.state.v1']),
    candidate('n-door-2', 'Front door', ['sensor.state.v1']),
    // The same name, but it can't do what the widget needs.
    candidate('n-blind', 'Study blind', ['control.press.v1']),
    candidate('n-fan', 'Bedroom fan', ['fan.control.v1']),
  ], false)
  assert.deepEqual(Object.fromEntries(matches), {
    lights: { resourceId: 'n-lights', doubt: null },
    temp: { resourceId: 'n-temp', doubt: 'name' },
    door: { resourceId: 'n-door-1', doubt: 'several' },
  })
})

test('a better match keeps its candidate, another kind of sensor is doubted, and keys count between like connections', () => {
  const sensors = [source('a', 'Bedroom window sensor', ['sensor.number.v1']), source('b', 'Bedroom window', ['sensor.number.v1'])]
  const offered = [candidate('n', 'Bedroom window', ['sensor.number.v1'])]
  assert.deepEqual(Object.fromEntries(matchResources(sensors, offered, false)), { b: { resourceId: 'n', doubt: null } })
  assert.equal(matchResources([source('a', 'Hall', ['sensor.number.v1'], { deviceClass: 'humidity' })],
    [candidate('n', 'Hall', ['sensor.number.v1'], { deviceClass: 'temperature' })], false).get('a').doubt, 'kind')
  const renamed = [candidate('n', 'Something else', ['sensor.number.v1'], { key: 'a' })]
  assert.deepEqual(matchResources([sensors[0]], renamed, true).get('a'), { resourceId: 'n', doubt: null })
  assert.equal(matchResources([sensors[0]], renamed, false).size, 0)
})

test('swapping keeps a list’s order and names, and holds a resource once', () => {
  const [a, b, c, x] = Array.from({ length: 4 }, () => randomUUID())
  const widget = { id: randomUUID(), definitionId: randomUUID(), settings: {}, bindings: { readings: [a, b, c], other: 'household' }, inputEntries: { readings: { [a]: { name: 'First' } } } }
  const configuration = { pages: [{ widgets: [widget] }, { widgets: [{ ...widget, id: randomUUID(), bindings: { readings: c } }] }] }
  const { configuration: next, widgetIds } = swapResources(configuration, new Map([[a, x], [b, x]]))
  assert.deepEqual(widgetIds, [widget.id])
  assert.deepEqual(next.pages[0].widgets[0].bindings, { readings: [x, c], other: 'household' })
  assert.deepEqual(next.pages[0].widgets[0].inputEntries, { readings: { [x]: { name: 'First' } } })
  assert.equal(next.pages[1].widgets[0], configuration.pages[1].widgets[0])
  assert.equal(swapResources(configuration, new Map()).configuration, configuration)
})

async function setup(t) {
  const suffix = randomBytes(8).toString('hex')
  const name = `haku_replace_${suffix}`
  const role = `haku_replace_serve_${suffix}`
  const rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let pool, app, lifecycle
  t.after(async () => {
    try {
      await app?.close()
      await lifecycle?.close()
      await pool?.end()
      await dropTestDatabase(admin, name, role)
    } finally { await admin.end() }
  })
  await admin.query(`CREATE DATABASE ${name}`)
  await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${rolePassword}'`)
  const url = new URL(database)
  url.pathname = '/' + name
  const migration = await acquireV1Database(url.href, 'migrate', () => {})
  try { await migrateV1Schema(migration.client, await readV1Migrations(), role) } finally { await migration.close() }
  url.username = role
  url.password = rolePassword
  pool = new pg.Pool({ connectionString: url.href })
  await seedBuiltins(pool)

  const key = randomBytes(32)
  const cipher = integrationCredentialCipher(key)
  async function connect(label, resources) {
    const added = await inV1Transaction(pool, db => registerIntegration(db, cipher, { name: label, kind: 'extension', endpoint: 'haku-runtime://haku.home-assistant', credential: 'token' }, randomUUID()))
    const connection = await inV1Transaction(pool, db => beginCatalogConnection(db, cipher, added.id))
    await inV1Transaction(pool, db => replaceResourceCatalog(db, added.id, connection.generation, 1, resources))
    const ids = new Map((await inV1Transaction(pool, db => activeCatalogIdentities(db, added.id))).map(item => [item.key, item.id]))
    return { id: added.id, of: resource => ids.get(resource) }
  }
  const old = await connect('Old', [
    { key: 'light.living', label: 'Living room lights', capabilities: ['light.power.v1', 'light.control.v1'] },
    { key: 'sensor.kitchen', label: 'Kitchen temp', capabilities: ['sensor.number.v1'], deviceClass: 'temperature' },
    { key: 'sensor.hall', label: 'Hall', capabilities: ['sensor.number.v1'], deviceClass: 'temperature' },
    { key: 'fan.balcony', label: 'Balcony fan', capabilities: ['fan.control.v1'] },
    { key: 'weather.home', label: 'Home', capabilities: ['weather.forecast.v1'] },
    { key: 'light.spare', label: 'Spare', capabilities: ['light.power.v1'] },
  ])
  const next = await connect('New', [
    { key: 'l1', label: 'Living room lights', capabilities: ['light.power.v1', 'light.control.v1'] },
    { key: 's1', label: 'Kitchen temperature', capabilities: ['sensor.number.v1'], deviceClass: 'temperature' },
    { key: 's2', label: 'Hall', capabilities: ['sensor.number.v1'], deviceClass: 'temperature' },
    { key: 'w1', label: 'Home weather', capabilities: ['weather.forecast.v1'] },
    { key: 'm1', label: 'Lounge', capabilities: ['media.playback.v1'] },
  ])
  lifecycle = createIntegrationLifecycle(pool, key)
  const code = opaqueToken()
  app = createV1App(() => true, false, { pool, origin, cursorKey: randomBytes(32), integrations: lifecycle, setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 } })
  let ownerCookie
  async function call(method, path, payload, status = 200, cookie = ownerCookie) {
    const response = await app.inject({ method, url: '/api/v1' + path, payload, headers: { origin, 'x-haku-widget-format': '1', ...(cookie ? { cookie } : {}) } })
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.body)
    return response
  }
  const body = async (...args) => (await call(...args)).json()
  const password = 'test-replacement-password'
  const cookieOf = response => response.headers['set-cookie'].split(';')[0]
  ownerCookie = cookieOf(await call('POST', '/auth/bootstrap', { code, username: 'Owner', password }, 201))
  const spaceId = (await body('GET', '/spaces')).items[0].id
  const invite = await body('POST', '/invitations', { spaceIds: [spaceId] }, 201)
  const editor = cookieOf(await call('POST', '/auth/invitations/redeem', { code: invite.code, username: 'Editor', password }, 201, ''))
  const definitions = (await body('GET', '/widgets?limit=1000')).items
  const definition = key => definitions.find(item => item.key === key).id

  /** Puts widgets side by side on a display's page: [widget key, bindings, cols, rows]. */
  async function draw(displayId, widgets) {
    const draft = await body('GET', `/displays/${displayId}/draft`)
    const page = draft.configuration.pages[0]
    let col = 0
    let row = 0
    page.layouts.landscape.placements = []
    page.widgets = widgets.map(([key, bindings, cols, rows, more]) => {
      const id = randomUUID()
      if (col + cols > 10) { col = 0; row += 2 }
      page.layouts.landscape.placements.push({ instanceId: id, col, row, cols, rows })
      col += cols
      return { id, definitionId: definition(key), bindings, settings: {}, ...more }
    })
    await call('PUT', `/displays/${displayId}/draft`, { expectedVersion: draft.version, configuration: draft.configuration })
  }
  async function publish(displayId) {
    const draft = await body('GET', `/displays/${displayId}/draft`)
    return body('POST', `/displays/${displayId}/publications`, { expectedVersion: draft.version, expectedRevisionId: draft.activeRevisionId }, 201)
  }
  const addDisplay = async label => (await body('POST', `/spaces/${spaceId}/displays`, { screen: { widthCssPx: 800, heightCssPx: 480 }, name: label }, 201)).id
  const drafted = async displayId => (await body('GET', `/displays/${displayId}/draft`)).configuration.pages[0].widgets.map(widget => Object.values(widget.bindings)[0])
  /** The resources a display's published widgets are bound to, in widget and list order. */
  async function live(displayId) {
    const { activeRevisionId } = await body('GET', `/displays/${displayId}`)
    const revision = await body('GET', `/displays/${displayId}/publications/${activeRevisionId}`)
    const { rows } = await pool.query('SELECT instance_id, resource_id FROM haku_v1.display_revision_bindings WHERE revision_id = $1 ORDER BY position', [activeRevisionId])
    return revision.configuration.pages[0].widgets.map(widget => rows.filter(row => row.instance_id === widget.id).map(row => row.resource_id))
  }
  return { pool, call, body, editor, old, next, draw, publish, addDisplay, drafted, live }
}

test('Add integration lists every provider the same way', { skip: !database }, async t => {
  const { pool, body, call, editor } = await setup(t)
  await syncBundledExtension(pool, (await readBundledExtensions()).find(({ manifest }) => manifest.id === 'haku.home-assistant'))
  const { items } = v1IntegrationProviderListSchema.parse(await body('GET', '/integration-providers'))
  const [homeAssistant] = items
  assert.deepEqual([items.length, homeAssistant.title, homeAssistant.builtIn, homeAssistant.connections, homeAssistant.endpoint, homeAssistant.signsInAtAddress],
    [1, 'Home Assistant', true, 0, null, true])
  assert.ok(homeAssistant.address && homeAssistant.token && homeAssistant.settings.length && homeAssistant.controls)
  await call('GET', '/integration-providers', undefined, 403, editor)
})

test('replacing a connection moves published widgets, drafts and defaults, and can be undone', { skip: !database }, async t => {
  const { call, body, editor, old, next, draw, publish, addDisplay, drafted, live } = await setup(t)
  const hallway = await addDisplay('Hallway')
  const kitchen = await addDisplay('Kitchen')
  const untouched = await addDisplay('Study')
  await body('PUT', '/household/defaults', { calendars: [], addNewCalendars: true, holidayCalendar: null, weather: old.of('weather.home'), mediaPlayer: null })
  const readings = [old.of('sensor.kitchen'), old.of('sensor.hall')]
  const lamp = ['haku.lamp', { light: old.of('light.living') }, 2, 2]
  const columns = ['haku.columns', { readings }, 4, 2, { inputEntries: { readings: { [readings[0]]: { name: 'Stove' } } } }]
  const weather = ['haku.weather', { weather: 'household' }, 2, 2]
  const fan = ['haku.fan', { fan: old.of('fan.balcony') }, 2, 2]
  await draw(hallway, [lamp, columns, weather, fan])
  await publish(hallway)
  // Unpublished edits: the draft drops the fan and shows the kitchen on its own.
  await draw(hallway, [lamp, columns, weather, ['haku.readout', { sensor: old.of('sensor.kitchen') }, 2, 2]])
  await draw(kitchen, [lamp])
  await draw(untouched, [['haku.readout', { sensor: next.of('s2') }, 2, 2]])
  await publish(untouched)
  const studyBefore = await body('GET', `/displays/${untouched}`)

  const path = `/integrations/${old.id}/replacement`
  await call('GET', path, undefined, 403, editor)
  await call('POST', path, { with: next.id, resources: [{ from: old.of('light.living'), to: next.of('l1') }] }, 403, editor)
  const bare = v1IntegrationReplacementPlanSchema.parse(await body('GET', path))
  assert.deepEqual([bare.candidates.length, bare.resources.every(resource => resource.match === null)], [0, true])
  assert.equal((await body('GET', `${path}?with=${old.id}`, undefined, 422)).code, 'SAME_INTEGRATION')

  const plan = v1IntegrationReplacementPlanSchema.parse(await body('GET', `${path}?with=${next.id}`))
  const row = key => plan.resources.find(resource => resource.id === old.of(key))
  assert.equal(plan.resources.length, 5, 'only resources something uses')
  assert.deepEqual(row('light.living').match, { resourceId: next.of('l1'), doubt: null })
  assert.deepEqual(row('sensor.kitchen').match, { resourceId: next.of('s1'), doubt: 'name' })
  assert.deepEqual([row('weather.home').householdDefault, row('weather.home').widgetCount, row('weather.home').match.resourceId], [true, 0, next.of('w1')])
  assert.equal(row('fan.balcony').match, null)
  assert.ok(!plan.candidates.some(item => item.id === next.of('m1')), 'nothing in use needs a player')
  assert.deepEqual(plan.displays.map(({ name, published, unpublishedEdits }) => [name, published, unpublishedEdits]).sort(), [['Hallway', true, true], ['Kitchen', false, false]])

  assert.deepEqual(plan.displays.map(display => display.widgets.length).sort(), [1, 6])
  assert.ok(plan.displays.some(display => display.widgets.some(ids => ids.length === 2)), 'a list widget uses two')

  // What a widget needs is checked again when replacing, and nothing changes when any of it is wrong.
  const before = [await live(hallway), await drafted(hallway), await drafted(kitchen)]
  const wrong = await body('POST', path, { with: next.id, resources: [{ from: old.of('light.living'), to: next.of('s1') }] }, 422)
  assert.deepEqual([wrong.code, wrong.issues[0].code], ['INVALID_REPLACEMENT', 'INCOMPATIBLE_RESOURCE'])
  assert.deepEqual([await live(hallway), await drafted(hallway), await drafted(kitchen)], before)

  const resources = plan.resources.filter(resource => resource.match).map(resource => ({ from: resource.id, to: resource.match.resourceId }))
  const done = v1IntegrationReplacementSchema.parse(await body('POST', path, { with: next.id, resources }))
  assert.deepEqual(done.displays.map(display => [display.name, display.widgetCount]).sort(), [['Hallway', 5], ['Kitchen', 1]])
  assert.deepEqual([done.keptDisplays, done.householdDefaults], [[], true])
  const moved = [next.of('s1'), next.of('s2')]
  assert.deepEqual(await live(hallway), [[next.of('l1')], moved, [next.of('w1')], [old.of('fan.balcony')]])
  assert.deepEqual(await drafted(hallway), [next.of('l1'), moved, 'household', next.of('s1')])
  assert.deepEqual(await drafted(kitchen), [next.of('l1')])
  const draft = await body('GET', `/displays/${hallway}/draft`)
  assert.deepEqual(draft.configuration.pages[0].widgets[1].inputEntries, { readings: { [next.of('s1')]: { name: 'Stove' } } })
  assert.equal((await body('GET', '/household/defaults')).weather, next.of('w1'))
  assert.equal((await body('GET', `/displays/${untouched}`)).activeRevisionId, studyBefore.activeRevisionId)
  // The fan has no replacement, so the old connection is still in use.
  assert.equal((await body('DELETE', `/integrations/${old.id}`, undefined, 409)).code, 'INTEGRATION_IN_USE')

  const undo = `/integration-replacements/${done.id}/undo`
  await call('POST', undo, undefined, 403, editor)
  assert.deepEqual(await body('POST', undo), { keptDisplays: [] })
  assert.deepEqual([await live(hallway), await drafted(hallway), await drafted(kitchen)], before)
  assert.equal((await body('GET', '/household/defaults')).weather, old.of('weather.home'))
  await call('POST', undo, undefined, 404)
})

test('undo leaves what changed since alone, and retiring the old connection ends it', { skip: !database }, async t => {
  const { call, body, old, next, draw, publish, addDisplay, drafted, live } = await setup(t)
  const [hallway, kitchen] = [await addDisplay('Hallway'), await addDisplay('Kitchen')]
  const lamp = ['haku.lamp', { light: old.of('light.living') }, 2, 2]
  for (const display of [hallway, kitchen]) { await draw(display, [lamp]); await publish(display) }
  const path = `/integrations/${old.id}/replacement`
  // Weather is Automatic and stands for the old connection's, so the plan offers to move it too.
  const plan = await body('GET', `${path}?with=${next.id}`)
  assert.deepEqual(plan.resources.map(resource => [resource.label, resource.householdDefault]).sort(), [['Home', true], ['Living room lights', false]])
  const resources = plan.resources.map(resource => ({ from: resource.id, to: resource.match.resourceId }))
  const first = await body('POST', path, { with: next.id, resources })
  assert.equal((await body('GET', '/household/defaults')).weather, next.of('w1'))
  await draw(kitchen, [['haku.readout', { sensor: next.of('s2') }, 2, 2]])
  assert.deepEqual((await body('POST', `/integration-replacements/${first.id}/undo`)).keptDisplays, [{ id: kitchen, name: 'Kitchen' }])
  assert.deepEqual([await live(hallway), await drafted(hallway)], [[[old.of('light.living')]], [old.of('light.living')]])
  assert.deepEqual(await drafted(kitchen), [next.of('s2')])
  assert.deepEqual(await live(kitchen), [[old.of('light.living')]])

  const second = await body('POST', path, { with: next.id, resources })
  assert.deepEqual(second.displays.map(display => display.name).sort(), ['Hallway', 'Kitchen'])
  await call('DELETE', `/integrations/${old.id}`, undefined, 204)
  await call('POST', `/integration-replacements/${second.id}/undo`, undefined, 404)
})
