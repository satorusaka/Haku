// The widget's own settings in a chart (P-HAK-18): the Owner's limit, goal or fixed scale. A chart names a number setting
// where it takes a number and a toggle setting where it takes a switch; the host reads them before it draws, so geometry
// only ever sees values.
import type { WidgetChart, WidgetChartNumber, WidgetChartSetting, WidgetDrawnChart, WidgetDrawnMark } from './chart-types.ts'

export const isChartSetting = (value: unknown): value is WidgetChartSetting =>
  !!value && typeof value === 'object' && typeof (value as WidgetChartSetting).ref === 'string'
/**
 * The chart with every setting read from `settings` (the placed widget's values over the defaults). An unread number is
 * NaN, which draws nothing it sets: no rule, no cut, nothing muted. A fixed scale applies while its toggle is on and its
 * range increases.
 */
export function chartWithSettings(chart: WidgetChart, settings: Readonly<Record<string, unknown>>): WidgetDrawnChart {
  if (!JSON.stringify(chart).includes('"$settings.')) return chart as WidgetDrawnChart
  const read = (ref: WidgetChartSetting) => Object.hasOwn(settings, ref.ref.slice('$settings.'.length)) ? settings[ref.ref.slice('$settings.'.length)] : undefined
  const number = (value: WidgetChartNumber): number => {
    if (!isChartSetting(value)) return value
    const found = read(value)
    return typeof found === 'number' && Number.isFinite(found) ? found : NaN
  }
  const marks = chart.marks.map(mark => {
    if (mark.type === 'rule' && (typeof mark.value === 'number' || isChartSetting(mark.value))) return { ...mark, value: number(mark.value) }
    if (mark.type === 'bar') {
      const out: Record<string, unknown> = { ...mark }
      if (typeof mark.emphasis === 'object') out.emphasis = { atLeast: number(mark.emphasis.atLeast) }
      if (typeof mark.track === 'object') out.track = { cut: number(mark.track.cut) }
      return out as WidgetDrawnMark
    }
    return mark as WidgetDrawnMark
  })
  let y = chart.scales.y
  if (y?.kind === 'linear' && y.fixed) {
    const { fixed, ...rest } = y
    const min = number(fixed.min), max = number(fixed.max)
    y = read(fixed.when) === true && min < max ? { ...rest, domain: [min, max] } : rest
  }
  return { ...chart, scales: { ...chart.scales, ...(y ? { y } : {}) }, marks } as WidgetDrawnChart
}
