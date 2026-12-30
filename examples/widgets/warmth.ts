// Warmth (HAK-292): v2's haku.warmth (ADR-033 amendment, lights), for light.warmth.v1: a light's colour
// temperature on the tile itself. The tile is a horizontal slider on the warm-to-cool scale across the light's own
// range, with a white edge at the light's warmth. As v2's surface slider, a drag moves the warmth by the distance the
// finger travels (the tile's length is the whole range), from the light's warmth or, with none (off, or a colour), from
// the warm end; the edge then stays where it was dropped. It reads "3,000 K", "Colour" while the light shows a colour,
// or "Off".
import { capsule, icon, iconSetting, input, range, setting, stack, text, textSetting, value, widget, preview } from 'haku-sdk/widgets'
import { moment } from './samples.ts'
import type { WidgetNode, WidgetRef } from 'haku-sdk/widgets'
import { secondary, withFailure } from './switches.ts'

// v2's compact named control: shallow block insets leave room for two name lines and the state.
const named = { padding: { vertical: 6, start: 16, end: 12 } }

const light = input('light', 'light.warmth.v1')
const fields = light as unknown as { field: (name: string) => WidgetRef; action: (name: string) => { input: string; name: string } }
const kelvin = fields.field('kelvin')
const isOn = fields.field('isOn')
const settings = { label: textSetting('Name', 'Warmth'), icon: iconSetting('Icon', 'sunny') }

/** The name over "3,000 K" (the warmth asked for while dragged, as v2), "Colour" or "Off"; a failed command in their place. */
const face = (lines: 1 | 2, shown: WidgetRef): WidgetNode => stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 12, fill: true },
  icon(setting(settings, 'icon'), undefined, 24, true),
  stack({ axis: 'vertical', align: 'start', gap: 2 },
    text(setting(settings, 'label'), 'title', { size: 14, weight: 'medium', lines }),
    ...withFailure({ ...value(shown, { unit: ' K', digits: 0, level: 'secondary', typography: { size: 13, weight: 'regular' } }), when: [{ field: isOn, equals: true }, { field: shown, present: true }] },
    { ...secondary('Colour'), when: [{ field: isOn, equals: true }, { field: shown, present: false }] },
    { ...secondary('Off'), when: [{ field: isOn, equals: false }] },
  )))
const warmth = (lines: 1 | 2) => capsule(range(kelvin, fields.action('setWarmth'), {
  label: 'Warmth', arg: 'kelvin', min: 1000, max: 12000, step: 50, axis: 'horizontal', gradient: 'warmth', drag: 'relative',
  limits: { min: fields.field('min'), max: fields.field('max') },
  policy: { send: 'continuous', feedback: 'optimistic' },
  style: s => face(lines, s.value),
}))

const base = widget('demo.warmth', '1.0.0', 'Warmth', [light], { '3x1, 4x1, 5x1, 6x1': warmth(1), '2x1': { ...warmth(2), ...named } }, settings)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, settings: { label: 'Living room' }, reports: { light: { isOn: true, kelvin: 3000, min: 2202, max: 6535 } } })
