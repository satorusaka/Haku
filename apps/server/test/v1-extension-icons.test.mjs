// Icons that extensions add (doc 34, HAK-335): stored with the release, sent to displays that use them, listed for
// Studio, and an update that drops one still goes ahead, naming the displays that showed it.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { v1ExtensionIconListSchema, v1ExtensionUpdateImpactSchema } from '@haku/contracts'
import { capability, options, server, widget } from '../test-support/unpublished-extensions.mjs'
import { withoutMissingIcons } from '../src/v1/modules/runtime/icons.ts'

const tram = { label: 'Tram', keywords: ['rail'], regular: ['M4 4h16v16H4Z'] }
const bus = { label: 'Double-decker bus', regular: ['M6 2h12v18H6Z'], fill: ['M6 2h12v18H6Zm2 2v6h8V4Z'] }
const reporting = `globalThis.__module = {
  catalog: () => [{ key: 'stop', label: 'Stop', capabilities: ['${capability}'] }],
  refresh: (ctx, keys) => keys.map(key => ({ key, capability: '${capability}', value: { count: 3 } })),
}`
const iconWidget = release => ({ ...widget({ release }), settings: { icon: { kind: 'icon', label: 'Icon', default: 'directions_bus' } },
  layouts: [{ footprint: '4x2', root: { type: 'column', children: [{ type: 'icon', name: { ref: '$settings.icon' } }, { type: 'value', value: { ref: 'buses.count' } }] } }] })

test('a setting naming an icon nobody draws falls back to the widget default', () => {
  const known = new Map([['example.buses:tram', {}]])
  const configuration = { pages: [{ widgets: [{ id: 'a', settings: { icon: 'example.buses:bus', other: 'example.buses:tram', options: { on: 'example.buses:bus', off: 'lightbulb' } } }] }] }
  assert.deepEqual(withoutMissingIcons(configuration, known).pages[0].widgets[0].settings, { other: 'example.buses:tram', options: { off: 'lightbulb' } })
  const untouched = { pages: [{ widgets: [{ id: 'a', settings: { icon: 'lightbulb' } }] }] }
  assert.equal(withoutMissingIcons(untouched, known), untouched)
})

test('extension icons reach Studio and displays, and an update that drops one warns but goes ahead', options, async t => {
  const { github, call, installPublished, takePublished } = await server(t)
  github.publish('1.0.0', { module: reporting, widgets: [iconWidget('1.0.0')], icons: { tram, bus_double_deck: bus } })
  github.publish('1.1.0', { module: reporting, widgets: [iconWidget('1.1.0')], icons: { tram } })
  const extension = await installPublished('1.0.0')

  const { items } = v1ExtensionIconListSchema.parse(await call('GET', '/extensions/icons'))
  assert.deepEqual(items.map(item => [item.name, item.label, item.extension.title, item.fill.length]),
    [['example.buses:bus_double_deck', 'Double-decker bus', 'Buses', 1], ['example.buses:tram', 'Tram', 'Buses', 1]])
  assert.deepEqual(items[1].fill, tram.regular)

  // A display whose widget shows the bus icon.
  const connection = await call('POST', '/integrations', { name: 'Stop', kind: 'extension', endpoint: 'haku-runtime://example.buses', extensionId: extension.id, settings: { accountKey: 'k' } }, 201)
  const spaceId = (await call('GET', '/spaces')).items[0].id
  const definitionId = (await call('GET', '/widgets?limit=1000')).items.find(item => item.key === 'example.buses.next').id
  const { id } = await call('POST', `/spaces/${spaceId}/displays`, { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Kitchen' }, 201)
  const { configuration } = await call('GET', `/displays/${id}/draft`)
  const instanceId = randomUUID()
  configuration.pages[0].widgets.push({ id: instanceId, definitionId, settings: { icon: 'example.buses:bus_double_deck' }, bindings: { buses: null } })
  configuration.pages[0].layouts.landscape.placements.push({ instanceId, col: 0, row: 0, cols: 4, rows: 2 })
  await call('PUT', `/displays/${id}/draft`, { expectedVersion: 0, configuration })
  await call('POST', `/displays/${id}/publications`, { expectedVersion: 1, expectedRevisionId: null }, 201)
  void connection
  const live = async () => {
    const { snapshot } = await call('GET', `/owner/displays/${id}/live`)
    return { icons: Object.keys(snapshot.icons ?? {}).filter(name => name.includes(':')), settings: snapshot.configuration.pages[0].widgets[0].settings }
  }
  // The display gets the drawing of the extension icon its widget shows.
  assert.deepEqual(await live(), { icons: ['example.buses:bus_double_deck'], settings: { icon: 'example.buses:bus_double_deck' } })

  const impact = v1ExtensionUpdateImpactSchema.parse(await call('GET', `/extensions/installed/${extension.id}/update-impact?version=1.1.0`))
  assert.deepEqual(impact.displays.map(display => [display.name, display.widgets, display.icons]), [['Kitchen', [], ['Double-decker bus']]])
  // Nothing else is lost, so the update needs no agreement.
  const { result } = await takePublished(extension, '1.0.0')
  assert.equal(result.extension.activeVersion, '1.1.0')
  assert.deepEqual((v1ExtensionIconListSchema.parse(await call('GET', '/extensions/icons'))).items.map(item => item.name), ['example.buses:tram'])
  // The display falls back to the widget's own default; a rollback brings the Owner's pick back.
  assert.deepEqual(await live(), { icons: [], settings: {} })
  await call('POST', `/extensions/installed/${extension.id}/rollback`, { expectedVersion: '1.1.0' })
  assert.deepEqual((await live()).settings, { icon: 'example.buses:bus_double_deck' })
})
