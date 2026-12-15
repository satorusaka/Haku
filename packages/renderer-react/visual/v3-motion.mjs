// Motion proof (doc 28, HAK-252). Changed values roll only their changed digits without shifting width, icons swap,
// text fades in; reduced motion keeps opacity only; low power snaps. The first render and settled state are plain, so
// text content and baselines never see an animation, and the per-tile budget caps how many elements move at once.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { build } from 'vite'
import { validateManifest } from '@haku/contracts/v3'
import { column, icon, numberSetting, optional, row, snap, text, textSetting, toggleSetting, value, widget } from '@haku/sdk/v3'

const ref = path => ({ ref: path })
const n = ref('$settings.n'), on = ref('$settings.on'), word = ref('$settings.word')
const manifest = widget('proof.motion', '1.0.0', 'Motion', [], {
  '2x2': { root: column(value(n, { digits: 1, unit: '°C', scale: 'l' }), icon('play', 'Play', 32, on), text(word, 'label'), snap(value(n, { digits: 1 }))) },
}, { n: numberSetting('N', 21.4, -100, 1000, 0.1), on: toggleSetting('On', false), word: textSetting('W', 'Cooling') })
assert.deepEqual(validateManifest(manifest), [])
// 30 values in one tile: only the budget may animate.
const grid = () => column(...Array.from({ length: 6 }, () => row(...Array.from({ length: 5 }, () => value(n, { digits: 1 })))))
const crowd = widget('proof.crowd', '1.0.0', 'Crowd', [], { '4x4': { root: grid() }, '4x2': { root: grid() } }, { n: numberSetting('N', 1, 0, 1000) })

// A tile too short for its optional icon: fitting hides the icon, and a swap must not bring it back.
const tight = widget('proof.tight', '1.0.0', 'Tight', [], {
  '2x2': { root: column(value(n, { digits: 1, scale: 'l' }), optional(icon('play', 'Play', 48, on))) },
}, { n: numberSetting('N', 21.4, -100, 1000, 0.1), on: toggleSetting('On', false) })
assert.deepEqual(validateManifest(tight), [])

const result = await build({ configFile: false, envFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry: 'packages/renderer-react/visual/v3-motion-entry.mjs', name: 'MotionProof', formats: ['iife'] } } })
const files = [result].flat().flatMap(x => x.output)
// Set MOTION_SHOTS to a folder to keep a mid-roll capture.
const out = process.env.MOTION_SHOTS
if (out) mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 420, height: 420 }, deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.setContent('<!doctype html><body style="margin:0;background:#101113;color:#f6f6f8"><div id="root"></div>')
  await page.addStyleTag({ content: files.find(x => x.fileName.endsWith('.css')).source })
  await page.addScriptTag({ content: files.find(x => x.type === 'chunk').code })
  const show = (m, footprint, env, settings) => page.evaluate(d => window.show(d), { manifest: m, footprint, env, settings })
  const frozen = () => page.evaluate(() => {
    for (const a of document.getAnimations()) { a.pause(); a.currentTime = 60 }
    const value = document.querySelector('.hv3-value')
    return { animations: document.getAnimations().map(a => a.animationName).sort(), text: value.textContent, width: value.getBoundingClientRect().width,
      rolled: [...document.querySelectorAll('.hv3-roll-in')].map(x => x.textContent), extent: value.scrollHeight - value.clientHeight, roll: getComputedStyle(document.querySelector('.hv3-roll-in') ?? document.body).transform }
  })
  const settled = () => page.evaluate(async () => {
    await Promise.all(document.getAnimations().map(a => { a.play(); return a.finished }))
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
    return { html: document.querySelector('.hv3-value').innerHTML, extra: document.querySelectorAll('.hv3-roll, .hv3-swap-in, .hv3-fade-in').length, animations: document.getAnimations().length }
  })
  const first = { n: 21.4, on: false, word: 'Cooling' }, next = { n: 21.9, on: true, word: 'Idle' }
  const expected = {
    full: ['hv3-fade-in', 'hv3-roll-in', 'hv3-roll-out', 'hv3-swap-in', 'hv3-swap-out'],
    reduced: ['hv3-fade-in', 'hv3-fade-in', 'hv3-fade-in', 'hv3-fade-out', 'hv3-fade-out'],
    off: [],
  }
  for (const level of ['full', 'reduced', 'off']) {
    await page.evaluate(() => window.reset())
    const env = { width: 220, height: 220, zoom: 100, timeZone: 'UTC', now: 0, theme: 'dark', reducedMotion: level === 'reduced', lowPower: level === 'off' }
    await show(manifest, '2x2', env, first)
    await page.evaluate(() => document.fonts.ready)
    const initial = await page.evaluate(() => ({ animations: document.getAnimations().length, width: document.querySelector('.hv3-value').getBoundingClientRect().width,
      extent: document.querySelector('.hv3-value').scrollHeight - document.querySelector('.hv3-value').clientHeight, motion: document.querySelector('article').dataset.motion }))
    assert.equal(initial.animations, 0, `${level}: the first render is still`)
    assert.equal(initial.motion, level)
    await show(manifest, '2x2', env, next)
    const mid = await frozen()
    assert.deepEqual(mid.animations, expected[level], level)
    assert.equal(mid.text, '21.9 °C', `${level}: text content is only ever the new value`)
    assert.equal(mid.width, initial.width, `${level}: the width does not shift`)
    assert.ok(mid.extent <= initial.extent, `${mid.extent} > ${initial.extent}: ` + `${level}: a moving digit adds no scroll extent, so layout inspection sees no overflow`)
    if (level !== 'off') assert.deepEqual(mid.rolled, ['9'], `${level}: only the changed digit moves`)
    if (level === 'full') {
      assert.match(mid.roll, /matrix\(1, 0, 0, 1, 0, [1-9]/, 'a rising value rolls up from below')
      if (out) await page.screenshot({ path: `${out}/v3-motion-mid.png`, clip: { x: 0, y: 0, width: 220, height: 220 } })
    }
    if (level === 'reduced') assert.equal(mid.roll, 'none', 'reduced motion does not move')
    const end = await settled()
    assert.deepEqual(end, { html: '21.9 °C', extra: 0, animations: 0 }, `${level}: settles back to plain content`)
    // A falling value rolls down. Wait out the quiet gap first, or the change would snap.
    if (level === 'full') {
      await page.waitForTimeout(1600)
      await show(manifest, '2x2', env, { ...next, n: 21.2 })
      assert.match((await frozen()).roll, /matrix\(1, 0, 0, 1, 0, -/)
      await settled()
    }
  }
  // A change whose animation never runs (a hidden tile) still ends, so the budget cannot leak.
  {
    await page.evaluate(() => window.reset())
    const env = { width: 220, height: 220, zoom: 100, timeZone: 'UTC', now: 0, theme: 'dark' }
    await show(manifest, '2x2', env, first)
    await page.addStyleTag({ content: '.hv3-roll-in, .hv3-swap-in, .hv3-fade-in { animation-play-state: paused !important; }' })
    await show(manifest, '2x2', env, next)
    assert.equal(await page.evaluate(() => document.querySelectorAll('.hv3-roll').length), 1)
    await page.waitForFunction(() => document.querySelectorAll('.hv3-roll, .hv3-swap-in, .hv3-fade-in').length === 0, null, { timeout: 2500 })
    await page.evaluate(() => document.querySelector('style:last-of-type').remove())
  }
  // A change that lands mid-animation snaps instead of restarting from the old glyph, and so does one that follows
  // a settled change within the quiet gap. Neither leaks a budget slot: after the gap, the next change rolls again.
  {
    await page.evaluate(() => window.reset())
    const env = { width: 220, height: 220, zoom: 100, timeZone: 'UTC', now: 0, theme: 'dark' }
    const playing = () => page.evaluate(() => document.querySelectorAll('.hv3-roll, .hv3-swap-in, .hv3-fade-in').length)
    await show(manifest, '2x2', env, first)
    const hold = await page.addStyleTag({ content: '.hv3-roll-in, .hv3-roll-out, .hv3-swap-in, .hv3-swap-out, .hv3-fade-in { animation-play-state: paused !important; }' })
    await show(manifest, '2x2', env, next)
    assert.ok(await playing() > 0, 'the first change animates')
    await show(manifest, '2x2', env, { n: 22.3, on: false, word: 'Heating' })
    assert.equal(await playing(), 0, 'a change during an animation snaps')
    assert.equal(await page.evaluate(() => document.querySelector('.hv3-value').textContent), '22.3 °C')
    await show(manifest, '2x2', env, { n: 22.4, on: true, word: 'Idle' })
    assert.equal(await playing(), 0, 'a change inside the quiet gap snaps')
    await hold.evaluate(x => x.remove())
    await page.waitForTimeout(1600)
    await show(manifest, '2x2', env, { n: 22.5, on: false, word: 'Cooling' })
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.hv3-roll-in')].map(x => x.textContent)), ['5'], 'motion resumes after the quiet gap')
    await settled()
  }
  // Nodes removed mid-roll give their budget slots back: the tile animates fully again afterwards.
  {
    await page.evaluate(() => window.reset())
    const env = { width: 420, height: 420, zoom: 100, timeZone: 'UTC', now: 0, theme: 'dark' }
    await show(crowd, '4x4', env, { n: 1 })
    const hold = await page.addStyleTag({ content: '.hv3-roll-in, .hv3-roll-out, .hv3-swap-in, .hv3-swap-out, .hv3-fade-in { animation-play-state: paused !important; }' })
    await show(crowd, '4x4', env, { n: 2 })
    assert.equal(await page.evaluate(() => document.querySelectorAll('.hv3-roll-in').length), 24)
    await show(crowd, '4x2', env, { n: 2 })
    await show(crowd, '4x2', env, { n: 3 })
    assert.equal(await page.evaluate(() => document.querySelectorAll('.hv3-roll-in').length), 24, 'unmounted nodes released their slots')
    await hold.evaluate(x => x.remove())
  }
  // Fitting decisions survive an icon swap: an optional icon hidden to fit stays hidden once the swap settles,
  // and fitting only ever sees one element per icon.
  {
    await page.evaluate(() => window.reset())
    const env = { width: 220, height: 64, zoom: 100, timeZone: 'UTC', now: 0, theme: 'dark' }
    const icons = () => page.evaluate(() => ({ shown: [...document.querySelectorAll('article svg')].filter(x => x.getClientRects().length).length,
      fitted: document.querySelectorAll('article [data-priority]').length }))
    await show(tight, '2x2', env, { n: 21.4, on: false })
    await page.evaluate(() => document.fonts.ready)
    assert.deepEqual(await icons(), { shown: 0, fitted: 1 }, 'the tight tile hides its optional icon')
    await show(tight, '2x2', env, { n: 21.9, on: true })
    assert.equal((await icons()).fitted, 1, 'mid-swap, fitting sees one element for the icon')
    await settled()
    assert.deepEqual(await icons(), { shown: 0, fitted: 1 }, 'the icon stays hidden after its swap')
  }
  await page.evaluate(() => window.reset())
  const env = { width: 420, height: 420, zoom: 100, timeZone: 'UTC', now: 0, theme: 'dark' }
  await show(crowd, '4x4', env, { n: 1 })
  await show(crowd, '4x4', env, { n: 2 })
  const moving = await page.evaluate(() => document.querySelectorAll('.hv3-roll-in').length)
  assert.equal(moving, 24, 'at most 24 elements animate in one tile')
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('.hv3-value')].every(v => v.textContent === '2.0')), true)
  assert.deepEqual(errors, [])
  console.log('Motion proof: full, reduced and off levels, width held, interrupted and frequent changes snap, budget of 24 holds and is released on unmount')
} finally {
  await browser.close()
}
