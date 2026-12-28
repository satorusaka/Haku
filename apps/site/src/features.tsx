// What Haku does, as twelve tiles. The six large ones can be used; everything on them is the real renderer on sample data.
import { useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react'
import { Calendar03Icon, CloudIcon, Home01Icon, Image01Icon, RssIcon, ServerStack01Icon, Sofa01Icon, Tick02Icon, Upload03Icon } from '@hugeicons/core-free-icons'
import { StyledSurface, defaultDisplayStyle } from '@haku/renderer-react'
import {
  Active,
  FullPage,
  FullPageBackground,
  Live,
  PageBackground,
  Tiles,
  defaultLook,
  heightFor,
  photoOf,
  reducedMotion,
  sizesOf,
  song,
  useBox,
  type Look,
  type PageSpec,
  type Tile,
} from './haku'
import { GAP, One, solid } from './one'
import { Handle, Ring, onArc } from './studio'
import { WidgetResize, resizeTransition } from '@haku/renderer-react/widgets'
import { Choices, Swatches } from './choices'
import { Accordion, AccordionItem, AccordionPanel, AccordionTrigger, Button, Switch } from './ui'

const Icon = ({ icon, size = 18 }: { icon: IconSvgElement; size?: number }) => <HugeiconsIcon icon={icon} size={size} strokeWidth={1.7} />

/** One tile. Its demo is drawn once it is close to the screen. */
function Feature({
  id,
  title,
  text,
  href,
  large,
  children,
}: {
  id: string
  title: string
  text: string
  href?: string
  large?: boolean
  children: (width: number) => ReactNode
}) {
  const [ref, width, near] = useBox<HTMLDivElement>('400px'),
    [seen, setSeen] = useState(false)
  if (near && !seen) setSeen(true) // it stays from then on, so what you did in it is still there when you scroll back
  return (
    <article className={'feature ' + id} data-large={large || undefined}>
      <div className="demo" ref={ref}>
        {seen && width > 0 && <Active.Provider value={near}>{children(width)}</Active.Provider>}
      </div>
      <h3>{href ? <a href={href}>{title}</a> : title}</h3>
      <p>{text}</p>
    </article>
  )
}
type Spot = [col: number, row: number, cols: number, rows: number]
const board: Record<string, { w: string; spot: Spot }> = {
  clock: { w: 'duet-clock', spot: [0, 0, 4, 2] },
  lamp: { w: 'lamp', spot: [0, 2, 2, 2] },
  fan: { w: 'fan', spot: [4, 0, 2, 2] },
}
const P = 58,
  COLS = 6,
  ROWS = 4
type Drag = { key: string; kind: 'move' | 'size'; x: number; y: number }
/** The board from Studio's editor: drag a widget to move it, or its corner to resize it. An outline shows where it lands. */
function StudioDemo({ width }: { width: number }) {
  const [spots, setSpots] = useState<Record<string, Spot>>(() =>
    Object.fromEntries(Object.entries(board).map(([key, { spot }]) => [key, spot])),
  )
  const [selected, setSelected] = useState('lamp'),
    [changes, setChanges] = useState(0),
    [published, setPublished] = useState(false),
    [drag, setDrag] = useState<Drag | null>(null)
  const start = useRef<[number, number]>([0, 0]),
    scale = Math.min(1, (width - 16) / (COLS * P + GAP))
  const free = (key: string, [c, r, w, h]: Spot) =>
    c >= 0 &&
    r >= 0 &&
    c + w <= COLS &&
    r + h <= ROWS &&
    Object.entries(spots).every(([other, [oc, or, ow, oh]]) => other === key || c + w <= oc || oc + ow <= c || r + h <= or || or + oh <= r)
  const place = (key: string, next: Spot) => {
    if (next.some((n, i) => n !== spots[key]![i]) && free(key, next)) {
      setSpots({ ...spots, [key]: next })
      setChanges(n => n + 1)
      setPublished(false)
    }
  }
  // As in Studio, the widget's supported size nearest the pointer.
  const target = ({ key, kind, x, y }: Drag): Spot => {
    const [c, r, w, h] = spots[key]!
    if (kind === 'move')
      return [Math.max(0, Math.min(COLS - w, c + Math.round(x / P))), Math.max(0, Math.min(ROWS - h, r + Math.round(y / P))), w, h]
    const far = ([cols, rows]: readonly number[]) => Math.hypot(cols! - w - x / P, rows! - h - y / P),
      [cols, rows] = sizesOf(board[key]!.w)
        .filter(([cols, rows]) => c + cols <= COLS && r + rows <= ROWS)
        .reduce((best, size) => (far(size) < far(best) ? size : best), [w, h] as const)
    return [c, r, cols, rows]
  }
  const next = drag && (Math.abs(drag.x) > 3 || Math.abs(drag.y) > 3) ? target(drag) : null
  const handlers = (key: string, kind: Drag['kind']) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      event.stopPropagation()
      event.currentTarget.setPointerCapture(event.pointerId)
      start.current = [event.clientX, event.clientY]
      setSelected(key)
      setDrag({ key, kind, x: 0, y: 0 })
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (drag?.key === key && drag.kind === kind)
        setDrag({ key, kind, x: (event.clientX - start.current[0]) / scale, y: (event.clientY - start.current[1]) / scale })
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      event.stopPropagation()
      if (drag && next) place(key, next)
      setDrag(null)
    },
    onPointerCancel: () => setDrag(null),
  })
  const arrows = (event: KeyboardEvent, act: (x: number, y: number) => void) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
    if (step) {
      event.preventDefault()
      event.stopPropagation()
      act(step[0]!, step[1]!)
    }
  }
  // Arrows grow and shrink one side; where there is no such size, left and right step through the sizes.
  const step = (key: string, x: number, y: number) => {
    const [c, r, w, h] = spots[key]!,
      all = sizesOf(board[key]!.w).filter(size => free(key, [c, r, ...size])),
      to =
        all.find(([cols, rows]) => cols === w + x && rows === h + y) ??
        (y ? undefined : all[all.findIndex(([cols, rows]) => cols === w && rows === h) + x])
    if (to) place(key, [c, r, ...to])
  }
  return (
    <>
      <div className="frame" style={{ width: (COLS * P + GAP) * scale + 16, height: (ROWS * P + GAP) * scale + 16 }}>
        <div className="board" style={{ width: COLS * P + GAP, height: ROWS * P + GAP, transform: `scale(${scale})` }}>
          <span className="guides" style={{ inset: 2, '--step': P + 'px' } as never} />
          <StyledSurface style={{ ...defaultDisplayStyle, surface: 'solid', keyColor: solid.keyColor } as never}>
            {Object.entries(spots).map(([key, spot]) => (
              <Piece
                key={key}
                name={key}
                spot={spot}
                selected={selected === key}
                held={drag?.key === key && drag.kind === 'move' ? drag : undefined}
                outline={drag?.key === key && drag.kind === 'size' && next ? next : undefined}
                move={{
                  ...handlers(key, 'move'),
                  onFocus: () => setSelected(key),
                  onKeyDown: event =>
                    arrows(event, (x, y) => {
                      const [c, r, w, h] = spots[key]!
                      place(key, [c + x, r + y, w, h])
                    }),
                }}
                size={{ ...handlers(key, 'size'), onKeyDown: event => arrows(event, (x, y) => step(key, x, y)) }}
              />
            ))}
          </StyledSurface>
          {next && (
            <span
              className="drop"
              data-under={drag!.kind === 'move' || undefined}
              data-invalid={!free(drag!.key, next) || undefined}
              style={{ left: GAP + next[0] * P, top: GAP + next[1] * P, width: next[2] * P - GAP, height: next[3] * P - GAP }}
            />
          )}
        </div>
      </div>
      <Button
        variant="jade"
        disabled={changes === 0}
        onClick={() => {
          setChanges(0)
          setPublished(true)
        }}
      >
        <Icon icon={published ? Tick02Icon : Upload03Icon} size={16} />
        {published ? 'Published' : 'Publish'}
        {changes > 0 && <small>· {changes}</small>}
      </Button>
    </>
  )
}
function Piece({
  name,
  spot: [c, r, w, h],
  selected,
  held,
  outline,
  move,
  size,
}: {
  name: string
  spot: Spot
  selected: boolean
  held?: Drag
  outline?: Spot
  move: HTMLAttributes<HTMLElement>
  size: HTMLAttributes<HTMLElement>
}) {
  const frame = useRef<HTMLDivElement>(null),
    width = w * P - GAP,
    height = h * P - GAP
  return (
    <div
      className="piece"
      role="group"
      tabIndex={0}
      data-held={held || undefined ? true : undefined}
      aria-label={`${name}, ${w} by ${h}. Arrow keys move it.`}
      // The offset is part of the place, not a transform, so a widget that is let go glides from where it was dropped.
      style={{ left: GAP + c * P + (held?.x ?? 0), top: GAP + r * P + (held?.y ?? 0), width, height }}
      {...move}
    >
      <WidgetResize footprint={w + 'x' + h} follow={frame}>
        <Live
          tile={{ w: board[name]!.w }}
          id={'board.' + name}
          footprint={w + 'x' + h}
          look={solid}
          width={width}
          height={height}
          pitch={P}
          inert
        />
      </WidgetResize>
      <div ref={frame} className="holds">
        {selected && <Ring />}
      </div>
      {selected && (
        <Handle width={(outline?.[2] ?? w) * P - GAP} height={(outline?.[3] ?? h) * P - GAP}>
          <button
            type="button"
            className="grip"
            aria-label={`Resize ${name}`}
            style={{
              translate: onArc(45)
                .map(v => v + 'px')
                .join(' '),
            }}
            {...size}
          />
        </Handle>
      )}
    </div>
  )
}

const offers = [
  { name: 'Uptime Kuma', logo: 'uptime-kuma', w: '~kuma.heartbeats' },
  { name: 'Beszel', logo: 'beszel', w: '~beszel.server' },
  { name: 'Synology', logo: 'synology', w: '~synology.storage' },
  { name: 'AdGuard Home', logo: 'adguard-home', w: '~adguard-home.blocked' },
]
function ExtensionsDemo({ width }: { width: number }) {
  const [installed, setInstalled] = useState(['Uptime Kuma']),
    last = offers.find(({ name }) => name === installed.at(-1)),
    pitch = Math.min(76, (width + GAP) / 4)
  return (
    <div className="discover">
      <div className="got" style={{ height: 2 * pitch - GAP }}>
        {last ? <One key={last.w} w={last.w} id={'ext.' + last.w} cols={4} rows={2} pitch={pitch} /> : null}
      </div>
      <ul>
        {offers.map(({ name, logo }) => {
          const on = installed.includes(name)
          return (
            <li key={name}>
              <img src={`/logos/${logo}.png`} width={22} height={22} alt="" />
              {name}
              <Button
                variant={on ? 'ghost' : 'outline'}
                size="sm"
                data-on={on || undefined}
                aria-pressed={on}
                aria-label={`${on ? 'Remove' : 'Install'} ${name}`}
                onClick={() => setInstalled(list => (on ? list.filter(other => other !== name) : [...list, name]))}
              >
                {on ? 'Installed' : 'Install'}
              </Button>
            </li>
          )
        })}
        <li className="rest">+ more</li>
      </ul>
    </div>
  )
}

const photo = photoOf('japan-fuji-clouds', 'Mount Fuji')
const looks: [string, Partial<Look>][] = [
  ['Glass', { surface: 'glass' }],
  ['Solid', { surface: 'solid' }],
  ['Light', { theme: 'light', surface: 'solid' }],
  ['Tinted', { surface: 'solid', tinted: true }],
]
function ThemesDemo({ width }: { width: number }) {
  const [keyColor, setKeyColor] = useState('#4cd2ab'),
    each = (width - 12) / 2
  const tiles: Tile[] = [{ w: 'stacked', at: [0, 0, 4, 2] }]
  return (
    <>
      <div className="themes">
        {looks.map(([name, change]) => (
          <figure key={name}>
            <div style={{ height: heightFor(4, 2, each, 14) }}>
              <img className="wall" src={photo.src} alt="" />
              <Tiles
                page={{ id: 'look.' + name, name, background: { type: 'photos' }, photo }}
                tiles={tiles}
                cols={4}
                rows={2}
                look={{ ...defaultLook, ...change, keyColor }}
                width={each}
                pad={14}
                inert
              />
            </div>
            <figcaption className="mono">{name}</figcaption>
          </figure>
        ))}
      </div>
      <Swatches look={{ keyColor }} onChange={setKeyColor} />
    </>
  )
}

const kept: Tile[] = [
  { w: 'words', at: [0, 0, 6, 2] },
  { w: 'daily', at: [0, 2, 4, 2] },
  { w: 'up-next', at: [4, 2, 2, 2], days: true },
]
function AwayDemo({ width }: { width: number }) {
  const [on, setOn] = useState(true),
    inner = Math.min(400, width) - 16
  return (
    <div className="away">
      <div className="frame" style={{ width: inner + 16 }}>
        <Tiles
          page={{ id: 'away', name: 'Home', background: null }}
          tiles={kept}
          cols={6}
          rows={4}
          look={solid}
          width={inner}
          pad={10}
          inert
        />
        <span className="notice" role="status" data-shown={!on || undefined}>
          {!on && 'Reconnecting'}
        </span>
      </div>
      <label className="power">
        <Icon icon={ServerStack01Icon} />
        Haku server<em>{on ? 'On' : 'Off'}</em>
        <Switch aria-label="Haku server" checked={on} onCheckedChange={setOn} />
      </label>
    </div>
  )
}

function SizesDemo({ width }: { width: number }) {
  const [size, setSize] = useState('4x2'),
    [cols, rows] = size.split('x').map(Number) as [number, number],
    pitch = Math.min(58, (width + GAP) / 4)
  // The tile glides to its new place in the middle with the same spring that takes it to its new size.
  return (
    <>
      <div className="middle">
        <div className="sized" style={{ width: 4 * pitch - GAP, height: 4 * pitch - GAP }}>
          <div
            style={{
              position: 'absolute',
              left: ((4 - cols) * pitch) / 2,
              top: ((4 - rows) * pitch) / 2,
              transition: `left ${resizeTransition()}, top ${resizeTransition()}`,
            }}
          >
            <One w="media" report={song(2)} id="sizes" cols={cols} rows={rows} pitch={pitch} />
          </div>
        </div>
      </div>
      <Choices
        label="Size"
        value={size}
        options={[
          ['2x2', '2 × 2'],
          ['4x2', '4 × 2'],
          ['4x4', '4 × 4'],
        ]}
        onChange={setSize}
      />
    </>
  )
}

const wide: Record<string, Spot> = {
    'sweep-clock': [0, 0, 2, 2],
    lamp: [2, 0, 2, 2],
    fan: [4, 0, 2, 2],
    daily: [0, 2, 4, 2],
    blind: [4, 2, 2, 2],
  },
  tall: Record<string, Spot> = {
    'sweep-clock': [0, 0, 2, 2],
    lamp: [2, 0, 2, 2],
    daily: [0, 2, 4, 2],
    fan: [0, 4, 2, 2],
    blind: [2, 4, 2, 2],
  }
function RefitDemo() {
  const [shape, setShape] = useState<'wide' | 'tall'>('wide'),
    spots = shape === 'wide' ? wide : tall,
    [c, r] = shape === 'wide' ? [6, 4] : [4, 6],
    scale = 0.56
  return (
    <>
      <div className="middle">
        <div className="refit" style={{ width: (c! * P + GAP) * scale, height: (r! * P + GAP) * scale }}>
          <div style={{ transform: `scale(${scale})`, transformOrigin: '0 0' }}>
            <StyledSurface style={{ ...defaultDisplayStyle, surface: 'solid', keyColor: solid.keyColor } as never}>
              {Object.keys(wide).map(w => {
                const [col, row, cw, ch] = spots[w]!
                return (
                  <div
                    key={w}
                    className="put"
                    style={{ left: GAP + col * P, top: GAP + row * P, width: cw * P - GAP, height: ch * P - GAP }}
                  >
                    <Live
                      tile={{ w }}
                      id={'refit.' + w}
                      footprint={cw + 'x' + ch}
                      look={solid}
                      width={cw * P - GAP}
                      height={ch * P - GAP}
                      pitch={P}
                      inert
                    />
                  </div>
                )
              })}
            </StyledSurface>
          </div>
        </div>
      </div>
      <Choices
        label="Screen"
        value={shape}
        options={[
          ['wide', 'Landscape'],
          ['tall', 'Portrait'],
        ]}
        onChange={setShape}
      />
    </>
  )
}

const strip: (PageSpec & { icon: IconSvgElement })[] = [
  {
    id: 'strip.room',
    name: 'Living room',
    icon: Sofa01Icon,
    background: { type: 'shader', preset: 'meshGradient', colors: ['#1d1633', '#5b3a7a', '#b0627f', '#2a2150'], speed: 0 },
    tiles: [
      { w: 'climate', at: [0, 0, 4, 3] },
      { w: 'lamp', at: [4, 0, 2, 3] },
      { w: 'blind', at: [6, 0, 2, 3], set: { label: 'Blinds' } },
      { w: 'media', at: [0, 3, 4, 2], report: song(3) },
      { w: 'fan', at: [4, 3, 2, 2] },
      { w: 'icon-switch', at: [6, 3, 2, 2], set: { label: 'TV', icon: 'tv' } },
    ],
  },
  {
    id: 'strip.home',
    name: 'Home',
    icon: Home01Icon,
    background: { type: 'shader', preset: 'meshGradient', colors: ['#0d2b45', '#2f7f9e', '#f0b48a', '#17405f'], speed: 0 },
    tiles: [
      { w: 'drift-clock', at: [0, 0, 4, 3] },
      { w: 'up-next', at: [4, 0, 4, 3], days: true },
      { w: 'daily', at: [0, 3, 4, 2] },
      { w: 'shopping', at: [4, 3, 4, 2] },
    ],
  },
  {
    id: 'strip.photos',
    name: 'Photos',
    icon: Image01Icon,
    background: null,
    photo: photoOf('japan-fuji-pagoda', 'Fujiyoshida'),
    full: { w: 'photos' },
    tiles: [],
  },
]
const homeAt = strip.findIndex(page => page.name === 'Home'),
  between = 28
/** A display's pages side by side. They slide through its frame, and it goes back to Home when it is left alone. */
function Pages() {
  const [box, width, near] = useBox<HTMLDivElement>('400px'),
    row = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(false),
    [at, setAt] = useState(homeAt),
    [touched, setTouched] = useState(0)
  if (near && !seen) setSeen(true)
  // The page is laid out at one width and scaled as a whole, so it looks the same on a phone.
  const wide = Math.round(width < 700 ? width * 0.74 : Math.min(620, width * 0.56)),
    laid = width < 700 ? 600 : 760,
    scale = wide / laid,
    height = heightFor(8, 5, laid, 14),
    tall = Math.round(height * scale),
    step = wide + between
  const go = (index: number, behavior: ScrollBehavior = reducedMotion ? 'instant' : 'smooth') =>
    row.current?.scrollTo({ left: index * step, behavior })
  // The same page stays in the frame when the window changes.
  useLayoutEffect(() => {
    if (seen && width > 0) go(at, 'instant')
  }, [seen, step])
  useEffect(() => {
    if (at === homeAt || !near) return
    const back = setTimeout(() => go(homeAt), 8000)
    return () => clearTimeout(back)
  }, [at, near, touched, step])
  return (
    <article className="feature f-pages" data-wide>
      <div className="say">
        <div>
          <h3>Pages</h3>
          <p>Give each display as many as you like, and swipe between them.</p>
        </div>
        <Choices
          label="Page"
          value={strip[at]!.id}
          options={strip.map(({ id, name, icon }) => [id, name, icon])}
          onChange={id => go(strip.findIndex(page => page.id === id))}
        />
      </div>
      <div className="through" ref={box} style={width > 0 ? { height: tall + 48 } : undefined}>
        {seen && width > 0 && (
          <Active.Provider value={near}>
            <div
              className="passing"
              ref={row}
              role="region"
              aria-label="A display’s pages"
              tabIndex={0}
              style={{ gap: between, paddingInline: (width - wide) / 2 }}
              onPointerDown={() => setTouched(n => n + 1)}
              onScroll={event => {
                const now = Math.max(0, Math.min(strip.length - 1, Math.round(event.currentTarget.scrollLeft / step)))
                if (now !== at) setAt(now)
              }}
            >
              {strip.map((page, index) => (
                <div
                  key={page.id}
                  className="sheet"
                  data-current={index === at || undefined}
                  style={{ width: wide, height: tall }}
                  onClick={() => go(index)}
                >
                  <div className="scaled" inert style={{ width: laid, height, transform: `scale(${scale})` }}>
                    <div className="under">
                      {page.full ? (
                        <FullPageBackground tile={page.full} id={page.id} look={solid} width={laid} height={height} zoom={80} photo={page.photo} paused />
                      ) : (
                        <PageBackground page={page} look={solid} width={laid} height={height} paused />
                      )}
                    </div>
                    {page.full ? (
                      <FullPage tile={page.full} id={page.id} look={solid} width={laid} height={height} zoom={80} photo={page.photo} inert />
                    ) : (
                      <Tiles page={page} tiles={page.tiles} cols={8} rows={5} look={solid} width={laid} pad={14} inert />
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className="around" aria-hidden style={{ width: wide, height: tall }} />
          </Active.Provider>
        )}
      </div>
    </article>
  )
}

type Reaction = 'cover' | 'rotate' | 'off'
const rest: Tile[] = [
  { w: 'duet-clock', at: [0, 0, 4, 2] },
  { w: 'lamp', at: [4, 0, 2, 2] },
  { w: 'fan', at: [6, 0, 2, 2] },
  { w: 'daily', at: [0, 2, 4, 2] },
  { w: 'sensor-graph', at: [4, 2, 4, 2] },
]
const turned: Record<'music' | 'event', Tile[]> = {
  music: [
    { w: 'media', at: [0, 0, 4, 4], report: song(1) },
    { w: 'lamp', at: [4, 0, 2, 2] },
    { w: 'blind', at: [6, 0, 2, 2] },
    { w: 'shopping', at: [4, 2, 4, 2] },
  ],
  event: [
    { w: 'up-next', at: [0, 0, 4, 4], days: true },
    { w: 'daily', at: [4, 0, 4, 2] },
    { w: 'shopping', at: [4, 2, 4, 2] },
  ],
}
/** What a display does when something happens: from its Home page to a cover or another page, as in Display settings. */
function Activities() {
  const [ref, width, near] = useBox<HTMLDivElement>('400px'),
    [seen, setSeen] = useState(false)
  const [activity, setActivity] = useState<'music' | 'event'>('music'),
    [reactions, setReactions] = useState<Record<'music' | 'event', Reaction>>({ music: 'cover', event: 'rotate' })
  const reaction = reactions[activity],
    [playing, setPlaying] = useState<{ activity: 'music' | 'event'; reaction: Reaction; on: boolean }>({ activity, reaction, on: false })
  if (near && !seen) setSeen(true)
  // Back to Home first, then to what was picked, so the change can be seen.
  useEffect(() => {
    if (!seen) return
    setPlaying(last => ({ ...last, on: false }))
    const put = setTimeout(() => setPlaying({ activity, reaction, on: false }), 450),
      go = setTimeout(() => setPlaying({ activity, reaction, on: true }), 850)
    return () => {
      clearTimeout(put)
      clearTimeout(go)
    }
  }, [seen, activity, reaction])
  const inner = Math.min(640, width) - 16,
    height = heightFor(8, 4, inner, 10),
    scale = inner / 1100,
    page = { width: 1100, height: height / scale },
    cover = { w: 'now-playing', report: song(1) }
  const shows = playing.on ? playing.reaction : 'off'
  return (
    <article className="feature f-act" data-wide>
      <div className="say">
        <h3>Activities</h3>
        <p>Pick what each display does when music plays or an event starts: show a cover, rotate to a page, or nothing.</p>
        <Choices
          label="Activity"
          value={activity}
          options={[
            ['music', 'Music plays'],
            ['event', 'Event starts'],
          ]}
          onChange={value => setActivity(value as 'music' | 'event')}
        />
        <Choices
          label="What the display does"
          value={reaction}
          options={[
            ['cover', 'Cover'],
            ['rotate', 'Rotate'],
            ['off', 'Off'],
          ]}
          onChange={value => setReactions({ ...reactions, [activity]: value as Reaction })}
        />
      </div>
      <div className="demo" ref={ref}>
        {seen && width > 0 && (
          <Active.Provider value={near}>
            <div className="frame">
              <div className="acts" data-shows={shows} style={{ width: inner, height }}>
                <div className="home">
                  <Tiles
                    page={{ id: 'act.home', name: 'Home', background: null }}
                    tiles={rest}
                    cols={8}
                    rows={4}
                    look={solid}
                    width={inner}
                    pad={10}
                    inert
                  />
                </div>
                <div className="next">
                  <Tiles
                    key={playing.activity}
                    page={{ id: 'act.' + playing.activity, name: 'Page', background: null }}
                    tiles={turned[playing.activity]}
                    cols={8}
                    rows={4}
                    look={solid}
                    width={inner}
                    pad={10}
                    inert
                  />
                </div>
                <div className="over">
                  {playing.activity === 'music' ? (
                    <div className="scaled" style={{ ...page, transform: `scale(${scale})` }}>
                      <div className="under">
                        <FullPageBackground tile={cover} id="act.cover" look={solid} {...page} zoom={104} paused />
                      </div>
                      <FullPage tile={cover} id="act.cover" look={solid} {...page} zoom={104} inert />
                    </div>
                  ) : (
                    <div className="plain">
                      <p>Event starting</p>
                      <strong>Family calendar</strong>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </Active.Provider>
        )}
      </div>
    </article>
  )
}

export function Features() {
  return (
    <section className="ruled" id="features">
      <div className="w head">
        <h2>Features</h2>
      </div>
      <div className="w features">
        <Pages />
        <Feature large id="f-studio" title="Studio" href="#studio" text="Drag widgets into place, and publish when the page is ready.">
          {width => <StudioDemo width={width} />}
        </Feature>
        <Feature large id="f-ext" title="Extensions" href="#pick" text="Add widgets and services from Discover or any GitHub repository.">
          {width => <ExtensionsDemo width={width} />}
        </Feature>
        <Activities />
        <Feature large id="f-themes" title="Themes" text="Glass or Solid, light or dark, in one colour if you like.">
          {width => <ThemesDemo width={width} />}
        </Feature>
        <Feature large id="f-away" title="Stays up when the server is down" text="Displays keep showing their pages.">
          {width => <AwayDemo width={width} />}
        </Feature>
        <Feature id="f-int" title="Integrations" text="Home Assistant, Immich, calendars and weather are built in.">
          {() => (
            <div className="logos">
              <img src="./logos/home-assistant.png" width={44} height={44} alt="Home Assistant" />
              <img src="./logos/immich.png" width={44} height={44} alt="Immich" />
              <span>
                <Icon icon={Calendar03Icon} size={28} />
              </span>
              <span>
                <Icon icon={CloudIcon} size={28} />
              </span>
              <span>
                <Icon icon={RssIcon} size={28} />
              </span>
            </div>
          )}
        </Feature>
        <Feature
          id="f-pair"
          title="Add a screen in seconds"
          text="Open the display address in its browser, then type the code into Studio."
        >
          {() => (
            <div className="opened">
              <p className="mono">
                http://<i className="blank">your-server</i>/display
              </p>
              <div role="img" aria-label="The screen shows a pairing code" className="code">
                <span>XXX</span>
                <span>XXX</span>
              </div>
            </div>
          )}
        </Feature>
        <Feature id="f-sizes" title="A layout for every size" text="A bigger widget shows more instead of stretching.">
          {width => <SizesDemo width={width} />}
        </Feature>
        <Feature id="f-refit" title="Pages refit to a new screen" text="Widgets rearrange once you confirm the new size.">
          {() => <RefitDemo />}
        </Feature>
        <Feature id="f-box" title="Sandboxed extensions" text="They only reach the hosts they name.">
          {() => (
            <ul className="hosts">
              <li>
                Your Uptime Kuma server<em>Allowed</em>
              </li>
              <li data-no>
                Your router<em>Blocked</em>
              </li>
              <li data-no>
                Any other website<em>Blocked</em>
              </li>
            </ul>
          )}
        </Feature>
        <Feature id="f-backup" title="Backup and restore" text="Built in, including moving to another server.">
          {() => (
            <pre className="shell">
              <code>
                <b>$</b> docker compose run --rm backup{'\n\n'}
                <b>$</b> docker compose run --rm restore \{'\n'} haku-<i className="blank">{'<date>'}</i>.dump
              </code>
            </pre>
          )}
        </Feature>
      </div>
    </section>
  )
}

const answers: [string, string][] = [
  ['Do I need Home Assistant?', 'No. Weather, calendars, Immich, Plex and others connect directly.'],
  [
    'How is it different from a Home Assistant dashboard?',
    'Home Assistant is one of the services Haku can show, next to Immich, Plex, your calendars and others. You design pages for each screen in Studio, and publish them when they’re ready.',
  ],
  [
    'What can I use as a display?',
    'Any touchscreen with a current browser, such as a tablet, a wall panel or a touch monitor on a small computer. Screens without touch still work for pages you only look at.',
  ],
  ['Do I need HTTPS?', 'Not at home. With it, displays can also restart while the server is down.'],
  ['Does Haku collect any data?', 'No.'],
  ['Is it free?', 'Yes. It’s open source under the MIT license.'],
]
export function Faq() {
  return (
    <section className="ruled" id="faq">
      <div className="w faq">
        <h2>FAQ</h2>
        <Accordion>
          {answers.map(([question, answer]) => (
            <AccordionItem key={question} value={question}>
              <AccordionTrigger>{question}</AccordionTrigger>
              <AccordionPanel>{answer}</AccordionPanel>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  )
}
