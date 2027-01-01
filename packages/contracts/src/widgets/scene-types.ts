import type { WidgetCommon, WidgetRef } from './types.ts'
import type { WidgetFont } from './fonts.ts'

export type WidgetSceneComparison = {
  op: 'eq' | 'lt' | 'lte' | 'gt' | 'gte'
  args: [WidgetSceneNumber, WidgetSceneNumber]
}
export type WidgetSceneOperation =
  | { op: 'add' | 'sub' | 'mul' | 'div' | 'min' | 'max' | 'coalesce'; args: [WidgetSceneNumber, WidgetSceneNumber] }
  | { op: 'sinDeg' | 'cosDeg'; args: [WidgetSceneNumber] }
  | { op: 'clamp'; args: [WidgetSceneNumber, WidgetSceneNumber, WidgetSceneNumber] }
  | { op: 'mapClamp'; args: [WidgetSceneNumber, WidgetSceneNumber, WidgetSceneNumber, WidgetSceneNumber, WidgetSceneNumber] }
  | { op: 'select'; args: [boolean | WidgetRef | WidgetSceneComparison, WidgetSceneNumber, WidgetSceneNumber] }
export type WidgetSceneNumber = number | WidgetRef | WidgetSceneOperation
export type WidgetSceneEquivalent = string | WidgetSceneNumber
export type WidgetScenePoint = [WidgetSceneNumber, WidgetSceneNumber]
export type WidgetSceneCommand =
  | ['M' | 'L', WidgetSceneNumber, WidgetSceneNumber]
  | ['Q', WidgetSceneNumber, WidgetSceneNumber, WidgetSceneNumber, WidgetSceneNumber]
  | ['C', WidgetSceneNumber, WidgetSceneNumber, WidgetSceneNumber, WidgetSceneNumber, WidgetSceneNumber, WidgetSceneNumber]
  | ['Z']
/** Clock unit a group sweeps through in one turn: 12 h, 60 min or 60 s. */
export type WidgetSceneSweep = 'hour' | 'minute' | 'second'
export type WidgetSceneTransform =
  | ['translate', WidgetSceneNumber, WidgetSceneNumber]
  | ['rotate', WidgetSceneNumber, WidgetSceneNumber, WidgetSceneNumber]
  | ['scale', WidgetSceneNumber]

type Rect = {
  type: 'rect'; x: WidgetSceneNumber; y: WidgetSceneNumber; width: WidgetSceneNumber; height: WidgetSceneNumber
  radius?: WidgetSceneNumber
}
type Circle = { type: 'circle'; center: WidgetScenePoint; radius: WidgetSceneNumber }
type Path = { type: 'path'; commands: WidgetSceneCommand[]; fillRule?: 'nonzero' | 'evenodd' }
/** `dash` alternates drawn and gap lengths in scene coordinates (up to 8 entries). */
type Stroke = { stroke: WidgetSceneNumber; paint: string; cap?: 'round' | 'butt' | 'square'; dash?: WidgetSceneNumber[]
  /**
   * Draw only the part of the stroke between these fractions of its length, 0 to 1, such as `[0, select(done, 1, 0)]`
   * for a line that draws itself. Not with `dash`.
   */
  trim?: [WidgetSceneNumber, WidgetSceneNumber] }
export type WidgetSceneClip = Rect | Circle | Path
/**
 * `move` lets the host glide a mark's geometry, transform and opacity between values; the host picks the curve and
 * duration. A `select` on a yes or no glides between its two numbers. `draw` is slower, for a stroke that draws itself.
 */
export type WidgetSceneTransition = 'move' | 'draw' | 'none'
type Animated = { transition?: WidgetSceneTransition }
/**
 * Text drawn inside a scene in a curated family, weight and width (see `fonts.ts`). `size` is in scene units, so it
 * scales with the scene, and the host sets optical size from the drawn pixel size. `text` is a literal (at most 32
 * characters), a bound field, or a number expression formatted with `digits` decimals. Bound and computed text uses
 * tabular figures and literal text proportional ones, unless `numerals` says otherwise. Text is centred vertically on
 * `at`; `anchor` sets the horizontal edge. For large numerals on a face, use a heavy weight and a wide width.
 */
export type WidgetSceneText = WidgetFont & {
  type: 'text'; at: WidgetScenePoint; text: string | WidgetSceneNumber; size: WidgetSceneNumber; paint: string
  /** Decimals of a number: fixed, or a bound integer such as a reading's own `digits` (0 while it is unknown). */
  anchor?: 'start' | 'middle' | 'end'; digits?: number | WidgetRef
  /** Drawn after a number, such as a degree sign (HAK-490). */
  suffix?: string
  /** `false` drops thousands separators from a number, for a year: 2026, not 2,026. */
  grouping?: false
  /** Upper-case the drawn text in the display's locale, for labels such as a weekday. */
  case?: 'upper'
  /** The widest the drawn text may be, in scene units: a longer text is set smaller to fit, never larger than `size`. */
  maxWidth?: WidgetSceneNumber
}
/**
 * Dots on an even grid, from a pattern of rows: maps, pixel art, heat maps. In `pattern`, `a` to `i` is a dot in the
 * first to ninth `fill`, `.` or a space an empty place and a line break the next row. A number repeats what follows it.
 * Data the pattern can't be read from draws nothing. `at` is the top left of the grid and `spacing` the side of a place.
 */
export type WidgetSceneDots = {
  type: 'dots'; at: WidgetScenePoint; pattern: string | WidgetRef; spacing: WidgetSceneNumber; fill: string | string[]
  /** How wide a dot is, two thirds of `spacing` if left out. */
  size?: WidgetSceneNumber
  shape?: 'square'
}
export type WidgetSceneMark =
  | WidgetSceneDots
  | (WidgetSceneText & Animated)
  | ({ type: 'line'; from: WidgetScenePoint; to: WidgetScenePoint } & Stroke & Animated)
  | ({ type: 'arc'; center: WidgetScenePoint; radius: WidgetSceneNumber; start: WidgetSceneNumber; sweep: WidgetSceneNumber } & Stroke & Animated)
  | ((Rect | Circle) & { fill: string } & Animated)
  | (Path & Partial<Stroke> & { fill?: string; join?: 'round' | 'bevel' } & Animated)
  | { type: 'group'; transition?: WidgetSceneTransition; children: WidgetSceneMark[]; transforms?: WidgetSceneTransform[]; rotate?: [WidgetSceneNumber,WidgetSceneNumber,WidgetSceneNumber]; /** A declared clip's name, or `tile` for the host's clip to the tile's inner shape (top-level groups only). */ clip?: string; opacity?: WidgetSceneNumber
      /** Turn a clock-bound rotation into a continuous host sweep. The rotate angle must be the matching `$clock.<unit>Angle`. */
      sweep?: WidgetSceneSweep
      /** Cast the host's soft shadow under the group's content, offset down the screen however the group turns. */
      shadow?: 'soft'
      /**
       * Blur the group's content by this standard deviation in scene units (a literal, at most 12). Use it for glows and
       * blooms: draw the lit marks again in a blurred group under the sharp ones. One blurred group can hold many marks.
       */
      blur?: number }
  /** A literal count, or an expression (for example from `$scene.height`) bounded by a literal `max`. */
  | { type: 'repeat'; count: number | WidgetSceneNumber; max?: number; body: WidgetSceneMark }
/** A stop opacity: one literal, or a light and a dark value picked by the display's theme. */
export type WidgetSceneStopOpacity = number | { light: number; dark: number }
/** `[offset, color, opacity?]`. The color is a system or palette paint, so a palette token already varies by theme. */
export type WidgetScenePaintStop = [number, string, WidgetSceneStopOpacity?]
type Gradient<N> = (
  | { type: 'linear'; from: [N,N]; to: [N,N] }
  | { type: 'radial'; center: [N,N]; radius: N }
  /**
   * Turns around its centre, clockwise in degrees from three o'clock like an arc. The stops run from `start` (default 0)
   * over `sweep` (default 360, negative to turn the other way). A shorter sweep holds its end colours either side.
   */
  | { type: 'angular'; center: [N,N]; start?: N; sweep?: N }
) & { stops: WidgetScenePaintStop[] }
/** A gradient. Its geometry takes scene numbers, so it can follow the scene's size, a value or the clock. */
export type WidgetScenePaint = Gradient<WidgetSceneNumber>
/** A chart's gradient: its geometry is literal, in fractions of the plot. */
export type WidgetChartPaint = Gradient<number>
export type WidgetScene = WidgetCommon & {
  type: 'scene'
  /** Logical coordinates scaled to fit, or 'fill': CSS pixels of the space the scene receives. */
  size: [number, number] | 'fill'
  marks: WidgetSceneMark[]
  equivalent: WidgetSceneEquivalent
  fallback?: string
  unit?: string
  cadence?: 'minute'
  /**
   * Where a fixed-size drawing sits in a box of other proportions: centred (default), or at the start or end of the
   * spare axis (top or bottom, left or right), such as a chart kept at the foot of the space it fills.
   */
  align?: 'start' | 'end'
  paints?: Record<string,WidgetScenePaint>
  clips?: Record<string,WidgetSceneClip>
}
