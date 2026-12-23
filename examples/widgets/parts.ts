import { chart, frame, icon, iconSetting, input, modify, plot, preview, rect, repeatList, scene, setting, stack, text, textSetting, tone, value, widget } from 'haku-sdk/widgets'
import { moment } from './samples.ts'

// Split bar and donut (Chart Widgets K and L, HAK-490): numbers that are parts of a whole, such as what each circuit
// draws now, as a list of up to eight sensor.number.v1 readings. Each part is one entry in its entry colour, with even
// gaps. 4×2: the total, a split bar and a two-column legend with each part's number (the first four). 2×2: a donut with
// round caps and the total in the middle; no legend.
const parts = input('parts', 'sensor.number.v1', { multiple: { max: 8 } })
const settings = {
  label: textSetting('Name', 'Parts'),
  icon: iconSetting('Icon', 'analytics'),
}
const name = setting(settings, 'label')
/** The parts share the first one's unit and precision (the host aligns W and kW across a list). */
const unit = parts.field('entries.0.unit'), digits = parts.field('entries.0.digits')
const shape = (kind: 'bar' | 'ring') => chart({ sources: { p: parts.entries }, scales: {}, summary: 'latest' },
  plot.parts('p', { value: 'value', paint: 'entry', shape: kind, ...(kind === 'ring' ? { center: { total: true } } : {}) }))

const base = widget('haku.parts', '1.0.0', 'Split bar', [parts], {
  '2x2': stack({ axis: 'vertical', align: 'stretch', gap: 8, fill: true }, text(name, 'caption', { lines: 1 }), shape('ring')),
  '4x2': stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 10, fill: true },
    repeatList(parts.entries, { limit: 4, columns: 2, gap: 6, sum: 'value',
      // The heading and the total over the bar; the legend under it.
      leading: list => stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 8, fill: true },
        stack({ axis: 'vertical', align: 'stretch', gap: 4 },
          stack({ axis: 'horizontal', align: 'start', justify: 'between', gap: 8 }, text(name, 'caption', { lines: 1 }), icon(setting(settings, 'icon'), undefined, 14)),
          value(list.total, { unit, unitStyle: 'compact', unitTypography: { size: 14 }, digits, fallback: '—', typography: { size: 34, weight: 'thin', numerals: 'tabular' } })),
        modify(shape('bar'), frame({ width: 'fill', height: 12 })),
      ),
      item: part => stack({ axis: 'horizontal', align: 'center', justify: 'between', gap: 6 },
        // The name takes what the number leaves and truncates; the dot keeps the part's own colour when tinted, as the bar does.
        modify(stack({ axis: 'horizontal', align: 'center', gap: 6 },
          modify(scene([8, 8], [rect(0, 0, 8, 8, 'accent', 3)], { equivalent: part['entry.name']! }), tone(part['entry.color']!, { tinted: 'keep' }), frame({ width: 8, height: 8 })),
          modify({ ...text(part['entry.name']!, 'body', { size: 12, lines: 1 }), level: 'secondary' }, frame({ width: 'fill' }))), frame({ width: 'fill' })),
        value(part.value!, { unit: part.unit!, digits: part.digits!, fallback: '—', typography: { size: 12, weight: 'medium', numerals: 'tabular' } })),
    }),
  ),
}, settings)

// Made-up circuits for the catalog and the loading skeleton (doc 30): one list entry per meter, in kW.
const meter = (index: number, name: string, value: number, color: string) =>
  ({ value, unit: 'kW', digits: 1, entry: { key: 'preview-part-' + index, name, color, index, availability: 'ready' } })
export default preview(base, { ...moment, settings: { label: 'Power now', icon: 'bolt' }, reports: { parts: { entries: [
  meter(0, 'Aircon', 1.2, 'blue'), meter(1, 'Kitchen', 0.62, 'teal'), meter(2, 'Laundry', 0.38, 'amber'), meter(3, 'Other', 0.2, 'grey'),
] } } })
