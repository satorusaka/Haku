// The motion playground page: each card mounts one v3 widget and changes it from buttons. See ../motion-playground.mjs.
import { createElement as h, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { WidgetV3 } from '../../../packages/renderer-react/src/v3/index.tsx'
import '../../../packages/renderer-react/src/style.css'
import '../../../packages/renderer-react/src/v3/style.css'
import {
  arc, chart, column, fit, glide, group, historyInput, icon, line, mul, numberSetting, plot, scene, text, textSetting,
  toggleSetting, value, widget, windowTime, zeroBased,
} from '@haku/sdk/v3'
import { clock as historyClock, fixtures } from '../../../apps/server/dev/v3/history-fixtures-bridge.mjs'
import { registry } from '../../../apps/server/dev/v3/fixtures.mjs'

// Slow motion. CSS animations get a playback rate; glides read performance.now, which runs on a scaled clock here; and
// the renderer's cleanup timers stretch to match, so nothing is cleared before its animation ends.
const time = { rate: 1, real: performance.now.bind(performance), base: 0, virtual: 0 }
time.base = time.virtual = time.real()
performance.now = () => time.virtual + (time.real() - time.base) * time.rate
const setTimer = window.setTimeout.bind(window)
window.setTimeout = (callback, delay = 0, ...args) => setTimer(callback, delay >= 100 ? delay / time.rate : delay, ...args)
const pace = () => { for (const a of document.getAnimations()) if (a.playbackRate !== time.rate) a.playbackRate = time.rate }
document.addEventListener('animationstart', pace, true)
const loop = () => { pace(); requestAnimationFrame(loop) }
requestAnimationFrame(loop)
function setRate(rate) {
  time.virtual = performance.now()
  time.base = time.real()
  time.rate = rate
  pace()
}

const ref = path => ({ ref: path })
const pick = (list, not) => { const options = list.filter(x => x !== not); return options[Math.floor(Math.random() * options.length)] }
const round = (x, digits = 1) => Math.round(x * 10 ** digits) / 10 ** digits

// Widgets, as in the motion proof (packages/renderer-react/visual/v3-motion.mjs).
const n = ref('$settings.n'), on = ref('$settings.on'), word = ref('$settings.word')
const basics = widget('playground.basics', '1.0.0', 'Values', [], {
  '2x2': { root: column(value(n, { digits: 1, unit: '°C', scale: 'l' }), icon('play', 'Play', 32, on), text(word, 'label')) },
}, { n: numberSetting('N', 21.4, -100, 1000, 0.1), on: toggleSetting('On', false), word: textSetting('W', 'Cooling') })

const meter = historyInput('meter', 'history.delta.v1', { window: '24h', resolution: 'hour', maxItems: 26 })
const indoor = historyInput('indoor', 'history.sample.v1', { window: '6h', resolution: 'raw', maxItems: 72 })
const energy = widget('playground.energy', '1.0.0', 'Energy', [meter], {
  '4x2': chart({ sources: { e: meter.series }, scales: { x: windowTime(), y: zeroBased('kWh') }, summary: 'sum' },
    plot.bar('e', { x: 'start', x2: 'end', y: 'delta', baseline: 0, paint: 'secondary', currentPaint: 'accent' })),
})
const temperature = widget('playground.temperature', '1.0.0', 'Temperature', [indoor], {
  '4x2': { ...chart({ sources: { indoor: indoor.series }, scales: { x: windowTime(), y: fit('°C') }, legend: 'latest', summary: 'extrema' },
    plot.line('indoor', 'at', 'value', { paint: 'accent', gaps: 'break' })), reveal: true },
})
const s = ref('$settings.n')
const ring = widget('playground.glide', '1.0.0', 'Glide', [], {
  '2x2': { padding: 0, root: scene([100, 100], [
    arc([50, 50], 34, -90, 360, 'track', 9),
    glide(arc([50, 50], 34, -90, mul(s, 3.6), 'accent', 9)),
    group([line(50, 50, 50, 26, 3, 'primary')], { transition: 'move', rotate: [mul(s, 3.6), 50, 50] }),
  ], { equivalent: 'Glide' }) },
}, { n: numberSetting('N', 10, 0, 100) })

const byId = Object.fromEntries(fixtures.map(f => [f.id, f]))
const withLast = (fixture, list, change) => ({ ...fixture, report: { ...fixture.report, [list]: [...fixture.report[list].slice(0, -1), change(fixture.report[list].at(-1))] } })
const meterOf = delta => ({ meter: { ...withLast(byId['energy-history'], 'buckets', b => ({ ...b, delta })), id: 'meter' } })
const indoorOf = reading => ({ indoor: { ...withLast(byId['indoor-history'], 'samples', x => ({ ...x, value: reading })), id: 'indoor' } })

const sizes = { '2x2': [220, 220], '4x2': [420, 210] }
function Tile({ manifest, footprint, settings, resources, motion }) {
  const [width, height] = sizes[footprint]
  const env = { width, height, zoom: 100, timeZone: 'Asia/Singapore', locale: 'en-GB', now: Date.parse(historyClock), theme: 'dark',
    reducedMotion: motion === 'reduced', lowPower: motion === 'off' }
  return h('div', { style: { width, height } },
    h(WidgetV3, { manifest, footprint, env, settings: settings ?? {}, resources: resources ?? {}, registry, onIntent: async () => {} }))
}

function Card({ title, about, children, controls, note }) {
  return h('section', null, h('h2', null, title), h('p', null, about), h('div', { className: 'stage' }, children),
    h('div', { className: 'controls' }, controls.map(([label, run]) => h('button', { key: label, onClick: run }, label))),
    h('div', { className: 'note' }, note))
}

function Segmented({ label, options, value, onChange }) {
  return h('div', null, h('span', { className: 'label' }, label), h('div', { className: 'seg' },
    options.map(([key, name]) => h('button', { key, 'aria-pressed': value === key, onClick: () => onChange(key) }, name))))
}

function App() {
  const [motion, setMotion] = useState('full')
  const [speed, setSpeed] = useState(1)
  useEffect(() => setRate(speed), [speed])

  const [basic, setBasic] = useState({ n: 21.4, on: false, word: 'Cooling' })
  const [delta, setDelta] = useState(0.05)
  const [reading, setReading] = useState(22.8)
  const [mount, setMount] = useState(0)
  const [angle, setAngle] = useState(10)
  const [notes, setNotes] = useState({})
  const note = (card, message) => setNotes(all => ({ ...all, [card]: message }))
  // Timed sequences run on the page's clock, so they slow down with slow motion too.
  const later = (ms, run) => window.setTimeout(run, ms < 100 ? ms / time.rate : ms)

  const quiet = 'Changes within 1.5 s of the last one snap, by design.'
  return h('div', null,
    h('header', null,
      h('h1', null, 'Haku v3 motion playground'),
      h(Segmented, { label: 'Motion', value: motion, onChange: setMotion, options: [['full', 'Full'], ['reduced', 'Reduced'], ['off', 'Off (low power)']] }),
      h(Segmented, { label: 'Speed', value: speed, onChange: setSpeed, options: [[1, '1×'], [0.25, '¼×'], [0.1, '⅒×']] })),
    h('main', null,
      h(Card, {
        title: 'Values, icons and text', note: notes.basics ?? quiet,
        about: 'Changed digits roll, an icon swaps, text fades in. The first render never animates.',
        controls: [
          ['Small change', () => { setBasic(b => ({ ...b, n: round(b.n + pick([0.1, 0.3, 0.5, -0.2, -0.4])) })); note('basics', quiet) }],
          ['Big change', () => setBasic(b => ({ ...b, n: round(pick([8.2, 19.6, 24.1, 31.7, 105.3], b.n)) }))],
          ['Swap icon', () => setBasic(b => ({ ...b, on: !b.on }))],
          ['Change text', () => setBasic(b => ({ ...b, word: pick(['Cooling', 'Heating', 'Idle', 'Fan only'], b.word) }))],
          ['Burst (5 in 1 s)', () => {
            note('basics', 'Only the first change of a burst moves; the rest snap.')
            for (let i = 0; i < 5; i++) later(i * 250, () => setBasic(b => ({ ...b, n: round(b.n + 0.7) })))
          }],
        ],
      }, h(Tile, { manifest: basics, footprint: '2x2', settings: basic, motion })),
      h(Card, {
        title: 'Bar chart', note: notes.bars ?? quiet,
        about: 'The current bar grows or shrinks from its baseline. Reduced motion keeps the unchanged part solid.',
        controls: [
          ['Current bar up', () => setDelta(d => round(Math.min(0.6, d + pick([0.15, 0.25, 0.35])), 2))],
          ['Current bar down', () => setDelta(d => round(Math.max(0.02, d - pick([0.1, 0.2, 0.3])), 2))],
        ],
      }, h(Tile, { manifest: energy, footprint: '4x2', resources: meterOf(delta), motion })),
      h(Card, {
        title: 'Line chart', note: notes.line ?? quiet,
        about: 'The first appearance sweeps in once. A new reading draws the new line; when the axis refits, the line moves with it.',
        controls: [
          ['New reading', () => setReading(r => round(pick([19.5, 21.2, 22.8, 24.6, 26.5, 28.1], r)))],
          ['Replay reveal', () => setMount(m => m + 1)],
        ],
      }, h(Tile, { key: mount, manifest: temperature, footprint: '4x2', resources: indoorOf(reading), motion })),
      h(Card, {
        title: 'Scene glide', note: notes.glide ?? quiet,
        about: 'The ring and hand glide in number space. A new target mid-glide keeps the speed and brakes into it.',
        controls: [
          ['New value', () => { setAngle(a => pick([10, 25, 40, 60, 75, 90], a)); note('glide', quiet) }],
          ['Retarget mid-glide', () => {
            note('glide', 'Heads for 90, then 60 arrives 120 ms in.')
            setAngle(20)
            later(1600, () => { setAngle(90); later(120, () => setAngle(60)) })
          }],
        ],
      }, h(Tile, { manifest: ring, footprint: '2x2', settings: { n: angle }, motion }))))
}

createRoot(document.getElementById('app')).render(h(App))
