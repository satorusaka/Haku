// Shared pieces of the bar built-ins (Chart Widgets B1–B4 and C, HAK-488): one colour per metric that the Owner picks
// (the widget's colour setting, which paints every `accent` mark), the Owner's fixed scale, and the card's heading: a
// mono caption with the name and period over one large thin reading.
import {
  background, caption, choiceSetting, clip, colorSetting, icon, iconSetting, joined, level, modify, padding, paint, setting, stack, text,
  textSetting, tone, value, type WidgetColorSetting, type WidgetNode, type WidgetRef,
} from 'haku-sdk/widgets'
import { scaleSettings } from './chart-parts.ts'

/**
 * The Owner's settings every bar widget shares: name, icon, colour, decimals and the scale (automatic, or fixed between
 * a low and a high in the report's unit).
 */
export const metricSettings = (name: string, glyph: Parameters<typeof iconSetting>[1], colour: WidgetColorSetting, digits: 0 | 1 | 2) => ({
  label: textSetting('Name', name),
  icon: iconSetting('Icon', glyph),
  color: colorSetting('Colour', colour),
  digits: choiceSetting('Decimals', digits as number, [{ value: 0, label: '0' }, { value: 1, label: '1' }, { value: 2, label: '2' }]),
  ...scaleSettings(0, 100),
})
type Settings = ReturnType<typeof metricSettings>

/** The caption: the widget's icon and name with the period, `ENERGY · 7 D`, or `apart` with the period at the end. */
export function heading(settings: Settings, period: string | WidgetRef, apart = false) {
  const name = setting(settings, 'label')
  const glyph = level(icon(setting(settings, 'icon'), undefined, 13), 'secondary')
  // A long name gives way, ending in an ellipsis on its one line: a column of text beside a glyph shrinks.
  const line = (words: Parameters<typeof text>[0]) => stack({ axis: 'vertical', align: 'stretch' }, text(words, 'caption', { lines: 1 }))
  if (apart) return stack({ axis: 'horizontal', align: 'center', justify: 'between', gap: 8 },
    stack({ axis: 'vertical', align: 'stretch' }, stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 5 }, glyph, line(name))), caption(period))
  return stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 5 }, glyph, line(joined(' · ', name, period)))
}

/** The one large, thin reading with its small unit. */
export const reading = (settings: Settings, of: WidgetRef, unit: WidgetRef, size: number) =>
  value(of, { unit, unitStyle: 'compact', digits: setting(settings, 'digits'), fallback: '—', typography: { size, weight: 'thin' } })

/**
 * The change against the previous period as a chip: an arrow and the percentage, green when it went down and red when
 * it went up (less use is better), `words` after it inside the chip. Hidden while there's nothing to compare.
 */
export function changeChip(percent: WidgetRef, words?: string) {
  const chip = (down: boolean) => {
    const ink = (node: WidgetNode) => paint(node, 'accent')
    const content = stack({ axis: 'horizontal', align: 'center', gap: 2 },
      ink(icon(down ? 'south_east' : 'north_east', undefined, 13)),
      ink(value(percent, { unit: '%', digits: 0, magnitude: true, fallback: '—', typography: { size: 12, weight: 'medium' } })),
      ...(words ? [ink(text(words, 'body', { size: 12, weight: 'medium' }))] : []))
    return { ...modify(content, padding({ horizontal: 6, vertical: 3 }), background('accentWash'), clip(99), tone(down ? 'green' : 'red', { tinted: 'keep' })),
      when: [{ field: percent, present: true }, { field: percent, below: 0, ...(down ? {} : { not: true }) }] } as WidgetNode
  }
  return [chip(true), chip(false)]
}

/** A short note in the secondary ink with its figure in the primary, such as "goal 250 L". */
export const note = (...parts: WidgetNode[]) => stack({ axis: 'horizontal', align: 'baseline', justify: 'start', gap: 3 }, ...parts)
export const noteText = (words: string) => level(text(words, 'body', { size: 12 }), 'secondary')
