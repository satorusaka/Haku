import {
  type WidgetSceneMark, choiceSetting, circle, clock, compare, icon, select, glide, group, line, row, scene, sceneText, bleed, modify, setting, slot,
  level, slotDeclaration, stack, text, toggleSetting, when, widget,
} from 'haku-sdk/widgets'

// A Full Page-ready analog face (doc 28 step 6). Three styles share one hand and pivot construction. Geometry is
// computed here and shipped as literals, so the host resolves no expressions per tick. As a Full Page face (doc 29) it
// has two complication slots: a text slot above the dial and an inline slot below it.

const settings = {
  style: choiceSetting('Style', 'sport', [
    { value: 'classic', label: 'Classic' }, { value: 'minimal', label: 'Minimal' }, { value: 'sport', label: 'Sport' },
  ]),
  colour: choiceSetting('Colour', 'accent', [{ value: 'accent', label: 'Accent' }, { value: 'mono', label: 'Mono' }]),
  numerals: choiceSetting('Numerals', 4, [{ value: 0, label: 'None' }, { value: 4, label: '12, 3, 6, 9' }, { value: 12, label: 'All' }]),
  seconds: toggleSetting('Second hand', false),
}
type Style = 'classic' | 'minimal' | 'sport'
type Colour = 'accent' | 'mono'

const numerals = setting(settings, 'numerals')
const showCardinal = select(compare('gt', numerals, 0), 1, 0)
const showAll = select(compare('eq', numerals, 12), 1, 0)
const showSeconds = select(setting(settings, 'seconds'), 1, 0)

const round = (value: number) => Math.round(value * 100) / 100
const toward = (cx: number, cy: number, degrees: number, distance: number): [number, number] => {
  const a = degrees * Math.PI / 180
  return [round(cx + Math.sin(a) * distance), round(cy - Math.cos(a) * distance)]
}
/** Distance from the centre to a rounded-rectangle edge (half sizes hw × hh) along a clock angle. */
const toEdge = (hw: number, hh: number, degrees: number) => {
  const a = degrees * Math.PI / 180, s = Math.abs(Math.sin(a)), c = Math.abs(Math.cos(a))
  return Math.min(s > 1e-9 ? hw / s : Infinity, c > 1e-9 ? hh / c : Infinity)
}
/** Distance to an ellipse with semi-axes a × b along a clock angle. */
const toEllipse = (a: number, b: number, degrees: number) => {
  const r = degrees * Math.PI / 180
  return 1 / Math.hypot(Math.sin(r) / a, Math.cos(r) / b)
}

// A hand drawn pointing at 12 from the pivot: a thin neck, then a thick rounded bar.
const hand = (cx: number, cy: number, neck: number, length: number, width: number) => neck > 0
  ? [line(cx, cy, cx, round(cy - neck - 1), 0.9, 'hand'), line(cx, round(cy - neck), cx, round(cy - length), width, 'hand', { cap: 'round' })]
  : [line(cx, cy, cx, round(cy - length), width, 'hand', { cap: 'round' })]
const turning = (cx: number, cy: number, unit: 'hour' | 'minute', children: WidgetSceneMark[], shadow: boolean) =>
  glide(group(children, { rotate: [unit === 'hour' ? clock.hourAngle : clock.minuteAngle, cx, cy], sweep: unit, ...(shadow ? { shadow: 'soft' as const } : {}) }))
// The second hand is opt-in; the host hides it in low power and reduced motion.
const secondHand = (cx: number, cy: number, length: number, tail: number, paint: string) =>
  group([group([line(cx, round(cy + tail), cx, round(cy - length), 0.5, paint)], { rotate: [clock.secondAngle, cx, cy], sweep: 'second' })],
    { opacity: showSeconds })
const pivot = (cx: number, cy: number, size: number, ring: string) =>
  [circle([cx, cy], round(size * 1.3), ring), circle([cx, cy], size, 'hand'), circle([cx, cy], round(size * 0.42), 'dial')]
const date = (x: number, y: number, size: number, paint: string) => [
  sceneText([round(x - size * 0.25), y], clock.weekday, size, paint, { weight: 'medium', anchor: 'end', case: 'upper' }),
  sceneText([round(x + size * 0.25), y], clock.day, size, paint, { weight: 'medium', anchor: 'start' }),
]

/** Sport: ticks run to the tile's rounded edge, long hour bars reach in, and four wide display numerals. */
function sport(width: number, paint: string): WidgetSceneMark[] {
  const H = 100, cx = width / 2, cy = H / 2, hh = 43.3, wide = width > H, hw = cx - (wide ? 14.2 : 6.7)
  const major: WidgetSceneMark[] = [], minor: WidgetSceneMark[] = []
  for (let i = 0; i < 60; i++) {
    const degrees = i * 6, edge = toEdge(hw, hh, degrees), hour = i % 5 === 0
    // Wide faces reach the hour bars in to an ellipse; a square face keeps them short to clear the numerals.
    const inner = hour ? (wide ? toEllipse(hw * 0.83, hh * 0.76, degrees) : edge - 6) : edge - 6.7
    const [x1, y1] = toward(cx, cy, degrees, inner), [x2, y2] = toward(cx, cy, degrees, edge)
    ;(hour ? major : minor).push(line(x1, y1, x2, y2, hour ? 0.85 : 0.6, paint, { cap: 'round' }))
  }
  const side = hw * (wide ? 0.68 : 0.64), rise = wide ? 22 : 23, numeral = (at: [number, number], value: string) =>
    sceneText(at, value, wide ? 21 : 16, paint, { weight: 'heavy', width: 151 })
  return [
    group(minor, { opacity: 0.38 }), ...major,
    group([numeral([cx, cy - rise], '12'), numeral([cx, cy + rise], '6'), numeral([round(cx - side), cy], '9'), numeral([round(cx + side), cy], '3')], { opacity: showCardinal }),
    ...(wide ? [sceneText([round(cx - hw * 0.39), cy], clock.shortTime, 6, paint, { weight: 'medium' }), ...date(round(cx + hw * 0.39), cy, 6, paint)] : []),
    turning(cx, cy, 'hour', hand(cx, cy, 6.3, 22.4, 3.4), false),
    turning(cx, cy, 'minute', hand(cx, cy, 7.6, 38.8, 3.4), true),
    secondHand(cx, cy, 43, 9.3, paint),
    ...pivot(cx, cy, 2, paint),
  ]
}

/** Classic: a round dial of minute ticks, hour numerals and slim hands, with a date at three. */
function classic(width: number, paint: string): WidgetSceneMark[] {
  const cx = width / 2, cy = 50, R = 46
  const ticks: WidgetSceneMark[] = [], hours: WidgetSceneMark[] = []
  for (let i = 0; i < 60; i++) {
    const hour = i % 5 === 0, [x1, y1] = toward(cx, cy, i * 6, R - (hour ? 6 : 3)), [x2, y2] = toward(cx, cy, i * 6, R)
    ;(hour ? hours : ticks).push(line(x1, y1, x2, y2, hour ? 1.2 : 0.5, paint, { cap: 'round' }))
  }
  const numeral = (hour: number) => sceneText(toward(cx, cy, hour * 30, 34), String(hour), 9, paint, { weight: 'medium' })
  return [
    group(ticks, { opacity: 0.5 }), ...hours,
    group([12, 3, 6, 9].map(numeral), { opacity: showCardinal }),
    group([1, 2, 4, 5, 7, 8, 10, 11].map(numeral), { opacity: showAll }),
    ...date(round(cx + 19), cy, 4.5, paint),
    turning(cx, cy, 'hour', hand(cx, cy, 4, 24, 2.6), false),
    turning(cx, cy, 'minute', hand(cx, cy, 5, 38, 2), true),
    secondHand(cx, cy, 42, 8, paint),
    ...pivot(cx, cy, 1.6, paint),
  ]
}

/** Minimal: twelve dots and two slim hands. Numerals and the date stay off. */
function minimal(width: number, paint: string): WidgetSceneMark[] {
  const cx = width / 2, cy = 50
  return [
    ...Array.from({ length: 12 }, (_, hour) => circle(toward(cx, cy, hour * 30, 44), hour % 3 === 0 ? 1.8 : 1.1, paint)),
    turning(cx, cy, 'hour', hand(cx, cy, 0, 26, 2.4), false),
    turning(cx, cy, 'minute', hand(cx, cy, 0, 40, 1.6), false),
    secondHand(cx, cy, 42, 6, paint),
    circle([cx, cy], 1.6, paint),
  ]
}

const builders = { classic, minimal, sport }
// One scene per style and colour; only the selected pair is drawn.
const faces = (width: number) => (['sport', 'classic', 'minimal'] as Style[]).flatMap(style => (['accent', 'mono'] as Colour[]).map(colour =>
  when(scene([width, 100], builders[style](width, colour === 'accent' ? 'accent' : 'secondary'),
    { equivalent: clock.shortTime, cadence: 'minute' }),
  { field: setting(settings, 'style'), equals: style }, { field: setting(settings, 'colour'), equals: colour })))
const face = (width: number) => stack({ axis: 'vertical', fill: true }, ...faces(width))

// Slots draw the complication in the face's own type: the date in mono capitals, the inline one as icon and text.
const mono = { family: 'mono', size: 24, transform: 'uppercase', tracking: 'wide' } as const
const top = slot('top', c => stack({ axis: 'horizontal', gap: 12 }, text(c.text, 'caption', mono), level(text(c.label, 'caption', mono), 'tertiary')))
const bottom = slot('bottom', c => row(icon(c.icon, undefined, 32), text(c.text, 'body', { size: 32 })))
const page = (width: number) => stack({ axis: 'vertical', align: 'center', justify: 'between', fill: true, gap: 16 },
  top, face(width), bottom)

export default widget('demo.watch-face', '1.1.0', 'Watch face', [], {
  // The dial bleeds to the tile edge; its own margins keep ticks clear of the corners.
  '4x4': { root: modify(face(100), bleed('all')) },
  // Full Page: the dial fills the display between its two slots. Portrait keeps the round dial square.
  'page/landscape': { padding: 'loose', root: page(170) },
  'page/portrait': { padding: 'loose', root: page(100) },
}, settings, {
  // Hands stay white on dark and ink on light, whatever the accent; the pivot's eye shows the dial through.
  hand: { light: '#1b1c1f', dark: '#ffffff' },
  dial: { light: '#f1f1ee', dark: '#1d1e21' },
}, undefined, {
  top: slotDeclaration(['text'], { lines: 1 }),
  bottom: slotDeclaration(['inline', 'text'], { lines: 1 }),
})
