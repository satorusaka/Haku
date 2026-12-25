// A list shown a page at a time (HAK-616): whole rows that fit, and arrows when there are more. The arrows sit under the
// rows unless the layout places a `pager`, so both read the tile's one ListPages. Pages turn on this display only.
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { iconData } from '../display/icons.ts'
import { NamedIconSvg } from '../display/haku-icon.tsx'
import type { Scope } from './model.ts'
import { layoutRect, observeResize, screenScale } from './measure.ts'
import { FadingText } from './motion.tsx'
import { turnDuration } from './motion-tokens.ts'
import { listPages, pageLabel } from './page-model.ts'
import { rowId } from './fitted-list.tsx'

/** A list left on a later page goes back to the first after this long without a touch on its tile. */
export const pageRestMs = 60_000

/** A page on its way out: its rows, and which way the list turns (HAK-674). */
type Turn = { from: number; to: number; step: 1 | -1 }
type Pages = { page: number; starts: number[]; total: number; more: boolean; turn?: Turn; placed: number }

export class ListPages {
  private state: Pages = { page: 0, starts: [0], total: 0, more: false, placed: 0 }
  private readonly listeners = new Set<() => void>()
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  read = () => this.state
  private set(next: Partial<Pages>) {
    this.state = { ...this.state, ...next }
    for (const listener of this.listeners) listener()
  }
  /** The list measured its rows. A page past the new end becomes the last one. */
  measured(starts: number[], total: number, more: boolean) {
    const { state } = this, page = Math.min(state.page, starts.length - 1)
    if (page !== state.page || total !== state.total || more !== state.more || starts.join() !== state.starts.join()) this.set({ starts, total, more, page })
  }
  go(page: number) {
    const { page: last, starts, total } = this.state, next = Math.max(0, Math.min(starts.length - 1, page))
    if (next !== last) this.set({ page: next, turn: { from: starts[last]!, to: starts[last + 1] ?? total, step: next > last ? 1 : -1 } })
  }
  /** The turn's motion is over, unless another began since. */
  settled(turn: Turn) {
    if (this.state.turn === turn) this.set({ turn: undefined })
  }
  /** A pager the layout placed is on the tile; returns how to take it away. */
  place = () => {
    this.set({ placed: this.state.placed + 1 })
    return () => this.set({ placed: this.state.placed - 1 })
  }
}

export const PagesContext = createContext<ListPages>(new ListPages())
const usePages = () => {
  const pages = useContext(PagesContext)
  return [pages, useSyncExternalStore(pages.subscribe, pages.read, pages.read)] as const
}

function Arrow({ name, label, off, onPress }: { name: 'chevron_left' | 'chevron_right'; label: string; off: boolean; onPress: () => void }) {
  return <button type="button" className="hw-control" data-shape="round" data-look="regular" data-size="small" aria-label={label}
    aria-disabled={off || undefined} onClick={() => { if (!off) onPress() }}>
    <NamedIconSvg width="calc(16 * var(--u))" height="calc(16 * var(--u))" paths={iconData(name)?.regular ?? []} />
  </button>
}

/** The count and arrows. `placed`: by the layout, so it leaves no trace while one page holds every row. */
export function Pager({ count = true, locale, path, live, placed }: { count?: boolean; locale: string; path?: string; live: boolean; placed?: boolean }) {
  const [pages, { page, starts, total, more }] = usePages()
  useLayoutEffect(() => placed ? pages.place() : undefined, [pages, placed])
  const single = starts.length < 2
  if (placed && single) return null
  const japanese = locale.startsWith('ja')
  const turn = (step: number) => { if (live) pages.go(page + step) }
  const label = pageLabel(starts[page]! + 1, starts[page + 1] ?? total, total, more, locale)
  return <div className="hw-pager" data-path={path} hidden={single}>
    {count && <span className="hw-pager-count" aria-live="polite"><FadingText text={label}>{fade => <span {...fade}>{label}</span>}</FadingText></span>}
    <span className="hw-pager-arrows">
      <Arrow name="chevron_left" label={japanese ? '前のページ' : 'Previous page'} off={page === 0} onPress={() => turn(-1)} />
      <Arrow name="chevron_right" label={japanese ? '次のページ' : 'Next page'} off={page >= starts.length - 1} onPress={() => turn(1)} />
    </span>
  </div>
}

export function PagedList({ path, rows, more, live, moves, locale, empty, entry }: {
  path: string; rows: { row: Scope; id: string }[]; more: boolean; live: boolean; locale: string
  /** The tile shows movement, so a page slides out; otherwise it goes at once. */
  moves: boolean
  /** Drawn in place of the rows when the list is known to be empty. */
  empty?: ReactNode
  entry: (row: Scope) => ReactNode
}) {
  const root = useRef<HTMLDivElement>(null)
  const [pages, { page, starts, turn, placed }] = usePages()
  const [overflow, setOverflow] = useState(false)
  const total = rows.length
  useLayoutEffect(() => {
    const box = root.current
    if (!box) return
    const measure = () => {
      const items = Array.from(box.querySelectorAll<HTMLElement>(':scope > .hw-entry'))
      const foot = box.querySelector<HTMLElement>(':scope > .hw-pager')
      const was = [...items, ...(foot ? [foot] : [])].map(element => [element, element.hidden] as const)
      for (const [element] of was) element.hidden = false
      const scale = screenScale(box), tall = (element: Element) => layoutRect(element, scale).height
      const heights = items.map(tall), room = tall(box), pager = foot ? tall(foot) : 0
      for (const [element, hidden] of was) element.hidden = hidden
      const next = listPages(heights, room, pager)
      setOverflow(heights.some(height => height > room - (next.length > 1 ? pager : 0) + 0.5))
      pages.measured(next, total, more)
    }
    measure()
    const disconnect = observeResize(box, measure)
    document.fonts?.addEventListener('loadingdone', measure)
    return () => { disconnect(); document.fonts?.removeEventListener('loadingdone', measure) }
  }, [pages, rows, total, more, placed])
  useEffect(() => {
    const tile = root.current?.closest('.hw')
    if (!page || !tile) return
    let timer: ReturnType<typeof setTimeout>
    const wait = () => { clearTimeout(timer); timer = setTimeout(() => pages.go(0), pageRestMs) }
    wait()
    tile.addEventListener('pointerdown', wait)
    tile.addEventListener('keydown', wait)
    return () => { clearTimeout(timer); tile.removeEventListener('pointerdown', wait); tile.removeEventListener('keydown', wait) }
  }, [pages, page])
  // The leaving rows lie over the arriving ones, each where it was, and both slide by the list's width (fitted-list.css).
  useLayoutEffect(() => {
    const box = root.current
    if (!box || !turn) return
    const scale = screenScale(box)
    let top = 0
    for (const row of Array.from(box.querySelectorAll<HTMLElement>(':scope > .hw-entry[data-leaving]'))) {
      row.style.top = `${top}px`
      top += layoutRect(row, scale).height
    }
    const timer = setTimeout(() => pages.settled(turn), turnDuration)
    return () => clearTimeout(timer)
  }, [pages, turn])
  const from = starts[page] ?? 0, to = starts[page + 1] ?? total
  return <div className="hw-list" ref={root} data-path={path} data-paged data-page={page + 1} data-pages={starts.length} data-turning={turn && (turn.step > 0 ? 'next' : 'previous')}
    data-visible={empty === undefined ? to - from : 0} data-total={total} data-overflow={overflow}>
    {empty !== undefined ? <div className="hw-list-empty">{empty}</div> : <>
      {rows.map(({ row, id }, index) => {
        const shown = index >= from && index < to, leaving = moves && !shown && !!turn && index >= turn.from && index < turn.to
        return <div className="hw-entry" key={id} id={rowId(row)} hidden={!shown && !leaving} inert={leaving} data-leaving={leaving || undefined}>{entry(row)}</div>
      })}
      {!placed && <Pager locale={locale} live={live} />}
    </>}
  </div>
}
