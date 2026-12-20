// Chart grammar (HAK-228, Widget Framework doc 17). A chart is a serialised leaf: sources bind bounded lists, scales are
// shared by every mark, and marks name item fields. The host owns layout, scale arithmetic and drawing.
import type { V3ScenePaint } from './scene-types.ts'

/** An item field of the selected source: a name, or one level deep such as max.value in an envelope bucket. */
export type V3ChartField = string
export type V3ChartLinear = {
  kind: 'linear'
  /** fit: observed extrema and included rules, padded outward. includeZero: fit that always reaches zero. */
  domain: 'fit' | 'includeZero' | [number, number]
  unit?: string
  padding?: 'auto' | 'none'
  /** The smallest step worth showing; a constant series spans ± this. */
  resolution?: number
  /** fit and includeZero: the domain spans at least this much, centred on the data, so small changes look small (HAK-462). */
  minSpan?: number
}
export type V3ChartScales = {
  /** window: a history report's requested window. items: the first to the last instant drawn, for forecasts (HAK-296). */
  /** `padding: 'halfStep'` (items only) pads the domain by half an item step either side, so points sit mid-column (HAK-458). */
  x?: { kind: 'time'; domain: 'window' | 'items'; padding?: 'halfStep' } | { kind: 'band'; field: V3ChartField; count: number }
  y?: V3ChartLinear | { kind: 'band'; field: V3ChartField; count: number }
  /** Inclusive lower edges. Values below the first threshold take the first paint, so paints = thresholds + 1. */
  color?: { kind: 'steps'; field: V3ChartField; thresholds: number[]; paints: string[] }
}
type Sourced = { source: string }
type Plotted = Sourced & { x: V3ChartField; y: V3ChartField; paint: string }
export type V3ChartStat = { stat: 'min' | 'max'; source: string; field: V3ChartField }
export type V3ChartMark =
  | (Plotted & { type: 'line'; gaps?: 'break'; curve?: 'linear' | 'stepAfter' | 'monotone'; pattern?: 'solid' | 'dash' | 'dot'; stroke?: number })
  | (Plotted & { type: 'area'; gaps?: 'break'; curve?: 'linear' | 'stepAfter' | 'monotone'; baseline?: 'plotMin' | number })
  | (Plotted & { type: 'point'; radius?: number })
  | (Plotted & { type: 'bar'; x2: V3ChartField; baseline: number; currentPaint?: string; /** Fill opacity of the non-current bars, 0.1 to 1. */ opacity?: number })
  | (Sourced & { type: 'interval'; x: V3ChartField; x2: V3ChartField; paint: string;
      where?: { field: V3ChartField; equals: string | number | boolean }; openEnd?: 'asOf' })
  | (Sourced & { type: 'rect'; x: V3ChartField; y: V3ChartField; color: V3ChartField })
  | { type: 'rule'; axis: 'y'; value: number | V3ChartStat; label?: string; paint: string }
  | { type: 'label'; source: string; stat: 'min' | 'max' | 'latest'; field: V3ChartField; paint?: string }
export type V3Chart = {
  type: 'chart'
  /**
   * Bounded lists the marks draw. `each` (HAK-481) makes a source one series per item of the list: the source names a
   * list input's entries and `each` the entry field holding that entry's own list, such as `{ ref: 'temps.entries', each:
   * 'samples' }`. A mark that draws it repeats once per entry, `paint: 'entry'` taking the entry's colour.
   */
  sources: Record<string, { ref: string; each?: string }>
  scales: V3ChartScales
  marks: V3ChartMark[]
  axes?: ('x' | 'y')[]
  legend?: 'latest'
  /** Which generic formatter states the chart in words: the accessible description and the fallback when it cannot draw. */
  summary: 'latest' | 'extrema' | 'compare' | 'sum' | 'transitions'
  /** Gradients in plot fractions: [0,0] is the plot's top-left and [1,1] its bottom-right. */
  paints?: Record<string, V3ScenePaint>
  /** Draw lines in once when the page or cover first appears; never on data updates. */
  reveal?: boolean
}
