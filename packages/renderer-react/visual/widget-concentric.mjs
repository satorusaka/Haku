// Concentric corners for authors (Linear doc 31 §2b, HAK-284). clip('concentric') takes its container's corner
// minus its distance to that container's edge, per corner, floor 4; nested wells resolve against their parent; a bled
// side gets the tile's own corner; inside a capsule it is fully round; a bare tile gives the floor. A top-level scene
// group with clip: 'tile' is clipped to the same shape. CONCENTRIC_SHOTS=dir saves the evidence board.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { build } from 'vite'
import {
  backgroundSetting, bleed, capsule, clip, background, frame, group, input, modify, padding, rect, repeat, scene, stack, text, value, widget,
  mul,
} from 'haku-sdk/widgets'

const sensor = input('sensor', 'sensor.number.v1')
const reading = value(sensor.field('value'), { unit: sensor.field('unit') })
const chip = modify(text('Now', 'caption'), padding(6), background('accentWash'), clip('concentric'))
// A well holding a chip: the well is a container, so the chip resolves against the well, not the tile.
const well = modify(stack({ axis: 'vertical', align: 'start', justify: 'between', fill: true }, chip, reading), padding(10), background('accentWash'), clip('concentric'))
// A band bled to the bottom and sides: tile corners at the bottom, inset-reduced at the top.
// Modifiers wrap in order, so the clip comes before the bleeds that move its box out to the edge.
const band = modify(stack({ axis: 'horizontal', justify: 'center', align: 'center', fill: true }, text('24 h', 'caption')), frame({ height: 36 }),
  background('accentWash'), clip('concentric'), bleed('horizontal'), bleed('bottom'))
// The Year week grid: 7 × 5 cells filling a scene bled to the tile edge, clipped to the tile so corner cells take its curve.
const weeks = modify(scene([140, 100], [group([0, 1, 2, 3, 4].map(row => repeat(7, i => rect(mul(i, 20), row * 20, 19, 19, row === 2 ? 'accent' : 'track'))), { clip: 'tile' })],
  { equivalent: 'Weeks' }), bleed('all'))
const proof = widget('proof.concentric', '1.0.0', 'Concentric', [sensor], {
  '2x2': stack({ axis: 'vertical', fill: true, align: 'stretch' }, well),
  '4x2': stack({ axis: 'vertical', justify: 'between', fill: true, align: 'stretch' }, stack({ axis: 'horizontal' }, chip), band),
  '4x1': capsule(stack({ axis: 'horizontal', justify: 'between', align: 'center', fill: true }, chip, reading)),
  '3x2': weeks,
}, { background: backgroundSetting() })
const resources = { sensor: { id: 's', label: 'Hall', capability: 'sensor.number.v1', report: { value: 22.8, unit: '°C' }, actions: [], availability: 'ready', complete: true } }
const env = (footprint, zoom, extra = {}) => {
  const [cols, rows] = footprint.split('x').map(Number)
  return { width: cols * 80 * zoom / 100, height: rows * 80 * zoom / 100, zoom, theme: 'dark', now: Date.parse('2026-12-15T07:00:00Z'), timeZone: 'UTC', locale: 'en-GB', ...extra }
}
const footprints = ['2x2', '4x2', '4x1', '3x2']
const rows = [100, 75].map(zoom => footprints.map(footprint => ({ name: `${zoom} · ${footprint}`, props: { manifest: proof, footprint, resources, env: env(footprint, zoom) } })))
rows.push(footprints.map(footprint => ({ name: `bare · ${footprint}`, props: { manifest: proof, footprint, resources, settings: { background: false }, env: env(footprint, 100) } })))

const entry = 'packages/renderer-react/visual/widget-concentric-entry.mjs'
const result = await build({ configFile: false, envFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry, name: 'Concentric', formats: ['iife'] } } })
const files = [result].flat().flatMap(item => item.output)
const browser = await chromium.launch({ channel: 'chrome' })
try {
  for (const squircleOff of [false, true]) {
    const page = await browser.newPage({ serviceWorkers: 'block', deviceScaleFactor: 2, viewport: { width: 1300, height: 900 } })
    const errors = []
    page.on('pageerror', error => errors.push(String(error)))
    await page.route('**/*', route => route.abort())
    await page.addStyleTag({ content: files.find(x => x.fileName.endsWith('.css')).source })
    await page.addScriptTag({ content: files.find(x => x.type === 'chunk').code })
    const squircle = !squircleOff && await page.evaluate(() => CSS.supports('corner-shape', 'squircle'))
    const tiles = await page.evaluate(([json, off]) => window.mountBoard(json, off), [JSON.stringify({ rows, columns: footprints.length }), squircleOff])
    for (const t of tiles) assert.equal(t.missing, undefined, t.name + ' rendered: ' + t.missing + errors.join('\n'))
    const near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.6, `${what}: ${a} ≈ ${b}`)
    for (const zoom of [100, 75]) {
      const unit = zoom / 100 * (squircle ? 1.75 : 1), inset = 14 * zoom / 100, floor = 4 * unit, corner = 16 * unit
      const tile = name => tiles.find(t => t.name === `${zoom} · ${name}`)
      // 2x2: the well sits at the inset, so its corners are the tile's minus the inset; the chip is 10 inside the well.
      const [wellBox, chipBox] = tile('2x2').boxes; if (process.env.DUMP) console.log(JSON.stringify(tile('2x2').boxes))
      // An inset well takes one even radius (HAK-355): the tile's corner minus its inset, 14, on all four corners.
      near(wellBox.radii[0], Math.max(floor, corner - inset), `${zoom} well top-left`)
      near(wellBox.radii[1], Math.max(floor, corner - inset), `${zoom} well top-right`)
      near(wellBox.radii[2], Math.max(floor, corner - inset), `${zoom} well bottom-right`)
      // The chip resolves against the well, not the tile: the well's corner minus the chip's distance to its edges.
      const dl = chipBox.left - wellBox.left, dt = chipBox.top - wellBox.top
      near(chipBox.radii[0], Math.max(floor, wellBox.radii[0] - Math.max(dl, dt)), `${zoom} chip in the well`)
      // 4x2: the bled band takes the tile's own corner along its bled bottom; its top corners are far from any edge.
      const band = tile('4x2').boxes.find(b => b.top > 20); if (process.env.DUMP) console.log(JSON.stringify(tile('4x2').boxes))
      near(band.radii[2], corner, `${zoom} band bottom-right`)
      near(band.radii[3], corner, `${zoom} band bottom-left`)
      near(band.radii[0], floor, `${zoom} band top-left`)
      // 4x1 capsule: concentric is fully round.
      for (const r of tile('4x1').boxes[0].radii) assert.ok(r >= tile('4x1').boxes[0].height / 2 - 0.5, `${zoom} capsule chip is round`)
      // 3x2: the week grid's tile clip is fitted and mapped into the scene.
      const [weekClip] = tile('3x2').clips; if (process.env.DUMP) console.log(JSON.stringify(tile('3x2')))
      assert.ok(weekClip && /^matrix\(/.test(weekClip.transform) && /^M [\d.]+ 0 L /.test(weekClip.d), `${zoom} week grid tile clip is fitted`)
      if (squircle) assert.ok(weekClip.d.split(' L ').length > 40, 'squircle corners are drawn as superellipses')
    }
    // Bare tiles have no edge: every concentric corner is the floor.
    for (const t of tiles.filter(t => t.name.startsWith('bare') && t.name !== 'bare · 4x1'))
      for (const b of t.boxes) for (const r of b.radii) near(r, 4 * (squircle ? 1.75 : 1), `${t.name} floor`)
    assert.deepEqual(errors, [])
    if (process.env.CONCENTRIC_SHOTS) await page.locator('main').screenshot({ path: `${process.env.CONCENTRIC_SHOTS}/widget-concentric-${squircleOff ? 'round' : 'squircle'}.png` })
    await page.close()
  }
  console.log('concentric corner proofs passed')
} finally {
  await browser.close()
}
