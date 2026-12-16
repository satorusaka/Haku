// The v3 Fan (HAK-311) beside v2's /display/fixture?fans board: each size in the states that change how it looks, with
// the same reports, label and 800 × 480 pitch. Any visible difference from v2 is a bug. FANS_PARITY=file.png saves it.
import { chromium } from 'playwright'
import { build } from 'vite'
import fan from '../../../examples/widget-v3/fan.ts'

const pitch = { x: (800 - 24 + 8) / 10, y: (480 - 24 + 8) / 6 }
const size = footprint => { const [c, r] = footprint.split('x').map(Number); return { width: c * pitch.x - 8, height: r * pitch.y - 8 } }
const now = Date.parse('2026-12-08T19:41:00Z')
const supports = { speed: true, preset: true, oscillate: true, direction: true }
const spinning = { isOn: true, speed: 50, speedStep: 25, preset: 'Sleep', presets: ['Auto', 'Sleep', 'Breeze', 'Nature'], oscillating: true,
  direction: 'forward', directions: ['forward', 'reverse'], supports }
const names = ['Bedroom', 'Study', 'Lounge', 'Loft']
const cases = [
  ['50% · Sleep', spinning], ['No preset', { ...spinning, speed: 75, preset: null }],
  ['No speeds', { isOn: true, speed: 100, speedStep: 1, preset: null, presets: [], oscillating: null, direction: null, directions: [],
    supports: { speed: false, preset: false, oscillate: false, direction: false } }],
  ['Off', { ...spinning, isOn: false, speed: 0, preset: null }],
  ['2 of 4 on', { ...spinning, members: { total: 4, on: 2, items: names.map((label, index) => ({ key: `f${index}`, label, isOn: index < 2 })) } }],
  ['Stale', spinning, 'stale'],
]
const actions = ['setPower', 'setSpeed', 'setPreset', 'setOscillating', 'setDirection', 'setMemberPower']
const rows = ['1x1', '2x1', '2x2', '4x1'].map(footprint => ({
  name: footprint,
  tiles: cases.map(([title, report, availability = 'ready']) => ({ caption: `Fan ${footprint.replace('x', '×')} · ${title}`, props: {
    manifest: fan, settings: { label: 'Bedroom' }, footprint,
    resources: { fan: { id: 'f', label: 'Bedroom', capability: 'fan.control.v1', availability, complete: true, report, actions } },
    env: { ...size(footprint), zoom: 100, now, timeZone: 'UTC', locale: 'en-GB', theme: 'dark', surface: 'solid', active: true, keyColor: '#54d8f4', reducedMotion: true },
  } })),
}))
const entry = 'packages/renderer-react/visual/v3-tile-parity-entry.mjs'
const result = await build({ configFile: false, envFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry, name: 'FansParity', formats: ['iife'] } } })
const files = [result].flat().flatMap(item => item.output)
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 2040, height: 900 }, deviceScaleFactor: 2 })
  const errors = []
  page.on('pageerror', error => errors.push(String(error)))
  await page.addStyleTag({ content: 'html,body{margin:0;background:#0b0c0e} main{width:2000px!important}' + files.find(x => x.fileName.endsWith('.css')).source })
  await page.addScriptTag({ content: files.find(x => x.type === 'chunk').code })
  await page.evaluate(json => window.mountRows(json), JSON.stringify(rows))
  if (process.env.FANS_PARITY) await page.locator('main').screenshot({ path: process.env.FANS_PARITY, animations: 'disabled' })
  if (errors.length) throw new Error(errors.join('\n'))
  console.log('v3 fans parity board drawn')
} finally { await browser.close() }
