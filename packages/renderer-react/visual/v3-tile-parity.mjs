// The v3 controls beside v2's (HAK-291 to 294): each widget at every footprint, with v2's ?builtins preview data, on
// the same 800 × 480 reference pitch and v2's preview settings. Any visible difference from v2 is a bug. TILE_PARITY=dir saves one PNG a row.
import { chromium } from 'playwright'
import { build } from 'vite'
import switchWidget from '../../../examples/widget-v3/switch.ts'
import iconSwitch from '../../../examples/widget-v3/icon-switch.ts'
import lamp from '../../../examples/widget-v3/lamp.ts'
import slider from '../../../examples/widget-v3/slider.ts'
import warmth from '../../../examples/widget-v3/warmth.ts'
import stepperWidget from '../../../examples/widget-v3/stepper.ts'
import buttonWidget from '../../../examples/widget-v3/button.ts'
import readoutWidget from '../../../examples/widget-v3/readout.ts'
import statusWidget from '../../../examples/widget-v3/status.ts'
import textWidget from '../../../examples/widget-v3/text.ts'
import climateWidget from '../../../examples/widget-v3/climate.ts'

const pitch = { x: (800 - 24 + 8) / 10, y: (480 - 24 + 8) / 6 }
const size = footprint => { const [c, r] = footprint.split('x').map(Number); return { width: c * pitch.x - 8, height: r * pitch.y - 8 } }
const power = { id: 'p', label: 'Switch', capability: 'control.power.v1', availability: 'ready', complete: true, report: { isOn: true }, actions: ['setPower'] }
const light = { id: 'l', label: 'Living room', capability: 'light.control.v1', availability: 'ready', complete: true, actions: ['setPower', 'setLevel', 'setWarmth', 'setEffect'],
  report: { isOn: true, level: 64, warmth: { kelvin: 3000, min: 2202, max: 6535 }, effect: 'None', effects: ['None', 'Candle', 'Party'], supports: { level: true, warmth: true, effect: true } } }
const level = { id: 'v', label: 'Slider', capability: 'control.level.v1', availability: 'ready', complete: true, report: { level: 64, isOn: true }, actions: ['setLevel', 'setPower'] }
const kelvin = { id: 'k', label: 'Living room', capability: 'light.warmth.v1', availability: 'ready', complete: true, report: { isOn: true, kelvin: 3000, min: 2202, max: 6535 }, actions: ['setWarmth'] }
const number = { id: 'n', label: 'Stepper', capability: 'control.number.v1', availability: 'ready', complete: true, report: { value: 45, min: 0, max: 100, step: 5, unit: '%' }, actions: ['setValue'] }
const press = { id: 'b', label: 'Button', capability: 'control.press.v1', availability: 'ready', complete: true, report: {}, actions: ['press'] }
const sensor = { id: 's', label: 'Temperature', capability: 'sensor.number.v1', availability: 'ready', complete: true, report: { value: 22.8, unit: '°C', digits: 1, deviceClass: 'temperature' }, actions: [] }
const door = { id: 'd', label: 'Front door', capability: 'sensor.state.v1', availability: 'ready', complete: true, report: { state: 'on', label: 'Open', active: true, deviceClass: 'door' }, actions: [] }
const climate = { id: 'a', label: 'Living Room', capability: 'climate.control.v1', availability: 'ready', complete: true,
  actions: ['setPower', 'setTarget', 'setMode', 'setFanMode', 'setSwing', 'setSwingHorizontal'],
  report: { isOn: true, mode: 'cool', modes: ['off', 'auto', 'heat', 'cool', 'dry', 'fan_only'], action: 'cooling', current: 33.5, target: 24, unit: '°C',
    min: 16, max: 30, step: 0.5, fanMode: 'auto', fanModes: ['auto', 'low', 'high'], swing: 'off', swingModes: ['off', 'vertical'],
    swingHorizontal: 'off', swingHorizontalModes: ['off', 'horizontal'] } }
const only = process.env.TILE_PARITY_ROWS?.split(',')
const rows = [[switchWidget, power, 'Switch'], [iconSwitch, power, 'Icon switch'], [lamp, light, 'Light', { label: 'Living room' }], [slider, level, 'Slider'], [warmth, kelvin, 'Warmth', { label: 'Living room' }], [stepperWidget, number, 'Stepper'], [buttonWidget, press, 'Button', { label: 'Good night', caption: 'Scene', icon: 'bedtime' }],
  [textWidget, null, 'Text'], [readoutWidget, sensor, 'Readout', { label: 'Temperature', icon: 'device_thermostat' }],
  [statusWidget, door, 'Status', { label: 'Front door', icon: 'door_front' }], [climateWidget, climate, 'Climate']].filter(([manifest]) => !only || only.includes(manifest.key)).map(([manifest, resource, title, settings = {}]) => ({
  name: manifest.key,
  tiles: manifest.layouts.map(layout => ({ caption: `${title} ${layout.footprint.replace('x', '×')}`, props: {
    manifest, settings, footprint: layout.footprint, resources: resource ? { [Object.keys(manifest.inputs)[0]]: resource } : {},
    env: { ...size(layout.footprint), zoom: 100, now: Date.parse('2026-12-02T01:41:00Z'), timeZone: 'UTC', locale: 'en-GB', theme: 'dark', surface: 'solid', active: true, keyColor: '#54d8f4' },
  } })),
}))
const entry = 'packages/renderer-react/visual/v3-tile-parity-entry.mjs'
const result = await build({ configFile: false, envFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry, name: 'TileParity', formats: ['iife'] } } })
const files = [result].flat().flatMap(item => item.output)
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1500, height: 1200 }, deviceScaleFactor: 2 })
  const errors = []
  page.on('pageerror', error => errors.push(String(error)))
  await page.addStyleTag({ content: 'html,body{margin:0;background:#0b0c0e}' + files.find(x => x.fileName.endsWith('.css')).source })
  await page.addScriptTag({ content: files.find(x => x.type === 'chunk').code })
  await page.evaluate(json => window.mountRows(json), JSON.stringify(rows))
  if (process.env.TILE_PARITY) for (const row of rows) await page.locator(`[data-row="${row.name}"]`).screenshot({ path: `${process.env.TILE_PARITY}/v3-${row.name}.png` })
  if (errors.length) throw new Error(errors.join('\n'))
  console.log('v3 tile parity board drawn')
} finally { await browser.close() }
