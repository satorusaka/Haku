import { createElement as h, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { previewData, standardRegistry } from '@haku/contracts/widgets'
import catalog from 'virtual:haku-icon-catalog'
import { registerIcons } from '@haku/renderer-react'
import { Widget } from '@haku/renderer-react/widgets'
import { previewResources } from '../../src/widgets/preview-resources.ts'
import '@haku/renderer-react/widgets.css'
import './sliders.css'
import manifests from 'virtual:press-manifests'
registerIcons(catalog.icons)

const options = [
  ['today', 'Today', 'The marker disappears at the top and the bottom, and the ticks run into the corners.'],
  ['d', 'D. First round', 'The inset ruler with ticks that always rise around the level.'],
  ['e', 'D. Second round', 'Ticks rise as the level passes and settle behind it. The last tick fills the tile, the first clears it. Start, middle and end are brighter.'],
]
const S = (footprint, at, label, icon) => ['haku.slider', footprint, at, { label, icon }]
const rows = [
  S('4x1', 0, 'Ceiling fan', 'mode_fan'), S('4x1', 1, 'Ceiling fan', 'mode_fan'),
  S('2x2', 0, 'Desk fan', 'mode_fan'), S('2x2', 1, 'Desk fan', 'mode_fan'),
  ...[0, .08, .5, 1].map(at => S('1x2', at, 'Fan', 'mode_fan')),
  ['haku.lamp', '4x1', .01, { label: 'Reading lamp' }], ['haku.lamp', '4x1', 1, { label: 'Reading lamp' }],
  ['haku.lamp', '2x2', .01, { label: 'Hallway' }], ['haku.lamp', '2x2', 1, { label: 'Hallway' }],
  ['haku.lamp', '4x2', .5, { label: 'Kitchen' }],
  ['haku.warmth', '2x1', 0, { label: 'Warmth' }], ['haku.warmth', '2x1', 1, { label: 'Warmth' }],
]
const fieldFor = { 'haku.slider': 'level', 'haku.lamp': 'level', 'haku.warmth': 'kelvin' }
const policies = ['confirmed', 'optimistic'].flatMap(feedback => ['release', 'continuous'].map(send => ({ send, feedback })))
const levelled = (report, id, at) => id === 'haku.warmth' ? { ...report, isOn: true, kelvin: Math.round(report.min + at * (report.max - report.min)) }
  : { ...report, isOn: true, [fieldFor[id]]: Math.round(id === 'haku.lamp' ? Math.max(1, at * 100) : at * 100) }
function Tile({ id, footprint, at, settings, look, level }) {
  const manifest = manifests.find(item => item.key === id)
  const data = previewData(manifest, footprint, standardRegistry)
  const [resources, setResources] = useState(() => Object.fromEntries(Object.entries(previewResources(manifest, data)).map(([key, item]) =>
    [key, { ...item, minIntervalMs: 0, report: levelled(item.report, id, at), policies: Object.fromEntries(item.actions.map(name => [name, policies])) }])))
  useEffect(() => { if (level.n) setResources(all => Object.fromEntries(Object.entries(all).map(([k, r]) => [k, { ...r, report: levelled(r.report, id, level.at ?? at) }]))) }, [level])
  const [columns, high] = footprint.split('x').map(Number)
  const onIntent = async ({ input, action, args }) => {
    await new Promise(done => setTimeout(done, 40))
    setResources(all => {
      const report = { ...all[input].report, ...args }
      if (action === 'setLevel') report.isOn = args.level > 0
      return { ...all, [input]: { ...all[input], report } }
    })
  }
  return h('div', { style: { gridColumn: 'span ' + columns, gridRow: 'span ' + high, position: 'relative' } },
    h(Widget, { manifest, footprint, resources, settings: { ...data.settings, ...settings }, onIntent,
      env: { width: columns * 80 - 8, height: high * 80 - 8, zoom: 100, pitch: 80, now: data.now, timeZone: data.timeZone, locale: 'en-GB', active: true, keyColor: '#54d8f4', ...look } }))
}
const Chip = ({ on, onClick, children }) => h('button', { type: 'button', className: 'opt', 'aria-pressed': on, onClick }, children)
function App() {
  const [light, setLight] = useState(false), [glass, setGlass] = useState(false), [level, setLevel] = useState({ n: 0 })
  const look = { theme: light ? 'light' : 'dark', surface: glass ? 'glass' : 'solid' }
  const set = at => () => setLevel(l => ({ n: l.n + 1, at }))
  const sweep = () => [1, .3, .7, 0].forEach((at, i) => setTimeout(set(at), i * 1100))
  return h('div', { className: 'page', 'data-light': light || undefined, 'data-glass': glass || undefined },
    h('header', null, h('h1', null, 'Slider widget options'), h('p', null, 'Drag any tile, or set every tile to the same level.'),
      h('div', { className: 'opts' }, [['Mixed'], ['Lowest', 0], ['Middle', .5], ['Highest', 1]].map(([name, at]) => h(Chip, { key: name, on: level.at === at, onClick: set(at) }, name)),
        h(Chip, { on: false, onClick: sweep }, 'Sweep'), h('i'), h(Chip, { on: light, onClick: () => setLight(!light) }, 'Light tiles'), h(Chip, { on: glass, onClick: () => setGlass(!glass) }, 'Glass'))),
    h('div', { className: 'scroll' }, h('main', null, options.map(([key, title, note]) => h('section', { key, 'data-opt': key, id: key }, h('h2', null, title), h('p', null, note),
      h('div', { className: 'grid' }, rows.map(([id, footprint, at, settings], i) => h(Tile, { key: i, id, footprint, at, settings, look, level }))))))))
}
createRoot(document.getElementById('root')).render(h(App))
