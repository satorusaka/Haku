import { useEffect, useRef, useState, type ReactNode } from 'react'
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react'
import {
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Copy01Icon,
  Github01Icon,
  Home03Icon,
  ReplayIcon,
  KitchenUtensilsIcon,
  ServerStack01Icon,
  Tick02Icon,
  Tv01Icon,
} from '@hugeicons/core-free-icons'
import {
  album,
  Active,
  Bezel,
  FullPage,
  FullPageBackground,
  Live,
  PageBackground,
  Scaled,
  Tiles,
  defaultLook,
  heightFor,
  photoOf,
  reducedMotion,
  setReport,
  song,
  useBox,
  useDisplay,
  useReports,
  reportOf,
  type Look,
  type Tile,
} from './haku'
import { Studio } from './studio'
import { Faq, Features } from './features'
import { Button, ButtonLink, Seg, Slider, Toggle } from './ui'

const docs = 'https://docs.hakudisplay.dev',
  repo = 'https://github.com/satorusaka/Haku'
const Icon = ({ icon, size = 18 }: { icon: IconSvgElement; size?: number }) => <HugeiconsIcon icon={icon} size={size} strokeWidth={1.6} />

export function Mark({ size = 28 }: { size?: number }) {
  return <img src="/favicon.svg" width={size} height={size} alt="" />
}
export function Nav() {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const look = () => setScrolled(scrollY > 12)
    look()
    addEventListener('scroll', look, { passive: true })
    return () => removeEventListener('scroll', look)
  }, [])
  return (
    <nav className="nav" data-scrolled={scrolled || undefined} aria-label="Main">
      <div className="w">
        <a className="brand" href="#top">
          <Mark />
          Haku
        </a>
        <span className="links">
          <a href="#pick">Widgets</a>
          <a href="#pick">Extensions</a>
          <a href={repo + '/blob/main/CHANGELOG.md'}>Changelog</a>
          <a href={docs}>Docs</a>
        </span>
        <span className="right">
          <a className="gh" href={repo} aria-label="Haku on GitHub">
            <Icon icon={Github01Icon} size={20} />
          </a>
          <ButtonLink variant="jade" href="#install">
            Install Haku
          </ButtonLink>
        </span>
      </div>
    </nav>
  )
}

export function Copy({ text, label = 'Copy', onCopy }: { text: string; label?: string; onCopy?: () => void }) {
  const [done, setDone] = useState(false)
  return (
    <Button
      variant="ghost"
      size="icon"
      className="copy"
      aria-label={done ? 'Copied' : label}
      onClick={() => {
        onCopy?.()
        navigator.clipboard
          ?.writeText(text)
          .then(() => {
            setDone(true)
            setTimeout(() => setDone(false), 1600)
          })
          .catch(() => {})
      }}
    >
      <Icon icon={done ? Tick02Icon : Copy01Icon} />
    </Button>
  )
}

export function Intro() {
  return (
    <div className="w intro">
      <h1>Self-hosted smart displays</h1>
      <p>
        Home Assistant, Immich, Jellyfin, your calendars and more on any touchscreen with a browser.{' '}
        <span style={{ whiteSpace: 'nowrap' }}>Open source, runs in Docker.</span>
      </p>
      <div className="actions">
        <ButtonLink variant="jade" size="xl" href="#install">
          Install Haku
        </ButtonLink>
        <ButtonLink variant="outline" size="xl" href={repo}>
          <Icon icon={Github01Icon} />
          View on GitHub
        </ButtonLink>
      </div>
    </div>
  )
}

const fetchCompose = 'curl -fsSLO https://github.com/satorusaka/Haku/releases/latest/download/compose.yaml',
  up = 'docker compose up -d --wait'
function InstallLine() {
  return (
    <div className="strip">
      <div className="w">
        <code tabIndex={0}>
          <span>
            <b>$</b> {fetchCompose}
          </span>
          <span>
            <b>$</b> {up}
          </span>
        </code>
        <Copy text={fetchCompose + '\n' + up} label="Copy both commands" />
        <span className="mono">v0.3.0</span>
        <span className="mono wide">MIT license</span>
        <a href="#install">All install steps</a>
      </div>
    </div>
  )
}

const T = (w: string, col: number, row: number, cols: number, rows: number, rest: Partial<Tile> = {}): Tile => ({
  w,
  at: [col, row, cols, rows],
  ...rest,
})
const uses: { id: string; icon: IconSvgElement; title: string; with: string[]; tiles: Tile[]; phone: Tile[]; key: string }[] = [
  {
    id: 'control',
    icon: Home03Icon,
    title: 'Control the house',
    with: ['Home Assistant'],
    key: '#4cd2ab',
    tiles: [
      T('climate', 0, 0, 4, 4),
      T('lamp', 4, 0, 2, 4, { id: 'l' }),
      T('blind', 6, 0, 2, 2, { id: 'b' }),
      T('garage', 6, 2, 2, 2, { id: 'g' }),
    ],
    phone: [T('climate', 0, 0, 4, 2), T('lamp', 0, 2, 2, 2, { id: 'l' }), T('blind', 2, 2, 2, 2, { id: 'b' })],
  },
  {
    id: 'watch',
    icon: ServerStack01Icon,
    title: 'Watch the home lab',
    with: ['Beszel', 'Uptime Kuma', 'Arcane', 'Synology', 'AdGuard Home'],
    key: '#54d8f4',
    tiles: [
      T('~kuma.heartbeats', 0, 0, 4, 4),
      T('~synology.nas', 4, 0, 4, 2),
      T('~kuma.service', 4, 2, 2, 2),
      T('~adguard-home.protection', 6, 2, 2, 2),
    ],
    phone: [T('~synology.nas', 0, 0, 4, 2), T('~kuma.service', 0, 2, 2, 2), T('~adguard-home.protection', 2, 2, 2, 2)],
  },
  {
    id: 'cook',
    icon: KitchenUtensilsIcon,
    title: 'Run the kitchen',
    with: ['iCloud', 'Nextcloud', 'Weather'],
    key: '#ffb330',
    tiles: [T('three-days', 0, 0, 5, 4, { days: true }), T('shopping', 5, 0, 3, 2, { id: 's' }), T('daily', 5, 2, 3, 2)],
    phone: [T('shopping', 0, 0, 4, 2, { id: 's' }), T('daily', 0, 2, 4, 2)],
  },
  {
    id: 'film',
    icon: Tv01Icon,
    title: 'Pick a film',
    with: ['Plex', 'Jellyfin', 'Emby', 'Seerr'],
    key: '#ffb330',
    tiles: [T('~plex.recent', 0, 0, 4, 4), T('~plex.continue', 4, 0, 4, 2), T('~seerr.pending', 4, 2, 4, 2)],
    phone: [T('~plex.recent', 0, 0, 4, 2), T('~seerr.pending', 0, 2, 4, 2)],
  },
]
function Use({ use, current, shown, onSelect }: { use: (typeof uses)[number]; current: boolean; shown: boolean; onSelect: () => void }) {
  const [ref, width] = useBox<HTMLDivElement>()
  const phone = width > 0 && width < 520,
    cols = phone ? 4 : 8,
    tiles = phone ? use.phone : use.tiles,
    rows = Math.max(...tiles.map(({ at }) => at[1] + at[3]))
  return (
    <article
      className="use"
      aria-label={use.title}
      data-current={current || undefined}
      style={{ '--key': use.key } as never}
      onClick={current ? undefined : onSelect}
    >
      <h2>{use.title}</h2>
      <p>{use.with.join(', ')}</p>
      <div className="grid" ref={ref} inert={!current} style={{ minHeight: width ? heightFor(cols, rows, width, 0) : 260 }}>
        {shown && width > 0 && (
          <Active.Provider value={current}>
            <Tiles
              page={{ id: use.id, name: use.title, background: null }}
              tiles={tiles}
              cols={cols}
              rows={rows}
              look={{ ...defaultLook, surface: 'solid', keyColor: use.key }}
              width={width}
            />
          </Active.Provider>
        )}
      </div>
    </article>
  )
}
/** The uses as a row of cards. It plays through once while it is in view, and stops as soon as someone takes over. */
function Uses() {
  const [ref, width, near] = useBox<HTMLDivElement>('300px'),
    [bar, , seen] = useBox<HTMLDivElement>('0px')
  const [at, setAt] = useState(0),
    [playing, setPlaying] = useState(!reducedMotion),
    [ended, setEnded] = useState(false),
    [drawn, setDrawn] = useState(false)
  // All four from the start, so a card that comes in from the side already has its widgets.
  if (near && !drawn) setDrawn(true)
  const last = uses.length - 1,
    card = width < 720 ? Math.min(320, width * 0.78) : Math.min(1080, width * 0.8)
  const go = (i: number) => {
    const track = ref.current!,
      to = track.children[i] as HTMLElement
    setAt(i)
    track.scrollTo({ left: to.offsetLeft - (width - to.offsetWidth) / 2, behavior: reducedMotion ? 'instant' : 'smooth' })
  }
  const settle = useRef(0)
  const scrolled = () => {
    clearTimeout(settle.current)
    settle.current = window.setTimeout(() => {
      const track = ref.current
      if (!track) return
      const mid = track.scrollLeft + track.clientWidth / 2,
        gaps = [...track.children].map(c => Math.abs((c as HTMLElement).offsetLeft + (c as HTMLElement).offsetWidth / 2 - mid))
      setAt(gaps.indexOf(Math.min(...gaps)))
    }, 90)
  }
  const stop = () => setPlaying(false),
    pick = (i: number) => {
      stop()
      setEnded(false)
      go(i)
    }
  const filled = () => {
    if (at < last) go(at + 1)
    else {
      stop()
      setEnded(true)
    }
  }
  const toggle = () => {
    if (playing) return stop()
    if (at === last) go(0)
    setEnded(false)
    setPlaying(true)
  }
  return (
    <section className="uses" aria-label="What Haku can show" aria-roledescription="carousel">
      <div
        className="track"
        ref={ref}
        onScroll={scrolled}
        onPointerDown={stop}
        onWheel={event => {
          if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) stop()
        }}
        onFocus={stop}
        style={{ '--slide': card + 'px' } as never}
      >
        {uses.map((use, i) => (
          <Use key={use.id} use={use} current={i === at} shown={drawn} onSelect={() => pick(i)} />
        ))}
      </div>
      <div className="player" ref={bar}>
        <div className="dots" role="group" aria-label="Choose a card">
          {uses.map((use, i) => (
            <button key={use.id} type="button" aria-label={use.title} aria-current={i === at || undefined} onClick={() => pick(i)}>
              <span>
                {i === at &&
                  (playing ? (
                    <i key={at} className="fill" style={{ animationPlayState: seen ? 'running' : 'paused' }} onAnimationEnd={filled} />
                  ) : (
                    <i />
                  ))}
              </span>
            </button>
          ))}
        </div>
        <button type="button" className="play" aria-label={playing ? 'Pause' : ended ? 'Play again' : 'Play'} onClick={toggle}>
          {ended && !playing ? (
            <Icon icon={ReplayIcon} size={20} />
          ) : (
            <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">
              {playing ? (
                <path d="M4 3h3.4v12H4zM10.6 3H14v12h-3.4z" />
              ) : (
                <path d="M5 3.2v11.6a.8.8 0 0 0 1.2.7l9.3-5.8a.8.8 0 0 0 0-1.4L6.2 2.5a.8.8 0 0 0-1.2.7z" />
              )}
            </svg>
          )}
        </button>
      </div>
    </section>
  )
}

const valley = photoOf('japan-fuji-pagoda', 'Fujiyoshida')
const fulls: { name: string; w: string; extra?: object; photo?: typeof valley; key?: string; background?: object }[] = [
  { name: 'Photos', w: 'photos', photo: valley },
  { name: 'Weather', w: 'weather-1', extra: { slots: { first: 'sunset', second: 'indoors' } } },
  { name: 'Now playing', w: 'now-playing', extra: { report: song(1) } },
  { name: 'Today', w: 'day-timeline' },
  {
    name: 'Clock',
    w: 'stacked',
    key: '#ff7a45',
    background: { type: 'shader', preset: 'grainGradient', colors: ['#170a12', '#4a1a2c', '#96402c', '#1d0d19'], speed: 0 },
  },
  { name: 'To-do list', w: 'to-do-page', key: '#a9b8ff', background: { type: 'solid', color: '#1f2a5c' } },
]
const landscape = [1100, 720, 104] as const,
  upright = [400, 740, 100] as const
function Slide({
  item,
  shown,
  scale,
  current,
  size: [FW, FH, zoom],
}: {
  size: readonly [number, number, number]
  item: (typeof fulls)[number]
  shown: boolean
  scale: number
  current: boolean
}) {
  const [step, setStep] = useState(0),
    photo = step ? album[(step + 1) % album.length] : item.photo
  const tile = { w: item.w, ...item.extra },
    look: Look = { ...defaultLook, keyColor: item.key ?? '#4cd2ab' },
    id = 'full.' + item.w
  return (
    <figure className="slide" aria-label={item.name}>
      <Bezel>
        <div style={{ height: FH * scale }}>
          {shown && (
            <div className="scaled" style={{ width: FW, height: FH, transform: `scale(${scale})` }}>
              <div className="under">
                {item.background ? (
                  <PageBackground page={{ background: item.background }} look={look} width={FW} height={FH} paused />
                ) : (
                  <FullPageBackground tile={tile} id={id} look={look} width={FW} height={FH} zoom={zoom} photo={photo} paused />
                )}
              </div>
              <Active.Provider value={current}>
                <FullPage
                  tile={tile}
                  id={id}
                  look={look}
                  width={FW}
                  height={FH}
                  zoom={zoom}
                  photo={photo}
                  nextPhoto={() => setStep(n => n + 1)}
                  inert={!current}
                />
              </Active.Provider>
            </div>
          )}
        </div>
      </Bezel>
    </figure>
  )
}
function FullPages() {
  const [ref, width, near] = useBox<HTMLDivElement>('500px'),
    [at, setAt] = useState(0)
  const phone = width > 0 && width < 720,
    size = phone ? upright : landscape,
    slide = phone ? Math.min(320, width * 0.78) : Math.min(900, width * 0.84),
    scale = Math.max(0.1, (slide - (phone ? 14 : 20)) / size[0])
  const tabs = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const row = tabs.current!,
      tab = row.querySelector<HTMLElement>('[data-checked]')
    if (tab) row.scrollTo({ left: tab.offsetLeft - row.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2, behavior: 'smooth' })
  }, [at])
  const go = (i: number) => {
    const track = ref.current!
    const to = track.children[i] as HTMLElement
    track.scrollTo({ left: to.offsetLeft - (width - to.offsetWidth) / 2, behavior: 'smooth' })
  }
  const scrolled = () => {
    const track = ref.current!
    const mid = track.scrollLeft + width / 2
    let best = 0,
      gap = 1e9
    ;[...track.children].forEach((c, i) => {
      const el = c as HTMLElement,
        d = Math.abs(el.offsetLeft + el.offsetWidth / 2 - mid)
      if (d < gap) {
        gap = d
        best = i
      }
    })
    setAt(best)
  }
  return (
    <section className="ruled full">
      <div className="w head">
        <div>
          <h2>Full-screen widgets</h2>
          <p>Photos, weather, music and more, each on a page designed for the whole screen.</p>
        </div>
        <div className="tabs" ref={tabs}>
          <Button variant="ghost" size="icon-lg" className="arrow" aria-label="Previous" disabled={at === 0} onClick={() => go(at - 1)}>
            <Icon icon={ArrowLeft01Icon} />
          </Button>
          <Seg
            label="Full-screen widgets"
            value={fulls[at]!.name}
            options={fulls.map(f => [f.name, f.name])}
            onChange={name => go(fulls.findIndex(f => f.name === name))}
          />
          <Button
            variant="ghost"
            size="icon-lg"
            className="arrow"
            aria-label="Next"
            disabled={at === fulls.length - 1}
            onClick={() => go(at + 1)}
          >
            <Icon icon={ArrowRight01Icon} />
          </Button>
        </div>
      </div>
      <div
        className="track"
        ref={ref}
        onScroll={scrolled}
        tabIndex={0}
        role="region"
        aria-label="Full Page widgets"
        style={{ '--slide': slide + 'px' } as never}
      >
        {fulls.map((f, i) => (
          <Slide key={f.name} item={f} current={near && i === at} shown={near && Math.abs(i - at) < 3} scale={scale} size={size} />
        ))}
      </div>
    </section>
  )
}

type Offer = [w: string, sizes: string[], rest?: Partial<Tile>]
const services: { name: string; logo?: string; tiles: Offer[] }[] = [
  {
    name: 'Home Assistant',
    logo: 'home-assistant',
    tiles: [
      ['climate', ['4x4']],
      ['lamp', ['2x4', '2x2']],
      ['fan', ['2x2']],
      ['blind', ['2x2']],
    ],
  },
  {
    name: 'Immich',
    logo: 'immich',
    tiles: [
      ['photos', ['4x4', '2x2', '4x2'], { set: { caption: true } }],
      ['immich.library', ['2x2', '4x2']],
      ['immich.months', ['4x2', '2x2']],
    ],
  },
  {
    name: 'Plex',
    logo: 'plex',
    tiles: [
      ['~plex.recent', ['4x2', '2x2']],
      ['~plex.watching', ['2x2', '4x2']],
    ],
  },
  {
    name: 'Jellyfin',
    logo: 'jellyfin',
    tiles: [
      ['~jellyfin.continue', ['4x2', '2x2']],
      ['~jellyfin.library', ['2x2']],
    ],
  },
  {
    name: 'Beszel',
    logo: 'beszel',
    tiles: [
      ['~beszel.server', ['4x2', '2x2']],
      ['~beszel.containers', ['4x2']],
    ],
  },
  {
    name: 'Uptime Kuma',
    logo: 'uptime-kuma',
    tiles: [
      ['~kuma.heartbeats', ['4x2', '2x2']],
      ['~kuma.headline', ['2x2', '2x1']],
    ],
  },
  {
    name: 'AdGuard Home',
    logo: 'adguard-home',
    tiles: [
      ['~adguard-home.blocked', ['4x2', '2x2']],
      ['~adguard-home.protection', ['2x2']],
    ],
  },
  {
    name: 'Synology',
    logo: 'synology',
    tiles: [
      ['~synology.storage', ['4x2', '2x2']],
      ['~synology.drives', ['2x2']],
    ],
  },
  {
    name: 'Arcane',
    logo: 'arcane',
    tiles: [
      ['~arcane.updates', ['2x2', '4x2']],
      ['~arcane.stacks', ['4x2']],
    ],
  },
  {
    name: 'qui',
    logo: 'qui',
    tiles: [
      ['~qui.speed', ['4x2', '2x2']],
      ['~qui.downloads', ['4x2']],
    ],
  },
  {
    name: 'Seerr',
    logo: 'seerr',
    tiles: [
      ['~seerr.trending', ['4x2']],
      ['~seerr.stats', ['2x2']],
    ],
  },
]
/** Fills the page: the chosen services take turns, each widget at the first of its sizes that fits. */
function arrange(chosen: typeof services, cols: number, rows: number): Tile[] {
  const taken = Array.from({ length: rows }, () => Array<boolean>(cols).fill(false)),
    placed: Tile[] = []
  const fits = (c: number, r: number, w: number, h: number) =>
    c + w <= cols &&
    r + h <= rows &&
    Array.from({ length: h }).every((_, y) => Array.from({ length: w }).every((_, x) => !taken[r + y]![c + x]))
  for (let turn = 0; turn < 4; turn++)
    for (const service of chosen) {
      const offer = service.tiles[turn]
      if (!offer) continue
      search: for (const size of offer[1]) {
        if (cols === 4 && offer[0] === 'photos' && size === '4x4') continue
        const [w, h] = size.split('x').map(Number) as [number, number]
        for (let r = 0; r + h <= rows; r++)
          for (let c = 0; c + w <= cols; c++)
            if (fits(c, r, w, h)) {
              for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) taken[r + y]![c + x] = true
              placed.push({ w: offer[0], at: [c, r, w, h], id: offer[0], ...offer[2] })
              break search
            }
      }
    }
  return placed
}
function Pick() {
  const [chosen, setChosen] = useState(['Home Assistant', 'Immich', 'Plex', 'Beszel'])
  const [ref, width, near] = useBox<HTMLDivElement>()
  const cols = 12,
    rows = 6,
    pad = 20,
    display = useDisplay(width, cols, rows, pad)
  const tiles = arrange(
      services.filter(s => chosen.includes(s.name)),
      cols,
      rows,
    ),
    height = width ? display.height * display.scale : undefined
  const pitch = (display.width - 2 * pad + 8) / cols,
    photo = photoOf('japan-city-sunset', 'Tokyo')
  return (
    <section className="ruled pick" id="pick">
      <div className="w head">
        <div>
          <h2>Start with what you run</h2>
        </div>
      </div>
      <div className="w">
        <div className="chips" role="group" aria-label="Services">
          {services.map(({ name, logo }) => (
            <Toggle
              key={name}
              variant="outline"
              size="lg"
              pressed={chosen.includes(name)}
              onPressedChange={() => setChosen(c => (c.includes(name) ? c.filter(n => n !== name) : [...c, name]))}
            >
              <img src={`/logos/${logo}.png`} width={20} height={20} alt="" />
              {name}
            </Toggle>
          ))}
          <span className="rest">+ more</span>
        </div>
        <div className="bezel">
          <div className="screen" ref={ref} style={{ height }}>
            {near && width > 0 && (
              <>
                <img className="wall" src={photo.src} alt="" />
                <Active.Provider value={near}>
                  <Scaled {...display}>
                    <Surface>
                      {tiles.map(tile => {
                        const [c, r, w, h] = tile.at
                        return (
                          <div
                            key={tile.id}
                            className="put"
                            style={{ left: pad + c * pitch, top: pad + r * pitch, width: w * pitch - 8, height: h * pitch - 8 }}
                          >
                            <Live
                              tile={tile}
                              id={'pick.' + tile.id}
                              footprint={w + 'x' + h}
                              look={defaultLook}
                              width={w * pitch - 8}
                              height={h * pitch - 8}
                              pitch={pitch}
                              photo={album[0]}
                              backdrop="dark"
                            />
                          </div>
                        )
                      })}
                    </Surface>
                  </Scaled>
                </Active.Provider>
                {!tiles.length && <p className="none">Choose a service</p>}
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
import { StyledSurface, defaultDisplayStyle } from '@haku/renderer-react'
const glass = { ...defaultDisplayStyle, surface: defaultLook.surface, keyColor: '#4cd2ab' } as never
function Surface({ children }: { children: ReactNode }) {
  return <StyledSurface style={glass}>{children}</StyledSurface>
}

const code = `import { caption, gauge, input, stack, value, widget }
  from 'haku-sdk/widgets'

const sensor = input('sensor', 'sensor.number.v1')
const reading = sensor.field('value')

export default widget('demo.humidity', '1.0.0', 'Humidity', [sensor], {
  '2x2': stack({ axis: 'vertical', align: 'stretch', gap: 6, fill: true },
    caption('Humidity'),
    gauge(reading, { in: [0, 100], style: 'arc', center: { digits: 0 } })),
  '4x1': stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 6, fill: true },
    stack({ axis: 'horizontal', align: 'baseline', justify: 'between' },
      caption('Humidity'), value(reading, { unit: '%', digits: 0 })),
    gauge(reading, { in: [0, 100], style: 'ticks', count: 48 })),
})`
const colour = (text: string) =>
  text.split(/('[^']*'|\b(?:import|from|const|export|default|true)\b|\b\d+\b)/).map((part, i) =>
    i % 2 ? (
      <span key={i} className={part[0] === "'" ? 's' : /\d/.test(part) ? 'n' : 'k'}>
        {part}
      </span>
    ) : (
      part
    ),
  )
const moduleCode = `import { defineRuntimeModule } from 'haku-sdk/runtime'

export const { catalog, refresh } = defineRuntimeModule({
  async catalog(ctx) {
    return [{ key: 'bathroom', label: 'Bathroom',
      capabilities: ['sensor.number.v1'] }]
  },
  async refresh(ctx, keys) {
    const reply = await ctx.fetch(ctx.settings.address + '/humidity')
    const { value } = await reply.json()
    return keys.map(key => ({ key, capability: 'sensor.number.v1',
      value: { value, unit: '%' } }))
  },
})`
const facts: [string, ReactNode][] = [
  ['Isolation', 'Its own process, in QuickJS on WebAssembly. No Node, files or environment variables.'],
  ['Network', 'Only the hosts it declares. Haku checks every request.'],
  ['Secrets', 'Encrypted, and only sent to the hosts they are for.'],
  ['Connects by', 'HTTP, WebSocket, MQTT, TCP and UDP, with API keys or OAuth.'],
  ['Limits', '48 MB of memory and 15 seconds a call.'],
  [
    'Testing',
    <>
      <code>npx haku dev</code> runs it in the same sandbox.
    </>,
  ],
]
function Build() {
  useReports()
  const [ref, width, near] = useBox<HTMLDivElement>()
  const level = reportOf('build.a', 'sensor')?.value ?? 58,
    look: Look = { ...defaultLook, surface: 'solid' },
    pitch = Math.min(96, (width || 380) / 4.4)
  const set = (value: number) => {
    setReport('build.a', 'sensor', { value })
    setReport('build.b', 'sensor', { value })
  }
  return (
    <section className="ruled">
      <div className="w head">
        <div>
          <h2>Write your own extension</h2>
          <p>Widgets and integrations, in TypeScript.</p>
        </div>
      </div>
      <div className="w build">
        <div className="say">
          <h3>Widgets</h3>
          <p>Describe the layout for each size. Haku draws it.</p>
          <pre tabIndex={0}>
            <code>{colour(code)}</code>
          </pre>
        </div>
        <div className="result" ref={ref}>
          {near && width > 0 && (
            <Surface2 look={look}>
              {(
                [
                  ['a', 2, 2],
                  ['b', 4, 1],
                ] as const
              ).map(([id, c, r]) => (
                <div key={id} style={{ width: c * pitch - 8, height: r * pitch - 8 }}>
                  <Live
                    tile={{ w: 'demo.humidity' }}
                    id={'build.' + id}
                    footprint={c + 'x' + r}
                    look={look}
                    width={c * pitch - 8}
                    height={r * pitch - 8}
                    pitch={pitch}
                  />
                </div>
              ))}
            </Surface2>
          )}
          <div className="mono sensor">
            Sensor value
            <Slider getAriaLabel={() => 'Sensor value'} value={level} onValueChange={value => set(Number(value))} />
          </div>
        </div>
      </div>
      <div className="w build second">
        <div className="say">
          <h3>Integrations</h3>
          <p>One module connects a service or device. Haku runs it in a sandbox.</p>
          <pre tabIndex={0}>
            <code>{colour(moduleCode)}</code>
          </pre>
          <a className="more" href={docs + '/docs/extend'}>
            Read the SDK docs
          </a>
        </div>
        <dl className="facts">
          {facts.map(([name, text]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}
function Surface2({ look, children }: { look: Look; children: ReactNode }) {
  return (
    <StyledSurface style={{ ...defaultDisplayStyle, surface: look.surface, keyColor: look.keyColor } as never} className="pair">
      {children}
    </StyledSurface>
  )
}

/** Three rooms at true proportions. The display's four corners in the picture, in percent, clockwise from the top left. */
type Scene = {
  id: string
  alt: string
  title: string
  corners: [x: number, y: number][]
  size: [width: number, height: number]
  grid: number
  cols: number
  rows: number
  key: string
  photo?: ReturnType<typeof photoOf>
  tiles: Tile[]
}
const scenes: Scene[] = [
  {
    id: 'kitchen',
    title: 'Kitchen',
    alt: 'A tablet on a green kitchen wall, above a wooden counter with a mug and a bowl of fruit, showing the calendar, the shopping list and the weather',
    corners: [
      [37.518, 14.606],
      [66.944, 14.606],
      [66.944, 53.432],
      [37.518, 53.432],
    ],
    size: [800, 540],
    grid: 800,
    cols: 8,
    rows: 5,
    key: '#ffb330',
    photo: photoOf('japan-blossom', 'Shinjuku'),
    tiles: [T('up-next', 0, 0, 4, 5, { days: true }), T('shopping', 4, 0, 4, 3, { id: 's' }), T('daily', 4, 3, 4, 2)],
  },
  {
    id: 'hallway',
    title: 'Hallway',
    alt: 'An upright tablet on a clay wall in evening light, beside a vase of dried stems, showing an analog clock, a lamp and the garage door',
    corners: [
      [28.294, 17.357],
      [57.12, 17.357],
      [57.12, 54.678],
      [28.294, 54.678],
    ],
    size: [440, 661],
    grid: 440,
    cols: 4,
    rows: 6,
    key: '#ff9a62',
    photo: photoOf('japan-city-night', 'Tokyo'),
    tiles: [T('dress-clock', 0, 0, 4, 4), T('lamp', 0, 4, 2, 2, { id: 'l' }), T('garage', 2, 4, 2, 2, { id: 'g' })],
  },
  {
    id: 'shelf',
    title: 'Home lab',
    alt: 'A small monitor on a wooden shelf between a plant and a small server, showing server load, uptime, containers, downloads and storage',
    corners: [
      [27.357, 37.763],
      [64.87, 37.763],
      [64.87, 67.927],
      [27.357, 67.927],
    ],
    size: [1200, 750],
    grid: 1200,
    cols: 12,
    rows: 7,
    key: '#54d8f4',
    tiles: [
      T('~kuma.heartbeats', 0, 0, 4, 3),
      T('~beszel.server', 0, 3, 4, 2),
      T('~synology.storage', 0, 5, 4, 2),
      T('~beszel.servers', 4, 0, 4, 3),
      T('~beszel.containers', 4, 3, 4, 2),
      T('~qui.speed', 4, 5, 4, 2),
      T('~adguard-home.blocked', 8, 0, 4, 2),
      T('~arcane.updates', 8, 2, 2, 2),
      T('~kuma.service', 10, 2, 2, 2),
      T('~arcane.stacks', 8, 4, 4, 3),
    ],
  },
]
/** The transform that lays a flat w by h page onto four corners, so the page sits in the photo's own perspective. */
function onto(w: number, h: number, [a, b, c, d]: [number, number][]) {
  const [x0, y0] = a!,
    [x1, y1] = b!,
    [x2, y2] = c!,
    [x3, y3] = d!
  const dx1 = x1 - x2,
    dx2 = x3 - x2,
    sx = x0 - x1 + x2 - x3,
    dy1 = y1 - y2,
    dy2 = y3 - y2,
    sy = y0 - y1 + y2 - y3,
    det = dx1 * dy2 - dx2 * dy1
  const g = (sx * dy2 - dx2 * sy) / det,
    k = (dx1 * sy - sx * dy1) / det
  return `matrix3d(${[(x1 - x0 + g * x1) / w, (y1 - y0 + g * y1) / w, 0, g / w, (x3 - x0 + k * x3) / h, (y3 - y0 + k * y3) / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1].join()})`
}
function Room({ scene }: { scene: Scene }) {
  const [ref, width, near] = useBox<HTMLDivElement>('600px'),
    [w, h] = scene.size,
    [height, setHeight] = useState(0)
  useEffect(() => setHeight(ref.current!.clientHeight), [width])
  // Drawn at its size in the photo first, so the browser keeps the text sharp when it tilts the page.
  const inside = heightFor(scene.cols, scene.rows, scene.grid, 14),
    scale = Math.max(0.05, (((scene.corners[1]![0] - scene.corners[0]![0]) / 100) * width) / w)
  return (
    <figure className={'scene ' + scene.id}>
      <div className="shot">
        <div className="room" ref={ref}>
          <img src={`/pics/scene-${scene.id}.webp`} alt={scene.alt} />
          {near && height > 0 && (
            <div
              className="hung"
              style={{
                width: w * scale,
                height: h * scale,
                transform: onto(
                  w * scale,
                  h * scale,
                  scene.corners.map(([x, y]) => [(x * width) / 100, (y * height) / 100]),
                ),
              }}
            >
              <div className="scaled" style={{ width: w, height: h, transform: `scale(${scale})` }}>
                {scene.photo && <img className="wall" src={scene.photo.src} alt="" />}
                <div style={{ position: 'absolute', left: (w - scene.grid) / 2, top: (h - inside) / 2, width: scene.grid }}>
                  <Active.Provider value={near}>
                    <Tiles
                      page={{
                        id: 'scene-' + scene.id,
                        name: scene.title,
                        background: scene.photo ? { type: 'photos' } : null,
                        photo: scene.photo,
                      }}
                      tiles={scene.tiles}
                      cols={scene.cols}
                      rows={scene.rows}
                      look={{ ...defaultLook, surface: 'solid', keyColor: scene.key }}
                      width={scene.grid}
                      pad={14}
                    />
                  </Active.Provider>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      <figcaption>{scene.title}</figcaption>
    </figure>
  )
}

const blank = <i className="blank">your-server</i>
/** Copying a step's command ticks it off and lights the next one. */
function Install() {
  const [done, setDone] = useState<number[]>([])
  const steps: { title: string; command?: string; prompt?: boolean; more?: ReactNode }[] = [
    { title: 'Download the Compose file', command: fetchCompose, prompt: true },
    { title: 'Start Haku', command: up, prompt: true },
    {
      title: 'Open the setup link from the log',
      command: 'docker compose logs haku',
      prompt: true,
      more: (
        <pre className="out">
          Look for <u>http://{blank}:3000/studio/setup#code=…</u>
        </pre>
      ),
    },
    {
      title: 'Open Haku on your touchscreen',
      more: (
        <>
          <div className="cmd">
            <code tabIndex={0}>http://{blank}:3000/display</code>
          </div>
          <div className="join">
            <span className="code small" role="img" aria-label="The touchscreen shows a pairing code">
              <span>XXX</span>
              <span>XXX</span>
            </span>
            <p>Enter its code in Studio.</p>
          </div>
        </>
      ),
    },
  ]
  const now = steps.findIndex((_, i) => !done.includes(i))
  return (
    <section className="ruled" id="install">
      <div className="w flow">
        <div className="say">
          <h2>Install Haku</h2>
          <p>You need a Docker host with Compose 2.8 or newer.</p>
          <a className="more" href={docs + '/docs/use/install'}>
            Read the install guide
          </a>
        </div>
        <ol>
          {steps.map(({ title, command, prompt, more }, i) => (
            <li key={title} data-done={done.includes(i) || undefined} data-now={i === now || undefined}>
              <span className="dot" aria-hidden="true">
                {done.includes(i) ? <Icon icon={Tick02Icon} size={16} /> : i + 1}
              </span>
              <h3>{title}</h3>
              {command && (
                <div className="cmd">
                  <code tabIndex={0}>
                    {prompt && <b>$ </b>}
                    {command}
                  </code>
                  <Copy text={command} label={'Copy: ' + title} onCopy={() => setDone(list => (list.includes(i) ? list : [...list, i]))} />
                </div>
              )}
              {more}
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

function Credits() {
  return (
    <section className="ruled" id="credits">
      <div className="w faq">
        <h2>Credits</h2>
        <dl className="credits">
          <div>
            <dt>Haku</dt>
            <dd>
              Designed and built by <a href="https://github.com/satorusaka">satorusaka</a>
            </dd>
          </div>
          <div>
            <dt>Photos</dt>
            <dd>
              © <a href="https://github.com/satorusaka">satorusaka</a>
            </dd>
          </div>
          <div>
            <dt>Film posters</dt>
            <dd>
              Metropolis, The Gold Rush, The Phantom of the Opera, The Kid, The General, Safety Last!, The Cabinet of Dr. Caligari and
              Sherlock Jr., public domain
            </dd>
          </div>
          <div>
            <dt>Album covers</dt>
            <dd>
              The Starry Night and Almond Blossom, Vincent van Gogh. The Great Wave off Kanagawa, Katsushika Hokusai. Girl with a Pearl
              Earring, Johannes Vermeer. The Star, Edgar Degas. Public domain
            </dd>
          </div>
          <div>
            <dt>Pictures from</dt>
            <dd>
              <a href="https://commons.wikimedia.org">Wikimedia Commons</a>
            </dd>
          </div>
        </dl>
      </div>
    </section>
  )
}

export function Rest(_: { look: Look }) {
  return (
    <main>
      <InstallLine />
      <Uses />
      <Features />
      <FullPages />
      <Studio />
      <Pick />
      <section className="ruled rooms">
        <div className="w head">
          <div>
            <h2>Any touchscreen with a browser</h2>
          </div>
        </div>
        <div className="w scenes">
          {scenes.map(scene => (
            <Room key={scene.id} scene={scene} />
          ))}
        </div>
      </section>
      <Install />
      <Build />
      <Faq />
      <Credits />
      <footer className="ruled">
        <div className="w">
          <a className="brand" href="#top">
            <Mark />
            Haku
          </a>
          <span className="links">
            <a href="#pick">Widgets</a>
            <a href="#pick">Extensions</a>
            <a href={repo + '/blob/main/CHANGELOG.md'}>Changelog</a>
            <a href={docs}>Docs</a>
            <a href={repo}>GitHub</a>
          </span>
          <p>MIT license</p>
        </div>
      </footer>
    </main>
  )
}
