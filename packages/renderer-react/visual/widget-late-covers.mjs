// A cover that isn't ready yet (HAK-537): it is asked for again while the song shows, never keeps the last song's cover, and
// gives up after a few tries until the song comes back. Runs on a faked page clock, with the motion checks' page.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { build } from 'vite'
import media from '../../../examples/widgets/media.ts'

const result = await build({ configFile: false, envFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry: 'packages/renderer-react/visual/widget-motion-edges-entry.mjs', name: 'LateCovers', formats: ['iife'] } } })
const files = [result].flat().flatMap(x => x.output)
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: 'chrome' })

try {
  const start = '2026-12-19T02:09:30Z'
  const page = await browser.newPage({ viewport: { width: 400, height: 400 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.clock.install({ time: Date.parse(start) })
  await page.setContent('<!doctype html><body><div id="root"></div>')
  await page.addStyleTag({ content: files.find(x => x.fileName.endsWith('.css')).source })
  await page.addScriptTag({ content: files.find(x => x.type === 'chunk').code })
  // One tile drawn from the artwork itself (3×3) and one painted in its colour (4×2).
  const update = change => page.evaluate(c => { for (const id of ['cover', 'tint']) window.update(id, c) }, change)
  const paint = () => page.evaluate(() => { const tile = document.querySelector('[data-tile="tint"] article'); return tile.getAttribute('style') + getComputedStyle(tile).backgroundColor })
  const requests = {}, ready = new Set(['/second'])
  const picture = '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#3c4f8c"/></svg>'
  await page.route('http://haku.test/**', route => {
    const { pathname } = new URL(route.request().url())
    requests[pathname] = (requests[pathname] ?? 0) + 1
    const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': ready.has(pathname) ? 'max-age=86400' : 'no-store' }
    return route.fulfill(ready.has(pathname) ? { contentType: 'image/svg+xml', headers, body: picture } : { status: 404, headers })
  })
  const song = path => ({ resources: { player: { id: 'm', label: 'HomePod', capability: 'media.playback.v1', availability: 'ready', complete: true,
    actions: ['play', 'pause'], report: { state: 'playing', title: 'Night Kids', artist: 'the engy', artwork: 'http://haku.test' + path,
      duration: 247, position: 0, positionAt: start, volume: 49, supports: { play: true, pause: true } } } } })
  const drawn = () => page.evaluate(() => [...document.querySelectorAll('.hw-artwork img')].filter(img => img.naturalWidth > 0).map(img => new URL(img.src).pathname))
  const settle = () => new Promise(resolve => setTimeout(resolve, 150))
  await page.evaluate(list => window.mount(list), [{ id: 'cover', manifest: media, footprint: '3x3', width: 240, height: 240, settings: { label: 'HomePod' }, lowPower: true, ...song('/first') },
    { id: 'tint', manifest: media, footprint: '4x2', width: 320, height: 160, settings: { label: 'HomePod' }, lowPower: true, ...song('/first') }])
  await settle()
  assert.deepEqual(await drawn(), [], 'a cover that is not ready draws none')
  const slate = await paint()
  ready.add('/first')
  await page.clock.runFor(1500)
  await settle()
  assert.deepEqual(await drawn(), ['/first'], 'the cover appears once it is ready, without a new report')
  assert.notEqual(await paint(), slate, 'and the tile takes its colour')

  await update(song('/never'))
  await settle()
  assert.deepEqual(await drawn(), [], 'the last song\'s cover does not stay when the next one fails')
  for (let i = 0; i < 12; i++) { await page.clock.runFor(30_000); await settle() }
  const tries = requests['/never']
  assert.ok(tries > 2 && tries <= 40, `a missing cover is asked for a few times, not forever (${tries})`)
  await page.clock.runFor(600_000)
  await settle()
  assert.equal(requests['/never'], tries, 'it then stops')
  await update(song('/second'))
  await settle()
  assert.deepEqual(await drawn(), ['/second'])
  ready.add('/never')
  await update(song('/never'))
  await settle()
  assert.deepEqual(await drawn(), ['/never'], 'a song that comes back tries its cover again')
  assert.deepEqual(errors, [])
  await page.close()
  console.log(`Late covers: a cover appears once it is ready, and a missing one is asked for ${tries} times`)
} finally {
  await browser.close()
}
