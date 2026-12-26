// Records every motion catalogue entry (doc 28) slowed 4×, for review against the motion rules (HAK-256). Each video
// shows one change at full motion, reduced motion and low power side by side. The page clock is stepped frame by frame:
// JavaScript glides follow the faked clock, and CSS animations and transitions are held and moved to the same time, so
// a recording is the same on any machine however slowly it captures.
//
//   node packages/renderer-react/visual/widget-motion-record.mjs [out-dir] [scene ...]
//
// Writes <out-dir>/<scene>.mp4 for each scene and all.mp4 joining them (default out-dir: motion-recordings). Needs ffmpeg.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { build } from 'vite'
import { chart, fit, historyInput, plot, widget, windowTime, zeroBased } from 'haku-sdk/widgets'
import { clock as historyClock, fixtures } from '../../../apps/server/dev/widgets/history-fixtures-bridge.mjs'
import { registry as fixtureRegistry } from '../../../apps/server/dev/widgets/fixtures.mjs'
import watchFace from '../../../examples/widgets/watch-face.ts'

const slow = 4, fps = 30
/** Virtual milliseconds between frames: 4× slower at 30 frames a second. */
const step = 1000 / fps / slow
const builtins = JSON.parse(readFileSync('apps/server/src/v1/modules/widgets/builtins.json', 'utf8'))
const builtin = key => builtins.find(item => item.key === key)
const levels = [['Full motion', {}], ['Reduced motion', { reducedMotion: true }], ['Low power', { lowPower: true }]]

/** A built-in's preview reports as ready resources, with `change` applied to each report. */
function resources(manifest, change = {}) {
  return Object.fromEntries(Object.entries(manifest.inputs).flatMap(([alias, input]) => {
    const report = manifest.preview?.reports?.[alias]
    if (!report) return []
    return [[alias, { id: 'preview.' + alias, label: manifest.title, capability: input.capability, availability: 'ready', complete: true,
      actions: Object.keys(fixtureRegistry[input.capability]?.actions ?? {}), report: { ...report, ...change[alias] } }]]
  }))
}

// Chart proofs as in widget-motion.mjs: an energy bar chart and a temperature line that reveals on first appearance.
const meter = historyInput('meter', 'history.delta.v1', { window: '24h', resolution: 'hour', maxItems: 26 })
const indoor = historyInput('indoor', 'history.sample.v1', { window: '6h', resolution: 'raw', maxItems: 72 })
const energy = widget('proof.energy', '1.0.0', 'Energy', [meter], { '4x2': chart({ sources: { e: meter.series }, scales: { x: windowTime(), y: zeroBased('kWh') }, summary: 'sum' },
  plot.bar('e', { x: 'start', x2: 'end', y: 'delta', baseline: 0, paint: 'accent', emphasis: 'current' })) })
const temperature = widget('proof.temperature', '1.0.0', 'Temperature', [indoor], { '4x2': { ...chart({ sources: { indoor: indoor.series }, scales: { x: windowTime(), y: fit('°C') },
  legend: 'latest', summary: 'extrema' }, plot.line('indoor', 'at', 'value', { paint: 'accent', gaps: 'break' })), reveal: true } })
const byId = Object.fromEntries(fixtures.map(f => [f.id, f]))
const withLast = (fixture, list, change) => ({ ...fixture, report: { ...fixture.report, [list]: [...fixture.report[list].slice(0, -1), change(fixture.report[list].at(-1))] } })
const meterOf = delta => ({ meter: { ...withLast(byId['energy-history'], 'buckets', b => ({ ...b, delta })), id: 'meter' } })
const indoorOf = value => ({ indoor: { ...withLast(byId['indoor-history'], 'samples', s => ({ ...s, value })), id: 'indoor' } })

const cover = (top, bottom) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs><rect width="256" height="256" fill="url(#g)"/><circle cx="128" cy="128" r="60" fill="#fff" fill-opacity=".25"/></svg>`)

/**
 * The scenes. Each mounts one tile per motion level, then changes it at the given virtual times (ms). A change to an icon,
 * text or chart waits out the 1.5 s quiet gap after the last, or it would rightly snap.
 */
const scenes = {
  'number-swap': { title: 'Number swap · Readout: 22.8 → 23.4 → 22.9 °C (rises roll up, falls roll down)', time: '2026-12-12T02:09:30Z', length: 2700,
    tile: { manifest: builtin('haku.readout'), footprint: '2x2', settings: { label: 'Living room' }, resources: resources(builtin('haku.readout')) },
    changes: [[300, { resources: resources(builtin('haku.readout'), { sensor: { value: 23.4 } }) }], [1900, { resources: resources(builtin('haku.readout'), { sensor: { value: 22.9 } }) }]] },
  'number-quick': { title: 'Quick changes · Climate target: 23.0 → 25.5° in five taps 150 ms apart, then back to 24.0°', time: '2026-12-12T02:09:30Z', length: 2200,
    tile: { manifest: builtin('haku.climate'), footprint: '4x2', settings: { label: 'HeatPump' }, resources: resources(builtin('haku.climate'), { zone: { target: 23 } }) },
    changes: [23.5, 24, 24.5, 25, 25.5, 25, 24.5, 24].map((target, i) => [300 + i * 150, { resources: resources(builtin('haku.climate'), { zone: { target } }) }]) },
  'icon-replace': { title: 'Icon replace · Media: pause → play glyph, title text', time: '2026-12-12T02:09:30Z', length: 2700,
    tile: { manifest: builtin('haku.media'), footprint: '2x2', settings: { label: 'Kitchen speaker' }, resources: resources(builtin('haku.media')) },
    changes: [[300, { resources: resources(builtin('haku.media'), { player: { state: 'paused', position: 160, positionAt: '2026-12-12T02:09:30Z' } }) }], [1900, { resources: resources(builtin('haku.media'), { player: { state: 'playing', title: 'Low Tide', artist: 'Harbour Lights', position: 0, positionAt: '2026-12-12T02:09:31Z' } }) }]] },
  'text-replace': { title: 'Text replace · Status: Running → Idle → Running', time: '2026-12-12T02:09:30Z', length: 2400,
    tile: { manifest: builtin('haku.status'), footprint: '2x2', settings: { label: 'Washer' }, resources: resources(builtin('haku.status')) },
    changes: [[300, { resources: resources(builtin('haku.status'), { sensor: { state: 'idle', label: 'Idle', active: false } }) }],
      [1900, { resources: resources(builtin('haku.status'), { sensor: { state: 'run', label: 'Running', active: true } }) }]] },
  'clock-hands': { title: 'Clock hands · Watch face with second hand, across a minute boundary', time: '2026-12-12T02:09:58.5Z', length: 3000,
    tile: { manifest: watchFace, footprint: '4x4', size: 280, settings: { seconds: true } }, changes: [] },
  'scene-glide': { title: 'Scene values · Blind: 60% → 20%, retargeted mid-move to 80%', time: '2026-12-12T02:09:30Z', length: 2600,
    tile: { manifest: builtin('haku.blind'), footprint: '2x2', settings: { label: 'Bedroom' }, resources: resources(builtin('haku.blind')) },
    changes: [[300, { resources: resources(builtin('haku.blind'), { cover: { position: 20 } }) }], [480, { resources: resources(builtin('haku.blind'), { cover: { position: 80 } }) }]] },
  'blind-travel': { title: 'Scene values · Blind travelling: reports every second while it moves', time: '2026-12-12T02:09:30Z', length: 3600,
    tile: { manifest: builtin('haku.blind'), footprint: '2x2', settings: { label: 'Bedroom' }, resources: resources(builtin('haku.blind')) },
    changes: [[300, { resources: resources(builtin('haku.blind'), { cover: { state: 'closing', position: 52 } }) }],
      [1300, { resources: resources(builtin('haku.blind'), { cover: { state: 'closing', position: 41 } }) }],
      [2300, { resources: resources(builtin('haku.blind'), { cover: { state: 'closed', position: 30 } }) }]] },
  'control-switch': { title: 'Controls · Switch: on → off → on (thumb, lit surface)', time: '2026-12-12T02:09:30Z', length: 2600,
    tile: { manifest: builtin('haku.switch'), footprint: '2x2', settings: { label: 'Coffee machine' }, resources: resources(builtin('haku.switch')) },
    changes: [[300, { resources: resources(builtin('haku.switch'), { control: { isOn: false } }) }], [1900, { resources: resources(builtin('haku.switch'), { control: { isOn: true } }) }]] },
  'control-level': { title: 'Controls · Lamp level: 64% → 20% → 90%', time: '2026-12-12T02:09:30Z', length: 2600,
    tile: { manifest: builtin('haku.lamp'), footprint: '2x2', settings: { label: 'Reading lamp' }, resources: resources(builtin('haku.lamp')) },
    changes: [[300, { resources: resources(builtin('haku.lamp'), { light: { level: 20 } }) }], [1900, { resources: resources(builtin('haku.lamp'), { light: { level: 90 } }) }]] },
  'chart-bars': { title: 'Chart update · Energy: the current bar grows from its baseline', time: historyClock, length: 2400,
    tile: { manifest: energy, footprint: '4x2', registry: fixtureRegistry, timeZone: 'Asia/Singapore', resources: meterOf(0.05) },
    changes: [[1600, { resources: meterOf(0.4) }]] },
  'chart-line': { title: 'Chart reveal, then update · Temperature: sweeps in once; a rescaling reading moves the line', time: historyClock, length: 3400,
    tile: { manifest: temperature, footprint: '4x2', registry: fixtureRegistry, timeZone: 'Asia/Singapore', resources: indoorOf(22.8) },
    changes: [[2000, { resources: indoorOf(26.5) }]] },
  'artwork-crossfade': { title: 'Artwork · Media: the next song’s artwork fades in over the last', time: '2026-12-12T02:09:30Z', length: 2600,
    tile: { manifest: builtin('haku.media'), footprint: '4x4', size: 280, settings: { label: 'Kitchen speaker' },
      resources: resources(builtin('haku.media'), { player: { artwork: cover('#3c4f8c', '#c0603e') } }) },
    changes: [[1600, { resources: resources(builtin('haku.media'), { player: { artwork: cover('#2f7d5b', '#e2c35a'), title: 'Low Tide', artist: 'Harbour Lights' } }) }]] },
}

const out = resolve(process.argv[2] ?? 'motion-recordings')
const only = process.argv.slice(3)
mkdirSync(out, { recursive: true })
const result = await build({ configFile: false, envFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry: 'packages/renderer-react/visual/widget-motion-edges-entry.mjs', name: 'MotionRecord', formats: ['iife'] } } })
const files = [result].flat().flatMap(x => x.output)
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: 'chrome' })
const viewport = { width: 1320, height: 460 }

// Holds every CSS animation and transition and moves it to the film's time each frame. An animation is timed from the
// frame it first appears; one whose time something else resets (a clock hand rephased on render) is timed from there.
const film = () => {
  const born = new WeakMap(), set = new WeakMap()
  let time = 0
  window.film = (dt, label) => {
    time += dt
    for (const animation of document.getAnimations()) {
      // New since the last frame: it began during that step. Reset since then: it began that much before the step ended.
      if (!born.has(animation)) born.set(animation, time - dt)
      else if (animation.currentTime !== set.get(animation)) born.set(animation, time - dt - (animation.currentTime ?? 0))
      if (animation.playState !== 'paused' && animation.playState !== 'finished') animation.pause()
      const at = time - born.get(animation), end = animation.effect?.getComputedTiming().endTime
      if (Number.isFinite(end) && at >= end) { if (animation.playState !== 'finished') animation.finish() }
      else animation.currentTime = at
      set.set(animation, animation.currentTime)
    }
    document.getElementById('time').textContent = label
  }
}

const made = []
try {
  for (const [name, scene] of Object.entries(scenes)) {
    if (only.length && !only.includes(name)) continue
    const page = await browser.newPage({ viewport, deviceScaleFactor: 2 })
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.clock.install({ time: Date.parse(scene.time) - 2000 })
    await page.clock.pauseAt(Date.parse(scene.time))
    await page.setContent(`<!doctype html><body style="margin:0;background:#0b0c0e;color:#f6f6f8;font:14px system-ui,sans-serif">
      <header style="display:flex;justify-content:space-between;padding:18px 28px 0;color:#d6d8dc"><b style="font-weight:600">${scene.title}</b><span id="time" style="color:#7d818a;font-variant-numeric:tabular-nums"></span></header>
      <main style="padding:26px 28px" id="root"></main>`)
    await page.addStyleTag({ content: files.find(x => x.fileName.endsWith('.css')).source })
    await page.addScriptTag({ content: files.find(x => x.type === 'chunk').code })
    await page.evaluate(film)
    if (scene.tile.timeZone) await page.evaluate(zone => window.host({ timeZone: zone }), scene.tile.timeZone)
    const [cols, rows] = scene.tile.footprint.split('x').map(Number)
    const unit = (scene.tile.size ?? (cols === 2 ? 220 : 0)) / cols || 96
    const tiles = levels.map(([caption, motion], i) => ({ id: String(i), caption, ...motion, ...scene.tile, width: cols * unit, height: rows * unit }))
    await page.evaluate(list => window.mount(list), tiles)
    await page.evaluate(() => document.fonts.ready)
    const frames = mkdtempSync(join(tmpdir(), `motion-${name}-`))
    const pending = [...scene.changes]
    const count = Math.ceil(scene.length / step)
    for (let frame = 0; frame <= count; frame++) {
      const at = frame * step
      while (pending.length && pending[0][0] <= at) {
        const [, change] = pending.shift()
        await page.evaluate(([list, c]) => list.forEach(id => window.update(id, c)), [tiles.map(t => t.id), change])
      }
      if (frame) await page.clock.runFor(step)
      await page.evaluate(([dt, label]) => window.film(dt, label), [frame ? step : 0, `${slow}× slower · ${(at / 1000).toFixed(2)} s`])
      await page.screenshot({ path: join(frames, `${String(frame).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 90 })
    }
    if (errors.length) throw new Error(`${name}: ${errors.join('; ')}`)
    const video = join(out, `${name}.mp4`)
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(frames, '%05d.jpg'),
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-movflags', '+faststart', video])
    rmSync(frames, { recursive: true })
    made.push(video)
    console.log(`${name}: ${count + 1} frames, ${video}`)
    await page.close()
  }
  if (made.length > 1) {
    const list = join(out, 'all.txt')
    writeFileSync(list, made.map(file => `file '${file}'`).join('\n'))
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', join(out, 'all.mp4')])
    rmSync(list)
  }
} finally {
  await browser.close()
}
