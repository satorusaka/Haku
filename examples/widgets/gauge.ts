import { scaleToFill, caption, choiceSetting, colorSetting, frame, gauge, icon, iconSetting, input, modify, numberSetting, overlay, preview, presets, setting, stack, text, textSetting, value, when, widget } from 'haku-sdk/widgets'
import type { WidgetNode, WidgetPredicate } from 'haku-sdk/widgets'
import { readingPalette } from './reading-paints.ts'
import { chartPresets } from './presets.ts'
import { moment } from './samples.ts'

// Gauge (Chart Widgets H, I, I2 and J, HAK-490): one number now against a fixed scale, such as a battery, a humidity or
// an air quality index, as sensor.number.v1. The grey track runs the whole arc or row and the value is drawn over it in
// the Owner's colour.
//
// The style follows the size, so it stays one widget: 1×1 a ring with the number inside, 2×1 the name and a word beside
// a small ring, 2×2 a ¾ arc with the number and word in its middle, 4×2 a half gauge with its ends labelled beside the
// reading, 4×1 a tick meter. The one-row sizes are where a ring and a tick meter both fit, so Style picks there: Auto
// (a ring at 2×1, ticks at 4×1), Dial (rings) or Ticks (tick meters). The word is Low under the Low limit, High over the
// High limit, else Normal.
const sensor = input('sensor', 'sensor.number.v1')
const settings = {
  label: textSetting('Name', 'Level'),
  icon: iconSetting('Icon', 'speed'),
  color: colorSetting('Colour'),
  min: numberSetting('Min', 0, -100000, 100000, 0.1),
  max: numberSetting('Max', 100, -100000, 100000, 0.1),
  low: numberSetting('Low under', 20, -100000, 100000, 0.1),
  high: numberSetting('High over', 80, -100000, 100000, 0.1),
  style: choiceSetting('Style', 'auto', [{ value: 'auto', label: 'Auto' }, { value: 'dial', label: 'Dial' }, { value: 'ticks', label: 'Ticks' }]),
}
const name = setting(settings, 'label')
const reading = sensor.field('value')
const range: [ReturnType<typeof setting>, ReturnType<typeof setting>] = [setting(settings, 'min'), setting(settings, 'max')]
const look = { in: range, paint: 'accent', track: 'rail', fallback: 'Reading unavailable' }

/** The reading with its unit, in the sensor's own precision. */
const number = (size: number, unit: number | false, weight: 'thin' | 'regular' | 'medium' = 'thin') => value(reading, {
  ...(unit === false ? {} : { unit: sensor.field('unit'), unitStyle: 'compact' as const, unitTypography: { size: unit } }),
  digits: sensor.field('digits'), fallback: '—', typography: { size, weight, numerals: 'tabular' },
})

/** Low, High or Normal against the Owner's limits; nothing while the reading is unknown. */
const word = (size: number, weight: 'regular' | 'medium', level: 'primary' | 'secondary') => {
  const say = (words: string, ...conditions: WidgetPredicate[]) => when({ ...text(words, 'body', { size, weight }), level }, ...conditions)
  return stack({ axis: 'vertical', align: 'start', gap: 0 },
    say('Low', { field: reading, below: setting(settings, 'low') }),
    say('High', { field: reading, above: setting(settings, 'high') }),
    say('Normal', { field: reading, present: true }, { field: reading, below: setting(settings, 'low'), not: true }, { field: reading, above: setting(settings, 'high'), not: true }),
  )
}

/** Centred in `width` × `height`, set smaller when it is wider, as a big reading in a small ring. */
const fitted = (inside: WidgetNode, width: number, height: number) =>
  modify(stack({ axis: 'horizontal', align: 'center', justify: 'center', fill: true }, modify(inside, scaleToFill({ min: 0.4, max: 1 }))), frame({ width, height }))

/** A ring `size` px across with `inside` centred in it, inside the ring's hole. */
const ring = (size: number, inside: WidgetNode) =>
  modify(gauge(reading, { ...look, style: 'ring', thickness: 10 }),
    overlay(modify(stack({ axis: 'horizontal', align: 'center', justify: 'center', fill: true }, fitted(inside, size - 24, size - 24)), frame({ width: size, height: size })), 'topStart'),
    frame({ width: size, height: size }))

/** A tick meter `height` px tall across the width, `count` ticks. */
const ticks = (count: number) => modify(gauge(reading, { ...look, style: 'ticks', count }), frame({ width: 'fill', height: 18 }))

const style = (...names: string[]): WidgetPredicate => names.length === 1 ? { field: setting(settings, 'style'), equals: names[0]! }
  : { any: names.map(equals => ({ field: setting(settings, 'style'), equals })) }

/** One row: the name and the reading over a tick meter (J). */
const meter = (count: number) => stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 6, fill: true },
  stack({ axis: 'horizontal', align: 'baseline', justify: 'between', gap: 8 }, text(name, 'caption', { lines: 1 }), number(13, 11, 'medium')),
  ticks(count),
)
/** One row: the name and the word beside a small ring with the number inside (H). */
const dial = stack({ axis: 'horizontal', align: 'center', justify: 'between', gap: 8, fill: true },
  modify(stack({ axis: 'vertical', align: 'stretch', gap: 3 }, text(name, 'caption', { lines: 1 }), word(15, 'medium', 'primary')), frame({ width: 'fill' })),
  ring(40, number(12, false, 'medium')),
)

const base = widget('haku.gauge', '1.0.0', 'Gauge', [sensor], {
  '1x1': { padding: 'tight', root: stack({ axis: 'vertical', align: 'center', justify: 'center', fill: true }, ring(50, number(14, 9, 'medium'))) },
  '2x1': stack({ axis: 'vertical', align: 'stretch', fill: true },
    when(dial, style('auto', 'dial')),
    when(meter(22), style('ticks')),
  ),
  '4x1': stack({ axis: 'vertical', align: 'stretch', fill: true },
    when(meter(48), style('auto', 'ticks')),
    when(dial, style('dial')),
  ),
  // A ¾ arc 112 px across at the foot, the number and the word in its middle (I).
  '2x2': stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 4, fill: true },
    stack({ axis: 'horizontal', align: 'start', justify: 'between', gap: 8 }, text(name, 'caption', { lines: 1 }), icon(setting(settings, 'icon'), undefined, 14)),
    stack({ axis: 'horizontal', align: 'center', justify: 'center' },
      modify(gauge(reading, { ...look, style: 'arc', thickness: 8 }),
        // The words sit in the circle's middle, 56 px down: centred in the 84 px over the arc's foot.
        overlay(modify(stack({ axis: 'horizontal', align: 'center', justify: 'center', fill: true },
          stack({ axis: 'vertical', align: 'center', gap: 2 }, fitted(number(30, false), 84, 36), word(12, 'regular', 'secondary'))),
          frame({ width: 112, height: 84 })), 'bottomStart'),
        frame({ width: 112, height: 98 }))),
  ),
  // Words on the left, a half gauge on the right with its ends labelled (I2).
  '4x2': stack({ axis: 'horizontal', align: 'stretch', justify: 'between', gap: 12, fill: true },
    modify(stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 4, fill: true },
      stack({ axis: 'vertical', align: 'stretch', gap: 4 }, text(name, 'caption', { lines: 1 }), number(34, 14)),
      word(12, 'regular', 'secondary'),
    ), frame({ width: 'fill' })),
    stack({ axis: 'vertical', align: 'end', justify: 'end' },
      modify(gauge(reading, { ...look, style: 'half', thickness: 8, labels: range }), frame({ width: 140, height: 93 }))),
  ),
}, settings, readingPalette)

// A made-up humidity for the catalog and the loading skeleton (doc 30).
export default presets(preview(base, { ...moment, settings: { label: 'Bathroom humidity', icon: 'humidity_percentage', color: 'teal' }, reports: { sensor: { value: 58, unit: '%', digits: 0 } } }), chartPresets['haku.gauge'])
