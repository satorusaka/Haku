// Media covers (images with `aspect`) at a real display's tile sizes, in any Playwright browser: rects of every
// [data-aspect] box and a board screenshot (HAK-372). Safari draws them differently from Chromium, so run it with
// BROWSER=webkit on a Mac. ASPECT_OUT=file.png saves the board; EXTRA_CSS=a.css,b.css adds stylesheets after the renderer's;
// SIZES=6x3,4x6 limits the footprints. The default geometry is a 1054 × 510 display with a 13 × 6 grid.
import fs from 'node:fs'
import * as playwright from 'playwright'
import { build } from 'vite'
import media from '../../../examples/widgets/media.ts'

const [W, H, C, R] = (process.env.GRID ?? '1054,510,13,6').split(',').map(Number)
const sx = (W - 24 + 8) / C, sy = (H - 24 + 8) / R, pitch = Math.sqrt(sx * sy), zoom = 100 * pitch / 80
const all = { play: true, pause: true, next: true, previous: true, setVolume: true, setPower: true, seek: true, shuffle: true, repeat: true, source: true }
const report = { state: 'playing', isOn: true, title: 'Night Drive', artist: 'Analog Coast', album: 'Coastlines', source: null, sources: [], app: null,
  shuffle: false, repeat: 'off', repeatModes: ['off', 'all', 'one'], artwork: null, duration: 248, position: 100, positionAt: '2026-12-07T09:00:00.000Z', volume: 35, supports: all }
const resources = { player: { id: 'm', label: 'HomePod', capability: 'media.playback.v1', availability: 'ready', complete: true, report,
  actions: ['play', 'pause', 'next', 'previous', 'setVolume', 'seek', 'setShuffle', 'setRepeat', 'setPower'] } }
const sizes = (process.env.SIZES ?? '2x2,4x1,4x2,4x4,3x3,6x3,4x6,3x6').split(',')
const rows = [{ name: 'media', tiles: sizes.map(footprint => { const [c, r] = footprint.split('x').map(Number)
  return { caption: `Media ${footprint}`, props: { manifest: media, settings: { label: 'HomePod' }, footprint, resources,
    env: { width: c * sx - 8, height: r * sy - 8, pitch, zoom, now: Date.parse('2026-12-07T09:01:40Z'), timeZone: 'Asia/Singapore', locale: 'en-GB',
      theme: 'dark', surface: 'solid', active: true, keyColor: '#28C697', reducedMotion: true, hourCycle: 'h23', firstWeekday: 1 } } } }) }]

const result = await build({ configFile: false, envFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry: 'packages/renderer-react/visual/widget-tile-parity-entry.mjs', name: 'Board', formats: ['iife'] } } })
const files = [result].flat().flatMap(item => item.output)
const engine = playwright[process.env.BROWSER ?? 'webkit']
const browser = await engine.launch(process.env.BROWSER === 'chromium' && fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {})
try {
  const page = await browser.newPage({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: 2 })
  const extra = (process.env.EXTRA_CSS ?? '').split(',').filter(Boolean).map(file => fs.readFileSync(file, 'utf8')).join('\n')
  await page.addStyleTag({ content: 'html,body{margin:0;background:#0b0c0e} main{width:1460px!important}' + files.find(x => x.fileName.endsWith('.css')).source + extra })
  await page.addScriptTag({ content: files.find(x => x.type === 'chunk').code })
  await page.evaluate(json => window.mountRows(json), JSON.stringify(rows))
  await page.waitForTimeout(800)
  console.log(`${browser.browserType().name()} ${browser.version()}`)
  console.log(await page.evaluate(() => [...document.querySelectorAll('figure')].map(figure => {
    const tile = figure.querySelector('section > *'), t = tile.getBoundingClientRect()
    const boxes = [...tile.querySelectorAll('[data-aspect]')].map(e => { const r = e.getBoundingClientRect()
      return `${e.className.split(' ')[0]} ${Math.round(r.x - t.x)},${Math.round(r.y - t.y)} ${Math.round(r.width)}x${Math.round(r.height)}` })
    return `${figure.querySelector('figcaption').textContent} (${Math.round(t.width)}x${Math.round(t.height)}): ${boxes.join(' | ') || '-'}`
  }).join('\n')))
  if (process.env.ASPECT_OUT) await page.locator('main').screenshot({ path: process.env.ASPECT_OUT, animations: 'disabled' })
} finally { await browser.close() }
