// Chart builders (HAK-228, Widget Framework doc 17). They only construct JSON; scales, layout and drawing belong to the
// host. Marks live under `plot` so they never clash with scene marks such as line or rect.
import type {
  WidgetChart, WidgetChartLinear, WidgetChartMark, WidgetChartNumber, WidgetChartScales, WidgetChartStat, WidgetHistoryRequest, WidgetNode, WidgetRef, WidgetScenePaint, WidgetSceneStopOpacity,
} from '@haku/contracts/widgets'
import { record } from './sources.ts'

export type { WidgetChart, WidgetChartMark, WidgetChartScales, WidgetHistoryRequest }
type HistoryCapability = 'history.sample.v1' | 'history.envelope.v1' | 'history.delta.v1' | 'history.state.v1'
const lists = { 'history.sample.v1': 'samples', 'history.envelope.v1': 'buckets', 'history.delta.v1': 'buckets', 'history.state.v1': 'intervals' } as const

/**
 * A history input: the capability says which kind of evidence it is, the request says which window, resolution and how
 * many items the widget needs. `series` is the bound list to hand to a chart.
 *
 * With `{ multiple }` (HAK-481) the Owner binds several resources and the input reads as a list, one entry per resource,
 * each with its own bounded history. `series` then draws one series per entry (`{ ref: 'temps.entries', each: 'samples' }`):
 * a mark on it repeats once per entry, `paint: 'entry'` in the entry's colour. `entries` is the list itself, for a repeat.
 *
 * With `{ footprints }` (HAK-488) the input reads another request at those sizes, such as today by the hour at 4×2 and
 * the month by the day at 4×4: one binding, the period each size shows.
 */
export function historyInput<const Alias extends string, const C extends HistoryCapability>(alias: Alias, capability: C, history: WidgetHistoryRequest,
  options: { multiple?: { max?: number }; footprints?: Partial<Record<`${number}x${number}`, WidgetHistoryRequest>> } = {}) {
  const ref = (path: string) => record({ ref: `${alias}.${path}` }) as WidgetRef
  const list = options.multiple ? { multiple: record({ ...options.multiple }), entries: ref('entries') } : {}
  const sized = options.footprints ? { historyByFootprint: record({ ...options.footprints }) as Record<string, WidgetHistoryRequest> } : {}
  return {
    alias, capability, optional: false as const, history, ...list, ...sized,
    series: options.multiple ? record({ ref: `${alias}.entries`, each: lists[capability] }) as WidgetRef : ref(lists[capability]),
    /** Report fields such as `unit` or `metric`. */
    field: (name: 'unit' | 'metric' | 'asOf') => ref(name),
    /**
     * The host's summary of the checked report: latest reading, low, high and known total, each null where absent. With
     * `compare: 'previous'` in the request (HAK-485), also the value against the previous period up to the same point:
     * `previous` (its total for delta history, its latest reading otherwise), `change` and `changePercent`, for a delta chip.
     * `mean` is the average known reading (samples) or bucket (delta), as `plot.mean` draws it. State history also gives `openings` (confirmed openings), `ongoing` (the last state is still open) and `since` (when
     * that span began), each null for other kinds (P-HAK-18).
     */
    summary: { latest: ref('summary.latest'), min: ref('summary.min'), max: ref('summary.max'), total: ref('summary.total'),
      previous: ref('summary.previous'), change: ref('summary.change'), changePercent: ref('summary.changePercent'),
      mean: ref('summary.mean'), openings: ref('summary.openings'), ongoing: ref('summary.ongoing'), since: ref('summary.since'),
      /** The latest bucket's own values (HAK-488): a delta bucket's total, an envelope bucket's low and high, such as today's on day buckets. */
      lastTotal: ref('summary.lastTotal'), lastMin: ref('summary.lastMin'), lastMax: ref('summary.lastMax') },
  }
}

// ---- Scales ----
/** Elapsed time across the requested window. Every series on it must request the same window. */
export const windowTime = (): NonNullable<WidgetChartScales['x']> => record({ kind: 'time', domain: 'window' })
/**
 * Time from the first to the last instant drawn, for forecast lists whose items carry `time` (HAK-296). With
 * `padding: 'halfStep'` the scale reaches half an item step past each end, so every point sits in the middle of its
 * column, like Swift Charts' `chartXScale(range: .plotDimension(padding:))` (HAK-458).
 */
export const itemsTime = (options: { padding?: 'halfStep' } = {}): NonNullable<WidgetChartScales['x']> =>
  record({ kind: 'time', domain: 'items', ...options })
/**
 * Fit observed values and rules, padded outward to a 1, 2 or 5 step. No implicit zero. `fixed` (P-HAK-18) lets the Owner
 * fix the scale: `{ fixed: { when: setting(settings, 'fixedScale'), min: setting(settings, 'scaleMin'), max: 40 } }`.
 */
export const fit = (unit?: string, options: Pick<WidgetChartLinear, 'resolution' | 'padding' | 'minSpan' | 'fixed'> = {}): WidgetChartLinear =>
  record({ kind: 'linear', domain: 'fit', ...(unit ? { unit } : {}), padding: 'auto', ...options })
/**
 * Fit that always reaches zero, for bars and signed values. `fixed` (P-HAK-18) lets the Owner fix the scale, as on `fit`:
 * while a toggle setting is on, the domain is its min and max, numbers or number settings.
 */
export const zeroBased = (unit?: string, options: Pick<WidgetChartLinear, 'fixed'> = {}): WidgetChartLinear =>
  record({ kind: 'linear', domain: 'includeZero', ...(unit ? { unit } : {}), ...options })
export const fixedDomain = (min: number, max: number, unit?: string): WidgetChartLinear => record({ kind: 'linear', domain: [min, max], ...(unit ? { unit } : {}) })
export const band = (field: string, count: number) => record({ kind: 'band' as const, field, count })
/**
 * Folds an instant field onto the household's clock (P-HAK-18): `hourOfDay('start')` is 24 cells, one per local hour,
 * `weekday('start')` 7 rows from Monday. Pair them with `plot.rect` for an hour × weekday heatmap.
 */
export const hourOfDay = (field: string) => record({ kind: 'band' as const, field, count: 24, of: 'hour' as const })
export const weekday = (field: string) => record({ kind: 'band' as const, field, count: 7, of: 'weekday' as const })
/**
 * One band per item, in list order, named by a field (HAK-484), like a string-valued x in Swift Charts: rooms by
 * `entry.name`, days by a label. Bars fill 0.6 of their band unless they set a width.
 */
export const categories = (field: string): NonNullable<WidgetChartScales['x']> => record({ kind: 'category', field })
/** Color bins with inclusive lower edges: values below thresholds[0] take paints[0]. */
/** With `{ of: 'max' }` the thresholds are shares (0–1] of the largest value drawn, for levels relative to the data. */
export const steps = (field: string, thresholds: number[], paints: string[], options: { of?: 'max' } = {}): NonNullable<WidgetChartScales['color']> =>
  record({ kind: 'steps', field, thresholds, paints, ...options })
/** A vertical gradient across the plot, from `top` opacity to `bottom` opacity of one paint. */
/** A top-to-bottom fade of one paint. Each opacity is a literal or a `{ light, dark }` pair that follows the theme. */
export const verticalFade = (paint: string, top: WidgetSceneStopOpacity, bottom: WidgetSceneStopOpacity): WidgetScenePaint =>
  record({ type: 'linear', from: [0, 0], to: [0, 1], stops: [[0, paint, top], [1, paint, bottom]] })

// ---- Marks ----
type Of<T extends WidgetChartMark['type']> = Extract<WidgetChartMark, { type: T }>
type Options<T extends WidgetChartMark['type'], K extends string> = Omit<Of<T>, 'type' | 'source' | K>
export const plot = Object.freeze({
  line: (source: string, x: string, y: string, options: Options<'line', 'x' | 'y'>): WidgetChartMark => record({ type: 'line', source, x, y, ...options }),
  area: (source: string, x: string, y: string, options: Options<'area', 'x' | 'y'>): WidgetChartMark => record({ type: 'area', source, x, y, ...options }),
  point: (source: string, x: string, y: string, options: Options<'point', 'x' | 'y'>): WidgetChartMark => record({ type: 'point', source, x, y, ...options }),
  bar: (source: string, options: Options<'bar', never>): WidgetChartMark => record({ type: 'bar', source, ...options }),
  interval: (source: string, options: Options<'interval', never>): WidgetChartMark => record({ type: 'interval', source, ...options }),
  rect: (source: string, options: Options<'rect', never>): WidgetChartMark => record({ type: 'rect', source, ...options }),
  /**
   * A reference line. `{value}` in the label shows the rule's value: `plot.rule(plot.mean('e', 'kWh'), 'secondary', '{value} AVG', { align: 'start' })`.
   * The value may be a number setting, `setting(settings, 'limit')`, for a limit or goal the Owner sets (P-HAK-18).
   */
  rule: (value: WidgetChartNumber | WidgetChartStat, paint: string, label?: string, options: { align?: 'start' | 'end' } = {}): WidgetChartMark =>
    record({ type: 'rule', axis: 'y', value, paint, ...(label ? { label } : {}), ...(options.align ? { labelAlign: options.align } : {}) }),
  label: (source: string, stat: Of<'label'>['stat'], field: string, paint?: string): WidgetChartMark =>
    record({ type: 'label', source, stat, field, ...(paint ? { paint } : {}) }),
  max: (source: string, field: string): WidgetChartStat => record({ stat: 'max', source, field }),
  min: (source: string, field: string): WidgetChartStat => record({ stat: 'min', source, field }),
  /** The average of a field's known values, for a rule (HAK-485). */
  mean: (source: string, field: string): WidgetChartStat => record({ stat: 'mean', source, field }),
  /**
   * Parts of a whole from a list (HAK-486), each item's `value` one part with even gaps: `shape: 'bar'` is one split bar,
   * `'ring'` a donut with round caps and, with `center: { total: true, unit }`, the total in the middle. `paint: 'entry'`
   * paints each part in its list entry's colour. Like Swift Charts' SectorMark, or a stacked BarMark.
   */
  parts: (source: string, options: Options<'parts', never>): WidgetChartMark => record({ type: 'parts', source, ...options }),
})

// ---- Charts ----
export type ChartOptions = Omit<WidgetChart, 'type' | 'marks' | 'sources'> & { sources: Record<string, WidgetRef & { each?: string }> }
export function chart({ sources, ...options }: ChartOptions, ...marks: WidgetChartMark[]): WidgetNode {
  return record({ type: 'chart', sources: Object.fromEntries(Object.entries(sources).map(([key, { ref, each }]) => [key, each === undefined ? { ref } : { ref, each }])), ...options, marks })
}
type Shorthand = { x: string; y: string; unit?: string; domain?: [number, number]; curve?: 'linear' | 'stepAfter' | 'monotone'; paint?: string }
const shorthand = (series: WidgetRef, { x, y, unit, domain, curve, paint = 'accent' }: Shorthand, axes: ('x' | 'y')[]) => chart({
  sources: { a: series }, scales: { x: windowTime(), y: domain ? fixedDomain(domain[0], domain[1], unit) : fit(unit) },
  ...(axes.length ? { axes } : {}), summary: 'extrema',
}, plot.line('a', x, y, { paint, gaps: 'break', ...(curve ? { curve } : {}) }))
/** One series as a line with no visible axes. The summary still states latest and extrema. */
export const sparkline = (series: WidgetRef, options: Shorthand) => shorthand(series, options, [])
/** One series as a line with measured time and value axes. */
export const lineChart = (series: WidgetRef, options: Shorthand) => shorthand(series, options, ['x', 'y'])
