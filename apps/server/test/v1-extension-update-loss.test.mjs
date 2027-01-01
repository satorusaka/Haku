// Updating an extension when a display can't take all of it (HAK-659): what can stay keeps its place and device, and
// what can't leaves the display once the Owner has seen it, instead of refusing the update.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { v1ExtensionUpdateImpactSchema } from '@haku/contracts'
import { readV1Migrations } from '../src/v1/schema.ts'
import { seedBuiltins } from '../src/v1/modules/widgets/builtins.ts'
import { sortUnfit } from '../src/v1/modules/displays/unfit-widgets.ts'
import { capability, options, server } from '../test-support/unpublished-extensions.mjs'

const v2 = 'example.buses.arrivals.v2'
const arrivals = (name, field = 'count') => ({ name, actions: {}, report: { type: 'object', required: [field], properties: { [field]: { type: 'integer', minimum: 0, maximum: 9 } } } })
const widget = (key, name, { footprints = ['2x2', '4x2'], field = 'count', title = key, release = '1.0.0' } = {}) => ({
  formatVersion: 1, kind: 'widget', key: 'example.buses.' + key, release, title, inputs: { buses: { capability: name } }, settings: {},
  layouts: footprints.map(footprint => ({ footprint, root: { type: 'value', value: { ref: 'buses.' + field } } })),
})
const reporting = (name, field = 'count', value = 3) => `globalThis.__module = {
  catalog: () => ['stop', 'spare'].map(key => ({ key, label: key, capabilities: ['${name}'] })),
  refresh: (ctx, keys) => keys.map(key => ({ key, capability: '${name}', value: { ${field}: ${value} } })),
}`

test('issues of the changing extension go, and others are left alone', () => {
  const [ours, other] = [randomUUID(), randomUUID()]
  const item = (definitionId, more = {}) => ({ id: randomUUID(), definitionId, settings: {}, bindings: {}, ...more })
  const [a, b, c] = [item(ours), item(other), item(ours)]
  const top = item(ours), bottom = item(other)
  const face = item(other, { complications: { top, bottom } })
  const placements = [a, b, c].map(({ id }) => ({ instanceId: id }))
  const configuration = { pages: [{ widgets: [a, b, c], layouts: { landscape: { placements } } }, { widgets: [face], layouts: {}, fullPage: { instanceId: face.id } }] }
  const sort = (...paths) => {
    const { unfit, unrelated } = sortUnfit(configuration, paths.map(path => ({ path: '/configuration/pages/' + path, code: 'X', message: '' })), new Set([ours]))
    return [[...unfit], [...unrelated]]
  }
  assert.deepEqual(sort('0/layouts/landscape/placements/2', '0/widgets/0/bindings/buses', '0/widgets/1/bindings/x'), [[c.id, a.id], [b.id]])
  assert.deepEqual(sort('1/widgets/0/complications/top/bindings/x'), [[top.id], []])
  assert.deepEqual(sort('1/fullPage', '9/widgets/0'), [[], []])
})

/** A capability whose reports can be close to the 64 KB one may have. */
const bulky = { name: 'example.buses.bulky.v1', actions: {}, report: { type: 'object', required: ['lines'], properties: { lines: { type: 'array', maxItems: 100, items: { type: 'string', maxLength: 200 } } } } }

async function household(t, publish) {
  const made = await server(t)
  const { github, call, installPublished, rows, until } = made
  publish(github)
  const extension = await installPublished('1.0.0')
  const connection = await call('POST', '/integrations', { name: 'Our stop', kind: 'extension', endpoint: 'haku-runtime://example.buses', extensionId: extension.id, settings: { accountKey: 'k' } }, 201)
  const ready = () => until(async () => (await call('GET', '/integrations/' + connection.id)).status === 'ready')
  await ready()
  const devices = Object.fromEntries((await rows('SELECT external_key AS key, id FROM haku_v1.resources')).map(row => [row.key, row.id]))
  for (const id of Object.values(devices)) await call('PUT', `/integrations/${connection.id}/resources/${id}/enabled`, { enabled: true })
  const spaceId = (await call('GET', '/spaces')).items[0].id
  async function display(name, widgets) {
    const definitions = new Map((await call('GET', '/widgets?limit=1000')).items.map(item => [item.key.replace('example.buses.', ''), item.id]))
    const { id } = await call('POST', `/spaces/${spaceId}/displays`, { screen: { widthCssPx: 800, heightCssPx: 480 }, name }, 201)
    const { configuration } = await call('GET', `/displays/${id}/draft`)
    const [page] = configuration.pages
    const ids = widgets.map(([key, cols, device = 'stop', at], index) => {
      const instanceId = randomUUID()
      page.widgets.push({ id: instanceId, definitionId: definitions.get(key), settings: {}, bindings: { buses: devices[device] } })
      page.layouts.landscape.placements.push({ instanceId, ...at ?? { col: 0, row: index * 2 }, cols, rows: 2 })
      return instanceId
    })
    await call('PUT', `/displays/${id}/draft`, { expectedVersion: 0, configuration })
    await call('POST', `/displays/${id}/publications`, { expectedVersion: 1, expectedRevisionId: null }, 201)
    return { id, ids }
  }
  async function shown({ id }) {
    const { activeRevisionId } = await call('GET', '/displays/' + id)
    const { configuration: { pages: [page] } } = await call('GET', `/displays/${id}/publications/${activeRevisionId}`)
    const { configuration: { pages: [draft] } } = await call('GET', `/displays/${id}/draft`)
    const bound = await rows('SELECT instance_id AS id, capability FROM haku_v1.display_revision_bindings WHERE revision_id = $1 ORDER BY 1', [activeRevisionId])
    return { revision: activeRevisionId, widgets: page.widgets.map(item => item.id), placed: page.layouts.landscape.placements.map(item => item.instanceId),
      draft: draft.widgets.map(item => item.id), bound: Object.fromEntries(bound.map(row => [row.id, row.capability])) }
  }
  const losses = async version => v1ExtensionUpdateImpactSchema.parse(await call('GET', `/extensions/installed/${extension.id}/update-impact?version=${version}`)).displays
  /** A widget someone imported in Studio, which reads the extension's data but doesn't change with it. */
  async function importWidget() {
    const imported = await call('POST', '/widgets/imports', { ...widget('x', capability), key: 'demo.count' }, 201)
    await call('PUT', `/widgets/${imported.definitionId}/active`, { versionId: imported.id, expectedActiveVersionId: null })
    return imported
  }
  const active = async () => (await call('GET', '/extensions/installed/' + extension.id)).extension.activeVersion
  return { ...made, extension, connection, ready, devices, display, shown, losses, active, importWidget }
}

test('a widget keeps its device when the data it reads moves to a new version', options, async t => {
  const { extension, display, shown, losses, takePublished, call, ready, rows } = await household(t, github => {
    github.publish('1.0.0', { module: reporting(capability), widgets: [widget('next', capability)], capabilities: [arrivals(capability)] })
    github.publish('1.1.0', { module: reporting(v2, 'due'), widgets: [widget('next', v2, { field: 'due', release: '1.1.0' })], capabilities: [arrivals(v2, 'due')] })
  })
  const kitchen = await display('Kitchen', [['next', 2]])
  assert.deepEqual(await losses('1.1.0'), [])
  // Nothing goes, so it needs no agreement and would update by itself at night.
  await takePublished(extension, '1.0.0')
  const after = await shown(kitchen)
  assert.deepEqual([after.widgets, after.draft, after.bound], [kitchen.ids, kitchen.ids, { [kitchen.ids[0]]: v2 }])
  await ready()
  assert.deepEqual((await rows('SELECT capabilities FROM haku_v1.resources'))[0].capabilities, [v2])
  // Rolling back moves it the other way.
  const back = await call('POST', `/extensions/installed/${extension.id}/rollback`, { expectedVersion: '1.1.0' })
  assert.deepEqual(back.heldDisplayIds, [])
  assert.deepEqual((await shown(kitchen)).bound, { [kitchen.ids[0]]: capability })
})

test('a release may change what a capability reports', options, async t => {
  const { extension, display, losses, takePublished, call, ready, shown, importWidget } = await household(t, github => {
    github.publish('1.0.0', { module: reporting(capability), widgets: [widget('next', capability), widget('map', capability)], capabilities: [arrivals(capability)] })
    // The map reads the same field as before; only its data's shape changed.
    const wider = arrivals(capability)
    wider.report.properties.due = { type: 'integer', minimum: 0, maximum: 9 }
    wider.report.required.push('due')
    github.publish('1.1.0', { module: reporting(capability).replace('{ count: 3 }', '{ count: 3, due: 4 }'),
      widgets: [widget('next', capability, { field: 'due', release: '1.1.0' }), widget('map', capability)], capabilities: [wider] })
  })
  const kitchen = await display('Kitchen', [['next', 2], ['map', 2]])
  await importWidget()
  assert.deepEqual(await losses('1.1.0'), [])
  await takePublished(extension, '1.0.0')
  assert.deepEqual((await shown(kitchen)).widgets, kitchen.ids)
  assert.deepEqual((await call('GET', '/capabilities')).items[0].report.required, ['count', 'due'])
  await ready()
  assert.equal((await call('POST', `/extensions/installed/${extension.id}/rollback`, { expectedVersion: '1.1.0' })).extension.activeVersion, '1.0.0')
})

test('a schema an imported widget can’t read is refused', options, async t => {
  const { extension, takePublished, call, active, importWidget } = await household(t, github => {
    github.publish('1.0.0', { module: reporting(capability), widgets: [widget('next', capability)], capabilities: [arrivals(capability)] })
    github.publish('1.1.0', { module: reporting(capability, 'due'), widgets: [widget('next', capability, { field: 'due', release: '1.1.0' })], capabilities: [arrivals(capability, 'due')] })
  })
  const imported = await importWidget()
  const { result } = await takePublished(extension, '1.0.0', 409, { allowRemoval: true })
  assert.deepEqual([result.code, result.issues.map(issue => issue.path)], ['EXTENSION_CAPABILITY_IN_USE', ['/widgets/demo.count']])
  assert.equal(await active(), '1.0.0')
  await call('DELETE', '/widgets/' + imported.definitionId, undefined, 204)
  await takePublished(extension, '1.0.0')
  assert.equal(await active(), '1.1.0')
})

test('widgets that can’t stay are named first, then leave the display and its draft', options, async t => {
  const { extension, connection, display, shown, losses, takePublished, active, rows, call } = await household(t, github => {
    const all = ['next', 'map', 'gone']
    github.publish('1.0.0', { module: reporting(capability), widgets: all.map(key => widget(key, capability, { title: key[0].toUpperCase() + key.slice(1) })), capabilities: [arrivals(capability)] })
    github.publish('1.1.0', { module: reporting(capability, 'count', 4), widgets: [widget('next', capability, { footprints: ['2x2'], title: 'Next buses', release: '1.1.0' }), widget('map', capability, { title: 'Map' })], capabilities: [arrivals(capability)] })
  })
  const kitchen = await display('Kitchen', [['next', 4], ['next', 2], ['gone', 2]])
  const hall = await display('Hall', [['map', 2]])
  const before = [await shown(kitchen), await shown(hall)]

  assert.deepEqual(await losses('1.1.0'), [{ id: kitchen.id, name: 'Kitchen', widgets: ['Gone'], complications: [], photos: false, icons: [] }])
  // Looking changes nothing, and without agreement it is still refused.
  assert.deepEqual([await shown(kitchen), await shown(hall), await active()], [...before, '1.0.0'])
  assert.equal((await takePublished(extension, '1.0.0', 409)).result.code, 'WIDGET_IN_USE')
  assert.deepEqual([await shown(kitchen), await active()], [before[0], '1.0.0'])

  const { result } = await takePublished(extension, '1.0.0', 200, { allowRemoval: true })
  assert.deepEqual([result.extension.activeVersion, result.heldDisplayIds, result.losses], ['1.1.0', [], undefined])
  const after = await shown(kitchen)
  // The next buses lost their 4×2, so that one shrank where it is.
  const stays = kitchen.ids.slice(0, 2)
  assert.deepEqual([after.widgets, after.placed, after.draft, Object.keys(after.bound).sort()], [stays, stays, stays, [...stays].sort()])
  const { configuration: { pages: [page] } } = await call('GET', `/displays/${kitchen.id}/publications/${after.revision}`)
  assert.deepEqual(page.layouts.landscape.placements.map(({ col, row, cols, rows }) => [col, row, cols, rows]), [[0, 0, 2, 2], [0, 2, 2, 2]])
  assert.deepEqual((await shown(hall)).widgets, hall.ids)
  assert.deepEqual(await rows('SELECT * FROM haku_v1.display_widget_holds'), [])

  // The draft still publishes, and what went stays gone after a rollback.
  const draft = await call('GET', `/displays/${kitchen.id}/draft`)
  await call('POST', `/displays/${kitchen.id}/publications`, { expectedVersion: draft.version, expectedRevisionId: draft.activeRevisionId }, 201)
  await call('POST', `/extensions/installed/${extension.id}/rollback`, { expectedVersion: '1.1.0' })
  assert.deepEqual((await shown(kitchen)).widgets, stays)
  assert.equal((await call('GET', '/integrations/' + connection.id)).name, 'Our stop')
})

test('a complication follows its extension: an update keeps it, and one that drops it leaves the place empty', options, async t => {
  const reading = (release, text) => ({
    formatVersion: 1, kind: 'complication', key: 'example.buses.reading', release, title: 'Next bus', shape: 'inline',
    inputs: { buses: { capability } }, settings: { label: { kind: 'text', label: 'Name', default: 'Bus' } },
    content: { icon: 'directions_bus', text: [{ ref: 'buses.count' }, text], spoken: [{ ref: 'buses.count' }, text], short: ['Bus'] },
  })
  const { extension, call, devices, losses, takePublished, rows, pool } = await household(t, github => {
    const about = { module: reporting(capability), widgets: [widget('next', capability)], capabilities: [arrivals(capability)] }
    github.publish('1.0.0', { ...about, complications: [reading('1.0.0', ' min')] })
    github.publish('1.1.0', { ...about, complications: [reading('1.1.0', ' mins')] })
    github.publish('1.2.0', about)
  })
  await seedBuiltins(pool)
  const spaceId = (await call('GET', '/spaces')).items[0].id
  const listed = (await call('GET', '/widgets?limit=1000')).items
  const definition = key => listed.find(item => item.key === key)
  assert.equal(definition('example.buses.reading').extension.id, extension.id)
  const { id } = await call('POST', `/spaces/${spaceId}/displays`, { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Kitchen' }, 201)
  const { configuration } = await call('GET', `/displays/${id}/draft`)
  const face = randomUUID(), place = { id: randomUUID(), definitionId: definition('example.buses.reading').id, settings: { label: 'Work' }, bindings: { buses: devices.stop } }
  Object.assign(configuration.pages[0], { fullPage: { instanceId: face }, widgets: [{ id: face, definitionId: definition('haku.stacked').id, settings: {}, bindings: {}, complications: { first: place } }] })
  await call('PUT', `/displays/${id}/draft`, { expectedVersion: 0, configuration })
  await call('POST', `/displays/${id}/publications`, { expectedVersion: 1, expectedRevisionId: null }, 201)
  const places = async () => {
    const { activeRevisionId } = await call('GET', '/displays/' + id)
    const page = document => document.configuration.pages[0].widgets[0].complications
    const pinned = await rows(`SELECT version.release FROM haku_v1.display_revision_widgets AS placed JOIN haku_v1.widget_versions AS version ON version.id = placed.version_id
      WHERE placed.revision_id = $1 AND placed.definition_id = $2`, [activeRevisionId, place.definitionId])
    return { live: page(await call('GET', `/displays/${id}/publications/${activeRevisionId}`)), draft: page(await call('GET', `/displays/${id}/draft`)), pinned: pinned.map(row => row.release) }
  }
  assert.deepEqual(await places(), { live: { first: place }, draft: { first: place }, pinned: ['1.0.0'] })
  assert.deepEqual((await call('GET', `/extensions/installed/${extension.id}/removal`)).displays, [{ id, name: 'Kitchen', widgetCount: 0, complicationCount: 1, photoBackground: false }])

  // The newest release drops it: said first, then the page stays with an empty place.
  assert.deepEqual(await losses('1.1.0'), [])
  assert.deepEqual(await losses('1.2.0'), [{ id, name: 'Kitchen', widgets: [], complications: ['Next bus'], photos: false, icons: [] }])
  assert.equal((await takePublished(extension, '1.0.0', 409)).result.code, 'WIDGET_IN_USE')
  await takePublished(extension, '1.0.0', 200, { allowRemoval: true })
  const after = await places()
  assert.deepEqual([after.live ?? {}, after.draft ?? {}, after.pinned], [{}, {}, []])
  const draft = await call('GET', `/displays/${id}/draft`)
  await call('POST', `/displays/${id}/publications`, { expectedVersion: draft.version, expectedRevisionId: draft.activeRevisionId }, 201)
})

test('a broken widget from elsewhere doesn’t hold an update back, and keeps what it had', options, async t => {
  const { extension, display, shown, losses, takePublished, rows, devices, importWidget } = await household(t, github => {
    github.publish('1.0.0', { module: reporting(capability), widgets: [widget('next', capability)], capabilities: [arrivals(capability)] })
    github.publish('1.1.0', { module: reporting(capability, 'count', 4), widgets: [widget('next', capability, { title: 'Next buses', release: '1.1.0' })], capabilities: [arrivals(capability)] })
  })
  await importWidget()
  const kitchen = await display('Kitchen', [['next', 2], ['demo.count', 2, 'spare']])
  await rows('UPDATE haku_v1.resources SET retired_at = statement_timestamp() WHERE id = $1', [devices.spare])
  assert.deepEqual(await losses('1.1.0'), [])
  const before = await shown(kitchen)
  assert.equal((await takePublished(extension, '1.0.0', 409)).result.code, 'EXTENSION_UPDATE_BLOCKED')
  await takePublished(extension, '1.0.0', 200, { allowRemoval: true })
  const after = await shown(kitchen)
  assert.notEqual(after.revision, before.revision)
  assert.deepEqual([after.widgets, after.bound], [kitchen.ids, before.bound])
})

test('a display that would be too big is named, and is tried again once it may hold more', options, async t => {
  const { extension, display, shown, losses, takePublished, call, active, rows, pool } = await household(t, github => {
    github.publish('1.0.0', { module: reporting(capability), widgets: [widget('next', capability)], capabilities: [arrivals(capability)] })
    const next = widget('next', capability, { release: '1.1.0' })
    for (let index = 0; index < 31; index++) next.inputs['more' + index] = { capability: bulky.name, optional: true }
    github.publish('1.1.0', { module: reporting(capability, 'count', 4), widgets: [next], capabilities: [arrivals(capability), bulky] })
  })
  const kitchen = await display('Kitchen', [0, 2, 4].flatMap(col => [0, 2].map(row => ['next', 2, 'stop', { col, row }])))
  await display('Hall', [['next', 2]])
  const before = await shown(kitchen)
  const blocked = await call('GET', `/extensions/installed/${extension.id}/update-impact?version=1.1.0`, undefined, 409)
  assert.deepEqual([blocked.code, blocked.affectedDisplayIds], ['EXTENSION_DISPLAY_TOO_LARGE', [kitchen.id]])
  assert.equal((await takePublished(extension, '1.0.0', 409, { allowRemoval: true })).result.code, 'EXTENSION_DISPLAY_TOO_LARGE')
  assert.deepEqual([await shown(kitchen), await active()], [before, '1.0.0'])

  // The migration that raised the limit forgets only the holds that were about size.
  const [{ definition, version }] = await rows('SELECT definition_id AS definition, version_id AS version FROM haku_v1.display_revision_widgets LIMIT 1')
  const migration = (await readV1Migrations()).find(({ name }) => name.startsWith('0138_'))
  for (const [code, left] of [['PUBLICATION_TOO_LARGE', 0], ['UNSUPPORTED_FOOTPRINT', 1]]) {
    await rows('INSERT INTO haku_v1.display_widget_holds (display_id, definition_id, held_version_id, target_version_id, issues) VALUES ($1, $2, $3, $3, $4)',
      [kitchen.id, definition, version, JSON.stringify([{ path: '/configuration', code, message: '' }])])
    await pool.query(migration.sql)
    assert.equal((await rows('SELECT * FROM haku_v1.display_widget_holds')).length, left)
  }
})
