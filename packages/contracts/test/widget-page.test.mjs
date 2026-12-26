import assert from 'node:assert/strict'
import { test } from 'node:test'
import { widgetLayoutFor, widgetPageSize, validateManifest } from '@haku/contracts/widgets'
import watchFace from '../../../examples/widgets/watch-face.ts'
import stacked from '../../../examples/widgets/stacked.ts'

const codes = manifest => validateManifest(manifest).map(d => d.code + ' ' + d.path)
const text = { type: 'text', text: 'Face' }
const face = (root, slots = { top: { accepts: ['text'] } }, layouts) => ({
  formatVersion: 1, kind: 'widget', key: 'demo.face', release: '1.0.0', title: 'Face', inputs: {}, settings: {}, slots,
  layouts: layouts ?? [{ footprint: 'page', root }],
})
const placed = { type: 'column', children: [{ type: 'slot', slot: 'top' }, text] }

test('the watch face publishes as a page in both orientations with two slots', () => {
  assert.deepEqual(validateManifest(watchFace), [])
  const pages = watchFace.layouts.filter(layout => layout.footprint === 'page')
  assert.deepEqual(pages.map(layout => layout.orientation), ['landscape', 'portrait'])
  assert.deepEqual(Object.keys(watchFace.slots), ['top', 'bottom'])
})

test('the calendar day pages fill a page at each size with optional places, and the built-in complications fit them', async () => {
  for (const [name, places] of [['agenda', 2], ['day-timeline', 2], ['programme', 3]]) {
    const { default: page } = await import(`../../../examples/widgets/${name}.ts`)
    assert.deepEqual(validateManifest(page), [], name)
    const pages = page.layouts.filter(layout => layout.footprint === 'page')
    assert.deepEqual(pages.map(layout => layout.size + '/' + layout.orientation), ['compact/landscape', 'compact/portrait', 'regular/landscape', 'regular/portrait'], name)
    assert.equal(pages.length, page.layouts.length, name)
    assert.deepEqual(Object.values(page.slots).map(slot => [slot.accepts, Boolean(slot.required)]), Array(places).fill([['inline', 'text'], false]), name)
  }
  for (const name of ['outside-temperature', 'sunset']) {
    const { default: complication } = await import(`../../../examples/widgets/${name}.ts`)
    assert.deepEqual(validateManifest(complication), [], name)
    assert.equal(complication.shape, 'inline', name)
  }
})

test('the Clock and Date designs fill a page with one layout for each orientation, numerals as scene text', async () => {
  for (const name of ['stacked', 'words', 'day-dial', 'big-date', 'date-page', 'this-week', 'serif-date', 'year']) {
    const { default: widget } = await import(`../../../examples/widgets/${name}.ts`)
    assert.deepEqual(validateManifest(widget).filter(item => item.severity === 'error'), [], name)
    const pages = widget.layouts.filter(layout => layout.footprint === 'page')
    assert.deepEqual(pages.map(layout => layout.size + '/' + layout.orientation), ['undefined/landscape', 'undefined/portrait'], name)
    // Pages show the page background, never the tile surface.
    assert.ok(pages.every(layout => layout.background === undefined), name)
  }
  // Stacked: hours in the face's own ink, minutes in the key colour, scaled past the text cap.
  const marks = JSON.stringify(stacked.layouts.filter(layout => layout.footprint === 'page').map(layout => layout.root))
  assert.match(marks, /"text":\{"ref":"\$clock.hours"\},"size":\d+,"paint":"ink"/)
  assert.match(marks, /"text":\{"ref":"\$clock.minutes"\},"size":\d+,"paint":"accent"/)
})

test('the clock, date, photo and weather pages have optional places for complications', async () => {
  for (const [name, places] of [['stacked', 4], ['big-date', 3], ['day-dial', 3], ['date-page', 3], ['this-week', 3], ['year', 3], ['words', 3],
    ['serif-date', 2], ['photos', 2], ['weather-1', 2], ['weather-2', 2]]) {
    const { default: page } = await import(`../../../examples/widgets/${name}.ts`)
    assert.deepEqual(validateManifest(page).filter(item => item.severity === 'error'), [], name)
    assert.deepEqual(Object.values(page.slots).map(slot => [slot.accepts, Boolean(slot.required)]), Array(places).fill([['inline', 'text'], false]), name)
  }
})

test('page layouts take an orientation, once each', () => {
  assert.deepEqual(codes(face(placed)), [])
  const both = face(undefined, undefined, [{ footprint: 'page', orientation: 'landscape', root: placed }, { footprint: 'page', orientation: 'portrait', root: placed }])
  assert.deepEqual(codes(both), [])
  const twice = face(undefined, undefined, [{ footprint: 'page', root: placed }, { footprint: 'page', orientation: 'portrait', root: placed }])
  assert.deepEqual(codes(twice), ['DUPLICATE_FOOTPRINT /layouts/1/footprint'])
  const { slots: _unused, ...bare } = face(placed)
  const tile = { ...bare, layouts: [{ footprint: '4x2', orientation: 'portrait', root: text }] }
  assert.deepEqual(codes(tile), ['ORIENTATION_PAGE_ONLY /layouts/0/orientation'])
  assert.ok(codes({ ...tile, layouts: [{ footprint: 'pages', root: text }] }).length)
})

test('slots are declared, placed once in every page layout, and only on pages', () => {
  assert.deepEqual(codes(face({ type: 'slot', slot: 'bottom' })), ['SLOT_UNPLACED /layouts/0/root', 'SLOT_UNKNOWN /layouts/0/root/slot'])
  assert.deepEqual(codes(face(text)), ['SLOT_UNPLACED /layouts/0/root'])
  assert.deepEqual(codes(face({ type: 'column', children: [{ type: 'slot', slot: 'top' }, { type: 'slot', slot: 'top' }] })),
    ['SLOT_DUPLICATE /layouts/0/root/children/1'])
  // A slot in each fit alternative still counts once.
  assert.deepEqual(codes(face({ type: 'alternatives', children: [placed, { type: 'row', children: [{ type: 'slot', slot: 'top' }, text] }] })), [])
  const onTile = face(undefined, { top: { accepts: ['text'] } }, [{ footprint: '4x2', root: { type: 'slot', slot: 'top' } }])
  assert.deepEqual(codes(onTile), ['SLOT_PAGE_ONLY /layouts/0/root', 'SLOT_PAGE_ONLY /slots'])
  assert.ok(codes(face(placed, { top: { accepts: ['value'] } })).length)
  assert.ok(codes(face(placed, { top: { accepts: ['text', 'text'] } })).length)
})

test('a slot style reads $complication, and nothing else does', () => {
  const style = { type: 'row', children: [{ type: 'icon', name: { ref: '$complication.icon' } }, { type: 'text', text: { ref: '$complication.text' } },
    { type: 'text', text: { ref: '$complication.label' }, when: [{ field: { ref: '$complication.unavailable' }, equals: false }] }] }
  assert.deepEqual(codes(face({ type: 'column', children: [{ type: 'slot', slot: 'top', style }] })), [])
  assert.deepEqual(codes(face({ type: 'column', children: [{ type: 'slot', slot: 'top' }, { type: 'text', text: { ref: '$complication.text' } }] })),
    ['SCOPE_INVALID /layouts/0/root/children/1/text'])
  assert.deepEqual(codes(face({ type: 'slot', slot: 'top', style: { type: 'text', text: { ref: '$complication.inputs' } } })),
    ['FIELD_MISSING /layouts/0/root/style/text'])
  const control = { type: 'toggle', value: { ref: 'x.isOn' }, action: { input: 'x', name: 'setPower' }, arg: 'isOn', label: 'Power' }
  const withInput = { ...face({ type: 'slot', slot: 'top', style: control }), inputs: { x: { capability: 'light.power.v1' } } }
  assert.deepEqual(codes(withInput), ['NESTED_CONTROL /layouts/0/root/style'])
  assert.deepEqual(codes(face({ type: 'column', children: [{ type: 'slot', slot: 'top' }, { type: 'icon', name: { ref: '$complication.icon' } }] })),
    ['SCOPE_INVALID /layouts/0/root/children/1/name'])
})

test('a page takes its size class from its short side at the display zoom', () => {
  // The Pi panel is compact, the iPad regular and a 1080p screen expanded, whichever way round.
  assert.equal(widgetPageSize(860, 480), 'compact')
  assert.equal(widgetPageSize(844, 390), 'compact')
  assert.equal(widgetPageSize(1180, 820), 'regular')
  assert.equal(widgetPageSize(820, 1180), 'regular')
  assert.equal(widgetPageSize(1280, 720), 'regular')
  assert.equal(widgetPageSize(1920, 1080), 'expanded')
  // Display zoom moves a display down a class: type stays real size, so a zoomed display has less room.
  assert.equal(widgetPageSize(1920, 1080, 150), 'regular')
  assert.equal(widgetPageSize(1920, 1080, 200), 'compact')
  assert.equal(widgetPageSize(860, 480, 75), 'regular')
  assert.equal(widgetPageSize(800, 599), 'compact')
  assert.equal(widgetPageSize(800, 600), 'regular')
})

test('a page picks the layout for its class, then one without a size, then the next smaller class', () => {
  const page = (size, orientation) => ({ footprint: 'page', ...(size ? { size } : {}), ...(orientation ? { orientation } : {}) })
  const pick = (layouts, orientation, size) => {
    const found = widgetLayoutFor(layouts, 'page', orientation, size)
    return found && [found.size ?? 'any', found.orientation ?? 'both'].join(' ')
  }
  const compactAndAny = [page('compact'), page()]
  assert.equal(pick(compactAndAny, 'landscape', 'compact'), 'compact both')
  assert.equal(pick(compactAndAny, 'landscape', 'regular'), 'any both')
  const classes = [page('compact', 'landscape'), page('compact', 'portrait'), page('regular')]
  assert.equal(pick(classes, 'portrait', 'compact'), 'compact portrait')
  assert.equal(pick(classes, 'portrait', 'regular'), 'regular both')
  assert.equal(pick(classes, 'landscape', 'expanded'), 'regular both')
  // An orientation's own layout wins over one for both at the same class.
  assert.equal(pick([page('regular'), page('regular', 'portrait'), page('compact')], 'portrait', 'regular'), 'regular portrait')
  assert.equal(widgetLayoutFor([{ footprint: '4x2' }, page()], '4x2')?.footprint, '4x2')
})

test('every page has a compact layout in each orientation, and only pages choose a size', () => {
  const sized = (...layouts) => face(undefined, undefined, layouts.map(layout => ({ footprint: 'page', ...layout, root: placed })))
  assert.deepEqual(codes(sized({ size: 'compact' }, { size: 'regular' }, { size: 'expanded', orientation: 'landscape' })), [])
  assert.deepEqual(codes(sized({ size: 'regular' })), ['PAGE_COMPACT_REQUIRED /layouts', 'PAGE_COMPACT_REQUIRED /layouts'])
  assert.deepEqual(codes(sized({ size: 'compact', orientation: 'landscape' }, { size: 'regular' })), ['PAGE_COMPACT_REQUIRED /layouts'])
  assert.deepEqual(codes(sized({ size: 'compact' }, { size: 'compact', orientation: 'portrait' })), ['DUPLICATE_FOOTPRINT /layouts/1/footprint'])
  const { slots: _unused, ...bare } = face(placed)
  assert.deepEqual(codes({ ...bare, layouts: [{ footprint: '4x2', size: 'compact', root: text }] }), ['SIZE_PAGE_ONLY /layouts/0/size'])
})

test('only pages choose a background, and they draw no backdrop of their own (doc 35, HAK-569)', () => {
  const { slots: _unused, ...bare } = face(placed)
  const backdrop = { type: 'text', text: '' }
  const shader = { type: 'shader', preset: 'meshGradient', colors: ['#112233', '#445566'] }
  const layouts = layout => codes({ ...bare, layouts: [{ footprint: 'page', root: text, ...layout }] })
  assert.deepEqual(layouts({}), [])
  assert.deepEqual(layouts({ background: 'theme' }), [])
  assert.deepEqual(layouts({ background: shader }), [])
  assert.deepEqual(layouts({ backdrop }), ['PAGE_BACKDROP /layouts/0/backdrop'])
  assert.deepEqual(layouts({ background: shader, backdrop }), ['PAGE_BACKDROP /layouts/0/backdrop'])
  assert.deepEqual(layouts({ surface: 'brand' }), ['PAGE_SURFACE /layouts/0/surface'])
  for (const background of ['theme', shader])
    assert.deepEqual(codes({ ...bare, layouts: [{ footprint: '4x2', background, root: text }] }), ['BACKGROUND_PAGE_ONLY /layouts/0/background'])
})

test('a shader is a background, never a node (HAK-569)', () => {
  const { slots: _unused, ...bare } = face(placed)
  const shader = { type: 'shader', preset: 'meshGradient', colors: ['#112233', '#445566'] }
  assert.ok(codes({ ...bare, layouts: [{ footprint: 'page', root: { type: 'column', children: [shader, text] } }] }).length > 0)
  assert.ok(codes({ ...bare, layouts: [{ footprint: 'page', background: 'own', root: text }] }).length > 0)
})

test('a shader takes its colours from an image or one value, mapped or not (HAK-461)', () => {
  const { slots: _unused, ...bare } = face(placed)
  const weather = { ...bare, inputs: { weather: { capability: 'weather.forecast.v1' } } }
  const page = (colors, manifest = weather) => codes({ ...manifest, layouts: [{ footprint: 'page', root: text,
    background: { type: 'shader', preset: 'meshGradient', colors } }] })
  assert.deepEqual(page({ color: { ref: 'weather.condition' }, map: 'weather' }), [])
  assert.deepEqual(page({ image: { ref: 'player.artwork' } }, { ...bare, inputs: { player: { capability: 'media.playback.v1' } } }), [])
  assert.deepEqual(page({ image: { ref: 'weather.location' } }), ['PICTURE_FIELD /layouts/0/background/colors/image'], 'text is no picture')
  assert.deepEqual(page({ color: { ref: 'weather.location' } }), [])
  assert.ok(page({ color: { ref: 'weather.temperature' } }).every(code => code.endsWith('/layouts/0/background/colors/color')))
  assert.ok(page({ color: { ref: 'weather.temperature' } }).length > 0, 'a number is no colour')
  assert.ok(page({ color: { ref: 'weather.missing' }, map: 'weather' }).length > 0, 'an unknown field is reported')
})
