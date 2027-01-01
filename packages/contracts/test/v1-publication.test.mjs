import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { referenceProfile, v1BackgroundSchema, v1BoundResourceIds, v1ConfigurationSchema, v1PublicationIssues, withoutRemovedWidgets, withoutWorkBoard, workBoardWidgets } from '@haku/contracts'

const definitionId = randomUUID()
const widgets = [randomUUID(), randomUUID()].map(id => ({ id, definitionId, bindings: {}, settings: {} }))

function issues(...placements) {
  const config = v1ConfigurationSchema.parse({
    formatVersion: 1, defaultOrientation: 'landscape', profiles: { landscape: referenceProfile }, homePageId: 'home', pageOrder: ['home'],
    pages: [{ id: 'home', name: 'Home', background: null, widgets: widgets.slice(0, placements.length), layouts: {
      landscape: { type: 'grid', placements: placements.map((placement, index) => ({ instanceId: widgets[index].id, cols: 2, rows: 2, ...placement })) },
    } }],
  })
  return v1PublicationIssues(config).map(({ path, code }) => [path, code])
}

const placementPath = '/configuration/pages/0/layouts/landscape/placements/'

test('accepts placements at the right and bottom edges and placements that share an edge', () => {
  assert.deepEqual(issues({ col: 0, row: 0 }, { col: 8, row: 4 }), [])
  assert.deepEqual(issues({ col: 0, row: 0 }, { col: 2, row: 0 }), [])
})

test('rejects placements beyond the right or bottom edge', () => {
  for (const change of [{ col: 9, row: 0 }, { col: 0, row: 5 }]) {
    assert.deepEqual(issues(change), [[placementPath + 0, 'OUT_OF_BOUNDS']])
  }
})

test('rejects placements that overlap by one cell', () => {
  assert.deepEqual(issues({ col: 0, row: 0 }, { col: 1, row: 1 }), [[placementPath + 1, 'OVERLAPPING_PLACEMENT']])
})

test('a Waves shader background from before the swap reads as Warp', () => {
  const background = { type: 'shader', preset: 'waves', colors: null, speed: 1 }
  assert.deepEqual(v1BackgroundSchema.parse(background), { ...background, preset: 'warp' })
  assert.equal(v1BackgroundSchema.safeParse({ ...background, preset: 'ripples' }).success, false)
})

test('an image or Photos background can have one of the offered filters, in the image\'s colours unless it says otherwise', () => {
  const image = { type: 'image', imageId: '00000000-0000-4000-8000-0000000000a1', fit: 'fill', focus: { x: 0.5, y: 0.5 }, dim: 0, blur: 0 }
  assert.deepEqual(v1BackgroundSchema.parse(image), image)
  assert.deepEqual(v1BackgroundSchema.parse({ ...image, filter: { preset: 'dither', amount: 20 } }).filter, { preset: 'dither', amount: 20, colors: 'image' })
  assert.equal(v1BackgroundSchema.parse({ ...image, filter: { preset: 'cmyk', amount: 10 } }).filter.preset, 'cmyk')
  for (const filter of [{ preset: 'water', amount: 20 }, { preset: 'paper', amount: 23 }, { preset: 'paper', amount: 105 }, { preset: 'halftone', amount: 50, colors: 'red' }]) {
    assert.equal(v1BackgroundSchema.safeParse({ ...image, filter }).success, false)
  }
  const photos = { type: 'photos', source: { integrationId: image.imageId, show: 'collections', picks: [{ kind: 'favourites', label: 'Favourites' }] } }
  assert.equal(v1BackgroundSchema.parse(photos).filter, undefined)
  assert.deepEqual(v1BackgroundSchema.parse({ ...photos, filter: { preset: 'paper', amount: 50 } }).filter, { preset: 'paper', amount: 50, colors: 'image' })
})

test('a publication carries a list setting', () => {
  const parse = value => v1ConfigurationSchema.safeParse({
    formatVersion: 1, defaultOrientation: 'landscape', profiles: { landscape: referenceProfile }, homePageId: 'home', pageOrder: ['home'],
    pages: [{ id: 'home', name: 'Home', background: null, widgets: [{ ...widgets[0], settings: { modes: value } }], layouts: {
      landscape: { type: 'grid', placements: [{ instanceId: widgets[0].id, col: 0, row: 0, cols: 2, rows: 2 }] },
    } }],
  })
  assert.equal(parse(['heat', 'cool']).success, true)
  assert.equal(parse(Array.from({ length: 17 }, (_, index) => `mode${index}`)).success, false)
  assert.equal(parse(['x'.repeat(65)]).success, false)
})

test('a publication carries icons picked per option (HAK-151)', () => {
  const parse = value => v1ConfigurationSchema.safeParse({
    formatVersion: 1, defaultOrientation: 'landscape', profiles: { landscape: referenceProfile }, homePageId: 'home', pageOrder: ['home'],
    pages: [{ id: 'home', name: 'Home', background: null, widgets: [{ ...widgets[0], settings: { icons: value } }], layouts: {
      landscape: { type: 'grid', placements: [{ instanceId: widgets[0].id, col: 0, row: 0, cols: 2, rows: 2 }] },
    } }],
  })
  assert.equal(parse({ Quiet: 'moon', 'Level 2': 'fan' }).success, true)
  assert.equal(parse(Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`m${i}`, 'fan']))).success, false)
  assert.equal(parse({ ['x'.repeat(65)]: 'fan' }).success, false)
  assert.equal(parse({ Quiet: 'x'.repeat(65) }).success, false)
  assert.equal(parse({ Quiet: 3 }).success, false)
})

test('a binding is one resource, an ordered list of resources (no limit), each once, or the household', () => {
  const parse = binding => v1ConfigurationSchema.safeParse({
    formatVersion: 1, defaultOrientation: 'landscape', profiles: {}, homePageId: null, pageOrder: [],
    pages: [{ id: 'home', name: 'Home', background: null, widgets: [{ id: randomUUID(), definitionId, bindings: { calendar: binding }, settings: {} }], layouts: {} }],
  }).success
  const ids = Array.from({ length: 9 }, () => randomUUID())
  assert.equal(parse(ids[0]), true)
  assert.equal(parse(null), true)
  assert.equal(parse(ids.slice(0, 8)), true)
  assert.equal(parse(ids), true)
  // P-HAK-17: an input can follow the household's default; it names no resources itself.
  assert.equal(parse('household'), true)
  assert.equal(parse('somewhere'), false)
  assert.deepEqual(v1BoundResourceIds('household'), [])
  assert.equal(parse([]), false)
  assert.equal(parse([ids[0], ids[0]]), false)
  assert.deepEqual(v1BoundResourceIds(ids[0]), [ids[0]])
  assert.deepEqual(v1BoundResourceIds(ids.slice(0, 2)), ids.slice(0, 2))
  assert.deepEqual(v1BoundResourceIds(null), [])
})

test('a Full Page page holds its one widget with no placements, and only it takes complications (HAK-326)', () => {
  const check = (page, extra = []) => v1PublicationIssues(v1ConfigurationSchema.parse({
    formatVersion: 1, defaultOrientation: 'landscape', profiles: { landscape: referenceProfile }, homePageId: 'home', pageOrder: ['home', ...extra.map(item => item.id)],
    pages: [{ id: 'home', name: 'Home', background: null, layouts: { landscape: { type: 'grid', placements: [] } }, ...page }, ...extra],
  })).map(({ path, code }) => [path, code])
  const complications = { top: { id: randomUUID(), definitionId, settings: {}, bindings: {} } }
  assert.deepEqual(check({ widgets: [{ ...widgets[0], complications }], fullPage: { instanceId: widgets[0].id } }), [])
  assert.deepEqual(check({ widgets, fullPage: { instanceId: widgets[0].id } }), [['/configuration/pages/0/fullPage', 'INVALID_FULL_PAGE']])
  assert.deepEqual(check({ widgets: [widgets[0]], fullPage: { instanceId: widgets[0].id },
    layouts: { landscape: { type: 'grid', placements: [{ instanceId: widgets[0].id, col: 0, row: 0, cols: 2, rows: 2 }] } } }),
  [['/configuration/pages/0/layouts/landscape/placements', 'INVALID_PLACEMENT']])
  assert.deepEqual(check({ widgets: [{ ...widgets[0], complications }], layouts: { landscape: { type: 'grid', placements: [{ instanceId: widgets[0].id, col: 0, row: 0, cols: 2, rows: 2 }] } } }),
    [['/configuration/pages/0/widgets/0/complications', 'SLOT_PAGE_ONLY']])
})

test('cover pages are Full Page pages outside the page order, one per event kind (HAK-326)', () => {
  const cover = (id, kind, full = true) => ({ id, name: id, background: null, widgets: full ? [{ ...widgets[0], id: randomUUID() }] : [], layouts: {
    landscape: { type: 'grid', placements: [] } }, cover: kind })
  const withFull = page => page.widgets.length ? { ...page, fullPage: { instanceId: page.widgets[0].id } } : page
  const check = (pages, pageOrder = ['home']) => v1PublicationIssues(v1ConfigurationSchema.parse({
    formatVersion: 1, defaultOrientation: 'landscape', profiles: { landscape: referenceProfile }, homePageId: 'home', pageOrder,
    pages: [{ id: 'home', name: 'Home', background: null, widgets: [], layouts: { landscape: { type: 'grid', placements: [] } } }, ...pages.map(withFull)],
  })).map(({ path, code }) => [path, code])
  assert.deepEqual(check([cover('playing', 'media.playing')]), [])
  assert.deepEqual(check([cover('playing', 'media.playing')], ['home', 'playing']), [['/configuration/pageOrder', 'INVALID_PAGE_ORDER']])
  assert.deepEqual(check([cover('playing', 'media.playing'), cover('again', 'media.playing')]), [['/configuration/pages/2/cover', 'DUPLICATE_COVER']])
  assert.deepEqual(check([cover('playing', 'media.playing', false)]), [['/configuration/pages/1/cover', 'COVER_FULL_PAGE']])
  assert.equal(v1ConfigurationSchema.safeParse({ formatVersion: 1, defaultOrientation: 'landscape', profiles: {}, homePageId: null, pageOrder: [],
    pages: [cover('x', 'doorbell.ring')] }).success, false, 'only host event kinds')
})

test('takes out removed widgets: grid instances, complications, Full Page widgets and covers', () => {
  const gone = randomUUID(), kept = randomUUID()
  const instance = (definition, extra = {}) => ({ id: randomUUID(), definitionId: definition, bindings: {}, settings: {}, ...extra })
  const onGrid = [instance(gone), instance(kept)]
  const face = instance(kept, { complications: { top: { id: randomUUID(), definitionId: gone, settings: {}, bindings: {} } } })
  const lost = instance(gone), cover = instance(gone)
  const empty = { landscape: { type: 'grid', placements: [] } }
  const config = v1ConfigurationSchema.parse({
    formatVersion: 1, defaultOrientation: 'landscape', profiles: { landscape: referenceProfile }, homePageId: 'home', pageOrder: ['home', 'face', 'clock'],
    pages: [
      { id: 'home', name: 'Home', background: null, widgets: onGrid, layouts: { landscape: { type: 'grid', placements: onGrid.map((item, index) => ({ instanceId: item.id, col: index * 2, row: 0, cols: 2, rows: 2 })) } } },
      { id: 'face', name: 'Face', background: null, widgets: [face], layouts: empty, fullPage: { instanceId: face.id } },
      { id: 'clock', name: 'Clock', background: null, widgets: [lost], layouts: empty, fullPage: { instanceId: lost.id } },
      { id: 'playing', name: 'Playing', background: null, widgets: [cover], layouts: empty, fullPage: { instanceId: cover.id }, cover: 'media.playing' },
    ],
  })
  const result = withoutRemovedWidgets(config, item => item.definitionId === gone)
  assert.deepEqual(result.pages.map(page => page.id), ['home', 'face', 'clock'])
  assert.deepEqual(result.pages[0].widgets.map(item => item.id), [onGrid[1].id])
  assert.deepEqual(result.pages[0].layouts.landscape.placements.map(item => item.instanceId), [onGrid[1].id])
  assert.deepEqual(result.pages[1].widgets[0].complications, {})
  assert.equal(result.pages[1].fullPage.instanceId, face.id)
  // The Full Page page stays, empty, so Home and the page order still hold.
  assert.deepEqual([result.pages[2].widgets, result.pages[2].fullPage], [[], undefined])
  assert.deepEqual(v1PublicationIssues(result), [])
  assert.equal(withoutRemovedWidgets(config, () => false), config)
})

test('the work board is left out of publishing, and a widget in one of two layouts is not on it (HAK-730)', () => {
  const [placed, half, board] = ['a', 'b', 'c'].map(id => ({ id, definitionId: 'd', settings: {}, bindings: {} }))
  const at = (id, col) => ({ instanceId: id, col, row: 0, cols: 2, rows: 2 })
  const grid = placements => ({ type: 'grid', placements })
  const profile = { ...referenceProfile }
  const configuration = {
    formatVersion: 1, defaultOrientation: 'landscape', profiles: { landscape: profile, portrait: profile }, pageOrder: ['p', 'full'], homePageId: 'p',
    pages: [{ id: 'p', name: 'Home', background: null, widgets: [placed, half, board],
      layouts: { landscape: grid([at('a', 0), at('b', 2)]), portrait: grid([at('a', 0)]) } },
    { id: 'full', name: 'Clock', background: null, fullPage: { instanceId: 'f' }, widgets: [{ ...placed, id: 'f' }],
      layouts: { landscape: grid([]), portrait: grid([]) } }],
  }
  assert.deepEqual(workBoardWidgets(configuration, configuration.pages[0]), [board])
  const published = withoutWorkBoard(configuration)
  assert.deepEqual(published.pages.map(page => page.widgets.map(widget => widget.id)), [['a', 'b'], ['f']])
  assert.deepEqual(v1PublicationIssues(published, true, false), [])
  assert.equal(withoutWorkBoard(published), published)
  // A place in a layout the display no longer uses doesn't count.
  const { portrait: _, ...profiles } = configuration.profiles
  const turned = { ...configuration, profiles, pages: [{ ...configuration.pages[0], layouts: { portrait: grid([at('a', 0)]), landscape: grid([]) } }] }
  assert.equal(workBoardWidgets(turned, turned.pages[0]).length, 3)
})
