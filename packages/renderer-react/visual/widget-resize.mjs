// WidgetResize in a real browser: the box and its follower glide together from the old size to the new one, the layouts
// change over, a resize part way carries on from the box as drawn, and nothing is left behind.
// The first frame looks like the old tile and the last like the new one, so nothing jumps at either end.
// RESIZE_SHOTS=dir saves pictures of each board through a glide and after it; without it only the checks run.
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { build } from 'vite'
import { iconCatalog } from '../../../apps/studio-web/icon-catalog.plugin.ts'

const builtins = new Map(JSON.parse(readFileSync('apps/server/src/v1/modules/widgets/builtins.json', 'utf8')).map(manifest => [manifest.key, manifest]))
// Stands in for artwork: plain shapes, so a stretch or a jump shows.
const picture = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="#17150f"/><circle cx="210" cy="150" r="90" fill="#4f7fb5"/><circle cx="190" cy="190" r="60" fill="#e8b99a"/><path d="M90 400q100-190 240 0z" fill="#b8892f"/></svg>')
// The built-in preview has no artwork, and a big Media tile is filled with it.
builtins.get('haku.media').preview.reports.player.artwork = 'cover'
const tile = (key, size, style) => ({ manifest: builtins.get(key), size, style, picture })
const boards = {
  small: [['haku.weather', '2x2', '4x2'], ['haku.media', '4x2', '4x4'], ['haku.switch', '2x2', '2x1'], ['haku.up-next', '4x4', '2x2'], ['haku.stacked', '4x2', '2x2'], ['haku.light', '2x2', '4x1'], ['haku.usage-bars', '4x4', '4x2'], ['haku.gauge', '2x2', '4x2']],
  glass: [['haku.weather', '4x2', '2x2'], ['haku.switch', '1x1', '2x2'], ['haku.month', '2x2', '4x3'], ['haku.up-next', '2x2', '4x2']],
}
const result = await build({ configFile: false, envFile: false, logLevel: 'error', plugins: [iconCatalog()], define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry: 'packages/renderer-react/visual/widget-resize-entry.mjs', name: 'Resize', formats: ['iife'] } } })
const files = [result].flat().flatMap(item => item.output)
const css = files.find(file => file.fileName.endsWith('.css')).source, js = files.find(file => file.type === 'chunk').code
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })
const failures = []
const check = (ok, what) => { if (!ok) failures.push(what) }
async function open(reducedMotion = 'no-preference') {
  const page = await browser.newPage({ viewport: { width: 1400, height: 720 }, reducedMotion })
  page.on('pageerror', error => failures.push(String(error)))
  await page.setContent('<!doctype html><html><body></body></html>')
  await page.addStyleTag({ content: css + 'html,body{margin:0;background:linear-gradient(120deg,#3b4a6b,#a0644f)}main{padding:16px;display:grid;grid-template-columns:repeat(4,328px);gap:16px}figure{margin:0;height:328px}.place{position:relative}.place [data-haku-display-theme]{width:100%;height:100%}.follow{position:absolute;inset:0 auto auto 0;width:100%;height:100%;outline:2px solid #4cd2ab;outline-offset:3px;border-radius:16px;pointer-events:none}' })
  await page.addScriptTag({ content: js })
  const draw = tiles => page.evaluate(tiles => window.draw(tiles), tiles)
  /** Draws and holds the glide, so `at` can step it. The new layouts are copied on the next frame, and a chart draws after that. */
  const resize = tiles => page.evaluate(async tiles => {
    void window.draw(tiles)
    for (const animation of document.getAnimations()) animation.pause()
    await new Promise(done => setTimeout(done, 150))
  }, tiles)
  const at = time => page.evaluate(time => { for (const animation of document.getAnimations()) animation.currentTime = time }, time)
  const finish = () => page.evaluate(async () => { for (const animation of document.getAnimations()) animation.finish(); await new Promise(done => setTimeout(done, 60)) })
  const boxes = () => page.evaluate(() => [...document.querySelectorAll('.place')].map(place => {
    const size = element => element && [element.getBoundingClientRect().width, element.getBoundingClientRect().height].map(Math.round)
    return { shell: size(place.querySelector('.hw-resize-shell')), follow: size(place.querySelector('.follow')), copies: place.querySelectorAll('.hw-resize-layer > .hw').length, left: place.querySelectorAll('.hw-resize-shell, [data-resizing]').length }
  }))
  return { page, draw, resize, at, finish, boxes }
}
const clean = boxes => boxes.every(box => box.left === 0)
try {
  {
    const { page, draw, resize, at, finish, boxes } = await open()
    await draw([tile('haku.light', '2x2')])
    check(clean(await boxes()), 'the first draw is still')
    await draw([tile('haku.light', '2x2', { cornerScale: 0.5 })])
    check(clean(await boxes()), 'a change that keeps the size is still')
    await resize([tile('haku.light', '4x2')])
    await at(0)
    const [first] = await boxes()
    check(first.shell?.join() === '152,152' && first.follow.join() === '152,152', 'it starts at the old size: ' + JSON.stringify(first))
    check(first.copies === 2, 'both layouts are drawn')
    await at(90)
    const [middle] = await boxes()
    check(middle.shell[0] > 170 && middle.shell[0] < 300 && middle.shell.join() === middle.follow.join(), 'the follower keeps to the box: ' + JSON.stringify(middle))
    await resize([tile('haku.light', '2x1')])
    await at(0)
    const [turned] = await boxes()
    check(Math.abs(turned.shell[0] - middle.shell[0]) <= 1, 'a second resize starts from the box as drawn: ' + JSON.stringify([middle, turned]))
    check(turned.copies === 2, 'and replaces the first glide')
    await finish()
    check(clean(await boxes()), 'nothing is left behind')
    await page.close()
  }
  {
    const { page, draw, resize, at, finish, boxes } = await open('reduce')
    await draw([tile('haku.light', '2x2')])
    await resize([tile('haku.light', '4x2')])
    await at(0)
    const [box] = await boxes()
    check(box.shell?.join() === '312,152' && box.follow.join() === '312,152', 'reduced motion only crossfades: ' + JSON.stringify(box))
    await finish()
    check(clean(await boxes()), 'nothing is left behind under reduced motion')
    await page.close()
  }
  {
    const { page, draw, resize, at } = await open()
    await draw([tile('haku.usage-bars', '4x4')])
    await resize([tile('haku.usage-bars', '4x2')])
    await at(500)
    const marks = await page.evaluate(() => ['.hw-resize-layer:last-child > .hw', '.hw[data-resizing]'].map(selector => document.querySelector(selector).querySelectorAll('svg *').length))
    check(marks[0] === marks[1] && marks[0] > 20, 'a chart that draws late is in the glide: ' + marks)
    await page.close()
  }
  // Neither end of the glide jumps: a tile whose picture fills it, a lit one and a glass one, both ways.
  await Promise.all([['haku.media', '4x2', '4x4'], ['haku.media', '4x4', '4x2'], ['haku.photos', '2x2', '4x4'], ['haku.light', '2x2', '4x2'], ['haku.switch', '2x2', '2x1'], ['haku.media', '4x2', '4x4', { surface: 'glass' }], ['haku.weather', '4x2', '2x2', { surface: 'glass' }]].map(async ([key, from, to, style]) => {
    const { page, draw, resize, at, finish } = await open()
    // The follower's outline moves with the box and the tile's content may be redrawn, so only the tile is looked at.
    await page.addStyleTag({ content: '.follow{visibility:hidden}' })
    const shot = () => page.screenshot({ clip: { x: 0, y: 0, width: 360, height: 360 } }).then(data => 'data:image/png;base64,' + data.toString('base64'))
    /** The largest difference between two shots among blocks of 8 px, 0 to 255. */
    const difference = (a, b) => page.evaluate(async sources => {
      const [one, two] = await Promise.all(sources.map(async source => {
        const image = new Image(); image.src = source; await image.decode()
        const canvas = Object.assign(document.createElement('canvas'), { width: 45, height: 45 }), context = canvas.getContext('2d')
        context.imageSmoothingQuality = 'high'; context.drawImage(image, 0, 0, 45, 45)
        return context.getImageData(0, 0, 45, 45).data
      }))
      return one.reduce((most, value, index) => Math.max(most, Math.abs(value - two[index])), 0)
    }, [a, b])
    await draw([tile(key, from, style)])
    await page.waitForTimeout(700)
    const before = await shot()
    await resize([tile(key, to, style)])
    await at(0)
    const first = await difference(before, await shot())
    await at(519.9)
    const last = await shot()
    await finish()
    const settled = await difference(last, await shot())
    if (process.env.RESIZE_DEBUG) console.log(key, from, to, style ?? '', first, settled)
    check(first < 12, `${key} ${from} to ${to} jumps as the glide starts: ${first}`)
    check(settled < 12, `${key} ${from} to ${to} jumps as the glide ends: ${settled}`)
    await page.close()
  }))
  if (process.env.RESIZE_SHOTS) for (const [name, board] of Object.entries(boards)) {
    const { page, draw, resize, at, finish } = await open()
    const style = name === 'glass' ? { surface: 'glass' } : undefined
    await draw(board.map(([key, from]) => tile(key, from, style)))
    await page.waitForTimeout(500)
    await resize(board.map(([key, , to]) => tile(key, to, style)))
    for (const time of [0, 60, 130, 200, 300, 519]) { await at(time); await page.screenshot({ path: `${process.env.RESIZE_SHOTS}/${name}-${time}.jpg`, type: 'jpeg' }) }
    await finish()
    await page.screenshot({ path: `${process.env.RESIZE_SHOTS}/${name}-done.jpg`, type: 'jpeg' })
    await page.close()
  }
} finally { await browser.close() }
if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1 } else console.log('Widget resize: all checks passed')
