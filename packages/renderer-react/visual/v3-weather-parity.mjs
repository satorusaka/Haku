// The v3 Weather, Hourly, Daily and Forecast (HAK-313) beside v2's /display/fixture?weather board: the same Singapore
// report, clock (07:40, 24-hour) and 800 × 480 pitch. Any visible difference from v2 is a bug, except the newer v3 weather
// glyphs and Google Sans Flex. WEATHER_PARITY=file.png saves it; WEATHER_ROWS=Forecast limits the widgets;
// WEATHER_DUMP=caption prints one tile's boxes.
import { chromium } from 'playwright'
import { build } from 'vite'
import weather from '../../../examples/widget-v3/weather.ts'
import hourly from '../../../examples/widget-v3/hourly.ts'
import daily from '../../../examples/widget-v3/daily.ts'
import forecast from '../../../examples/widget-v3/forecast.ts'

const pitch = { x: (800 - 24 + 8) / 10, y: (480 - 24 + 8) / 6 }
const zoom = Number(process.env.WEATHER_ZOOM ?? 100)
const size = footprint => { const [c, r] = footprint.split('x').map(Number)
  return zoom === 100 ? { width: c * pitch.x - 8, height: r * pitch.y - 8 } : { width: c * 80 * zoom / 100 - 8, height: r * 80 * zoom / 100 - 8 } }
// v2's fixture, in UTC.
const now = Date.UTC(2026, 11, 12, 7, 40)
const hours = (start, rows) => rows.map(([condition, temperature, precipitation], index) => ({
  time: new Date(Date.UTC(2026, 11, 12, start + index)).toISOString(), condition, temperature, precipitation }))
const days = rows => rows.map(([condition, high, low, precipitation], index) => ({
  time: new Date(Date.UTC(2026, 11, 12 + index, 12)).toISOString(), condition, high, low, precipitation }))
const singapore = {
  location: 'Singapore', condition: 'partly-cloudy', temperature: 26, unit: '°C', high: 32, low: 25, humidity: 78, rainAt: new Date(Date.UTC(2026, 11, 12, 13)).toISOString(),
  hourly: hours(8, [['partly-cloudy', 27, 10], ['cloudy', 28, 20], ['partly-cloudy', 29, 20], ['partly-cloudy', 30, 30], ['rainy', 31, 60], ['rainy', 30, 70]]),
  daily: days([['partly-cloudy', 32, 25, 30], ['rainy', 32, 26, 80], ['rainy', 31, 25, 70], ['lightning-rainy', 30, 24, 90], ['cloudy', 31, 25, 40],
    ['sunny', 33, 26, 10], ['partly-cloudy', 32, 25, 20], ['rainy', 31, 25, 60], ['partly-cloudy', 32, 26, 20], ['sunny', 33, 26, 10]]),
}
const cases = { Singapore: singapore, 'No forecast': { ...singapore, location: null, condition: null, rainAt: null, hourly: [], daily: [] } }
const only = process.env.WEATHER_ROWS?.split(',')
const widgets = [['Weather', weather, ['2x1', '4x1', '2x2']], ['Hourly', hourly, ['2x2', '4x2', '2x4']], ['Daily', daily, ['2x2', '4x2', '2x4', '6x3']], ['Forecast', forecast, ['4x4', '4x6']]]
const rows = widgets.filter(([name]) => !only || only.includes(name)).map(([name, manifest, footprints]) => ({
  name, tiles: footprints.flatMap(footprint => Object.entries(cases).map(([title, report]) => ({ caption: `${name} ${footprint.replace('x', '×')} · ${title}`, props: {
    manifest, settings: {}, footprint,
    resources: { weather: { id: 'w', label: 'Home', capability: 'weather.forecast.v1', availability: 'ready', complete: true, report, actions: [] } },
    env: { ...size(footprint), zoom, now, timeZone: 'UTC', locale: 'en-GB', hourCycle: 'h23', theme: 'dark', surface: 'solid', active: true, keyColor: '#54d8f4', reducedMotion: true },
  } }))),
}))
const entry = 'packages/renderer-react/visual/v3-tile-parity-entry.mjs'
const result = await build({ configFile: false, envFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry, name: 'WeatherParity', formats: ['iife'] } } })
const files = [result].flat().flatMap(item => item.output)
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 2 })
  const errors = []
  page.on('pageerror', error => errors.push(String(error)))
  await page.addStyleTag({ content: 'html,body{margin:0;background:#0b0c0e} main{width:1360px!important}' + files.find(x => x.fileName.endsWith('.css')).source })
  await page.addScriptTag({ content: files.find(x => x.type === 'chunk').code })
  await page.evaluate(json => window.mountRows(json), JSON.stringify(rows))
  await page.waitForTimeout(500)
  if (process.env.WEATHER_DUMP) console.log(await page.evaluate(caption => {
    const figure = [...document.querySelectorAll('figure')].find(f => f.querySelector('figcaption').textContent === caption)
    const t = figure.querySelector('article'), tr = t.getBoundingClientRect(), out = []
    const walk = (e, d) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e)
      const txt = e.children.length === 0 ? (e.textContent || '').trim().slice(0, 30) : ''
      if (r.width > 0) out.push(`${'  '.repeat(d)}${e.tagName.toLowerCase()}.${String(e.className.baseVal ?? e.className).split(' ')[0]} ${Math.round(r.x-tr.x)},${Math.round(r.y-tr.y)} ${Math.round(r.width)}x${Math.round(r.height)} ${txt ? JSON.stringify(txt)+' '+cs.fontSize+'/'+cs.fontWeight+'/'+cs.lineHeight+' '+cs.color : ''}`)
      if (e.tagName !== 'svg') for (const c of e.children) walk(c, d + 1) }
    walk(t, 0); return out.join('\n')
  }, process.env.WEATHER_DUMP))
  if (process.env.WEATHER_PARITY) await page.locator('main').screenshot({ path: process.env.WEATHER_PARITY, animations: 'disabled' })
  // WEATHER_TILES=dir saves each Singapore tile on its own, for a side-by-side with v2's.
  if (process.env.WEATHER_TILES) for (const [index, figure] of (await page.$$('figure')).filter((_, i) => i % 2 === 0).entries())
    await (await figure.$('article')).screenshot({ path: `${process.env.WEATHER_TILES}/v3-${index}.png`, animations: 'disabled' })
  if (errors.length) throw new Error(errors.join('\n'))
  console.log('v3 weather parity board drawn')
} finally { await browser.close() }
