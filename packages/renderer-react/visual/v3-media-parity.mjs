// The v3 Media (HAK-312) beside v2's /display/fixture?mediaOptions board (each size with shuffle, repeat and Playing
// from) and its ?media board (the artwork colour): the same reports, settings and 800 × 480 pitch. Any visible
// difference from v2 is a bug. MEDIA_PARITY=file.png saves it; MEDIA_ROWS=4x4,6x3 limits the sizes.
import { chromium } from 'playwright'
import { build } from 'vite'
import media from '../../../examples/widget-v3/media.ts'

const pitch = { x: (800 - 24 + 8) / 10, y: (480 - 24 + 8) / 6 }
// MEDIA_ZOOM=75 draws the display zoom at the measurement's 80-unit pitch, to see what doesn't fit.
const zoom = Number(process.env.MEDIA_ZOOM ?? 100)
const size = footprint => { const [c, r] = footprint.split('x').map(Number)
  return zoom === 100 ? { width: c * pitch.x - 8, height: r * pitch.y - 8 } : { width: c * 80 * zoom / 100 - 8, height: r * 80 * zoom / 100 - 8 } }
const now = Date.parse('2026-12-07T09:01:40Z')
const all = { play: true, pause: true, next: true, previous: true, setVolume: true, setPower: true, seek: true, shuffle: true, repeat: true, source: true }
const playing = {
  state: 'playing', isOn: true, title: 'Night Drive', artist: 'Analog Coast', album: 'Coastlines', source: 'Line-in',
  sources: ['Line-in', 'TV', 'Spotify Connect', 'AirPlay', 'Bluetooth', 'Radio'], app: 'Spotify', shuffle: true, repeat: 'off',
  repeatModes: ['off', 'all', 'one'], artwork: null, duration: 248, position: 100, positionAt: '2026-12-07T09:00:00.000Z', volume: 35, supports: all,
}
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3c4f8c"/><stop offset="1" stop-color="#c0603e"/></linearGradient></defs><rect width="256" height="256" fill="url(#g)"/></svg>'
const cover = `data:image/svg+xml,${encodeURIComponent(svg)}`
const cases = [
  ['Shuffle on', playing],
  ['Repeat all', { ...playing, shuffle: false, repeat: 'all', app: null, source: 'HDMI 1' }],
  ['Repeat one', { ...playing, repeat: 'one' }],
  ['Basic player', { ...playing, app: null, source: null, sources: [], shuffle: null, repeat: null, repeatModes: [], supports: { ...all, shuffle: false, repeat: false, source: false } }],
  ['Label off', playing, { sourceLabel: false }],
  ['Defaults', playing, { powerButton: false, sourceLabel: false }],
  ['Artwork', { ...playing, artwork: cover }],
  ['Idle', { ...playing, state: 'idle', title: null, artist: null, artwork: null, duration: null, position: null, positionAt: null }],
]
const actions = ['play', 'pause', 'next', 'previous', 'setVolume', 'setPower', 'seek', 'setShuffle', 'setRepeat', 'setSource']
const only = process.env.MEDIA_ROWS?.split(',')
const rows = ['2x2', '4x1', '4x2', '4x4', '6x3', '4x6'].filter(f => !only || only.includes(f)).map(footprint => ({
  name: footprint,
  tiles: cases.map(([title, report, settings]) => ({ caption: `Media ${footprint.replace('x', '×')} · ${title}`, props: {
    manifest: media, settings: { label: 'Kitchen speaker', powerButton: true, sourceLabel: true, ...settings }, footprint,
    resources: { player: { id: 'm', label: 'Kitchen speaker', capability: 'media.playback.v1', availability: 'ready', complete: true, report, actions } },
    env: { ...size(footprint), zoom, now, timeZone: 'UTC', locale: 'en-GB', theme: 'dark', surface: 'solid', active: true, keyColor: '#54d8f4', reducedMotion: true },
  } })),
}))
const entry = 'packages/renderer-react/visual/v3-tile-parity-entry.mjs'
const result = await build({ configFile: false, envFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry, name: 'MediaParity', formats: ['iife'] } } })
const files = [result].flat().flatMap(item => item.output)
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 2600, height: 1000 }, deviceScaleFactor: 2 })
  const errors = []
  page.on('pageerror', error => errors.push(String(error)))
  await page.addStyleTag({ content: 'html,body{margin:0;background:#0b0c0e} main{width:2560px!important}' + files.find(x => x.fileName.endsWith('.css')).source })
  await page.addScriptTag({ content: files.find(x => x.type === 'chunk').code })
  await page.evaluate(json => window.mountRows(json), JSON.stringify(rows))
  await page.waitForTimeout(500)
  if (process.env.MEDIA_DUMP) console.log(await page.evaluate(caption => {
    const figure = [...document.querySelectorAll('figure')].find(f => f.querySelector('figcaption').textContent === caption)
    const t = figure.querySelector('article'), tr = t.getBoundingClientRect(), out = []
    const walk = (e, d) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e)
      const txt = e.children.length === 0 ? (e.textContent || '').trim().slice(0, 30) : ''
      if (r.width > 0) out.push(`${'  '.repeat(d)}${e.tagName.toLowerCase()}.${String(e.className.baseVal ?? e.className).split(' ')[0]} ${Math.round(r.x-tr.x)},${Math.round(r.y-tr.y)} ${Math.round(r.width)}x${Math.round(r.height)} ${txt ? JSON.stringify(txt)+' '+cs.fontSize+'/'+cs.fontWeight+' '+cs.color : ''}`)
      if (e.tagName !== 'svg') for (const c of e.children) walk(c, d + 1) }
    walk(t, 0); return out.join('\n')
  }, process.env.MEDIA_DUMP))
  if (process.env.MEDIA_PARITY) await page.locator('main').screenshot({ path: process.env.MEDIA_PARITY, animations: 'disabled' })
  if (errors.length) throw new Error(errors.join('\n'))
  console.log('v3 media parity board drawn')
} finally { await browser.close() }
