// Chart builders. They only construct JSON; scales, layout and drawing belong to the
// host. Marks live under `plot` so they never clash with scene marks such as line or rect.
import type {
  WidgetChart, WidgetChartLinear, WidgetChartMark, WidgetChartNumber, WidgetChartScales, WidgetChartStat, WidgetHistoryRequest, WidgetNode, WidgetRef, WidgetChartPaint, WidgetSceneStopOpacity,
} from '@haku/contracts/widgets'
import { record } from './sources.ts'

export type { WidgetChart, WidgetChartMark, WidgetChartScales, WidgetHistoryRequest }
type HistoryCapability = 'history.sample.v1' | 'history.envelope.v1' | 'history.delta.v1' | 'history.state.v1'
const lists = { 'history.sample.v1': 'samples', 'history.envelope.v1': 'buckets', 'history.delta.v1': 'buckets', 'history.state.v1': 'intervals' } as const

/**
 * A resource's past, for a chart. `window` is how far back, `resolution` how fine and `maxItems` how many. `series`
 * is the list to draw, and `summary` has numbers about it. `multiple` lets the Owner pick several, and `footprints`
 * asks for something else at some sizes. With `compare: 'previous'` the summary also has the change since the period
 * before.
 */
export function historyInput<const Alias extends string, const C extends HistoryCapability>(alias: Alias, capability: C, history: WidgetHistoryRequest,
  options: { multiple?: { max?: number }; footprints?: Partial<Record<`${number}x${number}`, WidgetHistoryRequest>> } = {}) {
  const ref = (path: string) => record({ ref: `${alias}.${path}` }) as WidgetRef
  const list = options.multiple ? { multiple: record({ ...options.multiple }), entries: ref('entries') } : {}
  const sized = options.footprints ? { historyByFootprint: record({ ...options.footprints }) as Record<string, WidgetHistoryRequest> } : {}
  return {
    alias, capability, optional: false as const, history, ...list, ...sized,
    series: options.multiple ? record({ ref: `${alias}.entries`, each: lists[capability] }) as WidgetRef : ref(lists[capability]),
    /** The unit, the metric's name, or when the history runs to. */
    field: (name: 'unit' | 'metric' | 'asOf') => ref(name),
    /**
     * Numbers about the history, each null when it has none: the `latest`, `min`, `max` and `mean`, and the `total` of a
     * delta history. With `compare: 'previous'`, the `previous` period's value, the `change` and `changePercent`. For state
     * history, the `openings`, whether it is `ongoing`, and `since` when.
     */
    summary: { latest: ref('summary.latest'), min: ref('summary.min'), max: ref('summary.max'), total: ref('summary.total'),
      previous: ref('summary.previous'), change: ref('summary.change'), changePercent: ref('summary.changePercent'),
      mean: ref('summary.mean'), openings: ref('summary.openings'), ongoing: ref('summary.ongoing'), since: ref('summary.since'),
      /** The last hour's or day's own values. */
      lastTotal: ref('summary.lastTotal'), lastMin: ref('summary.lastMin'), lastMax: ref('summary.lastMax') },
  }
}

// ---- Scales ----
/** Time across the whole window the history was asked for. */
export const windowTime = (): NonNullable<WidgetChartScales['x']> => record({ kind: 'time', domain: 'window' })
/**
 * Time from the first item to the last, for a forecast. `padding: 'halfStep'` puts each point in the middle of its
 * column.
 */
export const itemsTime = (options: { padding?: 'halfStep' } = {}): NonNullable<WidgetChartScales['x']> =>
  record({ kind: 'time', domain: 'items', ...options })
/**
 * Fits the values, without reaching zero. `minSpan` keeps small changes small, `fixed` lets the Owner set the
 * scale, and `room` keeps pixels free above and under the values, such as for labels.
 */
export const fit = (unit?: string, options: Pick<WidgetChartLinear, 'resolution' | 'padding' | 'minSpan' | 'fixed' | 'room'> = {}): WidgetChartLinear =>
  record({ kind: 'linear', domain: 'fit', ...(unit ? { unit } : {}), padding: 'auto', ...options })
/** Fits the values and always reaches zero, for bars. */
export const zeroBased = (unit?: string, options: Pick<WidgetChartLinear, 'fixed' | 'room'> = {}): WidgetChartLinear =>
  record({ kind: 'linear', domain: 'includeZero', ...(unit ? { unit } : {}), ...options })
/** A scale from one number to another. */
export const fixedDomain = (min: number, max: number, unit?: string): WidgetChartLinear => record({ kind: 'linear', domain: [min, max], ...(unit ? { unit } : {}) })
/** Columns or rows numbered from 0, read from a field. */
export const band = (field: string, count: number) => record({ kind: 'band' as const, field, count })
/** 24 columns, one for each hour of the household's day. For a heatmap. */
export const hourOfDay = (field: string) => record({ kind: 'band' as const, field, count: 24, of: 'hour' as const })
/** 7 rows, one for each day from Monday. For a heatmap. */
export const weekday = (field: string) => record({ kind: 'band' as const, field, count: 7, of: 'weekday' as const })
/** One column for each item, named by a field. */
export const categories = (field: string): NonNullable<WidgetChartScales['x']> => record({ kind: 'category', field })
/**
 * Colours by value: below the first threshold is the first paint. With `of: 'max'` the thresholds are shares of the
 * largest value.
 */
export const steps = (field: string, thresholds: number[], paints: string[], options: { of?: 'max' } = {}): NonNullable<WidgetChartScales['color']> =>
  record({ kind: 'steps', field, thresholds, paints, ...options })
/** A paint that fades from top to bottom. An opacity is a number, or `{ light, dark }`. */
export const verticalFade = (paint: string, top: WidgetSceneStopOpacity, bottom: WidgetSceneStopOpacity): WidgetChartPaint =>
  record({ type: 'linear', from: [0, 0], to: [0, 1], stops: [[0, paint, top], [1, paint, bottom]] })

// ---- Marks ----
type Of<T extends WidgetChartMark['type']> = Extract<WidgetChartMark, { type: T }>
type Options<T extends WidgetChartMark['type'], K extends string> = Omit<Of<T>, 'type' | 'source' | K>
/** The marks of a chart. `source` is a name from the chart's `sources`, and `x` and `y` are fields of its items. */
export const plot = Object.freeze({
  /**
   * A line. `gaps: 'break'` stops it where data is missing, and `endDot` marks the latest point. `nowDot` marks where it is
   * now, and `past: 'faint'` draws what came before now fainter.
   */
  line: (source: string, x: string, y: string, options: Options<'line', 'x' | 'y'>): WidgetChartMark => record({ type: 'line', source, x, y, ...options }),
  /** The room under a line. */
  area: (source: string, x: string, y: string, options: Options<'area', 'x' | 'y'>): WidgetChartMark => record({ type: 'area', source, x, y, ...options }),
  /** A dot for each item. */
  point: (source: string, x: string, y: string, options: Options<'point', 'x' | 'y'>): WidgetChartMark => record({ type: 'point', source, x, y, ...options }),
  /** A bar for each item, or from `y` to `y2` for a range. */
  bar: (source: string, options: Options<'bar', never>): WidgetChartMark => record({ type: 'bar', source, ...options }),
  /** A block from `x` to `x2`, for when something was open or on. */
  interval: (source: string, options: Options<'interval', never>): WidgetChartMark => record({ type: 'interval', source, ...options }),
  /** A cell for each item, coloured by the chart's `color` scale. For a heatmap. */
  rect: (source: string, options: Options<'rect', never>): WidgetChartMark => record({ type: 'rect', source, ...options }),
  /**
   * A line across at a value: a number, a number setting, or `plot.mean`, `plot.min` or `plot.max`. `{value}` in the label
   * is that number: `plot.rule(plot.mean('e', 'delta'), 'secondary', '{value} AVG')`.
   */
  rule: (value: WidgetChartNumber | WidgetChartStat, paint: string, label?: string, options: { align?: 'start' | 'end' } = {}): WidgetChartMark =>
    record({ type: 'rule', axis: 'y', value, paint, ...(label ? { label } : {}), ...(options.align ? { labelAlign: options.align } : {}) }),
  /** An upright line at the time now. */
  now: (paint: string): WidgetChartMark => record({ type: 'now', paint }),
  /** The lowest, highest or latest value, written at its point, with a `unit` and `digits` if you set them. */
  label: (source: string, stat: Of<'label'>['stat'], field: string, paint?: string, options: { unit?: string; digits?: 0 | 1 | 2 } = {}): WidgetChartMark =>
    record({ type: 'label', source, stat, field, ...(paint ? { paint } : {}), ...options }),
  /** A field's highest value, for `plot.rule`. */
  max: (source: string, field: string): WidgetChartStat => record({ stat: 'max', source, field }),
  /** A field's lowest value, for `plot.rule`. */
  min: (source: string, field: string): WidgetChartStat => record({ stat: 'min', source, field }),
  /** A field's average, for `plot.rule`. */
  mean: (source: string, field: string): WidgetChartStat => record({ stat: 'mean', source, field }),
  /**
   * Parts of a whole, one for each item: `shape: 'bar'` is one split bar and `'ring'` a donut, with the total in the middle
   * if you set `center`. `paint: 'entry'` gives each part its item's colour.
   */
  parts: (source: string, options: Options<'parts', never>): WidgetChartMark => record({ type: 'parts', source, ...options }),
})

// ---- Charts ----
export type ChartOptions = Omit<WidgetChart, 'type' | 'marks' | 'sources'> & { sources: Record<string, WidgetRef & { each?: string }> }
/** Draws marks over shared scales. `summary` says which words a screen reader gets. */
export function chart({ sources, ...options }: ChartOptions, ...marks: WidgetChartMark[]): WidgetNode {
  return record({ type: 'chart', sources: Object.fromEntries(Object.entries(sources).map(([key, { ref, each }]) => [key, each === undefined ? { ref } : { ref, each }])), ...options, marks })
}
type Shorthand = { x: string; y: string; unit?: string; domain?: [number, number]; curve?: 'linear' | 'stepAfter' | 'monotone'; paint?: string }
const shorthand = (series: WidgetRef, { x, y, unit, domain, curve, paint = 'accent' }: Shorthand, axes: ('x' | 'y')[]) => chart({
  sources: { a: series }, scales: { x: windowTime(), y: domain ? fixedDomain(domain[0], domain[1], unit) : fit(unit) },
  ...(axes.length ? { axes } : {}), summary: 'extrema',
}, plot.line('a', x, y, { paint, gaps: 'break', ...(curve ? { curve } : {}) }))
/** A line without axes. */
export const sparkline = (series: WidgetRef, options: Shorthand) => shorthand(series, options, [])
/** A line with a time and a value axis. */
export const lineChart = (series: WidgetRef, options: Shorthand) => shorthand(series, options, ['x', 'y'])
