// Tile states in Chrome (Linear doc 27, HAK-246 and HAK-247). The host draws no captions, dots or badges: a stale or
// unavailable required input fades the tile once and is spoken; an optional input never fades it; a widget
// that can't draw is named and says so; a widget can read $status to say more. TILE_SHOTS=dir saves the evidence board.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { build } from 'vite'
import { input, widget } from 'haku-sdk/widgets'
import readout from '../../../examples/widgets/readout.ts'
import lastHeard from '../../../examples/widgets/last-heard.ts'

const now = Date.parse('2026-12-15T07:00:00Z')
const asOf = '2026-12-15T06:42:00Z'
const sensor = (availability, report = { value: 22.8, unit: '°C' }, extra = {}) =>
  ({ id: 's', label: 'Hall', capability: 'sensor.number.v1', report: availability === 'unavailable' ? null : report, actions: [], availability, complete: true, ...extra })
// Readout with an optional second input, to prove optional inputs never fade the tile.
const withOptional = { ...readout, key: 'proof.optional', inputs: { ...readout.inputs, extra: { capability: 'sensor.number.v1', optional: true } } }
const looks = { dark: { theme: 'dark' }, light: { theme: 'light' }, tinted: { theme: 'dark', tinted: true, keyColor: '#f2a65a' } }
const states = {
  ready: [readout, { sensor: sensor('ready') }],
  stale: [readout, { sensor: sensor('stale', undefined, { asOf }) }],
  unavailable: [readout, { sensor: sensor('unavailable', undefined, { asOf }) }],
  'optional missing': [withOptional, { sensor: sensor('ready'), extra: sensor('unavailable') }],
  'last heard': [lastHeard, { sensor: sensor('stale', { value: 18.1, unit: '°C' }, { asOf }) }],
  'unsupported size': [readout, { sensor: sensor('ready') }, '7x7'], // no layout covers 7x7 (4x4 is inside readout's 3x2..6x4 range, doc 36)
}
const rows = Object.entries(looks).map(([look, env]) => Object.entries(states).map(([state, [manifest, resources, footprint = '2x2']]) => ({
  name: look + ' · ' + state,
  props: { manifest, footprint, resources, env: { width: 168, height: 168, zoom: 100, now, timeZone: 'UTC', locale: 'en-GB', ...env } },
})))

const entry = 'packages/renderer-react/visual/widget-tile-states-entry.mjs'
const result = await build({ configFile: false, envFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry, name: 'TileStates', formats: ['iife'] } } })
const files = [result].flat().flatMap(item => item.output)
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ serviceWorkers: 'block', deviceScaleFactor: 2 })
  const errors = []
  page.on('pageerror', error => errors.push(String(error)))
  await page.route('**/*', route => route.abort())
  await page.addStyleTag({ content: files.find(x => x.fileName.endsWith('.css')).source })
  await page.addScriptTag({ content: files.find(x => x.type === 'chunk').code })
  const tiles = await page.evaluate(json => window.mountBoard(json), JSON.stringify({ rows, columns: Object.keys(states).length }))
  const tile = name => tiles.find(t => t.name === name)
  for (const look of Object.keys(looks)) {
    const at = state => tile(look + ' · ' + state)
    assert.deepEqual([at('ready').faded, at('ready').spoken, at('ready').opacity], [false, null, 1], look + ' ready')
    assert.deepEqual([at('stale').faded, at('stale').spoken, at('stale').opacity], [true, 'Stale, updated 06:42', 0.45], look + ' stale')
    assert.doesNotMatch(at('stale').text.replace('Stale, updated 06:42', ''), /Stale/, look + ': no visible caption')
    assert.deepEqual([at('unavailable').faded, at('unavailable').spoken], [true, 'Unavailable, updated 06:42'], look + ' unavailable')
    assert.deepEqual([at('optional missing').faded, at('optional missing').spoken], [false, null], look + ' optional missing')
    assert.match(at('last heard').text, /^OUTDOOR 18.1 °C UPDATED 06:42/, look + ': $status drives the widget\'s own caption')
    assert.equal(at('last heard').faded, true)
    assert.deepEqual([at('unsupported size').fallback, at('unsupported size').faded, at('unsupported size').text], [true, false, 'Readout Can’t be shown at this size'], look + ' fallback')
    for (const t of tiles) assert.equal(t.caption, null)
  }
  assert.deepEqual(errors, [])
  if (process.env.TILE_SHOTS) await page.locator('main').screenshot({ path: process.env.TILE_SHOTS + '/tile-states.png' })
  console.log('tile state proofs passed')
} finally {
  await browser.close()
}
