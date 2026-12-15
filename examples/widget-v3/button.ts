// Button (HAK-293): v2's haku.button (ADR-033) on v3, for control.press.v1: a scene, a script, a doorbell chime. A tap
// presses it. A 1×1 circle shows the icon, a 2×1 pill the icon and name, a 2×2 tile the icon over the name. The Owner
// names it and picks the icon.
import { button, capsule, icon, iconSetting, input, setting, stack, text, textSetting, widget } from '@haku/sdk/v3'
import type { V3Node } from '@haku/sdk/v3'

const control = input('control', 'control.press.v1')
const press = (control as unknown as { action: (name: string) => { input: string; name: string } }).action('press')
const settings = { label: textSetting('Name', 'Button'), icon: iconSetting('Icon', 'play_arrow') }
const glyph = icon(setting(settings, 'icon'), undefined, 24, true)
const name = (size: number) => text(setting(settings, 'label'), 'title', { size, weight: 'medium', lines: 2 })
const face = (content: V3Node) => button(undefined, press, { label: 'Button', plain: true, style: () => content })

export default widget('demo.button', '1.0.0', 'Button', [control], {
  '1x1': capsule(face(glyph)),
  '2x1': capsule(face(stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 12, fill: true }, glyph, name(14)))),
  '2x2': face(stack({ axis: 'vertical', align: 'start', justify: 'between', fill: true }, glyph, name(16))),
}, settings)
