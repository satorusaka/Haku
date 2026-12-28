// A short, repeating scene of Studio's editor: move a lamp, add Media, resize it, publish. The page and the display beside
// it are Haku's real widgets; the editor around them is drawn here after Studio's own.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  ArrowLeft02Icon,
  PlusSignIcon,
  Layers01Icon,
  MinusSignCircleIcon,
  PlusSignCircleIcon,
  Undo03Icon,
  Redo03Icon,
  Upload03Icon,
  Search01Icon,
  PauseIcon,
  PlayIcon,
  Tick02Icon,
} from '@hugeicons/core-free-icons'
import { StyledSurface, defaultDisplayStyle, referenceCellPitch, squircleCornerBoost, supportsSquircleCorners } from '@haku/renderer-react'
import { Active, Bezel, Live, PageBackground, defaultLook, reducedMotion, song, useBox } from './haku'
import { Button } from './ui'
import { WidgetResize, resizeTransition } from '@haku/renderer-react/widgets'

const W = 900,
  H = 600,
  P = 58,
  PAD = 14,
  page = { background: { type: 'shader', preset: 'meshGradient', speed: 0 } }
const pageW = 4 * P + 2 * PAD - 8,
  py = 150,
  PW = 430
type Spot = [number, number, number, number]
type Layout = Record<string, Spot | undefined>
const start: Layout = { clock: [0, 0, 4, 2], lamp: [0, 2, 2, 2], fan: [2, 4, 2, 2] }
const moved: Layout = { ...start, lamp: [0, 4, 2, 2] },
  added: Layout = { ...moved, media: [0, 2, 2, 2] },
  wide: Layout = { ...added, media: [0, 2, 4, 2] }
const widgets: Record<string, { w: string; report?: any; title: string }> = {
  clock: { w: 'day-dial', title: 'Clock' },
  lamp: { w: 'lamp', title: 'Lamp' },
  fan: { w: 'fan', title: 'Fan' },
  media: { w: 'media', title: 'Media', report: song(2) },
}
// Studio's own selection ring and resize arc (apps/studio-web/src/features/editor/canvas.tsx): both run through the middle
// of the gap, concentric with the widget's corner.
const squircle = supportsSquircleCorners(),
  tileRadius = 16 * (P / referenceCellPitch) * (squircle ? squircleCornerBoost : 1),
  ringRadius = tileRadius + 4
export const onArc = (degrees: number) => {
  const t = (degrees * Math.PI) / 180,
    bend = (v: number) => (squircle ? Math.sqrt(v) : v)
  return [bend(Math.cos(t)) * ringRadius - tileRadius, bend(Math.sin(t)) * ringRadius - tileRadius] as const
}
const arc =
  'M ' +
  Array.from({ length: 25 }, (_, i) =>
    onArc(6 + (78 * i) / 24)
      .map(v => v.toFixed(2))
      .join(' '),
  ).join(' L ')
export const Ring = () => (
  <span className="ring" style={{ borderRadius: ringRadius + 1, cornerShape: squircle ? 'squircle' : 'round' } as never} />
)
/** The resize handle, on the corner of the widget, or of the outline while there is one. */
export const Handle = ({ width, height, children }: { width: number; height: number; children?: ReactNode }) => (
  <div className="corner" style={{ left: width, top: height, '--glide': resizeTransition() } as never}>
    <svg className="arc" width="1" height="1">
      <path d={arc} stroke="#08090a" strokeWidth="9" />
      <path d={arc} stroke="#f4f5f6" strokeWidth="5" />
    </svg>
    {children}
  </div>
)
type Step = {
  drop?: Spot
  ms: number
  cursor: [number, number]
  layout: Layout
  live: Layout
  selected?: string
  dialog?: boolean
  picked?: boolean
  press?: boolean
  changes: number
  published?: boolean
  hide?: boolean
}
/** Where things are in the window, and the cursor's path through them. On a phone the window is narrower, with larger text. */
function plan(phone: boolean) {
  const px = ((phone ? PW : 640) - pageW) / 2,
    cell = (c: number, r: number): [number, number] => [px + PAD + c * P, py + PAD + r * P]
  const lampFrom = cell(1, 3),
    lampTo = cell(1, 5),
    grip = ([x, y]: [number, number]): [number, number] => [x - 8 + onArc(45)[0], y - 8 + onArc(45)[1]],
    corner = grip(cell(2, 4)),
    cornerWide = grip(cell(4, 4))
  type At = [number, number]
  const [add, card, confirm, publish]: [At, At, At, At] = phone
      ? [
          [165, 562],
          [120, 330],
          [352, 462],
          [340, 104],
        ]
      : [
          [222, 562],
          [452, 285],
          [668, 497],
          [568, 104],
        ],
    rest: At = phone ? [360, 500] : [420, 470]
  const base = { live: start, changes: 0 }
  const steps: Step[] = [
    { ...base, ms: 900, cursor: rest, layout: start },
    { ...base, ms: 700, cursor: lampFrom, layout: start },
    { ...base, ms: 260, cursor: lampFrom, layout: start, selected: 'lamp', press: true },
    { ...base, ms: 800, cursor: lampTo, layout: moved, selected: 'lamp', press: true, changes: 1 },
    { ...base, ms: 300, cursor: lampTo, layout: moved, selected: 'lamp', changes: 1 },
    { ...base, ms: 750, cursor: add, layout: moved, changes: 1 },
    { ...base, ms: 220, cursor: add, layout: moved, press: true, changes: 1 },
    { ...base, ms: 900, cursor: card, layout: moved, dialog: true, changes: 1 },
    { ...base, ms: 350, cursor: card, layout: moved, dialog: true, picked: true, press: true, changes: 1 },
    { ...base, ms: 750, cursor: confirm, layout: moved, dialog: true, picked: true, changes: 1 },
    { ...base, ms: 200, cursor: confirm, layout: moved, dialog: true, picked: true, press: true, changes: 1 },
    { ...base, ms: 700, cursor: confirm, layout: added, selected: 'media', changes: 2 },
    { ...base, ms: 750, cursor: corner, layout: added, selected: 'media', changes: 2 },
    { ...base, ms: 220, cursor: corner, layout: added, selected: 'media', press: true, changes: 2 },
    { ...base, ms: 330, cursor: cornerWide, layout: added, drop: [0, 2, 2, 2], selected: 'media', press: true, changes: 2 },
    { ...base, ms: 750, cursor: cornerWide, layout: added, drop: [0, 2, 4, 2], selected: 'media', press: true, changes: 2 },
    { ...base, ms: 900, cursor: cornerWide, layout: wide, selected: 'media', changes: 2 },
    { ...base, ms: 850, cursor: publish, layout: wide, changes: 2 },
    { ...base, ms: 220, cursor: publish, layout: wide, press: true, changes: 2 },
    { ms: 3200, cursor: phone ? [380, 190] : [600, 180], layout: wide, live: wide, changes: 0, published: true },
    { ms: 500, cursor: rest, layout: wide, live: wide, changes: 0, published: true, hide: true },
  ]
  return { px, steps, publish }
}
const plans = { phone: plan(true), desk: plan(false) }

const glass = { ...defaultDisplayStyle, surface: defaultLook.surface, keyColor: defaultLook.keyColor } as never
function Page({
  layout,
  pitch,
  pad,
  id,
  selected,
  drop,
}: {
  layout: Layout
  pitch: number
  pad: number
  id: string
  selected?: string
  drop?: Spot
}) {
  const width = 4 * pitch + 2 * pad - 8,
    height = 6 * pitch + 2 * pad - 8
  return (
    <div className="tablet" style={{ width, height }}>
      <PageBackground page={page} look={defaultLook} width={width} height={height} paused />
      {id === 'studio.' && <span className="guides" style={{ inset: pad - 6, '--step': pitch + 'px' } as never} />}
      <StyledSurface style={glass}>
        {Object.entries(layout).map(([key, spot]) => {
          if (!spot) return null
          const [c, r, w, h] = spot,
            it = widgets[key]!,
            ww = w * pitch - 8,
            hh = h * pitch - 8
          return (
            <Put
              key={key}
              style={{ left: pad + c * pitch, top: pad + r * pitch, width: ww, height: hh }}
              selected={selected === key}
              handle={drop && selected === key ? [drop[2] * pitch - 8, drop[3] * pitch - 8] : [ww, hh]}
              footprint={w + 'x' + h}
            >
              <Live
                tile={it}
                id={id + key}
                footprint={w + 'x' + h}
                look={defaultLook}
                width={ww}
                height={hh}
                pitch={pitch}
                backdrop="dark"
                inert
              />
            </Put>
          )
        })}
        {drop && (
          <span
            className="drop"
            style={{ left: pad + drop[0] * pitch, top: pad + drop[1] * pitch, width: drop[2] * pitch - 8, height: drop[3] * pitch - 8 }}
          />
        )}
      </StyledSurface>
    </div>
  )
}

function Put({
  style,
  selected,
  handle,
  footprint,
  children,
}: {
  style: CSSProperties
  selected: boolean
  handle: [number, number]
  footprint: string
  children: ReactNode
}) {
  const frame = useRef<HTMLDivElement>(null)
  return (
    <div className="put sizes" style={style}>
      <WidgetResize footprint={footprint} follow={frame}>
        {children}
      </WidgetResize>
      <div ref={frame} className="holds">
        {selected && <Ring />}
      </div>
      {selected && <Handle width={handle[0]} height={handle[1]} />}
    </div>
  )
}

export function Studio() {
  const [ref, width, near] = useBox<HTMLDivElement>('0px'),
    [at, setAt] = useState(reducedMotion ? plans.desk.steps.length - 2 : 0),
    [playing, setPlaying] = useState(!reducedMotion)
  // The phone's window grows to fill its frame up to here. In a wider frame, as on a tablet, the whole window is shown smaller.
  const phone = width > 0 && width <= PW * 1.2,
    { px, steps, publish } = phone ? plans.phone : plans.desk
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => {
    if (!playing || !near) return
    timer.current = setTimeout(() => setAt(n => (n + 1) % steps.length), steps[at]!.ms)
    return () => clearTimeout(timer.current)
  }, [at, playing, near])
  const step = steps[at]!,
    shownW = phone ? PW : W,
    scale = Math.min(1.2, (width || W) / shownW),
    selected = step.selected && widgets[step.selected]
  const I = ({ icon, size = 15 }: any) => <HugeiconsIcon icon={icon} size={size} strokeWidth={1.7} />
  return (
    <section className="ruled studio" id="studio">
      <div className="w head">
        <div>
          <h2>Arrange it in Studio</h2>
          <p>Add, move and resize widgets in your browser, then publish.</p>
        </div>
        <Button variant="outline" onClick={() => setPlaying(p => !p)}>
          <I icon={playing ? PauseIcon : PlayIcon} />
          {playing ? 'Pause' : 'Play'}
        </Button>
      </div>
      <div className="w desk">
        <div
          className="mac"
          ref={ref}
          style={{ height: H * scale }}
          role="img"
          aria-label="Studio's editor: a lamp is moved, a Media widget is added and made wider, and the page is published to the display beside it"
        >
          <div className="mac-in" data-phone={phone || undefined} inert style={{ width: shownW, height: H, transform: `scale(${scale})` }}>
            <div className="bar">
              <i />
              <i />
              <i />
              <span>Haku Studio</span>
            </div>
            <div className="top">
              <img src="/favicon.svg" width={22} height={22} alt="" />
              <b>Haku</b>
              <s />
              <I icon={ArrowLeft02Icon} />
              <span>Displays</span>
              <em>/</em>Hallway tablet
            </div>
            <div className="body">
              <div className="canvas">
                {!phone && <span className="ori">Portrait</span>}
                <span className="state">
                  <span className="versions">
                    <span data-on={step.published || undefined}>Live</span>
                    <span data-on={!step.published || undefined}>Draft</span>
                  </span>
                  <span
                    className="pub"
                    data-off={step.changes === 0 || undefined}
                    data-press={(step.press && step.cursor === publish) || undefined}
                  >
                    <I icon={step.published ? Tick02Icon : Upload03Icon} />
                    {step.published ? 'Published' : 'Review & publish'}
                    {step.changes > 0 && <small>· {step.changes}</small>}
                  </span>
                </span>
                <span className="label" style={{ left: px, top: py - 30 - 76 }}>
                  <small>01</small> Home
                </span>
                <div className="paper" data-hide={step.hide || undefined} style={{ left: px, top: py - 76 }}>
                  {near !== undefined && width > 0 && (
                    <Active.Provider value={false}>
                      <Page layout={step.layout} pitch={P} pad={PAD} id="studio." selected={step.selected} drop={step.drop} />
                    </Active.Provider>
                  )}
                </div>
                <div className="tools">
                  <span className="pub">
                    <I icon={PlusSignIcon} />
                    Add widget
                  </span>
                  <span>
                    <I icon={Layers01Icon} />
                    Add page
                  </span>
                  <s />
                  <I icon={Undo03Icon} />
                  <I icon={Redo03Icon} />
                  {!phone && (
                    <>
                      <s />
                      <I icon={MinusSignCircleIcon} />
                      <small>100%</small>
                      <I icon={PlusSignCircleIcon} />
                    </>
                  )}
                </div>
              </div>
              {!phone && (
                <aside>
                  <h4>{selected ? selected.title : 'Hallway tablet'}</h4>
                  <small>{selected ? 'Widget' : 'Display · 1 page'}</small>
                  <h5>{selected ? 'Placement' : 'Screen'}</h5>
                  {(selected
                    ? [
                        ['Size', step.layout[step.selected!]!.slice(2).join(' × ')],
                        ['Column', String(step.layout[step.selected!]![0] + 1)],
                        ['Row', String(step.layout[step.selected!]![1] + 1)],
                      ]
                    : [
                        ['Grid', '4 × 6'],
                        ['Zoom', '100%'],
                        ['Layout', 'Portrait'],
                      ]
                  ).map(([k, v]) => (
                    <p key={k}>
                      <span>{k}</span>
                      <b>{v}</b>
                    </p>
                  ))}
                  <h5>{selected ? 'Shows' : 'Appearance'}</h5>
                  {(selected
                    ? [
                        [
                          selected.title === 'Media' ? 'Player' : 'Device',
                          { Media: 'Living room', Lamp: 'Reading lamp', Fan: 'Ceiling fan', Clock: '' }[selected.title]!,
                        ],
                      ]
                    : [
                        ['Appearance', 'Dark'],
                        ['Surface', defaultLook.surface === 'glass' ? 'Glass' : 'Solid'],
                        ['Widget colour', 'Full colour'],
                      ]
                  ).map(([k, v]) => (
                    <p key={k}>
                      <span>{k}</span>
                      <b>{v}</b>
                    </p>
                  ))}
                </aside>
              )}
            </div>
            <div className="dialog" data-open={step.dialog || undefined} style={phone ? undefined : { left: 150 }}>
              <div className="cats">
                <span className="find">
                  <I icon={Search01Icon} size={13} />
                  Search widgets
                </span>
                {['All widgets', 'Controls', 'Lights', 'Time & date', 'Media', 'Climate', 'Weather', 'Sensors'].map((c, i) => (
                  <span key={c} data-on={i === 4 || undefined}>
                    {c}
                  </span>
                ))}
              </div>
              <div className="choices">
                <h4>Add widgets</h4>
                <div className="card" data-on={step.picked || undefined}>
                  {width > 0 && (
                    <Active.Provider value={false}>
                      <StyledSurface style={{ ...defaultDisplayStyle, surface: 'solid', keyColor: defaultLook.keyColor } as never}>
                        <Live
                          tile={widgets.media!}
                          id="studio.card"
                          footprint="2x2"
                          look={{ ...defaultLook, surface: 'solid' }}
                          width={132}
                          height={132}
                          pitch={70}
                          inert
                        />
                      </StyledSurface>
                    </Active.Provider>
                  )}
                  <small>
                    <u data-on={step.picked || undefined}>{step.picked && <I icon={Tick02Icon} size={11} />}</u>Media 2×2
                  </small>
                </div>
                <div className="foot">
                  <span>{step.picked ? '1 widget chosen' : 'Choose one or more widgets.'}</span>
                  <span className="pub" data-off={!step.picked || undefined}>
                    Add widget
                  </span>
                </div>
              </div>
            </div>
            <svg
              className="cursor"
              data-press={step.press || undefined}
              style={{ transform: `translate(${step.cursor[0]}px, ${step.cursor[1]}px)` }}
              width="22"
              height="26"
              viewBox="0 0 22 26"
            >
              <path
                d="M2 1.5v19l4.9-4.6 3.1 7.3 3.6-1.5-3.1-7.2h6.8z"
                fill="#0b0c0e"
                stroke="#fff"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        </div>
        <div className="beside">
          <Bezel>
            <Active.Provider value={false}>
              <Page layout={step.live} pitch={64} pad={14} id="wall." />
            </Active.Provider>
          </Bezel>
          <p className="mono">Hallway tablet</p>
        </div>
      </div>
    </section>
  )
}
