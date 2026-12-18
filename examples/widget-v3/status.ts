import { icon, iconSetting, input, lit, modify, preview, scaleToFill, setting, stack, text, textSetting, widget } from '@haku/sdk/v3'
import type { V3Node, V3Predicate } from '@haku/sdk/v3'
import { readoutLayouts } from './readouts.ts'
import { moment } from './samples.ts'

// Status (ADR-033, HAK-309): a sensor's state in words, as sensor.state.v1: a door Open, a washer Running. The tile is
// lit while the sensor is active. At 1×1 it shows the Owner's icon, or the word when the sensor says nothing about
// being active (a state such as "Eco" with no on or off); at 2×1 and 2×2 the readout template, the word in title type.
const sensor = input('sensor', 'sensor.state.v1')
const settings = { label: textSetting('Name', 'Status'), icon: iconSetting('Icon', 'monitoring') }
const active = sensor.field('active'), words = sensor.field('label')
const glyph = setting(settings, 'icon')
const hasWords: V3Predicate = { field: words, equals: '', not: true }
// The icon shows while the sensor reports active either way, or has no words to show.
const useIcon: V3Predicate = { any: [{ field: active, present: true }, { field: words, equals: '' }, { field: words, present: false }] }
const useWords: V3Predicate[] = [{ field: active, present: false }, { field: words, present: true }, hasWords]
const word = (size: number, lines: number): V3Node => ({ ...text(words, 'title', { size, weight: 'medium', lines }), level: 'primary' }) as V3Node
const isActive: V3Predicate[] = [{ field: active, equals: true }]

const base = widget('demo.status', '1.0.0', 'Status', [sensor], {
  '1x1': lit({ padding: 'tight', root: stack({ axis: 'vertical', align: 'center', justify: 'center', fill: true },
    { ...icon(glyph, undefined, 24, true), when: [useIcon] },
    { ...word(13, 3), when: useWords },
  ) }, { when: isActive }),
  ...Object.fromEntries(Object.entries(readoutLayouts(setting(settings, 'label'), glyph, size => size === 'fill' ? modify(word(16, 1), scaleToFill({ min: 0.5, max: 2, align: 'start', vertical: 'end' })) : size === 'large' ? word(16, 2) : word(14, 1), active))
    .map(([footprint, root]) => [footprint, lit(root, { when: isActive })])),
}, settings)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, settings: { label: 'Washer', icon: 'local_laundry_service' }, reports: { sensor: { state: 'run', label: 'Running', active: true, deviceClass: 'running' } } })
