import type { V3Common, V3Ref } from './types.ts'
import type { V3Font } from './fonts.ts'

export type V3SceneComparison = {
  op: 'eq' | 'lt' | 'lte' | 'gt' | 'gte'
  args: [V3SceneNumber, V3SceneNumber]
}
export type V3SceneOperation =
  | { op: 'add' | 'sub' | 'mul' | 'div' | 'min' | 'max' | 'coalesce'; args: [V3SceneNumber, V3SceneNumber] }
  | { op: 'sinDeg' | 'cosDeg'; args: [V3SceneNumber] }
  | { op: 'clamp'; args: [V3SceneNumber, V3SceneNumber, V3SceneNumber] }
  | { op: 'mapClamp'; args: [V3SceneNumber, V3SceneNumber, V3SceneNumber, V3SceneNumber, V3SceneNumber] }
  | { op: 'select'; args: [boolean | V3Ref | V3SceneComparison, V3SceneNumber, V3SceneNumber] }
export type V3SceneNumber = number | V3Ref | V3SceneOperation
export type V3SceneEquivalent = string | V3SceneNumber
export type V3ScenePoint = [V3SceneNumber, V3SceneNumber]
export type V3SceneCommand =
  | ['M' | 'L', V3SceneNumber, V3SceneNumber]
  | ['Q', V3SceneNumber, V3SceneNumber, V3SceneNumber, V3SceneNumber]
  | ['C', V3SceneNumber, V3SceneNumber, V3SceneNumber, V3SceneNumber, V3SceneNumber, V3SceneNumber]
  | ['Z']
/** Clock unit a group sweeps through in one turn: 12 h, 60 min or 60 s. */
export type V3SceneSweep = 'hour' | 'minute' | 'second'
export type V3SceneTransform =
  | ['translate', V3SceneNumber, V3SceneNumber]
  | ['rotate', V3SceneNumber, V3SceneNumber, V3SceneNumber]
  | ['scale', V3SceneNumber]

type Rect = {
  type: 'rect'; x: V3SceneNumber; y: V3SceneNumber; width: V3SceneNumber; height: V3SceneNumber
  radius?: V3SceneNumber
}
type Circle = { type: 'circle'; center: V3ScenePoint; radius: V3SceneNumber }
type Path = { type: 'path'; commands: V3SceneCommand[]; fillRule?: 'nonzero' | 'evenodd' }
/** `dash` alternates drawn and gap lengths in scene coordinates (up to 8 entries). */
type Stroke = { stroke: V3SceneNumber; paint: string; cap?: 'round' | 'butt' | 'square'; dash?: V3SceneNumber[] }
export type V3SceneClip = Rect | Circle | Path
/** `move` lets the host glide a mark's geometry, transform and opacity between values; the host picks the curve and duration. */
export type V3SceneTransition = 'move' | 'none'
type Animated = { transition?: V3SceneTransition }
/**
 * Text drawn inside a scene in a curated family, weight and width (see `fonts.ts`). `size` is in scene units, so it
 * scales with the scene, and the host sets optical size from the drawn pixel size. `text` is a literal (at most 32
 * characters), a bound field, or a number expression formatted with `digits` decimals. Bound and computed text uses
 * tabular figures and literal text proportional ones, unless `numerals` says otherwise. Text is centred vertically on
 * `at`; `anchor` sets the horizontal edge. For large numerals on a face, use a heavy weight and a wide width.
 */
export type V3SceneText = V3Font & {
  type: 'text'; at: V3ScenePoint; text: string | V3SceneNumber; size: V3SceneNumber; paint: string
  /** Decimals of a number: fixed, or a bound integer such as a reading's own `digits` (0 while it is unknown). */
  anchor?: 'start' | 'middle' | 'end'; digits?: number | V3Ref
  /** Drawn after a number, such as a degree sign (HAK-490). */
  suffix?: string
  /** `false` drops thousands separators from a number, for a year: 2026, not 2,026. */
  grouping?: false
  /** Upper-case the drawn text in the display's locale, for labels such as a weekday. */
  case?: 'upper'
  /** The widest the drawn text may be, in scene units: a longer text is set smaller to fit, never larger than `size`. */
  maxWidth?: V3SceneNumber
}
export type V3SceneMark =
  | (V3SceneText & Animated)
  | ({ type: 'line'; from: V3ScenePoint; to: V3ScenePoint } & Stroke & Animated)
  | ({ type: 'arc'; center: V3ScenePoint; radius: V3SceneNumber; start: V3SceneNumber; sweep: V3SceneNumber } & Stroke & Animated)
  | ((Rect | Circle) & { fill: string } & Animated)
  | (Path & Partial<Stroke> & { fill?: string; join?: 'round' | 'bevel' } & Animated)
  | { type: 'group'; transition?: V3SceneTransition; children: V3SceneMark[]; transforms?: V3SceneTransform[]; rotate?: [V3SceneNumber,V3SceneNumber,V3SceneNumber]; /** A declared clip's name, or `tile` for the host's clip to the tile's inner shape (top-level groups only). */ clip?: string; opacity?: V3SceneNumber
      /** Turn a clock-bound rotation into a continuous host sweep. The rotate angle must be the matching `$clock.<unit>Angle`. */
      sweep?: V3SceneSweep
      /** Cast the host's soft shadow under the group's content, offset down the screen however the group turns. */
      shadow?: 'soft'
      /**
       * Blur the group's content by this standard deviation in scene units (a literal, at most 12). Use it for glows and
       * blooms: draw the lit marks again in a blurred group under the sharp ones. One blurred group can hold many marks.
       */
      blur?: number }
  /** A literal count, or an expression (for example from `$scene.height`) bounded by a literal `max`. */
  | { type: 'repeat'; count: number | V3SceneNumber; max?: number; body: V3SceneMark }
/** A stop opacity: one literal, or a light and a dark value picked by the display's theme. */
export type V3SceneStopOpacity = number | { light: number; dark: number }
/** `[offset, color, opacity?]`. The color is a system or palette paint, so a palette token already varies by theme. */
export type V3ScenePaintStop = [number, string, V3SceneStopOpacity?]
export type V3ScenePaint = (
  | { type: 'linear'; from: [number,number]; to: [number,number] }
  | { type: 'radial'; center: [number,number]; radius: number }
) & { stops: V3ScenePaintStop[] }
export type V3Scene = V3Common & {
  type: 'scene'
  /** Logical coordinates scaled to fit, or 'fill': CSS pixels of the space the scene receives. */
  size: [number, number] | 'fill'
  marks: V3SceneMark[]
  equivalent: V3SceneEquivalent
  fallback?: string
  unit?: string
  cadence?: 'minute'
  /**
   * Where a fixed-size drawing sits in a box of other proportions: centred (default), or at the start or end of the
   * spare axis (top or bottom, left or right), such as a chart kept at the foot of the space it fills.
   */
  align?: 'start' | 'end'
  paints?: Record<string,V3ScenePaint>
  clips?: Record<string,V3SceneClip>
}
