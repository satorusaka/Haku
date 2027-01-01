// Slider (HAK-292): v2's haku.slider (ADR-033), for control.level.v1: a dimmable light, a fan's speed, a blind's
// position. The whole tile is the track with a raised, lit level; a drag follows the finger from where it lands, and a
// tap switches power where the device switches. The level reads "Off" at 0. Bound to a group (ADR-033 amendment,
// groups) the level is the group's, and a long press opens a drawer with each member as a switch.
import { capsule, drawer, icon, iconSetting, input, range, setting, stack, text, textSetting, value, widget, preview } from 'haku-sdk/widgets'
import { moment } from './samples.ts'
import type { WidgetNode, WidgetRef } from 'haku-sdk/widgets'
import { membersSection, withFailure } from './switches.ts'

// v2's compact named control: shallow block insets leave room for two name lines and the state.
const named = { padding: { vertical: 6, start: 16, end: 12 } }

const control = input('control', 'control.level.v1')
const fields = control as unknown as { field: (name: string) => WidgetRef; action: (name: string) => { input: string; name: string } }
const settings = { label: textSetting('Name', 'Slider'), icon: iconSetting('Icon', 'lightbulb') }
const name = setting(settings, 'label')
const glyph = icon(setting(settings, 'icon'), undefined, 24, fields.field('isOn'))
const title = (size: number, lines: 1 | 2 = 2) => text(name, 'title', { size, weight: 'medium', lines })
/** The name with a failed command under it while there is one, as v2's. */
const nameOver = (size: number, lines: 1 | 2 = 2) => stack({ axis: 'vertical', align: 'start', gap: 2 }, title(size, lines), ...withFailure())
/** The level as v2 sets it: thin numerals, "Off" at 0. On a tall capsule it is small enough to clear the ruler. */
const level = (shown: WidgetRef, size: number, unit?: string, weight: 'thin' | 'light' = 'thin'): WidgetNode =>
  value(shown, { ...(unit ? { unit } : {}), words: { zero: 'Off' }, typography: { size, weight } })

type Face = '1x2' | '2x1' | '2x2' | '4x1' | '4x2'
const faces: Record<Face, (shown: WidgetRef) => WidgetNode> = {
  '1x2': shown => stack({ axis: 'vertical', align: 'center', justify: 'between', fill: true }, glyph, level(shown, 18, undefined, 'light')),
  '2x1': shown => stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 12, fill: true }, glyph,
    stack({ axis: 'vertical', align: 'start', gap: 2 }, title(14), ...withFailure(value(shown, { unit: '%', words: { zero: 'Off' }, level: 'secondary', typography: { size: 13, weight: 'regular' } })))),
  '2x2': shown => stack({ axis: 'vertical', align: 'start', justify: 'between', fill: true }, nameOver(16), level(shown, 40, '%')),
  '4x1': shown => stack({ axis: 'horizontal', align: 'center', justify: 'between', fill: true },
    stack({ axis: 'horizontal', align: 'center', gap: 12 }, glyph, nameOver(14, 1)), level(shown, 24, '%')),
  '4x2': shown => stack({ axis: 'vertical', align: 'start', justify: 'between', fill: true }, nameOver(16), level(shown, 40, '%')),
}
const slider = (face: Face) => range(fields.field('level'), fields.action('setLevel'), {
  label: 'Level', arg: 'level', min: 0, max: 100, step: 1, drag: 'relative',
  axis: face === '1x2' || face === '2x2' ? 'vertical' : 'horizontal',
  tap: { action: fields.action('setPower'), arg: 'isOn', value: fields.field('isOn') },
  policy: { send: 'continuous', feedback: 'optimistic' },
  style: s => faces[face](s.value), tapStyle: s => faces[face](s.value),
})

// Vertical capsules, vertical tiles, capsules and wide tiles, each one layout for its sizes (doc 36).
const base = widget('demo.slider', '1.0.0', 'Slider', [control], {
  '1x2, 1x3, 1x4': capsule(slider('1x2')),
  '2x1': capsule(slider('2x1'), named),
  '2x2, 2x3, 2x4': slider('2x2'),
  '3x1, 4x1, 5x1, 6x1': capsule(slider('4x1')),
  '3x2, 4x2, 5x2, 6x2': slider('4x2'),
}, settings, undefined, drawer([membersSection(fields)], name))

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, settings: { label: 'Ceiling fan', icon: 'mode_fan' }, reports: { control: { level: 64, isOn: true } } })
