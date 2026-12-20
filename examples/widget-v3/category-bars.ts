import { mul, choiceSetting, colorSetting, compare, frame, glide, group, icon, iconSetting, input, mapClamp, modify, numberSetting, preview, presets, rect, repeatList, scene, sceneSize, select, setting, stack, text, textSetting, value, when, widget } from '@haku/sdk/v3'
import type { V3Node, V3Predicate, V3Ref } from '@haku/sdk/v3'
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
  color: colorSetting('Colour', 'grey'),
  min: numberSetting('Min', 0, -100000, 100000, 0.1),
  max: numberSetting('Max', 100, -100000, 100000, 0.1),
  low: numberSetting('Low under', 20, -100000, 100000, 0.1),
  sort: choiceSetting('Sort', 'ascending', [{ value: 'ascending', label: 'Lowest first' }, { value: 'descending', label: 'Highest first' }, { value: 'none', label: 'As ordered' }]),
}
const low = setting(settings, 'low')

/** The bar: a grey track the full width, the reading over it in the Owner's colour, red while it is low. */
const bar = (reading: V3Ref) => {
  const length = mapClamp(reading, setting(settings, 'min'), setting(settings, 'max'), 0, sceneSize.width)
  // A fill scene draws in CSS px: the bar's thickness goes through the zoom unit.
  const thick = mul(6, sceneSize.unit), round = mul(3, sceneSize.unit)
  return modify(scene('fill', [
    rect(0, 0, sceneSize.width, thick, 'rail', round),
    glide(rect(0, 0, length, thick, 'accent', round)),
    group([glide(rect(0, 0, length, thick, 'alert', round))], { opacity: select(compare('lt', reading, low), 1, 0) }),
  ], { equivalent: reading, fallback: 'No reading' }), frame({ width: 120, height: 6 }))
}

/** Shown while the row is low, or while it isn't. */
const either = (isLow: V3Node, otherwise: V3Node, reading: V3Ref) => {
  const below: V3Predicate = { field: reading, below: low }
  return [when(isLow, below), when(otherwise, { ...below, not: true })]
}

const row = (item: Readonly<Record<string, V3Ref>>) => {
  const name = (level: 'primary' | 'secondary') => modify({ ...text(item['entry.name']!, 'body', { size: 12.5, lines: 1 }), level }, frame({ width: 'fill' }))
  const number = (paint?: string) => modify(stack({ axis: 'horizontal', justify: 'end', fill: true }, value(item.value!, {
    unit: item.unit!, unitStyle: 'compact', digits: item.digits!, fallback: '—', ...(paint ? { paint } : {}),
    typography: { family: 'mono', size: 11, numerals: 'tabular' }, unitTypography: { family: 'mono', size: 11 } })), frame({ width: 36 }))
  return stack({ axis: 'horizontal', align: 'center', gap: 10 },
    ...either(name('primary'), name('secondary'), item.value!),
    bar(item.value!),
    ...either(number('alert'), number(), item.value!),
  )
}

const base = widget('haku.category-bars', '1.0.0', 'Category bars', [levels], {
  '4x2': stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 6, fill: true },
    repeatList(levels.entries, {
      limit: 4, fill: true, sort: { by: 'value', order: setting(settings, 'sort') }, count: item => [{ field: item.value!, below: low }],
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
] } } }), chartPresets['haku.category-bars'])
