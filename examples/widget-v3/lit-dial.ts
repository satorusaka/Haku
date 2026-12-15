import {
  type V3SceneMark, type V3ScenePaint, arc, bleed, choiceSetting, circle, clock, compare, glide, group, line, modify, mul, rect, repeat,
  scene, sceneText, select, setting, stack, toggleSetting, when, widget,
} from '@haku/sdk/v3'

// A handless clock in a recessed aluminium dial, after a lit-dial desk clock. There are no hands: the current hour's
// numeral lights up, and the minute ticks light one by one from 12, so the lit arc reads the minutes. The case is the
// tile; the dial is sunk into it with a soft bevel. Geometry is computed here and shipped as literals.

const settings = {
  finish: choiceSetting('Finish', 'auto', [
    { value: 'auto', label: 'Match theme' }, { value: 'silver', label: 'Silver' }, { value: 'graphite', label: 'Graphite' },
  ]),
  date: toggleSetting('Date', false),
  sensor: toggleSetting('Sensor dot', true),
}
type Finish = 'auto' | 'silver' | 'graphite'

const C = 50, R = 43.6
const round = (value: number) => Math.round(value * 100) / 100
const toward = (degrees: number, distance: number): [number, number] => {
  const a = degrees * Math.PI / 180
  return [round(C + Math.sin(a) * distance), round(C - Math.cos(a) * distance)]
}
const on = (condition: Parameters<typeof select>[0]) => select(condition, 1, 0)

// The tick ring sits just inside the dial edge. Ticks are drawn at 12 and turned into place, so one glow paint serves all.
const TICK_OUT = 41.4, TICK_IN = 38.5, TICK_MID = round((TICK_OUT + TICK_IN) / 2)
const NUMERAL_R = 29.5, NUMERAL_SIZE = 6.9

/** One tick: always drawn unlit, with a lit copy and its bloom that fade in once the minute reaches it. */
const tick = (i: Parameters<typeof mul>[0], p: (name: string) => string) => group([
  line(C, round(C - TICK_OUT), C, round(C - TICK_IN), 0.72, p('unlit'), { cap: 'butt' }),
  glide(group([
    circle([C, round(C - TICK_MID)], 3, 'tickBloom'),
    line(C, round(C - TICK_OUT), C, round(C - TICK_IN), 0.76, p('lit'), { cap: 'butt' }),
  ], { opacity: on(compare('lte', mul(i, 6), clock.minuteAngle)) })),
], { rotate: [mul(i, 6), C, C] })

/** An hour numeral, lit while the hour hand would be in its 30° sector. 12 owns 0°–30°. */
function numeral(hour: number, p: (name: string) => string): V3SceneMark[] {
  const at = toward(hour * 30, NUMERAL_R), from = (hour % 12) * 30
  const lit = on(compare('gte', clock.hourAngle, from))
  const font = { weight: 440, width: 116 } as const
  return [
    sceneText(at, String(hour), NUMERAL_SIZE, p('unlit'), font),
    glide(group([
      group([circle([0, 0], 5.6, 'numeralBloom')], { transforms: [['translate', at[0], at[1]]] }),
      sceneText(at, String(hour), NUMERAL_SIZE, p('lit'), font),
    ], { opacity: select(compare('lt', clock.hourAngle, from + 30), lit, 0) })),
  ]
}

/** A thin crescent: a disc with a dial-coloured disc laid over it. The dial paint is in scene space, so the cut-out matches. */
const moon = (x: number, y: number, p: (name: string) => string) => [
  circle([x, y], 1.8, p('unlit')),
  circle([round(x + 0.66), round(y - 0.56)], 1.62, 'dial'),
]
const sun = (x: number, y: number, p: (name: string) => string) => [
  arc([x, y], 0.82, 0, 360, p('unlit'), 0.36),
  ...Array.from({ length: 8 }, (_, k) => {
    const a = k * 45 * Math.PI / 180, s = Math.sin(a), c = Math.cos(a)
    return line(round(x + s * 1.45), round(y - c * 1.45), round(x + s * 1.95), round(y - c * 1.95), 0.34, p('unlit'), { cap: 'round' })
  }),
]

function face(finish: Finish) {
  const p = (name: string) => finish + name[0]!.toUpperCase() + name.slice(1)
  const paints: Record<string, V3ScenePaint> = {
    // Brushed case: lit from the upper left, falling off to the lower right.
    case: { type: 'linear', from: [0, 0], to: [100, 100], stops: [[0, p('caseHigh')], [0.55, p('case')], [1, p('caseLow')]] },
    // The recess: dark where the rim shades it at the top left, catching light at the bottom right.
    bevel: { type: 'linear', from: [22, 16], to: [78, 84], stops: [[0, p('rimShade')], [0.5, p('rim')], [1, p('rimLight')]] },
    // The matte dial, a touch brighter off-centre towards the light.
    dial: { type: 'radial', center: [40, 38], radius: 62, stops: [[0, p('dialHigh')], [0.62, p('dial')], [1, p('dialLow')]] },
    tickBloom: { type: 'radial', center: [C, round(C - TICK_MID)], radius: 3, stops: [[0, p('glow'), 0.5], [1, p('glow'), 0]] },
    numeralBloom: { type: 'radial', center: [0, 0], radius: 5.6, stops: [[0, p('glow'), 0.36], [1, p('glow'), 0]] },
  }
  const showDate = on(setting(settings, 'date')), showSensor = on(setting(settings, 'sensor'))
  return when(scene([100, 100], [
    rect(0, 0, 100, 100, 'case'),
    group([circle([86.4, 12.6], 2.9, p('caseLow')), circle([86.4, 12.6], 2.4, p('sensor')), circle([86.0, 12.2], 0.8, p('lens'))], { opacity: showSensor }),
    circle([C, C], round(R + 1.1), 'bevel'),
    circle([C, C], R, 'dial'),
    repeat(60, i => tick(i, p)),
    ...Array.from({ length: 12 }, (_, k) => numeral(k + 1, p)).flat(),
    ...moon(C, 36.2, p),
    ...sun(C, 63.2, p),
    group([
      sceneText([round(C - 0.6), C], clock.weekday, 3.4, p('unlit'), { weight: 'medium', width: 112, anchor: 'end', case: 'upper' }),
      sceneText([round(C + 0.6), C], clock.day, 3.4, p('unlit'), { weight: 'medium', width: 112, anchor: 'start' }),
    ], { opacity: showDate }),
  ], { equivalent: clock.shortTime, cadence: 'minute', paints }), { field: setting(settings, 'finish'), equals: finish })
}

const dial = stack({ axis: 'vertical', fill: true }, ...(['auto', 'silver', 'graphite'] as Finish[]).map(face))

// Silver is bead-blasted aluminium with ink markings and white light; graphite is the same part anodised dark, with a
// warmer light so it stays gentle in a dark room.
const silver = {
  caseHigh: '#d8d8d7', case: '#c6c6c5', caseLow: '#a9a9a9',
  rimShade: '#828282', rim: '#b2b2b1', rimLight: '#e4e4e3',
  dialHigh: '#b0b0af', dial: '#a1a1a1', dialLow: '#8c8c8c',
  unlit: '#3a3b3d', lit: '#ffffff', glow: '#d4d4d3',
  lens: '#2a2c30', sensor: '#0d0e10',
}
const graphite = {
  caseHigh: '#3a3b3e', case: '#2b2c2f', caseLow: '#1f2022',
  rimShade: '#0c0c0d', rim: '#202123', rimLight: '#4a4b4f',
  dialHigh: '#2a2b2e', dial: '#222326', dialLow: '#1a1b1d',
  unlit: '#46474b', lit: '#fbf4e6', glow: '#ffe9c4',
  lens: '#2f3136', sensor: '#08090a',
}
const capital = (name: string) => name[0]!.toUpperCase() + name.slice(1)
const palette = Object.fromEntries(Object.keys(silver).flatMap(name => {
  const key = name as keyof typeof silver
  return [
    ['auto' + capital(name), { light: silver[key], dark: graphite[key] }],
    ['silver' + capital(name), { light: silver[key], dark: silver[key] }],
    ['graphite' + capital(name), { light: graphite[key], dark: graphite[key] }],
  ]
}))

export default widget('demo.lit-dial', '1.0.0', 'Lit dial', [], {
  // The case is the tile, so the face bleeds to its rounded edge.
  '2x2': { root: modify(dial, bleed('all')) },
  '4x4': { root: modify(dial, bleed('all')) },
}, settings, palette)
