// Continuous capsules on tiles (Linear doc 31 §2, HAK-271). A declared capsule is clipped to the continuous outline
// from ADR-032 (the shared capsule.ts), with a ring rim of the same outline and a shadow pill underneath; 1x1 stays a
// circle and a bare tile is not clipped. CAPSULE_SHOTS=dir saves the evidence board.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { build } from 'vite'
import { capsule, input, text, value, widget, backgroundSetting } from 'haku-sdk/widgets'
import light from '../../../examples/widgets/light.ts'

const lamp = (isOn, level) => ({ device: { id: 'l', label: 'Desk', capability: 'light.power.v1', report: { isOn, level }, actions: ['setPower', 'setLevel'], availability: 'ready', complete: true } })
const sensor = input('sensor', 'sensor.number.v1')
// Long and tall capsules that Light doesn't declare.
const strip = widget('proof.capsule-strip', '1.0.0', 'Strip', [sensor], {
  '6x1': capsule(value(sensor.field('value'), { unit: sensor.field('unit') })),
  '1x4': capsule(text('Hall', 'label')),
  '2x1': capsule(value(sensor.field('value'), { unit: sensor.field('unit') })),
}, { background: backgroundSetting() })
const reading = { sensor: { id: 's', label: 'Hall', capability: 'sensor.number.v1', report: { value: 22.8, unit: '°C' }, actions: [], availability: 'ready', complete: true } }
const sizes = [
  ['1x1', light, lamp(true, 64)], ['2x1', light, lamp(true, 64)], ['4x1', light, lamp(false, 0)], ['1x2', light, lamp(true, 40)],
  ['6x1', strip, reading], ['1x4', strip, reading],
]
const looks = {
  dark: { theme: 'dark' }, light: { theme: 'light' }, tinted: { theme: 'dark', tinted: true, keyColor: '#f2a65a' },
  'glass dark': { theme: 'dark', surface: 'glass' }, 'glass light': { theme: 'light', surface: 'glass' },
}
const env = (footprint, look, zoom) => {
  const [cols, rows] = footprint.split('x').map(Number)
  const pitch = 80 * zoom / 100
  return { width: cols * pitch, height: rows * pitch, zoom, now: Date.parse('2026-12-15T07:00:00Z'), timeZone: 'UTC', locale: 'en-GB', ...look }
}
const rows = []
for (const zoom of [100, 75]) for (const [look, appearance] of Object.entries(looks)) {
  rows.push(sizes.map(([footprint, manifest, resources]) => ({ name: `${look} ${zoom} · ${footprint}`, props: { manifest, footprint, resources, env: env(footprint, appearance, zoom) } })))
}
// The old round pill beside it, and a bare capsule that draws no surface at all.
rows.push(sizes.map(([footprint, manifest, resources]) => ({ name: `pill 100 · ${footprint}`, pill: true, props: { manifest, footprint, resources, env: env(footprint, looks.dark, 100) } })))
rows.push([
  { name: 'bare · 2x1', props: { manifest: strip, footprint: '2x1', resources: reading, settings: { background: false }, env: env('2x1', looks.dark, 100) } },
  { name: 'standard · 2x2', props: { manifest: light, footprint: '2x2', resources: lamp(true, 64), env: env('2x2', looks.dark, 100) } },
])

const entry = 'packages/renderer-react/visual/widget-capsules-entry.mjs'
const result = await build({ configFile: false, envFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry, name: 'Capsules', formats: ['iife'] } } })
const files = [result].flat().flatMap(item => item.output)
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ serviceWorkers: 'block', deviceScaleFactor: 2, viewport: { width: 1400, height: 900 } })
  const errors = []
  page.on('pageerror', error => errors.push(String(error)))
  await page.route('**/*', route => route.abort())
  await page.addStyleTag({ content: files.find(x => x.fileName.endsWith('.css')).source })
  await page.addScriptTag({ content: files.find(x => x.type === 'chunk').code })
  const tiles = await page.evaluate(json => window.mountBoard(json), JSON.stringify({ rows, columns: sizes.length }))
  for (const tile of tiles.filter(t => !t.name.startsWith('pill') && t.shape === 'capsule' && !t.bare)) {
    const square = Math.abs(tile.width - tile.height) < 1
    if (square) {
      assert.equal(tile.continuous, false, tile.name + ': a 1x1 capsule stays a CSS circle')
      assert.equal(tile.pill, null, tile.name)
      continue
    }
    assert.equal(tile.continuous, true, tile.name + ' takes the continuous outline')
    assert.match(tile.clip, /^path\("M /, tile.name + ' clips to the path')
    assert.match(tile.rim, /^path\(evenodd, "M /, tile.name + ' rim is a ring of the same outline')
    assert.ok(tile.pill, tile.name + ' has a shadow pill')
    // The pill sits a hair (0.025·R) inside the outline on every side and carries the tile's shadow.
    const inset = 0.025 * Math.min(tile.width, tile.height) / 2
    for (const [got, want] of [[tile.pill.left, inset], [tile.pill.top, inset], [tile.pill.width, tile.width - 2 * inset], [tile.pill.height, tile.height - 2 * inset]]) {
      assert.ok(Math.abs(got - want) < 0.6, `${tile.name}: pill ${got} ≈ ${want}`)
    }
    // Every outer shadow moves to the pill. The tile draws no box shadow (an inset one would follow the round pill, not
    // the outline); its top highlight is a sliver of the same path.
    assert.equal(tile.tileShadow, 'none', tile.name + ': the clipped tile draws no box shadow')
    assert.notEqual(tile.pill.shadow, 'none', tile.name + ': the pill carries the tile shadow')
    assert.match(tile.highlight, /^path\(evenodd, "M /, tile.name + ' highlight is a sliver of the same outline')
  }
  const bare = tiles.find(t => t.name === 'bare · 2x1')
  assert.deepEqual([bare.shape, bare.bare, bare.continuous, bare.clip, bare.pill], ['capsule', true, false, 'none', null], 'a bare capsule is not clipped')
  const standard = tiles.find(t => t.name === 'standard · 2x2')
  assert.deepEqual([standard.shape, standard.continuous, standard.pill], ['standard', false, null])
  assert.deepEqual(errors, [])
  if (process.env.CAPSULE_SHOTS) await page.locator('main').screenshot({ path: process.env.CAPSULE_SHOTS + '/widget-capsules.png' })
  console.log('continuous capsule proofs passed')
} finally {
  await browser.close()
}
