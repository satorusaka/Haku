// Shared pieces of the chart built-ins (P-HAK-18, Chart Widgets round 3): the Owner's period and scale settings and the
// caption that names a period. Widgets are generic by data shape; the Owner names them and picks the colour.
import { caption, choiceSetting, frame, modify, numberSetting, setting, text, toggleSetting, when, type WidgetExpr, type WidgetNode } from 'haku-sdk/widgets'

/** The periods a widget offers, as history windows, with the short words a caption uses. */
export const periods = { '6h': '6 h', '24h': '24 h', '7d': '7 days', localDay: 'Today' } as const
type Period = keyof typeof periods

/** A choice of history windows for `historyInput(..., { window: setting(settings, 'period') })`. */
export const periodSetting = <const P extends Period>(initial: P, offered: readonly P[]) =>
  choiceSetting('Period', initial, offered.map(value => ({ value, label: periods[value] })))

/** The scale fits the data unless the Owner fixes it, from a low to a high in the report's unit. */
export const scaleSettings = (low: number, high: number) => ({
  fixedScale: toggleSetting('Fixed scale', false),
  scaleMin: numberSetting('Scale low', low, -100000, 100000, 0.1),
  scaleMax: numberSetting('Scale high', high, -100000, 100000, 0.1),
})
/** A linear scale's `fixed` option: the Owner's low to high while Fixed scale is on (`fit(unit, { ...fixedScale(settings) })`). */
export const fixedScale = (settings: ReturnType<typeof scaleSettings>) =>
  ({ fixed: { when: setting(settings, 'fixedScale'), min: setting(settings, 'scaleMin'), max: setting(settings, 'scaleMax') } })

/** One node per offered period, each shown only while the Owner's period is that one. */
export function perPeriod(settings: Record<string, never> | object, offered: readonly Period[], node: (words: string) => WidgetNode): WidgetNode[] {
  const period = setting(settings as never, 'period')
  return offered.map(value => when(node(periods[value]), { field: period, equals: value }))
}

/** The caption's period words, as a caption per offered period. */
export const periodCaptions = (settings: object, offered: readonly Period[]) => perPeriod(settings, offered, words => caption(words))

/** The Owner's name as a caption on one line: it takes the room its row leaves and truncates, never the figures beside it. */
export const nameCaption = (expr: WidgetExpr): WidgetNode => modify(text(expr, 'caption', { lines: 1 }), frame({ width: 'fill' }))
