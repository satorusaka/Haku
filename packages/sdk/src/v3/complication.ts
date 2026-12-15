// Complications (doc 29): a shape and its content instead of layouts. The host resolves the content with the
// complication's own grants and hands a face plain text, so a face never sees these inputs.
import type {
  V3Action, V3ComplicationContent, V3ComplicationManifest, V3ComplicationText, V3Ref, V3Scalar, V3TextPart,
} from '@haku/contracts/v3'
import { record } from './sources.ts'

const reference = (ref: string): V3Ref => record({ ref })

/**
 * The next sunrise and sunset, from the household location (host scope, no grant). Instants: format them with
 * `fmt.time()`. Absent on days the sun doesn't rise or set, so give the complication a `short` form.
 */
export const sun = Object.freeze({ nextRising: reference('$sun.nextRising'), nextSetting: reference('$sun.nextSetting') })

/** Host formatting for complication text, using the household's locale and 12/24-hour choice. */
export const fmt = Object.freeze({
  /** "19:32" or "7:32 pm". */
  time: (value: V3Ref): V3TextPart => record({ format: 'time' as const, value }),
  /** Short weekday, such as "Tue". */
  weekday: (value: V3Ref): V3TextPart => record({ format: 'weekday' as const, value }),
  /** Day of the month, such as "15". */
  day: (value: V3Ref): V3TextPart => record({ format: 'day' as const, value }),
  /** Short month, such as "Dec". */
  month: (value: V3Ref): V3TextPart => record({ format: 'month' as const, value }),
  /** A number with a fixed number of decimals (0–2). */
  number: (value: V3Ref, digits: 0 | 1 | 2 = 0): V3TextPart => record({ format: 'number' as const, value, ...(digits ? { digits } : {}) }),
})

/** Join literal text, bindings and formatted parts into one complication text. */
export const concat = (...parts: V3TextPart[]): V3ComplicationText => parts

type Text = V3TextPart | V3ComplicationText
const asText = (value: Text): V3ComplicationText => Array.isArray(value) ? value : [value]

export type ComplicationDefinition = {
  key: string
  release: string
  title: string
  /** `inline` (icon and text, up to 24 characters) or `text` (up to 16 characters and an optional label). */
  shape: 'inline' | 'text'
  inputs?: readonly { alias: string; capability: string; optional?: boolean }[]
  settings?: V3ComplicationManifest['settings']
  content: {
    icon?: V3ComplicationContent['icon']
    text: Text
    label?: Text
    /** Plain form for screen readers. */
    spoken: Text
    /** Up to 10 characters, literals and the clock only: shown in small slots and while unavailable. */
    short: Text
  }
  /** A trusted command of one of the inputs, run when someone taps the slot. */
  tap?: { action: V3Action; args?: Record<string, V3Scalar> }
}

/** Declare a complication. Like `widget()`, this only builds data; the CLI validates it. */
export function defineComplication(definition: ComplicationDefinition): V3ComplicationManifest {
  const { key, release, title, shape, inputs = [], settings = {}, content, tap } = definition
  const declarations = Object.fromEntries(inputs.map(({ alias, capability, optional }) =>
    [alias, { capability, ...(optional ? { optional } : {}) }]))
  if (Object.keys(declarations).length !== inputs.length) throw new Error('Duplicate input alias')
  return record({
    formatVersion: 3 as const, kind: 'complication' as const, key, release, title, inputs: declarations, settings, shape,
    content: {
      ...(content.icon ? { icon: content.icon } : {}),
      text: asText(content.text), ...(content.label ? { label: asText(content.label) } : {}),
      spoken: asText(content.spoken), short: asText(content.short),
    },
    ...(tap ? { tap } : {}),
  })
}
