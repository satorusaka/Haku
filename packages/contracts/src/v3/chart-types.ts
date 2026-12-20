// Chart grammar (HAK-228, Widget Framework doc 17). A chart is a serialised leaf: sources bind bounded lists, scales are
// shared by every mark, and marks name item fields. The host owns layout, scale arithmetic and drawing.
import type { V3ScenePaint } from './scene-types.ts'
import type { V3Ref } from './types.ts'

/** An item field of the selected source: a name, or one level deep such as max.value in an envelope bucket. */
export type V3ChartField = string
export type V3ChartLinear<S = V3ChartSetting> = {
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
   * The Owner's fixed scale (HAK-488): while `when` (a toggle setting) is on, the domain is `[min, max]` instead, each a
   * number or a number setting. A range that doesn't increase keeps the authored domain.
   */
  fixed?: { when: S; min: number | S; max: number | S }
}
/**
 * One of the widget's own settings, read where a chart takes a number, a paint or a switch (HAK-488): `{ ref:
 * '$settings.goal' }`. A paint reads a choice setting whose options are all paints. The host puts the value in before it
 * draws, so a chart follows the Owner's goal, colour or scale.
 */
export type V3ChartSetting = V3Ref
/** A chart as the host draws it: every setting already read (HAK-488). */
export type V3DrawnChart = V3Chart<never>
export type V3DrawnMark = V3ChartMark<never>
export type V3ChartScales<S = V3ChartSetting> = {
  /** window: a history report's requested window. items: the first to the last instant drawn, for forecasts (HAK-296). */
  /** `padding: 'halfStep'` (items only) pads the domain by half an item step either side, so points sit mid-column (HAK-458). */
  /** category (HAK-484): one band per item, in list order, named by a field such as `entry.name`. */
  x?: { kind: 'time'; domain: 'window' | 'items'; padding?: 'halfStep' } | { kind: 'band'; field: V3ChartField; count: number }
    | { kind: 'category'; field: V3ChartField }
  y?: V3ChartLinear<S> | { kind: 'band'; field: V3ChartField; count: number }
  /** Inclusive lower edges. Values below the first threshold take the first paint, so paints = thresholds + 1. */
  color?: { kind: 'steps'; field: V3ChartField; thresholds: number[]; paints: string[] }
}
type Sourced = { source: string }
type Plotted<S> = Sourced & { x: V3ChartField; y: V3ChartField; paint: string | S }
/** A value read from a source: its low, high or average (HAK-485). */
export type V3ChartStat = { stat: 'min' | 'max' | 'mean'; source: string; field: V3ChartField }
/**
 * Which bars carry the full paint; the rest take a muted mix of it that the host picks per theme (HAK-484). `current`:
 * the bucket that is partial or holds now, or on a category scale the last item. `atLeast`: bars whose value reaches it.
 */
export type V3ChartEmphasis<S = V3ChartSetting> = 'current' | { atLeast: number | S }
export type V3ChartMark<S = V3ChartSetting> =
  | (Plotted<S> & { type: 'line'; gaps?: 'break'; curve?: 'linear' | 'stepAfter' | 'monotone'; pattern?: 'solid' | 'dash' | 'dot'; stroke?: number
      /** A dot with a soft halo on the latest point (HAK-485). */
      endDot?: boolean })
  | (Plotted<S> & { type: 'area'; gaps?: 'break'; curve?: 'linear' | 'stepAfter' | 'monotone'; baseline?: 'plotMin' | number })
  | (Plotted<S> & { type: 'point'; radius?: number })
  | (Plotted<S> & { type: 'bar'
      /** The bucket's end on a time scale; a category bar has none. */
      x2?: V3ChartField
      /** A range bar from y to y2, such as a day's low to high (HAK-484). No baseline then. */
      y2?: V3ChartField
      /** Where a bar without y2 starts; 0 when left out. */
      baseline?: number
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
      track?: boolean | { cut: number | S }
      /** A ringed dot on the current bar at this field's value, such as now within today's low and high (HAK-488). */
      currentDot?: V3ChartField
      emphasis?: V3ChartEmphasis<S>
      /** Small dots at the baseline for the window's buckets still to come, such as the hours left today (HAK-485). */
      future?: 'dots'
      /** Dashed lines between neighbouring bars' slots. */
      dividers?: boolean })
  | (Sourced & { type: 'interval'; x: V3ChartField; x2: V3ChartField; paint: string | S;
      where?: { field: V3ChartField; equals: string | number | boolean }; openEnd?: 'asOf' })
  | (Sourced & { type: 'rect'; x: V3ChartField; y: V3ChartField; color: V3ChartField })
  /** A horizontal reference line. `{value}` in the label is the rule's value, so a mean reads "10.8 AVG" (HAK-485). */
  | { type: 'rule'; axis: 'y'; value: number | V3ChartStat | S; label?: string; paint: string | S; labelAlign?: 'start' | 'end' }
  | { type: 'label'; source: string; stat: 'min' | 'max' | 'latest'; field: V3ChartField; paint?: string | S }
  /**
   * Parts of a whole (HAK-486): each item's `value` as one part, in list order, with even gaps between them. `bar` is one
   * split bar across the plot, `ring` a donut with round-capped parts and the total in the middle. `paint: 'entry'`
   * paints each part in its list entry's colour (or the palette by position); any other paint paints them all.
   */
  | (Sourced & { type: 'parts'; value: V3ChartField; paint: string | S; shape: 'bar' | 'ring'
      /** Gap between parts in pixels (default 4). */
      gap?: number
      /** Bar height or ring stroke in pixels (default 12 for a bar, 11 for a ring). */
      thickness?: number
      /** A ring's middle: the parts' total, with this unit. */
      center?: { total: true; unit?: string } })
export type V3Chart<S = V3ChartSetting> = {
  type: 'chart'
  /**
   * Bounded lists the marks draw. `each` (HAK-481) makes a source one series per item of the list: the source names a
   * list input's entries and `each` the entry field holding that entry's own list, such as `{ ref: 'temps.entries', each:
   * 'samples' }`. A mark that draws it repeats once per entry, `paint: 'entry'` taking the entry's colour.
   */
  sources: Record<string, { ref: string; each?: string }>
  scales: V3ChartScales<S>
  marks: V3ChartMark<S>[]
  axes?: ('x' | 'y')[]
  legend?: 'latest'
  /** Which generic formatter states the chart in words: the accessible description and the fallback when it cannot draw. */
  summary: 'latest' | 'extrema' | 'compare' | 'sum' | 'transitions'
  /** Gradients in plot fractions: [0,0] is the plot's top-left and [1,1] its bottom-right. */
  paints?: Record<string, V3ScenePaint>
  /** A filled pill behind the x label of the current period or item (HAK-485): the bucket holding now, or the last category. */
  currentLabel?: 'pill'
  /** Draw lines in once when the page or cover first appears; never on data updates. */
  reveal?: boolean
}
