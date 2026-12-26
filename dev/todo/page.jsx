// The trial to-do widgets, live: made-up tasks in memory, ticked through the widgets' own commands.
import React, { useSyncExternalStore, useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { WidgetPage } from '@haku/renderer-react/widgets'
import '@haku/renderer-react/widgets.css'
import './page.css'
import { handwritten, page, pills, registry } from './widgets.ts'

const now = Date.parse('2026-12-27T07:40:00+08:00'), at = time => '2026-12-27T' + time + ':00+08:00'
const make = (items) => {
  const fresh = () => items.map((item, i) => ({ id: 't' + i, done: false, dueAt: null, color: 0, ...item }))
  let state = fresh(), subs = new Set()
  const put = next => { state = next; subs.forEach(f => f()) }
  return { read: () => state, on: f => (subs.add(f), () => subs.delete(f)), reset: () => put(fresh()),
    async send({ action, args }) {
      if (action !== 'setDone') throw new Error('Unknown command')
      // As long as Home Assistant might take to answer.
      await new Promise(done => setTimeout(done, 150))
      put(state.map(item => item.id === args.item ? { ...item, done: args.done } : item))
    } }
}
const today = make([
  { title: 'Water the balcony plants', dueAt: at('08:00'), color: 3 }, { title: 'Call the dentist about moving the Thursday appointment', dueAt: at('10:30'), color: 1 },
  { title: 'Send Priya the slides', dueAt: at('14:00'), color: 4 }, { title: 'Pick up the parcel', color: 0 },
  { title: 'Book the ferry', color: 5 }, { title: 'Take out the recycling', dueAt: at('20:00'), color: 3 },
])
const shop = make(['6 bananas', 'Spinach', '4 limes', 'Sourdough', '2 oat milk', 'Greek yoghurt', 'Eggs', 'Salmon', 'Basil', 'Olive oil', 'Dish soap', 'Coffee', 'Rice', 'Tofu'].map(title => ({ title, color: 5 })))
const next = [{ id: 'n0', title: 'Renew the library books', done: false, color: 0 }, { id: 'n1', title: 'Dinner with Sam and Lin, 19:00', done: false, color: 0 }]
const policy = [{ send: 'release', feedback: 'optimistic' }]
const resource = (items, name) => ({ id: name, label: name, capability: 'tasks.list.v1', availability: 'ready', complete: true, minIntervalMs: 0,
  report: { items, open: items.filter(x => !x.done).length, total: items.length }, actions: ['setDone'], policies: { setDone: policy } })

function Tile({ widget, size, store, mode, unit }) {
  const items = useSyncExternalStore(store.on, store.read)
  const [cols, rows] = size.split('x').map(Number)
  const width = (cols * 80 - 8) * unit, height = (rows * 80 - 8) * unit
  return <div className="tile" data-size={size}><WidgetPage manifest={widget} footprint={size} registry={registry} resources={{ tasks: resource(items, 'Tasks') }} onIntent={store.send}
    env={{ width, height, zoom: 100 * unit, pitch: 80 * unit, locale: 'en-GB', timeZone: 'Asia/Singapore', hourCycle: 'h23', now, active: true, keyColor: '#28C697', surface: 'solid', ...mode }} /></div>
}
function Full({ store, mode }) {
  const items = useSyncExternalStore(store.on, store.read), box = useRef(null), [width, setWidth] = useState(1280)
  useEffect(() => { const o = new ResizeObserver(([e]) => setWidth(e.contentRect.width)); o.observe(box.current); return () => o.disconnect() }, [])
  return <div className="full" ref={box}><div className="screen" style={{ transform: `scale(${width / 1280})` }}>
    <WidgetPage manifest={page} footprint="page" registry={registry} resources={{ tasks: resource(items, 'Tasks'), tomorrow: resource(next, 'Tomorrow') }} onIntent={store.send}
      env={{ width: 1280, height: 800, zoom: 100, pitch: 80, locale: 'en-GB', timeZone: 'Asia/Singapore', hourCycle: 'h23', now, active: true, keyColor: '#ffffff', orientation: 'landscape', ...mode, theme: 'dark', backdrop: 'dark' }} /></div></div>
}
const Section = ({ id, title, about, store, children }) => <section id={id}>
  <div className="head"><div><h2>{title}</h2><p>{about}</p></div><button onClick={store.reset}>Start again</button></div>{children}</section>
const wide = () => innerWidth >= 1180 ? 1.75 : innerWidth >= 760 ? 1.1 : Math.min(1.1, (innerWidth - 32) / 312)
function App() {
  const [theme, setTheme] = useState(() => new URLSearchParams(location.search).get('theme') ?? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'))
  const [motion, setMotion] = useState('full'), [unit, setUnit] = useState(wide)
  useEffect(() => { const f = () => setUnit(wide()); addEventListener('resize', f); return () => removeEventListener('resize', f) }, [])
  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])
  const mode = { theme, reducedMotion: motion === 'reduced', lowPower: motion === 'low' }
  const pick = (value, set, options) => <span className="pick" role="group">{options.map(([id, name]) => <button key={id} aria-pressed={value === id} onClick={() => set(id)}>{name}</button>)}</span>
  const t = { mode, unit }
  return <main>
    <header><h1>To-do widgets, made with the SDK</h1><p>Tap a task to tick it off. Tap it again within two seconds to take it back. The tasks are made up.</p>
      <div className="picks">{pick(theme, setTheme, [['dark', 'Dark'], ['light', 'Light']])}{pick(motion, setMotion, [['full', 'Full motion'], ['reduced', 'Reduced motion'], ['low', 'Low power']])}</div></header>
    <Section id="a" title="A. Handwritten line" about="The line is a curve drawn by the widget. It crosses out each line of the words in turn." store={today}>
      <div className="board"><Tile widget={handwritten} size="4x4" store={today} {...t}/><div className="col"><Tile widget={handwritten} size="4x2" store={today} {...t}/><Tile widget={handwritten} size="2x2" store={today} {...t}/></div></div></Section>
    <Section id="d" title="D. Shopping pills" about="Each pill fills from the left, then the others close up. One colour, because Home Assistant lists have no aisles." store={shop}>
      <div className="board"><Tile widget={pills} size="4x4" store={shop} {...t}/><Tile widget={pills} size="4x2" store={shop} {...t}/></div></Section>
    <Section id="f" title="F. Full Page" about="Design A across a 1280 × 800 display, over a photo. It shares its list with A." store={today}><Full store={today} mode={mode}/></Section>
    <footer>Real widgets, drawn by Haku’s own renderer on a trial branch. The photo is from Unsplash.</footer>
  </main>
}
createRoot(document.getElementById('root')).render(<App/>)
