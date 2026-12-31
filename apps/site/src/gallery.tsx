// Live widgets outside a display: a wall of them packed on Haku's grid, single ones as thumbnails.
import { Component, memo, useMemo, type ReactNode } from 'react'
import { keyRamp } from '@haku/renderer-react'
import { mix } from './colors'
import { Active, FullPage, FullPageBackground, Live, Scaled, keyOf, manifests, photoOf, sizesOf, song, useBox, type Look, type Tile } from './haku'

export const manifest = (w: string) => manifests[keyOf(w)]
export const titleOf = (w: string) => manifest(w).title as string
const footprints = (w: string) => (manifest(w).layouts as { footprint: string }[]).map(layout => layout.footprint)
export const isPage = (w: string) => footprints(w).every(footprint => footprint === 'page')
export const hasPage = (w: string) => footprints(w).includes('page')

/** The size a widget is shown at first: the one that shows it best. */
const best: Record<string, string> = {
  light: '2x2', climate: '4x4', blind: '2x3', media: '4x4', weather: '4x2', 'weather-today': '4x2', hourly: '4x2', daily: '4x2', forecast: '4x4', lamp: '2x2', fan: '2x2', slider: '2x2',
  warmth: '4x1', stepper: '2x2', 'segmented-control': '4x1', 'up-next': '4x4', month: '4x3', 'three-days': '4x3', week: '4x3', stacked: '2x2', words: '4x2',
  'big-date': '2x2', 'day-dial': '2x2', year: '4x2', gauge: '2x2', parts: '4x2', 'to-do': '4x4', shopping: '4x4', photos: '4x4', 'server-status': '2x2', updates: '4x2',
  text: '4x2', 'icon-switch': '2x2', switch: '2x1', button: '2x1', readout: '2x2', status: '2x1', 'delta-stat': '2x1', 'serif-date': '2x2', 'date-page': '2x2', 'this-week': '4x2',
  '~sgbus.arrivals': '4x3', '~sgbus.trainmap': '4x4', '~seerr.trending': '4x4', '~plex.recent': '4x4', '~plex.watching': '4x2', '~arcane.updates': '4x3',
}
export function sizeOf(w: string): [number, number] {
  const all = sizesOf(w)
  const find = (size: string) => all.find(([c, r]) => c + 'x' + r === size)
  const found = (best[w] && find(best[w]!)) || find('4x2') || find('2x2') || all.at(-1)
  return found ? [found[0], found[1]] : [4, 4]
}
export const sample: Record<string, Partial<Tile>> = { media: { report: song(1) }, 'now-playing': { report: song(0) } }
const portrait = photoOf('japan-fuji-pagoda', 'Fujiyoshida')

/** An extension's newer release can have something this site's renderer can't draw: then only its own place stays empty. */
class Safe extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  override render() {
    return this.state.failed ? null : this.props.children
  }
}

/** One widget, `width` wide, laid out at the size a display would give it and scaled as a whole. */
export const Thumb = memo(function Thumb({
  w, id, size, look, width, live = true,
}: { w: string; id: string; size: [number, number]; look: Look; width: number; live?: boolean }) {
  const pitch = 80, W = size[0] * pitch - 8, H = size[1] * pitch - 8, scale = width / W
  return (
    <div style={{ width, height: H * scale }}>
      <Safe><Scaled width={W} height={H} scale={scale}>
        <Live tile={{ w, ...sample[w] }} id={id} footprint={size[0] + 'x' + size[1]} look={look} width={W} height={H} pitch={pitch} photo={portrait} inert={!live} />
      </Scaled></Safe>
    </div>
  )
})
/**
 * Behind Full Pages that bring no background: Haku's shader in the look's key colour, light or dark with the look and
 * calm enough to read small text on. The order of its colours differs, so neighbours don't look the same.
 */
function backdropOf(w: string, look: Look) {
  const [base, second, bright, last] = keyRamp(look.keyColor, look.theme) as [string, string, string, string]
  const colors = [base, mix(base, second, 0.8), mix(base, bright, look.theme === 'dark' ? 0.42 : 0.6), last],
    turn = Object.keys(manifests).indexOf(keyOf(w)) % colors.length
  return { type: 'shader', preset: 'meshGradient', colors: [...colors.slice(turn), ...colors.slice(0, turn)], speed: 0 }
}
export const Screen = memo(function Screen({ w, id, look, width, live = false, tall = false }: { w: string; id: string; look: Look; width: number; live?: boolean; tall?: boolean }) {
  const W = tall ? 650 : 1040, H = tall ? 1040 : 650, tile = { w, ...sample[w] } as Omit<Tile, 'at'>, zoom = 100
  const scale = width / W
  return (
    <div style={{ width, height: H * scale }}>
      <Scaled width={W} height={H} scale={scale}>
        <div style={{ position: 'absolute', inset: 0 }}>
          <FullPageBackground tile={tile} id={id} look={look} width={W} height={H} zoom={zoom} photo={portrait} paused page={backdropOf(w, look)} />
        </div>
        <FullPage tile={tile} id={id} look={look} width={W} height={H} zoom={zoom} photo={portrait} inert={!live} />
      </Scaled>
    </div>
  )
})

const CAPTION = 34, GAP = 20
type Item = { w: string; name: string; href?: string }
/** Widgets at their real proportions, each put as high as it fits. */
function pack(items: Item[], cols: number, unit: number) {
  const tops = new Array<number>(cols).fill(0)
  const placed = items.map(item => {
    const size = sizeOf(item.w), [w, r] = size
    // A phone has two columns, and every widget is as wide as one.
    const c = cols === 2 ? 1 : w
    let at = 0
    const topAt = (x: number) => Math.max(...tops.slice(x, x + c))
    for (let x = 0; x <= cols - c; x++) if (topAt(x) < topAt(at) - 0.5) at = x
    const top = topAt(at), width = c * unit - GAP, height = ((r * 80 - 8) / (w * 80 - 8)) * width
    tops.fill(top + height + CAPTION + GAP, at, at + c)
    return { ...item, size, left: at * unit, top, width, height }
  })
  return { placed, height: Math.max(0, ...tops) - GAP }
}
export function Wall({ items, look, id }: { items: Item[]; look: Look; id: string }) {
  const [ref, width] = useBox<HTMLDivElement>()
  const cols = width > 900 ? 12 : width > 620 ? 8 : 2, unit = (width + GAP) / cols
  const { placed, height } = useMemo(() => pack(items, cols, unit), [items, cols, unit])
  return (
    <div ref={ref} className="wall-of" style={{ height: width ? height : undefined }}>
      {/* For search engines and readers without JavaScript, which get no widgets. */}
      {!width && <ul className="wall-names">{items.map(({ w, name, href }) => <li key={w}>{href ? <a href={href}>{name}</a> : name}</li>)}</ul>}
      {width > 0 && placed.map(p => (
        <figure key={p.w} style={{ left: p.left, top: p.top, width: p.width }}>
          <Near height={p.height}>
            <Thumb w={p.w} id={id + '.' + p.w} size={p.size} look={look} width={p.width} />
          </Near>
          <figcaption>{p.href ? <a href={p.href}>{p.name}</a> : p.name}</figcaption>
        </figure>
      ))}
    </div>
  )
}
/** Draws its content only near the window: a page of eighty live widgets is too much for a phone. */
export function Near({ height, children }: { height?: number; children: ReactNode }) {
  const [ref, , near] = useBox<HTMLDivElement>('300px')
  return (
    <div ref={ref} style={{ height }}>
      {near && <Active.Provider value={near}>{children}</Active.Provider>}
    </div>
  )
}

/** On a phone the search stays in reach while the page scrolls, so a new search starts from its first result. */
export function toFirst(finder: HTMLElement | null) {
  requestAnimationFrame(() => {
    if (!finder || getComputedStyle(finder).position !== 'sticky') return
    const over = finder.nextElementSibling!.getBoundingClientRect().top - finder.getBoundingClientRect().bottom
    if (over < 0) scrollBy({ top: over - 4, behavior: 'instant' })
  })
}
