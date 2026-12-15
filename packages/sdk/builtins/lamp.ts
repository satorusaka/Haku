import { and, bind, Choice, defineWidget, DrawerLevel, DrawerToggle, fallback, format, groupOf, HStack, Icon, icon, join, Label, match, not, Section, setting, Slider, Title, Toggle, text, VStack } from '../src/index.ts'
import type { V2Expression, V2WidgetNode } from '../src/index.ts'
import { iconSetting } from './controls.ts'

// Light (ADR-033 amendment, lights) for light.control.v1: a circle switch at 1×1 and a lit pill at 2×1; at 2×2, 4×1
// and 4×2 the whole tile is a brightness slider and a tap toggles power. While on, the tile is lit in the light's own
// warmth: amber at 2700 K through neutral to a cool tint at 6500 K. The state line reads "64% · 3,000 K", or "Colour"
// while the light shows a colour. The More drawer holds power, brightness, warmth and effects (and a group's lights); a
// long-press opens it.
// Haku DS "Catalog · Controls · HA proposal" (Light 2×2 lit warm) and the Light More drawer on "Widget language v2".
// The key is haku.lamp because haku.light is the retired Light widget, kept for old revisions.
const field = (name: string) => bind(`light.${name}`)
const isOn = field('isOn')
const level = field('level')
const kelvin = field('warmth.kelvin')
const name = setting('label')
const status: V2Expression = { bind: 'status' }
// A light group (ADR-033 amendment, groups): half lit while some are on, "2 of 4 on", and its lights in the drawer.
const group = groupOf('light', 'Lights')

/** "3,000 K"; "Colour" while a light that has warmth shows a colour; nothing for a light without warmth. */
const warmthWords = fallback(format.number(kelvin, { digits: 0, unit: 'K' }), match(and(isOn, field('supports.warmth')), { true: 'Colour' }))
/**
 * The state line: "64% · 3,000 K" while on, "2 of 4 on" for a group partly on, "Off" while off; the widget's status
 * takes its place while there is one.
 */
const state = [
  Label(status, { when: status, lines: 1 }),
  Label(group.count, { when: and(not(status), isOn, group.mixed), lines: 1 }),
  Label(join(' · ', format.percent(level), warmthWords), { when: and(not(status), isOn, not(group.mixed)), lines: 1 }),
  Label('Off', { when: and(not(status), not(isOn)), lines: 1 }),
]
const nameBlock = (lines: 1 | 2 = 1) => VStack([Title(name, { lines }), ...state], { gap: 0 })
const dimmer = (axis: 'horizontal' | 'vertical', content: V2WidgetNode[], named = false): V2WidgetNode => Slider('light', 'setLevel', level, { min: 0, max: 100 }, {
  axis, content, tap: { action: 'setPower', value: isOn }, ...(named ? { contentLayout: 'named' as const } : {}),
})

export default defineWidget({
  key: 'haku.lamp', release: '1.1.0', title: 'Light',
  inputs: { light: 'light.control.v1' },
  settings: { label: text('Name', 'Light'), icon: icon('Icon', 'lightbulb') },
  container: { lit: isOn, litTint: kelvin },
  drawer: {
    sections: [
      Section(undefined, [
        DrawerToggle('Power', 'light', 'setPower', isOn, { icon: 'lightbulb' }),
        DrawerLevel('Brightness', 'light', 'setLevel', level, { min: 0, max: 100 }, { unit: '%', when: field('supports.level') }),
        DrawerLevel('Warmth', 'light', 'setWarmth', kelvin, { min: 1000, max: 12000, step: 50 }, {
          unit: ' K', gradient: 'warmth', limits: { min: field('warmth.min'), max: field('warmth.max') }, when: field('supports.warmth'),
        }),
      ]),
      Section('Effect', [Choice('Effect', 'light', 'setEffect', field('effect'), 'light.effects')], { when: field('supports.effect') }),
      group.section,
    ],
  },
  layouts: {
    '1x1': Toggle('light', 'setPower', isOn, { content: [Icon(iconSetting)], mixed: group.mixed }),
    '2x1': Toggle('light', 'setPower', isOn, { content: [HStack([Icon(iconSetting), nameBlock(2)], { gap: 3 })], contentLayout: 'named', mixed: group.mixed }),
    '2x2': dimmer('vertical', [Icon(iconSetting), nameBlock(2)]),
    '4x1': dimmer('horizontal', [HStack([Icon(iconSetting), nameBlock()], { gap: 3 })]),
    '4x2': dimmer('horizontal', [Icon(iconSetting), nameBlock(2)]),
  },
  preview: {
    inputs: {
      light: {
        isOn: true, level: 64, warmth: { kelvin: 3000, min: 2202, max: 6535 }, effect: 'None', effects: ['None', 'Candle', 'Party'],
        supports: { level: true, warmth: true, effect: true },
      },
    },
    settings: { label: 'Living room' },
  },
})
