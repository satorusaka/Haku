import { useEffect, useMemo, useRef, useState } from 'react'
import { MeshGradient } from '@paper-design/shaders-react'
import { HugeiconsIcon } from '@hugeicons/react'
import { ArrowLeft01Icon, ArrowRight01Icon } from '@hugeicons/core-free-icons'
import { keyRamp } from '@haku/renderer-react'
import { Pager, useMoving, usePaging, type Motion } from '../../display/src/pager.tsx'
import { useImagePalette } from '../../../packages/renderer-react/src/display/image-color.ts'
import { keyColors } from '@/features/displays/display-settings'
import {
  Active,
  FullPage,
  FullPageBackground,
  PageBackground,
  Tiles,
  asset,
  heightFor,
  photoOf,
  reducedMotion,
  reportOf,
  song,
  useBox,
  useReports,
  type Look,
  type PageSpec,
} from './haku'
import { Button, Seg } from './ui'

export const pages: PageSpec[] = [
  {
    id: 'home',
    name: 'Smart home',
    background: { type: 'shader', preset: 'meshGradient', speed: 0.5 },
    tiles: [
      { w: 'rail-clock', at: [0, 0, 4, 3] },
      { w: 'climate', at: [0, 3, 4, 4] },
      { w: 'daily', at: [4, 0, 4, 3] },
      { w: 'media', id: 'media', at: [4, 3, 4, 2], report: song(1) },
      { w: 'sensor-graph', at: [4, 5, 4, 2] },
      { w: 'lamp', id: 'lamp', at: [8, 0, 2, 4] },
      { w: 'icon-switch', id: 'coffee', at: [10, 0, 2, 2], set: { label: 'Coffee machine', icon: 'coffee_maker' } },
      { w: 'garage', id: 'garage', at: [10, 2, 2, 2] },
      {
        w: 'segmented-control',
        id: 'fan',
        at: [8, 4, 4, 1],
        set: { label: 'Fan speed', show: 'icons', options: ['off', 'low', 'medium', 'high', 'auto'] },
        report: {
          control: { icons: { off: 'power_settings_new', low: 'mode_fan', medium: 'mode_fan', high: 'mode_fan', auto: 'hdr_auto' } },
        },
      },
      { w: 'switch', id: 'hall', at: [8, 5, 2, 1], set: { label: 'Hallway', icon: 'lightbulb' } },
      { w: 'switch', id: 'garden', at: [10, 5, 2, 1], set: { label: 'Garden', icon: 'yard' }, report: { control: { isOn: false } } },
      { w: 'button', id: 'movie', at: [8, 6, 2, 1], set: { label: 'Movie night', icon: 'movie' } },
      { w: 'button', id: 'night', at: [10, 6, 2, 1], set: { label: 'Good night', icon: 'bedtime' } },
    ],
    phone: [
      { w: 'duet-clock', at: [0, 0, 4, 2] },
      { w: 'lamp', id: 'lamp', at: [0, 2, 2, 3] },
      { w: 'icon-switch', id: 'coffee', at: [2, 2, 2, 2], set: { label: 'Coffee machine', icon: 'coffee_maker' } },
      { w: 'button', id: 'movie', at: [2, 4, 2, 1], set: { label: 'Movie night', icon: 'movie' } },
      { w: 'media', id: 'media', at: [0, 5, 4, 2], report: song(1) },
    ],
  },
  {
    id: 'lab',
    name: 'Home lab',
    background: { type: 'shader', preset: 'grainGradient', colors: ['#07131f', '#1c5f8f', '#0a2233', '#59b7d9'], speed: 0.4 },
    tiles: [
      { w: '~beszel.servers', at: [0, 0, 4, 3] },
      { w: '~beszel.server', at: [0, 3, 4, 2] },
      { w: '~synology.storage', at: [0, 5, 4, 2] },
      { w: '~kuma.heartbeats', at: [4, 0, 4, 3] },
      { w: '~adguard-home.blocked', at: [4, 3, 4, 4] },
      { w: '~arcane.updates', at: [8, 0, 4, 3] },
      { w: '~beszel.containers', at: [8, 3, 4, 4] },
    ],
    phone: [
      { w: '~beszel.servers', at: [0, 0, 4, 3] },
      { w: '~kuma.heartbeats', at: [0, 3, 4, 2] },
      { w: '~synology.storage', at: [0, 5, 4, 2] },
    ],
  },
  {
    id: 'kitchen',
    name: 'Kitchen',
    background: { type: 'photos' },
    photo: photoOf('japan-marina', 'Enoshima'),
    tiles: [
      { w: 'up-next', at: [0, 0, 4, 4], days: true },
      { w: 'shopping', id: 'shop', at: [0, 4, 4, 3] },
      { w: 'drift-clock', at: [4, 0, 4, 3] },
      { w: 'to-do', id: 'todo', at: [4, 3, 4, 4] },
      { w: 'daily', at: [8, 0, 4, 3] },
      { w: 'lamp', id: 'island', at: [8, 3, 2, 2], set: { label: 'Island lights' } },
      { w: 'fan', id: 'hood', at: [10, 3, 2, 2], set: { label: 'Extractor fan' } },
      { w: 'media', id: 'radio', at: [8, 5, 4, 2], report: song(0) },
    ],
    phone: [
      { w: 'up-next', at: [0, 0, 4, 3], days: true },
      { w: 'shopping', id: 'shop', at: [0, 3, 4, 2] },
      { w: 'media', id: 'radio', at: [0, 5, 4, 2], report: song(0) },
    ],
  },
  { id: 'music', name: 'Music', background: null, full: { w: 'now-playing', report: song(0) }, tiles: [], phone: [] },
]
const order = pages.map(page => page.id)
const names = [...keyColors.map(({ name, hex }) => ({ name, hex }))]
export const swatches = [{ name: 'Haku', hex: '#4cd2ab' }, ...names]

const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
const mix = (a: string, b: string, t: number) => {
  const x = rgb(a),
    y = rgb(b)
  return (
    '#' +
    x
      .map((v, i) =>
        Math.round(v + (y[i]! - v) * t)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}

/** The colours the site takes from the page on the display: its background, its photo, its cover, and a lamp that is on. */
function useLight(page: PageSpec, look: Look) {
  useReports()
  const player = reportOf('music.full', 'player') ?? { artwork: song(0).player.artwork }
  const picture = useImagePalette(page.photo ? page.photo.src : page.full ? asset(player.artwork) : undefined)
  const lamp = reportOf('home.lamp', 'light') ?? { isOn: true, level: 64 }
  const base: string[] =
    page.photo || page.full ? (picture ?? keyRamp(look.keyColor, 'dark')) : (page.background.colors ?? keyRamp(look.keyColor, 'dark'))
  const four = [0, 1, 2, 3].map(i => base[i % base.length]!)
  if (page.id === 'home') four[3] = mix(four[3]!, '#ffb163', lamp.isOn ? 0.15 + lamp.level / 160 : 0)
  return four
}

/** Haku's own page shader, behind the hero. Its colours ease to the page's, and it leans toward the cursor. */
function Light({ colors, running }: { colors: string[]; running: boolean }) {
  const [state, setState] = useState({ colors, frame: 24000, x: 0, y: 0 })
  const goal = useRef(colors)
  goal.current = colors
  const kept = useRef({ colors: colors.map(rgb), frame: 24000, x: 0, y: 0, px: 0, py: 0 })
  useEffect(() => {
    if (reducedMotion) {
      setState(s => ({ ...s, colors: goal.current }))
      return
    }
    if (!running) return
    let raf = 0,
      last = performance.now(),
      drawn = 0
    const point = (event: PointerEvent) => {
      kept.current.px = event.clientX / innerWidth - 0.5
      kept.current.py = event.clientY / innerHeight - 0.5
    }
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop)
      if (t - drawn < 32) return
      const k = kept.current,
        dt = Math.min(100, t - last),
        ease = 1 - Math.exp(-dt / 420)
      last = drawn = t
      k.colors = k.colors.map((c, i) => c.map((v, j) => v + (rgb(goal.current[i]!)[j]! - v) * ease))
      k.x += (k.px - k.x) * ease
      k.y += (k.py - k.y) * ease
      k.frame += dt * 0.55
      setState({
        colors: k.colors.map(c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')),
        frame: k.frame,
        x: k.x,
        y: k.y,
      })
    }
    raf = requestAnimationFrame(loop)
    addEventListener('pointermove', point, { passive: true })
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('pointermove', point)
    }
  }, [running, reducedMotion ? colors.join() : ''])
  return (
    <div className="light" aria-hidden style={{ background: `linear-gradient(120deg, ${colors.join(', ')})` }}>
      <MeshGradient
        speed={0}
        frame={state.frame}
        colors={[...state.colors, '#0b0c0e']}
        distortion={0.85}
        swirl={0.18 + state.x * 0.25}
        offsetX={-state.x * 0.32}
        offsetY={-state.y * 0.3}
        rotation={state.x * 16}
        scale={1.15}
        minPixelRatio={0.5}
        maxPixelCount={260000}
        style={{ position: 'absolute', inset: 0 }}
      />
    </div>
  )
}

function MovingBackground({
  page,
  look,
  width,
  height,
  zoom,
  current,
  motion,
  running,
}: {
  page: PageSpec
  look: Look
  width: number
  height: number
  zoom: number
  current: boolean
  motion: Motion
  running: boolean
}) {
  const moving = useMoving(motion),
    paused = !current || moving || !running
  return page.full ? (
    <FullPageBackground tile={page.full} id="music.full" look={look} width={width} height={height} zoom={zoom} paused={paused} />
  ) : (
    <PageBackground page={page} look={look} width={width} height={height} paused={paused} />
  )
}

/** The tab that was tapped lights up at once. The page itself is drawn a moment later, once its slide has started. */
function PageTabs({ at, go }: { at: number; go: (target: number) => boolean }) {
  const [picked, setPicked] = useState<number | null>(null)
  useEffect(() => setPicked(null), [at])
  return (
    <Seg
      label="Pages on the display"
      value={order[picked ?? at]!}
      options={pages.map(p => [p.id, p.name])}
      onChange={id => {
        const target = order.indexOf(id)
        if (go(target)) setPicked(target)
      }}
    />
  )
}

export function Hero({ look, setLook, children }: { look: Look; setLook: (look: Look) => void; children: React.ReactNode }) {
  const [at, setAt] = useState(0)
  const [frame, width, near] = useBox<HTMLDivElement>('0px')
  const phone = width > 0 && width < 640,
    cols = phone ? 4 : 12,
    rows = 7,
    pad = phone ? 14 : 20
  const height = width ? heightFor(cols, rows, width, pad) : 0
  const zoom = phone ? 78 : Math.round(width / 11)
  const { pager, motion, panes, goTo, settled, handlers } = usePaging({ order, position: at, live: true, reducedMotion, navigate: setAt })
  const page = pages[at]!,
    light = useLight(page, look)
  useEffect(() => {
    document.querySelector<HTMLElement>('.full')?.style.setProperty('--light', light[1]!)
  }, [light.join()])
  // One page at a time slides; a tab further along goes there directly.
  const go = (target: number) => {
    if (Math.abs(target - at) === 1) return goTo(target)
    if (target < 0 || target >= order.length) return false
    setAt(target)
    return true
  }
  const keys = (event: React.KeyboardEvent) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!step || (event.target as HTMLElement).closest('.screen [role="slider"], .screen input, [role="radiogroup"]')) return
    event.preventDefault()
    go(at + step)
  }
  const drawn = useMemo(
    () => (id: string, current: boolean) => {
      const p = pages[order.indexOf(id)]!
      return (
        <Active.Provider value={current && near}>
          {p.full ? (
            <FullPage tile={p.full} id="music.full" look={look} width={width} height={height} zoom={zoom} />
          ) : (
            <Tiles page={p} tiles={phone ? p.phone : p.tiles} cols={cols} rows={rows} look={look} width={width} pad={pad} />
          )}
        </Active.Provider>
      )
    },
    [look, width, height, near],
  )
  return (
    <header className="hero" id="top">
      <Light colors={light} running={near} />
      {children}
      <div className="w stage" onKeyDown={keys}>
        <div className="tabs">
          <Button
            variant="ghost"
            size="icon-lg"
            className="arrow"
            aria-label="Previous page"
            disabled={at === 0}
            onClick={() => go(at - 1)}
          >
            <HugeiconsIcon icon={ArrowLeft01Icon} />
          </Button>
          <PageTabs at={at} go={go} />
          <Button
            variant="ghost"
            size="icon-lg"
            className="arrow"
            aria-label="Next page"
            disabled={at === pages.length - 1}
            onClick={() => go(at + 1)}
          >
            <HugeiconsIcon icon={ArrowRight01Icon} />
          </Button>
        </div>
        <div className="bezel">
          <div
            className="screen"
            ref={frame}
            style={{ height: height || 600 }}
            role="region"
            aria-label={'A working Haku display showing the ' + page.name + ' page'}
          >
            <div className="fit" {...handlers}>
              {width > 0 && (
                <Pager
                  ref={pager}
                  panes={panes}
                  order={order}
                  motion={motion}
                  onSettled={settled}
                  render={drawn}
                  background={(id, current) => (
                    <MovingBackground
                      page={pages[order.indexOf(id)]!}
                      look={look}
                      width={width}
                      height={height}
                      zoom={zoom}
                      current={current}
                      motion={motion}
                      running={near}
                    />
                  )}
                />
              )}
            </div>
          </div>
        </div>
        <div className="looks">
          <div className="swatches" role="group" aria-label="Key colour">
            {swatches.map(({ name, hex }) => (
              <button
                key={hex}
                type="button"
                aria-label={name}
                title={name}
                aria-pressed={look.keyColor === hex}
                style={{ '--c': hex } as never}
                onClick={() => setLook({ ...look, keyColor: hex })}
              />
            ))}
          </div>
          <Seg
            label="Appearance"
            value={look.theme}
            options={[
              ['dark', 'Dark'],
              ['light', 'Light'],
            ]}
            onChange={theme => setLook({ ...look, theme })}
          />
          <Seg
            label="Surface"
            value={look.surface}
            options={[
              ['glass', 'Glass'],
              ['solid', 'Solid'],
            ]}
            onChange={surface => setLook({ ...look, surface })}
          />
          <Seg
            label="Widget colour"
            value={look.tinted ? 'tinted' : 'full'}
            options={[
              ['full', 'Full colour'],
              ['tinted', 'Tinted'],
            ]}
            onChange={value => setLook({ ...look, tinted: value === 'tinted' })}
          />
        </div>
      </div>
    </header>
  )
}
