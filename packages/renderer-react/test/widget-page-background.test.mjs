// HAK-569: a Full Page widget says what it wants behind it, and the host draws that in the page background's place.
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
register('./tsx-hooks.mjs', import.meta.url)
const { createElement } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const { WidgetPage, Widget, widgetBackground } = await import('../src/widgets/index.tsx')
const { DisplayGrid } = await import('../src/index.tsx')
const { generateGrid } = await import('@haku/contracts')

const root = { type: 'text', text: 'Hello' }
const manifest = (background, extra = {}) => ({
  formatVersion: 1, kind: 'widget', key: 'demo.page', release: '1.0.0', title: 'Page', settings: {},
  inputs: { media: { capability: 'media.playback.v1' }, weather: { capability: 'weather.forecast.v1' } },
  layouts: [{ footprint: 'page', ...(background ? { background } : {}), root }], ...extra,
})
const shader = colors => ({ type: 'shader', preset: 'meshGradient', colors })
const input = (capability, report, availability = 'ready') => ({ id: 'x', label: '', capability, report, availability, actions: [], complete: true })
const resources = availability => ({
  media: input('media.playback.v1', { artwork: 'cover' }, availability), weather: input('weather.forecast.v1', { condition: 'rainy' }, availability),
})
const ask = (background, availability = 'ready') => widgetBackground({ manifest: manifest(background), resources: resources(availability), resolveAsset: id => '/art/' + id })

test('the widget asks for the page\'s wallpaper, the theme or a shader', () => {
  assert.equal(ask(undefined), undefined)
  assert.equal(ask('page'), undefined)
  assert.deepEqual(ask('theme'), { type: 'theme' })
  assert.deepEqual(ask(shader(['#112233', '#445566'])), { type: 'shader', shader: shader(['#112233', '#445566']) })
})

test('a shader takes its colours from the reports, stale ones too', () => {
  for (const availability of ['ready', 'stale']) {
    assert.equal(ask(shader({ image: { ref: 'media.artwork' } }), availability).image, '/art/cover')
    assert.match(ask(shader({ color: { ref: 'weather.condition' }, map: 'weather' }), availability).seed, /^#[0-9a-f]{6}$/i)
  }
  assert.deepEqual(ask(shader({ image: { ref: 'media.artwork' } }), 'unavailable'), { type: 'shader', shader: shader({ image: { ref: 'media.artwork' } }) })
})

test('a page lays its layout\'s background out for the screen it fills', () => {
  const sized = manifest(undefined, { layouts: [{ footprint: 'page', size: 'compact', background: 'theme', root }, { footprint: 'page', size: 'regular', root }] })
  const at = (width, height) => widgetBackground({ manifest: sized, resources: {}, env: { width, height, zoom: 100 } })
  assert.deepEqual(at(860, 480), { type: 'theme' })
  assert.equal(at(1180, 820), undefined)
})

const profile = generateGrid({ widthCssPx: 860, heightCssPx: 480 }, 100)
const page = { id: 'p', name: 'Page', background: { type: 'solid', color: '#00ff00' }, layouts: {}, widgets: [] }
const grid = props => renderToStaticMarkup(createElement(DisplayGrid, { page, layout: undefined, profile, renderWidget: () => null, ...props }))

test('the grid draws the widget\'s background instead of the page\'s, never over it', () => {
  assert.match(grid({}), /#00ff00/)
  const own = grid({ widgetBackground: ask(shader(['#112233', '#445566'])) })
  assert.doesNotMatch(own, /#00ff00/)
  assert.match(own, /linear-gradient\(135deg, #112233, #445566\)/, 'a solid gradient shows without the animation')
  const behind = grid({ widgetBackground: { type: 'theme' }, transparent: true })
  assert.doesNotMatch(behind, /#00ff00|data-widget-background/, 'the display draws it behind the pages')
})

test('a stale widget fades its content, not its background', () => {
  const env = { locale: 'en-GB', timeZone: 'UTC', theme: 'light', now: 0 }
  const props = { manifest: manifest(shader(['#112233', '#445566'])), footprint: 'page', resources: resources('stale'), env }
  const tile = renderToStaticMarkup(createElement(Widget, props))
  assert.match(tile, /data-faded="true"/)
  assert.match(tile, /data-theme="dark"/, 'white text on a shader')
  assert.doesNotMatch(tile, /gradient\(/)
  assert.match(renderToStaticMarkup(createElement(WidgetPage, props)), /data-widget-background="shader".*<article/)
})
