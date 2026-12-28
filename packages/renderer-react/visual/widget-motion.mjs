// Motion proof (doc 28, HAK-252). Changed values roll only their changed digits without shifting width, icons swap,
// text fades in; reduced motion keeps opacity only; low power snaps. The first render and settled state are plain, so
// text content and baselines never see an animation, and the per-tile budget caps how many elements move at once.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { build } from 'vite'
import { validateManifest } from '@haku/contracts/widgets'
import { column, icon, numberSetting, optional, row, snap, text, textSetting, toggleSetting, value, widget } from 'haku-sdk/widgets'
import { arc, fitList, marquee, input, modify, frame, glide, group, line, mul, scene } from 'haku-sdk/widgets'
import { chart, fit, historyInput, plot, windowTime, zeroBased } from 'haku-sdk/widgets'
import { clock as historyClock, fixtures } from '../../../apps/server/dev/widgets/history-fixtures-bridge.mjs'
import { registry as fixtureRegistry } from '../../../apps/server/dev/widgets/fixtures.mjs'

const ref = path => ({ ref: path })
const n = ref('$settings.n'), on = ref('$settings.on'), word = ref('$settings.word')
const manifest = widget('proof.motion', '1.0.0', 'Motion', [], {
  '2x2': { root: column(value(n, { digits: 1, unit: '°C', scale: 'l' }), icon('play_arrow', 'Play', 32, on), text(word, 'label'), snap(value(n, { digits: 1 }))) },
}, { n: numberSetting('N', 21.4, -100, 1000, 0.1), on: toggleSetting('On', false), word: textSetting('W', 'Cooling') })
assert.deepEqual(validateManifest(manifest), [])
// 30 values in one tile: only the budget may animate.
const grid = () => column(...Array.from({ length: 6 }, () => row(...Array.from({ length: 5 }, () => value(n, { digits: 1 })))))
const crowd = widget('proof.crowd', '1.0.0', 'Crowd', [], { '4x4': { root: grid() }, '4x2': { root: grid() } }, { n: numberSetting('N', 1, 0, 1000) })

// A tile too short for its optional icon: fitting hides the icon, and a swap must not bring it back.
const tight = widget('proof.tight', '1.0.0', 'Tight', [], {
  '2x2': { root: column(value(n, { digits: 1, scale: 'l' }), optional(icon('play_arrow', 'Play', 48, on))) },
}, { n: numberSetting('N', 21.4, -100, 1000, 0.1), on: toggleSetting('On', false) })
assert.deepEqual(validateManifest(tight), [])

const result = await build({ configFile: false, envFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry: 'packages/renderer-react/visual/widget-motion-entry.mjs', name: 'MotionProof', formats: ['iife'] } } })
const files = [result].flat().flatMap(x => x.output)
// Set MOTION_SHOTS to a folder to keep a mid-roll capture.
const out = process.env.MOTION_SHOTS
if (out) mkdirSync(out, { recursive: true })
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: 'chrome' })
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
    const value = document.querySelector('.hw-value')
    return { animations: document.getAnimations().map(a => a.animationName ?? a.id).sort(), text: value.textContent, width: value.getBoundingClientRect().width,
      rolled: [...document.querySelectorAll('.hw-roll-in')].map(x => x.textContent), extent: value.scrollHeight - value.clientHeight, roll: getComputedStyle(document.querySelector('.hw-roll-in') ?? document.body).transform }
  })
  const settled = () => page.evaluate(async () => {
    await Promise.all(document.getAnimations().map(a => { a.play(); return a.finished }))
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
    return { text: document.querySelector('.hw-value').textContent, extra: document.querySelectorAll('.hw-roll, .hw-swap-in, .hw-fade-in').length, animations: document.getAnimations().length }
  })
  const first = { n: 21.4, on: false, word: 'Cooling' }, next = { n: 21.9, on: true, word: 'Idle' }
  const expected = {
    full: ['hw-fade-in', 'hw-roll-in', 'hw-roll-out', 'hw-swap-in', 'hw-swap-out'],
    reduced: ['hw-fade-in', 'hw-fade-in', 'hw-fade-out', 'hw-roll-in', 'hw-roll-out'],
    off: [],
  }
  for (const level of ['full', 'reduced', 'off']) {
    await page.evaluate(() => window.reset())
    const env = { width: 220, height: 220, zoom: 100, timeZone: 'UTC', now: 0, theme: 'dark', reducedMotion: level === 'reduced', lowPower: level === 'off' }
    await show(manifest, '2x2', env, first)
    await page.evaluate(() => document.fonts.ready)
    const initial = await page.evaluate(() => ({ animations: document.getAnimations().length, width: document.querySelector('.hw-value').getBoundingClientRect().width,
      extent: document.querySelector('.hw-value').scrollHeight - document.querySelector('.hw-value').clientHeight, motion: document.querySelector('article').dataset.motion }))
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
      if (out) await page.screenshot({ path: `${out}/widget-motion-mid.png`, clip: { x: 0, y: 0, width: 220, height: 220 } })
    }
    if (level === 'reduced') assert.equal(mid.roll, 'none', 'reduced motion does not move')
    const end = await settled()
    assert.deepEqual(end, { text: '21.9 °C', extra: 0, animations: 0 }, `${level}: settles back to plain content`)
    // A falling value rolls down.
    if (level === 'full') {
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
    await show(manifest, '2x2', env, next)
    await page.evaluate(() => document.getAnimations().forEach(a => a.pause()))
    assert.equal(await page.evaluate(() => document.querySelectorAll('.hw-roll').length), 1)
    await page.waitForFunction(() => document.querySelectorAll('.hw-roll, .hw-swap-in, .hw-fade-in').length === 0, null, { timeout: 2500 })
  }
  // Icons and text that change again mid-animation, or within the quiet gap, snap: they would restart from the old glyph.
  {
    await page.evaluate(() => window.reset())
    const env = { width: 220, height: 220, zoom: 100, timeZone: 'UTC', now: 0, theme: 'dark' }
    const playing = () => page.evaluate(() => document.querySelectorAll('.hw-swap-in, .hw-fade-in').length)
    await show(manifest, '2x2', env, first)
    await show(manifest, '2x2', env, next)
    assert.equal(await playing(), 2, 'the first change animates')
    await show(manifest, '2x2', env, { n: 22.3, on: false, word: 'Heating' })
    assert.equal(await playing(), 0, 'a change during an animation snaps')
    await show(manifest, '2x2', env, { n: 22.4, on: true, word: 'Idle' })
    assert.equal(await playing(), 0, 'a change inside the quiet gap snaps')
    await page.waitForTimeout(1600)
    await show(manifest, '2x2', env, { n: 22.5, on: false, word: 'Cooling' })
    assert.equal(await playing(), 2, 'motion resumes after the quiet gap')
    await settled()
  }
  // Numbers flip through quick changes instead (HAK-702): each carries on from where the digits are.
  {
    await page.evaluate(() => window.reset())
    const env = { width: 220, height: 220, zoom: 100, timeZone: 'UTC', now: 0, theme: 'dark' }
    const at = (n, more = {}) => show(manifest, '2x2', { ...env, ...more }, { ...first, n })
    // Stops the roll `ms` in and reads each moving column, last digit first: every character in sight and where it is, in line heights.
    const look = ms => page.evaluate(ms => {
      for (const a of document.getAnimations()) { a.pause(); a.currentTime = ms }
      return [...document.querySelectorAll('.hw-roll')].reverse().map(column => [...column.children].map(part => ({ char: part.dataset.char ?? part.textContent,
        y: new DOMMatrix(getComputedStyle(part).transform).f / part.getBoundingClientRect().height, opacity: Number(getComputedStyle(part).opacity) }))
        .filter(part => part.opacity > 0.001).sort((a, b) => a.y - b.y))
    }, ms)
    const near = (a, b, what) => assert.ok(a.length === b.length && a.every((part, i) => part.char === b[i].char && Math.abs(part.y - b[i].y) < 0.02 && Math.abs(part.opacity - b[i].opacity) < 0.02), `${what}: ${JSON.stringify([a, b])}`)
    const width = () => page.evaluate(() => document.querySelector('.hw-value').getBoundingClientRect().width)
    await at(21)
    await page.evaluate(() => document.fonts.ready)
    const still = await width()
    await at(21.5)
    const [before] = await look(30)
    assert.deepEqual(before.map(part => part.char), ['0', '5'], 'the old digit leaves upwards as the new one arrives')
    await at(22)
    const [tenths, units] = await look(0)
    near(tenths, before, 'a second change starts from where the digit was')
    assert.deepEqual(units.map(part => part.char), ['1'], 'a digit that has just begun to change starts at rest')
    const passing = await look(25)
    assert.ok(passing[0].some(part => part.char === '5'), 'and passes the value between')
    assert.equal(await width(), still, 'the width holds while digits flip')
    assert.equal(await page.evaluate(() => document.querySelector('.hw-value').textContent), '22.0 °C')
    // Back the other way mid-roll: the digits turn round from where they are.
    const turning = await look(40)
    await at(21.5)
    near((await look(0))[0], turning[0], 'a change the other way turns round in place')
    assert.deepEqual(await settled(), { text: '21.5 °C', extra: 0, animations: 0 })
    // Changes far faster than a roll never leave a digit blank, and settle on the last value.
    const blank = await page.evaluate(async ({ manifest, env, first }) => {
      let blank = 0, seen = 0, done = false
      const watch = () => {
        for (const column of document.querySelectorAll('.hw-roll')) {
          seen++
          if ([...column.children].reduce((sum, part) => sum + Number(getComputedStyle(part).opacity), 0) < 0.97) blank++
        }
        if (!done) requestAnimationFrame(watch)
      }
      requestAnimationFrame(watch)
      for (let i = 1; i <= 30; i++) { window.show({ manifest, footprint: '2x2', env, settings: { ...first, n: 21.5 + i * 0.5 } }); await new Promise(r => setTimeout(r, 40)) }
      done = true
      return { blank, seen }
    }, { manifest, env, first })
    assert.ok(blank.seen > 20 && blank.blank === 0, `every rolling digit stays in sight: ${JSON.stringify(blank)}`)
    assert.deepEqual(await settled(), { text: '36.5 °C', extra: 0, animations: 0 })
    // Reduced motion doesn't move, so a change on the heels of another snaps there.
    await page.waitForTimeout(1600)
    await at(37, { reducedMotion: true })
    assert.equal(await page.evaluate(() => document.querySelectorAll('.hw-roll').length), 2)
    await at(37.5, { reducedMotion: true })
    assert.equal(await page.evaluate(() => document.querySelectorAll('.hw-roll').length), 0, 'reduced motion snaps a quick change')
  }
  // Nodes removed mid-roll give their budget slots back: the tile animates fully again afterwards.
  {
    await page.evaluate(() => window.reset())
    const env = { width: 420, height: 420, zoom: 100, timeZone: 'UTC', now: 0, theme: 'dark' }
    await show(crowd, '4x4', env, { n: 1 })
    await show(crowd, '4x4', env, { n: 2 })
    assert.equal(await page.evaluate(() => document.querySelectorAll('.hw-roll-in').length), 24)
    await show(crowd, '4x2', env, { n: 2 })
    await show(crowd, '4x2', env, { n: 3 })
    assert.equal(await page.evaluate(() => document.querySelectorAll('.hw-roll-in').length), 24, 'unmounted nodes released their slots')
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
  const moving = await page.evaluate(() => document.querySelectorAll('.hw-roll-in').length)
  assert.equal(moving, 24, 'at most 24 elements animate in one tile')
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('.hw-value')].every(v => v.textContent === '2.0')), true)
  // Scene glides (HAK-253): a gliding mark eases the numbers it reads and retargets from where it is; still marks snap.
  // A tile's glides share one frame request.
  {
    const s = ref('$settings.n')
    const face = widget('proof.glide', '1.0.0', 'Glide', [], {
      '2x2': { padding: 0, root: scene([100, 100], [
        glide(line(0, 50, s, 50, 2, 'accent')),
        glide(arc([50, 50], 30, 0, mul(s, 3.6), 'primary', 4)),
        group([line(50, 50, 50, 10, 2, 'primary')], { transition: 'move', rotate: [mul(s, 3.6), 50, 50] }),
        line(0, 90, s, 90, 2, 'primary'),
      ], { equivalent: 'Glide' }) },
    }, { n: numberSetting('N', 10, 0, 100) })
    assert.deepEqual(validateManifest(face), [])
    const x2 = () => page.evaluate(() => [...document.querySelectorAll('line')].map(l => Number(l.getAttribute('x2'))))
    for (const level of ['full', 'reduced', 'off']) {
      await page.evaluate(() => window.reset())
      const env = { width: 220, height: 220, zoom: 100, timeZone: 'UTC', now: 0, theme: 'dark', reducedMotion: level === 'reduced', lowPower: level === 'off' }
      await show(face, '2x2', env, { n: 10 })
      assert.deepEqual((await x2())[0], 10, `${level}: the first render draws the reported value`)
      await show(face, '2x2', env, { n: 90 })
      if (level === 'reduced') {
        // Nothing moves: the old drawing fades into the new one, then only the new one is left (HAK-735).
        const fading = await page.evaluate(() => [...document.querySelectorAll('.hw-mark-fade')].map(mark => [...mark.children].map(drawing => [drawing.querySelector('line')?.getAttribute('x2'), getComputedStyle(drawing).animationName])))
        assert.deepEqual(fading[0], [['10', 'hw-fade-out'], ['90', 'hw-fade-in']], 'reduced: the old drawing fades into the new one')
        await page.waitForTimeout(450)
        assert.equal(await page.locator('.hw-mark-fade').count(), 0, 'reduced: the old drawing goes')
        assert.deepEqual((await x2())[0], 90, 'reduced: the mark lands on the reported value')
        continue
      }
      const [start, , still] = await x2()
      assert.equal(still, 90, `${level}: a mark without move snaps`)
      if (level !== 'full') { assert.equal(start, 90, `${level}: no glide`); continue }
      assert.equal(start, 10, 'the change starts from where the mark was')
      await page.waitForTimeout(120)
      const [mid] = await x2()
      assert.ok(mid > 10 && mid < 90, `mid-glide x2 ${mid} lies between the values`)
      // Retarget mid-glide: the next target starts from the current position, not from either reported value.
      await show(face, '2x2', env, { n: 40 })
      const [retarget] = await x2()
      assert.ok(Math.abs(retarget - mid) < 25 && retarget !== 40 && retarget !== 90, `retargets from ${mid}, drew ${retarget}`)
      await page.waitForTimeout(450)
      const [end] = await x2()
      assert.equal(end, 40, 'lands on the reported value')
      // The hand group lands on rotate(144°): its matrix starts cos(144°), sin(144°).
      const turned = await page.evaluate(() => [...document.querySelectorAll('g[transform]')].map(g => g.getAttribute('transform')))
      assert.ok(turned.some(t => /^matrix\(-0\.809\d* 0\.587/.test(t)), `the hand lands at 144°: ${turned}`)
      // A mark that has just landed glides again: live marks follow every report (HAK-702).
      await show(face, '2x2', env, { n: 70 })
      const again = (await x2())[0]
      assert.ok(again >= 40 && again < 65, `a change right after the last one glides from 40: ${again}`)
      await page.waitForTimeout(400)
      // All of a tile's glides share one frame request: count requests per frame while three marks glide.
      await page.evaluate(() => {
        const raf = window.requestAnimationFrame
        window.__frames = []
        window.requestAnimationFrame = callback => { window.__frames.push(document.timeline.currentTime); return raf(callback) }
      })
      await show(face, '2x2', env, { n: 20 })
      const glideStart = (await x2())[0]
      assert.ok(glideStart > 65 && glideStart <= 70, `the next change glides from 70: ${glideStart}`)
      await page.waitForTimeout(400)
      const requests = await page.evaluate(() => { const f = window.__frames; window.requestAnimationFrame = Object.getPrototypeOf(window).requestAnimationFrame ?? window.requestAnimationFrame; return f })
      const perFrame = requests.length / new Set(requests).size
      assert.ok(requests.length > 5 && perFrame <= 1.2, `three gliding marks request ${perFrame.toFixed(2)} frames per frame (${requests.length} requests)`)
      assert.equal((await x2())[0], 20)
      assert.equal(await page.evaluate(() => document.querySelector('article').dataset.motion), 'full')
    }
  }
  // Chart motion (HAK-254): the current bar grows from its baseline, a changed line's old path fades out beneath it
  // without morphing, the legend text fades, and `reveal` sweeps the line in once on first appearance, never on a data update.
  {
    const meter = historyInput('meter', 'history.delta.v1', { window: '24h', resolution: 'hour', maxItems: 26 })
    const indoor = historyInput('indoor', 'history.sample.v1', { window: '6h', resolution: 'raw', maxItems: 72 })
    const energy = widget('proof.energy', '1.0.0', 'Energy', [meter], { '4x2': chart({ sources: { e: meter.series }, scales: { x: windowTime(), y: zeroBased('kWh') }, summary: 'sum' },
      plot.bar('e', { x: 'start', x2: 'end', y: 'delta', baseline: 0, paint: 'accent', emphasis: 'current' })) })
    const temperature = widget('proof.temperature', '1.0.0', 'Temperature', [indoor], { '4x2': { ...chart({ sources: { indoor: indoor.series }, scales: { x: windowTime(), y: fit('°C') },
      legend: 'latest', summary: 'extrema' }, plot.line('indoor', 'at', 'value', { paint: 'accent', gaps: 'break' })), reveal: true } })
    assert.deepEqual(validateManifest(energy, fixtureRegistry), [])
    assert.deepEqual(validateManifest(temperature, fixtureRegistry), [])
    const byId = Object.fromEntries(fixtures.map(f => [f.id, f]))
    const withLast = (fixture, list, change) => ({ ...fixture, report: { ...fixture.report, [list]: [...fixture.report[list].slice(0, -1), change(fixture.report[list].at(-1))] } })
    const envAt = level => ({ width: 420, height: 210, zoom: 100, timeZone: 'Asia/Singapore', locale: 'en-GB', now: Date.parse(historyClock), theme: 'dark',
      reducedMotion: level === 'reduced', lowPower: level === 'off' })
    const draw = (manifest, level, resources) => show2(manifest, envAt(level), resources)
    const show2 = (m, env, resources) => page.evaluate(d => window.show(d), { manifest: m, footprint: '4x2', env, settings: {}, resources, registry: fixtureRegistry })
    const classes = () => page.evaluate(() => ({ grow: [...document.querySelectorAll('.hw-chart-grow')].map(r => getComputedStyle(r).getPropertyValue('--hw-grow-from').trim()),
      ghosts: document.querySelectorAll('[data-ghost]').length, faded: [...document.querySelectorAll('path[data-kind="path"]:not([data-ghost])')].filter(p => getComputedStyle(p).animationName.includes('fade')).length, sweeps: document.querySelectorAll('.hw-chart-sweep').length, swept: document.querySelectorAll('g[clip-path*="-sweep"] > path').length,
      bars: [...document.querySelectorAll('rect[data-ghost]')].map(r => [Math.round(r.getBBox().height), r.getAttribute('class')]),
      appear: document.querySelectorAll('.hw-chart-appear').length, legend: document.querySelectorAll('.hw-chart-legend.hw-fade-in').length,
      animations: document.getAnimations().map(a => a.animationName).sort() }))
    const meterOf = delta => ({ meter: { ...withLast(byId['energy-history'], 'buckets', b => ({ ...b, delta })), id: 'meter' } })
    const indoorOf = value => ({ indoor: { ...withLast(byId['indoor-history'], 'samples', s => ({ ...s, value })), id: 'indoor' } })
    const quiet = () => page.waitForTimeout(1600)
    for (const level of ['full', 'reduced', 'off']) {
      await page.evaluate(() => window.reset())
      await draw(energy, level, meterOf(0.05))
      await page.waitForTimeout(100)
      assert.deepEqual((await classes()).animations, [], `${level}: a chart without reveal appears still`)
      await quiet()
      await draw(energy, level, meterOf(0.4))
      const bars = await classes()
      if (level === 'full') assert.deepEqual(bars.grow.map(v => Number(v).toFixed(3)), ['0.125'], 'only the changed current bar grows, from 0.05/0.4 of its height')
      else if (level === 'reduced') {
        assert.deepEqual([bars.grow.length, bars.appear], [0, 1], 'reduced motion fades the grown bar in instead')
        // The old height holds beneath, so the part of the bar that was already there never dims.
        assert.equal(bars.bars.length, 1, 'the old bar stays beneath the one fading in')
        assert.equal(bars.bars[0][1], 'hw-chart-hold')
      }
      else assert.deepEqual(bars.animations, [], 'low power snaps')
      await page.waitForTimeout(450)
      assert.equal(await page.evaluate(() => document.querySelectorAll('.hw-chart-grow, .hw-chart-appear, [data-ghost]').length), 0, `${level}: settles`)
      if (level === 'reduced') {
        const grown = await page.evaluate(() => Math.round(document.querySelector('rect[data-current]').getBBox().height))
        await quiet()
        await draw(energy, level, meterOf(0.1))
        const shrunk = await classes()
        // A shrunk bar stays solid at its new height; only the part that went away fades out.
        assert.deepEqual([shrunk.appear, shrunk.bars.length, shrunk.bars[0]?.[1], shrunk.bars[0]?.[0]], [0, 1, 'hw-chart-out', grown], 'reduced motion fades the old height out beneath a shrunk bar')
        await page.waitForTimeout(450)
        assert.equal(await page.evaluate(() => document.querySelectorAll('[data-ghost]').length), 0, 'the old height is gone once faded')
      }

      await page.evaluate(() => window.reset())
      await draw(temperature, level, indoorOf(22.8))
      // The chart draws once its box is measured, a frame or two after mounting.
      await page.waitForTimeout(100)
      const first = await classes()
      if (out && level === 'full') {
        await page.evaluate(() => document.getAnimations().forEach(a => { a.pause(); a.currentTime = 70 }))
        await page.screenshot({ path: `${out}/widget-chart-reveal-mid.png`, clip: { x: 0, y: 0, width: 420, height: 210 } })
        await page.evaluate(() => document.getAnimations().forEach(a => a.play()))
      }
      // The fixture has an outage, so the line is two segments; one sweep clips both, so they reach each moment together.
      if (level === 'full') {
        assert.deepEqual([first.sweeps, first.swept, first.appear], [1, 2, 0], 'reveal sweeps the line in on first appearance')
        const mid = await page.evaluate(() => {
          const a = document.getAnimations().find(a => a.animationName === 'hw-chart-sweep')
          a.pause(); a.currentTime = 300
          const rect = document.querySelector('.hw-chart-sweep'), plot = rect.getBBox().width
          const shown = new DOMMatrix(getComputedStyle(rect).transform).a
          a.play()
          return { shown, duration: a.effect.getComputedTiming().duration, plot }
        })
        assert.equal(mid.duration, 600, 'the reveal takes 600ms')
        assert.ok(mid.shown > 0.35 && mid.shown < 0.65, `halfway through, ease-in-out has swept about half the plot: ${mid.shown}`)
      }
      else if (level === 'reduced') assert.deepEqual([first.sweeps, first.appear], [0, 2], 'reduced motion reveals with a fade')
      else assert.deepEqual(first.animations, [], 'low power shows the line at once')
      await page.waitForTimeout(800)
      assert.equal(await page.evaluate(() => document.querySelectorAll('.hw-chart-sweep, .hw-chart-appear').length), 0)
      await quiet()
      await draw(temperature, level, indoorOf(23.6))
      const update = await classes()
      assert.equal(update.sweeps, 0, `${level}: a data update never replays the reveal`)
      if (level === 'off') assert.deepEqual(update.animations, [])
      else {
        assert.deepEqual([update.ghosts, update.faded], [1, 0], `${level}: the old line fades out under the new one, which is never faded`)
        assert.equal(update.legend, 1, `${level}: the legend value fades in`)
      }
      await page.waitForTimeout(450)
      assert.equal(await page.evaluate(() => document.querySelectorAll('[data-ghost], .hw-chart-rescale').length), 0, `${level}: the ghost goes`)
      // An update right after another snaps.
      await draw(temperature, level, indoorOf(23.9))
      assert.equal((await classes()).ghosts, 0, `${level}: a change inside the quiet gap snaps`)
    }
    // On a page beside the current one, the line waits unseen and sweeps in once the page comes on screen.
    for (const level of ['full', 'reduced']) {
      await page.evaluate(() => { window.reset(); document.getElementById('root').style.transform = 'translateX(2000px)' })
      await draw(temperature, level, indoorOf(22.8))
      await page.waitForTimeout(900)
      const lines = () => page.evaluate(() => [...document.querySelectorAll('path[data-kind="path"]')].map(p => getComputedStyle(p).visibility))
      assert.deepEqual([(await classes()).animations, await lines()], [[], ['hidden', 'hidden']], `${level}: off screen, the line is held back`)
      await page.evaluate(() => { document.getElementById('root').style.transform = '' })
      await page.waitForTimeout(100)
      const came = await classes()
      assert.deepEqual([came.sweeps, came.appear, await lines()], [level === 'full' ? 1 : 0, level === 'full' ? 0 : 2, ['visible', 'visible']], `${level}: on screen, it draws in`)
      await page.waitForTimeout(800)
      await page.evaluate(() => { document.getElementById('root').style.transform = 'translateX(2000px)' })
      await page.waitForTimeout(100)
      await page.evaluate(() => { document.getElementById('root').style.transform = '' })
      await page.waitForTimeout(100)
      assert.deepEqual([(await classes()).animations, await lines()], [[], ['visible', 'visible']], `${level}: coming back does not replay it`)
    }
    // A reading that rescales a fitted axis moves the line rather than drawing it twice: at the start the new path sits
    // on the old one (its readings in the old scale), both move together, and only the old tail fades. The new path is
    // never faded, so the line does not dim. Reduced motion does not move it.
    const line = () => page.evaluate(() => {
      const at = (el, length) => { const p = el.getPointAtLength(length), m = el.getScreenCTM(); return [p.x * m.a + p.y * m.c + m.e, p.x * m.b + p.y * m.d + m.f] }
      const fresh = document.querySelector('path[data-kind="path"]:not([data-ghost])'), ghost = document.querySelector('path[data-ghost]')
      return { domain: document.querySelector('svg[data-chart]').dataset.domain, opacity: Number(getComputedStyle(fresh).opacity),
        fresh: at(fresh, 0), ghost: ghost && at(ghost, 0), ghostOpacity: ghost && Number(getComputedStyle(ghost).opacity) }
    })
    const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.75
    for (const level of ['full', 'reduced']) {
      await page.evaluate(() => window.reset())
      await draw(temperature, level, indoorOf(22.8))
      await page.waitForTimeout(800)
      await quiet()
      const before = await line()
      await draw(temperature, level, indoorOf(26.5))
      await page.evaluate(() => document.getAnimations().forEach(a => { a.pause(); a.currentTime = 0 }))
      const start = await line()
      assert.notEqual(start.domain, before.domain, 'the new reading rescales the fitted axis')
      assert.equal(start.opacity, 1, `${level}: the new line is never faded`)
      assert.ok(start.ghost, `${level}: the old line stays under the new one while it goes`)
      if (level === 'full') {
        assert.ok(near(start.fresh, before.fresh), `full: the new line starts on the old one: ${start.fresh} vs ${before.fresh}`)
        await page.evaluate(() => document.getAnimations().forEach(a => { a.currentTime = 140 }))
        const mid = await line()
        assert.ok(near(mid.fresh, mid.ghost), `full: old and new move together: ${mid.fresh} vs ${mid.ghost}`)
        assert.ok(!near(mid.fresh, before.fresh), 'full: mid-move the line has left its old place')
      } else {
        assert.ok(!near(start.fresh, before.fresh), 'reduced: the line is drawn in its new place at once')
      }
      await page.evaluate(() => Promise.all(document.getAnimations().map(a => { a.play(); return a.finished })))
      await page.waitForTimeout(450)
      const end = await line()
      assert.equal(end.ghost, null, `${level}: the old line is gone`)
    }
  }
  // A still preview (HAK-700) shows the new number at once and lands one already flipping, and its scenes don't glide.
  {
    const env = { width: 220, height: 220, zoom: 100, timeZone: 'UTC', now: 0, theme: 'dark' }
    const draw = (manifest, settings, still) => page.evaluate(d => window.show(d), { manifest, footprint: '2x2', env, settings, still })
    const rolls = () => page.evaluate(() => document.querySelectorAll('.hw-roll').length)
    await page.evaluate(() => window.reset())
    await draw(manifest, first, true)
    await draw(manifest, { ...first, n: 21.9 }, true)
    assert.equal(await rolls(), 0, 'digits stand still in a still preview')
    await draw(manifest, { ...first, n: 22.9 }, false)
    assert.ok(await rolls() > 0, 'and flip once it moves again')
    await draw(manifest, { ...first, n: 22.9 }, true)
    assert.equal(await rolls(), 0, 'a number still flipping lands when the preview goes still')
    const mark = widget('proof.stillglide', '1.0.0', 'Glide', [], { '2x2': { padding: 0, root: scene([100, 100], [glide(line(0, 50, n, 50, 2, 'accent'))], { equivalent: 'Glide' }) } }, { n: numberSetting('N', 10, 0, 100) })
    const x2 = () => page.evaluate(() => Number(document.querySelector('line').getAttribute('x2')))
    await page.evaluate(() => window.reset())
    await draw(mark, { n: 10 }, true)
    await draw(mark, { n: 90 }, true)
    assert.equal(await x2(), 90, 'a mark lands at once in a still preview')
  }
  // A list that scrolls on a display keeps its long titles still (HAK-347), and its digits still flip and its busy icons still turn.
  {
    const registry = { 'proof.rows.v1': { report: { type: 'object', required: ['items'], properties: { items: { type: 'array', maxItems: 20, items: { type: 'object', required: ['id', 'name', 'n'],
      properties: { id: { type: 'string', maxLength: 8 }, name: { type: 'string', maxLength: 200 }, n: { type: 'number' } } } } } } } }
    const rows = input('rows', 'proof.rows.v1')
    const list = widget('proof.list', '1.0.0', 'List', [rows], { '2x2': { root: fitList(rows.field('items'), { limit: 20, key: item => item.id, overflow: 'scroll',
      row: item => modify(row(marquee(text(item.name, 'body')), value(item.n, { digits: 0 }), { type: 'icon', name: 'progress_activity', size: 14, spin: true }), frame({ width: 'fill', height: 40 })) }) } })
    assert.deepEqual(validateManifest(list, registry), [])
    const env = { width: 220, height: 220, zoom: 100, timeZone: 'UTC', now: 0, theme: 'dark', active: true }
    const draw = (n, still) => page.evaluate(d => window.show(d), { manifest: list, footprint: '2x2', env, settings: {}, still, registry,
      resources: { rows: { id: 'rows', label: 'Rows', capability: 'proof.rows.v1', availability: 'ready', complete: true, report: { items: Array.from({ length: 12 }, (_, i) => ({ id: `${i}`, name: 'A title far too long for the row it is in '.repeat(3), n: n + i })) } } } })
    const look = () => page.evaluate(() => ({ scroll: document.querySelector('.hw-list').dataset.scroll, rolls: document.querySelectorAll('.hw-roll').length > 0,
      turns: document.getAnimations().some(a => a.playState === 'running' && a.effect.target.closest?.('.hw-spin')), titles: document.getAnimations().filter(a => a.effect.target.closest?.('.hw-marquee')).length }))
    await page.evaluate(() => window.reset())
    await draw(10, false)
    await page.waitForTimeout(600)
    await draw(50, false)
    await page.waitForFunction(() => document.querySelector('.hw-list .hw-roll'), null, { timeout: 5000 })
    assert.deepEqual(await look(), { scroll: 'moving', rolls: true, turns: true, titles: 0 }, 'a scrolling list on a display')
    await draw(50, true)
    await draw(80, true)
    await page.waitForFunction(() => document.querySelector('.hw-list .hw-value').textContent === '80', null, { timeout: 15000 })
    assert.deepEqual(await look(), { scroll: 'held', rolls: false, turns: false, titles: 0 }, 'the same list in a still preview')
  }
  assert.deepEqual(errors, [])
  console.log('Motion proof: full, reduced and off levels, width held, numbers flip through quick changes, interrupted icons and text snap, budget of 24 holds and is released on unmount')
} finally {
  await browser.close()
}
