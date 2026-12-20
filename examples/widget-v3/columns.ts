import { mul, choiceSetting, colorSetting, compare, div, frame, group, icon, iconSetting, input, line, mapClamp, max, modify, numberSetting, preview, presets, rect, repeatList, scene, sceneSize, sceneText, select, setting, stack, sub, text, textSetting, value, when, widget } from '@haku/sdk/v3'
import type { V3Node, V3Ref, V3SceneNumber } from '@haku/sdk/v3'
import { readingPalette } from './reading-paints.ts'
import { chartPresets } from './presets.ts'
import { moment } from './samples.ts'

// Columns (Chart Widgets N2, HAK-490): several readings side by side, such as room temperatures, as a list of up to six
// sensor.number.v1 inputs. A heading with the name and the average; one column per entry between dashed dividers, its
// reading on top of its bar (4 px corners) and its name under it. The highest reading (or every reading at or over the
// Owner's limit) is in full colour, the rest muted. Bars share one scale from under the lowest reading to the highest.
const readings = input('readings', 'sensor.number.v1', { multiple: { max: 6 } })
const settings = {
  label: textSetting('Name', 'Columns'),
  icon: iconSetting('Icon', 'analytics'),
  color: colorSetting('Colour', 'amber'),
  highlight: choiceSetting('Highlight', 0, [{ value: 0, label: 'Highest' }, { value: 1, label: 'At or over the limit' }]),
  limit: numberSetting('Limit', 25, -100000, 100000, 0.1),
}

/** 1 while the reading takes the full colour, else 0. */
const hot = (reading: V3Ref, high: V3Ref): V3SceneNumber => select(compare('eq', setting(settings, 'highlight'), 0),
  select(compare('gte', reading, high), 1, 0), select(compare('gte', reading, setting(settings, 'limit')), 1, 0))

/** The column's bar and the reading on it, `suffix` after the number (a degree sign for temperatures). */
const column = (item: Readonly<Record<string, V3Ref>>, low: V3Ref, high: V3Ref, suffix?: string) => {
  const reading = item.value!
  // The scale runs from as far under the lowest reading as the readings spread (at least 1), so the lowest bar is half height.
  const base = sub(low, max(sub(high, low), 1))
  // A fill scene draws in CSS px; sizes go through the zoom unit so the column grows with the page.
  const u = sceneSize.unit
  const room = sub(sceneSize.height, mul(20, u))
  const height = mapClamp(reading, base, high, 0, room)
  const top = sub(sceneSize.height, height), x = sub(div(sceneSize.width, 2), mul(15, u))
  const full = hot(reading, high)
  const label = (paint: string) => sceneText([div(sceneSize.width, 2), sub(top, mul(9, u))], reading, mul(12, u), paint,
    { anchor: 'middle', weight: 'medium', digits: item.digits!, ...(suffix ? { suffix } : {}) })
  return modify(scene('fill', [
    // Muted: the colour faintly over a grey, as the chart grammar's emphasis does.
    rect(x, top, mul(30, u), height, 'mute', mul(4, u)),
    group([rect(x, top, mul(30, u), height, 'accent', mul(4, u))], { opacity: select(compare('eq', full, 1), 1, 0.3) }),
    group([label('accent')], { opacity: full }),
    group([label('ink')], { opacity: sub(1, full) }),
  ], { equivalent: reading, fallback: 'No reading' }))
}

const degrees = (item: Readonly<Record<string, V3Ref>>) => ({ any: ['°C', '°F'].map(equals => ({ field: item.unit!, equals })) })
const divider: V3Node = modify(scene('fill', [group([line(0.5, 0, 0.5, sceneSize.height, sceneSize.unit, 'secondary', { dash: [mul(3, sceneSize.unit), mul(3, sceneSize.unit)] })], { opacity: 0.35 })],
  { equivalent: 'Divider' }), frame({ width: 1 }))

const base = widget('haku.columns', '1.0.0', 'Columns', [readings], {
  '4x2': stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 8, fill: true },
    repeatList(readings.entries, {
      limit: 6, axis: 'horizontal', fill: true, separator: divider, sum: 'value', scale: { low: 'value', high: 'value' },
      leading: list => stack({ axis: 'horizontal', align: 'start', justify: 'between', gap: 8 },
        text(setting(settings, 'label'), 'caption', { lines: 1 }),
        stack({ axis: 'horizontal', align: 'center', gap: 8 },
          stack({ axis: 'horizontal', align: 'baseline', gap: 4 },
            text('avg', 'caption'),
            value(list.mean, { unit: readings.field('entries.0.unit'), unitStyle: 'compact', digits: readings.field('entries.0.digits'), fallback: '—', level: 'secondary',
              typography: { family: 'mono', size: 11, numerals: 'tabular' }, unitTypography: { family: 'mono', size: 11 } })),
          icon(setting(settings, 'icon'), undefined, 14))),
      item: (item, list) => stack({ axis: 'vertical', align: 'center', gap: 6, fill: true },
        when(column(item, list.low, list.high, '°'), degrees(item)),
        when(column(item, list.low, list.high), ...degrees(item).any.map(condition => ({ ...condition, not: true }))),
        text(item['entry.name']!, 'caption', { lines: 1 }),
      ),
    }),
  ),
}, settings, { ...readingPalette, mute: { light: '#e9e9e6', dark: '#55585f' } })

// Made-up rooms for the catalog and the loading skeleton (doc 30): one list entry per sensor.
const room = (index: number, name: string, value: number) =>
  ({ value, unit: '°C', digits: 1, entry: { key: 'preview-room-' + index, name, color: 'amber', index, availability: 'ready' } })
export default presets(preview(base, { ...moment, settings: { label: 'Rooms', icon: 'device_thermostat', highlight: 1, limit: 25.5 }, reports: { readings: { entries: [
  room(0, 'Living', 22.8), room(1, 'Bed', 24.1), room(2, 'Study', 25.6), room(3, 'Kids', 23.4), room(4, 'Kitchen', 26.2),
] } } }), chartPresets['haku.columns'])
