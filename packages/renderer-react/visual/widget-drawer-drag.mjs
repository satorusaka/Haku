// HAK-783. Dragging a drawer's switch and segments, with a mouse and with a finger: the thumb follows all the way and
// the drop is chosen. A finger is held by the element it lands on first, which a mouse never is.
import { chromium } from 'playwright'
import { build } from 'vite'
import { choiceRow, drawer, input, more, section, toggleRow, widget } from 'haku-sdk/widgets'

const player = input('player', 'media.playback.v1')
const manifest = widget('proof.drag-drawer', '1.0.0', 'Media', [player], { '2x2': more() }, {}, undefined, drawer([section(undefined,
  toggleRow('Shuffle', player.field('shuffle'), player.action('setShuffle'), { arg: 'shuffle', icon: 'shuffle' }),
  choiceRow('Repeat', player.field('repeat'), player.action('setRepeat'), { arg: 'repeat', options: player.field('repeatModes'),
    labels: { off: 'Off', all: 'All', one: 'One' }, icons: { off: 'repeat', all: 'repeat', one: 'repeat-one' } }))]))
const resource = { id: 'kitchen', label: 'Kitchen speaker', capability: 'media.playback.v1', availability: 'ready', complete: true,
  report: { state: 'playing', shuffle: false, repeat: 'off', repeatModes: ['off', 'all', 'one'] }, actions: ['setShuffle', 'setRepeat'] }
const result = await build({ configFile: false, envFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry: 'packages/renderer-react/visual/widget-drawer-parity-entry.mjs', name: 'DrawerDrag', formats: ['iife'] } } })
const files = [result].flat().flatMap(item => item.output)
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })
const failures = []
try {
  for (const pointer of ['mouse', 'finger']) {
    const context = await browser.newContext({ viewport: { width: 600, height: 700 }, hasTouch: true }), page = await context.newPage()
    page.on('pageerror', error => failures.push(String(error)))
    await page.addStyleTag({ content: 'body{margin:0}' + files.find(file => file.fileName.endsWith('.css')).source })
    await page.addScriptTag({ content: files.find(file => file.type === 'chunk').code })
    await page.evaluate(json => window.mountTile(json), JSON.stringify({ manifest, footprint: '2x2', resources: { player: resource },
      env: { width: 168, height: 168, zoom: 100, now: Date.parse('2026-12-12T02:10:00Z'), timeZone: 'UTC', locale: 'en-GB', theme: 'dark', surface: 'solid', active: true, keyColor: '#54d8f4' } }))
    await page.getByRole('button', { name: /More/ }).click()
    await page.getByRole('dialog').evaluate(element => Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished)))
    const cdp = await context.newCDPSession(page)
    const send = (type, x, y) => pointer === 'finger' ? cdp.send('Input.dispatchTouchEvent', { type: { down: 'touchStart', move: 'touchMove', up: 'touchEnd' }[type], touchPoints: type === 'up' ? [] : [{ x, y }] })
      : type === 'move' ? page.mouse.move(x, y) : type === 'down' ? page.mouse.move(x, y).then(() => page.mouse.down()) : page.mouse.up()
    for (const [name, control, last] of [['switch', page.getByRole('switch'), 1], ['segments', page.getByRole('radiogroup'), 2]]) {
      const thumb = await control.locator('[data-thumb]').boundingBox(), y = thumb.y + thumb.height / 2, from = thumb.x + thumb.width / 2
      await send('down', from, y)
      for (let step = 1; step <= 10; step++) {
        await send('move', from + thumb.width * last * step / 10, y)
        await page.waitForTimeout(16)
        const moved = (await control.locator('[data-thumb]').boundingBox()).x - thumb.x, wanted = thumb.width * last * step / 10
        if (wanted >= 12 && Math.abs(moved - wanted) > 2) { failures.push(`${pointer}, ${name}: the thumb is at ${moved.toFixed()} of ${wanted.toFixed()} px`); break }
      }
      await send('up')
      await page.waitForTimeout(300)
      const index = await control.evaluate(element => element.style.getPropertyValue('--hw-thumb-index'))
      if (index !== String(last)) failures.push(`${pointer}, ${name}: dropped at option ${index}, not ${last}`)
    }
    await context.close()
  }
} finally { await browser.close() }
if (failures.length) { console.error(failures.join('\n')); process.exit(1) }
console.log('drawer thumbs drag')
