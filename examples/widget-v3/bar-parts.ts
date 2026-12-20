// Shared pieces of the bar built-ins (Chart Widgets B1–B4 and C, HAK-488): one colour per metric that the Owner picks,
// the Owner's fixed scale, and the card's heading: a mono caption with the name and period over one large thin reading.
import {
  background, caption, choiceSetting, clip, icon, iconSetting, joined, level, modify, numberSetting, padding, paint, setting, stack, text,
  textSetting, toggleSetting, tone, value, type V3Node, type V3Ref,
} from '@haku/sdk/v3'

/** The chart colours of the round 3 board, light and dark. Past periods take the host's muted mix of the same colour. */
export const metricPalette = {
  orange: { light: '#ec6526', dark: '#ff8a4c' }, amber: { light: '#d99a00', dark: '#ffc24b' }, green: { light: '#1f9d4c', dark: '#5bd67a' },
  teal: { light: '#0f9e8c', dark: '#4fd8c4' }, blue: { light: '#2f78ea', dark: '#5aa9ff' }, violet: { light: '#6c5ae8', dark: '#9d8cff' },
  red: { light: '#e0364a', dark: '#ff5c6c' },
}
type Colour = keyof typeof metricPalette | 'accent'
const colours: { value: Colour; label: string }[] = [
  { value: 'orange', label: 'Orange' }, { value: 'amber', label: 'Amber' }, { value: 'green', label: 'Green' }, { value: 'teal', label: 'Teal' },
  { value: 'blue', label: 'Blue' }, { value: 'violet', label: 'Violet' }, { value: 'red', label: 'Red' }, { value: 'accent', label: 'Key colour' },
]

/**
 * The Owner's settings every bar widget shares: name, icon, colour, decimals and the scale (automatic, or fixed between
 * a low and a high in the report's unit).
 */
export const metricSettings = (name: string, glyph: Parameters<typeof iconSetting>[1], colour: Colour, digits: 0 | 1 | 2) => ({
  label: textSetting('Name', name),
  icon: iconSetting('Icon', glyph),
  colour: choiceSetting<Colour>('Colour', colour, colours),
  digits: choiceSetting('Decimals', digits as number, [{ value: 0, label: '0' }, { value: 1, label: '1' }, { value: 2, label: '2' }]),
  fixedScale: toggleSetting('Fixed scale', false),
  scaleMin: numberSetting('Scale low', 0, -100_000, 100_000, 0.1),
  scaleMax: numberSetting('Scale high', 100, -100_000, 100_000, 0.1),
})
type Settings = ReturnType<typeof metricSettings>
/** The chart paint: the Owner's colour. */
export const colourOf = (settings: Settings) => setting(settings, 'colour')
/** The Owner's fixed scale for a chart's linear y: on while the toggle is, between the low and the high. */
export const fixedScale = (settings: Settings) => ({ fixed: { when: setting(settings, 'fixedScale'), min: setting(settings, 'scaleMin'), max: setting(settings, 'scaleMax') } })

/** The caption: the widget's icon and name with the period, `ENERGY · 7 D`, or `apart` with the period at the end. */
export function heading(settings: Settings, period: string | V3Ref, apart = false) {
  const name = setting(settings, 'label')
  const glyph = level(icon(setting(settings, 'icon'), undefined, 13), 'secondary')
  // A long name gives way, ending in an ellipsis on its one line: a column of text beside a glyph shrinks.
  const line = (words: Parameters<typeof text>[0]) => stack({ axis: 'vertical', align: 'stretch' }, text(words, 'caption', { lines: 1 }))
  if (apart) return stack({ axis: 'horizontal', align: 'center', justify: 'between', gap: 8 },
    stack({ axis: 'vertical', align: 'stretch' }, stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 5 }, glyph, line(name))), caption(period))
  return stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 5 }, glyph, line(joined(' · ', name, period)))
}

/** The one large, thin reading with its small unit. */
export const reading = (settings: Settings, of: V3Ref, unit: V3Ref, size: number) =>
  value(of, { unit, unitStyle: 'compact', digits: setting(settings, 'digits'), fallback: '—', typography: { size, weight: 'thin' } })

/**
 * The change against the previous period as a chip: an arrow and the percentage, green when it went down and red when
 * it went up (less use is better), `words` after it inside the chip. Hidden while there's nothing to compare.
 */
export function changeChip(percent: V3Ref, words?: string) {
  const chip = (down: boolean) => {
    const ink = (node: V3Node) => paint(node, 'accent')
    const content = stack({ axis: 'horizontal', align: 'center', gap: 2 },
      ink(icon(down ? 'south_east' : 'north_east', undefined, 13)),
      ink(value(percent, { unit: '%', digits: 0, magnitude: true, fallback: '—', typography: { size: 12, weight: 'medium' } })),
      ...(words ? [ink(text(words, 'body', { size: 12, weight: 'medium' }))] : []))
    return { ...modify(content, padding({ horizontal: 6, vertical: 3 }), background('accentWash'), clip(99), tone(down ? 'green' : 'red', { tinted: 'keep' })),
      when: [{ field: percent, present: true }, { field: percent, below: 0, ...(down ? {} : { not: true }) }] } as V3Node
  }
  return [chip(true), chip(false)]
}

/** A short note in the secondary ink with its figure in the primary, such as "goal 250 L". */
export const note = (...parts: V3Node[]) => stack({ axis: 'horizontal', align: 'baseline', justify: 'start', gap: 3 }, ...parts)
export const noteText = (words: string) => level(text(words, 'body', { size: 12 }), 'secondary')
