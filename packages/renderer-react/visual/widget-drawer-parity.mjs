// The v3 More drawer beside v2's (HAK-290): v2's Media drawer content, drawn by the host, at the size and theme of
// v2's held baselines (apps/studio-web/visual/__screenshots__). Any visible difference is a bug. DRAWER_SHOTS=dir saves
// one PNG per theme for side-by-side review.
import { chromium } from 'playwright'
import { build } from 'vite'
import { choiceRow, drawer, input, levelRow, more, section, toggleRow, widget } from 'haku-sdk/widgets'

const player = input('player', 'media.playback.v1')
const manifest = widget('proof.media-drawer', '1.0.0', 'Media', [player], { '2x2': more() }, {}, undefined, drawer([
  section(undefined,
    toggleRow('Power', player.field('isOn'), player.action('setPower'), { arg: 'on' }),
    levelRow('Volume', player.field('volume'), player.action('setVolume'), { arg: 'volume', min: 0, max: 100, unit: '%' })),
  section('Source', choiceRow('Source', player.field('source'), player.action('selectSource'), { arg: 'source', options: player.field('sources') })),
  section(undefined,
    toggleRow('Shuffle', player.field('shuffle'), player.action('setShuffle'), { arg: 'shuffle', icon: 'shuffle' }),
    choiceRow('Repeat', player.field('repeat'), player.action('setRepeat'), { arg: 'repeat', options: player.field('repeatModes'),
      labels: { off: 'Off', all: 'All', one: 'One' }, icons: { off: 'repeat', all: 'repeat', one: 'repeat-one' } })),
]))
const resource = { id: 'kitchen', label: 'Kitchen speaker', capability: 'media.playback.v1', availability: 'ready', complete: true,
  report: { state: 'playing', isOn: true, title: 'Night Drive', volume: 35, source: 'Line-in', sources: ['Spotify', 'Line-in', 'HDMI 1', 'Bluetooth', 'TV', 'Radio'],
    shuffle: true, repeat: 'off', repeatModes: ['off', 'all', 'one'] },
  actions: ['setPower', 'setVolume', 'selectSource', 'setShuffle', 'setRepeat'] }

const entry = 'packages/renderer-react/visual/widget-drawer-parity-entry.mjs'
const result = await build({ configFile: false, envFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry, name: 'DrawerParity', formats: ['iife'] } } })
const files = [result].flat().flatMap(item => item.output)
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 }, deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', error => errors.push(String(error)))
  await page.addStyleTag({ content: 'html,body{margin:0;background:#0b0c0e}' + files.find(x => x.fileName.endsWith('.css')).source })
  await page.addScriptTag({ content: files.find(x => x.type === 'chunk').code })
  for (const theme of ['dark', 'light']) {
    await page.evaluate(json => window.mountTile(json), JSON.stringify({ manifest, footprint: '2x2', resources: { player: resource },
      env: { width: 168, height: 168, zoom: 100, now: Date.parse('2026-12-12T02:10:00Z'), timeZone: 'UTC', locale: 'en-GB', theme, surface: 'solid', active: true, keyColor: '#54d8f4' } }))
    await page.getByRole('button', { name: /More/ }).click()
    const dialog = page.getByRole('dialog')
    await dialog.waitFor()
    await dialog.evaluate(element => Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished)))
    await page.mouse.move(0, 0)
    await page.evaluate(() => document.activeElement?.blur())
    if (process.env.DRAWER_SHOTS) await page.screenshot({ path: `${process.env.DRAWER_SHOTS}/widget-drawer-media-${theme}.png` })
    await page.keyboard.press('Escape')
  }
  if (errors.length) throw new Error(errors.join('\n'))
  console.log('drawer parity board drawn')
} finally { await browser.close() }
