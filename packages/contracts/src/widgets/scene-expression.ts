import type { WidgetRef } from './types.ts'
import type { WidgetSceneComparison, WidgetSceneNumber, WidgetSceneOperation } from './scene-types.ts'

export const sceneCoordinateLimit = 65535
/** Largest group blur, as a standard deviation in scene units. */
export const sceneBlurLimit = 12
/** Slices a renderer draws an angular gradient's sweep in: about one for each step of an 8-bit colour, so none shows. */
export const angularSlices = 240
/** A dot pattern: characters of text, places in a row or a column, fills, and the segments one from data is charged as. */
export const sceneDotLimits = { text: 4096, side: 128, fills: 9, dotsPerSegment: 8 } as const
export const sceneSystemPaints = ['primary','secondary','accent','accentSecondary','track','surface','accentWash','level','levelStrong','levelFaint'] as const

// Parser and renderer work guardrails for the isolated development path. Kiosk
// performance profiles need independent calibration before production admission.
export const sceneDevelopmentEnvelope = {
  depth: 12,
  repeat: 400,
  transforms: 12,
  pathCommands: 400,
  gradientStops: 16,
  expandedMarks: 1600,
  expandedSegments: 6400,
  expressionSteps: 12800,
  expandedTransforms: 3200,
  expandedClipUses: 1600,
  definitions: 64,
} as const

/** `mix` answers how far a yes or no is on its way to yes, 0 to 1, while its change glides. */
export type ReadReference = ((ref: string) => unknown) & { mix?: (ref: string) => number | undefined }
type Condition = boolean | WidgetRef | WidgetSceneComparison

export function sceneCondition(op: WidgetSceneComparison['op'], a: number, b: number): boolean {
  switch (op) {
    case 'eq': return a === b
    case 'lt': return a < b
    case 'lte': return a <= b
    case 'gt': return a > b
    case 'gte': return a >= b
  }
}

export function invalidSceneArguments(op: WidgetSceneOperation['op'], args: readonly unknown[]): number | undefined {
  if (op === 'div' && args[1] === 0) return 1
  const [,low,high] = args
  if (typeof low === 'number' && typeof high === 'number' &&
      ((op === 'mapClamp' && low >= high) || (op === 'clamp' && low > high))) return 2
}

export function sceneOperation(op: Exclude<WidgetSceneOperation['op'],'select'|'coalesce'>, args: number[]): number | undefined {
  if (invalidSceneArguments(op,args) !== undefined) return
  const [a,b,c,d,e] = args as [number,number,number,number,number]
  switch (op) {
    case 'add': return a + b
    case 'sub': return a - b
    case 'mul': return a * b
    case 'div': return a / b
    case 'min': return Math.min(a,b)
    case 'max': return Math.max(a,b)
    case 'clamp': return Math.max(b,Math.min(a,c))
    case 'mapClamp': {
      const span = c - b
      if (!Number.isFinite(span)) return
      const fraction = (Math.max(b,Math.min(a,c)) - b) / span
      return (1 - fraction) * d + fraction * e
    }
    case 'sinDeg': return Math.sin((a % 360) * Math.PI / 180)
    case 'cosDeg': return Math.cos((a % 360) * Math.PI / 180)
  }
}

function condition(value: Condition, read: ReadReference): boolean | undefined {
  if (typeof value === 'boolean') return value
  if ('ref' in value) {
    const result = read(value.ref)
    return typeof result === 'boolean' ? result : undefined
  }
  const a = evaluateSceneNumber(value.args[0],read)
  const b = evaluateSceneNumber(value.args[1],read)
  if (a !== undefined && b !== undefined) return sceneCondition(value.op,a,b)
}

export function evaluateSceneNumber(value: WidgetSceneNumber, read: ReadReference): number | undefined {
  let result: unknown
  if (typeof value === 'number') result = value
  else if ('ref' in value) result = read(value.ref)
  else if (value.op === 'select') {
    const test = value.args[0]
    const mix = typeof test === 'object' && 'ref' in test ? read.mix?.(test.ref) : undefined
    if (mix !== undefined && mix > 0 && mix < 1) {
      const yes = evaluateSceneNumber(value.args[1],read), no = evaluateSceneNumber(value.args[2],read)
      return yes === undefined || no === undefined ? undefined : no + (yes - no) * mix
    }
    const selected = mix !== undefined ? mix === 1 : condition(value.args[0],read)
    if (selected !== undefined) return evaluateSceneNumber(value.args[selected ? 1 : 2],read)
  } else if (value.op === 'coalesce') {
    return evaluateSceneNumber(value.args[0],read) ?? evaluateSceneNumber(value.args[1],read)
  } else {
    const args = value.args.map(arg => evaluateSceneNumber(arg,read))
    if (args.every(arg => arg !== undefined)) result = sceneOperation(value.op,args)
  }
  return typeof result === 'number' && Number.isFinite(result) ? result : undefined
}
