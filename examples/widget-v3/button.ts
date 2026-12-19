// Button (HAK-293): v2's haku.button (ADR-033) on v3, for control.press.v1: a scene, a script, a doorbell chime. A tap
// presses it. A 1×1 circle shows the icon and a 2×1 pill the icon and name, as v2. At 2×2 (Jimmy's v3 redesign, 16 Dec)
// the icon, the name and an optional caption (such as "Scene") sit centred together. The Owner names it, captions it
// and picks the icon.
import { button, capsule, frame, icon, iconSetting, input, modify, setting, stack, text, textSetting, widget, preview } from '@haku/sdk/v3'
import { moment } from './samples.ts'
import type { V3Node } from '@haku/sdk/v3'
import { secondary } from './switches.ts'

// v2's compact named control: shallow block insets leave room for two name lines and the state.
const named = { padding: { vertical: 6, start: 16, end: 12 } }

const control = input('control', 'control.press.v1')
const press = (control as unknown as { action: (name: string) => { input: string; name: string } }).action('press')
const settings = { label: textSetting('Name', 'Button'), caption: textSetting('Caption', ''), icon: iconSetting('Icon', 'play_arrow') }
const glyph = icon(setting(settings, 'icon'), undefined, 24, true)
const name = (size: number) => text(setting(settings, 'label'), 'title', { size, weight: 'medium', lines: 2 })
const face = (content: V3Node) => button(undefined, press, { label: 'Button', plain: true, style: () => content })

const base = widget('demo.button', '1.0.0', 'Button', [control], {
  '1x1': capsule(face(glyph)),
  '2x1..4x1': capsule(face(stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 12, fill: true }, glyph, name(14))), named),
  '2x2': face(stack({ axis: 'vertical', align: 'center', justify: 'center', gap: 14, fill: true },
    icon(setting(settings, 'icon'), undefined, 48),
    // The name and caption take the tile's width, so a long name wraps and ends in an ellipsis instead of running off.
    modify(stack({ axis: 'vertical', align: 'center', gap: 2 },
      text(setting(settings, 'label'), 'title', { size: 16, weight: 'medium', lines: 2 }),
      { ...secondary(setting(settings, 'caption'), 13), when: [{ field: setting(settings, 'caption'), equals: '', not: true }] }),
      frame({ width: 'fill' })))),
}, settings)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, settings: { label: 'Movie night' }, reports: { control: {} } })
