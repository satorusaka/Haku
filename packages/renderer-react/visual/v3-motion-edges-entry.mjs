// Bundled into the motion edge-case page (v3-motion-edges.mjs) and the 4× recordings (v3-motion-record.mjs). Tiles mount as the display mounts them (apps/display/src/v3-tile.tsx):
// each takes the shared document clock its widget asks for, so a faked page clock drives midnight, time zone changes and wake
// through the same code a display runs.
import { createElement, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { documentClock, documentMinuteClock } from '@haku/browser/v3'
import { WidgetV3, sceneClockDemand } from '../src/v3/index.tsx'
import '../src/style.css'
import '../src/v3/style.css'

let root
let host = { timeZone: 'Asia/Singapore', lowPower: false, reducedMotion: false }
let tiles = []
window.renders = {}

function Tile({ tile }) {
  // The display's minute clock gives `now` for ordinary formatting; the widget's own demand gives `sceneNow`.
  const minute = documentMinuteClock(document, true)
  const now = useSyncExternalStore(minute.subscribe, minute.getSnapshot) ?? Date.now()
  const clock = documentClock(document, sceneClockDemand(tile.manifest, tile.footprint), host.timeZone)
  const sceneNow = useSyncExternalStore(clock.subscribe, clock.getSnapshot)
  window.renders[tile.id] = (window.renders[tile.id] ?? 0) + 1
  const env = { width: tile.width, height: tile.height, zoom: 100, timeZone: host.timeZone, locale: 'en-GB', hourCycle: 'h23', firstWeekday: 1,
    now, ...(sceneNow ? { sceneNow } : {}), theme: 'dark', surface: 'solid', keyColor: '#54d8f4', active: true,
    lowPower: tile.lowPower ?? host.lowPower, reducedMotion: tile.reducedMotion ?? host.reducedMotion }
  const widget = createElement('div', { 'data-tile': tile.id, style: { width: tile.width, height: tile.height } },
    createElement(WidgetV3, { manifest: tile.manifest, footprint: tile.footprint, resources: tile.resources ?? {}, env,
      settings: tile.settings ?? {}, ...(tile.registry ? { registry: tile.registry } : {}), onIntent: async () => {} }))
  // The recordings (v3-motion-record.mjs) caption each tile with its motion level.
  return tile.caption === undefined ? widget : createElement('figure', { style: { margin: 0, display: 'grid', gap: 10, justifyItems: 'center' } },
    createElement('figcaption', { style: { font: '500 15px system-ui, sans-serif', color: '#a4a7ae' } }, tile.caption), widget)
}

const draw = () => {
  root ??= createRoot(document.getElementById('root'))
  root.render(createElement('div', { style: { display: 'flex', flexWrap: 'wrap', gap: tiles.some(tile => tile.caption !== undefined) ? 40 : 8, alignItems: 'start' } }, ...tiles.map(tile => createElement(Tile, { key: tile.id, tile }))))
}
/** Mount these tiles, replacing any shown. */
window.mount = list => { tiles = list; draw() }
/** Change the household time zone, low power or reduced motion, as the display's settings do. */
window.host = change => { host = { ...host, ...change }; draw() }
/** Replace one tile's resources or settings, as a new report does. */
window.update = (id, change) => { tiles = tiles.map(tile => tile.id === id ? { ...tile, ...change } : tile); draw() }
window.reset = () => { root?.unmount(); root = undefined; tiles = []; host = { timeZone: 'Asia/Singapore', lowPower: false, reducedMotion: false } }
