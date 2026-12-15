import { and, bind, Choice, defineWidget, DrawerLevel, DrawerToggle, fallback, format, groupOf, HStack, Icon, icon, join, Label, not, Section, setting, Slider, Title, Toggle, text, VStack } from '../src/index.ts'
import type { V2Expression, V2WidgetNode } from '../src/index.ts'
import { iconSetting } from './controls.ts'

// Fan (ADR-033 amendment, fans) for fan.control.v1: a circle switch at 1×1 and a lit pill at 2×1; at 2×2 and 4×1 the
// whole tile is a speed slider and a tap toggles power. The glyph turns slowly while the fan is on, and holds still in
// low power and under reduced motion. The state line reads "50% · Sleep" (the speed and the preset). The More drawer
// holds power and speed, the preset, oscillation and direction (and a fan group's fans); a long-press opens it.
// Haku DS "Catalog · Controls · HA proposal" and the Fan More drawer on "Widget language v2 - reference".
const field = (name: string) => bind(`fan.${name}`)
const isOn = field('isOn')
const speed = field('speed')
const name = setting('label')
const status: V2Expression = { bind: 'status' }
// A fan group (ADR-033 amendment, groups): half lit while some are on, "2 of 4 on", and its fans in the drawer.
const group = groupOf('fan', 'Fans')

/**
 * The state line: "50% · Sleep" while on (a fan without speeds says its preset, else "On"), "2 of 4 on" for a group
 * partly on, "Off" while off; the widget's status takes its place while there is one.
 */
const speeds = field('supports.speed')
const steady = and(not(status), isOn, not(group.mixed))
const state = [
  Label(status, { when: status, lines: 1 }),
  Label(group.count, { when: and(not(status), isOn, group.mixed), lines: 1 }),
  Label(join(' · ', format.percent(speed), field('preset')), { when: and(steady, speeds), lines: 1 }),
  Label(fallback(field('preset'), 'On'), { when: and(steady, not(speeds)), lines: 1 }),
  Label('Off', { when: and(not(status), not(isOn)), lines: 1 }),
]
const glyph = Icon(iconSetting, { spin: isOn })
const nameBlock = (lines: 1 | 2 = 1) => VStack([Title(name, { lines }), ...state], { gap: 0 })
const speedSlider = (axis: 'horizontal' | 'vertical', content: V2WidgetNode[]): V2WidgetNode => Slider('fan', 'setSpeed', speed, { min: 0, max: 100 }, {
  axis, content, tap: { action: 'setPower', value: isOn },
})
const choiceLabels = { forward: 'Forward', reverse: 'Reverse' }

export default defineWidget({
  key: 'haku.fan', release: '1.1.0', title: 'Fan',
  inputs: { fan: 'fan.control.v1' },
  settings: { label: text('Name', 'Fan'), icon: icon('Icon', 'mode_fan') },
  container: { lit: isOn },
  drawer: {
    sections: [
      Section(undefined, [
        DrawerToggle('Power', 'fan', 'setPower', isOn, { icon: 'mode_fan' }),
        DrawerLevel('Speed', 'fan', 'setSpeed', speed, { min: 0, max: 100 }, { unit: '%', when: field('supports.speed') }),
        DrawerToggle('Oscillate', 'fan', 'setOscillating', field('oscillating'), { icon: 'swap_horizontal_circle', when: field('supports.oscillate') }),
      ]),
      Section('Preset', [Choice('Preset', 'fan', 'setPreset', field('preset'), 'fan.presets')], { when: field('supports.preset') }),
      Section('Direction', [Choice('Direction', 'fan', 'setDirection', field('direction'), 'fan.directions', {
        labels: choiceLabels, icons: { forward: 'arrow_forward', reverse: 'arrow_back' },
      })], { when: field('supports.direction') }),
      group.section,
    ],
  },
  layouts: {
    '1x1': Toggle('fan', 'setPower', isOn, { content: [glyph], mixed: group.mixed }),
    '2x1': Toggle('fan', 'setPower', isOn, { content: [HStack([glyph, nameBlock(2)], { gap: 3 })], contentLayout: 'named', mixed: group.mixed }),
    '2x2': speedSlider('vertical', [glyph, nameBlock(2)]),
    '4x1': speedSlider('horizontal', [HStack([glyph, nameBlock()], { gap: 3 })]),
  },
  preview: {
    inputs: {
      fan: {
        isOn: true, speed: 50, speedStep: 25, preset: 'Sleep', presets: ['Auto', 'Sleep', 'Breeze'], oscillating: true, direction: 'forward',
        directions: ['forward', 'reverse'], supports: { speed: true, preset: true, oscillate: true, direction: true },
      },
    },
    settings: { label: 'Bedroom' },
  },
})
