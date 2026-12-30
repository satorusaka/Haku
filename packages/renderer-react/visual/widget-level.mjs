// HAK-832. A tile slider's level in a real browser: it fills and clears the tile at its ends with its tall tick still
// shown, the words over it line up with the words under it, and ticks settle only at full motion. LEVEL_BROWSER=webkit
// runs it in Safari's engine; LEVEL_SHOTS=dir saves each tile.
import { readFileSync } from 'node:fs'
import * as playwright from 'playwright'
import { build } from 'vite'
import { previewData, standardRegistry } from '../../contracts/src/widgets/index.ts'
import { iconCatalog } from '../../../apps/studio-web/icon-catalog.plugin.ts'

const builtins = JSON.parse(readFileSync('apps/server/src/v1/modules/widgets/builtins.json', 'utf8'))
const policies = ['confirmed', 'optimistic'].flatMap(feedback => ['release', 'continuous'].map(send => ({ send, feedback })))
const tile = (key, footprint, env, change = {}, settings = {}) => {
  const manifest = builtins.find(item => item.key === key), data = previewData(manifest, footprint, standardRegistry)
  const resources = Object.fromEntries(Object.entries(manifest.inputs).map(([alias, input]) => {
    const actions = Object.keys(standardRegistry[input.capability].actions ?? {})
    return [alias, { id: alias, label: manifest.title, capability: input.capability, availability: 'ready', complete: true, minIntervalMs: 0,
      report: { ...data.reports[alias], ...change }, actions, policies: Object.fromEntries(actions.map(name => [name, policies])) }]
  }))
  const [columns, high] = footprint.split('x').map(Number)
  return { caption: key, manifest, footprint, settings: { ...data.settings, ...settings }, resources,
    env: { width: columns * 80 - 8, height: high * 80 - 8, zoom: 100, pitch: 80, now: data.now, timeZone: data.timeZone, locale: 'en-GB', surface: 'solid', active: true, keyColor: '#54d8f4', ...env } }
}
const group = { members: { on: 1, total: 3, items: [] } }
/** Each tile, its `data-lit`, and whether it can be dragged end to end here. */
const cases = [
  ['Light', 'haku.lamp', '4x1', { level: 50 }, {}, 'level', true],
  ['Tall light', 'haku.lamp', '2x2', { level: 50 }, {}, 'level', true],
  ['Slider', 'haku.slider', '4x1', { level: 50 }, {}, undefined, true],
  ['Tall slider', 'haku.slider', '1x2', { level: 50 }, {}, undefined, true],
  ['Warmth', 'haku.warmth', '4x1', { kelvin: 4000 }, {}, undefined, true],
  ['Group', 'haku.lamp', '2x2', { level: 50, ...group }, {}, 'mixed'],
  ['Meter off', 'haku.light', '4x1', { level: 50 }, { showLevelMeter: false }, undefined],
  ['Dropped words', 'haku.lamp', '2x2', { level: 60 }, {}, 'level'],
]
const result = await build({ configFile: false, envFile: false, logLevel: 'error', plugins: [iconCatalog()], define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry: 'packages/renderer-react/visual/widget-buttons-entry.mjs', name: 'Level', formats: ['iife'] } } })
const files = [result].flat().flatMap(item => item.output)
const css = files.find(file => file.fileName.endsWith('.css')).source, js = files.find(file => file.type === 'chunk').code
const engine = process.env.LEVEL_BROWSER ?? 'chromium'
const browser = await playwright[engine].launch(engine === 'chromium' ? { executablePath: '/opt/pw-browsers/chromium' } : {})
const failures = []
const expect = (ok, what) => { if (!ok) failures.push(what) }
const read = figure => figure.evaluate(node => {
  const level = node.querySelector('.hw-level'), control = node.querySelector('.hw-control')
  if (!level) return { drawn: false }
  const box = element => element.getBoundingClientRect(), whole = box(control), fill = level.querySelector('.hw-level-fill')
  const vertical = control.dataset.axis === 'vertical', now = [...level.querySelectorAll('[data-now]')], rest = level.querySelector('i:not([data-now],[data-past],[data-major])')
  const words = parent => [...parent.querySelectorAll('.hw-text, .hw-value, svg')].filter(element => element.getClientRects().length)
  const copy = level.querySelector('.hw-level-copy')
  return { drawn: true, end: level.dataset.end, now: now.length, hidden: level.getAttribute('aria-hidden') === 'true',
    grown: (vertical ? box(now[0]).width : box(now[0]).height) / (rest ? (vertical ? rest.clientWidth : rest.clientHeight) : 5),
    filled: fill && (vertical ? box(fill).height / whole.height : box(fill).width / whole.width),
    apart: copy ? (() => { const over = words(copy), under = words(control).filter(element => !level.contains(element))
      return over.length !== under.length ? Infinity : Math.max(...over.map((element, i) => Math.hypot(box(element).x - box(under[i]).x, box(element).y - box(under[i]).y))) })() : 0 }
})
const still = figure => figure.evaluate(node => Promise.allSettled(node.querySelector('.hw-level').getAnimations({ subtree: true }).filter(animation => animation.effect.getTiming().iterations !== Infinity).map(animation => animation.finished)))
/** Warmth's dot: its size, how far it is from the tile's middle and from the tick at the level, and its colour. */
const dot = figure => figure.evaluate(node => {
  const box = element => { const { x, y, width, height } = element.getBoundingClientRect(); return { x, y, width, height, cx: x + width / 2, cy: y + height / 2 } }
  const mark = node.querySelector('.hw-level-mark'), [at, tile, tick] = [mark, node.querySelector('.hw-control'), node.querySelector('[data-now]')].map(box), ruler = box(node.querySelector('.hw-ticks'))
  const paint = document.createElement('canvas').getContext('2d')
  paint.fillStyle = getComputedStyle(mark).backgroundColor
  paint.fillRect(0, 0, 1, 1)
  return { size: at.width, middle: at.cy - tile.cy, off: Math.hypot(at.cx - tick.cx, at.cy - ruler.cy), color: [...paint.getImageData(0, 0, 1, 1).data].slice(0, 3),
    inside: at.x >= tile.x && at.y >= tile.y && at.x + at.width <= tile.x + tile.width && at.y + at.height <= tile.y + tile.height }
})
try {
  await Promise.all([['full', {}], ['full light', { theme: 'light' }], ['full rtl', { direction: 'rtl' }], ['reduced', { reducedMotion: true }], ['off', { lowPower: true }]].map(async ([name, env]) => {
    const page = await browser.newPage({ viewport: { width: 760, height: 1100 }, deviceScaleFactor: 2 })
    page.on('pageerror', error => failures.push(String(error)))
    await page.setContent('<!doctype html><html><head></head><body></body></html>')
    await page.addStyleTag({ content: css + 'body{margin:0;background:#0b0c0e;color:#999}main{padding:24px;display:grid;grid-template-columns:repeat(2,312px);gap:20px}section{display:contents}figure{margin:0}' })
    await page.addScriptTag({ content: js })
    // Every settling tick starts an animation of its own.
    await page.evaluate(() => { const animate = Element.prototype.animate; Element.prototype.animate = function (...args) { if (this.matches('.hw-ticks > i')) window.settled++; return animate.apply(this, args) } })
    await page.evaluate(([json, theme]) => window.mount(json, theme), [JSON.stringify({ rows: [cases.map(([what, key, footprint, change, settings]) =>
      tile(key, footprint, { theme: 'dark', ...env, ...(what === 'Dropped words' ? { width: 118 } : {}) }, change, settings))] }), env.theme ?? 'dark'])
    await page.waitForTimeout(500)
    for (const [index, [what, , , , , lit, drags]] of cases.entries()) {
      const at = `${name}, ${what}`, figure = page.locator('figure').nth(index), first = await read(figure)
      expect(await figure.locator('.hw').getAttribute('data-lit') === (lit ?? null), `${at}: data-lit is ${await figure.locator('.hw').getAttribute('data-lit')}`)
      if (process.env.LEVEL_SHOTS) await figure.screenshot({ path: `${process.env.LEVEL_SHOTS}/${name}-${what}.png`.replaceAll(' ', '-') })
      if (what === 'Meter off') { expect(!first.drawn, `${at}: a level is drawn`); continue }
      expect(first.drawn && first.hidden && first.now === 1 && first.grown > 1.8, `${at}: ${JSON.stringify(first)}`)
      expect(first.apart < .5, `${at}: words are ${first.apart} px apart`)
      if (what === 'Dropped words') expect(await figure.locator('.hw-level-copy [data-fit-removed]').count() === 1, `${at}: nothing dropped`)
      if (!drags) continue
      const box = await figure.locator('.hw-control').boundingBox(), vertical = box.height > 100, back = env.direction === 'rtl' && !vertical ? -1 : 1
      // Within the tile, as Playwright's WebKit doesn't follow a mouse past it, so an end takes two drags.
      const point = part => vertical ? [box.x + box.width / 2, box.y + box.height * (1 - part)] : [box.x + box.width * part, box.y + box.height / 2]
      const drag = async way => {
        await page.mouse.move(...point(.5 - way * back * .46))
        await page.mouse.down()
        await page.mouse.move(...point(.5 + way * back * .46), { steps: 12 })
      }
      for (const [end, way] of [['max', 1], ['min', -1]]) {
        await page.evaluate(() => { window.settled = 0 })
        await drag(way)
        await page.mouse.up()
        await drag(way)
        const settled = await page.evaluate(() => window.settled)
        if (what === 'Warmth') {
          await page.waitForTimeout(100)
          await still(figure)
          const held = await dot(figure)
          expect(Math.abs(held.size - 48) < .5 && Math.abs(held.middle) < .5 && held.inside, `${at}, held at ${end}: the dot is ${JSON.stringify(held)}`)
          if (process.env.LEVEL_SHOTS) await figure.screenshot({ path: `${process.env.LEVEL_SHOTS}/${name}-${what}-held-${end}.png`.replaceAll(' ', '-') })
        }
        expect(name.startsWith('full') ? settled > 0 : settled === 0, `${at}, to ${end}: ${settled} settling ticks`)
        await page.mouse.up()
        await page.waitForTimeout(100)
        await still(figure)
        const now = await read(figure)
        if (what === 'Warmth') {
          const rests = await dot(figure)
          expect(Math.abs(rests.size - 14) < .5 && rests.off < .75 && rests.inside, `${at}, at ${end}: the dot is ${JSON.stringify(rests)}`)
          expect(end === 'max' ? rests.color[2] > rests.color[0] : rests.color[0] > rests.color[2], `${at}, at ${end}: the dot is ${rests.color}`)
        }
        expect(now.end === end && now.now === 1 && now.grown > 1.8, `${at}, at ${end}: ${JSON.stringify(now)}`)
        if (now.filled !== undefined && now.filled !== null) expect(Math.abs(now.filled - (end === 'max' ? 1 : 0)) < .01, `${at}, at ${end}: fills ${now.filled}`)
        expect(now.apart < .5, `${at}, at ${end}: words are ${now.apart} px apart`)
      }
    }
    await page.close()
  }))
} finally { await browser.close() }
if (failures.length) { console.error(failures.join('\n')); process.exit(1) }
console.log('levels hold')
