import {
  type WidgetSceneMark, type WidgetSceneNumber, type WidgetScenePaint, bleed, choiceSetting, circle, clock, compare, glide, group, line, modify, mul,
  repeat, scene, sceneText, select, setting, stack, toggleSetting, when, widget,
} from 'haku-sdk/widgets'

// A handless clock with a recessed dial, after a lit-dial desk clock. There are no hands: the current hour's numeral
// lights up, and the minute ticks light one by one from 12, so the lit arc reads the minutes. The tile keeps Haku's
// own background and corners; the dial is sunk into it with a bevel that shades whatever background is behind it.
// Lit marks glow with a blurred copy drawn under the sharp one. Geometry is computed here and shipped as literals.

const settings = {
  finish: choiceSetting('Finish', 'auto', [
    { value: 'auto', label: 'Match theme' }, { value: 'silver', label: 'Silver' }, { value: 'graphite', label: 'Graphite' },
  ]),
  date: toggleSetting('Date', true),
}
type Finish = 'auto' | 'silver' | 'graphite'

const C = 50, R = 43.6
const round = (value: number) => Math.round(value * 100) / 100
const toward = (degrees: number, distance: number): [number, number] => {
  const a = degrees * Math.PI / 180
  return [round(C + Math.sin(a) * distance), round(C - Math.cos(a) * distance)]
}
const on = (condition: Parameters<typeof select>[0]) => select(condition, 1, 0)

// The tick ring sits just inside the dial edge. Ticks are drawn at 12 and turned into place.
const TICK_OUT = 41.4, TICK_IN = 38.5
const NUMERAL_R = 29.5, NUMERAL_SIZE = 6.9
const font = { weight: 440, width: 116 } as const

/** A tick at minute `i`, turned into place. `lit` fades it in once the minute reaches it. */
const tickAt = (i: WidgetSceneNumber, stroke: number, paint: string, lit: boolean) => {
  const mark = group([line(C, round(C - TICK_OUT), C, round(C - TICK_IN), stroke, paint, { cap: 'butt' })], {
    rotate: [mul(i, 6), C, C], ...(lit ? { opacity: on(compare('lte', mul(i, 6), clock.minuteAngle)) } : {}),
  })
  return lit ? glide(mark) : mark
}
/** An hour numeral's lit copy: shown while the hour hand would be in its 30° sector. 12 owns 0°–30°. */
const litNumeral = (hour: number, paint: string) => {
  const from = (hour % 12) * 30
  return glide(group([sceneText(toward(hour * 30, NUMERAL_R), String(hour), NUMERAL_SIZE, paint, font)], {
    opacity: select(compare('lt', clock.hourAngle, from + 30), on(compare('gte', clock.hourAngle, from)), 0),
  }))
}
const hours = Array.from({ length: 12 }, (_, k) => k + 1)

function face(finish: Finish) {
  const p = (name: string) => finish + name[0]!.toUpperCase() + name.slice(1)
  const paints: Record<string, WidgetScenePaint> = {
    // The recess: shaded where the rim hides the light at the top left, catching it at the bottom right. The stops are
    // translucent, so the bevel works on any tile background. A dark tile needs a deeper shade and a softer catch light
    // than a light one, so each stop's opacity follows the display theme.
    bevel: { type: 'linear', from: [22, 16], to: [78, 84], stops: [
      [0, 'shade', { light: 0.3, dark: 0.55 }], [0.5, 'shade', 0], [1, 'shine', { light: 0.5, dark: 0.2 }],
    ] },
    // The matte dial, a touch brighter off-centre towards the light.
    dial: { type: 'radial', center: [40, 38], radius: 62, stops: [[0, p('dialHigh')], [0.62, p('dial')], [1, p('dialLow')]] },
  }
  const marks: WidgetSceneMark[] = [
    circle([C, C], round(R + 1.1), 'bevel'),
    circle([C, C], R, 'dial'),
    repeat(60, i => tickAt(i, 0.72, p('unlit'), false)),
    ...hours.map(hour => sceneText(toward(hour * 30, NUMERAL_R), String(hour), NUMERAL_SIZE, p('unlit'), font)),
    // The glow: lit ticks and the lit numeral again, wider and blurred, in one filtered layer under the sharp ones.
    group([
      repeat(60, i => tickAt(i, 1.5, p('glow'), true)),
      ...hours.map(hour => litNumeral(hour, p('glow'))),
    ], { blur: 1.1, opacity: 0.85 }),
    repeat(60, i => tickAt(i, 0.76, p('lit'), true)),
    ...hours.map(hour => litNumeral(hour, p('lit'))),
    group([
      sceneText([round(C - 0.7), C], clock.weekday, 3.8, p('unlit'), { weight: 'medium', width: 112, anchor: 'end', case: 'upper' }),
      sceneText([round(C + 0.7), C], clock.day, 3.8, p('unlit'), { weight: 'medium', width: 112, anchor: 'start' }),
    ], { opacity: on(setting(settings, 'date')) }),
  ]
  return when(scene([100, 100], marks, { equivalent: clock.shortTime, cadence: 'minute', paints }),
    { field: setting(settings, 'finish'), equals: finish })
}

const dial = stack({ axis: 'vertical', fill: true }, ...(['auto', 'silver', 'graphite'] as Finish[]).map(face))

// Silver is bead-blasted aluminium with ink markings and white light; graphite is the same part anodised dark, with a
// warmer light so it stays gentle in a dark room.
const silver = { dialHigh: '#b0b0af', dial: '#a1a1a1', dialLow: '#8c8c8c', unlit: '#3a3b3d', lit: '#ffffff', glow: '#ffffff' }
const graphite = { dialHigh: '#2a2b2e', dial: '#222326', dialLow: '#1a1b1d', unlit: '#46474b', lit: '#fbf4e6', glow: '#ffdfa8' }
const capital = (name: string) => name[0]!.toUpperCase() + name.slice(1)
const palette = {
  shade: { light: '#000000', dark: '#000000' },
  shine: { light: '#ffffff', dark: '#ffffff' },
  ...Object.fromEntries(Object.keys(silver).flatMap(name => {
    const key = name as keyof typeof silver
    return [
      ['auto' + capital(name), { light: silver[key], dark: graphite[key] }],
      ['silver' + capital(name), { light: silver[key], dark: silver[key] }],
      ['graphite' + capital(name), { light: graphite[key], dark: graphite[key] }],
    ]
  })),
}

export default widget('demo.lit-dial', '1.2.0', 'Lit dial', [], {
  // The dial bleeds to the tile edge; Haku draws the tile's background and corners.
  '2x2': { root: modify(dial, bleed('all')) },
  '4x4': { root: modify(dial, bleed('all')) },
}, settings, palette)
