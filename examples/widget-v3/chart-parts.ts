// Shared pieces of the chart built-ins (P-HAK-18, Chart Widgets round 3): the Owner's period and scale settings and the
// caption that names a period. Widgets are generic by data shape; the Owner names them and picks the colour.
import { caption, choiceSetting, numberSetting, setting, when, type V3Node } from '@haku/sdk/v3'

/** The periods a widget offers, as history windows, with the short words a caption uses. */
export const periods = { '6h': '6 h', '24h': '24 h', '7d': '7 days', localDay: 'Today' } as const
type Period = keyof typeof periods

/** A choice of history windows for `historyInput(..., { window: setting(settings, 'period') })`. */
export const periodSetting = <const P extends Period>(initial: P, offered: readonly P[]) =>
  choiceSetting('Period', initial, offered.map(value => ({ value, label: periods[value] })))

/** Auto fits the data; Fixed draws from the Owner's low to high. */
export const scaleSettings = (low: number, high: number) => ({
  scale: choiceSetting('Scale', 'auto', [{ value: 'auto', label: 'Auto' }, { value: 'fixed', label: 'Fixed' }]),
  scaleMin: numberSetting('Scale from', low, -100000, 100000, 0.1),
  scaleMax: numberSetting('Scale to', high, -100000, 100000, 0.1),
})

/** One node per offered period, each shown only while the Owner's period is that one. */
export function perPeriod(settings: Record<string, never> | object, offered: readonly Period[], node: (words: string) => V3Node): V3Node[] {
  const period = setting(settings as never, 'period')
  return offered.map(value => when(node(periods[value]), { field: period, equals: value }))
}

/** The caption's period words, as a caption per offered period. */
export const periodCaptions = (settings: object, offered: readonly Period[]) => perPeriod(settings, offered, words => caption(words))

/** A chart drawn twice: on the fitted scale while Scale is Auto, on the Owner's fixed range while it is Fixed. */
export function scaled(settings: object, draw: (fixed: boolean) => V3Node): V3Node[] {
  const scale = setting(settings as never, 'scale')
  return [when(draw(false), { field: scale, equals: 'auto' }), when(draw(true), { field: scale, equals: 'fixed' })]
}
