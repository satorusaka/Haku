import { scaleToFill, choiceSetting, colorSetting, compare, frame, glide, group, icon, iconSetting, input, mapClamp, modify, numberSetting, preview, presets, rect, repeatList, scene, sceneSize, select, setting, stack, text, textSetting, value, when, widget } from 'haku-sdk/widgets'
import type { WidgetNode, WidgetPredicate, WidgetRef } from 'haku-sdk/widgets'
import { readingPalette } from './reading-paints.ts'
import { chartPresets } from './presets.ts'
import { moment } from './samples.ts'

// Category bars (Chart Widgets M, HAK-490): several readings side by side, such as battery levels, as a list of up to eight
// sensor.number.v1 inputs. One row each: the name, a thin bar on a grey track against the Owner's scale, and the number.
// Rows are sorted so the one that needs attention comes first (lowest first by default); a reading under the Low limit
// turns its row red, and the heading counts them ("1 low").
const levels = input('levels', 'sensor.number.v1', { multiple: { max: 8 } })
const settings = {
  label: textSetting('Name', 'Levels'),
  icon: iconSetting('Icon', 'analytics'),
  color: colorSetting('Colour'),
  min: numberSetting('Min', 0, -100000, 100000, 0.1),
  max: numberSetting('Max', 100, -100000, 100000, 0.1),
  low: numberSetting('Low under', 20, -100000, 100000, 0.1),
  sort: choiceSetting('Sort', 'ascending', [{ value: 'ascending', label: 'Lowest first' }, { value: 'descending', label: 'Highest first' }, { value: 'none', label: 'As ordered' }]),
}
const low = setting(settings, 'low')

/** The bar: a grey track the full width, the reading over it in the Owner's colour, red while it is low. */
const bar = (reading: WidgetRef) => {
  const length = mapClamp(reading, setting(settings, 'min'), setting(settings, 'max'), 0, sceneSize.width)
  const thick = 6, round = 3
  return modify(scene('fill', [
    rect(0, 0, sceneSize.width, thick, 'rail', round),
    glide(rect(0, 0, length, thick, 'accent', round)),
    group([glide(rect(0, 0, length, thick, 'alert', round))], { opacity: select(compare('lt', reading, low), 1, 0) }),
  ], { equivalent: reading, fallback: 'No reading' }), frame({ width: 120, height: 6 }))
}

/** Shown while the row is low, or while it isn't. */
const either = (isLow: WidgetNode, otherwise: WidgetNode, reading: WidgetRef) => {
  const below: WidgetPredicate = { field: reading, below: low }
  return [when(isLow, below), when(otherwise, { ...below, not: true })]
}

const row = (item: Readonly<Record<string, WidgetRef>>) => {
  const name = (level: 'primary' | 'secondary') => modify({ ...text(item['entry.name']!, 'body', { size: 12.5, lines: 1 }), level }, frame({ width: 'fill' }))
  // A reading too wide for its column is set smaller, so the bars stay lined up.
  const number = (paint?: string) => modify(stack({ axis: 'horizontal', justify: 'end', fill: true }, modify(value(item.value!, {
    unit: item.unit!, unitStyle: 'compact', digits: item.digits!, fallback: '—', ...(paint ? { paint } : {}),
    typography: { family: 'mono', size: 11, numerals: 'tabular' }, unitTypography: { family: 'mono', size: 11 } }), scaleToFill({ min: 0.6, max: 1, align: 'end' }))), frame({ width: 44, height: 22 }))
  // Each row is at least 22 tall, so a taller tile shows more rows rather than cramming them into a short one.
  return modify(stack({ axis: 'horizontal', align: 'center', gap: 10 },
    ...either(name('primary'), name('secondary'), item.value!),
    bar(item.value!),
    ...either(number('alert'), number(), item.value!),
  ), frame({ width: 'fill', height: 22 }))
}

// 4 wide and 2 to 4 tall: the rows keep their height and as many as fit show, up to all eight bound.
const base = widget('haku.category-bars', '1.0.0', 'Category bars', [levels], {
  '4x2, 4x3, 4x4': stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 6, fill: true },
    repeatList(levels.entries, {
      limit: 8, fill: true, fit: true, sort: { by: 'value', order: setting(settings, 'sort') }, count: item => [{ field: item.value!, below: low }],
      leading: list => stack({ axis: 'horizontal', align: 'start', justify: 'between', gap: 8 },
        text(setting(settings, 'label'), 'caption', { lines: 1 }),
        stack({ axis: 'horizontal', align: 'center', gap: 8 },
          when(value(list.count, { unit: 'low', paint: 'alert', typography: { family: 'mono', size: 11, transform: 'uppercase' }, unitTypography: { family: 'mono', size: 11 } }), { field: list.count, above: 0 }),
          icon(setting(settings, 'icon'), undefined, 14))),
      item: row,
    }),
  ),
}, settings, readingPalette)

// Made-up batteries for the catalog and the loading skeleton (doc 30): one list entry per sensor, in %, as bound.
const battery = (index: number, name: string, value: number) =>
  ({ value, unit: '%', digits: 0, entry: { key: 'preview-battery-' + index, name, color: 'grey', index, availability: 'ready' } })
export default presets(preview(base, { ...moment, settings: { label: 'Batteries', icon: 'battery_full' }, reports: { levels: { entries: [
  battery(0, 'Front lock', 82), battery(1, 'Smoke alarm', 64), battery(2, 'Window sensor', 12), battery(3, 'Hall motion', 41),
  battery(4, 'Remote', 93), battery(5, 'Garage door', 57), battery(6, 'Kitchen leak', 76), battery(7, 'Bedroom button', 29),
] } } }), chartPresets['haku.category-bars'])
