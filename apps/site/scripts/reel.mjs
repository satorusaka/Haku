// Films the demo reels. The page's clock is stepped frame by frame and every animation is held at the same moment, so a
// slow computer still makes a smooth film. The presses are real ones, so widgets answer as they do on a display.
//   node scripts/reel.mjs <widgets|display|charts|an extension in src/reel/clusters.ts> <out.mp4> [--stills 0.5,2,...]   (dir with the built page: REEL_DIST)
import { chromium } from 'playwright'
import { spawn, execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { readFile, mkdirSync, rmSync, writeFileSync, readdirSync } from 'node:fs'
import { extname, join } from 'node:path'

const [reel, out, flag, list] = process.argv.slice(2)
const dist = process.env.REEL_DIST ?? '/tmp/reel-dist', fps = 60, workers = Number(process.env.WORKERS ?? 4)
const stills = flag === '--stills' ? list.split(',').map(s => Math.round(Number(s) * fps)) : null
const pane = '.react-display-pane[data-slot="0"] '
const on = (id, rest = '') => `[data-tile="${id}"] ${rest}`
const L = label => `[aria-label="${label}"]`

/** at: ms. tap: selector (and a place in it). drag: from and to are fractions of the element. call: [name, ...args]. */
const scripts = {
  widgets: {
    length: 23000,
    steps: [
      { at: 700, drag: on('lamp', L('Brightness')), from: [0.5, 0.64], to: [0.5, 0.2], ms: 950 },
      ...[0, 1, 2, 3].map(i => ({ at: 2350 + i * 210, tap: on('climate', L('Decrease Target')) })),
      { at: 3800, tap: on('coffee', '[role=switch]') },
      { at: 4600, drag: on('blind', L('Open percentage')), from: [0.6, 0.4], to: [0.6, 0.84], ms: 850 },
      { at: 6100, call: ['scene', 1] },
      { at: 7700, tap: on('media', L('Next')) },
      { at: 9300, tap: on('media', L('Pause')) },
      { at: 10150, tap: on('media', L('Play')) },
      { at: 11100, call: ['scene', 2] },
      { at: 12300, call: ['report', 'gauge', 'sensor', { value: 72 }] },
      { at: 13000, call: ['readings'] },
      { at: 14000, tap: on('media', L('Next')) },
      { at: 14900, call: ['report', 'gauge', 'sensor', { value: 64 }] },
      { at: 15900, call: ['scene', 3] },
      { at: 17200, tap: on('todo', L('Done')), nth: 0 },
      { at: 17850, tap: on('todo', L('Done')), nth: 1 },
      { at: 18500, tap: on('todo', L('Done')), nth: 2 },
      { at: 19500, tap: on('photos', L('Next photo')) },
      { at: 21100, call: ['scene', 4] },
    ],
  },
  display: {
    length: 17500,
    steps: [
      { at: 700, drag: pane + L('Brightness'), from: [0.45, 0.7], to: [0.45, 0.2], ms: 850 },
      { at: 2100, tap: pane + '[role=switch]' + L('Icon switch') },
      { at: 2950, tap: pane + '[role=switch]' + L('Switch') },
      ...[0, 1, 2, 3].map(i => ({ at: 3850 + i * 200, tap: pane + L('Decrease Target') })),
      { at: 5700, swipe: true },
      { at: 7300, tap: pane + '[role=switch]', text: '6 bananas' },
      { at: 7950, tap: pane + '[role=switch]', text: 'Greek yoghurt' },
      { at: 8600, tap: pane + '[role=switch]', text: 'Eggs' },
      { at: 9250, tap: pane + '[role=switch]' + L('Switch'), nth: 1 },
      { at: 10350, swipe: true },
      { at: 11800, tap: pane + L('Next') },
      { at: 11900, call: ['glow', ['#2c5f96', '#8f7a52', '#1f4a78', '#5f7f98']] },
      { at: 13500, tap: pane + L('Next') },
      { at: 13600, call: ['glow', ['#3d6f94', '#a8823a', '#27323f', '#8a5f3c']] },
      { at: 15500, swipe: true },
    ],
  },
}
const scene = (n, at) => ({ at, call: ['scene', n] })
/** Six arrangements. Each scene's bar charts are drawn unseen well before it, or their bars would not grow. */
const charts = [250, 3500, 6300, 9100, 11900, 14700]
scripts.charts = {
  length: 18200,
  from: 2300,
  steps: [
    ...charts.flatMap((at, i) => [{ at: at - 1750, call: ['ready', i + 1] }, scene(i + 1, at)]),
    { at: 2250, call: ['report', 'humidity', 'sensor', { value: 71 }] },
    { at: 5150, call: ['readings'] },
    { at: 10900, call: ['report', 'humidity', 'sensor', { value: 46 }] },
    { at: 13700, call: ['report', 'humidity', 'sensor', { value: 62 }] },
    { at: 16300, call: ['report', 'humidity', 'sensor', { value: 54 }] },
    scene(0, 17500),
  ],
}
/** An extension's film: how many arrangements it has, and what is pressed or changes in each, in ms from its start. */
const press = (n, after, id, label, nth) => ({ n, after, tap: on(id, L(label)), nth })
const change = (n, after, ...call) => ({ n, after, call: ['report', ...call] })
/** A press the sample household doesn't answer, and what it would have led to. */
const answered = (n, after, id, label, name) => [press(n, after, id, label, 0), { n, after: after + 220, call: ['outcome', name] }]
const twice = (...step) => [press(...step), press(step[0], step[1] + 750, ...step.slice(2))]
const clusters = {
  'home-assistant': [3, press(1, 1300, 'climate', 'Decrease Target'), press(1, 1520, 'climate', 'Decrease Target'), { n: 2, after: 1300, drag: on('lamp', L('Brightness')), from: [0.5, 0.6], to: [0.5, 0.2], ms: 800 }, press(3, 1400, 'media', 'Next')],
  'open-meteo': [2],
  'calendar-links': [3, press(3, 1200, 'shopping', 'Done', 1), press(3, 1700, 'shopping', 'Done', 3)],
  feeds: [2],
  immich: [2, press(1, 1500, 'photos', 'Next photo'), press(2, 1500, 'photos', 'Next photo')],
  todoist: [2, press(1, 1200, 'todo', 'Done', 0), press(1, 1750, 'shopping', 'Done', 2), press(2, 1400, 'shopping', 'Done', 1)],
  'media-servers': [4],
  seerr: [2, press(1, 1400, 'pending', 'Approve', 0), ...twice(2, 1100, 'trending', 'Request', 0), { n: 2, after: 2070, call: ['outcome', 'requested'] }],
  'music-assistant': [4, ...answered(1, 1400, 'speakers', 'Add', 'speaker'), press(2, 1400, 'queue', 'Next page'), ...answered(3, 1400, 'here', 'Play here', 'here'), { n: 4, after: -1700, call: ['ready', 4] }, ...answered(4, 1400, 'page', 'Next', 'next')],
  anilist: [4, ...answered(1, 1400, 'progress', 'Mark as watched', 'watched'), ...answered(2, 1400, 'pick', 'Another', 'another')],
  beszel: [2, change(1, 1300, 'server', 'server', { cpu: 52, temperature: 64 }), change(1, 1800, 'nas', 'server', { cpu: 23 }), change(2, 1500, 'server', 'server', { cpu: 29, temperature: 60 })],
  kuma: [2],
  arcane: [2, change(1, 1300, 'container', 'container', { cpu: 27, memory: 911 }), ...twice(2, 1100, 'updates', 'Update', 0)],
  synology: [2, change(1, 1400, 'nas', 'nas', { cpu: 37, temperature: 45 }), change(2, 1500, 'nas', 'nas', { cpu: 22, temperature: 43 })],
  'adguard-home': [2, press(2, 1300, 'protection', 'Pause 5 min')],
  qui: [2, press(1, 1400, 'downloads', 'Pause', 0), press(2, 1400, 'downloads', 'Resume', 0)],
  sgbus: [3],
}
for (const [slug, [count, ...moves]] of Object.entries(clusters)) {
  const start = n => 250 + (n - 1) * 2900
  scripts[slug] = {
    // Three names share the media servers' film, and its light needs longer to come back to the first.
    length: start(count + 1) + (slug === 'media-servers' ? 1300 : 700),
    from: 1900,
    steps: [...Array(count)].map((_, i) => scene(i + 1, start(i + 1))).concat(scene(0, start(count + 1)), moves.map(({ n, after, ...step }) => ({ ...step, at: start(n) + after }))).sort((a, b) => a.at - b.at),
  }
}
/** `from`: the film begins and ends on an empty canvas, so it can start anywhere; it opens on its first arrangement. */
const { length, steps, from } = scripts[reel]
const total = Math.round((length / 1000) * fps)

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const server = createServer((request, response) =>
  readFile(dist + request.url.split('?')[0], (error, body) => {
    response.writeHead(error ? 404 : 200, { 'content-type': types[extname(request.url.split('?')[0])] ?? 'application/octet-stream' })
    response.end(error ? '' : body)
  }))
await new Promise(done => server.listen(0, done))

const film = () => {
  const born = new WeakMap(), set = new WeakMap()
  let time = 0
  window.film = dt => {
    time += dt
    for (const animation of document.getAnimations()) {
      if (!born.has(animation)) born.set(animation, time - dt)
      else if (animation.currentTime !== set.get(animation)) born.set(animation, time - dt - (animation.currentTime ?? 0))
      if (animation.playState !== 'paused' && animation.playState !== 'finished') animation.pause()
      const at = time - born.get(animation), end = animation.effect?.getComputedTiming().endTime
      if (Number.isFinite(end) && at >= end) { if (animation.playState !== 'finished') animation.finish() }
      else animation.currentTime = at
      set.set(animation, animation.currentTime)
    }
  }
  // A swipe's speed is read from its events' times, which must be the film's.
  Object.defineProperty(Event.prototype, 'timeStamp', { get() { return performance.now() } })
}
const easeInOut = t => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)
const easeOut = t => 1 - (1 - t) ** 2.2

async function run(shoot, name) {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--disable-partial-raster', '--disable-checker-imaging', '--run-all-compositor-stages-before-draw'] })
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 })
  page.on('pageerror', error => console.log('page error:', error.message))
  await page.clock.install({ time: Date.parse('2026-12-12T02:09:00Z') })
  await page.clock.pauseAt(Date.parse('2026-12-12T02:09:01Z'))
  await page.goto(`http://localhost:${server.address().port}/reel.html?reel=${reel}${process.env.REEL_QUERY ?? ''}`)
  await page.addStyleTag({ content: `.reel { --loop: ${length / 2}ms }` })
  await page.waitForSelector(from ? '.reel .board' : '.reel button')
  await page.evaluate(() => Promise.all([document.fonts.ready, ...[...Array(9)].map((_, i) => i)]))
  // Pictures that come up later are fetched now, so none arrives late.
  await page.evaluate(() => Promise.all(['art-starry-night', '12-hokusai-great-wave', 'art-pearl', 'art-almond', 'art-degas', 'japan-marina', 'japan-fuji-pagoda', 'japan-tokyo-tower', 'japan-blossom'].map(n => { const i = new Image(); i.src = `/pics/${n}.webp`; (window.kept ??= []).push(i); return i.decode() })))
  await page.waitForTimeout(500)
  await page.evaluate(film)
  let clock = 0
  const step = async ms => { await page.clock.runFor(ms); await page.evaluate(dt => window.film(dt), ms); clock += ms }
  for (let i = 0; i < 90; i++) await step(i % 3 ? 17 : 16)
  // What a film calls before its first frame has had its time to settle too.
  const early = steps.filter(s => s.call && s.at < 0)
  for (const { call: [name, ...rest] } of early) await page.evaluate(([n, a]) => window.reel[n](...a), [name, rest])
  if (early.length) for (let i = 0; i < 110; i++) await step(i % 3 ? 17 : 16)

  // The finger's moves, as { from, to, run } on the film's clock.
  const box = async s => {
    const found = page.locator(s.tap ?? s.drag)
    const one = s.text ? found.filter({ hasText: s.text }).first() : found.nth(s.nth ?? 0)
    if (!(await found.count())) { console.log(reel, 'nothing to press:', s.tap ?? s.drag); return () => [-99, -99] }
    const b = await one.evaluate(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }, null, { timeout: 4000 })
    return (fx, fy) => [b.x + b.w * fx, b.y + b.h * fy]
  }
  const touch = (x, y, shown, down) => page.evaluate(a => window.reel.touch(...a), [x, y, shown, down])
  const queue = steps.filter(s => s.at >= 0).map(s => ({ ...s, stage: 0 }))
  const act = async t => {
    for (const s of queue) {
      if (s.call) { if (!s.stage && t >= s.at) { s.stage = 1; await page.evaluate(([n, ...a]) => window.reel[n](...a), s.call) } continue }
      const hold = s.tap ? 100 : s.swipe ? 330 : s.ms + 60
      if (s.stage === 0 && t >= s.at - 200) {
        s.stage = 1
        s.place = s.swipe ? (fx, fy) => [160 + 640 * fx, 66 + 408 * fy] : await box(s)
        ;[s.x, s.y] = s.swipe ? s.place(0.9, 0.5) : s.tap ? s.place(0.5, 0.5) : s.place(...s.from)
        await touch(s.x, s.y, true, false)
      }
      if (s.stage === 1 && t >= s.at) {
        s.stage = 2
        await page.mouse.move(s.x, s.y); await page.mouse.down(); await touch(s.x, s.y, true, true)
      }
      if (s.stage === 2 && !s.tap) {
        const p = Math.min(1, Math.max(0, (t - s.at - 30) / (hold - 60)))
        const k = s.swipe ? easeOut(p) : easeInOut(p)
        const [a, b] = s.swipe ? [s.place(0.9, 0.5), s.place(0.42, 0.5)] : [s.place(...s.from), s.place(...s.to)]
        s.x = a[0] + (b[0] - a[0]) * k; s.y = a[1] + (b[1] - a[1]) * k
        await page.mouse.move(s.x, s.y); await touch(s.x, s.y, true, true)
      }
      if (s.stage === 2 && t >= s.at + hold) {
        s.stage = 3
        await page.mouse.up(); await page.mouse.move(1, 1); await touch(s.x, s.y, true, false)
      }
      // It stays for another tap of the same button.
      if (s.stage === 3 && t >= s.at + hold + 130) {
        s.stage = 4
        if (!queue.some(o => o !== s && !o.call && o.stage > 0 && o.stage < 4)) await touch(s.x, s.y, false, false)
      }
    }
  }
  // On a busy computer Chromium can hand over a frame with a tile's surface still missing. A picture counts once it has come
  // out the same twice; nothing on the page moves between the two.
  const shot = async () => {
    const take = () => page.screenshot({ type: 'jpeg', quality: 95 })
    let one = await take()
    for (let tries = 0; tries < 8; tries++) {
      const two = await take()
      if (one.equals(two)) return two
      one = two
    }
    console.log(reel, 'never settled')
    return one
  }
  const last = Math.max(...shoot)
  const wanted = new Set(shoot)
  let begun = Date.now()
  for (let f = 0; f <= last; f++) {
    const t = Math.round((f * 1000) / fps)
    if (f) await step(t - Math.round(((f - 1) * 1000) / fps))
    await act(t)
    await page.evaluate(() => window.film(0))
    if (wanted.has(f)) writeFileSync(name(f), await shot())
    if (f % 120 === 0) console.log(reel, f, ((Date.now() - begun) / 1000).toFixed(0) + ' s')
  }
  await browser.close()
}

const dir = stills ? out : `/tmp/reel-frames-${reel}`
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
const name = f => join(dir, String(f).padStart(5, '0') + '.jpg')
if (stills) await run(stills, name)
else {
  const each = Math.ceil(total / workers)
  await Promise.all([...Array(workers)].map((_, i) => run([...Array(Math.min(each, total - i * each))].map((_, j) => i * each + j), name)))
  // The last moments dissolve into the first frame, so the film loops without a jump in a page's moving background.
  if (from) {
    const begin = Math.round((from / 1000) * fps), frames = [...Array(total)].map((_, i) => name((begin + i) % total))
    const encode = (list, crf, to) => {
      writeFileSync(join(dir, 'list.txt'), list.map(f => `file '${f}'\nduration ${1 / fps}`).join('\n'))
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-r', String(fps), '-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt'), '-c:v', 'libx264', '-preset', 'medium', '-crf', String(crf), '-pix_fmt', 'yuv420p',
        '-vf', `scale=in_range=full:out_range=tv:out_color_matrix=bt709,fps=${fps}`, '-frames:v', String(list.length), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', to])
    }
    encode(frames, 17, out)
    // From empty canvas to empty canvas, to join with other films.
    if (process.env.WHOLE) encode([...Array(total)].map((_, i) => name(i)), 13, process.env.WHOLE)
    server.close()
    process.exit()
  }
  const loop = 0.6
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(dir, '%05d.jpg'), '-loop', '1', '-framerate', String(fps), '-t', String(loop), '-i', name(0), '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p',
    '-filter_complex', `[0][1]xfade=transition=fade:duration=${loop}:offset=${total / fps - loop},scale=in_range=full:out_range=tv:out_color_matrix=bt709`, '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', out])
}
server.close()
