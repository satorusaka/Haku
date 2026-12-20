// The widget's own settings in a chart (HAK-488): the Owner's goal, colour or fixed scale. A chart names a setting where it
// takes a number, a paint or a switch; the host reads the setting before it draws, so geometry only ever sees values.
import type { V3Chart, V3ChartSetting, V3DrawnChart, V3DrawnMark } from './chart-types.ts'

const isSetting = (value: unknown): value is V3ChartSetting =>
  !!value && typeof value === 'object' && typeof (value as V3ChartSetting).ref === 'string'
/** The chart with every setting read from `settings` (the placed widget's values over the defaults). */
export function chartWithSettings(chart: V3Chart, settings: Record<string, unknown>): V3DrawnChart {
  if (!JSON.stringify(chart).includes('"$settings.')) return chart as V3DrawnChart
  const read = (ref: V3ChartSetting) => settings[ref.ref.slice('$settings.'.length)]
  const number = <T>(value: number | V3ChartSetting | T): number | T => {
    if (!isSetting(value)) return value
    const found = read(value)
    return typeof found === 'number' && Number.isFinite(found) ? found : NaN
  }
  const paint = (value: string | V3ChartSetting) => isSetting(value) ? String(read(value) ?? 'accent') : value
  const marks = chart.marks.map(mark => {
    const out: Record<string, unknown> = { ...mark }
    if ('paint' in mark && mark.paint !== undefined) out.paint = paint(mark.paint)
    if (mark.type === 'rule') out.value = number(mark.value)
    if (mark.type === 'bar') {
      if (typeof mark.emphasis === 'object') out.emphasis = { atLeast: number(mark.emphasis.atLeast) }
      if (typeof mark.track === 'object') out.track = { cut: number(mark.track.cut) }
    }
    return out as V3DrawnMark
  })
  let y = chart.scales.y
  if (y?.kind === 'linear' && y.fixed) {
    const { fixed, ...rest } = y
    const min = number(fixed.min) as number, max = number(fixed.max) as number
    y = read(fixed.when) === true && min < max ? { ...rest, domain: [min, max] } : rest
  }
  return { ...chart, scales: { ...chart.scales, ...(y ? { y } : {}) }, marks } as V3DrawnChart
}
