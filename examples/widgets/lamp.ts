// Light (HAK-291): v2's haku.lamp (ADR-033 amendment, lights), for light.control.v1. A lit circle at 1×1 and a lit
// pill at 2×1 switch on a tap; at 2×2, 4×1 and 4×2 the whole tile is a brightness slider and a tap switches power. While
// on, the tile is lit in the light's own warmth: amber at 2700 K through neutral to a cool tint at 6500 K. The state line
// reads "64% · 3,000 K", or "Colour" while the light shows a colour. The drawer holds power, brightness, warmth and
// effects (and a group's lights); a long press opens it.
import { capsule, choiceRow, drawer, icon, iconSetting, input, levelRow, lit, optional, range, section, setting, stack, text, textSetting, toggle, toggleRow, value, widget, preview } from 'haku-sdk/widgets'
import { moment } from './samples.ts'
import type { WidgetNode, WidgetPredicate, WidgetRef } from 'haku-sdk/widgets'
import { groupState, membersSection, secondary, withFailure } from './switches.ts'

// v2's compact named control: shallow block insets leave room for two name lines and the state.
const named = { padding: { vertical: 6, start: 16, end: 12 } }

const light = input('light', 'light.control.v1')
const fields = light as unknown as { field: (name: string) => WidgetRef; action: (name: string) => { input: string; name: string } }
const field = fields.field
const isOn = field('isOn')
const level = field('level')
const kelvin = field('warmth.kelvin')
const settings = { label: textSetting('Name', 'Light'), icon: iconSetting('Icon', 'lightbulb') }
const name = setting(settings, 'label')
const glyph = icon(setting(settings, 'icon'), undefined, 24, isOn)
const group = groupState(fields)
const on: WidgetPredicate = { field: isOn, equals: true }

const stateType = { size: 13, weight: 'regular', tracking: 'tight' } as const
const stateWord = (copy: string): WidgetNode => ({ ...text(copy, 'label', stateType), level: 'secondary' }) as WidgetNode

/** "64% · 3,000 K" while on, "Colour" for a light showing a colour, the group's count while partly on, "Off" while off. */
const stateLine = (shown: WidgetRef): WidgetNode => stack({ axis: 'vertical', align: 'start', gap: 0 }, ...withFailure(
  { ...group.count, when: [on, ...group.mixed] },
  { ...stack({ axis: 'horizontal', align: 'baseline', gap: 0 },
    value(shown, { unit: '%', typography: stateType }),
    // v2's "64% · 3,000 K". Google Sans Flex sets wider than v2's Geist, so the line is tracked a little tighter, with
    // narrow spaces around the dot, to keep it whole on a 2×1 pill. Where the tile is still too narrow for both (100%,
    // or a small zoom), the warmth gives way and the level stays.
    optional(stack({ axis: 'horizontal', align: 'baseline', gap: 0 },
      { ...stateWord('\u202f·\u202f'), when: [{ any: [{ field: kelvin, present: true }, { field: field('supports.warmth'), equals: true }] }] },
      { ...value(kelvin, { unit: ' K', digits: 0, typography: stateType }), when: [{ field: kelvin, present: true }] },
      { ...stateWord('Colour'), when: [{ field: kelvin, present: false }, { field: field('supports.warmth'), equals: true }] },
    )),
  ), when: [on, ...group.whole] },
  { ...secondary('Off'), when: [{ field: isOn, equals: false }] },
))
const nameBlock = (shown: WidgetRef, size: number, lines: 1 | 2 = 2) =>
  stack({ axis: 'vertical', align: 'start', gap: 2 }, text(name, 'title', { size, weight: 'medium', lines }), stateLine(shown))

const power = (content: WidgetNode) => toggle(isOn, fields.action('setPower'), { label: 'Light', arg: 'isOn', plain: true, style: () => content })
/** The whole tile dims: drag from where the finger is, a tap switches power (ADR-033 amendment, lights). */
const dimmer = (axis: 'horizontal' | 'vertical', content: (shown: WidgetRef) => WidgetNode) => range(level, fields.action('setLevel'), {
  label: 'Brightness', arg: 'level', min: 0, max: 100, step: 1, axis, drag: 'relative',
  tap: { action: fields.action('setPower'), arg: 'isOn', value: isOn },
  policy: { send: 'continuous', feedback: 'optimistic' },
  style: s => content(s.value), tapStyle: s => content(s.value),
})
const litTile = (layout: Parameters<typeof lit>[0]) => lit(layout, { when: [on], mixed: group.mixed, tint: kelvin })

const base = widget('demo.lamp', '1.0.0', 'Light', [light], {
  '1x1': litTile(capsule(power(glyph))),
  '2x1': litTile(capsule(power(stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 12, fill: true }, glyph, nameBlock(level, 14))), named)),
  '2x2, 2x3, 2x4': litTile(dimmer('vertical', shown => stack({ axis: 'vertical', align: 'start', justify: 'between', fill: true }, glyph, nameBlock(shown, 16)))),
  '3x1, 4x1, 5x1, 6x1': litTile(capsule(dimmer('horizontal', shown => stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 12, fill: true }, glyph, nameBlock(shown, 14, 1))))),
  '3x2, 4x2, 5x2, 6x2': litTile(dimmer('horizontal', shown => stack({ axis: 'vertical', align: 'start', justify: 'between', fill: true }, glyph, nameBlock(shown, 16)))),
}, settings, undefined, drawer([
  section(undefined,
    toggleRow('Power', isOn, fields.action('setPower'), { arg: 'isOn', icon: 'lightbulb' }),
    levelRow('Brightness', level, fields.action('setLevel'), { arg: 'level', min: 0, max: 100, unit: '%', when: [{ field: field('supports.level'), equals: true }] }),
    levelRow('Warmth', kelvin, fields.action('setWarmth'), {
      arg: 'kelvin', min: 1000, max: 12000, step: 50, unit: ' K', gradient: 'warmth',
      limits: { min: field('warmth.min'), max: field('warmth.max') }, when: [{ field: field('supports.warmth'), equals: true }],
    }),
  ),
  { ...section('Effect', choiceRow('Effect', field('effect'), fields.action('setEffect'), { arg: 'effect', options: field('effects') })),
    when: [{ field: field('supports.effect'), equals: true }] },
  membersSection(fields, 'Lights'),
], name))

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, settings: { label: 'Reading lamp' }, reports: { light: { isOn: true, level: 64, warmth: { kelvin: 3000, min: 2202, max: 6535 }, effect: 'None', effects: ['None', 'Candle', 'Party'], supports: { level: true, warmth: true, effect: true } } } })
