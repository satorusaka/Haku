// Fan (ADR-033 amendment, fans; HAK-311): v2's haku.fan on v3, for fan.control.v1. A lit circle at 1×1 and a lit pill at
// 2×1 switch on a tap; at 2×2 and 4×1 the whole tile is a speed slider and a tap switches power. The glyph turns slowly
// while the fan is on, and holds still in Low power and under reduced motion. The state line reads "50% · Sleep" (the
// speed and the preset). The More drawer holds power and speed, the preset, oscillation and direction (and a fan
// group's fans); a long press opens it.
import { capsule, choiceRow, drawer, frame, icon, iconSetting, input, levelRow, lit, modify, range, section, setting, stack, text, textSetting, toggle, toggleRow, value, widget, preview } from '@haku/sdk/v3'
import { moment } from './samples.ts'
import type { V3Node, V3Predicate, V3Ref } from '@haku/sdk/v3'
import { groupState, membersSection, secondary, withFailure } from './switches.ts'

// v2's compact named control: shallow block insets leave room for two name lines and the state.
const named = { padding: { vertical: 6, start: 16, end: 12 } }

const fan = input('fan', 'fan.control.v1')
const fields = fan as unknown as { field: (name: string) => V3Ref; action: (name: string) => { input: string; name: string } }
const field = fields.field
const isOn = field('isOn'), speed = field('speed'), preset = field('preset')
const settings = { label: textSetting('Name', 'Fan'), icon: iconSetting('Icon', 'mode_fan') }
const name = setting(settings, 'label')
const group = groupState(fields)
// The Owner's icon, filled while on, turning while on. On the half-lit switch tiles a group partly on keeps the outline, as v2.
const turning = (filled?: V3Ref): V3Node => ({ ...icon(setting(settings, 'icon'), undefined, 24, filled), spin: isOn }) as V3Node
const glyph = turning(isOn)
const switchGlyph: V3Node = stack({ axis: 'horizontal', align: 'center' }, { ...glyph, when: group.whole }, { ...turning(), when: group.mixed })
const on: V3Predicate = { field: isOn, equals: true }
const speeds: V3Predicate = { field: field('supports.speed'), equals: true }
const noSpeeds: V3Predicate = { field: field('supports.speed'), equals: false }

/** Takes the width its stack offers, so text inside ends in an ellipsis instead of running off the tile. */
const offered = (node: V3Node): V3Node => modify(node, frame({ width: 'fill' }))
/** "50% · Sleep" (or "75%" with no preset), the preset or "On" for a fan without speeds, a group's count, or "Off". */
const stateLine = (shown: V3Ref): V3Node => offered(stack({ axis: 'vertical', align: 'start', gap: 0 }, ...withFailure(
  { ...group.count, when: [on, ...group.mixed] },
  { ...offered(stack({ axis: 'horizontal', align: 'baseline', gap: 0 },
    value(shown, { unit: '%', typography: { size: 13, weight: 'regular' } }),
    { ...secondary(' · '), when: [{ field: preset, present: true }] },
    // The preset takes what the speed and dot leave, and alone ends in an ellipsis.
    { ...offered(secondary(preset)), when: [{ field: preset, present: true }] },
  )), when: [on, speeds, ...group.whole] },
  { ...secondary(preset), when: [on, noSpeeds, { field: preset, present: true }, ...group.whole] },
  { ...secondary('On'), when: [on, noSpeeds, { field: preset, present: false }, ...group.whole] },
  { ...secondary('Off'), when: [{ field: isOn, equals: false }] },
)))
const nameBlock = (shown: V3Ref, size: number, lines: 1 | 2 = 2) =>
  offered(stack({ axis: 'vertical', align: 'start', gap: 2 }, text(name, 'title', { size, weight: 'medium', lines }), stateLine(shown)))

const power = (content: V3Node) => toggle(isOn, fields.action('setPower'), { label: 'Fan', arg: 'isOn', plain: true, style: () => content })
/** The whole tile sets the speed: drag from where the finger is, a tap switches power. */
const speedSlider = (axis: 'horizontal' | 'vertical', content: (shown: V3Ref) => V3Node) => range(speed, fields.action('setSpeed'), {
  label: 'Speed', arg: 'speed', min: 0, max: 100, step: 1, axis, drag: 'relative',
  tap: { action: fields.action('setPower'), arg: 'isOn', value: isOn },
  policy: { send: 'continuous', feedback: 'optimistic' },
  style: s => content(s.value), tapStyle: s => content(s.value),
})
// A group partly on is half lit on the switch tiles; the speed tiles light whenever the group is on, as v2.
const litTile = (layout: Parameters<typeof lit>[0], mixed = true) => lit(layout, { when: [on], ...(mixed ? { mixed: group.mixed } : {}) })

const base = widget('demo.fan', '1.0.0', 'Fan', [fan], {
  '1x1': litTile(capsule(power(switchGlyph))),
  '2x1': litTile(capsule(power(stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 12, fill: true }, switchGlyph, nameBlock(speed, 14))), named)),
  '2x2..2x4': litTile(speedSlider('vertical', shown => stack({ axis: 'vertical', align: 'start', justify: 'between', fill: true }, glyph, nameBlock(shown, 16))), false),
  '3x1..6x1': litTile(capsule(speedSlider('horizontal', shown => stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 12, fill: true }, glyph, nameBlock(shown, 14, 1)))), false),
}, settings, undefined, drawer([
  section(undefined,
    toggleRow('Power', isOn, fields.action('setPower'), { arg: 'isOn', icon: 'mode_fan' }),
    levelRow('Speed', speed, fields.action('setSpeed'), { arg: 'speed', min: 0, max: 100, unit: '%', when: [speeds] }),
    toggleRow('Oscillate', field('oscillating'), fields.action('setOscillating'), {
      arg: 'oscillating', icon: 'swap_horizontal_circle', when: [{ field: field('supports.oscillate'), equals: true }],
    }),
  ),
  { ...section('Preset', choiceRow('Preset', preset, fields.action('setPreset'), { arg: 'preset', options: field('presets') })),
    when: [{ field: field('supports.preset'), equals: true }] },
  { ...section('Direction', choiceRow('Direction', field('direction'), fields.action('setDirection'), {
    arg: 'direction', options: field('directions'), labels: { forward: 'Forward', reverse: 'Reverse' }, icons: { forward: 'arrow_forward', reverse: 'arrow_back' },
  })), when: [{ field: field('supports.direction'), equals: true }] },
  membersSection(fields, 'Fans'),
], name))

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, settings: { label: 'Ceiling fan' }, reports: { fan: { isOn: true, speed: 50, speedStep: 25, preset: 'Sleep', presets: ['Normal', 'Sleep', 'Breeze'], oscillating: false, direction: 'forward', directions: ['forward', 'reverse'], supports: { speed: true, preset: true, oscillate: true, direction: true } } } })
