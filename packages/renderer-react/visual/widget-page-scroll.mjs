// Page scroll proof (HAK-721). Long titles and scrolling lists run only on the page being shown: the page beside it
// waits with their starts showing, begins its pause when it comes up, and the page that leaves runs until it is off
// screen, then goes back to its start. Uses the display's own pager. Run: node packages/renderer-react/visual/widget-page-scroll.mjs
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { build } from 'vite'
import { validateManifest } from '@haku/contracts/widgets'
import { column, fitList, frame, input, marquee, modify, row, text, widget } from 'haku-sdk/widgets'

const registry = { 'proof.rows.v1': { report: { type: 'object', required: ['items'], properties: { items: { type: 'array', maxItems: 20, items: { type: 'object', required: ['id', 'name'],
  properties: { id: { type: 'string', maxLength: 8 }, name: { type: 'string', maxLength: 200 } } } } } } } }
const rows = input('rows', 'proof.rows.v1')
const manifest = widget('proof.pages', '1.0.0', 'Pages', [rows], { '4x4': { root: column(marquee(text('A title far too long for the tile it is in, so it loops past its end and back', 'title')),
  fitList(rows.field('items'), { limit: 20, key: item => item.id, overflow: 'scroll', row: item => modify(row(text(item.name, 'body')), frame({ width: 'fill', height: 40 })) })) } })
assert.deepEqual(validateManifest(manifest, registry), [])

const result = await build({ configFile: false, envFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry: 'packages/renderer-react/visual/widget-page-scroll-entry.mjs', name: 'PageScrollProof', formats: ['iife'] } } })
const files = [result].flat().flatMap(x => x.output)
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 420, height: 420 }, deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.setContent('<!doctype html><body style="margin:0;background:#101113;color:#f6f6f8"><div id="root"></div>')
  await page.addStyleTag({ content: files.find(x => x.fileName.endsWith('.css')).source })
  await page.addScriptTag({ content: files.find(x => x.type === 'chunk').code })
  const show = word => page.evaluate(d => window.show(d), { manifest, registry, env: { width: 420, height: 420, zoom: 100, timeZone: 'UTC', now: 0, theme: 'dark', active: true },
    resources: { rows: { id: 'rows', label: 'Rows', capability: 'proof.rows.v1', availability: 'ready', complete: true, report: { items: Array.from({ length: 14 }, (_, i) => ({ id: `${i}`, name: `${word} ${i}` })) } } } })
  // How far each page's title and list are from their starts, in px.
  const look = () => page.evaluate(() => Object.fromEntries(['one', 'two'].map(id => {
    const at = (name, axis) => { const m = new DOMMatrix(getComputedStyle(document.querySelector(`#${id} ${name}`)).transform); return Math.round(Math.abs(m[axis])) }
    return [id, { title: at('.hw-marquee-track', 'e'), list: at('.hw-list-track', 'f'), first: document.querySelector(`#${id} .hw-list-track .hw-entry`).textContent }]
  })))
  const start = (side, what) => assert.deepEqual([side.title, side.list], [0, 0], what)
  const under = (side, what) => assert.ok(side.title > 5 && side.list > 5, `${what}: ${JSON.stringify(side)}`)
  const swipe = async (from, to) => {
    await page.mouse.move(from, 200); await page.mouse.down()
    for (let i = 1; i <= 8; i++) await page.mouse.move(from + (to - from) * i / 8, 200)
  }
  const resting = () => page.waitForFunction(() => !document.querySelector('.react-display-track').dataset.motion)

  await show('Row')
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(4500)
  let now = await look()
  under(now.one, 'the page being shown scrolls')
  start(now.two, 'the page beside it waits at its start')

  // Rows that change while a page waits are there at once; the page being shown takes them at its next pause.
  await show('New')
  await page.waitForTimeout(100)
  now = await look()
  assert.deepEqual([now.one.first, now.two.first], ['Row 0', 'New 0'])

  await swipe(360, 60)
  now = await look()
  under(now.one, 'the page being dragged off carries on')
  start(now.two, 'the page coming in shows its start')
  await page.mouse.up()
  await resting()
  await page.waitForTimeout(200)
  now = await look()
  start(now.one, 'the page that left is back at its start')
  assert.equal(now.one.first, 'New 0', 'with its new rows')
  start(now.two, 'the page that came up pauses first')
  await page.waitForTimeout(4300)
  now = await look()
  under(now.two, 'then scrolls')
  start(now.one, 'while the other waits')

  // A drag that is let go too early changes nothing.
  await swipe(200, 230)
  await page.waitForTimeout(200)
  await page.mouse.up()
  await resting()
  await page.waitForTimeout(100)
  now = await look()
  under(now.two, 'a page that stays keeps scrolling')
  start(now.one, 'and the one that only showed its edge waits')

  // A page change without a slide, as Smart rotate and the return to Home make.
  await page.evaluate(() => window.jump(0))
  await page.waitForTimeout(150)
  now = await look()
  start(now.one, 'the page starts from its pause'); start(now.two, 'and the other goes back to its start')
  await page.waitForTimeout(4000)
  under((await look()).one, 'then scrolls again')
  assert.deepEqual(errors, [])
  console.log('Page scroll proof: titles and lists wait on pages that are not shown and start from their pause when the page comes up')
} finally {
  await browser.close()
}
