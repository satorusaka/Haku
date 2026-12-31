// Chart grammar (HAK-228, Widget Framework doc 17). A chart is a serialised leaf: sources bind bounded lists, scales are
// shared by every mark, and marks name item fields. The host owns layout, scale arithmetic and drawing.
import type { WidgetChartPaint } from './scene-types.ts'
import type { WidgetRef } from './types.ts'

/** An item field of the selected source: a name, or one level deep such as max.value in an envelope bucket. */
export type WidgetChartField = string
/**
 * One of the widget's own settings, read where a chart takes a number or a switch (P-HAK-18): `{ ref: '$settings.goal' }`.
 * The host puts the value in before it draws (`chartWithSettings`), so geometry only ever sees values.
 */
export type WidgetChartSetting = WidgetRef
/** A number the chart reads: a literal, or a number setting, so the Owner sets a limit, a goal or a fixed scale. */
export type WidgetChartNumber<S = WidgetChartSetting> = number | S
export type WidgetChartLinear<S = WidgetChartSetting> = {
  kind: 'linear'
  /** fit: observed extrema and included rules, padded outward. includeZero: fit that always reaches zero. */
  domain: 'fit' | 'includeZero' | [number, number]
  unit?: string
  padding?: 'auto' | 'none'
  /** The smallest step worth showing; a constant series spans ± this. */
  resolution?: number
  /** fit and includeZero: the domain spans at least this much, centred on the data, so small changes look small (HAK-462). */
  minSpan?: number
  /**
   * Pixels kept free above the highest value and under the lowest (HAK-837), such as for labels, or for words laid over
   * the foot of the chart. Areas still reach the foot of the plot.
   */
  room?: { top?: number; bottom?: number }
  /**
   * The Owner's fixed scale (HAK-488): while `when` (a toggle setting) is on, the domain is `[min, max]` instead, each a
   * number or a number setting. A range that doesn't increase, or an unread setting, keeps the authored domain.
   */
  fixed?: { when: S; min: WidgetChartNumber<S>; max: WidgetChartNumber<S> }
}
/** A chart as the host draws it: every setting already read (HAK-488). */
export type WidgetDrawnChart = WidgetChart<never>
export type WidgetDrawnMark = WidgetChartMark<never>
export type WidgetChartScales<S = WidgetChartSetting> = {
  /** window: a history report's requested window. items: the first to the last instant drawn, for forecasts (HAK-296). */
  /** `padding: 'halfStep'` (items only) pads the domain by half an item step either side, so points sit mid-column (HAK-458). */
  /** category (HAK-484): one band per item, in list order, named by a field such as `entry.name`. */
  x?: { kind: 'time'; domain: 'window' | 'items'; padding?: 'halfStep' } | WidgetChartBand
    | { kind: 'category'; field: WidgetChartField }
  y?: WidgetChartLinear<S> | WidgetChartBand
  /**
   * Inclusive lower edges. Values below the first threshold take the first paint, so paints = thresholds + 1. With
   * `of: 'max'` (P-HAK-18) the thresholds are shares (0–1] of the largest value drawn, for levels relative to the data.
   */
  color?: { kind: 'steps'; field: WidgetChartField; thresholds: number[]; paints: string[]; of?: 'max' }
}
/**
 * Zero-based integer cells. `of` (P-HAK-18) folds an instant field onto the household's clock instead: `hour` puts an
 * item in its local hour of the day (24 cells), `weekday` in its local day of the week from Monday (7 cells).
 */
export type WidgetChartBand = { kind: 'band'; field: WidgetChartField; count: number; of?: 'hour' | 'weekday' }
type Sourced = { source: string }
type Plotted = Sourced & { x: WidgetChartField; y: WidgetChartField; paint: string }
/** A value read from a source: its low, high or average (HAK-485). */
export type WidgetChartStat = { stat: 'min' | 'max' | 'mean'; source: string; field: WidgetChartField }
/**
 * Which bars carry the full paint; the rest take a muted mix of it that the host picks per theme (HAK-484). `current`:
 * the bucket that is partial or holds now, or on a category scale the last item. `atLeast`: bars whose value reaches it.
 */
export type WidgetChartEmphasis<S = WidgetChartSetting> = 'current' | { atLeast: WidgetChartNumber<S> }
export type WidgetChartMark<S = WidgetChartSetting> =
  | (Plotted & { type: 'line'; gaps?: 'break'; curve?: 'linear' | 'stepAfter' | 'monotone'; pattern?: 'solid' | 'dash' | 'dot'; stroke?: number
      /** A dot with a soft halo on the latest point (HAK-485). */
      endDot?: boolean
      /** On a time scale: a dot where the line is now (HAK-837). */
      nowDot?: boolean
      /** `faint` draws the part of the line before now fainter, on a time scale (HAK-837). */
      past?: 'faint' })
  | (Plotted & { type: 'area'; gaps?: 'break'; curve?: 'linear' | 'stepAfter' | 'monotone'; baseline?: 'plotMin' | number })
  | (Plotted & { type: 'point'; radius?: number })
  | (Plotted & { type: 'bar'
      /** The bucket's end on a time scale; a category bar has none. */
      x2?: WidgetChartField
      /** A range bar from y to y2, such as a day's low to high (HAK-484). No baseline then. */
      y2?: WidgetChartField
      /** Where a bar without y2 starts; 0 when left out. `plotMin`: the foot of the plot, so a fitted scale needs no zero (P-HAK-18). */
      baseline?: number | 'plotMin'
      /** Fixed pixels, or a ratio of the bucket or band. Time bars fill their bucket and category bars 0.6 of the band by default. */
      width?: number | { ratio: number }
      /** Corner radius in pixels, or capsule for fully round ends (a capsule is never shorter than it is wide). */
      cornerRadius?: number | 'capsule'
      /** Keep the corners at the baseline square. */
      squareBase?: boolean
      /**
       * A full-height track behind each bar, in the track paint. `{ cut }` also cuts the track and the bar across at a
       * value, such as a goal (HAK-488).
       */
      track?: boolean | { cut: WidgetChartNumber<S> }
      /** A ringed dot on the current bar at this field's value, such as now within today's low and high (HAK-488). */
      currentDot?: WidgetChartField
      emphasis?: WidgetChartEmphasis<S>
      /** Small dots at the baseline for the window's buckets still to come, such as the hours left today (HAK-485). */
      future?: 'dots'
      /** Dashed lines between neighbouring bars' slots. */
      dividers?: boolean })
  | (Sourced & { type: 'interval'; x: WidgetChartField; x2: WidgetChartField; paint: string;
      where?: { field: WidgetChartField; equals: string | number | boolean }; openEnd?: 'asOf'
      /** `current`: the ongoing span carries the full paint, earlier spans its muted mix (P-HAK-18). */
      emphasis?: 'current'
      /** Corner radius of each span and the lane, or capsule for round ends; a capsule span is never narrower than it is tall. */
      cornerRadius?: number | 'capsule' })
  /** `shape: 'dot'` (P-HAK-18) draws each cell as a dot whose size and strength grow with its colour step; the lowest step is a faint pin. */
  | (Sourced & { type: 'rect'; x: WidgetChartField; y: WidgetChartField; color: WidgetChartField; shape?: 'cell' | 'dot' })
  /** A horizontal reference line. `{value}` in the label is the rule's value, so a mean reads "10.8 AVG" (HAK-485). */
  | { type: 'rule'; axis: 'y'; value: WidgetChartNumber<S> | WidgetChartStat; label?: string; paint: string; labelAlign?: 'start' | 'end' }
  | { type: 'label'; source: string; stat: 'min' | 'max' | 'latest'; field: WidgetChartField; paint?: string
      /** Written after the value, such as °. */
      unit?: string
      /** Decimals; the value's own, up to two, when left out. */
      digits?: 0 | 1 | 2 }
  /** An upright line at the time now, while a time scale reaches it (HAK-837). It stops above the scale's bottom `room`. */
  | { type: 'now'; paint: string }
  /**
   * Parts of a whole (HAK-486): each item's `value` as one part, in list order, with even gaps between them. `bar` is one
   * split bar across the plot, `ring` a donut with round-capped parts and the total in the middle. `paint: 'entry'`
   * paints each part in its list entry's colour (or the palette by position); any other paint paints them all.
   */
  | (Sourced & { type: 'parts'; value: WidgetChartField; paint: string; shape: 'bar' | 'ring'
      /** Gap between parts in pixels (default 4). */
      gap?: number
      /** Bar height or ring stroke in pixels (default 12 for a bar, 11 for a ring). */
      thickness?: number
      /** A ring's middle: the parts' total, with this unit, else the parts' own `unit` when they all share one. */
      center?: { total: true; unit?: string } })
export type WidgetChart<S = WidgetChartSetting> = {
  type: 'chart'
  /**
   * Bounded lists the marks draw. `each` (HAK-481) makes a source one series per item of the list: the source names a
   * list input's entries and `each` the entry field holding that entry's own list, such as `{ ref: 'temps.entries', each:
   * 'samples' }`. A mark that draws it repeats once per entry, `paint: 'entry'` taking the entry's colour.
   */
  sources: Record<string, { ref: string; each?: string }>
  scales: WidgetChartScales<S>
  marks: WidgetChartMark<S>[]
  axes?: ('x' | 'y')[]
  legend?: 'latest'
  /** Which generic formatter states the chart in words: the accessible description and the fallback when it cannot draw. */
  summary: 'latest' | 'extrema' | 'compare' | 'sum' | 'transitions'
  /** Gradients in plot fractions: [0,0] is the plot's top-left and [1,1] its bottom-right. */
  paints?: Record<string, WidgetChartPaint>
  /** A filled pill behind the x label of the current period or item (HAK-485): the bucket holding now, or the last category. */
  currentLabel?: 'pill'
  /** Draw lines in once when the page or cover first appears; never on data updates. */
  reveal?: boolean
}
