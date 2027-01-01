// Pictures an extension ships for its own widgets (doc 34, HAK-840): drawn again and kept with the release, named in
// the snapshots of displays whose widgets show them, served at the widths displays ask for, and gone with the release.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import sharp from 'sharp'
import { v1ExtensionImageListSchema } from '@haku/contracts'
import { capability, options, server, widget } from '../test-support/unpublished-extensions.mjs'
import { viewImages } from '../src/v1/modules/runtime/extension-images.ts'

const png = (width, height, colour) => sharp({ create: { width, height, channels: 4, background: colour } }).png().toBuffer()
const reporting = `globalThis.__module = {
  catalog: () => [{ key: 'stop', label: 'Stop', capabilities: ['${capability}'] }],
  refresh: (ctx, keys) => keys.map(key => ({ key, capability: '${capability}', value: { count: 3 } })),
}`
const logoWidget = release => ({ ...widget({ release }),
  layouts: [{ footprint: '4x2', root: { type: 'column', children: [
    { type: 'image', source: 'example.buses:operator', label: 'Operator', fallback: { type: 'rule', axis: 'horizontal' } },
    { type: 'value', value: { ref: 'buses.count' } },
  ] } }] })

test('a display gets no more of its images than its share', () => {
  const installed = new Map([
    ['example.buses:a', { src: '/api/v1/runtime/extension-images/' + 'a'.repeat(64), aspect: 1, bytes: 1.5 * 1024 * 1024 }],
    ['example.buses:b', { src: '/api/v1/runtime/extension-images/' + 'b'.repeat(64), aspect: 2, bytes: 1024 * 1024 }],
    ['example.buses:c', { src: '/api/v1/runtime/extension-images/' + 'c'.repeat(64), aspect: 1, bytes: 100 }],
  ])
  const node = source => ({ type: 'image', source, fallback: { type: 'rule' } })
  const images = viewImages([{ layouts: [node('example.buses:a'), node('example.buses:b'), node('example.buses:c'), node('example.buses:gone')] }], installed)
  assert.deepEqual(Object.keys(images), ['example.buses:a', 'example.buses:c'])
})

test('extension images reach displays and Studio at the size they are drawn, and leave with their release', options, async t => {
  const { github, call, send, installPublished, takePublished } = await server(t)
  const raw = path => send('GET', path.slice('/api/v1'.length))
  const [light, dark] = await Promise.all([png(1600, 800, '#7a1fa2'), png(1600, 800, '#e3b3ff')])
  github.publish('1.0.0', { module: reporting, widgets: [logoWidget('1.0.0')], images: { operator: [light, dark] } })
  github.publish('1.1.0', { module: reporting, widgets: [widget({ release: '1.1.0' })] })
  const extension = await installPublished('1.0.0')

  const { images } = v1ExtensionImageListSchema.parse(await call('GET', '/extensions/images'))
  assert.deepEqual(Object.keys(images), ['example.buses:operator'])
  const { src, dark: night, aspect } = images['example.buses:operator']
  assert.equal(aspect, 2)
  assert.notEqual(src, night)

  // Haku keeps its own copy, at most 1024 pixels a side, and draws smaller ones.
  const kept = await raw(src)
  assert.equal(kept.statusCode, 200)
  assert.equal(kept.headers['content-type'], 'image/webp')
  assert.deepEqual(await sharp(kept.rawPayload).metadata().then(({ width, height }) => [width, height]), [1024, 512])
  const small = await raw(src + '?w=256')
  assert.deepEqual(await sharp(small.rawPayload).metadata().then(({ width, height }) => [width, height]), [256, 128])

  const spaceId = (await call('GET', '/spaces')).items[0].id
  const definitionId = (await call('GET', '/widgets?limit=1000')).items.find(item => item.key === 'example.buses.next').id
  const { id } = await call('POST', `/spaces/${spaceId}/displays`, { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Kitchen' }, 201)
  const { configuration } = await call('GET', `/displays/${id}/draft`)
  const instanceId = randomUUID()
  configuration.pages[0].widgets.push({ id: instanceId, definitionId, settings: {}, bindings: { buses: null } })
  configuration.pages[0].layouts.landscape.placements.push({ instanceId, col: 0, row: 0, cols: 4, rows: 2 })
  await call('PUT', `/displays/${id}/draft`, { expectedVersion: 0, configuration })
  await call('POST', `/displays/${id}/publications`, { expectedVersion: 1, expectedRevisionId: null }, 201)
  const live = async () => (await call('GET', `/owner/displays/${id}/live`)).snapshot.images
  assert.deepEqual(await live(), { 'example.buses:operator': { src, dark: night, aspect: 2 } })

  // The next release drops the image with the widget that showed it; its files go when no release keeps them.
  await takePublished(extension, '1.0.0')
  assert.deepEqual(v1ExtensionImageListSchema.parse(await call('GET', '/extensions/images')).images, {})
  assert.equal(await live(), undefined)
  assert.equal((await raw(src)).statusCode, 404)
})
