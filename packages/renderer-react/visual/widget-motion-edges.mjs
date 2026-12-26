// Motion and clock edge cases (doc 07, doc 28 step 7, HAK-256), on a faked page clock: midnight, a time zone change, sleep
// and wake, stale playback and switching low power during a transition. Tiles mount through the display's shared
// document clocks (widget-motion-edges-entry.mjs), so the clock code under test is the one a display runs.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { build } from 'vite'
import { validateManifest } from '@haku/contracts/widgets'
import { column, glide, icon, line, numberSetting, scene, text, textSetting, toggleSetting, value, widget } from 'haku-sdk/widgets'
import { deriveSweepAngles } from '../src/widgets/scene-time.ts'
import watchFace from '../../../examples/widgets/watch-face.ts'
import bigDate from '../../../examples/widgets/big-date.ts'
import media from '../../../examples/widgets/media.ts'

const ref = path => ({ ref: path })
const n = ref('$settings.n'), on = ref('$settings.on'), word = ref('$settings.word')
// One tile with every kind of catalogue change: a rolling value, a swapping icon, fading text and a gliding mark.
const proof = widget('proof.edges', '1.0.0', 'Edges', [], {
  '2x2': { root: column(value(n, { digits: 1, unit: '°C', scale: 'l' }), icon('play_arrow', 'Play', 32, on), text(word, 'label'),
    scene([100, 20], [glide(line(0, 10, n, 10, 2, 'accent'))], { equivalent: 'Bar' })) },
}, { n: numberSetting('N', 21.4, -100, 1000, 0.1), on: toggleSetting('On', false), word: textSetting('W', 'Cooling') })
assert.deepEqual(validateManifest(proof), [])

const result = await build({ configFile: false, envFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry: 'packages/renderer-react/visual/widget-motion-edges-entry.mjs', name: 'MotionEdges', formats: ['iife'] } } })
const files = [result].flat().flatMap(x => x.output)
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: 'chrome' })

/** A fresh page whose clock starts at `time` and runs on its own until a test moves it. */
async function open(time) {
  const page = await browser.newPage({ viewport: { width: 900, height: 600 }, deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.clock.install({ time: Date.parse(time) })
  await page.setContent('<!doctype html><body style="margin:0;background:#101113;color:#f6f6f8"><div id="root"></div>')
  await page.addStyleTag({ content: files.find(x => x.fileName.endsWith('.css')).source })
  await page.addScriptTag({ content: files.find(x => x.type === 'chunk').code })
  return { page, errors }
}
const mount = (page, tiles) => page.evaluate(list => window.mount(list), tiles)
const host = (page, change) => page.evaluate(c => window.host(c), change)
const update = (page, id, change) => page.evaluate(([i, c]) => window.update(i, c), [id, change])
/** Run the page clock to just after `time`, so the hands were phased by the display's render at that minute boundary. */
const runUntil = async (page, time) => page.clock.runFor(Date.parse(time) + 100 - await page.evaluate(() => Date.now()))
const renders = page => page.evaluate(() => ({ ...window.renders }))
/** A tile's text once its changes have settled: a rolling date draws both digits for a moment. */
const tileText = async (page, id) => {
  await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.effect.getComputedTiming().iterations !== Infinity).map(a => a.finished)))
  return page.evaluate(i => document.querySelector(`[data-tile="${i}"]`).innerText.replace(/\s+/g, ' ').trim(), id)
}
/** Each sweeping hand's drawn angle, from its running animation, beside the page's wall clock. */
const hands = page => page.evaluate(() => ({ now: Date.now(), drawn: Object.fromEntries([...document.querySelectorAll('.hw-sweep')].map(g => {
  const timing = g.getAnimations()[0]?.effect.getComputedTiming()
  return [g.dataset.sweep, timing ? ((timing.localTime - timing.delay) / timing.duration * 360) % 360 : null]
})) }))
const apart = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180)
/** Every drawn hand sits within `tolerance` degrees of its angle on the wall clock in `zone`. */
async function onTime(page, zone, label, tolerance = 2) {
  const { now, drawn } = await hands(page)
  const wall = deriveSweepAngles(now, zone)
  assert.ok(Object.keys(drawn).length > 0, `${label}: hands are sweeping`)
  for (const [unit, angle] of Object.entries(drawn)) {
    assert.ok(angle !== null && apart(angle, wall[unit]) <= tolerance, `${label}: the ${unit} hand draws ${angle?.toFixed(2)}°, the wall clock says ${wall[unit].toFixed(2)}°`)
  }
}
/** Hide or show the page as a display going to sleep and waking does. */
const visibility = (page, state) => page.evaluate(s => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s })
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => s === 'hidden' })
  document.dispatchEvent(new Event('visibilitychange'))
}, state)

const watch = { id: 'watch', manifest: watchFace, footprint: '4x4', width: 320, height: 320, settings: { seconds: true } }
const date = { id: 'date', manifest: bigDate, footprint: '2x2', width: 164, height: 164 }
const all = { play: true, pause: true, next: true, previous: true, seek: true }
const player = (report, availability = 'ready', asOf) => ({ player: { id: 'm', label: 'Kitchen speaker', capability: 'media.playback.v1', availability, complete: true,
  ...(asOf ? { asOf } : {}), actions: ['play', 'pause', 'next', 'previous', 'seek'],
  report: { state: 'playing', isOn: true, title: 'Night Drive', artist: 'Analog Coast', artwork: null, duration: 248, shuffle: false, repeat: 'off',
    repeatModes: ['off', 'all', 'one'], supports: all, ...report } } })
const position = page => page.evaluate(() => document.querySelector('[data-tile="media"] [aria-label="Playback position"]').getAttribute('aria-valuetext'))

try {
  // Midnight: the date turns over at the household's midnight, and a clock face does no work between minutes.
  {
    const { page, errors } = await open('2026-12-19T15:59:50Z') // 23:59:50 in Singapore
    await mount(page, [watch, date])
    await page.clock.runFor(100)
    assert.equal(await tileText(page, 'date'), 'Sat Dec 19')
    await onTime(page, 'Asia/Singapore', 'before midnight')
    // The page clock jumps where a display's runs, but CSS sweeps keep real time; so each jump below lands just after a
    // minute boundary, where the display renders and phases the hands, and hands are checked there.
    const before = await renders(page)
    await runUntil(page, '2026-12-19T16:00:00Z')
    await onTime(page, 'Asia/Singapore', 'after midnight')
    assert.equal(await tileText(page, 'date'), 'Sun Dec 20', 'the date turns over at midnight')
    const midnight = await renders(page)
    assert.ok(midnight.watch - before.watch <= 2, `the watch rendered ${midnight.watch - before.watch} times across midnight`)
    // The seconds sweep runs on the compositor: a second-hand face renders once a minute, not once a second.
    await runUntil(page, '2026-12-19T16:00:55Z')
    assert.equal((await renders(page)).watch, midnight.watch, 'no renders between minutes')
    await runUntil(page, '2026-12-19T16:02:00Z')
    const later = await renders(page)
    assert.ok(later.watch - midnight.watch <= 2, `two minutes cost the watch ${later.watch - midnight.watch} renders`)
    await onTime(page, 'Asia/Singapore', 'two minutes on')
    // A hand stays on the wall clock through renders that only move its phase (a hand used to gain the time since mount).
    await page.waitForTimeout(1500)
    await update(page, 'watch', { settings: { seconds: true, numerals: 12 } })
    await onTime(page, 'Asia/Singapore', 'a render 1.5 s after the last')
    assert.deepEqual(errors, [])
    await page.close()
  }

  // A time zone change: hands and dates follow the new zone at once, and the next date change comes at its midnight.
  {
    const { page, errors } = await open('2026-12-19T23:00:00Z') // 07:00 Sunday in Singapore, 23:00 Saturday in London
    await mount(page, [watch, date])
    await page.clock.runFor(100)
    assert.equal(await tileText(page, 'date'), 'Sun Dec 20')
    await onTime(page, 'Asia/Singapore', 'in Singapore')
    await host(page, { timeZone: 'Europe/London' })
    await page.clock.runFor(100)
    assert.equal(await tileText(page, 'date'), 'Sat Dec 19', 'the date follows the new zone')
    await onTime(page, 'Europe/London', 'in London')
    await runUntil(page, '2026-12-19T23:30:00Z')
    assert.equal(await tileText(page, 'date'), 'Sat Dec 19', "Singapore's midnight is long past, London's hasn't come")
    await runUntil(page, '2026-12-20T00:00:00Z')
    assert.equal(await tileText(page, 'date'), 'Sun Dec 20', "the date turns over at London's midnight")
    await onTime(page, 'Europe/London', 'after London midnight')
    assert.deepEqual(errors, [])
    await page.close()
  }

  // Sleep and wake: nothing runs while hidden, and waking redraws from the wall clock, with no drift and no catching up.
  {
    const start = '2026-12-19T02:09:30Z'
    const { page, errors } = await open(start)
    await mount(page, [watch, date, { id: 'media', manifest: media, footprint: '3x3', width: 240, height: 240,
      settings: { label: 'Kitchen speaker' }, resources: player({ position: 100, positionAt: start }) }])
    await page.clock.runFor(100)
    assert.equal(await position(page), '1:40 elapsed, 2:28 remaining')
    await visibility(page, 'hidden')
    const asleep = await renders(page)
    // 95 seconds asleep; fastForward fires each due timer at most once, as a machine waking from sleep does.
    await page.clock.fastForward(95_000)
    assert.ok((await renders(page)).watch - asleep.watch <= 1, 'a hidden clock does not tick')
    await visibility(page, 'visible')
    await page.clock.runFor(50)
    await onTime(page, 'Asia/Singapore', 'after a short sleep')
    // The position counts on each second; the next count reads the wall clock.
    await page.clock.runFor(1100)
    assert.equal(await position(page), '3:16 elapsed, 0:52 remaining', 'playback position counts the time asleep')
    // A night asleep: the date moves on, the hands land on the wall clock, and the track stops at its end.
    await visibility(page, 'hidden')
    await page.clock.fastForward(20 * 3600_000)
    await visibility(page, 'visible')
    await page.clock.runFor(50)
    assert.equal(await tileText(page, 'date'), 'Sun Dec 20')
    await onTime(page, 'Asia/Singapore', 'after a night asleep')
    await page.clock.runFor(1100)
    assert.equal(await position(page), '4:08 elapsed, 0:00 remaining', 'a track never plays past its end')
    assert.deepEqual(errors, [])
    await page.close()
  }

  // Stale playback: while the player's report is stale, the position holds where it was last known instead of
  // counting on, and a fresh report puts it back on the player's own position.
  {
    const start = '2026-12-19T02:09:30Z'
    const { page, errors } = await open(start)
    const tile = { id: 'media', manifest: media, footprint: '3x3', width: 240, height: 240, settings: { label: 'Kitchen speaker' } }
    await mount(page, [{ ...tile, resources: player({ position: 100, positionAt: start }) }])
    await runUntil(page, '2026-12-19T02:09:41Z')
    assert.match(await position(page), /^1:5[01] elapsed/, 'a playing track counts on')
    // The connection drops 10 seconds in: the last report was confirmed at 02:09:40.
    await update(page, 'media', { resources: player({ position: 100, positionAt: start }, 'stale', '2026-12-19T02:09:40Z') })
    await runUntil(page, '2026-12-19T02:10:10Z')
    assert.equal(await position(page), '1:50 elapsed, 2:18 remaining', 'a stale player does not count on')
    await update(page, 'media', { resources: player({ position: 140, positionAt: '2026-12-19T02:10:10Z' }) })
    await runUntil(page, '2026-12-19T02:10:13Z')
    // The count ticks once a second, so it reads 2:22 or 2:23 depending on where the ticks fall.
    assert.match(await position(page), /^2:2[23] elapsed/, 'a fresh report counts from its own position')
    assert.deepEqual(errors, [])
    await page.close()
  }

  // Low power during a transition: every running change snaps to its end state at once, nothing is left half drawn,
  // and the tile's motion budget is whole again when motion comes back.
  {
    const { page, errors } = await open('2026-12-19T02:09:30Z')
    const tile = { id: 'proof', manifest: proof, footprint: '2x2', width: 220, height: 220 }
    await mount(page, [{ ...tile, settings: { n: 10, on: false, word: 'Cooling' } }])
    await page.evaluate(() => document.fonts.ready)
    await page.clock.runFor(2000)
    const state = () => page.evaluate(() => {
      const article = document.querySelector('[data-tile="proof"] article')
      return { motion: article.dataset.motion, text: article.querySelector('.hw-value').textContent,
        running: document.getAnimations().filter(a => a.playState === 'running').map(a => a.animationName ?? a.id).sort(),
        leftovers: [...article.querySelectorAll('.hw-roll-out, .hw-swap-out')].filter(x => Number(getComputedStyle(x).opacity) > 0.01).length,
        bar: Number(article.querySelector('line').getAttribute('x2')) }
    })
    await update(page, 'proof', { settings: { n: 90, on: true, word: 'Idle' } })
    await page.clock.runFor(60)
    const mid = await state()
    assert.ok(mid.running.length >= 4, `the change is animating: ${mid.running}`)
    assert.ok(mid.bar > 10 && mid.bar < 90, `the bar is mid-glide: ${mid.bar}`)
    await host(page, { lowPower: true })
    await page.clock.runFor(20)
    const snapped = await state()
    assert.equal(snapped.motion, 'off')
    assert.deepEqual(snapped.running, [], 'low power ends every running animation')
    assert.equal(snapped.leftovers, 0, 'no outgoing digit or icon is left on screen')
    assert.equal(snapped.text, '90.0 °C')
    assert.equal(snapped.bar, 90, 'a gliding mark lands on its value')
    // A change under low power is instant.
    await page.clock.runFor(2000)
    await update(page, 'proof', { settings: { n: 50, on: false, word: 'Cooling' } })
    await page.clock.runFor(20)
    assert.deepEqual((await state()).running, [], 'low power changes are instant')
    // Motion back on: after the quiet gap the next change animates again, so no budget slot leaked.
    await host(page, { lowPower: false })
    await page.clock.runFor(2000)
    await update(page, 'proof', { settings: { n: 70, on: true, word: 'Idle' } })
    await page.clock.runFor(60)
    const again = await state()
    assert.ok(again.running.includes('hw-roll-in') && again.bar > 50 && again.bar < 70, `motion resumes: ${again.running}, bar ${again.bar}`)
    // Reduced motion mid-transition: the glide lands, and the crossfades finish as fades.
    await host(page, { reducedMotion: true })
    await page.clock.runFor(20)
    assert.equal((await state()).bar, 70, 'reduced motion lands a gliding mark')
    assert.deepEqual(errors, [])
    await page.close()
  }
  // Media artwork: the next song's artwork fades in over the last, which goes once the new one is in; low power swaps.
  {
    const { page, errors } = await open('2026-12-19T02:09:30Z')
    const art = colour => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="${colour}"/></svg>`)
    const tile = (id, motion) => ({ id, manifest: media, footprint: '3x3', width: 240, height: 240, settings: { label: 'Kitchen speaker' }, ...motion,
      resources: player({ position: 100, positionAt: '2026-12-19T02:09:30Z', artwork: art('#3c4f8c') }) })
    await mount(page, [tile('full', {}), tile('off', { lowPower: true })])
    await page.waitForFunction(() => [...document.querySelectorAll('.hw-artwork img')].every(img => img.complete && img.naturalWidth > 0))
    const pictures = id => page.evaluate(i => [...document.querySelectorAll(`[data-tile="${i}"] .hw-artwork img`)].map(img => img.className || 'plain'), id)
    const hold = await page.addStyleTag({ content: '.hw-artwork img { animation-play-state: paused !important; }' })
    for (const id of ['full', 'off']) await update(page, id, { resources: player({ position: 0, positionAt: '2026-12-19T02:09:31Z', artwork: art('#2f7d5b'), title: 'Low Tide' }) })
    await page.waitForFunction(() => document.querySelector('[data-tile="full"] .hw-artwork img.hw-image-in'))
    assert.deepEqual(await pictures('full'), ['hw-image-out', 'hw-image-in'], 'full motion fades the new artwork in over the old')
    assert.deepEqual(await pictures('off'), ['plain'], 'low power swaps the artwork at once')
    await hold.evaluate(x => x.remove())
    await page.waitForFunction(() => document.querySelectorAll('[data-tile="full"] .hw-artwork img').length === 1)
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('Motion edges: midnight, time zone change, sleep and wake, stale playback, low power mid-transition and artwork crossfades hold')
} finally {
  await browser.close()
}
