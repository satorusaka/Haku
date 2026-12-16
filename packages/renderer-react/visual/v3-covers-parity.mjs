// The v3 cover widgets (HAK-310) beside v2's /display/fixture?covers board: Blind, Cover and Garage door at each size
// in the states that change how they look, with the same reports, labels, clock and 800 × 480 pitch. Any visible
// difference from v2 is a bug. COVERS_PARITY=file.png saves the board.
import { chromium } from 'playwright'
import { build } from 'vite'
import blind from '../../../examples/widget-v3/blind.ts'
import cover from '../../../examples/widget-v3/cover.ts'
import garage from '../../../examples/widget-v3/garage.ts'

const pitch = { x: (800 - 24 + 8) / 10, y: (480 - 24 + 8) / 6 }
const size = footprint => { const [c, r] = footprint.split('x').map(Number); return { width: c * pitch.x - 8, height: r * pitch.y - 8 } }
const now = Date.parse('2026-12-02T09:41:00Z')
const all = { open: true, close: true, stop: true, position: true }
const doors = { open: true, close: true, stop: true, position: false }
const at = (state, position, supports = all, since = null) => ({ state, position, since, deviceClass: null, supports })
const rows = [
  [blind, ['2x2', '2x4'], 'Bedroom blinds', [['Open 60%', at('open', 60)], ['Closing', at('closing', 60)], ['Open 30%', at('open', 30)], ['Closed', at('closed', 0)], ['Stale', at('open', 60), 'stale']]],
  [cover, ['2x2', '4x1'], 'Bedroom blinds', [['60% open', at('open', 60)], ['Opening', at('opening', 72)], ['Closing, no position', at('closing', null, doors)], ['Closed', at('closed', 0)]]],
  [garage, ['2x2', '4x1'], 'Garage', [['Closed', at('closed', null, doors)], ['Opening, no position', at('opening', null, doors)], ['Opening 40%', at('opening', 40)],
    ['Open 12 min', at('open', null, doors, new Date(now - 12 * 60_000).toISOString())]]],
].flatMap(([manifest, footprints, label, cases]) => footprints.map(footprint => ({
  name: `${manifest.key}-${footprint}`,
  tiles: cases.map(([title, report, availability = 'ready']) => ({ caption: `${manifest.title} ${footprint.replace('x', '×')} · ${title}`, props: {
    manifest, settings: { label }, footprint,
    resources: { cover: { id: 'c', label, capability: 'cover.position.v1', availability, complete: true, report, actions: ['open', 'close', 'stop', 'setPosition'] } },
    env: { ...size(footprint), zoom: 100, now, timeZone: 'UTC', locale: 'en-GB', theme: 'dark', surface: 'solid', active: true, keyColor: '#54d8f4', reducedMotion: true },
  } })),
})))
const entry = 'packages/renderer-react/visual/v3-tile-parity-entry.mjs'
const result = await build({ configFile: false, envFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry, name: 'CoversParity', formats: ['iife'] } } })
const files = [result].flat().flatMap(item => item.output)
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1540, height: 1200 }, deviceScaleFactor: 2 })
  const errors = []
  page.on('pageerror', error => errors.push(String(error)))
  await page.addStyleTag({ content: 'html,body{margin:0;background:#0b0c0e} main{width:1500px!important}' + files.find(x => x.fileName.endsWith('.css')).source })
  await page.addScriptTag({ content: files.find(x => x.type === 'chunk').code })
  await page.evaluate(json => window.mountRows(json), JSON.stringify(rows))
  if (process.env.COVERS_PARITY) await page.locator('main').screenshot({ path: process.env.COVERS_PARITY, animations: 'disabled' })
  if (errors.length) throw new Error(errors.join('\n'))
  console.log('v3 covers parity board drawn')
} finally { await browser.close() }
