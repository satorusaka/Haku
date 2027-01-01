import './builtins-data'
import { useMemo, useRef, useState } from 'react'
import { Choices, LookBar } from './choices'
import { Back, Footer, Nav } from './frame'
import { built } from './extensions'
import { Near, Screen, Wall, hasPage, isPage, manifest, sample, sizeOf, titleOf, toFirst } from './gallery'
import { Bezel, defaultLook, manifests, nameOf, sizesOf, useBox } from './haku'
import { GAP, One } from './one'
import { Search, Toggle } from './ui'
import { resizeTransition } from '@haku/renderer-react/widgets'

const kinds: [id: string, name: string, widgets: string[]][] = [
  ['time', 'Clocks and dates', ['stacked', 'day-dial', 'words', 'dress-clock', 'rail-clock', 'drift-clock', 'duet-clock', 'ceramic-clock', 'sweep-clock', 'big-date', 'date-page', 'this-week', 'serif-date', 'year']],
  ['calendar', 'Calendar', ['up-next', 'month', 'week', 'three-days', 'up-next-month', 'two-months']],
  ['tasks', 'To-do lists', ['to-do', 'shopping']],
  ['weather', 'Weather', ['forecast', 'weather-today', 'hourly', 'daily', 'weather']],
  ['media', 'Media and photos', ['media', 'photos']],
  ['lights', 'Lights', ['lamp', 'light', 'warmth']],
  ['controls', 'Controls', ['climate', 'fan', 'blind', 'slider', 'stepper', 'cover', 'garage', 'segmented-control', 'button', 'switch', 'icon-switch']],
  ['sensors', 'Sensors and charts', ['timeline', 'category-bars', 'usage-bars', 'sensor-graph', 'compare', 'needle-bars', 'heatmap', 'track-bars', 'range-bars', 'parts', 'columns', 'gauge', 'readout', 'status', 'delta-stat']],
  ['haku', 'Haku', ['integrations', 'displays', 'updates', 'server-status', 'text']],
]
/** Widgets of the extensions that come with Haku: they are on those extensions' pages. */
const ofExtension = (w: string) => /^(feeds|immich)\./.test(w)
/** Every widget with a page of its own. */
export const ownWidgets = Object.keys(manifests).filter(key => key.startsWith('haku.') && manifests[key].kind === 'widget').map(nameOf)
const others = ownWidgets.filter(w => !isPage(w) && !ofExtension(w) && !kinds.some(([, , widgets]) => widgets.includes(w)))
if (others.length) kinds.push(['more', 'More', others])
const fullOrder = ['now-playing', 'weather-1', 'agenda', 'photos', 'weather-2', 'day-dial', 'programme', 'stacked', 'weather-3', 'words', 'day-timeline', 'to-do-page']
const place = (w: string) => fullOrder.indexOf(w) + 1 || fullOrder.length + 1
const full = ownWidgets.filter(w => hasPage(w) && !ofExtension(w)).sort((a, b) => place(a) - place(b))
/** What can fill a widget: extensions, by the capabilities they give it. */
const sources: [slug: string, capabilities: RegExp][] = [
  ['home-assistant', /light|control|cover|fan|climate|media|sensor|calendar|tasks|weather/],
  ['open-meteo', /weather/],
  ['calendar-links', /calendar|tasks/],
  ['music-assistant', /media/],
]

function PageCard({ w, look }: { w: string; look: typeof defaultLook }) {
  const [ref, width] = useBox<HTMLDivElement>()
  return (
    <a className="screen-card" href={'/widgets/' + w}>
      <div ref={ref} className="screen-face">{width > 0 && <div inert><Near height={width * 0.625}><Screen w={w} id={'g.' + w} look={look} width={width} /></Near></div>}</div>
      <span>{titleOf(w)}</span>
    </a>
  )
}
export function WidgetsPage() {
  const [look, setLook] = useState(defaultLook), [kind, setKind] = useState('all'), [find, setFind] = useState(''), [open, setOpen] = useState(false), finder = useRef<HTMLDivElement>(null)
  const asked = find.trim().toLowerCase(), match = (w: string, k: string) => !asked || titleOf(w).toLowerCase().includes(asked) || k.toLowerCase().includes(asked)
  const groups = useMemo(() => kinds.filter(([id]) => kind === 'all' || kind === id).map(([id, name, widgets]) => ({ id, name, items: widgets.filter(w => match(w, name)).map(w => ({ w, name: titleOf(w), href: '/widgets/' + w })) })).filter(g => g.items.length), [kind, asked])
  const pages = kind === 'all' || kind === 'full' ? full.filter(w => match(w, 'Full Pages')) : []
  return (
    <>
      <Nav />
      <main className="page w" id="top">
        <header className="page-head"><h1>Widgets</h1></header>
        <div className="finder" ref={finder} data-open={open || undefined}>
          <Search label="Search widgets" value={find} onChange={value => { setFind(value); toFirst(finder.current) }} />
          <Toggle className="look-toggle" variant="outline" size="lg" pressed={open} aria-expanded={open} onPressedChange={setOpen}><i style={{ background: look.keyColor }} />Look</Toggle>
          <LookBar look={look} setLook={setLook} />
        </div>
        <div className="kinds">
          <Choices label="Kind" value={kind} options={[['all', 'All'], ...kinds.map(([id, name]): [string, string] => [id, name]), ['full', 'Full Pages']]} onChange={id => { setKind(id); toFirst(finder.current) }} />
        </div>
        {groups.map(g => <section className="group" key={g.id} id={g.id}><h2>{g.name} <span>{g.items.length}</span></h2><Wall items={g.items} look={look} id="g" /></section>)}
        {pages.length > 0 && <section className="group"><h2>Full Pages <span>{pages.length}</span></h2><div className="screens">{pages.map(w => <PageCard key={w} w={w} look={look} />)}</div></section>}
        {!groups.length && !pages.length && <p className="nothing">No widgets match “{find}”.</p>}
      </main>
      <Footer />
    </>
  )
}

export function WidgetPage({ w }: { w: string }) {
  const [look, setLook] = useState(defaultLook), [ref, width] = useBox<HTMLDivElement>()
  const only = isPage(w), sizes = only ? [] : sizesOf(w), first = only ? 'page' : sizeOf(w).join('x')
  const [size, setSize] = useState(first)
  const m = manifest(w), group = kinds.find(([, , all]) => all.includes(w)), phone = width < 700
  // A phone has room for four columns: a wider size is still shown whole, only smaller.
  const [c, r] = size === 'page' ? [0, 0] : (size.split('x').map(Number) as [number, number])
  const pitch = Math.min(phone ? 84 : 96, (width - 40) / c || 96, (phone ? 370 : 520) / r || 96)
  const wide = c * pitch - GAP, tall = r * pitch - GAP
  // The tile slides to its new place in the middle with the spring that takes it to its new size.
  const middle = width > 0 ? { left: (width - wide) / 2, top: `calc(50% - ${tall / 2}px)`, transition: `left ${resizeTransition()}, top ${resizeTransition()}` } : undefined
  const shown = sizes.length > 9 ? sizes.filter(([a, b]) => ['2x1', '2x2', '4x1', '4x2', '4x3', '4x4', '3x3', '6x3', '6x4', '8x4', '1x1', '6x2', '8x2', '2x4'].includes(a + 'x' + b)) : sizes
  const options: [string, string][] = [...shown.map(([a, b]): [string, string] => [a + 'x' + b, a + ' × ' + b]), ...(hasPage(w) ? [['page', 'Full Page'] as [string, string]] : [])]
  const inputs = Object.values(m.inputs as Record<string, { capability: string }>).map(input => input.capability).join(' ')
  const from = built.filter(({ slug }) => w.startsWith(slug + '.') || (!ofExtension(w) && sources.some(([source, capabilities]) => source === slug && capabilities.test(inputs))))
  const more = (group?.[2] ?? []).filter(x => x !== w).slice(0, 6).map(x => ({ w: x, name: titleOf(x), href: '/widgets/' + x }))
  return (
    <>
      <Nav />
      <main className="page w" id="top">
        <Back href="/widgets">Widgets</Back>
        <header className="page-head tight"><h1>{m.title}</h1></header>
        <div className="show" ref={ref} data-page={size === 'page' || undefined}>
          {width > 0 && (size === 'page' ? <Bezel><Screen w={w} id={'d.' + w} look={look} width={Math.min(width - (phone ? 17 : 23), 900)} live /></Bezel> : <div className="at" style={middle}><One w={w} id={'d.' + w} cols={c} rows={r} pitch={pitch} look={look} report={sample[w]?.report} /></div>)}
        </div>
        {options.length > 1 && <div className="size-tabs"><Choices label="Size" value={size} options={options} onChange={setSize} /></div>}
        <LookBar look={look} setLook={setLook} />
        <dl className="x-facts">
          {from.length > 0 && <div><dt>Works with</dt><dd className="x-logos">{from.map(e => <a key={e.slug} href={'/extensions/' + e.slug}>{e.logo && <img src={e.logo} width={20} height={20} alt="" />}{e.title}</a>)}</dd></div>}
          {!from.length && <div><dt>Works with</dt><dd>Nothing to connect</dd></div>}
          {Object.keys(m.settings).length > 0 && <div><dt>Settings</dt><dd>{(Object.values(m.settings) as any[]).map(s => s.label).filter(Boolean).slice(0, 8).join(', ')}</dd></div>}
        </dl>
        {more.length > 0 && !only && <section className="group"><h2>More {group?.[1].toLowerCase()}</h2><Wall items={more} look={look} id="g" /></section>}
      </main>
      <Footer />
    </>
  )
}
